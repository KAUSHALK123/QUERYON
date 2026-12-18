"""Deterministic predictive analytics: forecasting, what-if simulation, and growth opportunity analysis."""

from __future__ import annotations

from typing import Any, Literal
import math

import numpy as np
import pandas as pd

from app.models import DatasetProfile

ForecastMethod = Literal["moving_average", "linear_regression", "exponential_smoothing"]
Granularity = Literal["daily", "weekly", "monthly"]


def _resolve_column(profile: DatasetProfile, name: str | None) -> str | None:
    if not name:
        return None
    low = name.strip().lower()
    for col in profile.columns:
        if col.name.lower() == low:
            return col.name
    return None


def _fit_and_predict(y_train: np.ndarray, horizon: int, method: ForecastMethod) -> np.ndarray:
    n = len(y_train)
    if method == "moving_average":
        k = min(3, n)
        history = list(y_train.astype(float))
        preds: list[float] = []
        for _ in range(horizon):
            nxt = float(np.mean(history[-k:]))
            preds.append(nxt)
            history.append(nxt)
        return np.array(preds, dtype=float)

    if method == "exponential_smoothing":
        alpha = 0.45
        beta = 0.20
        level = float(y_train[0])
        trend = float(y_train[1] - y_train[0]) if n > 1 else 0.0
        for val in y_train[1:]:
            prev_level = level
            level = alpha * float(val) + (1.0 - alpha) * (level + trend)
            trend = beta * (level - prev_level) + (1.0 - beta) * trend
        return np.array([level + (i + 1) * trend for i in range(horizon)], dtype=float)

    # Default: linear_regression
    t = np.arange(n, dtype=float)
    slope, intercept = np.polyfit(t, y_train.astype(float), 1)
    future_t = np.arange(n, n + horizon, dtype=float)
    return slope * future_t + intercept


def _compute_metrics(actual: np.ndarray, pred: np.ndarray) -> tuple[float, float]:
    err = actual.astype(float) - pred.astype(float)
    mae = float(np.mean(np.abs(err)))
    rmse = float(np.sqrt(np.mean(err ** 2)))
    return round(mae, 4), round(rmse, 4)


def _next_periods(last_ts: pd.Timestamp, granularity: Granularity, horizon: int) -> list[str]:
    labels: list[str] = []
    cur = last_ts
    for _ in range(horizon):
        if granularity == "daily":
            cur = cur + pd.Timedelta(days=1)
            labels.append(cur.strftime("%Y-%m-%d"))
        elif granularity == "weekly":
            cur = cur + pd.Timedelta(weeks=1)
            labels.append(cur.strftime("%Y-%m-%d"))
        else:
            cur = cur + pd.DateOffset(months=1)
            labels.append(cur.strftime("%Y-%m"))
    return labels


def forecast_time_series(
    df: pd.DataFrame,
    profile: DatasetProfile,
    *,
    date_column: str,
    target_column: str,
    filter_column: str | None = None,
    filter_value: str | None = None,
    granularity: Granularity = "monthly",
    horizon: int = 3,
    method: ForecastMethod = "linear_regression",
) -> dict[str, Any]:
    """Forecast future numeric values using strict chronological train/test evaluation."""
    dcol = _resolve_column(profile, date_column)
    tcol = _resolve_column(profile, target_column)
    if not dcol or not tcol:
        raise ValueError("Both a valid date column and a numeric target column are required.")
    if tcol in profile.identifier_columns:
        raise ValueError(f"Column '{tcol}' is an identifier and cannot be forecasted.")
    if tcol not in profile.numeric_columns:
        raise ValueError(f"Target column '{tcol}' must be numeric.")
    if horizon < 1 or horizon > 24:
        raise ValueError("Forecast horizon must be between 1 and 24 periods.")

    work = df.copy()
    if filter_column and filter_value is not None and str(filter_value).strip() != "":
        fcol = _resolve_column(profile, filter_column)
        if not fcol:
            raise ValueError(f"Unknown filter column '{filter_column}'.")
        work = work[work[fcol].astype(str).str.strip().str.lower() == str(filter_value).strip().lower()]

    work["_dt"] = pd.to_datetime(work[dcol], errors="coerce")
    work["_val"] = pd.to_numeric(work[tcol], errors="coerce")
    work = work.dropna(subset=["_dt", "_val"]).sort_values("_dt")

    if work.empty:
        raise ValueError("No valid dated numeric rows remain after filtering.")

    freq = {"daily": "D", "weekly": "W-MON", "monthly": "MS"}[granularity]
    grouped = (
        work.set_index("_dt")["_val"]
        .resample(freq)
        .sum()
        .dropna()
    )
    # Remove trailing/leading empty zero buckets if resample created sparse gaps only when original data was sparse
    non_empty_periods = work["_dt"].dt.to_period({"daily": "D", "weekly": "W", "monthly": "M"}[granularity]).nunique()
    if non_empty_periods < 6 or len(grouped) < 6:
        raise ValueError(
            f"Insufficient historical data for forecasting: found {non_empty_periods} chronological {granularity} period(s), "
            "but at least 6 periods are required for chronological train/test evaluation."
        )

    y_all = grouped.to_numpy(dtype=float)
    idx_ts = grouped.index
    fmt = "%Y-%m" if granularity == "monthly" else "%Y-%m-%d"
    hist_labels = [ts.strftime(fmt) for ts in idx_ts]

    # Strict chronological train/test split (no future leakage)
    split_idx = max(4, min(len(y_all) - 2, int(math.floor(len(y_all) * 0.75))))
    y_train = y_all[:split_idx]
    y_test = y_all[split_idx:]

    test_pred = _fit_and_predict(y_train, len(y_test), method)
    mae, rmse = _compute_metrics(y_test, test_pred)

    naive_pred = np.full(len(y_test), float(y_train[-1]), dtype=float)
    base_mae, base_rmse = _compute_metrics(y_test, naive_pred)

    # Fit on full history for future forecast
    future_pred = _fit_and_predict(y_all, horizon, method)
    if np.all(y_all >= 0):
        future_pred = np.maximum(future_pred, 0.0)

    # Estimate residual band from test residuals
    resid_std = float(np.std(y_test - test_pred)) if len(y_test) > 1 else float(np.std(y_all)) * 0.1
    future_labels = _next_periods(idx_ts[-1], granularity, horizon)

    historical = [
        {"period": lbl, "actual": round(float(val), 2)}
        for lbl, val in zip(hist_labels, y_all)
    ]
    forecast = []
    for lbl, val in zip(future_labels, future_pred):
        lo = float(val) - 1.96 * resid_std
        hi = float(val) + 1.96 * resid_std
        if np.all(y_all >= 0):
            lo = max(0.0, lo)
        forecast.append(
            {
                "period": lbl,
                "predicted": round(float(val), 2),
                "lower_bound": round(lo, 2),
                "upper_bound": round(hi, 2),
            }
        )

    first_val = float(y_all[0])
    last_val = float(y_all[-1])
    last_pred = float(future_pred[-1])
    hist_growth_pct = round(((last_val - first_val) / abs(first_val)) * 100, 2) if first_val != 0 else None
    pred_growth_pct = round(((last_pred - last_val) / abs(last_val)) * 100, 2) if last_val != 0 else None

    return {
        "dataset_id": profile.dataset_id,
        "date_column": dcol,
        "target_column": tcol,
        "filter_column": filter_column,
        "filter_value": filter_value,
        "granularity": granularity,
        "horizon": horizon,
        "method": method,
        "periods_used": len(y_all),
        "train_periods": len(y_train),
        "test_periods": len(y_test),
        "historical": historical,
        "forecast": forecast,
        "historical_growth_pct": hist_growth_pct,
        "predicted_growth_pct": pred_growth_pct,
        "metrics": {
            "mae": mae,
            "rmse": rmse,
            "baseline_mae": base_mae,
            "baseline_rmse": base_rmse,
            "beats_naive_baseline": rmse < base_rmse,
        },
        "assumptions": [
            f"Aggregated '{tcol}' by {granularity} sum across {len(y_all)} chronological periods.",
            f"Evaluated '{method}' strictly chronologically ({len(y_train)} train / {len(y_test)} test) with zero future leakage.",
        ],
        "limitations": [
            "Univariate statistical forecasts assume historical trend/level patterns continue and do not capture external shocks.",
            "Short series (< 12 periods) have higher forecast variance; confidence bounds reflect test-split residual spread.",
        ],
    }


def simulate_what_if(
    df: pd.DataFrame,
    profile: DatasetProfile,
    *,
    target_column: str | None = None,
    volume_change_pct: float = 0.0,
    price_change_pct: float = 0.0,
    growth_change_pct: float = 0.0,
    cost_column: str | None = None,
    cost_change_pct: float = 0.0,
    explicit_margin_pct: float | None = None,
    filter_column: str | None = None,
    filter_value: str | None = None,
) -> dict[str, Any]:
    """Deterministic scenario simulation (zero LLM calls, zero fabricated margins)."""
    work = df.copy()
    if filter_column and filter_value is not None and str(filter_value).strip() != "":
        fcol = _resolve_column(profile, filter_column)
        if not fcol:
            raise ValueError(f"Unknown filter column '{filter_column}'.")
        work = work[work[fcol].astype(str).str.strip().str.lower() == str(filter_value).strip().lower()]
        if work.empty:
            raise ValueError(f"No rows matched {fcol} = '{filter_value}'.")

    tcol = _resolve_column(profile, target_column)
    if not tcol:
        # Pick primary numeric column (prefer revenue/sales/amount if present)
        for cand in profile.numeric_columns:
            if any(k in cand.lower() for k in ("revenue", "sales", "amount", "total", "value")):
                tcol = cand
                break
        if not tcol and profile.numeric_columns:
            tcol = profile.numeric_columns[0]
    if not tcol:
        raise ValueError("No numeric target column available for What-If simulation.")

    rev_series = pd.to_numeric(work[tcol], errors="coerce").dropna()
    baseline_rev = float(rev_series.sum())

    # Multiplicative revenue impact: volume * price * growth
    vol_mult = 1.0 + (volume_change_pct / 100.0)
    price_mult = 1.0 + (price_change_pct / 100.0)
    growth_mult = 1.0 + (growth_change_pct / 100.0)
    simulated_rev = baseline_rev * vol_mult * price_mult * growth_mult
    rev_diff = simulated_rev - baseline_rev
    rev_diff_pct = ((rev_diff / abs(baseline_rev)) * 100.0) if baseline_rev != 0 else None

    # Profit calculation ONLY when cost/profit data or explicit margin is supplied
    resolved_cost = _resolve_column(profile, cost_column)
    profit_col = _resolve_column(profile, "profit")
    profit_available = False
    baseline_profit: float | None = None
    simulated_profit: float | None = None
    profit_diff: float | None = None
    profit_diff_pct: float | None = None
    profit_note = ""

    if resolved_cost and resolved_cost in profile.numeric_columns:
        base_cost = float(pd.to_numeric(work[resolved_cost], errors="coerce").dropna().sum())
        sim_cost = base_cost * vol_mult * (1.0 + cost_change_pct / 100.0)
        baseline_profit = baseline_rev - base_cost
        simulated_profit = simulated_rev - sim_cost
        profit_available = True
        profit_note = f"Profit computed from actual '{tcol}' minus '{resolved_cost}'."
    elif profit_col and profit_col in profile.numeric_columns and explicit_margin_pct is None:
        base_prof = float(pd.to_numeric(work[profit_col], errors="coerce").dropna().sum())
        base_cost = baseline_rev - base_prof
        sim_cost = base_cost * vol_mult * (1.0 + cost_change_pct / 100.0)
        baseline_profit = base_prof
        simulated_profit = simulated_rev - sim_cost
        profit_available = True
        profit_note = f"Profit computed using dataset '{profit_col}' column (implied baseline cost)."
    elif explicit_margin_pct is not None:
        margin_frac = explicit_margin_pct / 100.0
        baseline_profit = baseline_rev * margin_frac
        base_cost = baseline_rev * (1.0 - margin_frac)
        sim_cost = base_cost * vol_mult * (1.0 + cost_change_pct / 100.0)
        simulated_profit = simulated_rev - sim_cost
        profit_available = True
        profit_note = f"Profit computed using user-supplied {explicit_margin_pct:.1f}% baseline margin."
    else:
        profit_note = (
            "Profit was not calculated because no cost/profit column or explicit baseline margin was supplied."
        )

    if profit_available and baseline_profit is not None and simulated_profit is not None:
        profit_diff = simulated_profit - baseline_profit
        profit_diff_pct = ((profit_diff / abs(baseline_profit)) * 100.0) if baseline_profit != 0 else None

    return {
        "scenario_type": "what_if_simulation",
        "target_column": tcol,
        "filter_column": filter_column,
        "filter_value": filter_value,
        "baseline_revenue": round(baseline_rev, 2),
        "simulated_revenue": round(simulated_rev, 2),
        "revenue_diff": round(rev_diff, 2),
        "revenue_diff_pct": round(rev_diff_pct, 2) if rev_diff_pct is not None else None,
        "profit_available": profit_available,
        "baseline_profit": round(baseline_profit, 2) if baseline_profit is not None else None,
        "simulated_profit": round(simulated_profit, 2) if simulated_profit is not None else None,
        "profit_diff": round(profit_diff, 2) if profit_diff is not None else None,
        "profit_diff_pct": round(profit_diff_pct, 2) if profit_diff_pct is not None else None,
        "profit_note": profit_note,
        "inputs": {
            "volume_change_pct": volume_change_pct,
            "price_change_pct": price_change_pct,
            "growth_change_pct": growth_change_pct,
            "cost_change_pct": cost_change_pct,
            "explicit_margin_pct": explicit_margin_pct,
        },
        "assumptions": [
            "What-if simulation applies deterministic multipliers to observed baseline totals (not a statistical forecast).",
            "Price and growth changes scale revenue directly; volume changes scale both revenue and variable cost.",
        ],
    }


def analyze_growth_opportunities(
    df: pd.DataFrame,
    profile: DatasetProfile,
    *,
    category_column: str,
    target_column: str,
    date_column: str | None = None,
    cost_column: str | None = None,
    horizon: int = 3,
) -> dict[str, Any]:
    """Rank categories/products by historical scale, growth, variability, and forecasted trajectory."""
    ccol = _resolve_column(profile, category_column)
    tcol = _resolve_column(profile, target_column)
    dcol = _resolve_column(profile, date_column) or (profile.datetime_columns[0] if profile.datetime_columns else None)
    pcol = _resolve_column(profile, "profit")
    cost_col = _resolve_column(profile, cost_column)

    if not ccol or not tcol:
        raise ValueError("Valid category and numeric target columns are required.")

    work = df.copy()
    work["_val"] = pd.to_numeric(work[tcol], errors="coerce")
    work = work.dropna(subset=[ccol, "_val"])
    if work.empty:
        raise ValueError("No valid rows available for growth opportunity analysis.")

    grand_total = float(work["_val"].sum())
    ranked: list[dict[str, Any]] = []

    for cat_val, grp in work.groupby(ccol):
        total_val = float(grp["_val"].sum())
        mean_val = float(grp["_val"].mean())
        std_val = float(grp["_val"].std(ddof=0)) if len(grp) > 1 else 0.0
        cv = round(std_val / abs(mean_val), 3) if mean_val != 0 else None
        share_pct = round((total_val / grand_total) * 100.0, 2) if grand_total != 0 else 0.0

        margin_pct: float | None = None
        if cost_col and cost_col in grp.columns:
            c_sum = float(pd.to_numeric(grp[cost_col], errors="coerce").dropna().sum())
            if total_val != 0:
                margin_pct = round(((total_val - c_sum) / abs(total_val)) * 100.0, 2)
        elif pcol and pcol in grp.columns:
            p_sum = float(pd.to_numeric(grp[pcol], errors="coerce").dropna().sum())
            if total_val != 0:
                margin_pct = round((p_sum / abs(total_val)) * 100.0, 2)

        hist_growth: float | None = None
        pred_growth: float | None = None
        if dcol and dcol in grp.columns:
            try:
                fc = forecast_time_series(
                    grp,
                    profile,
                    date_column=dcol,
                    target_column=tcol,
                    granularity="monthly",
                    horizon=horizon,
                    method="linear_regression",
                )
                hist_growth = fc["historical_growth_pct"]
                pred_growth = fc["predicted_growth_pct"]
            except ValueError:
                # Fallback to chronological first-half vs second-half comparison if >= 2 dated rows
                dts = pd.to_datetime(grp[dcol], errors="coerce")
                valid = grp.assign(_dt=dts).dropna(subset=["_dt"]).sort_values("_dt")
                if len(valid) >= 4:
                    mid = len(valid) // 2
                    h1 = float(valid["_val"].iloc[:mid].sum())
                    h2 = float(valid["_val"].iloc[mid:].sum())
                    if h1 != 0:
                        hist_growth = round(((h2 - h1) / abs(h1)) * 100.0, 2)

        # Transparent composite score: 40% share, 35% historical growth, 25% predicted growth (or margin)
        growth_component = pred_growth if pred_growth is not None else (hist_growth or 0.0)
        score = round(
            (share_pct * 0.4) + (max(-50.0, min(100.0, hist_growth or 0.0)) * 0.35) + (max(-50.0, min(100.0, growth_component)) * 0.25),
            2,
        )

        ranked.append(
            {
                "category": str(cat_val),
                "orders_or_rows": int(len(grp)),
                "historical_total": round(total_val, 2),
                "revenue_share_pct": share_pct,
                "historical_growth_pct": hist_growth,
                "predicted_growth_pct": pred_growth,
                "margin_pct": margin_pct,
                "variability_cv": cv,
                "opportunity_score": score,
            }
        )

    ranked.sort(key=lambda r: r["opportunity_score"], reverse=True)
    top_n = ranked[:15]
    chart_data = [{"x": r["category"], "y": r["historical_total"]} for r in top_n[:10]]

    return {
        "category_column": ccol,
        "target_column": tcol,
        "date_column": dcol,
        "total_categories": len(ranked),
        "rankings": top_n,
        "chart": {
            "dataset_id": profile.dataset_id,
            "chart_type": "bar",
            "title": f"{tcol} by {ccol} (Growth Opportunity Ranking)",
            "x_label": ccol,
            "y_label": f"sum({tcol})",
            "aggregation": "sum",
            "data": chart_data,
            "total_points": len(chart_data),
            "sampled_or_truncated": len(ranked) > 10,
            "disclosure": None,
        },
        "selection_criteria": (
            "Ranked using composite score: 40% historical revenue share, 35% historical growth, "
            "and 25% predicted linear-trend growth (bounded to prevent small-sample distortion)."
        ),
        "uncertainty_notes": [
            "Rankings highlight analytical candidates based on past data and are not guaranteed future outcomes.",
            "Categories with high coefficient of variation (CV > 1.0) or fewer than 6 monthly periods carry higher uncertainty.",
        ],
    }
