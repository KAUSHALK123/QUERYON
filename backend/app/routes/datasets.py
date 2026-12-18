"""FastAPI routes for Phase 1 CSV upload, profiling, preview, dashboard, quality, anomalies, and charts."""

from pathlib import Path
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import HTMLResponse, Response
from pydantic import BaseModel, Field

from app.auth import AuthenticatedUser, get_authorized_dataset, get_current_user, require_writer

from app.chat_store import chat_store
from app.config import PROJECT_ROOT
from app.logging_config import log_event
from app.models import (
    AnomalyResponse,
    ChartRequest,
    ChartResponse,
    DashboardResponse,
    DataQualityResponse,
    DatasetProfile,
    InsightsResponse,
    PreviewResponse,
    UploadResponse,
)
from app.nlp.cache import query_cache
from app.nlp.query_plan import LLMUsageSummary, QueryRequest, QueryResponse
from app.nlp.router import answer_question, generate_starter_questions, usage_tracker
from app.services.analytics import (
    build_adaptive_dashboard,
    compute_correlation_matrix,
    get_data_preview,
)
from app.services.anomaly import detect_iqr_anomalies
from app.services.chart_comparator import compare_charts
from app.services.charts import ChartValidationError, generate_chart_data
from app.services.cleaner import CleaningRequest, apply_cleaning_operations
from app.services.comparator import compare_datasets_side_by_side
from app.services.csv_validator import CSVValidationError, validate_and_parse_csv
from app.services.data_quality import evaluate_data_quality
from app.services.exporter import generate_html_report
from app.services.pdf_reporter import generate_pdf_report
from app.services.predictive import (
    ForecastMethod,
    Granularity,
    analyze_growth_opportunities,
    forecast_time_series,
    simulate_what_if,
)
from app.services.insights import generate_dataset_insights
from app.services.intelligence import (
    DatasetIntelligenceProfile,
    build_dataset_intelligence,
    intelligence_cache,
)
from app.services.joiner import JoinValidationError, join_dataframes
from app.services.profiler import profile_dataframe
from app.session_store import new_dataset_id, session_store, utc_now_iso

router = APIRouter(prefix="/api/datasets", tags=["datasets"])


@router.post("/upload", response_model=UploadResponse)
async def upload_csv_files(
    files: list[UploadFile] = File(...),
    user: AuthenticatedUser = Depends(require_writer),
) -> UploadResponse:
    session_id = user.user_id
    if not files:
        raise HTTPException(status_code=400, detail="No files were provided.")

    uploaded: list[DatasetProfile] = []
    errors: list[dict[str, str]] = []

    for file in files:
        filename = Path(file.filename or "unnamed.csv").name
        try:
            raw_bytes = await file.read()
            df = validate_and_parse_csv(filename, raw_bytes)
            dataset_id = new_dataset_id()
            profile = profile_dataframe(
                dataset_id=dataset_id,
                filename=filename,
                file_size_bytes=len(raw_bytes),
                df=df,
                created_at=utc_now_iso(),
            )
            session_store.add_dataset(
                session_id=session_id,
                filename=filename,
                raw_bytes=raw_bytes,
                df=df,
                profile=profile,
            )
            try:
                build_dataset_intelligence(df, profile, session_id=session_id, version=1)
            except Exception:
                pass
            uploaded.append(profile)
        except (CSVValidationError, ValueError) as exc:
            errors.append({"filename": filename, "error": str(exc)})

    if not uploaded and errors:
        raise HTTPException(status_code=400, detail=errors[0]["error"])

    return UploadResponse(uploaded=uploaded, errors=errors)


@router.get("/samples")
def list_sample_datasets() -> list[dict[str, str]]:
    """List bundled sample CSV datasets available in sample_data/."""
    sample_dir = PROJECT_ROOT / "sample_data"
    if not sample_dir.exists():
        return []
    descriptions = {
        "sales_data.csv": "Sales orders with dates, regions, products, revenue, profit, missing values & an outlier",
        "student_performance.csv": "Student marks & attendance (no dates, boolean & constant column, low outlier)",
        "healthcare_visits.csv": "Clinic visits with departments, age groups, wait times & billing outliers",
    }
    items = []
    for path in sorted(sample_dir.glob("*.csv")):
        items.append(
            {
                "filename": path.name,
                "description": descriptions.get(path.name, "Sample CSV dataset"),
            }
        )
    return items


@router.post("/samples/{filename}", response_model=DatasetProfile)
def load_sample_dataset(
    filename: str,
    user: AuthenticatedUser = Depends(require_writer),
) -> DatasetProfile:
    """Load an allowlisted bundled sample CSV into the active session."""
    session_id = user.user_id
    safe_name = Path(filename).name
    sample_path = (PROJECT_ROOT / "sample_data" / safe_name).resolve()
    sample_dir = (PROJECT_ROOT / "sample_data").resolve()

    if sample_path.parent != sample_dir or not sample_path.exists() or sample_path.suffix.lower() != ".csv":
        raise HTTPException(status_code=404, detail=f"Sample dataset '{safe_name}' not found.")

    try:
        raw_bytes = sample_path.read_bytes()
        df = validate_and_parse_csv(safe_name, raw_bytes)
        dataset_id = new_dataset_id()
        profile = profile_dataframe(
            dataset_id=dataset_id,
            filename=safe_name,
            file_size_bytes=len(raw_bytes),
            df=df,
            created_at=utc_now_iso(),
        )
        session_store.add_dataset(
            session_id=session_id,
            filename=safe_name,
            raw_bytes=raw_bytes,
            df=df,
            profile=profile,
        )
        try:
            build_dataset_intelligence(df, profile, session_id=session_id, version=1)
        except Exception:
            pass
        return profile
    except (CSVValidationError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("", response_model=list[DatasetProfile])
def list_datasets(
    user: AuthenticatedUser = Depends(get_current_user),
) -> list[DatasetProfile]:
    owned = session_store.list_datasets(user.user_id)
    owned_ids = {d.dataset_id for d in owned}
    for gid in chat_store.list_granted_dataset_ids(user.user_id):
        if gid not in owned_ids:
            found = session_store.find_dataset_by_id(gid)
            if found is not None:
                owned.append(found.profile)
    return owned


@router.get("/{dataset_id}/profile", response_model=DatasetProfile)
def get_dataset_profile(
    dataset_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetProfile:
    return get_authorized_dataset(user, dataset_id, write=False).profile


@router.get("/{dataset_id}/preview", response_model=PreviewResponse)
def preview_dataset(
    dataset_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    search: Optional[str] = Query(default=None),
    sort_by: Optional[str] = Query(default=None),
    sort_dir: str = Query(default="asc"),
    filter_col: Optional[str] = Query(default=None),
    filter_val: Optional[str] = Query(default=None),
    user: AuthenticatedUser = Depends(get_current_user),
) -> PreviewResponse:
    try:
        entry = get_authorized_dataset(user, dataset_id, write=False)
        return get_data_preview(
            entry.df,
            entry.profile,
            page=page,
            page_size=page_size,
            search=search,
            sort_by=sort_by,
            sort_dir=sort_dir,
            filter_col=filter_col,
            filter_val=filter_val,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/{dataset_id}/dashboard", response_model=DashboardResponse)
def get_dashboard(
    dataset_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> DashboardResponse:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    return build_adaptive_dashboard(entry.df, entry.profile)


@router.get("/{dataset_id}/quality", response_model=DataQualityResponse)
def get_data_quality(
    dataset_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> DataQualityResponse:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    return evaluate_data_quality(entry.df, entry.profile)


@router.get("/{dataset_id}/anomalies", response_model=AnomalyResponse)
def get_anomalies(
    dataset_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> AnomalyResponse:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    return detect_iqr_anomalies(entry.df, entry.profile)


@router.post("/{dataset_id}/chart", response_model=ChartResponse)
def build_chart(
    dataset_id: str,
    request: ChartRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> ChartResponse:
    try:
        entry = get_authorized_dataset(user, dataset_id, write=False)
        return generate_chart_data(entry.df, entry.profile, request)
    except ChartValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/{dataset_id}")
def delete_dataset(
    dataset_id: str,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, str]:
    entry = get_authorized_dataset(user, dataset_id, write=True)
    session_store.delete_dataset(entry.session_id, dataset_id)
    query_cache.invalidate_dataset(entry.session_id, dataset_id)
    intelligence_cache.invalidate(entry.session_id, dataset_id)
    log_event("dataset_deleted", dataset_id=dataset_id)
    return {"status": "deleted", "dataset_id": dataset_id}


class JoinDatasetsRequest(BaseModel):
    left_dataset_id: str
    right_dataset_id: str
    left_column: str
    right_column: str
    join_type: Literal["inner", "left"] = "inner"


@router.get("/{dataset_id}/correlation")
def get_correlation(
    dataset_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    return compute_correlation_matrix(entry.df, entry.profile)


@router.get("/{dataset_id}/report", response_class=HTMLResponse)
def download_html_report(
    dataset_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> HTMLResponse:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    html = generate_html_report(entry.df, entry.profile)
    safe_stem = Path(entry.filename).stem
    return HTMLResponse(
        content=html,
        headers={"Content-Disposition": f'attachment; filename="{safe_stem}_report.html"'},
    )


@router.get("/{dataset_id}/report.pdf")
def download_pdf_report(
    dataset_id: str,
    title: Optional[str] = Query(default=None),
    include_quality: bool = Query(default=True),
    include_anomalies: bool = Query(default=True),
    user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    pdf_bytes = generate_pdf_report(
        entry.df,
        entry.profile,
        report_title=title,
        include_quality=include_quality,
        include_anomalies=include_anomalies,
    )
    safe_stem = Path(entry.filename).stem
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{safe_stem}_report.pdf"'},
    )


class PdfReportRequest(BaseModel):
    title: Optional[str] = None
    scope: str = "entire"
    include_charts: bool = True
    include_quality: bool = True
    include_anomalies: bool = True
    executed_sql: Optional[str] = None
    charts: list[dict[str, Any]] = []
    comparison_result: Optional[dict[str, Any]] = None
    predictive_result: Optional[dict[str, Any]] = None


@router.post("/{dataset_id}/report.pdf")
def generate_custom_pdf_report(
    dataset_id: str,
    request: PdfReportRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    pdf_bytes = generate_pdf_report(
        entry.df,
        entry.profile,
        report_title=request.title,
        scope=request.scope,
        include_charts=request.include_charts,
        include_quality=request.include_quality,
        include_anomalies=request.include_anomalies,
        executed_sql=request.executed_sql,
        custom_charts=request.charts or None,
        comparison_result=request.comparison_result,
        predictive_result=request.predictive_result,
    )
    safe_stem = Path(entry.filename).stem
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{safe_stem}_report.pdf"'},
    )


class CompareChartsRequest(BaseModel):
    charts: list[dict[str, Any]]


@router.post("/compare-charts")
def compare_workspace_charts(
    request: CompareChartsRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    # Verify read authorization for any dataset_ids referenced
    for ch in request.charts:
        ds_id = ch.get("dataset_id")
        if ds_id:
            get_authorized_dataset(user, str(ds_id), write=False)
    return compare_charts(request.charts)


class ForecastRequest(BaseModel):
    date_column: str
    target_column: str
    filter_column: Optional[str] = None
    filter_value: Optional[str] = None
    granularity: Granularity = "monthly"
    horizon: int = Field(default=3, ge=1, le=24)
    method: ForecastMethod = "linear_regression"


@router.post("/{dataset_id}/forecast")
def run_forecast(
    dataset_id: str,
    request: ForecastRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    try:
        return forecast_time_series(
            entry.df,
            entry.profile,
            date_column=request.date_column,
            target_column=request.target_column,
            filter_column=request.filter_column,
            filter_value=request.filter_value,
            granularity=request.granularity,
            horizon=request.horizon,
            method=request.method,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


class WhatIfRequest(BaseModel):
    target_column: Optional[str] = None
    volume_change_pct: float = 0.0
    price_change_pct: float = 0.0
    growth_change_pct: float = 0.0
    cost_column: Optional[str] = None
    cost_change_pct: float = 0.0
    explicit_margin_pct: Optional[float] = None
    filter_column: Optional[str] = None
    filter_value: Optional[str] = None


@router.post("/{dataset_id}/what-if")
def run_what_if(
    dataset_id: str,
    request: WhatIfRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    try:
        return simulate_what_if(
            entry.df,
            entry.profile,
            target_column=request.target_column,
            volume_change_pct=request.volume_change_pct,
            price_change_pct=request.price_change_pct,
            growth_change_pct=request.growth_change_pct,
            cost_column=request.cost_column,
            cost_change_pct=request.cost_change_pct,
            explicit_margin_pct=request.explicit_margin_pct,
            filter_column=request.filter_column,
            filter_value=request.filter_value,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


class GrowthOpportunityRequest(BaseModel):
    category_column: str
    target_column: str
    date_column: Optional[str] = None
    cost_column: Optional[str] = None
    horizon: int = Field(default=3, ge=1, le=12)


@router.post("/{dataset_id}/growth-opportunities")
def run_growth_opportunities(
    dataset_id: str,
    request: GrowthOpportunityRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    try:
        return analyze_growth_opportunities(
            entry.df,
            entry.profile,
            category_column=request.category_column,
            target_column=request.target_column,
            date_column=request.date_column,
            cost_column=request.cost_column,
            horizon=request.horizon,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


class CompareDatasetsRequest(BaseModel):
    dataset_a_id: str
    dataset_b_id: str


@router.post("/compare")
def compare_session_datasets(
    request: CompareDatasetsRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    entry_a = get_authorized_dataset(user, request.dataset_a_id, write=False)
    entry_b = get_authorized_dataset(user, request.dataset_b_id, write=False)
    return compare_datasets_side_by_side(entry_a.df, entry_a.profile, entry_b.df, entry_b.profile)


@router.post("/join")
def join_session_datasets(
    request: JoinDatasetsRequest,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, Any]:
    session_id = user.user_id
    try:
        left_entry = get_authorized_dataset(user, request.left_dataset_id, write=False)
        right_entry = get_authorized_dataset(user, request.right_dataset_id, write=False)
        joined_df, warnings, stats = join_dataframes(
            left_entry.df,
            left_entry.profile,
            right_entry.df,
            right_entry.profile,
            request.left_column,
            request.right_column,
            request.join_type,
        )
        new_id = new_dataset_id()
        out_name = f"joined_{Path(left_entry.filename).stem}_{Path(right_entry.filename).stem}.csv"
        raw_bytes = joined_df.to_csv(index=False).encode("utf-8")
        profile = profile_dataframe(
            dataset_id=new_id,
            filename=out_name,
            file_size_bytes=len(raw_bytes),
            df=joined_df,
            created_at=utc_now_iso(),
        )
        session_store.add_dataset(
            session_id=session_id,
            filename=out_name,
            raw_bytes=raw_bytes,
            df=joined_df,
            profile=profile,
        )
        log_event("datasets_joined", dataset_id=new_id, rows=stats["joined_rows"])
        return {"dataset": profile, "warnings": warnings, "stats": stats}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except (JoinValidationError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{dataset_id}/clean")
def clean_dataset_workspace(
    dataset_id: str,
    request: CleaningRequest,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, Any]:
    session_id = user.user_id
    try:
        entry = get_authorized_dataset(user, dataset_id, write=True)
        cleaned_df, summary = apply_cleaning_operations(entry.df, request)
        if request.preview_only:
            return {"preview_only": True, "summary": summary, "dataset": None}

        new_id = new_dataset_id()
        out_name = f"cleaned_{entry.filename}"
        raw_bytes = cleaned_df.to_csv(index=False).encode("utf-8")
        profile = profile_dataframe(
            dataset_id=new_id,
            filename=out_name,
            file_size_bytes=len(raw_bytes),
            df=cleaned_df,
            created_at=utc_now_iso(),
        )
        session_store.add_dataset(
            session_id=session_id,
            filename=out_name,
            raw_bytes=raw_bytes,
            df=cleaned_df,
            profile=profile,
        )
        query_cache.invalidate_dataset(session_id, dataset_id)
        intelligence_cache.invalidate(session_id, dataset_id)
        log_event("dataset_cleaned", source_id=dataset_id, new_id=new_id)
        return {"preview_only": False, "summary": summary, "dataset": profile}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/{dataset_id}/intelligence", response_model=DatasetIntelligenceProfile)
def get_dataset_intelligence(
    dataset_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetIntelligenceProfile:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    return build_dataset_intelligence(
        entry.df, entry.profile, session_id=entry.session_id, version=entry.version
    )


@router.get("/{dataset_id}/conversation")
def get_dataset_conversation(
    dataset_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    chat = chat_store.get_or_create_dataset_chat(
        user.user_id, entry.dataset_id, entry.filename
    )
    return {**chat, "dataset_available": True}


@router.delete("/{dataset_id}/conversation")
def clear_dataset_conversation(
    dataset_id: str,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, Any]:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    cleared = chat_store.clear_dataset_conversation(user.user_id, entry.dataset_id)
    return {**cleared, "dataset_available": True}


@router.get("/{dataset_id}/suggestions", response_model=list[str])
def get_dataset_suggestions(
    dataset_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> list[str]:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    intel = build_dataset_intelligence(
        entry.df, entry.profile, session_id=entry.session_id, version=entry.version
    )
    return intel.suggested_questions or generate_starter_questions(entry.profile)


@router.get("/{dataset_id}/insights", response_model=InsightsResponse)
def get_insights(
    dataset_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> InsightsResponse:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    return generate_dataset_insights(entry.df, entry.profile)


@router.post("/{dataset_id}/query", response_model=QueryResponse)
def query_dataset_nl(
    dataset_id: str,
    request: QueryRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> QueryResponse:
    entry = get_authorized_dataset(user, dataset_id, write=False)
    return answer_question(
        entry.df,
        entry.profile,
        request.question,
        mode=request.mode,
        session_id=user.user_id,
        chat_id=request.chat_id,
        scope=request.scope,
        selected_row_indices=request.selected_row_indices,
        selected_columns=request.selected_columns,
        active_filters=request.active_filters,
        chart_context=request.chart_context,
        dataset_version=entry.version,
    )


@router.get("/nlp/usage", response_model=LLMUsageSummary)
def get_nlp_usage() -> LLMUsageSummary:
    return usage_tracker.summary()
