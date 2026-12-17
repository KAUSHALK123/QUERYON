"""Safe parameterized DuckDB SQL compiler from validated QueryPlans."""

from typing import Any

from app.models import DatasetProfile
from app.nlp.query_plan import QueryPlan

_AGG_SQL = {
    "sum": "SUM",
    "avg": "AVG",
    "count": "COUNT",
    "distinct_count": "COUNT(DISTINCT {col})",
    "min": "MIN",
    "max": "MAX",
    "median": "MEDIAN",
}


def quote_ident(name: str) -> str:
    """Safely quote a validated column identifier for DuckDB SQL."""
    return '"' + name.replace('"', '""') + '"'


def compile_plan_to_sql(
    plan: QueryPlan, profile: DatasetProfile
) -> tuple[str, list[Any]]:
    """Compile a validated QueryPlan into parameterized SELECT SQL + bound values."""
    params: list[Any] = []
    where_clauses: list[str] = []

    for flt in plan.filters:
        q_col = quote_ident(flt.column)
        if flt.operator == "in" and isinstance(flt.value, list) and flt.value:
            placeholders = ", ".join("LOWER(?)" for _ in flt.value)
            where_clauses.append(f"LOWER(CAST({q_col} AS VARCHAR)) IN ({placeholders})")
            params.extend(str(v) for v in flt.value)
        elif flt.operator == "contains":
            where_clauses.append(f"LOWER(CAST({q_col} AS VARCHAR)) LIKE LOWER(?)")
            params.append(f"%{flt.value}%")
        else:
            where_clauses.append(f"{q_col} {flt.operator} ?")
            params.append(flt.value)

    # Trend grouping (monthly)
    if plan.analysis_type == "trend" or plan.date_bucket == "month":
        date_col = plan.date_column or profile.datetime_columns[0]
        q_date = quote_ident(date_col)
        agg_fn = _AGG_SQL.get(plan.aggregation or "sum", "SUM")
        if plan.derived_multiply:
            c_a, c_b = quote_ident(plan.derived_multiply[0]), quote_ident(plan.derived_multiply[1])
            agg_expr = f"{agg_fn}({c_a} * {c_b})"
            where_clauses.append(f"{c_a} IS NOT NULL AND {c_b} IS NOT NULL")
        else:
            q_metric = quote_ident(plan.metric) if plan.metric else "*"
            agg_expr = f"{agg_fn}({q_metric})"
            if plan.metric:
                where_clauses.append(f"{q_metric} IS NOT NULL")

        where_clauses.append(f"TRY_CAST({q_date} AS TIMESTAMP) IS NOT NULL")
        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

        sql = (
            f"SELECT STRFTIME(TRY_CAST({q_date} AS TIMESTAMP), '%Y-%m') AS period, "
            f"{agg_expr} AS aggregated_value "
            f"FROM dataset {where_sql} "
            f"GROUP BY period ORDER BY period ASC"
        )
        return sql, params

    # Standard aggregation / group-by / top-N
    agg = plan.aggregation or "count"
    if plan.derived_multiply:
        c_a, c_b = quote_ident(plan.derived_multiply[0]), quote_ident(plan.derived_multiply[1])
        agg_fn = _AGG_SQL.get(agg, "SUM")
        agg_expr = f"{agg_fn}({c_a} * {c_b}) AS aggregated_value"
        where_clauses.append(f"{c_a} IS NOT NULL AND {c_b} IS NOT NULL")
    elif agg == "count" and not plan.metric:
        agg_expr = "COUNT(*) AS aggregated_value"
    elif agg == "distinct_count" and plan.metric:
        q_metric = quote_ident(plan.metric)
        agg_expr = f"COUNT(DISTINCT {q_metric}) AS aggregated_value"
    else:
        q_metric = quote_ident(plan.metric)  # type: ignore[arg-type]
        agg_fn = _AGG_SQL[agg]
        agg_expr = f"{agg_fn}({q_metric}) AS aggregated_value"
        where_clauses.append(f"{q_metric} IS NOT NULL")

    group_selects = [quote_ident(g) for g in plan.group_by]
    for g in plan.group_by:
        where_clauses.append(f"{quote_ident(g)} IS NOT NULL")

    select_clause = ", ".join(group_selects + [agg_expr])
    where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
    group_sql = f"GROUP BY {', '.join(group_selects)}" if group_selects else ""

    order_sql = ""
    if plan.sort and group_selects:
        direction = "ASC" if plan.sort.direction == "asc" else "DESC"
        if plan.sort.field == "group_by":
            order_sql = f"ORDER BY {group_selects[0]} {direction}"
        else:
            order_sql = f"ORDER BY aggregated_value {direction}"

    limit_sql = ""
    if plan.limit:
        limit_sql = "LIMIT ?"
        params.append(int(plan.limit))

    parts = [f"SELECT {select_clause}", "FROM dataset", where_sql, group_sql, order_sql, limit_sql]
    sql = " ".join(p for p in parts if p)
    return sql, params
