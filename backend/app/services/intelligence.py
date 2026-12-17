"""Automatic Dataset Intelligence Profile & cached semantic dataset understanding."""

from threading import Lock
from typing import Any, Literal, Optional

import pandas as pd
from pydantic import BaseModel, Field

from app.models import DatasetProfile
from app.services.analytics import (
    build_adaptive_dashboard,
    compute_correlation_matrix,
    rank_categorical_dimensions,
    rank_numeric_metrics,
)
from app.services.anomaly import detect_iqr_anomalies
from app.services.insights import generate_dataset_insights


class DatasetIntelligenceProfile(BaseModel):
    dataset_id: str
    dataset_version: int = 1
    filename: str
    status: Literal["processing", "ready", "semantic_unavailable", "failed"] = "ready"
    row_count: int
    column_count: int
    numeric_columns: list[str]
    categorical_columns: list[str]
    datetime_columns: list[str]
    boolean_columns: list[str]
    identifier_columns: list[str]
    date_ranges: dict[str, dict[str, str]] = Field(default_factory=dict)
    important_metrics: list[str] = Field(default_factory=list)
    derived_metrics: list[dict[str, str]] = Field(default_factory=list)
    key_findings: list[str] = Field(default_factory=list)
    quality_warnings: list[str] = Field(default_factory=list)
    anomaly_count: int = 0
    top_relationships: list[dict[str, Any]] = Field(default_factory=list)
    # Semantic understanding (clearly separated into verified facts vs inferred meaning)
    dataset_overview: str
    row_meaning: str
    column_meanings: dict[str, str] = Field(default_factory=dict)
    analytical_opportunities: list[str] = Field(default_factory=list)
    suggested_questions: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    semantic_source: Literal["deterministic_template", "llm_enriched"] = "deterministic_template"


class IntelligenceCache:
    """Thread-safe cache keyed by (session_id, dataset_id, dataset_version)."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._store: dict[str, DatasetIntelligenceProfile] = {}

    @staticmethod
    def _key(session_id: str, dataset_id: str, version: int) -> str:
        return f"{session_id}::{dataset_id}::v{version}"

    def get(
        self, session_id: str, dataset_id: str, version: int
    ) -> Optional[DatasetIntelligenceProfile]:
        with self._lock:
            return self._store.get(self._key(session_id, dataset_id, version))

    def set(
        self, session_id: str, dataset_id: str, version: int, prof: DatasetIntelligenceProfile
    ) -> None:
        with self._lock:
            self._store[self._key(session_id, dataset_id, version)] = prof

    def invalidate(self, session_id: str, dataset_id: str) -> None:
        prefix = f"{session_id}::{dataset_id}::"
        with self._lock:
            for k in [key for key in self._store if key.startswith(prefix)]:
                self._store.pop(k, None)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


intelligence_cache = IntelligenceCache()


def _infer_domain_and_columns(
    df: pd.DataFrame, profile: DatasetProfile
) -> tuple[str, str, dict[str, str], list[dict[str, str]], list[str]]:
    """Infer domain overview, row meaning, column meanings, derived metrics, and domain caveats."""
    cols_lower = {c.name.lower(): c.name for c in profile.columns}
    col_meanings: dict[str, str] = {}
    derived: list[dict[str, str]] = []
    extra_limits: list[str] = []

    # Check for derived retail transaction value (Quantity * UnitPrice)
    qty_col = next((cols_lower[k] for k in ("quantity", "qty", "units", "units_sold") if k in cols_lower), None)
    price_col = next((cols_lower[k] for k in ("unitprice", "unit_price", "price") if k in cols_lower), None)
    if qty_col and price_col:
        derived.append(
            {
                "name": "transaction_value",
                "formula": f"{qty_col} * {price_col}",
                "description": f"Calculated line-item transaction value ({qty_col} multiplied by {price_col}).",
            }
        )

    # Detect normalized [0, 1] weather/sensor columns (like Bike Sharing temp/atemp/hum/windspeed)
    for col_name in profile.numeric_columns:
        c_low = col_name.lower()
        c_prof = next(c for c in profile.columns if c.name == col_name)
        is_unit_interval = (
            c_prof.min_value is not None
            and c_prof.max_value is not None
            and 0.0 <= float(c_prof.min_value)
            and float(c_prof.max_value) <= 1.0
        )
        if c_low in ("temp", "atemp") and is_unit_interval:
            col_meanings[col_name] = (
                "Inferred normalized temperature on a [0, 1] scale (not raw degrees Celsius)."
            )
            extra_limits.append(
                f"Column '{col_name}' lies in [0, 1] and appears normalized rather than raw Celsius."
            )
        elif c_low == "hum" and is_unit_interval:
            col_meanings[col_name] = "Inferred normalized humidity on a [0, 1] scale."
        elif c_low == "windspeed" and is_unit_interval:
            col_meanings[col_name] = "Inferred normalized wind speed on a [0, 1] scale."
        elif c_low in ("cnt", "total_rentals") and "casual" in cols_lower and "registered" in cols_lower:
            col_meanings[col_name] = (
                "Total rental count (likely equals casual + registered; avoid double-counting all three)."
            )
            extra_limits.append(
                f"Do not sum '{col_name}' together with 'casual' and 'registered' as that double-counts rentals."
            )
        elif c_prof.min_value is not None and float(c_prof.min_value) < 0:
            col_meanings[col_name] = (
                f"Numeric metric spanning {c_prof.min_value} to {c_prof.max_value} (includes negative values such as returns/cancellations or adjustments)."
            )
            extra_limits.append(
                f"Column '{col_name}' contains negative values (e.g., returns or cancellations); totals reflect net sums unless filtered."
            )
        else:
            col_meanings[col_name] = (
                f"Numeric measurement (range {c_prof.min_value} to {c_prof.max_value}, mean {c_prof.mean})."
            )

    for col_name in profile.identifier_columns:
        col_meanings[col_name] = "Identifier key excluded from averages and outlier flags."
    for col_name in profile.datetime_columns:
        col_meanings[col_name] = "Timestamp / date dimension used for chronological trends."
    for col_name in profile.boolean_columns:
        col_meanings[col_name] = "Binary/boolean flag for conditional comparisons."
    for col_name in profile.categorical_columns:
        c_prof = next(c for c in profile.columns if c.name == col_name)
        col_meanings[col_name] = f"Categorical dimension with {c_prof.unique_count} distinct value(s)."

    # Domain pattern recognition (strictly based on observed columns; no invented brand/currency)
    if qty_col and price_col and any(k in cols_lower for k in ("invoiceno", "invoice_no", "stockcode", "country")):
        overview = (
            f"Verified facts: {profile.filename} contains {profile.row_count:,} records across {profile.column_count} columns. "
            f"Inferred domain: This dataset appears to contain retail transaction line items with invoice/product identifiers, "
            f"quantities ({qty_col}), unit prices ({price_col}), dates, and geographic categories. "
            "Currency units and company identity are not stated in the CSV."
        )
        row_meaning = "Each row appears to represent an individual transaction or invoice line item."
    elif {"dteday", "hr", "cnt"}.issubset(cols_lower.keys()) or (
        "casual" in cols_lower and "registered" in cols_lower
    ):
        overview = (
            f"Verified facts: {profile.filename} contains {profile.row_count:,} records across {profile.column_count} columns. "
            "Inferred domain: This dataset appears to contain bicycle rental observations with calendar/hour fields, "
            "normalized weather indicators, and rental counts (casual, registered, and total cnt)."
        )
        row_meaning = "Each row appears to represent a time-indexed rental observation (e.g., hourly count and weather conditions)."
    elif {"marks", "subject"}.issubset(cols_lower.keys()) or "student_id" in cols_lower:
        overview = (
            f"Verified facts: {profile.filename} contains {profile.row_count:,} records across {profile.column_count} columns. "
            "Inferred domain: This dataset appears to contain student academic performance records across subjects."
        )
        row_meaning = "Each row appears to represent a student's record or subject assessment."
    elif {"department", "wait_time_mins"}.issubset(cols_lower.keys()) or "visit_id" in cols_lower:
        overview = (
            f"Verified facts: {profile.filename} contains {profile.row_count:,} records across {profile.column_count} columns. "
            "Inferred domain: This dataset appears to contain clinic or hospital visit records with departments and billing/wait metrics."
        )
        row_meaning = "Each row appears to represent an individual patient visit."
    else:
        metrics_preview = ", ".join(profile.numeric_columns[:3]) or "count metrics"
        dims_preview = ", ".join(profile.categorical_columns[:3]) or "available attributes"
        overview = (
            f"Verified facts: {profile.filename} contains {profile.row_count:,} records and {profile.column_count} columns "
            f"({len(profile.numeric_columns)} numeric, {len(profile.categorical_columns)} categorical, "
            f"{len(profile.datetime_columns)} date/time). "
            f"It supports analyzing {metrics_preview} across {dims_preview}."
        )
        row_meaning = "Each row represents one structured observation in the uploaded CSV."

    return overview, row_meaning, col_meanings, derived, list(dict.fromkeys(extra_limits))


def build_dataset_intelligence(
    df: pd.DataFrame,
    profile: DatasetProfile,
    session_id: str = "default",
    version: int = 1,
    use_cache: bool = True,
) -> DatasetIntelligenceProfile:
    """Compute (or return cached) factual + semantic Dataset Intelligence Profile."""
    if use_cache:
        cached = intelligence_cache.get(session_id, profile.dataset_id, version)
        if cached is not None:
            return cached

    dash = build_adaptive_dashboard(df, profile)
    insights = generate_dataset_insights(df, profile)
    anom = detect_iqr_anomalies(df, profile)
    corr = compute_correlation_matrix(df, profile)

    date_ranges: dict[str, dict[str, str]] = {}
    for c in profile.columns:
        if c.semantic_type == "datetime" and c.min_value and c.max_value:
            date_ranges[c.name] = {"min": str(c.min_value), "max": str(c.max_value)}

    overview, row_meaning, col_meanings, derived, extra_limits = _infer_domain_and_columns(
        df, profile
    )

    # Identify genuinely important metrics (avoid ranking discrete integer codes ahead of main counts/amounts)
    important_metrics = rank_numeric_metrics(profile)
    ranked_cats = rank_categorical_dimensions(profile)

    # Analytical opportunities & rich dynamic starter questions (always >= 5 across any schema)
    opportunities: list[str] = []
    suggested: list[str] = ["What is this dataset about?"]

    primary_metric = important_metrics[0] if important_metrics else None
    primary_cat = ranked_cats[0] if ranked_cats else None
    secondary_cat = ranked_cats[1] if len(ranked_cats) >= 2 else None
    primary_date = profile.datetime_columns[0] if profile.datetime_columns else None

    if primary_metric and primary_cat:
        opportunities.append(f"Compare {primary_metric} across {primary_cat} categories.")
        suggested.append(f"Which {primary_cat} has the highest {primary_metric}?")
    elif primary_cat:
        opportunities.append(f"Inspect record distribution across {primary_cat} categories.")
        suggested.append(f"Show record counts by {primary_cat}")

    if secondary_cat:
        suggested.append(f"Show record counts by {secondary_cat}")

    if derived:
        d0 = derived[0]
        opportunities.append(f"Compute derived {d0['name']} ({d0['formula']}).")
        if primary_cat:
            suggested.append(f"Which {primary_cat} has the highest transaction value?")

    if primary_date and primary_metric:
        opportunities.append(f"Track monthly {primary_metric} trends over {primary_date}.")
        suggested.append(f"Show monthly {primary_metric} trends")
    elif primary_metric:
        opportunities.append(f"Summarize total and average {primary_metric}.")
        suggested.append(f"What is the total and average {primary_metric}?")

    if len(important_metrics) >= 2:
        opportunities.append(
            f"Inspect Pearson correlation between {important_metrics[0]} and {important_metrics[1]}."
        )
        suggested.append(
            f"What is the relationship between {important_metrics[0]} and {important_metrics[1]}?"
        )

    if profile.total_missing_cells > 0:
        suggested.append("Which columns have missing values?")
    if anom.total_anomalies > 0:
        opportunities.append("Audit missing values and 1.5x IQR statistical outliers.")
        suggested.append("Detect anomalies in the dataset")

    # Guarantee useful baseline prompts even on plain categorical/text CSVs
    for fallback_q in (
        "How many records are present?",
        "What important patterns exist in the data?",
        "Are there duplicate records or missing values?",
        "What columns are in this dataset?",
    ):
        if len(list(dict.fromkeys(suggested))) >= 6:
            break
        suggested.append(fallback_q)

    quality_warnings: list[str] = []
    if profile.total_missing_cells > 0:
        missing_cols = [f"{c.name} ({c.missing_pct}%)" for c in profile.columns if c.missing_count > 0]
        quality_warnings.append(
            f"{profile.total_missing_cells:,} missing cells across {', '.join(missing_cols[:4])}."
        )
    if profile.duplicate_rows > 0:
        quality_warnings.append(f"{profile.duplicate_rows:,} exact duplicate row(s) detected.")
    if anom.total_anomalies > 0:
        quality_warnings.append(f"{anom.total_anomalies:,} statistical IQR outlier(s) detected.")

    limitations = [
        "Original uploaded records are never altered or imputed during profiling.",
        "Statistical correlations and outliers do not establish real-world causation or error.",
        *extra_limits,
    ]

    intel = DatasetIntelligenceProfile(
        dataset_id=profile.dataset_id,
        dataset_version=version,
        filename=profile.filename,
        status="ready",
        row_count=profile.row_count,
        column_count=profile.column_count,
        numeric_columns=profile.numeric_columns,
        categorical_columns=profile.categorical_columns,
        datetime_columns=profile.datetime_columns,
        boolean_columns=profile.boolean_columns,
        identifier_columns=profile.identifier_columns,
        date_ranges=date_ranges,
        important_metrics=important_metrics[:5],
        derived_metrics=derived,
        key_findings=[i.summary for i in insights.insights[:4]],
        quality_warnings=quality_warnings,
        anomaly_count=anom.total_anomalies,
        top_relationships=corr.get("pairs", [])[:4],
        dataset_overview=overview,
        row_meaning=row_meaning,
        column_meanings=col_meanings,
        analytical_opportunities=opportunities[:5],
        suggested_questions=list(dict.fromkeys(suggested))[:6],
        limitations=limitations,
        semantic_source="deterministic_template",
    )

    if use_cache:
        intelligence_cache.set(session_id, profile.dataset_id, version, intel)
    return intel
