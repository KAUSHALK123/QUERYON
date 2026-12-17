"""Hybrid NLP router: context memory, deterministic-first, modes, workflows, and usage tracking."""

import re
from threading import Lock
from typing import Optional

import pandas as pd

from app.chat_store import chat_store
from app.logging_config import log_event
from app.models import DatasetProfile
from app.nlp.agent_workflow import run_controlled_workflow
from app.nlp.cache import query_cache
from app.nlp.context_resolver import (
    AnalyticalContext,
    resolve_follow_up,
    update_context_from_result,
)
from app.nlp.intent_parser import parse_deterministic_intent
from app.nlp.llm_provider import LLMPlannerProtocol, LLMUnavailableError, OpenAILLMPlanner
from app.nlp.normalizer import normalize_question
from app.nlp.query_executor import execute_query_plan
from app.nlp.query_plan import (
    AnalysisMode,
    ChartContext,
    FilterSpec,
    LLMUsageSummary,
    QueryPlan,
    QueryResponse,
)
from app.nlp.query_validator import PlanValidationError, validate_query_plan
from app.services.intelligence import build_dataset_intelligence


class LLMUsageTracker:
    """Thread-safe counter for deterministic vs. LLM-assisted queries, cache, and tokens."""

    def __init__(self) -> None:
        self._lock = Lock()
        self.total_questions = 0
        self.deterministic_count = 0
        self.llm_assisted_count = 0
        self.clarification_count = 0
        self.llm_calls = 0
        self.prompt_tokens = 0
        self.completion_tokens = 0
        self.cache_hits = 0
        self.cache_misses = 0

    def record(
        self,
        route: str,
        llm_called: bool,
        prompt_tokens: int = 0,
        completion_tokens: int = 0,
        cache_hit: bool = False,
    ) -> None:
        with self._lock:
            self.total_questions += 1
            if cache_hit:
                self.cache_hits += 1
            else:
                self.cache_misses += 1
            if route == "deterministic":
                self.deterministic_count += 1
            elif route == "llm":
                self.llm_assisted_count += 1
            elif route == "clarification":
                self.clarification_count += 1
            if llm_called:
                self.llm_calls += 1
                self.prompt_tokens += prompt_tokens
                self.completion_tokens += completion_tokens

    def summary(self) -> LLMUsageSummary:
        with self._lock:
            denom = max(self.total_questions, 1)
            llm_free_pct = (
                round((self.deterministic_count / denom) * 100, 2)
                if self.total_questions
                else 0.0
            )
            return LLMUsageSummary(
                total_questions=self.total_questions,
                deterministic_count=self.deterministic_count,
                llm_assisted_count=self.llm_assisted_count,
                clarification_count=self.clarification_count,
                llm_calls=self.llm_calls,
                prompt_tokens=self.prompt_tokens,
                completion_tokens=self.completion_tokens,
                cache_hits=self.cache_hits,
                cache_misses=self.cache_misses,
                llm_free_rate_pct=llm_free_pct,
            )

    def reset(self) -> None:
        with self._lock:
            self.total_questions = 0
            self.deterministic_count = 0
            self.llm_assisted_count = 0
            self.clarification_count = 0
            self.llm_calls = 0
            self.prompt_tokens = 0
            self.completion_tokens = 0
            self.cache_hits = 0
            self.cache_misses = 0


usage_tracker = LLMUsageTracker()


def generate_starter_questions(profile: DatasetProfile) -> list[str]:
    """Generate dataset-aware starter questions from actual detected columns."""
    questions: list[str] = ["Summarize this dataset"]
    num_col = profile.numeric_columns[0] if profile.numeric_columns else None
    cat_col = profile.categorical_columns[0] if profile.categorical_columns else None
    date_col = profile.datetime_columns[0] if profile.datetime_columns else None

    if num_col and cat_col:
        questions.append(f"Which {cat_col} has the highest {num_col}?")
        questions.append(f"Show average {num_col} by {cat_col}")
    elif num_col:
        questions.append(f"What is the average {num_col}?")

    if date_col and num_col:
        questions.append(f"Show monthly {num_col} trend")

    questions.append("Run dataset health check")
    questions.append("Detect anomalies in the dataset")
    return questions[:6]


def _apply_scope_to_dataframe(
    df: pd.DataFrame,
    profile: DatasetProfile,
    scope: str,
    selected_row_indices: list[int],
    selected_columns: list[str],
    active_filters: list[FilterSpec],
) -> tuple[pd.DataFrame, str]:
    """Apply explicit user scope ('entire', 'filtered', or 'selected') before analysis."""
    working = df
    scope_label = "entire"

    if active_filters:
        for flt in active_filters:
            if flt.column in working.columns:
                working = working[
                    working[flt.column].astype(str).str.lower() == str(flt.value).strip().lower()
                ]
        scope_label = "filtered"

    if scope == "selected" and selected_row_indices:
        # 1-based row indices from Data Explorer -> 0-based iloc indices
        valid_idx = [i - 1 for i in selected_row_indices if 0 <= (i - 1) < len(df)]
        working = df.iloc[valid_idx]
        scope_label = f"selected ({len(working)} rows)"

    if selected_columns:
        valid_cols = [c for c in selected_columns if c in working.columns]
        if valid_cols:
            scope_label = f"{scope_label}, cols: {', '.join(valid_cols)}"

    return working, scope_label


def answer_question(
    df: pd.DataFrame,
    profile: DatasetProfile,
    question: str,
    llm_provider: Optional[LLMPlannerProtocol] = None,
    mode: AnalysisMode = "smart",
    session_id: Optional[str] = None,
    chat_id: Optional[str] = None,
    scope: str = "entire",
    selected_row_indices: Optional[list[int]] = None,
    selected_columns: Optional[list[str]] = None,
    active_filters: Optional[list[FilterSpec]] = None,
    chart_context: Optional[ChartContext] = None,
    dataset_version: int = 1,
) -> QueryResponse:
    """Route question through cache, context memory, deterministic NLP, controlled workflows, or LLM fallback."""
    scoped_df, scope_label = _apply_scope_to_dataframe(
        df,
        profile,
        scope=scope,
        selected_row_indices=selected_row_indices or [],
        selected_columns=selected_columns or [],
        active_filters=active_filters or [],
    )
    if scoped_df.empty:
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route="unsupported",
            mode=mode,
            scope=scope_label,
            answer="No rows remain in the selected scope or active filters.",
            analytical_method="Scope filter validation",
        )

    nq = normalize_question(question)
    lower = nq.lower
    has_pronoun = bool(re.search(r"\b(it|its|that|those|them)\b", lower))

    # Resolve dataset-specific conversation automatically when session_id is present
    active_chat_id = chat_id
    ctx = AnalyticalContext(dataset_id=profile.dataset_id)
    if session_id:
        try:
            if active_chat_id:
                chat = chat_store.get_chat(session_id, active_chat_id)
            else:
                chat = chat_store.get_or_create_dataset_chat(
                    session_id, profile.dataset_id, profile.filename
                )
                active_chat_id = chat["chat_id"]
            ctx = AnalyticalContext.from_dict(
                chat.get("analytical_context", {}), profile.dataset_id
            )
        except KeyError:
            pass

    # Cache lookup (skip pronoun follow-ups, chart explanations, and explicit test-double injections)
    is_chart_q = "chart" in lower or "graph" in lower or "bar" in lower or "spike" in lower
    cache_key: Optional[str] = None
    if not has_pronoun and not is_chart_q and llm_provider is None:
        cache_key = query_cache.make_key(
            session_id=session_id or "default",
            dataset_id=profile.dataset_id,
            dataset_version=dataset_version,
            question=question,
            mode=mode,
            scope=scope_label,
            selected_rows=selected_row_indices or [],
            active_filters=[f.model_dump() for f in (active_filters or [])],
        )
        cached = query_cache.get(cache_key)
        if cached is not None:
            usage_tracker.record(route=cached.route, llm_called=False, cache_hit=True)
            log_event("query_cache_hit", dataset_id=profile.dataset_id, mode=mode, route=cached.route)
            if session_id and active_chat_id:
                try:
                    chat_store.append_exchange(
                        session_id=session_id,
                        chat_id=active_chat_id,
                        user_question=question,
                        assistant_response=cached.model_dump(),
                        analytical_context=ctx.model_dump(),
                    )
                except KeyError:
                    pass
            return cached

    def _finalize(resp: QueryResponse, executed_plan: Optional[QueryPlan] = None) -> QueryResponse:
        nonlocal ctx
        if cache_key and resp.route in ("deterministic", "llm"):
            query_cache.set(cache_key, resp)
        log_event(
            "query_executed",
            dataset_id=profile.dataset_id,
            mode=mode,
            route=resp.route,
            llm_called=resp.llm_called,
            execution_ms=resp.execution_ms,
        )
        if executed_plan is not None:
            ctx = update_context_from_result(ctx, executed_plan, resp.rows)
        if session_id and active_chat_id:
            try:
                chat_store.append_exchange(
                    session_id=session_id,
                    chat_id=active_chat_id,
                    user_question=question,
                    assistant_response=resp.model_dump(),
                    analytical_context=ctx.model_dump(),
                )
            except KeyError:
                pass
        return resp

    # 1. Deep mode or multi-step workflow triggers (Health Check, Why underperforming?, Business Performance Report)
    is_workflow_trigger = (
        mode == "deep"
        or any(k in lower for k in ("health check", "business performance", "complete report", "generate report"))
        or lower.startswith("why ")
    )
    if is_workflow_trigger and not is_chart_q:
        resp = run_controlled_workflow(
            scoped_df,
            profile,
            question,
            mode=mode,
            scope=scope_label,
            llm_provider=llm_provider if isinstance(llm_provider, OpenAILLMPlanner) else None,
        )
        usage_tracker.record(
            route=resp.route,
            llm_called=resp.llm_called,
            completion_tokens=resp.tokens_used,
        )
        return _finalize(resp)

    # 2. Structured Conversational Memory & Chart Context Follow-up Resolution
    followup_plan, followup_handled = resolve_follow_up(
        nq, profile, ctx, has_chart_context=bool(chart_context and chart_context.data)
    )
    if followup_handled and followup_plan is not None:
        try:
            validated = validate_query_plan(followup_plan, profile)
            resp = execute_query_plan(
                scoped_df,
                profile,
                question,
                validated,
                route="deterministic",
                mode=mode,
                scope=scope_label,
                session_id=session_id or "default",
                dataset_version=dataset_version,
                chart_context=chart_context,
            )
            usage_tracker.record(route=resp.route, llm_called=False)
            return _finalize(resp, validated)
        except PlanValidationError as exc:
            resp = execute_query_plan(
                scoped_df,
                profile,
                question,
                QueryPlan(analysis_type="unsupported", reason=str(exc)),
                route="unsupported",
                mode=mode,
                scope=scope_label,
            )
            usage_tracker.record(route="unsupported", llm_called=False)
            return _finalize(resp)

    # 3. Deterministic NLP Parsing (0 LLM calls)
    det_plan, handled = parse_deterministic_intent(nq, profile, df=scoped_df)
    if handled and det_plan is not None:
        try:
            validated = validate_query_plan(det_plan, profile)
            resp = execute_query_plan(
                scoped_df,
                profile,
                question,
                validated,
                route="deterministic",
                mode=mode,
                scope=scope_label,
                session_id=session_id or "default",
                dataset_version=dataset_version,
                chart_context=chart_context,
            )
            usage_tracker.record(route=resp.route, llm_called=False)
            return _finalize(resp, validated)
        except PlanValidationError as exc:
            resp = execute_query_plan(
                scoped_df,
                profile,
                question,
                QueryPlan(analysis_type="unsupported", reason=str(exc)),
                route="unsupported",
                mode=mode,
                scope=scope_label,
            )
            usage_tracker.record(route="unsupported", llm_called=False)
            return _finalize(resp)

    # 4. Local Mode strictly forbids external LLM calls
    if mode == "local":
        resp = QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route="unsupported",
            mode="local",
            scope=scope_label,
            answer=(
                "Local Analysis mode prevented external LLM calls, and deterministic rules could not "
                "unambiguously parse this phrasing. Try rephrasing with exact column names or switch to Smart Analysis."
            ),
            analytical_method="Local Deterministic Mode (0 LLM calls)",
        )
        usage_tracker.record(route="unsupported", llm_called=False)
        return _finalize(resp)

    # 5. Smart Mode LLM Fallback with Compact Dataset Intelligence + Active Chart Context
    provider = llm_provider or OpenAILLMPlanner()
    intel = build_dataset_intelligence(
        df, profile, session_id=session_id or "default", version=dataset_version
    )
    context_lines = [
        f"Overview: {intel.dataset_overview}",
        f"Important metrics: {', '.join(intel.important_metrics)}",
        f"Scope: {scope_label}",
    ]
    if chart_context:
        context_lines.append(
            f"Active chart: {chart_context.chart_type} ({chart_context.x_column} vs {chart_context.y_column}, {chart_context.aggregation})"
        )
    if ctx.last_top_entity:
        context_lines.append(f"Previous top entity: {ctx.last_top_group_column} = {ctx.last_top_entity}")
    extra_ctx = "\n".join(context_lines)

    try:
        llm_res = (
            provider.plan_query(nq.original, profile, extra_context=extra_ctx)
            if isinstance(provider, OpenAILLMPlanner)
            else provider.plan_query(nq.original, profile)
        )
        validated = validate_query_plan(llm_res.plan, profile)
        total_tok = llm_res.prompt_tokens + llm_res.completion_tokens
        resp = execute_query_plan(
            scoped_df,
            profile,
            question,
            validated,
            route="llm",
            llm_called=True,
            tokens_used=total_tok,
            mode=mode,
            scope=scope_label,
            session_id=session_id or "default",
            dataset_version=dataset_version,
            chart_context=chart_context,
        )
        usage_tracker.record(
            route=resp.route,
            llm_called=True,
            prompt_tokens=llm_res.prompt_tokens,
            completion_tokens=llm_res.completion_tokens,
        )
        return _finalize(resp, validated)
    except (LLMUnavailableError, PlanValidationError) as exc:
        starters = ", ".join(f'"{q}"' for q in intel.suggested_questions[:3])
        friendly_reason = f"{exc} Try dataset questions like: {starters}" if starters else str(exc)
        resp = execute_query_plan(
            scoped_df,
            profile,
            question,
            QueryPlan(analysis_type="unsupported", reason=friendly_reason),
            route="unsupported",
            llm_called=False,
            mode=mode,
            scope=scope_label,
        )
        usage_tracker.record(route="unsupported", llm_called=False)
        return _finalize(resp)
