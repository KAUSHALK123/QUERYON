"""Shared Pydantic query-plan and response schemas for Phase 2."""

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field

from app.models import ChartResponse, ChartType

AnalysisType = Literal[
    "aggregation",
    "top_n",
    "trend",
    "summary",
    "dataset_description",
    "important_metrics",
    "chart_explanation",
    "correlation",
    "conceptual_help",
    "out_of_scope",
    "missing_values",
    "duplicates",
    "anomalies",
    "pdf_report",
    "multi_chart",
    "forecast",
    "what_if",
    "growth_opportunities",
    "clarification",
    "unsupported",
]

AggregationOp = Literal[
    "sum",
    "avg",
    "count",
    "distinct_count",
    "min",
    "max",
    "median",
]

AnalysisMode = Literal["local", "smart", "deep"]

FilterOperator = Literal["=", "!=", ">", ">=", "<", "<=", "contains", "in"]


class FilterSpec(BaseModel):
    column: str
    operator: FilterOperator = "="
    value: str | int | float | list[str | int | float]


class SortSpec(BaseModel):
    field: Literal["aggregated_value", "group_by", "metric"] = "aggregated_value"
    direction: Literal["asc", "desc"] = "desc"


class ChartContext(BaseModel):
    chart_type: ChartType
    x_column: str
    y_column: Optional[str] = None
    aggregation: Optional[str] = None
    title: Optional[str] = None
    filter_column: Optional[str] = None
    filter_value: Optional[str] = None
    data: list[dict[str, Any]] = Field(default_factory=list)


class QueryPlan(BaseModel):
    analysis_type: AnalysisType
    metric: Optional[str] = None
    derived_multiply: Optional[tuple[str, str]] = None
    aggregation: Optional[AggregationOp] = None
    group_by: list[str] = Field(default_factory=list)
    filters: list[FilterSpec] = Field(default_factory=list)
    sort: Optional[SortSpec] = None
    limit: Optional[int] = Field(default=None, ge=1, le=100)
    date_bucket: Optional[Literal["month"]] = None
    date_column: Optional[str] = None
    chart_type: Optional[ChartType] = None
    correlation_columns: list[str] = Field(default_factory=list)
    clarification_message: Optional[str] = None
    clarification_options: list[str] = Field(default_factory=list)
    reason: Optional[str] = None


class QueryRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=500)
    mode: AnalysisMode = "smart"
    chat_id: Optional[str] = None
    # Active workspace context
    scope: Literal["entire", "filtered", "selected"] = "entire"
    selected_row_indices: list[int] = Field(default_factory=list)
    selected_columns: list[str] = Field(default_factory=list)
    active_filters: list[FilterSpec] = Field(default_factory=list)
    chart_context: Optional[ChartContext] = None


class LLMUsageSummary(BaseModel):
    total_questions: int
    deterministic_count: int
    llm_assisted_count: int
    clarification_count: int
    llm_calls: int
    prompt_tokens: int
    completion_tokens: int
    cache_hits: int = 0
    cache_misses: int = 0
    llm_free_rate_pct: float


class QueryResponse(BaseModel):
    dataset_id: str
    filename: str
    question: str
    route: Literal["deterministic", "llm", "clarification", "unsupported"]
    mode: AnalysisMode = "smart"
    scope: str = "entire"
    answer: str
    columns: list[str] = Field(default_factory=list)
    rows: list[dict[str, Any]] = Field(default_factory=list)
    sql: Optional[str] = None
    sql_params: list[Any] = Field(default_factory=list)
    analytical_method: str
    chart: Optional[ChartResponse] = None
    charts: list[ChartResponse] = Field(default_factory=list)
    data_quality_warnings: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    clarification_options: list[str] = Field(default_factory=list)
    workflow_steps: list[dict[str, str]] = Field(default_factory=list)
    provenance: dict[str, Any] = Field(default_factory=dict)
    engine_used: Literal["duckdb", "pandas", "hybrid"] = "duckdb"
    python_code: Optional[str] = None
    python_code_label: Optional[str] = None
    query_plan: Optional[dict[str, Any]] = None
    cache_hit: bool = False
    llm_called: bool = False
    tokens_used: int = 0
    execution_ms: float = 0.0
