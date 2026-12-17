"""Independent Pydantic & schema validator for both deterministic and LLM query plans."""

from app.models import DatasetProfile
from app.nlp.query_plan import QueryPlan


class PlanValidationError(ValueError):
    """Raised when a QueryPlan references invalid columns or unsupported operations."""


def validate_query_plan(plan: QueryPlan, profile: DatasetProfile) -> QueryPlan:
    """Validate columns, semantic types, filters, sorting, and chart compatibility."""
    if plan.analysis_type in (
        "clarification",
        "unsupported",
        "dataset_description",
        "important_metrics",
        "chart_explanation",
        "conceptual_help",
        "out_of_scope",
    ):
        return plan

    col_map = {c.name: c for c in profile.columns}

    # Special Phase 1 delegated analyses
    if plan.analysis_type in ("summary", "missing_values", "duplicates", "anomalies"):
        return plan

    if plan.analysis_type == "correlation":
        for c in plan.correlation_columns:
            if c not in col_map or col_map[c].semantic_type != "numeric":
                raise PlanValidationError(f"Correlation requires numeric columns; '{c}' is invalid.")
        return plan

    # Validate group_by columns
    for g_col in plan.group_by:
        if g_col not in col_map:
            raise PlanValidationError(f"Unknown group-by column '{g_col}'.")

    # Validate filters
    for flt in plan.filters:
        if flt.column not in col_map:
            raise PlanValidationError(f"Unknown filter column '{flt.column}'.")
        col_type = col_map[flt.column].semantic_type
        if flt.operator in (">", ">=", "<", "<=") and col_type not in ("numeric", "datetime"):
            raise PlanValidationError(
                f"Operator '{flt.operator}' is not supported on {col_type} column '{flt.column}'."
            )

    # Validate derived multiplication metric (e.g. Quantity * UnitPrice)
    if plan.derived_multiply is not None:
        c_a, c_b = plan.derived_multiply
        if c_a not in col_map or c_b not in col_map:
            raise PlanValidationError(f"Unknown derived metric columns: {c_a}, {c_b}.")
        if col_map[c_a].semantic_type != "numeric" or col_map[c_b].semantic_type != "numeric":
            raise PlanValidationError(f"Derived product requires two numeric columns: {c_a}, {c_b}.")
        return plan

    # Validate metric & aggregation
    if plan.aggregation in ("sum", "avg", "median", "min", "max"):
        if not plan.metric:
            raise PlanValidationError(f"Aggregation '{plan.aggregation}' requires a metric column.")
        if plan.metric not in col_map:
            raise PlanValidationError(f"Unknown metric column '{plan.metric}'.")
        if col_map[plan.metric].semantic_type != "numeric":
            raise PlanValidationError(
                f"Cannot compute {plan.aggregation.upper()} on {col_map[plan.metric].semantic_type} column '{plan.metric}'."
            )
    elif plan.aggregation == "distinct_count":
        if not plan.metric or plan.metric not in col_map:
            raise PlanValidationError("DISTINCT COUNT requires a valid column.")
    elif plan.metric is not None and plan.metric not in col_map:
        raise PlanValidationError(f"Unknown metric column '{plan.metric}'.")

    # Validate trend / date grouping
    if plan.analysis_type == "trend" or plan.date_bucket == "month":
        date_col = plan.date_column or (profile.datetime_columns[0] if profile.datetime_columns else None)
        if not date_col or date_col not in col_map:
            raise PlanValidationError("Time trend analysis requires a valid date/time column.")
        if col_map[date_col].semantic_type != "datetime":
            raise PlanValidationError(f"Column '{date_col}' is not a valid date/time column.")
        plan.date_column = date_col

    # Validate chart compatibility if requested
    if plan.chart_type == "line":
        if not plan.date_column and not (
            len(plan.group_by) == 1 and col_map[plan.group_by[0]].semantic_type in ("datetime", "numeric")
        ):
            raise PlanValidationError("Line chart requires a date/time or numeric X-axis.")
    elif plan.chart_type == "pie":
        if not plan.group_by:
            raise PlanValidationError("Pie chart requires a category (group_by) column.")

    return plan
