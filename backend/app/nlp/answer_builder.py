"""Deterministic answer formatting from calculated results."""

from typing import Any

from app.models import DatasetProfile
from app.nlp.query_plan import QueryPlan


def _fmt_num(val: Any) -> str:
    if isinstance(val, (int, float)):
        if float(val).is_integer():
            return f"{int(val):,}"
        return f"{val:,.2f}"
    return str(val)


def build_natural_answer(
    plan: QueryPlan,
    profile: DatasetProfile,
    rows: list[dict[str, Any]],
) -> tuple[str, list[str]]:
    """Generate a factual, template-based answer and list of assumptions."""
    assumptions: list[str] = []
    metric_label = (
        f"{plan.derived_multiply[0]} * {plan.derived_multiply[1]}"
        if plan.derived_multiply
        else (plan.metric or "rows")
    )
    if plan.derived_multiply:
        assumptions.append(
            f"Calculated derived metric as {plan.derived_multiply[0]} × {plan.derived_multiply[1]} (includes negative values/returns if present)."
        )

    if not rows:
        return "No matching rows were found for this query.", assumptions

    if plan.analysis_type == "trend":
        first = rows[0]
        last = rows[-1]
        ans = (
            f"Monthly {plan.aggregation or 'sum'} of {metric_label} spans {len(rows)} period(s) "
            f"from {first.get('period')} ({_fmt_num(first.get('aggregated_value'))}) "
            f"to {last.get('period')} ({_fmt_num(last.get('aggregated_value'))})."
        )
        assumptions.append(f"Grouped '{plan.date_column}' into monthly (YYYY-MM) buckets.")
        return ans, assumptions

    if plan.group_by:
        g_col = plan.group_by[0]
        agg_label = plan.aggregation or "sum"
        top = rows[0]
        top_val = _fmt_num(top.get("aggregated_value"))
        if plan.limit == 1:
            direction_word = "lowest" if (plan.sort and plan.sort.direction == "asc") else "highest"
            ans = f"{top.get(g_col)} has the {direction_word} {agg_label} of {metric_label}: {top_val}."
        else:
            preview = ", ".join(f"{r.get(g_col)} ({_fmt_num(r.get('aggregated_value'))})" for r in rows[:5])
            ans = f"{agg_label.upper()} of {metric_label} by {g_col} ({len(rows)} group(s)): {preview}."
        return ans, assumptions

    # Scalar aggregation
    val = _fmt_num(rows[0].get("aggregated_value"))
    agg_label = plan.aggregation or "count"
    if plan.metric or plan.derived_multiply:
        ans = f"The {agg_label} of {metric_label} is {val}."
    else:
        ans = f"Total matching records: {val}."
    return ans, assumptions
