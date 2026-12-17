"""Deterministic equivalent Pandas code generator for reproducibility."""

import json
from typing import Optional

from app.models import DatasetProfile
from app.nlp.query_plan import QueryPlan

_PANDAS_AGG = {
    "sum": "sum",
    "avg": "mean",
    "count": "count",
    "distinct_count": "nunique",
    "min": "min",
    "max": "max",
    "median": "median",
}


def generate_equivalent_pandas_code(
    plan: QueryPlan,
    profile: DatasetProfile,
    scope: str = "entire",
) -> tuple[Optional[str], str]:
    """
    Generate equivalent reproducible Pandas code from a validated QueryPlan.
    Returns (code_or_none, label). Never executes user or LLM code.
    """
    fname = profile.filename
    header = [
        f"# Dataset: {fname} (scope: {scope})",
        "import pandas as pd",
        "",
        f'df = pd.read_csv({json.dumps(fname)})',
    ]

    if plan.analysis_type in ("clarification", "unsupported", "out_of_scope", "conceptual_help"):
        return None, "Not applicable"

    if plan.analysis_type == "missing_values":
        code = "\n".join(
            header
            + [
                "missing = df.isna().sum()",
                "result = missing[missing > 0].sort_values(ascending=False)",
                "print(result)",
            ]
        )
        return code, "Executed Python (Pandas) operation"

    if plan.analysis_type == "duplicates":
        code = "\n".join(
            header
            + [
                "dup_count = int(df.duplicated().sum())",
                'print(f"Exact duplicate rows: {dup_count}")',
            ]
        )
        return code, "Executed Python (Pandas) operation"

    if plan.analysis_type == "anomalies":
        col = plan.metric or (profile.numeric_columns[0] if profile.numeric_columns else None)
        if not col:
            return None, "Equivalent code unavailable (no numeric column)"
        code = "\n".join(
            header
            + [
                f"s = df[{json.dumps(col)}].dropna()",
                "q1, q3 = s.quantile(0.25), s.quantile(0.75)",
                "iqr = q3 - q1",
                "lower, upper = q1 - 1.5 * iqr, q3 + 1.5 * iqr",
                "outliers = df[(df[{col}] < lower) | (df[{col}] > upper)]".format(col=json.dumps(col)),
                "print(outliers)",
            ]
        )
        return code, "Executed Python (Pandas) operation"

    if plan.analysis_type == "correlation":
        cols = plan.correlation_columns if len(plan.correlation_columns) == 2 else profile.numeric_columns[:5]
        code = "\n".join(
            header
            + [
                f"corr_matrix = df[{json.dumps(cols)}].dropna().corr(method='pearson')",
                "print(corr_matrix)",
            ]
        )
        return code, "Executed Python (Pandas) operation"

    if plan.analysis_type not in ("aggregation", "top_n", "trend"):
        return None, "Equivalent code unavailable for narrative summary"

    lines = list(header)
    if plan.filters:
        for flt in plan.filters:
            c = json.dumps(flt.column)
            if flt.operator == "in" and isinstance(flt.value, list):
                vals = [str(v).lower() for v in flt.value]
                lines.append(f"df = df[df[{c}].astype(str).str.lower().isin({json.dumps(vals)})]")
            elif flt.operator == "contains":
                lines.append(f"df = df[df[{c}].astype(str).str.contains({json.dumps(str(flt.value))}, case=False, na=False)]")
            else:
                op = "==" if flt.operator == "=" else flt.operator
                lines.append(f"df = df[df[{c}] {op} {json.dumps(flt.value)}]")

    if plan.analysis_type == "trend" or plan.date_bucket == "month":
        dcol = plan.date_column or (profile.datetime_columns[0] if profile.datetime_columns else None)
        if not dcol:
            return None, "Equivalent code unavailable (missing date column)"
        agg = _PANDAS_AGG.get(plan.aggregation or "sum", "sum")
        lines.append(f"df['_dt'] = pd.to_datetime(df[{json.dumps(dcol)}], errors='coerce')")
        lines.append("df = df.dropna(subset=['_dt'])")
        lines.append("df['period'] = df['_dt'].dt.strftime('%Y-%m')")
        if plan.derived_multiply:
            a, b = plan.derived_multiply
            lines.append(f"df['_val'] = df[{json.dumps(a)}] * df[{json.dumps(b)}]")
            lines.append(f"result = df.groupby('period')['_val'].agg({json.dumps(agg)}).reset_index(name='aggregated_value').sort_values('period')")
        elif plan.metric:
            lines.append(f"result = df.dropna(subset=[{json.dumps(plan.metric)}]).groupby('period')[{json.dumps(plan.metric)}].agg({json.dumps(agg)}).reset_index(name='aggregated_value').sort_values('period')")
        else:
            lines.append("result = df.groupby('period').size().reset_index(name='aggregated_value').sort_values('period')")
        lines.append("print(result)")
        return "\n".join(lines), "Equivalent Python code — generated for reproducibility"

    agg = _PANDAS_AGG.get(plan.aggregation or "sum", "sum")
    if plan.derived_multiply:
        a, b = plan.derived_multiply
        lines.append(f"df = df.dropna(subset=[{json.dumps(a)}, {json.dumps(b)}])")
        lines.append(f"df['_val'] = df[{json.dumps(a)}] * df[{json.dumps(b)}]")
        metric_col = "_val"
    else:
        metric_col = plan.metric

    if plan.group_by:
        gb = json.dumps(plan.group_by)
        if metric_col:
            lines.append(f"df = df.dropna(subset=[{json.dumps(metric_col)}])")
            lines.append(
                f"result = df.groupby({gb}, dropna=True)[{json.dumps(metric_col)}].agg({json.dumps(agg)}).reset_index(name='aggregated_value')"
            )
        else:
            lines.append(f"result = df.groupby({gb}, dropna=True).size().reset_index(name='aggregated_value')")
        asc = plan.sort.direction == "asc" if plan.sort else False
        lines.append(f"result = result.sort_values('aggregated_value', ascending={asc})")
        if plan.limit:
            lines.append(f"result = result.head({plan.limit})")
    else:
        if metric_col:
            lines.append(f"val = df[{json.dumps(metric_col)}].dropna().agg({json.dumps(agg)})")
            lines.append("result = pd.DataFrame([{'aggregated_value': val}])")
        else:
            lines.append("result = pd.DataFrame([{'aggregated_value': len(df)}])")
    lines.append("print(result)")
    return "\n".join(lines), "Equivalent Python code — generated for reproducibility"
