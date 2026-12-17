"""IQR-based numerical anomaly detection."""

from typing import Any

import numpy as np
import pandas as pd

from app.models import (
    AnomalyItem,
    AnomalyResponse,
    DatasetProfile,
    SkippedAnomalyColumn,
)


def _clean_row_preview(row: pd.Series) -> dict[str, Any]:
    preview: dict[str, Any] = {}
    for k, v in row.items():
        if pd.isna(v):
            preview[str(k)] = None
        elif isinstance(v, (np.integer,)):
            preview[str(k)] = int(v)
        elif isinstance(v, (np.floating,)):
            preview[str(k)] = round(float(v), 4)
        else:
            preview[str(k)] = str(v) if isinstance(v, pd.Timestamp) else v
    return preview


def detect_iqr_anomalies(df: pd.DataFrame, profile: DatasetProfile) -> AnomalyResponse:
    """Detect numerical outliers using Q1 - 1.5*IQR and Q3 + 1.5*IQR."""
    anomalies: list[AnomalyItem] = []
    skipped: list[SkippedAnomalyColumn] = []

    for col_name in profile.identifier_columns:
        skipped.append(
            SkippedAnomalyColumn(column=col_name, reason="Excluded identifier column.")
        )

    for col_name in profile.numeric_columns:
        series = df[col_name].dropna()
        if len(series) < 4:
            skipped.append(
                SkippedAnomalyColumn(
                    column=col_name,
                    reason=f"Insufficient non-null values ({len(series)} < 4 required for IQR).",
                )
            )
            continue

        q1 = float(series.quantile(0.25))
        q3 = float(series.quantile(0.75))
        iqr = q3 - q1

        if iqr == 0:
            skipped.append(
                SkippedAnomalyColumn(
                    column=col_name,
                    reason="IQR is 0 (values are constant or too concentrated for IQR).",
                )
            )
            continue

        lower_bound = q1 - 1.5 * iqr
        upper_bound = q3 + 1.5 * iqr

        outlier_mask = (df[col_name] < lower_bound) | (df[col_name] > upper_bound)
        flagged_df = df[outlier_mask.fillna(False)]

        for idx, row in flagged_df.iterrows():
            val = float(row[col_name])
            direction = "high" if val > upper_bound else "low"
            bound_used = upper_bound if direction == "high" else lower_bound
            comparator = "above upper bound" if direction == "high" else "below lower bound"
            excess_amount = abs(val - bound_used)
            excess_pct = (
                round((excess_amount / abs(bound_used)) * 100, 2)
                if bound_used != 0
                else None
            )
            implication = (
                f"This record's {col_name} ({round(val, 2)}) is substantially higher than the "
                f"middle 50% of values ({round(q1, 2)}–{round(q3, 2)}); verify if it reflects an "
                "exceptional transaction or a data-entry error."
                if direction == "high"
                else f"This record's {col_name} ({round(val, 2)}) falls well below typical values "
                f"({round(q1, 2)}–{round(q3, 2)}); check whether it indicates an incomplete or unusual case."
            )
            anomalies.append(
                AnomalyItem(
                    column=col_name,
                    row_index=int(idx) + 1,  # 1-based data row index for readability
                    value=round(val, 4),
                    q1=round(q1, 4),
                    q3=round(q3, 4),
                    iqr=round(iqr, 4),
                    lower_bound=round(lower_bound, 4),
                    upper_bound=round(upper_bound, 4),
                    direction=direction,
                    excess_amount=round(excess_amount, 4),
                    excess_pct=excess_pct,
                    reason=(
                        f"{col_name}={round(val, 4)} is {round(excess_amount, 4)} {comparator} ({round(bound_used, 4)}). "
                        f"Q1={round(q1, 4)}, Q3={round(q3, 4)}, IQR={round(iqr, 4)}."
                    ),
                    implication=implication,
                    row_preview=_clean_row_preview(row),
                )
            )

    return AnomalyResponse(
        dataset_id=profile.dataset_id,
        filename=profile.filename,
        total_anomalies=len(anomalies),
        anomalies=anomalies,
        skipped_columns=skipped,
    )
