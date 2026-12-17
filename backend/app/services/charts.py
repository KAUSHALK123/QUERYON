"""Validated chart data generation for Bar, Line, Pie, and Scatter charts."""

from typing import Any

import duckdb
import pandas as pd

from app.config import MAX_CHART_CATEGORIES, MAX_SCATTER_POINTS
from app.models import ChartRequest, ChartResponse, DatasetProfile


class ChartValidationError(ValueError):
    """Raised when requested columns are incompatible with the chart type."""


def _quote_ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def generate_chart_data(
    df: pd.DataFrame,
    profile: DatasetProfile,
    req: ChartRequest,
) -> ChartResponse:
    """Validate column compatibility and compute chart series using DuckDB/Pandas."""
    col_map = {c.name: c for c in profile.columns}

    if req.x_column not in col_map:
        raise ChartValidationError(f"Column '{req.x_column}' does not exist in dataset.")
    x_prof = col_map[req.x_column]

    y_prof = None
    if req.y_column:
        if req.y_column not in col_map:
            raise ChartValidationError(f"Column '{req.y_column}' does not exist in dataset.")
        y_prof = col_map[req.y_column]

    if req.filter_column and req.filter_column not in col_map:
        raise ChartValidationError(f"Filter column '{req.filter_column}' does not exist.")

    # Apply optional filter safely
    working = df
    if req.filter_column and req.filter_value is not None and req.filter_value != "":
        mask = working[req.filter_column].astype(str).str.lower() == req.filter_value.strip().lower()
        working = working[mask]
        if working.empty:
            raise ChartValidationError(
                f"No rows match filter {req.filter_column} = '{req.filter_value}'."
            )

    # Scatter plot: requires two numeric columns
    if req.chart_type == "scatter":
        if not y_prof:
            raise ChartValidationError("Scatter plot requires both X and Y columns.")
        if x_prof.semantic_type != "numeric" or y_prof.semantic_type != "numeric":
            raise ChartValidationError(
                "Scatter plot requires both X and Y columns to be numeric."
            )
        clean = working[[req.x_column, req.y_column]].dropna()
        if clean.empty:
            raise ChartValidationError("No non-null pairs available for scatter plot.")

        cap = MAX_SCATTER_POINTS if req.limit == 25 else min(req.limit, MAX_SCATTER_POINTS)
        truncated = len(clean) > cap
        if truncated:
            clean = clean.sample(n=cap, random_state=42)

        data = [
            {
                "x": round(float(r[req.x_column]), 4),
                "y": round(float(r[req.y_column]), 4),
            }
            for _, r in clean.iterrows()
        ]
        return ChartResponse(
            dataset_id=profile.dataset_id,
            chart_type="scatter",
            title=f"{req.y_column} vs {req.x_column}",
            x_label=req.x_column,
            y_label=req.y_column,
            aggregation=None,
            data=data,
            total_points=len(data),
            sampled_or_truncated=truncated,
            disclosure=(
                f"Sampled {cap} points from {len(working)} rows for readability."
                if truncated
                else None
            ),
        )

    # Line chart: requires datetime or numeric X axis (not random categorical text)
    if req.chart_type == "line":
        if x_prof.semantic_type not in ("datetime", "numeric"):
            raise ChartValidationError(
                f"Line chart requires a date/time or numeric X-axis; '{req.x_column}' is {x_prof.semantic_type}."
            )

    # Y-column validation for non-count aggregations
    if req.aggregation != "count":
        if not y_prof:
            raise ChartValidationError(
                f"Aggregation '{req.aggregation}' requires a Y column."
            )
        if y_prof.semantic_type != "numeric":
            raise ChartValidationError(
                f"Aggregation '{req.aggregation}' requires a numeric Y column; '{req.y_column}' is {y_prof.semantic_type}."
            )

    agg_sql_map = {
        "sum": "SUM",
        "avg": "AVG",
        "count": "COUNT",
        "min": "MIN",
        "max": "MAX",
    }
    sql_fn = agg_sql_map[req.aggregation]

    # Chronological sorting for datetime X-axis
    if x_prof.semantic_type == "datetime":
        temp = working.copy()
        temp["_parsed_dt"] = pd.to_datetime(temp[req.x_column], errors="coerce", format="mixed")
        temp = temp.dropna(subset=["_parsed_dt"])
        if temp.empty:
            raise ChartValidationError(f"No valid dates found in '{req.x_column}'.")
        temp["_bucket"] = temp["_parsed_dt"].dt.strftime("%Y-%m")
        x_expr = "_bucket"
        order_clause = "ORDER BY _bucket ASC"
        reg_df = temp
    else:
        x_expr = _quote_ident(req.x_column)
        order_clause = (
            "ORDER BY x ASC" if x_prof.semantic_type == "numeric" else "ORDER BY y DESC"
        )
        reg_df = working

    if req.aggregation == "count":
        y_expr = "*" if not req.y_column else _quote_ident(req.y_column)
        y_label = "Row Count" if not req.y_column else f"Count of {req.y_column}"
    else:
        y_expr = _quote_ident(req.y_column)  # type: ignore[arg-type]
        y_label = f"{req.aggregation.upper()}({req.y_column})"

    cap = min(req.limit, MAX_CHART_CATEGORIES) if req.chart_type in ("bar", "pie") else req.limit

    con = duckdb.connect(database=":memory:")
    try:
        con.register("dataset", reg_df)
        query = f"""
            SELECT CAST({x_expr} AS VARCHAR) AS x, {sql_fn}({y_expr}) AS y
            FROM dataset
            WHERE {x_expr} IS NOT NULL
            GROUP BY {x_expr}
            {order_clause}
            LIMIT ?
        """
        rows = con.execute(query, [cap + 1]).fetchall()
    finally:
        con.close()

    truncated = len(rows) > cap
    rows = rows[:cap]

    if not rows:
        raise ChartValidationError("No data points available for the selected chart configuration.")

    data: list[dict[str, Any]] = []
    for x_val, y_val in rows:
        if y_val is None:
            continue
        num_y = round(float(y_val), 4)
        if req.chart_type == "pie" and num_y < 0:
            raise ChartValidationError(
                "Pie charts cannot display negative values. Use a Bar chart instead."
            )
        data.append({"x": str(x_val), "y": num_y})

    if not data:
        raise ChartValidationError("All aggregated values were null.")

    return ChartResponse(
        dataset_id=profile.dataset_id,
        chart_type=req.chart_type,
        title=f"{y_label} by {req.x_column}",
        x_label=req.x_column,
        y_label=y_label,
        aggregation=req.aggregation,
        data=data,
        total_points=len(data),
        sampled_or_truncated=truncated,
        disclosure=(
            f"Showing top {cap} categories for readability." if truncated else None
        ),
    )
