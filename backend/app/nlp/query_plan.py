"""Shared Pydantic query-plan and response schemas for Phase 2."""

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field

from app.models import ChartResponse, ChartType

AnalysisType = Literal[
    "aggregation",
    "top_n",
    "trend",
    "summary",
    "missing_values",
    "duplicates",
    "anomalies",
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

FilterOperator = Literal["=", "!=", ">", ">=", "<", "<=", "contains"]


class FilterSpec(BaseModel):
    column: str
    operator: FilterOperator = "="
    value: str | int | float


class SortSpec(BaseModel):
    field: Literal["aggregated_value", "group_by", "metric"] = "aggregated_value"
    direction: Literal["asc", "desc"] = "desc"


class QueryPlan(BaseModel):
    analysis_type: AnalysisType
    metric: Optional[str] = None
    aggregation: Optional[AggregationOp] = None
    group_by: list[str] = Field(default_factory=list)
    filters: list[FilterSpec] = Field(default_factory=list)
    sort: Optional[SortSpec] = None
    limit: Optional[int] = Field(default=None, ge=1, le=100)
    date_bucket: Optional[Literal["month"]] = None
    date_column: Optional[str] = None
    chart_type: Optional[ChartType] = None
    clarification_message: Optional[str] = None
    clarification_options: list[str] = Field(default_factory=list)
    reason: Optional[str] = None


class QueryRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=500)


class LLMUsageSummary(BaseModel):
    total_questions: int
    deterministic_count: int
    llm_assisted_count: int
    clarification_count: int
    llm_calls: int
    prompt_tokens: int
    completion_tokens: int
    llm_free_rate_pct: float


class QueryResponse(BaseModel):
    dataset_id: str
    filename: str
    question: str
    route: Literal["deterministic", "llm", "clarification", "unsupported"]
    answer: str
    columns: list[str] = Field(default_factory=list)
    rows: list[dict[str, Any]] = Field(default_factory=list)
    sql: Optional[str] = None
    sql_params: list[Any] = Field(default_factory=list)
    analytical_method: str
    chart: Optional[ChartResponse] = None
    data_quality_warnings: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    clarification_options: list[str] = Field(default_factory=list)
    llm_called: bool = False
    tokens_used: int = 0
    execution_ms: float = 0.0
