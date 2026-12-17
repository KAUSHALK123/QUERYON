"""Safe multi-file DuckDB join builder with duplicate-key warnings."""

from typing import Literal

import duckdb
import pandas as pd

from app.config import MAX_ROWS_PER_FILE
from app.models import DatasetProfile


class JoinValidationError(ValueError):
    """Raised when two datasets cannot be safely joined."""


def _quote_ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def join_dataframes(
    left_df: pd.DataFrame,
    left_profile: DatasetProfile,
    right_df: pd.DataFrame,
    right_profile: DatasetProfile,
    left_col: str,
    right_col: str,
    join_type: Literal["inner", "left"] = "inner",
) -> tuple[pd.DataFrame, list[str], dict[str, int]]:
    """Join two session datasets via DuckDB and return (joined_df, warnings, stats)."""
    if left_col not in left_df.columns:
        raise JoinValidationError(f"Column '{left_col}' not found in {left_profile.filename}.")
    if right_col not in right_df.columns:
        raise JoinValidationError(f"Column '{right_col}' not found in {right_profile.filename}.")

    l_prof = next(c for c in left_profile.columns if c.name == left_col)
    r_prof = next(c for c in right_profile.columns if c.name == right_col)
    if l_prof.semantic_type in ("numeric", "datetime") and r_prof.semantic_type not in (
        "numeric",
        "datetime",
        "identifier",
    ):
        raise JoinValidationError(
            f"Incompatible join key types: '{left_col}' ({l_prof.semantic_type}) vs '{right_col}' ({r_prof.semantic_type})."
        )

    warnings: list[str] = []
    left_dupes = int(left_df[left_col].dropna().duplicated().sum())
    right_dupes = int(right_df[right_col].dropna().duplicated().sum())
    if left_dupes > 0 or right_dupes > 0:
        warnings.append(
            f"Duplicate join keys detected (left: {left_dupes}, right: {right_dupes}); "
            "many-to-many matches can multiply rows."
        )

    # Disambiguate colliding non-key columns from the right table
    left_cols = list(left_df.columns)
    right_select_parts = []
    for col in right_df.columns:
        if col == right_col:
            continue
        alias = f"{col}_right" if col in left_cols else col
        right_select_parts.append(f"r.{_quote_ident(col)} AS {_quote_ident(alias)}")

    left_select_parts = [f"l.{_quote_ident(col)}" for col in left_cols]
    select_sql = ", ".join(left_select_parts + right_select_parts)
    join_kw = "INNER JOIN" if join_type == "inner" else "LEFT JOIN"
    q_l = _quote_ident(left_col)
    q_r = _quote_ident(right_col)

    con = duckdb.connect(database=":memory:")
    try:
        con.register("left_tbl", left_df)
        con.register("right_tbl", right_df)
        sql = (
            f"SELECT {select_sql} FROM left_tbl l {join_kw} right_tbl r "
            f"ON CAST(l.{q_l} AS VARCHAR) = CAST(r.{q_r} AS VARCHAR) "
            f"LIMIT {MAX_ROWS_PER_FILE + 1}"
        )
        joined_df = con.execute(sql).df()
    finally:
        con.close()

    if len(joined_df) > MAX_ROWS_PER_FILE:
        raise JoinValidationError(
            f"Joined result exceeds {MAX_ROWS_PER_FILE:,} rows. Use a more selective key or INNER join."
        )
    if joined_df.empty:
        raise JoinValidationError("Join produced 0 matching rows.")

    stats = {
        "left_rows": len(left_df),
        "right_rows": len(right_df),
        "joined_rows": len(joined_df),
        "joined_columns": len(joined_df.columns),
    }
    return joined_df, warnings, stats
