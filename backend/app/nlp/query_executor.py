"""Execute validated QueryPlans via DuckDB or Phase 1 analytical services."""

import time
from typing import Any

import duckdb
import numpy as np
import pandas as pd

from app.models import ChartRequest, ChartResponse, DatasetProfile
from app.nlp.answer_builder import build_natural_answer
from app.nlp.code_generator import generate_equivalent_pandas_code
from app.nlp.query_plan import ChartContext, QueryPlan, QueryResponse
from app.nlp.sql_builder import compile_plan_to_sql
from app.services.analytics import (
    build_adaptive_dashboard,
    compute_correlation_matrix,
    rank_categorical_dimensions,
    rank_numeric_metrics,
)
from app.services.anomaly import detect_iqr_anomalies
from app.services.charts import ChartValidationError, generate_chart_data
from app.services.data_quality import evaluate_data_quality
from app.services.intelligence import build_dataset_intelligence
from app.services.predictive import (
    analyze_growth_opportunities,
    forecast_time_series,
    simulate_what_if,
)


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
    session_id: str = "default",
    dataset_version: int = 1,
    chart_context: ChartContext | None = None,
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

    # Broad descriptive, chart-aware, correlation, conceptual, and out-of-scope handlers
    if plan.analysis_type == "dataset_description":
        intel = build_dataset_intelligence(df, profile, session_id=session_id, version=dataset_version)
        rows = [
            {"column": c.name, "type": c.semantic_type, "meaning": intel.column_meanings.get(c.name, "")}
            for c in profile.columns
        ]
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route=route,  # type: ignore[arg-type]
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=f"{intel.dataset_overview} {intel.row_meaning}",
            columns=["column", "type", "meaning"],
            rows=rows,
            analytical_method="Dataset Intelligence Profile (Cached Schema + Semantic Inference)",
            assumptions=intel.limitations,
            data_quality_warnings=intel.quality_warnings,
            provenance={
                "analysis_type": plan.analysis_type,
                "source_dataset": profile.filename,
                "scope": f"{scope} ({len(df):,} rows)",
                "columns_used": [c.name for c in profile.columns],
                "analytical_method": "Dataset Intelligence Profile",
                "route": route,
                "mode": mode,
                "execution_ms": elapsed_ms,
            },
            llm_called=llm_called,
            tokens_used=tokens_used,
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "important_metrics":
        intel = build_dataset_intelligence(df, profile, session_id=session_id, version=dataset_version)
        rows = [{"finding": f} for f in intel.key_findings]
        metrics_str = ", ".join(intel.important_metrics) or "row counts"
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route=route,  # type: ignore[arg-type]
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=(
                f"Key numerical metrics in {profile.filename}: {metrics_str}. "
                + (" ".join(intel.key_findings[:2]) if intel.key_findings else "")
            ),
            columns=["finding"] if rows else [],
            rows=rows,
            analytical_method="Dataset Intelligence Profile + DuckDB/Pandas",
            assumptions=intel.limitations,
            provenance={
                "analysis_type": plan.analysis_type,
                "source_dataset": profile.filename,
                "scope": f"{scope} ({len(df):,} rows)",
                "columns_used": intel.important_metrics,
                "analytical_method": "Statistical Importance Profiling",
                "route": route,
                "mode": mode,
                "execution_ms": elapsed_ms,
            },
            llm_called=llm_called,
            tokens_used=tokens_used,
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "chart_explanation":
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        if not chart_context or not chart_context.data:
            return QueryResponse(
                dataset_id=profile.dataset_id,
                filename=profile.filename,
                question=question,
                route="clarification",
                mode=mode,  # type: ignore[arg-type]
                scope=scope,
                answer="No active chart data was provided. Open Chart Studio or generate a chart first so I can explain its plotted values.",
                analytical_method="Chart Context Inspection",
                execution_ms=elapsed_ms,
            )
        pts = chart_context.data
        numeric_pts = [p for p in pts if isinstance(p.get("y"), (int, float))]
        q_low = question.lower()
        if numeric_pts:
            highest = max(numeric_pts, key=lambda p: float(p["y"]))
            lowest = min(numeric_pts, key=lambda p: float(p["y"]))
            diff_val = float(highest["y"]) - float(lowest["y"])
            if "another" in q_low or "better" in q_low:
                alt = "Bar chart" if chart_context.chart_type == "pie" else (
                    "Line chart for time trends" if chart_context.chart_type == "bar" else "Bar or Scatter chart"
                )
                summary = (
                    f"This {chart_context.chart_type} chart plots {chart_context.y_column or 'count'} by {chart_context.x_column} "
                    f"({len(pts)} points; range {float(lowest['y']):,.2f} to {float(highest['y']):,.2f}). "
                    f"Depending on your goal, a {alt} can make exact comparisons easier."
                )
            else:
                summary = (
                    f"This {chart_context.chart_type} chart plots {chart_context.y_column or 'count'} "
                    f"({chart_context.aggregation or 'values'}) by {chart_context.x_column} across {len(pts)} point(s). "
                    f"The highest plotted value is {highest['x']} at {float(highest['y']):,.2f}, the lowest is {lowest['x']} at {float(lowest['y']):,.2f} "
                    f"(difference: {diff_val:,.2f})."
                )
        else:
            summary = f"This {chart_context.chart_type} chart plots {chart_context.x_column} vs {chart_context.y_column} ({len(pts)} points)."
        if chart_context.filter_column and chart_context.filter_value:
            summary += f" Filtered to {chart_context.filter_column} = {chart_context.filter_value}."
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route=route,  # type: ignore[arg-type]
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=summary,
            columns=["x", "y"],
            rows=pts[:15],
            analytical_method="Active Chart Context Analysis",
            provenance={
                "analysis_type": plan.analysis_type,
                "source_dataset": profile.filename,
                "chart_type": chart_context.chart_type,
                "columns_used": [c for c in [chart_context.x_column, chart_context.y_column] if c],
                "analytical_method": "Active Chart Context Analysis",
                "route": route,
                "mode": mode,
                "execution_ms": elapsed_ms,
            },
            llm_called=llm_called,
            tokens_used=tokens_used,
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "correlation":
        corr = compute_correlation_matrix(df, profile)
        pairs = corr.get("pairs", [])
        if plan.correlation_columns and len(plan.correlation_columns) == 2:
            c1, c2 = plan.correlation_columns
            filtered = [p for p in pairs if {p["col_a"], p["col_b"]} == {c1, c2}]
            if filtered:
                pairs = filtered
        rows = pairs[:10]
        if rows:
            top = rows[0]
            ans = (
                f"Pearson correlation between {top['col_a']} and {top['col_b']} is r = {top['r']} "
                f"({top['strength']} {top['direction']} linear association). Note: correlation does not establish causation."
            )
        else:
            ans = corr.get("note", "Insufficient numeric columns for correlation.")
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route=route,  # type: ignore[arg-type]
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=ans,
            columns=["col_a", "col_b", "r", "strength", "direction"] if rows else [],
            rows=rows,
            analytical_method="Pandas Pearson Correlation Matrix",
            assumptions=[corr.get("note", "")],
            provenance={"source_dataset": profile.filename, "scope": f"{scope} ({len(df):,} rows)", "analytical_method": "Pandas corr()", "route": route, "mode": mode, "execution_ms": elapsed_ms},
            llm_called=llm_called,
            tokens_used=tokens_used,
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "conceptual_help":
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        q_low = question.lower()
        target_col = plan.reason or plan.metric
        if target_col:
            c_prof = next((c for c in profile.columns if c.name == target_col), None)
            intel = build_dataset_intelligence(df, profile, session_id=session_id, version=dataset_version)
            meaning = intel.column_meanings.get(target_col, "")
            vals_preview = ", ".join(str(v) for v in (c_prof.sample_values[:5] if c_prof else []))
            extra_note = ""
            if target_col.lower() == "workingday":
                extra_note = " In standard bike-sharing logs, 1 indicates a working day (neither weekend nor holiday) and 0 indicates a weekend or holiday."
            ans = (
                f"Column '{target_col}' ({c_prof.semantic_type if c_prof else 'unknown'}, {c_prof.unique_count if c_prof else 0} unique value(s), "
                f"sample values: [{vals_preview}]): {meaning}{extra_note}"
            )
            return QueryResponse(
                dataset_id=profile.dataset_id,
                filename=profile.filename,
                question=question,
                route="deterministic",
                mode=mode,  # type: ignore[arg-type]
                scope=scope,
                answer=ans,
                analytical_method="Dataset Schema & Domain Metadata",
                provenance={"analysis_type": plan.analysis_type, "source_dataset": profile.filename, "columns_used": [target_col], "route": "deterministic", "mode": mode, "execution_ms": elapsed_ms},
                execution_ms=elapsed_ms,
            )
        if "iqr" in q_low or "anomal" in q_low:
            ans = (
                "QUERYON detects anomalies using the 1.5x Interquartile Range (IQR) rule: "
                "Q1 is the 25th percentile, Q3 is the 75th percentile, IQR = Q3 - Q1, and values outside "
                "[Q1 - 1.5*IQR, Q3 + 1.5*IQR] are flagged as statistical outliers (not automatically errors)."
            )
        elif "correlation" in q_low:
            ans = (
                "Pearson correlation (r from -1 to +1) measures linear association between two numeric columns "
                "on complete rows. It indicates co-movement, not cause and effect."
            )
        else:
            ans = (
                "In QUERYON, use Overview for automated insights, Data Explorer to filter/select rows, "
                "Chart Studio to drag columns into Bar/Line/Pie/Scatter charts, and this floating Q assistant to query your active dataset."
            )
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route="deterministic",
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=ans,
            analytical_method="QUERYON Conceptual Guidance",
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "pdf_report":
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        include_charts = plan.reason != "no_charts"
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route="deterministic",
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=(
                f"Prepared the executive PDF report for {profile.filename} "
                f"({profile.row_count:,} rows × {profile.column_count} columns, scope: {scope}"
                f"{', statistics & insights only' if not include_charts else ''}). "
                "Use the Download PDF Report button below to save it."
            ),
            analytical_method="ReportLab + Matplotlib PDF Generator",
            provenance={
                "source_dataset": profile.filename,
                "scope": scope,
                "pdf_report_ready": True,
                "include_charts": include_charts,
                "route": route,
                "mode": mode,
                "execution_ms": elapsed_ms,
            },
            llm_called=False,
            tokens_used=0,
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "multi_chart":
        q_low = question.lower()
        num_ranked = rank_numeric_metrics(profile)
        cat_ranked = rank_categorical_dimensions(profile)
        matched_nums = [c for c in num_ranked if c.lower() in q_low]
        matched_cats = [c for c in cat_ranked if c.lower() in q_low]
        primary_num = matched_nums[0] if matched_nums else (num_ranked[0] if num_ranked else None)
        second_num = matched_nums[1] if len(matched_nums) > 1 else (num_ranked[1] if len(num_ranked) > 1 else primary_num)
        primary_cat = matched_cats[0] if matched_cats else (cat_ranked[0] if cat_ranked else None)

        built_charts: list[ChartResponse] = []
        specs: list[ChartRequest] = []
        if "pie" in q_low and "bar" in q_low and primary_cat:
            specs.append(ChartRequest(chart_type="bar", x_column=primary_cat, y_column=primary_num, aggregation="sum" if primary_num else "count", limit=10))
            specs.append(ChartRequest(chart_type="pie", x_column=primary_cat, y_column=primary_num, aggregation="sum" if primary_num else "count", limit=8))
        elif "trend" in q_low and profile.datetime_columns:
            dcol = profile.datetime_columns[0]
            if primary_num:
                specs.append(ChartRequest(chart_type="line", x_column=dcol, y_column=primary_num, aggregation="sum", limit=24))
            if second_num and second_num != primary_num:
                specs.append(ChartRequest(chart_type="line", x_column=dcol, y_column=second_num, aggregation="sum", limit=24))
        else:
            if primary_cat:
                specs.append(ChartRequest(chart_type="bar", x_column=primary_cat, y_column=primary_num, aggregation="sum" if primary_num else "count", limit=10))
                specs.append(ChartRequest(chart_type="pie", x_column=primary_cat, y_column=primary_num, aggregation="sum" if primary_num else "count", limit=8))
            if profile.datetime_columns:
                specs.append(ChartRequest(chart_type="line", x_column=profile.datetime_columns[0], y_column=primary_num, aggregation="sum" if primary_num else "count", limit=24))
                if second_num and second_num != primary_num and len(specs) < 3:
                    specs.append(ChartRequest(chart_type="line", x_column=profile.datetime_columns[0], y_column=second_num, aggregation="sum", limit=24))
            if len(num_ranked) >= 2 and len(specs) < 3:
                specs.append(ChartRequest(chart_type="scatter", x_column=num_ranked[0], y_column=num_ranked[1], aggregation="sum", limit=250))

        for sp in specs[:3]:
            try:
                built_charts.append(generate_chart_data(df, profile, sp))
            except ChartValidationError:
                continue

        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        titles = ", ".join(c.title for c in built_charts)
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route="deterministic",
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=(
                f"Generated {len(built_charts)} chart(s) for {profile.filename}: {titles}. "
                "You can add, edit, compare, or export these charts to PDF directly."
            ) if built_charts else "Could not generate compatible charts for this dataset schema.",
            analytical_method="Multi-Chart DuckDB & Pandas Generator",
            chart=built_charts[0] if built_charts else None,
            charts=built_charts,
            provenance={"source_dataset": profile.filename, "scope": scope, "chart_count": len(built_charts), "route": route, "mode": mode, "execution_ms": elapsed_ms},
            llm_called=False,
            tokens_used=0,
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "forecast":
        import re as _re
        q_low = question.lower()
        num_ranked = rank_numeric_metrics(profile)
        matched_nums = [c for c in num_ranked if c.lower() in q_low]
        target_col = matched_nums[0] if matched_nums else (num_ranked[0] if num_ranked else None)
        date_col = profile.datetime_columns[0] if profile.datetime_columns else None
        if not date_col or not target_col:
            elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
            return QueryResponse(
                dataset_id=profile.dataset_id,
                filename=profile.filename,
                question=question,
                route="clarification",
                mode=mode,  # type: ignore[arg-type]
                scope=scope,
                answer="Forecasting requires both a datetime column and a numeric target column. This dataset is missing one of them.",
                analytical_method="Predictive Forecasting Guard",
                execution_ms=elapsed_ms,
            )
        gran = "weekly" if "week" in q_low else "daily" if "day" in q_low or "daily" in q_low else "monthly"
        horizon = int(plan.limit or 3)
        try:
            fc = forecast_time_series(
                df,
                profile,
                date_column=date_col,
                target_column=target_col,
                granularity=gran,
                horizon=horizon,
                method="linear_regression",
            )
        except ValueError as exc:
            elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
            return QueryResponse(
                dataset_id=profile.dataset_id,
                filename=profile.filename,
                question=question,
                route="unsupported",
                mode=mode,  # type: ignore[arg-type]
                scope=scope,
                answer=f"Cannot generate forecast: {exc}",
                analytical_method="Chronological Forecast Validation",
                execution_ms=elapsed_ms,
            )
        chart_pts = [{"x": h["period"], "y": h["actual"]} for h in fc["historical"]] + [
            {"x": f"{f['period']} (fc)", "y": f["predicted"]} for f in fc["forecast"]
        ]
        fc_chart = ChartResponse(
            dataset_id=profile.dataset_id,
            chart_type="line",
            title=f"{target_col} Forecast ({gran}, +{horizon} periods)",
            x_label=date_col,
            y_label=target_col,
            aggregation="sum",
            data=chart_pts,
            total_points=len(chart_pts),
            sampled_or_truncated=False,
            disclosure="Points suffixed with '(fc)' are linear regression predictions.",
        )
        m = fc["metrics"]
        rows = [
            {"period": f["period"], "predicted": f["predicted"], "lower_bound": f["lower_bound"], "upper_bound": f["upper_bound"]}
            for f in fc["forecast"]
        ]
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route="deterministic",
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=(
                f"Forecasted {target_col} over the next {horizon} {gran} period(s) using linear regression "
                f"(chronological split: {fc['train_periods']} train / {fc['test_periods']} test; "
                f"MAE={m['mae']:,.2f}, RMSE={m['rmse']:,.2f}, Naive Baseline RMSE={m['baseline_rmse']:,.2f}). "
                f"Estimated future change: {fc['predicted_growth_pct']}%."
            ),
            columns=["period", "predicted", "lower_bound", "upper_bound"],
            rows=rows,
            analytical_method="Chronological Linear Regression Forecast",
            chart=fc_chart,
            assumptions=fc["assumptions"] + fc["limitations"],
            provenance={"source_dataset": profile.filename, "scope": scope, "predictive": fc, "route": route, "mode": mode, "execution_ms": elapsed_ms},
            llm_called=False,
            tokens_used=0,
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "what_if":
        import re as _re
        q_low = question.lower()
        m_pct = _re.search(r"([+-]?\d+(?:\.\d+)?)\s*%", q_low)
        pct_val = float(m_pct.group(1)) if m_pct else None
        if pct_val is None:
            elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
            return QueryResponse(
                dataset_id=profile.dataset_id,
                filename=profile.filename,
                question=question,
                route="clarification",
                mode=mode,  # type: ignore[arg-type]
                scope=scope,
                answer="Please specify the percentage change you want to simulate (for example: 'What if sales volume increases by 20%?').",
                analytical_method="What-If Clarification Guard",
                execution_ms=elapsed_ms,
            )
        if "decrease" in q_low or "drop" in q_low or "fall" in q_low:
            pct_val = -abs(pct_val)
        sim = simulate_what_if(
            df,
            profile,
            volume_change_pct=pct_val if any(k in q_low for k in ("sales", "volume", "demand", "unit")) else 0.0,
            price_change_pct=pct_val if "price" in q_low else 0.0,
            growth_change_pct=pct_val if not any(k in q_low for k in ("sales", "volume", "demand", "unit", "price")) else 0.0,
        )
        rows = [
            {"metric": sim["target_column"], "baseline": sim["baseline_revenue"], "simulated": sim["simulated_revenue"], "diff": sim["revenue_diff"], "diff_pct": sim["revenue_diff_pct"]}
        ]
        if sim["profit_available"]:
            rows.append(
                {"metric": "profit", "baseline": sim["baseline_profit"], "simulated": sim["simulated_profit"], "diff": sim["profit_diff"], "diff_pct": sim["profit_diff_pct"]}
            )
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        prof_msg = (
            f" Profit changes from {sim['baseline_profit']:,.2f} to {sim['simulated_profit']:,.2f} ({sim['profit_diff_pct']}%)."
            if sim["profit_available"]
            else f" {sim['profit_note']}"
        )
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route="deterministic",
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=(
                f"What-If Scenario ({pct_val:+.1f}%): {sim['target_column']} changes from {sim['baseline_revenue']:,.2f} "
                f"to {sim['simulated_revenue']:,.2f} ({sim['revenue_diff']:+,.2f}, {sim['revenue_diff_pct']}%)."
                f"{prof_msg}"
            ),
            columns=["metric", "baseline", "simulated", "diff", "diff_pct"],
            rows=rows,
            analytical_method="Deterministic What-If Simulation (0 LLM calls)",
            assumptions=sim["assumptions"],
            provenance={"source_dataset": profile.filename, "scope": scope, "what_if": sim, "route": route, "mode": mode, "execution_ms": elapsed_ms},
            llm_called=False,
            tokens_used=0,
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "growth_opportunities":
        num_ranked = rank_numeric_metrics(profile)
        cat_ranked = rank_categorical_dimensions(profile)
        if not num_ranked or not cat_ranked:
            elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
            return QueryResponse(
                dataset_id=profile.dataset_id,
                filename=profile.filename,
                question=question,
                route="clarification",
                mode=mode,  # type: ignore[arg-type]
                scope=scope,
                answer="Growth opportunity analysis requires at least one categorical column and one numeric metric column.",
                analytical_method="Growth Opportunity Guard",
                execution_ms=elapsed_ms,
            )
        go = analyze_growth_opportunities(df, profile, category_column=cat_ranked[0], target_column=num_ranked[0])
        top = go["rankings"][0] if go["rankings"] else None
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route="deterministic",
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=(
                f"Top growth candidate by {cat_ranked[0]} ({num_ranked[0]}): '{top['category']}' "
                f"(historical total: {top['historical_total']:,.2f}, share: {top['revenue_share_pct']}%, "
                f"historical growth: {top['historical_growth_pct']}%, predicted growth: {top['predicted_growth_pct']}%). "
                f"{go['selection_criteria']}"
            ) if top else "No growth opportunities could be ranked.",
            columns=["category", "historical_total", "revenue_share_pct", "historical_growth_pct", "predicted_growth_pct", "opportunity_score"],
            rows=go["rankings"][:10],
            analytical_method="Deterministic Growth Opportunity Ranking",
            chart=ChartResponse(**go["chart"]),
            assumptions=go["uncertainty_notes"],
            provenance={"source_dataset": profile.filename, "scope": scope, "growth_opportunities": go, "route": route, "mode": mode, "execution_ms": elapsed_ms},
            llm_called=False,
            tokens_used=0,
            execution_ms=elapsed_ms,
        )

    if plan.analysis_type == "out_of_scope":
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route="unsupported",
            mode=mode,  # type: ignore[arg-type]
            scope=scope,
            answer=(
                f"I am focused on analyzing your active dataset ({profile.filename}), its charts, and data quality. "
                "Try asking what this dataset is about, requesting a calculation, or inspecting anomalies."
            ),
            analytical_method="Scope Redirect",
            execution_ms=elapsed_ms,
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
        col_summary = ", ".join(
            f"{i.column} ({i.count:,} / {i.percentage}%)" for i in missing_issues[:3]
        )
        ans = (
            f"Found {qual.total_missing_cells:,} missing cell(s) across {len(missing_issues)} column(s): {col_summary}."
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
    except duckdb.Error as exc:
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        return QueryResponse(
            dataset_id=profile.dataset_id,
            filename=profile.filename,
            question=question,
            route="clarification",
            answer=f"Could not execute that comparison against the column types in {profile.filename}: {exc}",
            sql=sql,
            sql_params=params,
            needs_clarification=True,
            clarification_message="Check the filter value or column data type and try again.",
            analytical_method="DuckDB SQL execution guard",
            provenance={"source_dataset": profile.filename, "scope": scope, "route": "clarification", "mode": mode, "execution_ms": elapsed_ms},
            llm_called=llm_called,
            tokens_used=tokens_used,
            execution_ms=elapsed_ms,
        )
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
        "analysis_type": plan.analysis_type,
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

    py_code, py_label = generate_equivalent_pandas_code(plan, profile, scope=scope)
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
        engine_used="duckdb",
        python_code=py_code,
        python_code_label=py_label,
        query_plan=plan.model_dump(exclude_none=True),
        llm_called=llm_called,
        tokens_used=tokens_used,
        execution_ms=elapsed_ms,
    )
