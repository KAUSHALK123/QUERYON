"""Deterministic business insight generation & grounded entity diagnostics."""

from typing import Any, Optional

import duckdb
import pandas as pd

from app.models import DatasetProfile, InsightItem, InsightsResponse
from app.services.analytics import rank_categorical_dimensions, rank_numeric_metrics
from app.services.anomaly import detect_iqr_anomalies


def _quote_ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def generate_dataset_insights(df: pd.DataFrame, profile: DatasetProfile) -> InsightsResponse:
    """Compute grounded statistical insights using DuckDB and Pandas (0 LLM calls)."""
    insights: list[InsightItem] = []

    ranked_nums = rank_numeric_metrics(profile)
    ranked_cats = rank_categorical_dimensions(profile)

    # 1. Category performance & concentration
    if ranked_cats and ranked_nums:
        cat_col = ranked_cats[0]
        num_col = ranked_nums[0]
        q_cat = _quote_ident(cat_col)
        q_num = _quote_ident(num_col)

        con = duckdb.connect(database=":memory:")
        try:
            con.register("dataset", df)
            rows = con.execute(
                f"""
                SELECT CAST({q_cat} AS VARCHAR) AS grp, SUM({q_num}) AS total_val, COUNT(*) AS cnt
                FROM dataset
                WHERE {q_cat} IS NOT NULL AND {q_num} IS NOT NULL
                GROUP BY {q_cat}
                ORDER BY total_val DESC
                """
            ).fetchall()
        finally:
            con.close()

        if len(rows) >= 2:
            top_grp, top_val, _ = rows[0]
            bot_grp, bot_val, _ = rows[-1]
            grand_total = sum(float(r[1]) for r in rows if r[1] is not None)
            top_val_f = float(top_val)
            bot_val_f = float(bot_val)

            share_str = ""
            if grand_total > 0 and top_val_f >= 0:
                share_pct = round((top_val_f / grand_total) * 100, 1)
                share_str = f" ({share_pct}% of total {num_col})"
                if share_pct >= 50.0:
                    insights.append(
                        InsightItem(
                            title=f"High Concentration in {cat_col}",
                            category="concentration",
                            summary=(
                                f"'{top_grp}' accounts for {share_pct}% of total {num_col}, "
                                "creating significant dependency on a single category."
                            ),
                            supporting_calculation=(
                                f"{top_grp} SUM({num_col}) = {top_val_f:,.2f} / Grand Total = {grand_total:,.2f}"
                            ),
                            limitation="Concentration is computed on non-null records only.",
                        )
                    )

            insights.append(
                InsightItem(
                    title=f"Top & Bottom {cat_col} by {num_col}",
                    category="performance",
                    summary=(
                        f"'{top_grp}' leads {cat_col} with {top_val_f:,.2f} in total {num_col}{share_str}, "
                        f"while '{bot_grp}' is lowest at {bot_val_f:,.2f}."
                    ),
                    supporting_calculation=(
                        f"GROUP BY {cat_col}, SUM({num_col}): max={top_val_f:,.2f}, min={bot_val_f:,.2f}"
                    ),
                )
            )
    elif ranked_cats:
        cat_col = ranked_cats[0]
        vc = df[cat_col].dropna().astype(str).value_counts()
        if not vc.empty:
            top_grp = str(vc.index[0])
            top_cnt = int(vc.iloc[0])
            pct = round((top_cnt / max(profile.row_count, 1)) * 100, 1)
            insights.append(
                InsightItem(
                    title=f"Most Frequent {cat_col}",
                    category="concentration",
                    summary=f"'{top_grp}' is the most common {cat_col} with {top_cnt:,} records ({pct}% of dataset).",
                    supporting_calculation=f"GROUP BY {cat_col} COUNT(*): max={top_cnt:,}",
                )
            )

    # 2. Time-based trend insight
    if profile.datetime_columns and ranked_nums:
        date_col = profile.datetime_columns[0]
        num_col = ranked_nums[0]
        temp = df[[date_col, num_col]].copy()
        temp[date_col] = pd.to_datetime(temp[date_col], errors="coerce", format="mixed")
        temp = temp.dropna(subset=[date_col, num_col])
        if not temp.empty:
            temp["period"] = temp[date_col].dt.strftime("%Y-%m")
            grouped = temp.groupby("period", as_index=False)[num_col].sum().sort_values("period")
            if len(grouped) >= 2:
                p0, v0 = str(grouped.iloc[0]["period"]), float(grouped.iloc[0][num_col])
                p1, v1 = str(grouped.iloc[-1]["period"]), float(grouped.iloc[-1][num_col])
                change_text = ""
                if v0 != 0:
                    pct_change = round(((v1 - v0) / abs(v0)) * 100, 1)
                    direction = "increased" if pct_change >= 0 else "decreased"
                    change_text = f" ({direction} by {abs(pct_change)}% from {p0} to {p1})"
                insights.append(
                    InsightItem(
                        title=f"Monthly {num_col} Trajectory",
                        category="trend",
                        summary=(
                            f"Across {len(grouped)} months ({p0} to {p1}), monthly {num_col} moved "
                            f"from {v0:,.2f} to {v1:,.2f}{change_text}."
                        ),
                        supporting_calculation=f"STRFTIME({date_col}, '%Y-%m') SUM({num_col}): {p0}={v0:,.2f}, {p1}={v1:,.2f}",
                        limitation="Observed period change may include outliers or partial-month data.",
                    )
                )

    # 3. Data quality & missingness insight
    if profile.total_missing_cells > 0 or profile.duplicate_rows > 0:
        missing_cols = [f"{c.name} ({c.missing_count})" for c in profile.columns if c.missing_count > 0]
        insights.append(
            InsightItem(
                title="Data Completeness & Duplicates",
                category="quality",
                summary=(
                    f"Dataset has {profile.total_missing_cells} missing cell(s) "
                    + (f"in {', '.join(missing_cols)} " if missing_cols else "")
                    + f"and {profile.duplicate_rows} exact duplicate row(s)."
                ),
                supporting_calculation=(
                    f"Missing cells={profile.total_missing_cells}, Duplicate rows={profile.duplicate_rows}"
                ),
                limitation="Missing values are excluded from numeric sums/averages rather than imputed.",
            )
        )

    # 4. IQR Anomaly summary insight
    anom = detect_iqr_anomalies(df, profile)
    if anom.total_anomalies > 0:
        sample = anom.anomalies[0]
        insights.append(
            InsightItem(
                title=f"{anom.total_anomalies} Statistical Outlier(s) Flagged",
                category="anomaly",
                summary=(
                    f"IQR analysis flagged {anom.total_anomalies} outlier(s), led by row {sample.row_index} "
                    f"where {sample.column}={sample.value:,.2f} (expected [{sample.lower_bound:,.2f}, {sample.upper_bound:,.2f}])."
                ),
                supporting_calculation=f"1.5x IQR bounds on {sample.column}: [{sample.lower_bound}, {sample.upper_bound}]",
                limitation=anom.note,
            )
        )

    if not insights:
        insights.append(
            InsightItem(
                title="Dataset Overview",
                category="performance",
                summary=f"{profile.filename} contains {profile.row_count} rows across {profile.column_count} columns with complete data.",
                supporting_calculation=f"Rows={profile.row_count}, Columns={profile.column_count}",
            )
        )

    narrative = " ".join(i.summary for i in insights[:3])
    return InsightsResponse(
        dataset_id=profile.dataset_id,
        filename=profile.filename,
        insights=insights,
        narrative_summary=narrative,
        llm_used=False,
    )


def diagnose_entity_performance(
    df: pd.DataFrame,
    profile: DatasetProfile,
    entity_col: str,
    entity_value: str,
) -> dict[str, Any]:
    """Compute multi-metric evidence for 'Why is <entity> underperforming/high?' without guessing causes."""
    q_col = _quote_ident(entity_col)
    sub = df[df[entity_col].astype(str).str.lower() == entity_value.strip().lower()]
    if sub.empty:
        return {
            "found": False,
            "answer": f"No rows matched {entity_col} = '{entity_value}'.",
            "rows": [],
            "assumptions": [],
        }

    evidence_rows: list[dict[str, Any]] = []
    facts: list[str] = [f"{entity_value} appears in {len(sub)} of {len(df)} rows."]

    for num_col in profile.numeric_columns[:4]:
        entity_series = sub[num_col].dropna()
        all_series = df[num_col].dropna()
        if entity_series.empty or all_series.empty:
            continue
        ent_sum = round(float(entity_series.sum()), 2)
        ent_avg = round(float(entity_series.mean()), 2)
        all_avg = round(float(all_series.mean()), 2)
        delta_pct = round(((ent_avg - all_avg) / abs(all_avg)) * 100, 1) if all_avg != 0 else None
        evidence_rows.append(
            {
                "metric": num_col,
                "entity_total": ent_sum,
                "entity_avg": ent_avg,
                "dataset_avg": all_avg,
                "avg_diff_pct": delta_pct,
            }
        )
        if delta_pct is not None:
            rel = "below" if delta_pct < 0 else "above"
            facts.append(
                f"Average {num_col} for {entity_value} is {ent_avg:,.2f} ({abs(delta_pct)}% {rel} dataset average of {all_avg:,.2f})."
            )

    # Profit margin comparison if both revenue & profit exist
    col_lower = {c.lower(): c for c in profile.numeric_columns}
    if "revenue" in col_lower and "profit" in col_lower:
        rev_c, prof_c = col_lower["revenue"], col_lower["profit"]
        ent_rev = float(sub[rev_c].dropna().sum())
        ent_prof = float(sub[prof_c].dropna().sum())
        if ent_rev > 0:
            margin = round((ent_prof / ent_rev) * 100, 1)
            facts.append(f"Observed profit margin ({prof_c}/{rev_c}) is {margin}%.")

    answer = (
        f"Observed evidence for {entity_col} = '{entity_value}': "
        + " ".join(facts)
        + " Limitation: The CSV does not record external causes (such as marketing, pricing changes, or customer feedback), so root causes outside the data cannot be confirmed."
    )
    return {
        "found": True,
        "answer": answer,
        "rows": evidence_rows,
        "assumptions": [
            "Comparisons use non-null values against overall dataset averages.",
            "Distinguishes observed metrics from external causal claims.",
        ],
        "sql": f"SELECT * FROM dataset WHERE LOWER(CAST({q_col} AS VARCHAR)) = LOWER(?)",
        "sql_params": [entity_value],
    }
