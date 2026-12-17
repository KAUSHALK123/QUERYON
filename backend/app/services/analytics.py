"""Adaptive dashboard analytics and paginated data preview using DuckDB & Pandas."""

import math
from typing import Any, Optional

import duckdb
import numpy as np
import pandas as pd

from app.config import MAX_CHART_CATEGORIES, MAX_PREVIEW_PAGE_SIZE
from app.models import (
    CategoryDistribution,
    DashboardResponse,
    DatasetProfile,
    KPICard,
    PreviewResponse,
    TimeTrend,
)


_DISCRETE_CODE_COLS = {
    "yr", "mnth", "holiday", "workingday", "season", "weathersit", "hr", "weekday", "year", "month"
}
_PRIMARY_METRIC_PRIORITY = (
    "cnt", "revenue", "sales", "profit", "total_sales", "marks", "bill_amount",
    "quantity", "amount", "registered", "casual", "unitprice", "temp", "units_sold",
)
_ID_LIKE_CATS = {
    "invoiceno", "invoice_no", "stockcode", "stock_code", "order_id", "transaction_id", "customer_id"
}


def rank_numeric_metrics(profile: DatasetProfile) -> list[str]:
    """Rank numeric columns so primary business metrics precede discrete codes/IDs."""
    preferred: list[str] = []
    regular: list[str] = []
    secondary: list[str] = []
    priority_map = {name: idx for idx, name in enumerate(_PRIMARY_METRIC_PRIORITY)}
    for col in profile.numeric_columns:
        low = col.lower()
        if low in priority_map:
            preferred.append(col)
        elif low in _DISCRETE_CODE_COLS or low.endswith("id") or low.endswith("_id"):
            secondary.append(col)
        else:
            regular.append(col)
    preferred.sort(key=lambda c: priority_map[c.lower()])
    return preferred + regular + secondary


def rank_categorical_dimensions(profile: DatasetProfile) -> list[str]:
    """Rank categorical columns so meaningful groupings precede high-cardinality ID strings."""
    primary: list[str] = []
    fallback: list[str] = []
    threshold = max(200, int(profile.row_count * 0.4)) if profile.row_count > 50 else 1000
    for c_name in profile.categorical_columns:
        c_prof = next((c for c in profile.columns if c.name == c_name), None)
        low = c_name.lower()
        if low in _ID_LIKE_CATS or (c_prof and c_prof.unique_count > threshold):
            fallback.append(c_name)
        else:
            primary.append(c_name)
    # Prefer concise geographical/segment columns like Country ahead of free-text Description when both exist
    primary.sort(key=lambda c: (0 if c.lower() in ("country", "region", "category", "department", "subject") else 1))
    return primary + fallback


def _quote_ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _serialize_rows(df: pd.DataFrame) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for idx, row in df.iterrows():
        item: dict[str, Any] = {"_row_id": int(idx) + 1}
        for col, val in row.items():
            if pd.isna(val):
                item[str(col)] = None
            elif isinstance(val, (np.integer,)):
                item[str(col)] = int(val)
            elif isinstance(val, (np.floating,)):
                item[str(col)] = round(float(val), 4)
            elif isinstance(val, (np.bool_,)):
                item[str(col)] = bool(val)
            elif isinstance(val, pd.Timestamp):
                item[str(col)] = val.isoformat()
            else:
                item[str(col)] = val
        records.append(item)
    return records


def get_data_preview(
    df: pd.DataFrame,
    profile: DatasetProfile,
    page: int = 1,
    page_size: int = 25,
    search: Optional[str] = None,
    sort_by: Optional[str] = None,
    sort_dir: str = "asc",
    filter_col: Optional[str] = None,
    filter_val: Optional[str] = None,
) -> PreviewResponse:
    """Return paginated, searchable, sortable, and filterable preview rows."""
    page = max(page, 1)
    page_size = min(max(page_size, 1), MAX_PREVIEW_PAGE_SIZE)

    working = df

    if filter_col and filter_val is not None and filter_val != "":
        if filter_col not in df.columns:
            raise ValueError(f"Unknown filter column '{filter_col}'.")
        mask = working[filter_col].astype(str).str.lower() == filter_val.strip().lower()
        working = working[mask]

    if search and search.strip():
        needle = search.strip().lower()
        str_df = working.astype(str).apply(lambda s: s.str.lower().str.contains(needle, regex=False, na=False))
        working = working[str_df.any(axis=1)]

    if sort_by:
        if sort_by not in df.columns:
            raise ValueError(f"Unknown sort column '{sort_by}'.")
        ascending = sort_dir.lower() != "desc"
        working = working.sort_values(by=sort_by, ascending=ascending, na_position="last")

    filtered_rows = int(len(working))
    total_pages = max(math.ceil(filtered_rows / page_size), 1)
    page = min(page, total_pages)
    start = (page - 1) * page_size
    end = start + page_size
    page_df = working.iloc[start:end]

    return PreviewResponse(
        dataset_id=profile.dataset_id,
        filename=profile.filename,
        total_rows=profile.row_count,
        filtered_rows=filtered_rows,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
        columns=profile.columns,
        rows=_serialize_rows(page_df),
    )


def build_adaptive_dashboard(df: pd.DataFrame, profile: DatasetProfile) -> DashboardResponse:
    """Compute adaptive KPIs, category distributions, and time trends from real data."""
    total_cells = max(profile.row_count * profile.column_count, 1)
    completeness_pct = round(
        ((total_cells - profile.total_missing_cells) / total_cells) * 100, 2
    )

    kpis: list[KPICard] = [
        KPICard(label="Total Rows", value=profile.row_count, subtitle=f"{profile.column_count} columns"),
        KPICard(label="Data Completeness", value=f"{completeness_pct}%", subtitle=f"{profile.total_missing_cells} missing cells"),
        KPICard(label="Duplicate Rows", value=profile.duplicate_rows, subtitle="Exact row matches"),
    ]

    numeric_summaries = [c for c in profile.columns if c.semantic_type == "numeric"]

    # Add up to 2 adaptive numeric KPI cards using DuckDB (prioritizing true business metrics)
    ranked_metrics = rank_numeric_metrics(profile)
    if ranked_metrics:
        con = duckdb.connect(database=":memory:")
        try:
            con.register("dataset", df)
            for num_col in ranked_metrics[:2]:
                q_col = _quote_ident(num_col)
                row = con.execute(
                    f"SELECT SUM({q_col}) AS total_val, AVG({q_col}) AS avg_val FROM dataset WHERE {q_col} IS NOT NULL"
                ).fetchone()
                if row and row[0] is not None:
                    total_val = round(float(row[0]), 2)
                    avg_val = round(float(row[1]), 2)
                    kpis.append(
                        KPICard(
                            label=f"Total {num_col}",
                            value=total_val,
                            subtitle=f"Avg: {avg_val}",
                        )
                    )
        finally:
            con.close()

    # Category distributions (up to 3 categorical columns with 2..MAX_CHART_CATEGORIES)
    distributions: list[CategoryDistribution] = []
    con = duckdb.connect(database=":memory:")
    try:
        con.register("dataset", df)
        for cat_col in rank_categorical_dimensions(profile)[:3]:
            q_col = _quote_ident(cat_col)
            col_prof = next(c for c in profile.columns if c.name == cat_col)
            rows = con.execute(
                f"""
                SELECT CAST({q_col} AS VARCHAR) AS label, COUNT(*) AS count
                FROM dataset
                WHERE {q_col} IS NOT NULL
                GROUP BY {q_col}
                ORDER BY count DESC, label ASC
                LIMIT ?
                """,
                [MAX_CHART_CATEGORIES],
            ).fetchall()
            if rows:
                distributions.append(
                    CategoryDistribution(
                        column=cat_col,
                        items=[{"label": r[0], "count": int(r[1])} for r in rows],
                        total_categories=col_prof.unique_count,
                        truncated=col_prof.unique_count > MAX_CHART_CATEGORIES,
                    )
                )
    finally:
        con.close()

    # Time trends (only when a valid datetime column and numeric column exist)
    time_trends: list[TimeTrend] = []
    if profile.datetime_columns and ranked_metrics:
        date_col = profile.datetime_columns[0]
        metric_col = ranked_metrics[0]
        temp_df = df[[date_col, metric_col]].copy()
        temp_df[date_col] = pd.to_datetime(temp_df[date_col], errors="coerce", format="mixed")
        temp_df = temp_df.dropna(subset=[date_col, metric_col])
        if not temp_df.empty:
            temp_df["period"] = temp_df[date_col].dt.strftime("%Y-%m")
            grouped = (
                temp_df.groupby("period", as_index=False)[metric_col]
                .sum()
                .sort_values("period")
            )
            points = [
                {"period": str(r["period"]), "value": round(float(r[metric_col]), 2)}
                for _, r in grouped.iterrows()
            ]
            time_trends.append(
                TimeTrend(date_column=date_col, metric_column=metric_col, points=points)
            )

    return DashboardResponse(
        dataset_id=profile.dataset_id,
        filename=profile.filename,
        kpis=kpis,
        numeric_summaries=numeric_summaries,
        category_distributions=distributions,
        time_trends=time_trends,
        duplicate_rows=profile.duplicate_rows,
        total_missing_cells=profile.total_missing_cells,
        completeness_pct=completeness_pct,
    )


def compute_correlation_matrix(df: pd.DataFrame, profile: DatasetProfile) -> dict[str, Any]:
    """Compute Pearson correlations across eligible numeric columns without implying causation."""
    num_cols = profile.numeric_columns
    if len(num_cols) < 2:
        return {
            "dataset_id": profile.dataset_id,
            "columns": num_cols,
            "matrix": [],
            "pairs": [],
            "note": "At least two numerical columns are required for correlation analysis.",
        }

    sub = df[num_cols].dropna()
    if len(sub) < 3:
        return {
            "dataset_id": profile.dataset_id,
            "columns": num_cols,
            "matrix": [],
            "pairs": [],
            "note": "Insufficient complete rows (< 3) to compute reliable correlations.",
        }

    corr = sub.corr(method="pearson").round(3)
    matrix: list[dict[str, Any]] = []
    for row_col in num_cols:
        entry: dict[str, Any] = {"column": row_col}
        for col_name in num_cols:
            val = corr.loc[row_col, col_name]
            entry[col_name] = None if pd.isna(val) else float(val)
        matrix.append(entry)

    pairs: list[dict[str, Any]] = []
    for i, c1 in enumerate(num_cols):
        for c2 in num_cols[i + 1 :]:
            val = corr.loc[c1, c2]
            if pd.isna(val):
                continue
            r_val = float(val)
            abs_r = abs(r_val)
            strength = "strong" if abs_r >= 0.7 else ("moderate" if abs_r >= 0.4 else "weak")
            direction = "positive" if r_val >= 0 else "negative"
            pairs.append(
                {
                    "col_a": c1,
                    "col_b": c2,
                    "r": r_val,
                    "strength": strength,
                    "direction": direction,
                }
            )
    pairs.sort(key=lambda p: abs(p["r"]), reverse=True)

    return {
        "dataset_id": profile.dataset_id,
        "columns": num_cols,
        "matrix": matrix,
        "pairs": pairs,
        "note": "Pearson r measures linear association on complete rows; correlation does not imply causation.",
    }
