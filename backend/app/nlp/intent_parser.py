"""Deterministic rule-based intent parser (0 LLM calls)."""

import re
from typing import Optional

from app.models import ChartType, DatasetProfile
from app.nlp.column_matcher import find_columns_in_question, match_column_phrase
from app.nlp.normalizer import NormalizedQuestion
from app.nlp.query_plan import AggregationOp, FilterSpec, QueryPlan, SortSpec

_COUNT_PATTERNS = ("how many", "number of", "count of", "total rows", "total records", "row count")
_DISTINCT_PATTERNS = ("unique ", "distinct ")
_AVG_WORDS = {"average", "avg", "mean"}
_SUM_WORDS = {"total", "sum", "combined"}
_MEDIAN_WORDS = {"median"}
_MAX_WORDS = {"highest", "maximum", "max", "largest", "biggest", "most", "top", "best"}
_MIN_WORDS = {"lowest", "minimum", "min", "smallest", "least", "bottom", "worst", "underperforming"}
_TREND_PATTERNS = ("monthly", "per month", "by month", "over time", "trend", "trends")


def _detect_chart_type(lower: str) -> Optional[ChartType]:
    if "pie chart" in lower or "as a pie" in lower:
        return "pie"
    if "line chart" in lower or "as a line" in lower or "trend" in lower:
        return "line"
    if "bar chart" in lower or "as a bar" in lower:
        return "bar"
    if "scatter" in lower:
        return "scatter"
    return None


def _extract_simple_filter(
    nq: NormalizedQuestion, profile: DatasetProfile
) -> list[FilterSpec]:
    """Extract simple equality/year filters such as 'for region North' or 'where region = North'."""
    filters: list[FilterSpec] = []

    # Pattern: where <col> = <val>
    m_eq = re.search(r"\bwhere\s+([a-zA-Z0-9_ ]+?)\s*=\s*['\"]?([a-zA-Z0-9_\- ]+)['\"]?$", nq.original, re.I)
    if m_eq:
        col_res = match_column_phrase(m_eq.group(1).strip(), profile)
        if col_res.matched:
            filters.append(FilterSpec(column=col_res.matched, operator="=", value=m_eq.group(2).strip()))
            return filters

    # Pattern: for <col> <val> (e.g. "for region North")
    m_for = re.search(r"\b(?:for|in)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+([a-zA-Z0-9_\-]+)\b", nq.original, re.I)
    if m_for:
        col_res = match_column_phrase(m_for.group(1).strip(), profile)
        if col_res.matched and col_res.matched in profile.categorical_columns + profile.boolean_columns:
            filters.append(FilterSpec(column=col_res.matched, operator="=", value=m_for.group(2).strip()))
            return filters

    return filters


def _extract_group_by(nq: NormalizedQuestion, profile: DatasetProfile) -> tuple[Optional[str], list[str]]:
    """Extract group-by column from 'by <col>' or 'which <col>' / 'top N <col>'."""
    group_pool = set(profile.categorical_columns + profile.boolean_columns)

    # 1. Explicit "by <phrase>"
    m_by = re.search(r"\b(?:by|per)\s+([a-zA-Z0-9_ ]+?)(?:\s+(?:where|for|in|with|and|as)\b|$)", nq.cleaned)
    if m_by:
        phrase = m_by.group(1).strip()
        if phrase not in ("month",):
            res = match_column_phrase(phrase, profile, allowed_types={"categorical", "boolean"})
            if res.ambiguous:
                return None, res.candidates
            if res.matched:
                return res.matched, []

    # 2. "which <col>" or "top N <col>"
    m_which = re.search(r"\b(?:which|what are the top \d+|top \d+|bottom \d+)\s+([a-zA-Z0-9_]+)\b", nq.cleaned)
    if m_which:
        res = match_column_phrase(m_which.group(1).strip(), profile, allowed_types={"categorical", "boolean"})
        if res.ambiguous:
            return None, res.candidates
        if res.matched:
            return res.matched, []

    # 3. Fallback: scan question for any categorical column mention
    if group_pool:
        res = find_columns_in_question(nq.tokens, nq.cleaned, profile, allowed_types={"categorical", "boolean"})
        if res.ambiguous:
            return None, res.candidates
        if res.matched:
            return res.matched, []

    return None, []


def parse_deterministic_intent(
    nq: NormalizedQuestion,
    profile: DatasetProfile,
) -> tuple[Optional[QueryPlan], bool]:
    """
    Attempt deterministic intent parsing.
    Returns (QueryPlan, handled_reliably). If handled_reliably is False, route to LLM fallback.
    """
    lower = nq.lower
    tokens_set = set(nq.tokens)

    # Guard: complex multi-question or unsupported SQL/join requests -> hand off to LLM or clarify
    if any(kw in lower for kw in ("join", "correlate", "predict", "forecast", "compare two datasets")):
        return None, False

    # 1. Phase 1 direct analytical delegations
    if any(kw in lower for kw in ("anomal", "outlier", "unusual value")):
        return QueryPlan(analysis_type="anomalies"), True

    if any(kw in lower for kw in ("missing value", "missing cell", "null value", "empty cell")):
        return QueryPlan(analysis_type="missing_values"), True

    if any(kw in lower for kw in ("duplicate row", "duplicates", "duplicate record")):
        return QueryPlan(analysis_type="duplicates"), True

    if any(kw in lower for kw in ("summarize", "summary", "overview", "describe the dataset", "describe dataset")):
        return QueryPlan(analysis_type="summary"), True

    chart_type = _detect_chart_type(lower)
    filters = _extract_simple_filter(nq, profile)

    # 2. Handle subjective "underperforming" -> clarify if multiple performance metrics exist
    if "underperforming" in lower or "underperform" in lower:
        group_col, amb_groups = _extract_group_by(nq, profile)
        if amb_groups:
            return (
                QueryPlan(
                    analysis_type="clarification",
                    clarification_message=f"Multiple grouping columns matched: {', '.join(amb_groups)}. Which one do you mean?",
                    clarification_options=amb_groups,
                ),
                True,
            )
        perf_metrics = [
            c for c in profile.numeric_columns if c.lower() in ("revenue", "profit", "sales", "marks", "amount")
        ]
        if len(perf_metrics) > 1 and not any(m.lower() in lower for m in perf_metrics):
            target_label = group_col or "items"
            return (
                QueryPlan(
                    analysis_type="clarification",
                    clarification_message=(
                        f"How should underperforming {target_label} be measured?"
                    ),
                    clarification_options=[f"Lowest total {m}" for m in perf_metrics],
                ),
                True,
            )

    # 3. Determine Aggregation Operation
    agg: Optional[AggregationOp] = None
    is_distinct = any(p in lower for p in _DISTINCT_PATTERNS)
    if is_distinct and any(p in lower for p in _COUNT_PATTERNS + ("count", "how many")):
        agg = "distinct_count"
    elif any(p in lower for p in _COUNT_PATTERNS):
        agg = "count"
    elif tokens_set & _MEDIAN_WORDS:
        agg = "median"
    elif tokens_set & _AVG_WORDS:
        agg = "avg"
    elif tokens_set & _SUM_WORDS:
        agg = "sum"
    elif tokens_set & _MAX_WORDS:
        agg = "max"
    elif tokens_set & _MIN_WORDS:
        agg = "min"

    # 4. Identify Metric & Group-by columns
    metric_res = find_columns_in_question(
        nq.tokens, nq.cleaned, profile, allowed_types={"numeric"}
    )
    if metric_res.ambiguous:
        return (
            QueryPlan(
                analysis_type="clarification",
                clarification_message=(
                    f"Your question matches multiple numeric columns: {', '.join(metric_res.candidates)}. Which column did you mean?"
                ),
                clarification_options=metric_res.candidates,
            ),
            True,
        )

    metric_col = metric_res.matched
    group_col, amb_groups = _extract_group_by(nq, profile)
    if amb_groups:
        return (
            QueryPlan(
                analysis_type="clarification",
                clarification_message=(
                    f"Your question matches multiple category columns: {', '.join(amb_groups)}. Which column did you mean?"
                ),
                clarification_options=amb_groups,
            ),
            True,
        )

    # 5. Time-based monthly trends
    is_trend = any(p in lower for p in _TREND_PATTERNS)
    if is_trend and profile.datetime_columns:
        if not metric_col:
            # Allow "monthly sales trends" -> pick primary sales/revenue metric if present, else first numeric
            for pref in ("revenue", "sales", "amount", "bill_amount", "marks"):
                if pref in profile.numeric_columns:
                    metric_col = pref
                    break
            if not metric_col and profile.numeric_columns:
                metric_col = profile.numeric_columns[0]
        if metric_col:
            return (
                QueryPlan(
                    analysis_type="trend",
                    metric=metric_col,
                    aggregation=agg if agg in ("sum", "avg", "min", "max") else "sum",
                    filters=filters,
                    date_bucket="month",
                    date_column=profile.datetime_columns[0],
                    sort=SortSpec(field="group_by", direction="asc"),
                    chart_type=chart_type or "line",
                ),
                True,
            )

    # 6. Distinct count (e.g. "How many unique customers are there?")
    if agg == "distinct_count" and (metric_col or group_col):
        target = group_col or metric_col
        return (
            QueryPlan(
                analysis_type="aggregation",
                metric=target,
                aggregation="distinct_count",
                filters=filters,
            ),
            True,
        )

    # 7. Top N / Bottom N / Ranked group-by (e.g. "Which region generated the highest revenue?", "top 5 customers")
    is_top_or_bottom = bool(tokens_set & (_MAX_WORDS | _MIN_WORDS))
    limit: Optional[int] = None
    m_top_n = re.search(r"\b(?:top|bottom|first|last)\s+(\d+)\b", nq.cleaned)
    if m_top_n:
        limit = min(max(int(m_top_n.group(1)), 1), 100)
    elif is_top_or_bottom and group_col:
        limit = 1

    if group_col and (is_top_or_bottom or agg is not None or metric_col is not None):
        effective_agg: AggregationOp = agg or "sum"
        if effective_agg in ("max", "min") and is_top_or_bottom:
            # "Which region has the highest revenue?" -> SUM(revenue) GROUP BY region ORDER BY DESC LIMIT 1
            direction = "asc" if (tokens_set & _MIN_WORDS) else "desc"
            effective_agg = "sum" if metric_col else "count"
        else:
            direction = "asc" if (tokens_set & _MIN_WORDS) else "desc"

        if effective_agg != "count" and not metric_col:
            if profile.numeric_columns and ("revenue" in lower or "sales" in lower):
                metric_col = profile.numeric_columns[0]
            else:
                return None, False

        return (
            QueryPlan(
                analysis_type="top_n" if limit else "aggregation",
                metric=metric_col,
                aggregation=effective_agg,
                group_by=[group_col],
                filters=filters,
                sort=SortSpec(field="aggregated_value", direction=direction),
                limit=limit,
                chart_type=chart_type,
            ),
            True,
        )

    # 8. Simple whole-table aggregation (e.g. "How many records?", "What is the total revenue?")
    if agg == "count" and not metric_col:
        return (
            QueryPlan(
                analysis_type="aggregation",
                metric=None,
                aggregation="count",
                filters=filters,
                chart_type=chart_type,
            ),
            True,
        )

    if agg is not None and metric_col:
        return (
            QueryPlan(
                analysis_type="aggregation",
                metric=metric_col,
                aggregation=agg,
                filters=filters,
                chart_type=chart_type,
            ),
            True,
        )

    # Could not parse reliably -> hand off to LLM fallback
    return None, False
