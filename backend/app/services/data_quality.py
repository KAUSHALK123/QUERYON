"""Data quality checks without modifying the original dataset."""

import pandas as pd

from app.models import DataQualityIssue, DataQualityResponse, DatasetProfile
from app.services.anomaly import detect_iqr_anomalies


def evaluate_data_quality(df: pd.DataFrame, profile: DatasetProfile) -> DataQualityResponse:
    """Inspect missingness, duplicates, constant columns, mixed types, and potential outliers."""
    issues: list[DataQualityIssue] = []
    row_count = profile.row_count
    total_cells = max(row_count * profile.column_count, 1)
    completeness_pct = round(((total_cells - profile.total_missing_cells) / total_cells) * 100, 2)

    # 1. Duplicate rows
    if profile.duplicate_rows > 0:
        dup_pct = round((profile.duplicate_rows / max(row_count, 1)) * 100, 2)
        issues.append(
            DataQualityIssue(
                column=None,
                issue_type="duplicate_rows",
                severity="warning",
                count=profile.duplicate_rows,
                percentage=dup_pct,
                description=(
                    f"Found {profile.duplicate_rows} exact duplicate row(s) ({dup_pct}% of rows). "
                    "Verify whether these are valid repeated records or accidental duplicates."
                ),
            )
        )

    # 2. Missing values & constant columns & mixed-type strings
    for col_prof in profile.columns:
        if col_prof.missing_count > 0:
            severity = "high" if col_prof.missing_pct >= 25.0 else "warning"
            issues.append(
                DataQualityIssue(
                    column=col_prof.name,
                    issue_type="missing_values",
                    severity=severity,
                    count=col_prof.missing_count,
                    percentage=col_prof.missing_pct,
                    description=(
                        f"Column '{col_prof.name}' is missing {col_prof.missing_count} value(s) "
                        f"({col_prof.missing_pct}%)."
                    ),
                )
            )

        if col_prof.unique_count <= 1 and row_count > 1:
            issues.append(
                DataQualityIssue(
                    column=col_prof.name,
                    issue_type="constant_column",
                    severity="info",
                    count=row_count,
                    percentage=100.0,
                    description=(
                        f"Column '{col_prof.name}' has only {col_prof.unique_count} unique value(s), "
                        "so it provides no variation for comparisons."
                    ),
                )
            )

        # Check for numeric-looking strings (including comma/currency/percentage-formatted numbers) inside categorical columns
        if col_prof.semantic_type == "categorical":
            series = df[col_prof.name].dropna()
            if not series.empty:
                raw_str = series.astype(str).str.strip()
                cleaned_str = (
                    raw_str.str.replace(",", "", regex=False)
                    .str.replace(r"^[$€£₹]", "", regex=True)
                    .str.replace(r"%$", "", regex=True)
                )
                coerced = pd.to_numeric(cleaned_str, errors="coerce")
                numeric_ratio = float(coerced.notna().mean())
                has_currency_or_pct = bool(raw_str.str.contains(r"^[$€£₹]|%$", regex=True).any())
                if 0.3 <= numeric_ratio < 1.0:
                    bad_count = int(coerced.isna().sum())
                    issues.append(
                        DataQualityIssue(
                            column=col_prof.name,
                            issue_type="inconsistent_types",
                            severity="warning",
                            count=bad_count,
                            percentage=round((bad_count / len(series)) * 100, 2),
                            description=(
                                f"Column '{col_prof.name}' mixes numbers/comma-formatted numbers and text "
                                f"({bad_count} non-numeric value(s) prevented numeric parsing)."
                            ),
                        )
                    )
                elif numeric_ratio == 1.0 and has_currency_or_pct:
                    issues.append(
                        DataQualityIssue(
                            column=col_prof.name,
                            issue_type="inconsistent_types",
                            severity="info",
                            count=len(series),
                            percentage=100.0,
                            description=(
                                f"Column '{col_prof.name}' contains currency/percentage-formatted values stored as text, "
                                "so numeric aggregations cannot run on it directly without stripping symbols."
                            ),
                        )
                    )

        # Check for unparseable date strings inside datetime columns
        if col_prof.semantic_type == "datetime":
            series = df[col_prof.name].dropna()
            if not series.empty:
                parsed = pd.to_datetime(series, errors="coerce", format="mixed")
                bad_dates = int(parsed.isna().sum())
                if bad_dates > 0:
                    issues.append(
                        DataQualityIssue(
                            column=col_prof.name,
                            issue_type="invalid_dates",
                            severity="warning",
                            count=bad_dates,
                            percentage=round((bad_dates / len(series)) * 100, 2),
                            description=(
                                f"Column '{col_prof.name}' has {bad_dates} unparseable date value(s), "
                                "which are excluded from time-trend charts."
                            ),
                        )
                    )

    # 3. Potential numerical outliers summary (using IQR)
    anomaly_report = detect_iqr_anomalies(df, profile)
    if anomaly_report.total_anomalies > 0:
        by_col: dict[str, int] = {}
        for item in anomaly_report.anomalies:
            by_col[item.column] = by_col.get(item.column, 0) + 1
        for col_name, cnt in by_col.items():
            issues.append(
                DataQualityIssue(
                    column=col_name,
                    issue_type="potential_outliers",
                    severity="info",
                    count=cnt,
                    percentage=round((cnt / max(row_count, 1)) * 100, 2),
                    description=(
                        f"Column '{col_name}' has {cnt} statistical outlier(s) outside the "
                        "1.5x IQR range."
                    ),
                )
            )

    return DataQualityResponse(
        dataset_id=profile.dataset_id,
        filename=profile.filename,
        row_count=profile.row_count,
        column_count=profile.column_count,
        duplicate_rows=profile.duplicate_rows,
        total_missing_cells=profile.total_missing_cells,
        completeness_pct=completeness_pct,
        issues=issues,
    )
