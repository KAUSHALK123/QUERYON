"""Execute validated QueryPlans via DuckDB or Phase 1 analytical services."""

import time
from typing import Any

import duckdb
import numpy as np
import pandas as pd

from app.models import ChartResponse, DatasetProfile
from app.nlp.answer_builder import build_natural_answer
from app.nlp.query_plan import QueryPlan, QueryResponse
from app.nlp.sql_builder import compile_plan_to_sql
from app.services.analytics import build_adaptive_dashboard
from app.services.anomaly import detect_iqr_anomalies
from app.services.data_quality import evaluate_data_quality


def _clean_value(val: Any) -> Any:
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return None
    if isinstance(val, (np.integer,)):
        return int(val)
    if isinstance(val, (np.floating,)):
        return round(float(val), 4)
    return val


def _quality_warnings_for_plan(
    df: pd.DataFrame, profile: DatasetProfile, plan: QueryPlan
) -> list[str]:
    warnings: list[str] = []
    if plan.metric:
        col_prof = next((c for c in profile.columns if c.name == plan.metric), None)
        if col_prof and col_prof.missing_count > 0:
            warnings.append(
                f"Metric '{plan.metric}' has {col_prof.missing_count} missing value(s) ({col_prof.missing_pct}%), excluded from calculation."
            )
    if profile.duplicate_rows > 0:
        warnings.append(f"Dataset contains {profile.duplicate_rows} exact duplicate row(s).")
    return warnings


def execute_query_plan(
    df: pd.DataFrame,
    profile: DatasetProfile,
    question: str,
    plan: QueryPlan,
    route: str,
    llm_called: bool = False,
    tokens_used: int = 0,
    mode: str = "smart",
    scope: str = "entire",
) -> QueryResponse:
    """Run a validated QueryPlan and return a grounded QueryResponse."""
    t0 = time.perf_counter()

    # Clarification or unsupported
    if plan.analysis_type == "clarification":
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route="clarification",
            answer=plan.clarification_message or "Please clarify your question.",
            analytical_method="Ambiguity detection",
            clarification_options=plan.clarification_options,
            llm_called=llm_called,
            tokens_used=tokens_used,
            execution_ms=round((time.perf_counter() - t0) * 1000, 2),
        )

    if plan.analysis_type == "unsupported":
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route="unsupported",
            answer=plan.reason or "This question cannot be safely answered with the supported operations.",
            analytical_method="Plan validation",
            llm_called=llm_called,
            tokens_used=tokens_used,
            execution_ms=round((time.perf_counter() - t0) * 1000, 2),
        )

    # Delegations to Phase 1 services
    if plan.analysis_type == "summary":
        dash = build_adaptive_dashboard(df, profile)
        rows = [{"metric": k.label, "value": k.value, "detail": k.subtitle} for k in dash.kpis]
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route=route,  # type: ignore[arg-type]
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=(
                f"{profile.filename} has {profile.row_count:,} rows, {profile.column_count} columns, "
                f"and {dash.completeness_pct}% cell completeness ({dash.duplicate_rows} duplicate row(s))."
            ),
            columns=["metric", "value", "detail"],
            rows=rows,
            analytical_method="Phase 1 Adaptive Dashboard Profiler (Pandas + DuckDB)",
            provenance={"source_dataset": profile.filename, "scope": f"{scope} ({len(df):,} rows)", "analytical_method": "Adaptive Profiler", "route": route, "mode": mode, "execution_ms": elapsed_ms},
            llm_called=llm_called,
            tokens_used=tokens_used,
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "missing_values":
        qual = evaluate_data_quality(df, profile)
        missing_issues = [i for i in qual.issues if i.issue_type == "missing_values"]
        rows = [
            {"column": i.column, "missing_count": i.count, "missing_pct": i.percentage}
            for i in missing_issues
        ]
        ans = (
            f"Found {qual.total_missing_cells} missing cell(s) across {len(missing_issues)} column(s)."
            if missing_issues
            else "No missing values were found in this dataset."
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route=route,  # type: ignore[arg-type]
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=ans,
            columns=["column", "missing_count", "missing_pct"] if rows else [],
            rows=rows,
            analytical_method="Phase 1 Data Quality Check (Pandas isna)",
            provenance={"source_dataset": profile.filename, "scope": f"{scope} ({len(df):,} rows)", "analytical_method": "Pandas isna()", "route": route, "mode": mode, "execution_ms": elapsed_ms},
            llm_called=llm_called,
            tokens_used=tokens_used,
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "duplicates":
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route=route,  # type: ignore[arg-type]
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=f"Found {profile.duplicate_rows} exact duplicate row(s) out of {profile.row_count:,} total rows.",
            columns=["duplicate_rows", "total_rows"],
            rows=[{"duplicate_rows": profile.duplicate_rows, "total_rows": profile.row_count}],
            analytical_method="Phase 1 Duplicate Detection (Pandas duplicated)",
            provenance={"source_dataset": profile.filename, "scope": f"{scope} ({len(df):,} rows)", "analytical_method": "Pandas duplicated()", "route": route, "mode": mode, "execution_ms": elapsed_ms},
            llm_called=llm_called,
            tokens_used=tokens_used,
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "anomalies":
        anom = detect_iqr_anomalies(df, profile)
        rows = [
            {
                "column": a.column,
                "row_index": a.row_index,
                "value": a.value,
                "lower_bound": a.lower_bound,
                "upper_bound": a.upper_bound,
                "excess_amount": a.excess_amount,
                "direction": a.direction,
                "implication": a.implication,
            }
            for a in anom.anomalies[:25]
        ]
        ans = (
            f"Detected {anom.total_anomalies} statistical outlier(s) using the 1.5x IQR rule."
            if anom.total_anomalies > 0
            else "No statistical outliers were detected in eligible numeric columns."
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route=route,  # type: ignore[arg-type]
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=ans,
            columns=["column", "row_index", "value", "lower_bound", "upper_bound", "excess_amount", "direction", "implication"] if rows else [],
            rows=rows,
            analytical_method="Phase 1 IQR Anomaly Detector (Pandas quantile)",
            assumptions=[anom.note],
            provenance={"source_dataset": profile.filename, "scope": f"{scope} ({len(df):,} rows)", "analytical_method": "1.5x IQR", "route": route, "mode": mode, "execution_ms": elapsed_ms},
            llm_called=llm_called,
            tokens_used=tokens_used,
            execution_ms=elapsed_ms,
        )

    # SQL Execution in DuckDB
    sql, params = compile_plan_to_sql(plan, profile)
    con = duckdb.connect(database=":memory:")
    try:
        con.register("dataset", df)
        cursor = con.execute(sql, params)
        col_names = [desc[0] for desc in cursor.description]
        raw_rows = cursor.fetchall()
    finally:
        con.close()

    rows = [
        {col_names[i]: _clean_value(row[i]) for i in range(len(col_names))}
        for row in raw_rows
    ]

    answer, assumptions = build_natural_answer(plan, profile, rows)
    warnings = _quality_warnings_for_plan(df, profile, plan)

    # Build ChartResponse when chart_type is requested or group_by/trend has >=2 rows
    chart_obj: ChartResponse | None = None
    effective_chart = plan.chart_type
    if not effective_chart and plan.analysis_type == "trend" and len(rows) >= 2:
        effective_chart = "line"
    elif not effective_chart and plan.group_by and len(rows) >= 2 and (plan.limit is None or plan.limit > 1):
        effective_chart = "bar"

    if effective_chart and rows:
        x_key = "period" if "period" in col_names else (plan.group_by[0] if plan.group_by else col_names[0])
        chart_points = [{"x": str(r[x_key]), "y": float(r["aggregated_value"] or 0)} for r in rows]
        if effective_chart == "pie" and any(pt["y"] < 0 for pt in chart_points):
            warnings.append("Pie chart skipped because negative values are present.")
        else:
            chart_obj = ChartResponse(
                dataset_id=profile.dataset_id,
                chart_type=effective_chart,
                title=f"{(plan.aggregation or 'sum').upper()}({plan.metric or 'rows'}) by {x_key}",
                x_label=x_key,
                y_label=f"{(plan.aggregation or 'sum').upper()}({plan.metric or 'rows'})",
                aggregation=plan.aggregation,
                data=chart_points,
                total_points=len(chart_points),
                sampled_or_truncated=False,
            )

    elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
    cols_used = [c for c in ([plan.metric, plan.date_column] + plan.group_by + [f.column for f in plan.filters]) if c]
    provenance = {
        "source_dataset": profile.filename,
        "scope": f"{scope} ({len(df):,} rows)",
        "columns_used": list(dict.fromkeys(cols_used)),
        "filters_applied": [f"{f.column} {f.operator} {f.value}" for f in plan.filters],
        "aggregation": plan.aggregation or ("monthly sum" if plan.analysis_type == "trend" else "none"),
        "grouping": plan.group_by or ([f"{plan.date_column} (YYYY-MM)"] if plan.date_column else []),
        "sorting": (
            f"{plan.sort.field} {plan.sort.direction}" if plan.sort else "none"
        ),
        "analytical_method": "DuckDB Parameterized SQL",
        "route": route,
        "mode": mode,
        "llm_called": llm_called,
        "execution_ms": elapsed_ms,
    }

    return QueryResponse(
        dataset_id=profile.dataset_id,
        filename=profile.filename,
        question=question,
        route=route,  # type: ignore[arg-type]
        mode=mode,  # type: ignore[arg-type]
        scope=scope,
        answer=answer,
        columns=col_names,
        rows=rows,
        sql=sql,
        sql_params=params,
        analytical_method="DuckDB Parameterized SQL",
        chart=chart_obj,
        data_quality_warnings=warnings,
        assumptions=assumptions,
        provenance=provenance,
        llm_called=llm_called,
        tokens_used=tokens_used,
        execution_ms=elapsed_ms,
    )
