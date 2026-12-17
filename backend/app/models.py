"""Pydantic schemas for Phase 1 CSV Data Analytics Platform."""

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


SemanticType = Literal["numeric", "categorical", "datetime", "boolean", "identifier"]
ChartType = Literal["bar", "line", "pie", "scatter"]
AggregationType = Literal["sum", "avg", "count", "min", "max"]


class ColumnProfile(BaseModel):
    name: str
    raw_dtype: str
    semantic_type: SemanticType
    missing_count: int
    missing_pct: float
    unique_count: int
    min_value: Optional[Any] = None
    max_value: Optional[Any] = None
    mean: Optional[float] = None
    median: Optional[float] = None
    std: Optional[float] = None
    sample_values: list[Any] = Field(default_factory=list)


class DatasetSummary(BaseModel):
    dataset_id: str
    filename: str
    file_size_bytes: int
    row_count: int
    column_count: int
    created_at: str


class DatasetProfile(DatasetSummary):
    columns: list[ColumnProfile]
    numeric_columns: list[str]
    categorical_columns: list[str]
    datetime_columns: list[str]
    boolean_columns: list[str]
    identifier_columns: list[str]
    duplicate_rows: int
    total_missing_cells: int


class UploadResponse(BaseModel):
    uploaded: list[DatasetProfile]
    errors: list[dict[str, str]] = Field(default_factory=list)


class PreviewResponse(BaseModel):
    dataset_id: str
    filename: str
    total_rows: int
    filtered_rows: int
    page: int
    page_size: int
    total_pages: int
    columns: list[ColumnProfile]
    rows: list[dict[str, Any]]


class KPICard(BaseModel):
    label: str
    value: Any
    subtitle: Optional[str] = None


class CategoryDistribution(BaseModel):
    column: str
    items: list[dict[str, Any]]
    total_categories: int
    truncated: bool = False


class TimeTrend(BaseModel):
    date_column: str
    metric_column: str
    points: list[dict[str, Any]]


class DashboardResponse(BaseModel):
    dataset_id: str
    filename: str
    kpis: list[KPICard]
    numeric_summaries: list[ColumnProfile]
    category_distributions: list[CategoryDistribution]
    time_trends: list[TimeTrend]
    duplicate_rows: int
    total_missing_cells: int
    completeness_pct: float


class DataQualityIssue(BaseModel):
    column: Optional[str] = None
    issue_type: str
    severity: Literal["info", "warning", "high"]
    count: int
    percentage: Optional[float] = None
    description: str


class DataQualityResponse(BaseModel):
    dataset_id: str
    filename: str
    row_count: int
    column_count: int
    duplicate_rows: int
    total_missing_cells: int
    completeness_pct: float
    issues: list[DataQualityIssue]


class AnomalyItem(BaseModel):
    column: str
    row_index: int
    value: float
    q1: float
    q3: float
    iqr: float
    lower_bound: float
    upper_bound: float
    direction: Literal["high", "low"]
    excess_amount: float = 0.0
    excess_pct: Optional[float] = None
    reason: str
    implication: str = ""
    limitation: str = (
        "Global univariate IQR flags statistical extremes in a single column and may miss "
        "seasonal or group-specific context."
    )
    row_preview: dict[str, Any] = Field(default_factory=dict)


class InsightItem(BaseModel):
    title: str
    category: Literal["performance", "trend", "concentration", "quality", "anomaly"]
    summary: str
    supporting_calculation: str
    limitation: Optional[str] = None


class InsightsResponse(BaseModel):
    dataset_id: str
    filename: str
    insights: list[InsightItem]
    narrative_summary: str
    llm_used: bool = False


class SkippedAnomalyColumn(BaseModel):
    column: str
    reason: str


class AnomalyResponse(BaseModel):
    dataset_id: str
    filename: str
    method: str = "IQR (1.5x Interquartile Range)"
    total_anomalies: int
    anomalies: list[AnomalyItem]
    skipped_columns: list[SkippedAnomalyColumn]
    note: str = (
        "Statistical anomalies indicate unusual values relative to the column spread; "
        "they are not automatically errors or fraud."
    )


class ChartRequest(BaseModel):
    chart_type: ChartType
    x_column: str
    y_column: Optional[str] = None
    aggregation: AggregationType = "sum"
    filter_column: Optional[str] = None
    filter_value: Optional[str] = None
    limit: int = Field(default=25, ge=1, le=500)


class ChartResponse(BaseModel):
    dataset_id: str
    chart_type: ChartType
    title: str
    x_label: str
    y_label: str
    aggregation: Optional[str] = None
    data: list[dict[str, Any]]
    total_points: int
    sampled_or_truncated: bool = False
    disclosure: Optional[str] = None
