"""Controlled sequential Workflow Studio execution engine reusing validated Phase 1-4 tools."""

import time
from typing import Any, Literal, Optional

import pandas as pd
from pydantic import BaseModel, Field

from app.models import ChartRequest, ChartResponse, DatasetProfile
from app.nlp.code_generator import generate_equivalent_pandas_code
from app.nlp.query_plan import QueryPlan, SortSpec
from app.nlp.sql_builder import compile_plan_to_sql
from app.services.analytics import (
    build_adaptive_dashboard,
    compute_correlation_matrix,
    rank_categorical_dimensions,
    rank_numeric_metrics,
)
from app.services.anomaly import detect_iqr_anomalies
from app.services.charts import ChartValidationError, generate_chart_data
from app.services.chart_comparator import compare_charts
from app.services.cleaner import CleaningRequest, apply_cleaning_operations
from app.services.comparator import compare_datasets_side_by_side
from app.services.data_quality import evaluate_data_quality
from app.services.insights import generate_dataset_insights

MAX_WORKFLOW_STEPS = 10

StepType = Literal[
    "profile_dataset",
    "check_quality",
    "detect_anomalies",
    "calculate_kpis",
    "category_comparison",
    "time_trend",
    "correlation_analysis",
    "generate_chart",
    "generate_summary",
    "export_report",
    "cleaning_preview",
    "compare_datasets",
    "generate_code",
    "compare_charts",
]

ALLOWED_STEP_TYPES: set[str] = {
    "profile_dataset",
    "check_quality",
    "detect_anomalies",
    "calculate_kpis",
    "category_comparison",
    "time_trend",
    "correlation_analysis",
    "generate_chart",
    "generate_summary",
    "export_report",
    "cleaning_preview",
    "compare_datasets",
    "generate_code",
    "compare_charts",
}


class WorkflowStepDef(BaseModel):
    type: StepType
    config: dict[str, Any] = Field(default_factory=dict)


PREBUILT_WORKFLOWS: list[dict[str, Any]] = [
    {
        "workflow_id": "wf_complete",
        "name": "Complete Dataset Analysis",
        "description": "Inspect schema, calculate KPIs, find patterns, generate charts, and summarize.",
        "required_capabilities": ["any_dataset"],
        "steps": [
            {"type": "profile_dataset", "config": {}},
            {"type": "calculate_kpis", "config": {}},
            {"type": "category_comparison", "config": {}},
            {"type": "generate_chart", "config": {}},
            {"type": "generate_summary", "config": {}},
        ],
    },
    {
        "workflow_id": "wf_health",
        "name": "Data Health Check",
        "description": "Detect missing values, duplicates, inconsistent types, and IQR anomalies (0 LLM calls).",
        "required_capabilities": ["any_dataset"],
        "steps": [
            {"type": "profile_dataset", "config": {}},
            {"type": "check_quality", "config": {}},
            {"type": "detect_anomalies", "config": {}},
        ],
    },
    {
        "workflow_id": "wf_performance",
        "name": "Business Performance Analysis",
        "description": "Analyze primary metrics, top categories, time trends (when dates exist), and insights.",
        "required_capabilities": ["numeric"],
        "steps": [
            {"type": "calculate_kpis", "config": {}},
            {"type": "category_comparison", "config": {}},
            {"type": "time_trend", "config": {}},
            {"type": "detect_anomalies", "config": {}},
            {"type": "generate_summary", "config": {}},
        ],
    },
    {
        "workflow_id": "wf_statistical",
        "name": "Statistical Analysis",
        "description": "Descriptive KPIs, Pearson correlation matrix, and 1.5x IQR outlier inspection.",
        "required_capabilities": ["numeric"],
        "steps": [
            {"type": "calculate_kpis", "config": {}},
            {"type": "correlation_analysis", "config": {}},
            {"type": "detect_anomalies", "config": {}},
            {"type": "generate_summary", "config": {}},
        ],
    },
    {
        "workflow_id": "wf_cleaning",
        "name": "Data Cleaning Preview",
        "description": "Inspect quality issues and preview non-destructive cleaning without altering original data.",
        "required_capabilities": ["any_dataset"],
        "steps": [
            {"type": "check_quality", "config": {}},
            {"type": "cleaning_preview", "config": {}},
        ],
    },
    {
        "workflow_id": "wf_executive",
        "name": "Executive Report Studio",
        "description": "Transform analytical findings into a professional PDF report with embedded charts.",
        "required_capabilities": ["any_dataset"],
        "steps": [
            {"type": "profile_dataset", "config": {}},
            {"type": "calculate_kpis", "config": {}},
            {"type": "generate_chart", "config": {}},
            {"type": "check_quality", "config": {}},
            {"type": "detect_anomalies", "config": {}},
            {"type": "generate_summary", "config": {}},
            {"type": "export_report", "config": {}},
        ],
    },
    {
        "workflow_id": "wf_analysis_to_code",
        "name": "Analysis to Code",
        "description": "Turn analytical results into reproducible SQL and Python scripts with .sql and .py exports.",
        "required_capabilities": ["any_dataset"],
        "steps": [
            {"type": "profile_dataset", "config": {}},
            {"type": "generate_code", "config": {}},
        ],
    },
    {
        "workflow_id": "wf_visual_intelligence",
        "name": "Visual Intelligence — Chart Comparison",
        "description": "Create multiple visualizations, validate compatibility, compare results, and export a PDF report.",
        "required_capabilities": ["any_dataset"],
        "steps": [
            {"type": "profile_dataset", "config": {}},
            {"type": "generate_chart", "config": {}},
            {"type": "category_comparison", "config": {}},
            {"type": "compare_charts", "config": {}},
            {"type": "generate_summary", "config": {}},
            {"type": "export_report", "config": {}},
        ],
    },
    {
        "workflow_id": "wf_comparison",
        "name": "Multi-Dataset Intelligence",
        "description": "Compare multiple datasets side-by-side and discover meaningful metric and quality differences.",
        "required_capabilities": ["two_datasets"],
        "steps": [
            {"type": "profile_dataset", "config": {}},
            {"type": "compare_datasets", "config": {}},
        ],
    },
]

BUILTIN_PROMPT_TEMPLATES: list[dict[str, str]] = [
    {"prompt_id": "tpl_1", "title": "Dataset overview", "prompt_text": "What is this dataset about?", "category": "overview"},
    {"prompt_id": "tpl_2", "title": "Important findings", "prompt_text": "Summarize the most important findings in this dataset.", "category": "insights"},
    {"prompt_id": "tpl_3", "title": "Data quality check", "prompt_text": "What is missing or duplicated in this dataset?", "category": "quality"},
    {"prompt_id": "tpl_4", "title": "Detect outliers", "prompt_text": "Detect statistical anomalies using the IQR rule.", "category": "anomalies"},
    {"prompt_id": "tpl_5", "title": "Compare top & bottom", "prompt_text": "Compare the strongest and weakest categories.", "category": "comparison"},
    {"prompt_id": "tpl_6", "title": "Explain active chart", "prompt_text": "Explain this chart for a business manager.", "category": "charts"},
]


def execute_workflow_steps(
    df: pd.DataFrame,
    profile: DatasetProfile,
    workflow_name: str,
    steps: list[WorkflowStepDef],
    *,
    secondary_df: Optional[pd.DataFrame] = None,
    secondary_profile: Optional[DatasetProfile] = None,
    metric_override: Optional[str] = None,
    category_override: Optional[str] = None,
) -> dict[str, Any]:
    """Execute approved analytical steps sequentially and return real traces + outputs."""
    if len(steps) > MAX_WORKFLOW_STEPS:
        raise ValueError(f"Workflow exceeds maximum limit of {MAX_WORKFLOW_STEPS} steps.")

    t_start = time.perf_counter()
    trace: list[dict[str, Any]] = []
    charts: list[ChartResponse] = []
    findings: list[str] = []
    tables: list[dict[str, Any]] = []
    report_ready = False
    overall_status = "completed"

    num_ranked = rank_numeric_metrics(profile)
    cat_ranked = rank_categorical_dimensions(profile)
    primary_metric = metric_override if (metric_override and metric_override in profile.numeric_columns) else (num_ranked[0] if num_ranked else None)
    primary_cat = category_override if (category_override and category_override in profile.categorical_columns) else (cat_ranked[0] if cat_ranked else None)

    for idx, step in enumerate(steps, 1):
        st0 = time.perf_counter()
        stype = step.type
        step_rec: dict[str, Any] = {
            "step_number": idx,
            "tool_name": stype,
            "status": "completed",
            "engine": "pandas",
            "duration_ms": 0.0,
            "summary": "",
            "error": None,
        }

        try:
            if stype == "profile_dataset":
                step_rec["summary"] = (
                    f"Inspected {profile.filename}: {profile.row_count:,} rows × {profile.column_count} cols "
                    f"({len(profile.numeric_columns)} numeric, {len(profile.categorical_columns)} categorical, "
                    f"{len(profile.datetime_columns)} datetime)."
                )
                findings.append(step_rec["summary"])

            elif stype == "check_quality":
                qual = evaluate_data_quality(df, profile)
                step_rec["summary"] = (
                    f"Completeness {qual.completeness_pct}%, {qual.total_missing_cells:,} missing cells, "
                    f"{qual.duplicate_rows:,} duplicate rows, {len(qual.issues)} issue(s)."
                )
                findings.append(step_rec["summary"])
                if qual.issues:
                    tables.append({
                        "title": "Data Quality Findings",
                        "columns": ["column", "issue_type", "severity", "count", "description"],
                        "rows": [
                            {
                                "column": i.column or "dataset",
                                "issue_type": i.issue_type,
                                "severity": i.severity,
                                "count": i.count,
                                "description": i.description,
                            }
                            for i in qual.issues[:10]
                        ],
                    })

            elif stype == "detect_anomalies":
                anom = detect_iqr_anomalies(df, profile)
                step_rec["summary"] = f"1.5x IQR scan flagged {anom.total_anomalies:,} outlier(s)."
                findings.append(step_rec["summary"])
                if anom.anomalies:
                    tables.append({
                        "title": "IQR Statistical Outliers (Top 10)",
                        "columns": ["column", "row_index", "value", "lower_bound", "upper_bound"],
                        "rows": [
                            {
                                "column": a.column,
                                "row_index": a.row_index,
                                "value": a.value,
                                "lower_bound": a.lower_bound,
                                "upper_bound": a.upper_bound,
                            }
                            for a in anom.anomalies[:10]
                        ],
                    })

            elif stype == "calculate_kpis":
                dash = build_adaptive_dashboard(df, profile)
                step_rec["engine"] = "duckdb/pandas"
                step_rec["summary"] = f"Computed {len(dash.kpis)} KPI card(s) and {len(dash.numeric_summaries)} numeric summary(ies)."
                if dash.numeric_summaries:
                    tables.append({
                        "title": "Numeric Column Summaries",
                        "columns": ["column", "mean", "median", "min", "max", "std"],
                        "rows": [
                            {
                                "column": s.name,
                                "mean": s.mean,
                                "median": s.median,
                                "min": s.min_value,
                                "max": s.max_value,
                                "std": s.std,
                            }
                            for s in dash.numeric_summaries[:10]
                        ],
                    })

            elif stype == "category_comparison":
                if not primary_cat:
                    step_rec["status"] = "skipped"
                    step_rec["summary"] = "Skipped: dataset has no suitable categorical column."
                else:
                    step_rec["engine"] = "duckdb"
                    agg = "sum" if primary_metric else "count"
                    ch = generate_chart_data(
                        df,
                        profile,
                        ChartRequest(
                            chart_type="bar",
                            x_column=primary_cat,
                            y_column=primary_metric,
                            aggregation=agg,
                            limit=10,
                        ),
                    )
                    charts.append(ch)
                    top_lbl = ch.data[0]["x"] if ch.data else "N/A"
                    top_val = ch.data[0]["y"] if ch.data else 0
                    step_rec["summary"] = f"Grouped {primary_metric or 'rows'} by {primary_cat}; highest is '{top_lbl}' ({top_val:,.2f})."
                    findings.append(step_rec["summary"])

            elif stype == "time_trend":
                if not profile.datetime_columns:
                    step_rec["status"] = "skipped"
                    step_rec["summary"] = "Skipped: dataset contains no datetime columns (cannot fabricate time trends)."
                else:
                    step_rec["engine"] = "duckdb"
                    dcol = profile.datetime_columns[0]
                    agg = "sum" if primary_metric else "count"
                    ch = generate_chart_data(
                        df,
                        profile,
                        ChartRequest(
                            chart_type="line",
                            x_column=dcol,
                            y_column=primary_metric,
                            aggregation=agg,
                            limit=24,
                        ),
                    )
                    charts.append(ch)
                    step_rec["summary"] = f"Computed monthly trend over {dcol} ({len(ch.data)} period(s))."
                    findings.append(step_rec["summary"])

            elif stype == "correlation_analysis":
                if len(profile.numeric_columns) < 2:
                    step_rec["status"] = "skipped"
                    step_rec["summary"] = "Skipped: requires at least 2 numeric columns."
                else:
                    corr = compute_correlation_matrix(df, profile)
                    pairs = corr.get("pairs", [])
                    step_rec["summary"] = (
                        f"Computed Pearson correlations across {len(corr.get('columns', []))} numeric columns "
                        f"(correlation does not imply causation)."
                    )
                    if pairs:
                        tables.append({
                            "title": "Top Pearson Correlations",
                            "columns": ["col_a", "col_b", "r", "strength", "direction"],
                            "rows": pairs[:8],
                        })

            elif stype == "generate_chart":
                step_rec["engine"] = "duckdb"
                if primary_cat:
                    ch = generate_chart_data(
                        df,
                        profile,
                        ChartRequest(
                            chart_type="bar",
                            x_column=primary_cat,
                            y_column=primary_metric,
                            aggregation="sum" if primary_metric else "count",
                            limit=10,
                        ),
                    )
                    charts.append(ch)
                    step_rec["summary"] = f"Generated {ch.chart_type} chart: {ch.title}."
                elif len(profile.numeric_columns) >= 2:
                    ch = generate_chart_data(
                        df,
                        profile,
                        ChartRequest(
                            chart_type="scatter",
                            x_column=profile.numeric_columns[0],
                            y_column=profile.numeric_columns[1],
                            aggregation="none",
                            limit=250,
                        ),
                    )
                    charts.append(ch)
                    step_rec["summary"] = f"Generated scatter chart: {ch.title}."
                else:
                    step_rec["status"] = "skipped"
                    step_rec["summary"] = "Skipped: no suitable categorical or numeric columns for charting."

            elif stype == "generate_summary":
                ins = generate_dataset_insights(df, profile)
                step_rec["summary"] = f"Generated {len(ins.insights)} deterministic insight(s)."
                for item in ins.insights[:4]:
                    findings.append(f"{item.title}: {item.summary}")

            elif stype == "cleaning_preview":
                _, summary = apply_cleaning_operations(
                    df,
                    CleaningRequest(drop_duplicates=True, trim_whitespace=True, preview_only=True),
                )
                step_rec["status"] = "requires_approval"
                step_rec["summary"] = (
                    f"Previewed non-destructive cleaning: {summary.get('duplicates_removed', 0)} duplicate(s) removable, "
                    f"{summary.get('rows_before', len(df)):,} -> {summary.get('rows_after', len(df)):,} rows. Original dataset untouched."
                )
                findings.append(step_rec["summary"])

            elif stype == "export_report":
                report_ready = True
                step_rec["summary"] = f"Report data ready for {profile.filename} (downloadable HTML/print-PDF)."

            elif stype == "generate_code":
                step_rec["engine"] = "duckdb/pandas"
                plan = QueryPlan(
                    analysis_type="aggregation",
                    metric=primary_metric,
                    aggregation="sum" if primary_metric else "count",
                    group_by=[primary_cat] if primary_cat else [],
                    sort=SortSpec(field="aggregated_value", direction="desc") if primary_cat else None,
                    limit=10 if primary_cat else None,
                )
                sql_str, params = compile_plan_to_sql(plan, profile)
                py_str, _ = generate_equivalent_pandas_code(plan, profile)
                step_rec["summary"] = f"Generated DuckDB SQL and equivalent Pandas script for {profile.filename}."
                findings.append(f"SQL:\n{sql_str}\n\nPython (Pandas):\n{py_str or ''}")

            elif stype == "compare_charts":
                step_rec["engine"] = "duckdb/pandas"
                if len(charts) < 2:
                    step_rec["status"] = "skipped"
                    step_rec["summary"] = "Skipped: fewer than 2 charts were generated for comparison."
                else:
                    cmp_out = compare_charts([c.model_dump() for c in charts[:2]])
                    step_rec["summary"] = cmp_out["summary"]
                    findings.append(cmp_out["summary"])
                    if cmp_out.get("overlap_rows"):
                        tables.append({
                            "title": "Chart Comparison Differences",
                            "columns": ["category", "chart_1_value", "chart_2_value", "abs_diff", "pct_diff"],
                            "rows": cmp_out["overlap_rows"][:10],
                        })

            elif stype == "compare_datasets":
                if secondary_df is None or secondary_profile is None:
                    step_rec["status"] = "failed"
                    step_rec["error"] = "Multi-Dataset Intelligence requires selecting a second authorized dataset."
                    step_rec["summary"] = step_rec["error"]
                    overall_status = "failed"
                else:
                    cmp_res = compare_datasets_side_by_side(df, profile, secondary_df, secondary_profile)
                    step_rec["summary"] = cmp_res["summary"]
                    if cmp_res["metric_comparisons"]:
                        tables.append({
                            "title": f"Compatible Metric Comparison ({profile.filename} vs {secondary_profile.filename})",
                            "columns": ["metric", "sum_a", "sum_b", "pct_diff_sum", "mean_a", "mean_b"],
                            "rows": cmp_res["metric_comparisons"][:10],
                        })
                    if cmp_res["category_chart"]:
                        charts.append(
                            ChartResponse(
                                dataset_id=profile.dataset_id,
                                chart_type="bar",
                                title=f"{cmp_res['primary_metric']} by {cmp_res['category_column']} ({secondary_profile.filename})",
                                x_label=cmp_res["category_column"],
                                y_label=cmp_res["primary_metric"],
                                aggregation="sum",
                                data=[{"x": pt["category"], "y": pt["value_b"]} for pt in cmp_res["category_chart"]],
                                total_points=len(cmp_res["category_chart"]),
                                sampled_or_truncated=False,
                            )
                        )
                    findings.append(cmp_res["summary"])

        except (ChartValidationError, ValueError, Exception) as exc:
            step_rec["status"] = "failed"
            step_rec["error"] = str(exc)
            step_rec["summary"] = f"Step failed: {exc}"
            overall_status = "failed"

        step_rec["duration_ms"] = round((time.perf_counter() - st0) * 1000, 2)
        trace.append(step_rec)
        if step_rec["status"] == "failed":
            break

    total_ms = round((time.perf_counter() - t_start) * 1000, 2)
    summary_text = (
        f"Workflow '{workflow_name}' {overall_status} on {profile.filename} "
        f"({len(trace)} step(s) in {total_ms} ms, 0 LLM calls)."
    )
    return {
        "status": overall_status,
        "trace": trace,
        "charts": [c.model_dump() for c in charts],
        "tables": tables,
        "findings": findings,
        "summary": summary_text,
        "report_ready": report_ready,
        "llm_calls": 0,
        "tokens_used": 0,
        "duration_ms": total_ms,
    }
