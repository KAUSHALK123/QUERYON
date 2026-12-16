"""Hybrid NLP router: deterministic-first, LLM fallback, usage tracking, and starter questions."""

from threading import Lock
from typing import Optional

import pandas as pd

from app.models import DatasetProfile
from app.nlp.intent_parser import parse_deterministic_intent
from app.nlp.llm_provider import LLMPlannerProtocol, LLMUnavailableError, OpenAILLMPlanner
from app.nlp.normalizer import normalize_question
from app.nlp.query_executor import execute_query_plan
from app.nlp.query_plan import LLMUsageSummary, QueryPlan, QueryResponse
from app.nlp.query_validator import PlanValidationError, validate_query_plan


class LLMUsageTracker:
    """Thread-safe counter for deterministic vs. LLM-assisted queries and tokens."""

    def __init__(self) -> None:
        self._lock = Lock()
        self.total_questions = 0
        self.deterministic_count = 0
        self.llm_assisted_count = 0
        self.clarification_count = 0
        self.llm_calls = 0
        self.prompt_tokens = 0
        self.completion_tokens = 0

    def record(self, route: str, llm_called: bool, prompt_tokens: int = 0, completion_tokens: int = 0) -> None:
        with self._lock:
            self.total_questions += 1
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
            llm_free_pct = round((self.deterministic_count / denom) * 100, 2) if self.total_questions else 0.0
            return LLMUsageSummary(
                total_questions=self.total_questions,
                deterministic_count=self.deterministic_count,
                llm_assisted_count=self.llm_assisted_count,
                clarification_count=self.clarification_count,
                llm_calls=self.llm_calls,
                prompt_tokens=self.prompt_tokens,
                completion_tokens=self.completion_tokens,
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

    questions.append("Detect anomalies in the dataset")
    questions.append("Find missing values")
    return questions[:5]


def answer_question(
    df: pd.DataFrame,
    profile: DatasetProfile,
    question: str,
    llm_provider: Optional[LLMPlannerProtocol] = None,
) -> QueryResponse:
    """Route a natural-language question through deterministic NLP first, then LLM fallback."""
    nq = normalize_question(question)

    # 1. Attempt deterministic parsing (0 LLM calls)
    det_plan, handled = parse_deterministic_intent(nq, profile)
    if handled and det_plan is not None:
        try:
            validated = validate_query_plan(det_plan, profile)
            resp = execute_query_plan(df, profile, question, validated, route="deterministic")
            usage_tracker.record(route=resp.route, llm_called=False)
            return resp
        except PlanValidationError as exc:
            resp = execute_query_plan(
                df,
                profile,
                question,
                QueryPlan(analysis_type="unsupported", reason=str(exc)),
                route="unsupported",
            )
            usage_tracker.record(route="unsupported", llm_called=False)
            return resp

    # 2. LLM Fallback
    provider = llm_provider or OpenAILLMPlanner()
    try:
        llm_res = provider.plan_query(nq.original, profile)
        validated = validate_query_plan(llm_res.plan, profile)
        total_tok = llm_res.prompt_tokens + llm_res.completion_tokens
        resp = execute_query_plan(
            df,
            profile,
            question,
            validated,
            route="llm",
            llm_called=True,
            tokens_used=total_tok,
        )
        usage_tracker.record(
            route=resp.route,
            llm_called=True,
            prompt_tokens=llm_res.prompt_tokens,
            completion_tokens=llm_res.completion_tokens,
        )
        return resp
    except (LLMUnavailableError, PlanValidationError) as exc:
        resp = execute_query_plan(
            df,
            profile,
            question,
            QueryPlan(analysis_type="unsupported", reason=str(exc)),
            route="unsupported",
            llm_called=False,
        )
        usage_tracker.record(route="unsupported", llm_called=False)
        return resp
