"""Structured conversational memory & follow-up context resolver (Phase 3)."""

import re
from typing import Any, Optional
from pydantic import BaseModel, Field

from app.models import ChartType, DatasetProfile
from app.nlp.normalizer import NormalizedQuestion
from app.nlp.query_plan import FilterSpec, QueryPlan, SortSpec
from app.services.analytics import rank_numeric_metrics


class AnalyticalContext(BaseModel):
    dataset_id: Optional[str] = None
    last_plan: Optional[QueryPlan] = None
    last_metric: Optional[str] = None
    last_aggregation: Optional[str] = None
    last_group_by: list[str] = Field(default_factory=list)
    last_filters: list[FilterSpec] = Field(default_factory=list)
    last_top_entity: Optional[str] = None
    last_top_group_column: Optional[str] = None
    last_chart_type: Optional[ChartType] = None

    @classmethod
    def from_dict(cls, data: dict[str, Any], active_dataset_id: str) -> "AnalyticalContext":
        if not data or data.get("dataset_id") != active_dataset_id:
            return cls(dataset_id=active_dataset_id)
        try:
            return cls.model_validate(data)
        except Exception:
            return cls(dataset_id=active_dataset_id)


def update_context_from_result(
    ctx: AnalyticalContext,
    plan: QueryPlan,
    rows: list[dict[str, Any]],
) -> AnalyticalContext:
    """Update structured memory from an executed QueryPlan and its top entity."""
    if plan.analysis_type in ("clarification", "unsupported"):
        return ctx

    top_entity: Optional[str] = ctx.last_top_entity
    top_group_col: Optional[str] = ctx.last_top_group_column

    if plan.group_by and rows:
        g_col = plan.group_by[0]
        if g_col in rows[0] and rows[0][g_col] is not None:
            top_entity = str(rows[0][g_col])
            top_group_col = g_col

    return AnalyticalContext(
        dataset_id=ctx.dataset_id,
        last_plan=plan,
        last_metric=plan.metric or ctx.last_metric,
        last_aggregation=plan.aggregation or ctx.last_aggregation,
        last_group_by=plan.group_by or ctx.last_group_by,
        last_filters=plan.filters,
        last_top_entity=top_entity,
        last_top_group_column=top_group_col,
        last_chart_type=plan.chart_type or ctx.last_chart_type,
    )


def _detect_requested_chart(lower: str) -> Optional[ChartType]:
    if "pie chart" in lower or "as a pie" in lower or "as pie" in lower:
        return "pie"
    if "bar chart" in lower or "as a bar" in lower or "as bar" in lower:
        return "bar"
    if "line chart" in lower or "as a line" in lower or "as line" in lower:
        return "line"
    if "scatter" in lower:
        return "scatter"
    return None


def resolve_follow_up(
    nq: NormalizedQuestion,
    profile: DatasetProfile,
    ctx: AnalyticalContext,
    has_chart_context: bool = False,
) -> tuple[Optional[QueryPlan], bool]:
    """
    Resolve context-dependent follow-up questions using structured memory.
    Returns (QueryPlan, handled).
    """
    lower = nq.lower
    # Treat "it", "its", "that", "those", "them" as follow-up pronouns; treat "this" carefully
    has_pronoun = bool(re.search(r"\b(it|its|that|those|them)\b", lower))

    # 0. Chart explanation requests ("Explain this chart", "Which category is highest in this chart?", etc.)
    is_chart_explain = any(
        k in lower
        for k in (
            "explain this chart",
            "explain the current chart",
            "explain current chart",
            "explain this graph",
            "explain the graph",
            "explain the chart",
            "why is this bar",
            "what does this spike",
            "suggest a better visualization",
            "another visualization",
            "another chart",
            "communicate this better",
        )
    ) or (
        has_chart_context
        and any(
            w in lower
            for w in (
                "chart",
                "graph",
                "plot",
                "visualization",
                "this relationship",
                "this spike",
                "this pattern",
                "this trend",
            )
        )
        and any(w in lower for w in ("explain", "describe", "interpret", "summarize", "what does", "mean", "which", "highest", "lowest", "difference", "relationship", "trend", "better", "indicate"))
    )
    if is_chart_explain:
        if has_chart_context:
            return QueryPlan(analysis_type="chart_explanation"), True
        if ctx.last_plan and ctx.last_plan.chart_type:
            return QueryPlan(analysis_type="chart_explanation"), True
        return (
            QueryPlan(
                analysis_type="clarification",
                clarification_message="No active chart is currently selected. Open Chart Studio or ask for a grouped/trend chart first, then ask me to explain it.",
            ),
            True,
        )

    # 0b. Period-over-period comparison ("Compare this period with the previous period")
    if "previous period" in lower and profile.datetime_columns and profile.numeric_columns:
        metric = ctx.last_metric or rank_numeric_metrics(profile)[0]
        return (
            QueryPlan(
                analysis_type="trend",
                metric=metric,
                aggregation="sum",
                date_bucket="month",
                date_column=profile.datetime_columns[0],
                sort=SortSpec(field="group_by", direction="asc"),
                chart_type="line",
            ),
            True,
        )

    # 1. Conversational SQL / Python / Pandas code generation for previous analysis
    is_followup_code_req = any(
        k in lower
        for k in (
            "generate sql",
            "show sql",
            "show me the sql",
            "sql query",
            "sql for this",
            "sql for that",
            "sql for the previous",
            "using sql",
            "python code",
            "pandas code",
            "python version",
            "into python",
            "both sql and pandas",
            "reproducible script",
            "code for this",
            "code for that",
            "code for the previous",
        )
    )
    if is_followup_code_req:
        # Only intercept as follow-up if referencing previous/this/that/current or no new metric/group clause
        if has_pronoun or any(w in lower for w in ("this", "previous", "current", "the sql", "python version", "both sql")):
            if ctx.last_plan is not None:
                return ctx.last_plan.model_copy(deep=True), True
            return (
                QueryPlan(
                    analysis_type="clarification",
                    clarification_message="There is no previous query in this dataset conversation yet. Ask a calculation question first, or specify what to compute (e.g. 'Generate SQL for average revenue by region').",
                ),
                True,
            )

    # 2. "Display that as a bar/pie/line chart"
    req_chart = _detect_requested_chart(lower)
    if req_chart and has_pronoun:
        if ctx.last_plan is None:
            return (
                QueryPlan(
                    analysis_type="clarification",
                    clarification_message="Which metric or grouping would you like to display as a chart?",
                ),
                True,
            )
        cloned = ctx.last_plan.model_copy(deep=True)
        cloned.chart_type = req_chart
        # If previous query had limit=1 (e.g. "highest revenue"), keep or widen only if group_by exists
        if cloned.limit == 1 and cloned.group_by:
            cloned.limit = None
            cloned.analysis_type = "aggregation"
        return cloned, True

    # 3. "Show its monthly trend" / "What about its monthly performance?"
    if ("monthly" in lower or "trend" in lower) and re.search(r"\b(its|it|that)\b", lower):
        if not ctx.last_top_entity or not ctx.last_top_group_column:
            return (
                QueryPlan(
                    analysis_type="clarification",
                    clarification_message="Please specify which item or category you want the monthly trend for.",
                ),
                True,
            )
        if not profile.datetime_columns:
            return (
                QueryPlan(
                    analysis_type="unsupported",
                    reason="Cannot show monthly trend because this dataset has no detected date/time column.",
                ),
                True,
            )
        metric = ctx.last_metric or (profile.numeric_columns[0] if profile.numeric_columns else None)
        if not metric:
            return None, False
        return (
            QueryPlan(
                analysis_type="trend",
                metric=metric,
                aggregation="sum",
                filters=[
                    FilterSpec(
                        column=ctx.last_top_group_column,
                        operator="=",
                        value=ctx.last_top_entity,
                    )
                ],
                date_bucket="month",
                date_column=profile.datetime_columns[0],
                sort=SortSpec(field="group_by", direction="asc"),
                chart_type="line",
            ),
            True,
        )

    # 4. "Compare it with <Entity>"
    m_cmp = re.search(r"\bcompare\s+(?:it|that|this)\s+(?:with|to|and)\s+([a-zA-Z0-9_\- ]+?)[?.!]*$", nq.original, re.I)
    if m_cmp:
        other = m_cmp.group(1).strip(" ?.!")
        if not ctx.last_top_entity or not ctx.last_top_group_column:
            return (
                QueryPlan(
                    analysis_type="clarification",
                    clarification_message=f"What should I compare '{other}' with? Ask an initial grouping question first.",
                ),
                True,
            )
        metric = ctx.last_metric or (profile.numeric_columns[0] if profile.numeric_columns else None)
        return (
            QueryPlan(
                analysis_type="aggregation",
                metric=metric,
                aggregation=(ctx.last_aggregation if ctx.last_aggregation in ("sum", "avg", "count", "min", "max", "median") else "sum"),  # type: ignore[arg-type]
                group_by=[ctx.last_top_group_column],
                filters=[
                    FilterSpec(
                        column=ctx.last_top_group_column,
                        operator="in",
                        value=[ctx.last_top_entity, other],
                    )
                ],
                sort=SortSpec(field="aggregated_value", direction="desc"),
                chart_type="bar",
            ),
            True,
        )

    # 5. "Only for 2025" / "Only for <Value>"
    m_only = re.search(r"^(?:only\s+(?:for|in)|filter\s+(?:by|for))\s+([a-zA-Z0-9_\- ]+)$", nq.original.strip(), re.I)
    if m_only and ctx.last_plan is not None:
        val = m_only.group(1).strip(" ?.!")
        cloned = ctx.last_plan.model_copy(deep=True)
        # Year filter if 4-digit year and datetime column exists
        if re.fullmatch(r"\d{4}", val) and profile.datetime_columns:
            date_col = profile.datetime_columns[0]
            cloned.filters = [f for f in cloned.filters if f.column != date_col]
            cloned.filters.append(FilterSpec(column=date_col, operator="contains", value=val))
            return cloned, True
        # Otherwise match against last_group_by or categorical columns
        target_col = ctx.last_top_group_column or (
            profile.categorical_columns[0] if profile.categorical_columns else None
        )
        if target_col:
            cloned.filters = [f for f in cloned.filters if f.column != target_col]
            cloned.filters.append(FilterSpec(column=target_col, operator="=", value=val))
            return cloned, True

    # 6. Ambiguous standalone pronoun without a recognized follow-up template
    # Only flag genuine vague pronouns ("it", "its", "that", "those", "them") — NEVER "this report" / "this dataset"
    is_descriptive_or_global = any(
        k in lower
        for k in (
            "report",
            "dataset",
            "data",
            "csv",
            "file",
            "table",
            "chart",
            "graph",
            "summarize",
            "summary",
            "overview",
            "explain",
            "about",
            "learn",
            "record",
            "anomal",
            "outlier",
            "missing",
            "duplicate",
            "metric",
            "pattern",
        )
    )
    if (
        has_pronoun
        and not is_descriptive_or_global
        and len(nq.tokens) <= 5
        and ctx.last_plan is None
    ):
        return (
            QueryPlan(
                analysis_type="clarification",
                clarification_message="Your question refers to a previous result ('it'/'that'), but there is no prior context yet. Please name the column or category explicitly.",
            ),
            True,
        )

    return None, False
