"""Non-destructive Pandas data cleaning workspace."""

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field
import pandas as pd


class CleaningRequest(BaseModel):
    drop_duplicates: bool = False
    trim_whitespace: bool = False
    fillna_numeric: Optional[Literal["mean", "median"]] = None
    fillna_categorical_value: Optional[str] = None
    drop_columns: list[str] = Field(default_factory=list)
    preview_only: bool = True


def apply_cleaning_operations(
    df: pd.DataFrame, req: CleaningRequest
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Apply user-approved Pandas cleaning operations onto a copy (never mutates original)."""
    cleaned = df.copy()
    actions: list[str] = []

    if req.drop_columns:
        valid_drops = [c for c in req.drop_columns if c in cleaned.columns]
        if valid_drops and len(valid_drops) < len(cleaned.columns):
            cleaned = cleaned.drop(columns=valid_drops)
            actions.append(f"Dropped column(s): {', '.join(valid_drops)}")

    if req.trim_whitespace:
        obj_cols = cleaned.select_dtypes(include=["object", "string"]).columns
        for col in obj_cols:
            cleaned[col] = cleaned[col].apply(
                lambda v: v.strip() if isinstance(v, str) else v
            )
        if len(obj_cols) > 0:
            actions.append(f"Trimmed whitespace in {len(obj_cols)} text column(s)")

    if req.drop_duplicates:
        before = len(cleaned)
        cleaned = cleaned.drop_duplicates().reset_index(drop=True)
        removed = before - len(cleaned)
        actions.append(f"Removed {removed} duplicate row(s)")

    if req.fillna_numeric:
        num_cols = cleaned.select_dtypes(include=["number"]).columns
        filled_cols = 0
        for col in num_cols:
            if cleaned[col].isna().any():
                fill_val = (
                    cleaned[col].mean()
                    if req.fillna_numeric == "mean"
                    else cleaned[col].median()
                )
                if pd.notna(fill_val):
                    cleaned[col] = cleaned[col].fillna(round(float(fill_val), 4))
                    filled_cols += 1
        actions.append(
            f"Filled missing numeric cells in {filled_cols} column(s) with {req.fillna_numeric}"
        )

    if req.fillna_categorical_value is not None and req.fillna_categorical_value != "":
        cat_cols = cleaned.select_dtypes(include=["object", "string"]).columns
        filled_cats = 0
        for col in cat_cols:
            if cleaned[col].isna().any():
                cleaned[col] = cleaned[col].fillna(req.fillna_categorical_value)
                filled_cats += 1
        actions.append(
            f"Filled missing text cells in {filled_cats} column(s) with '{req.fillna_categorical_value}'"
        )

    summary = {
        "original_rows": int(len(df)),
        "cleaned_rows": int(len(cleaned)),
        "original_missing": int(df.isna().sum().sum()),
        "cleaned_missing": int(cleaned.isna().sum().sum()),
        "original_duplicates": int(df.duplicated().sum()),
        "cleaned_duplicates": int(cleaned.duplicated().sum()),
        "actions_applied": actions,
    }
    return cleaned, summary
