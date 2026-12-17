"""Controlled multi-step analytical workflow engine for Deep Analysis & Workflows A/B/C."""

import time
from typing import Any, Optional

import pandas as pd

from app.models import ChartRequest, DatasetProfile
from app.nlp.llm_provider import LLMUnavailableError, OpenAILLMPlanner
from app.nlp.query_plan import QueryResponse
from app.services.analytics import build_adaptive_dashboard
from app.services.anomaly import detect_iqr_anomalies
from app.services.charts import ChartValidationError, generate_chart_data
from app.services.data_quality import evaluate_data_quality
from app.services.insights import diagnose_entity_performance, generate_dataset_insights

MAX_TOOL_EXECUTIONS = 4


def run_controlled_workflow(
    df: pd.DataFrame,
    profile: DatasetProfile,
    question: str,
    mode: str = "deep",
    scope: str = "entire",
    llm_provider: Optional[OpenAILLMPlanner] = None,
) -> QueryResponse:
    """Execute a bounded, visible multi-tool workflow grounded in Phase 1-3 services."""
    t0 = time.perf_counter()
    lower = question.lower()
    steps: list[dict[str, str]] = []
    warnings: list[str] = []
    assumptions: list[str] = []
    chart_obj = None
    rows: list[dict[str, Any]] = []
    cols: list[str] = []
    evidence_blocks: list[str] = []

    # Workflow A: Dataset Health Check
    if any(k in lower for k in ("health check", "health", "quality report", "audit dataset")):
        dash = build_adaptive_dashboard(df, profile)
        steps.append({"tool": "get_dataset_summary", "status": "completed", "detail": f"{profile.row_count} rows, {dash.completeness_pct}% complete"})
        qual = evaluate_data_quality(df, profile)
        steps.append({"tool": "get_data_quality", "status": "completed", "detail": f"{len(qual.issues)} finding(s)"})
        anom = detect_iqr_anomalies(df, profile)
        steps.append({"tool": "detect_anomalies", "status": "completed", "detail": f"{anom.total_anomalies} IQR outlier(s)"})

        rows = [
            {
                "check": i.issue_type,
                "column": i.column or "dataset",
                "count": i.count,
                "severity": i.severity,
                "detail": i.description,
            }
            for i in qual.issues[:12]
        ]
        cols = ["check", "column", "count", "severity", "detail"] if rows else []
        answer = (
            f"Dataset Health Check for {profile.filename}: {profile.row_count:,} rows, "
            f"{dash.completeness_pct}% completeness, {qual.duplicate_rows} duplicate row(s), "
            f"{len(qual.issues)} quality finding(s), and {anom.total_anomalies} IQR anomaly(ies)."
        )
        assumptions.append("All findings preserve original uploaded records without modification.")
        evidence_blocks.append(answer)

    # Entity Diagnostics ("Why is <entity> underperforming?")
    elif "why" in lower:
        matched_col = None
        matched_val = None
        for cat in profile.categorical_columns:
            unique_vals = [str(v) for v in df[cat].dropna().unique()[:50]]
            for v in unique_vals:
                if v.lower() in lower:
                    matched_col = cat
                    matched_val = v
                    break
            if matched_val:
                break

        if matched_col and matched_val:
            diag = diagnose_entity_performance(df, profile, matched_col, matched_val)
            steps.append({"tool": "compare_metrics", "status": "completed", "detail": f"Compared {matched_col}='{matched_val}' vs dataset averages"})
            rows = diag["rows"]
            cols = list(rows[0].keys()) if rows else []
            answer = diag["answer"]
            assumptions.extend(diag["assumptions"])
            evidence_blocks.append(answer)
        else:
            ins = generate_dataset_insights(df, profile)
            steps.append({"tool": "execute_analysis", "status": "completed", "detail": f"Generated {len(ins.insights)} statistical insights"})
            rows = [{"title": i.title, "category": i.category, "summary": i.summary} for i in ins.insights]
            cols = ["title", "category", "summary"]
            answer = ins.narrative_summary
            evidence_blocks.append(answer)

    # Workflow B & C: Business Performance Analysis / Deep Analysis / Automatic Report
    else:
        ins = generate_dataset_insights(df, profile)
        steps.append({"tool": "execute_analysis", "status": "completed", "detail": f"Computed {len(ins.insights)} statistical insight(s)"})
        qual = evaluate_data_quality(df, profile)
        steps.append({"tool": "get_data_quality", "status": "completed", "detail": f"{qual.completeness_pct}% cell completeness"})
        anom = detect_iqr_anomalies(df, profile)
        steps.append({"tool": "detect_anomalies", "status": "completed", "detail": f"{anom.total_anomalies} IQR outlier(s)"})

        if profile.categorical_columns and profile.numeric_columns and len(steps) < MAX_TOOL_EXECUTIONS:
            try:
                chart_obj = generate_chart_data(
                    df,
                    profile,
                    ChartRequest(
                        chart_type="bar",
                        x_column=profile.categorical_columns[0],
                        y_column=profile.numeric_columns[0],
                        aggregation="sum",
                    ),
                )
                steps.append({"tool": "generate_chart", "status": "completed", "detail": chart_obj.title})
            except ChartValidationError:
                pass

        rows = [
            {
                "insight": i.title,
                "category": i.category,
                "finding": i.summary,
                "calculation": i.supporting_calculation,
            }
            for i in ins.insights
        ]
        cols = ["insight", "category", "finding", "calculation"]
        answer = ins.narrative_summary
        evidence_blocks.append(answer)
        if qual.total_missing_cells > 0:
            warnings.append(f"{qual.total_missing_cells} missing cell(s) excluded from sums/averages.")

    # Optional grounded LLM interpretation in Deep mode (never used in Local mode)
    llm_called = False
    tokens_used = 0
    route = "deterministic"
    if mode == "deep":
        provider = llm_provider or OpenAILLMPlanner()
        if provider.api_key:
            try:
                interp, p_tok, c_tok = provider.interpret_evidence(
                    question, profile, "\n".join(evidence_blocks)
                )
                if interp:
                    answer = interp
                    llm_called = True
                    tokens_used = p_tok + c_tok
                    route = "llm"
                    steps.append({"tool": "llm_interpretation", "status": "completed", "detail": f"{tokens_used} tokens"})
            except LLMUnavailableError as exc:
                assumptions.append(f"LLM interpretation skipped ({exc}); showing deterministic grounded synthesis.")
        else:
            assumptions.append("LLM_API_KEY not configured; Deep Analysis used deterministic multi-tool synthesis.")

    elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
    return QueryResponse(
        dataset_id=profile.dataset_id,
        filename=profile.filename,
        question=question,
        route=route,  # type: ignore[arg-type]
        mode=mode,  # type: ignore[arg-type]
        scope=scope,
        answer=answer,
        columns=cols,
        rows=rows,
        analytical_method=f"Controlled Multi-Tool Workflow ({len(steps)} tool(s) executed)",
        chart=chart_obj,
        data_quality_warnings=warnings,
        assumptions=assumptions,
        workflow_steps=steps,
        provenance={
            "source_dataset": profile.filename,
            "scope": f"{scope} ({len(df):,} rows)",
            "tools_executed": [s["tool"] for s in steps],
            "analytical_method": "Controlled Workflow (Pandas + DuckDB)",
            "route": route,
            "mode": mode,
            "llm_called": llm_called,
            "execution_ms": elapsed_ms,
        },
        llm_called=llm_called,
        tokens_used=tokens_used,
        execution_ms=elapsed_ms,
    )
