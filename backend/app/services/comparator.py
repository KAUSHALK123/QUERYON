"""Side-by-side multi-dataset comparison (distinct from SQL JOINs)."""

from typing import Any

import pandas as pd

from app.models import DatasetProfile
from app.services.analytics import rank_categorical_dimensions, rank_numeric_metrics
from app.services.anomaly import detect_iqr_anomalies
from app.services.data_quality import evaluate_data_quality


def compare_datasets_side_by_side(
    df_a: pd.DataFrame,
    prof_a: DatasetProfile,
    df_b: pd.DataFrame,
    prof_b: DatasetProfile,
) -> dict[str, Any]:
    """Compare two authorized datasets side-by-side on schema, quality, anomalies, metrics, and trends."""
    qual_a = evaluate_data_quality(df_a, prof_a)
    qual_b = evaluate_data_quality(df_b, prof_b)
    anom_a = detect_iqr_anomalies(df_a, prof_a)
    anom_b = detect_iqr_anomalies(df_b, prof_b)

    cols_a = {c.name: c for c in prof_a.columns}
    cols_b = {c.name: c for c in prof_b.columns}
    shared_names = sorted(set(cols_a) & set(cols_b))

    compatible_numeric = [
        name
        for name in shared_names
        if cols_a[name].semantic_type == "numeric"
        and cols_b[name].semantic_type == "numeric"
        and name not in prof_a.identifier_columns
        and name not in prof_b.identifier_columns
    ]

    metric_comparisons: list[dict[str, Any]] = []
    for m in compatible_numeric:
        s_a = pd.to_numeric(df_a[m], errors="coerce").dropna()
        s_b = pd.to_numeric(df_b[m], errors="coerce").dropna()
        sum_a = float(s_a.sum()) if not s_a.empty else 0.0
        sum_b = float(s_b.sum()) if not s_b.empty else 0.0
        mean_a = float(s_a.mean()) if not s_a.empty else 0.0
        mean_b = float(s_b.mean()) if not s_b.empty else 0.0
        pct_sum = round(((sum_b - sum_a) / abs(sum_a)) * 100, 2) if sum_a != 0 else None
        pct_mean = round(((mean_b - mean_a) / abs(mean_a)) * 100, 2) if mean_a != 0 else None
        metric_comparisons.append(
            {
                "metric": m,
                "sum_a": round(sum_a, 2),
                "sum_b": round(sum_b, 2),
                "pct_diff_sum": pct_sum,
                "mean_a": round(mean_a, 2),
                "mean_b": round(mean_b, 2),
                "pct_diff_mean": pct_mean,
            }
        )

    # Category comparison chart when both share a categorical dimension + metric
    ranked_cats_a = rank_categorical_dimensions(prof_a)
    shared_cats = [c for c in ranked_cats_a if c in cols_b and cols_b[c].semantic_type == "categorical"]
    ranked_nums_a = rank_numeric_metrics(prof_a)
    primary_metric = next((m for m in ranked_nums_a if m in compatible_numeric), compatible_numeric[0] if compatible_numeric else None)

    category_chart: list[dict[str, Any]] = []
    category_col = shared_cats[0] if shared_cats else None
    if category_col and primary_metric:
        g_a = df_a.groupby(category_col, dropna=True)[primary_metric].sum()
        g_b = df_b.groupby(category_col, dropna=True)[primary_metric].sum()
        cats = sorted(set(g_a.index.astype(str)) | set(g_b.index.astype(str)))[:12]
        for cat in cats:
            category_chart.append(
                {
                    "category": cat,
                    "value_a": round(float(g_a.get(cat, 0.0)), 2),
                    "value_b": round(float(g_b.get(cat, 0.0)), 2),
                }
            )

    # Trend comparison chart when both share a datetime column + metric
    shared_dates = [
        c for c in prof_a.datetime_columns if c in cols_b and cols_b[c].semantic_type == "datetime"
    ]
    trend_chart: list[dict[str, Any]] = []
    date_col = shared_dates[0] if shared_dates else None
    if date_col and primary_metric:
        ta = df_a[[date_col, primary_metric]].copy()
        tb = df_b[[date_col, primary_metric]].copy()
        ta["_p"] = pd.to_datetime(ta[date_col], errors="coerce").dt.strftime("%Y-%m")
        tb["_p"] = pd.to_datetime(tb[date_col], errors="coerce").dt.strftime("%Y-%m")
        ga = ta.dropna(subset=["_p"]).groupby("_p")[primary_metric].sum()
        gb = tb.dropna(subset=["_p"]).groupby("_p")[primary_metric].sum()
        for p in sorted(set(ga.index) | set(gb.index)):
            trend_chart.append(
                {
                    "period": p,
                    "value_a": round(float(ga.get(p, 0.0)), 2) if p in ga.index else None,
                    "value_b": round(float(gb.get(p, 0.0)), 2) if p in gb.index else None,
                }
            )

    summary_parts = [
        f"Compared {prof_a.filename} ({prof_a.row_count:,} rows, {qual_a.completeness_pct}% complete, {anom_a.total_anomalies} outliers) "
        f"with {prof_b.filename} ({prof_b.row_count:,} rows, {qual_b.completeness_pct}% complete, {anom_b.total_anomalies} outliers).",
        f"Found {len(shared_names)} shared column(s) and {len(compatible_numeric)} compatible numeric metric(s).",
    ]
    if metric_comparisons:
        top_m = metric_comparisons[0]
        pct_txt = f" ({top_m['pct_diff_sum']:+.2f}%)" if top_m["pct_diff_sum"] is not None else ""
        summary_parts.append(
            f"Primary shared metric '{top_m['metric']}': total {top_m['sum_a']:,.2f} vs {top_m['sum_b']:,.2f}{pct_txt}; "
            f"average {top_m['mean_a']:,.2f} vs {top_m['mean_b']:,.2f}."
        )

    return {
        "dataset_a": {
            "dataset_id": prof_a.dataset_id,
            "filename": prof_a.filename,
            "row_count": prof_a.row_count,
            "column_count": prof_a.column_count,
            "missing_cells": qual_a.total_missing_cells,
            "completeness_pct": qual_a.completeness_pct,
            "duplicate_rows": qual_a.duplicate_rows,
            "anomaly_count": anom_a.total_anomalies,
        },
        "dataset_b": {
            "dataset_id": prof_b.dataset_id,
            "filename": prof_b.filename,
            "row_count": prof_b.row_count,
            "column_count": prof_b.column_count,
            "missing_cells": qual_b.total_missing_cells,
            "completeness_pct": qual_b.completeness_pct,
            "duplicate_rows": qual_b.duplicate_rows,
            "anomaly_count": anom_b.total_anomalies,
        },
        "shared_columns": shared_names,
        "compatible_numeric_columns": compatible_numeric,
        "metric_comparisons": metric_comparisons,
        "category_column": category_col,
        "primary_metric": primary_metric,
        "category_chart": category_chart,
        "date_column": date_col,
        "trend_chart": trend_chart,
        "summary": " ".join(summary_parts),
    }
