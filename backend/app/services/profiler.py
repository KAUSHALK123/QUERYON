"""Conservative dataset profiling and semantic column type detection."""

import re
from typing import Any

import numpy as np
import pandas as pd

from app.models import ColumnProfile, DatasetProfile, SemanticType

_ID_NAME_PATTERN = re.compile(
    r"(^id$|_id$|^customerid$|^accountid$|^invoiceno$|^stockcode$|^uuid$|^guid$|phone|mobile|zip|postal|pincode|ssn|code$)",
    re.IGNORECASE,
)
_BOOL_VALUES = {"true", "false", "yes", "no"}


def _to_python_scalar(val: Any) -> Any:
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return None
    if pd.isna(val):
        return None
    if isinstance(val, (np.integer,)):
        return int(val)
    if isinstance(val, (np.floating,)):
        return round(float(val), 4)
    if isinstance(val, (np.bool_,)):
        return bool(val)
    if isinstance(val, pd.Timestamp):
        return val.isoformat()
    return val


def _is_boolean_series(series: pd.Series) -> bool:
    if pd.api.types.is_bool_dtype(series):
        return True
    non_null = series.dropna()
    if non_null.empty:
        return False
    if pd.api.types.is_object_dtype(series) or pd.api.types.is_string_dtype(series):
        unique_lower = {str(v).strip().lower() for v in non_null.unique()}
        return len(unique_lower) <= 2 and unique_lower.issubset(_BOOL_VALUES)
    return False


def _is_datetime_series(series: pd.Series) -> bool:
    if pd.api.types.is_datetime64_any_dtype(series):
        return True
    if pd.api.types.is_numeric_dtype(series):
        return False
    non_null = series.dropna()
    if non_null.empty:
        return False

    sample = non_null.astype(str).str.strip().head(200)
    # Fast-path skip long free-text or digitless strings before calling pd.to_datetime
    if float(sample.str.contains(r"\d", regex=True).mean()) < 0.8:
        return False
    # Require at least one date separator (-, /, :) so plain words/numbers aren't coerced
    has_date_chars = sample.str.contains(r"[-/:]", regex=True).mean()
    if has_date_chars < 0.8:
        return False

    parsed = pd.to_datetime(sample, errors="coerce", format="mixed")
    return float(parsed.notna().mean()) >= 0.8


def _is_identifier_column(name: str, series: pd.Series, total_rows: int) -> bool:
    if _ID_NAME_PATTERN.search(name):
        return True
    # High-cardinality integer columns named like keys/numbers without decimals
    if pd.api.types.is_integer_dtype(series) and total_rows >= 10:
        non_null = series.dropna()
        if len(non_null) == total_rows and non_null.nunique() == total_rows:
            # Only treat as identifier if monotonically increasing or name hints at it
            if non_null.is_monotonic_increasing and "age" not in name.lower() and "year" not in name.lower():
                return True
    return False


def detect_semantic_type(name: str, series: pd.Series, total_rows: int) -> SemanticType:
    if _is_boolean_series(series):
        return "boolean"
    if _is_identifier_column(name, series, total_rows):
        return "identifier"
    if pd.api.types.is_numeric_dtype(series):
        return "numeric"
    if _is_datetime_series(series):
        return "datetime"
    return "categorical"


def profile_dataframe(
    dataset_id: str,
    filename: str,
    file_size_bytes: int,
    df: pd.DataFrame,
    created_at: str,
) -> DatasetProfile:
    """Compute column profiles, semantic types, and dataset summary metrics."""
    row_count = int(len(df))
    column_count = int(len(df.columns))
    duplicate_rows = int(df.duplicated().sum())
    total_missing_cells = int(df.isna().sum().sum())

    columns: list[ColumnProfile] = []
    numeric_cols: list[str] = []
    categorical_cols: list[str] = []
    datetime_cols: list[str] = []
    boolean_cols: list[str] = []
    identifier_cols: list[str] = []

    for col in df.columns:
        series = df[col]
        sem_type = detect_semantic_type(str(col), series, row_count)
        missing_count = int(series.isna().sum())
        missing_pct = round((missing_count / row_count) * 100, 2) if row_count > 0 else 0.0
        unique_count = int(series.nunique(dropna=True))
        non_null = series.dropna()

        min_val = None
        max_val = None
        mean_val = None
        median_val = None
        std_val = None

        if sem_type == "numeric" and not non_null.empty:
            numeric_cols.append(str(col))
            min_val = _to_python_scalar(non_null.min())
            max_val = _to_python_scalar(non_null.max())
            mean_val = _to_python_scalar(non_null.mean())
            median_val = _to_python_scalar(non_null.median())
            std_val = _to_python_scalar(non_null.std(ddof=1)) if len(non_null) > 1 else 0.0
        elif sem_type == "datetime":
            datetime_cols.append(str(col))
            parsed_dates = pd.to_datetime(non_null, errors="coerce", format="mixed").dropna()
            if not parsed_dates.empty:
                min_val = parsed_dates.min().strftime("%Y-%m-%d")
                max_val = parsed_dates.max().strftime("%Y-%m-%d")
        elif sem_type == "boolean":
            boolean_cols.append(str(col))
        elif sem_type == "identifier":
            identifier_cols.append(str(col))
        else:
            categorical_cols.append(str(col))

        samples = [_to_python_scalar(v) for v in non_null.head(3).tolist()]

        columns.append(
            ColumnProfile(
                name=str(col),
                raw_dtype=str(series.dtype),
                semantic_type=sem_type,
                missing_count=missing_count,
                missing_pct=missing_pct,
                unique_count=unique_count,
                min_value=min_val,
                max_value=max_val,
                mean=mean_val,
                median=median_val,
                std=std_val,
                sample_values=samples,
            )
        )

    return DatasetProfile(
        dataset_id=dataset_id,
        filename=filename,
        file_size_bytes=file_size_bytes,
        row_count=row_count,
        column_count=column_count,
        created_at=created_at,
        columns=columns,
        numeric_columns=numeric_cols,
        categorical_columns=categorical_cols,
        datetime_columns=datetime_cols,
        boolean_columns=boolean_cols,
        identifier_columns=identifier_cols,
        duplicate_rows=duplicate_rows,
        total_missing_cells=total_missing_cells,
    )
