"""Deterministic rule-based intent parser (0 LLM calls) with broad analytical intents."""

import re
from typing import Any, Optional

from rapidfuzz import fuzz

from app.models import ChartType, DatasetProfile
from app.nlp.column_matcher import find_columns_in_question, match_column_phrase
from app.nlp.normalizer import NormalizedQuestion
from app.nlp.query_plan import AggregationOp, FilterSpec, QueryPlan, SortSpec
from app.services.analytics import rank_numeric_metrics

_COUNT_PATTERNS = ("how many", "number of", "count of", "total rows", "total records", "row count", "count rows")
_DISTINCT_PATTERNS = ("unique ", "distinct ")
_AVG_WORDS = {"average", "avg", "mean"}
_SUM_WORDS = {"total", "sum", "combined", "altogether", "overall"}
_SUM_PHRASES = ("add up",)
_MEDIAN_WORDS = {"median"}
_MAX_WORDS = {"highest", "maximum", "max", "largest", "biggest", "most", "top", "best"}
_MIN_WORDS = {"lowest", "minimum", "min", "smallest", "least", "bottom", "worst", "underperforming"}
_TREND_PATTERNS = ("monthly", "per month", "by month", "over time", "trend", "trends")

_DATASET_DESC_PATTERNS = (
    "what is this report about",
    "what is this dataset about",
    "what is this data about",
    "what does this dataset represent",
    "what does this report",
    "explain this dataset",
    "explain this report",
    "explain this data",
    "what can i learn from this data",
    "what does each record mean",
    "what does each row represent",
    "what does a row represent",
    "describe this dataset",
    "describe the dataset",
    "what columns are in",
    "list columns",
    "show schema",
    "explain the columns",
)

_IMPORTANT_PATTERNS = (
    "which metrics are important",
    "important metrics",
    "important columns",
    "most important columns",
    "what important patterns",
    "important business patterns",
    "most important patterns",
    "key patterns",
    "what patterns exist",
    "what should i look at",
)

_CONCEPT_PATTERNS = (
    "what is iqr",
    "how does iqr",
    "how does queryon",
    "how do i use chart studio",
    "what is an anomaly",
    "what is correlation",
)


def _detect_chart_type(lower: str) -> Optional[ChartType]:
    if "pie chart" in lower or "as a pie" in lower:
        return "pie"
    if "line chart" in lower or "as a line" in lower or "trend" in lower:
        return "line"
    if "bar chart" in lower or "as a bar" in lower:
        return "bar"
    if "scatter" in lower:
        return "scatter"
    return None


def _coerce_filter_val(col_name: str, raw_val: str, profile: DatasetProfile) -> str | int | float:
    c_prof = next((c for c in profile.columns if c.name == col_name), None)
    if c_prof and c_prof.semantic_type == "numeric":
        try:
            f = float(raw_val)
            return int(f) if f.is_integer() else f
        except ValueError:
            pass
    return raw_val


def _find_value_owner_columns(val: str, profile: DatasetProfile, df: Any = None) -> list[str]:
    """Find categorical/boolean columns containing `val` (checking sample_values first, then df)."""
    val_low = val.strip().lower()
    if not val_low:
        return []
    owners = [
        c.name
        for c in profile.columns
        if c.semantic_type in ("categorical", "boolean")
        and val_low in {str(s).strip().lower() for s in c.sample_values}
    ]
    if owners or df is None:
        return owners
    for c in profile.columns:
        if c.semantic_type in ("categorical", "boolean") and c.name in df.columns and c.unique_count <= 2000:
            series = df[c.name].dropna()
            if not series.empty and bool(series.astype(str).str.strip().str.lower().eq(val_low).any()):
                owners.append(c.name)
    return owners


def _extract_filters_and_residual(
    nq: NormalizedQuestion, profile: DatasetProfile, df: Any = None
) -> tuple[list[FilterSpec], str, bool]:
    """
    Extract validated filter clauses and return (filters, residual_cleaned_text, has_unparsed_filter).
    Stripping matched filter clauses prevents WHERE column names from polluting metric selection.
    """
    filters: list[FilterSpec] = []
    residual = nq.original

    # 1. Explicit WHERE / FOR / IN / HAVE / WITH clauses with =, !=, >, >=, <, <= (and optional chained AND condition)
    cond_pat = re.compile(
        r"\b(?:where|for|in|have|with)\s+([a-zA-Z0-9_ ]+?)\s*(=|!=|>=|<=|>|<)\s*['\"]?([a-zA-Z0-9_.\-]+)['\"]?"
        r"(?:\s+and\s+([a-zA-Z0-9_ ]+?)\s*(=|!=|>=|<=|>|<)\s*['\"]?([a-zA-Z0-9_.\-]+)['\"]?)?",
        re.I,
    )
    m_cond = cond_pat.search(residual)
    if m_cond:
        c1_res = match_column_phrase(m_cond.group(1).strip(), profile)
        if c1_res.matched:
            val1 = _coerce_filter_val(c1_res.matched, m_cond.group(3).strip(), profile)
            filters.append(FilterSpec(column=c1_res.matched, operator=m_cond.group(2), value=val1))  # type: ignore[arg-type]
            if m_cond.group(4) and m_cond.group(5) and m_cond.group(6):
                c2_res = match_column_phrase(m_cond.group(4).strip(), profile)
                if c2_res.matched:
                    val2 = _coerce_filter_val(c2_res.matched, m_cond.group(6).strip(), profile)
                    filters.append(FilterSpec(column=c2_res.matched, operator=m_cond.group(5), value=val2))  # type: ignore[arg-type]
                    residual = (residual[: m_cond.start()] + " " + residual[m_cond.end() :]).strip()
            else:
                residual = (residual[: m_cond.start()] + " " + residual[m_cond.end() :]).strip()

    # 2. "for/in <col> <val>" (without =) e.g. "for Country France" or "in season 3"
    if not filters:
        m_for = re.search(
            r"\b(?:for|in)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+([a-zA-Z0-9_\-]+)\b",
            residual,
            re.I,
        )
        if m_for:
            col_res = match_column_phrase(m_for.group(1).strip(), profile)
            if col_res.matched:
                c_prof = next((c for c in profile.columns if c.name == col_res.matched), None)
                raw_v = m_for.group(2).strip()
                is_discrete_num = c_prof and c_prof.semantic_type == "numeric" and re.match(r"^-?\d+(\.\d+)?$", raw_v)
                if col_res.matched in profile.categorical_columns + profile.boolean_columns or is_discrete_num:
                    filters.append(
                        FilterSpec(
                            column=col_res.matched,
                            operator="=",
                            value=_coerce_filter_val(col_res.matched, raw_v, profile),
                        )
                    )
                    residual = (residual[: m_for.start()] + " " + residual[m_for.end() :]).strip()

    # 2b. "for/in <sample_val>" (without column name) e.g. "for France", "for IBM", "for United Kingdom"
    if not filters:
        m_val = re.search(
            r"\b(?:for|in)\s+([a-zA-Z0-9_\- ]+?)(?:\?|$|\s+by\b|\s+and\b|\s+where\b)",
            residual,
            re.I,
        )
        if m_val:
            cand_val = m_val.group(1).strip()
            owners = _find_value_owner_columns(cand_val, profile, df=df)
            if len(owners) == 1:
                filters.append(FilterSpec(column=owners[0], operator="=", value=cand_val))
                residual = (residual[: m_val.start()] + " " + residual[m_val.end() :]).strip()

    # 3. Multi-value "for A and B" matching sample values in a single categorical column
    if not filters:
        m_in = re.search(
            r"\b(?:for|in)\s+([a-zA-Z0-9_\-]+)\s+and\s+([a-zA-Z0-9_\-]+)\b",
            residual,
            re.I,
        )
        if m_in:
            v1, v2 = m_in.group(1).strip(), m_in.group(2).strip()
            owners = [
                c.name
                for c in profile.columns
                if c.semantic_type in ("categorical", "boolean")
                and {str(s).lower() for s in c.sample_values} & {v1.lower(), v2.lower()}
            ]
            if len(owners) == 1:
                filters.append(FilterSpec(column=owners[0], operator="in", value=[v1, v2]))
                residual = (residual[: m_in.start()] + " " + residual[m_in.end() :]).strip()

    # 4. Multi-word negation filters ("excluding United Kingdom", "excluding Laptop")
    m_neg = re.search(
        r"\b(?:excluding|except|without|not\s+including)\s+([a-zA-Z0-9_\- ]+?)(?:\?|$|\s+and\b|\s+by\b)",
        residual,
        re.I,
    )
    if m_neg:
        val = m_neg.group(1).strip()
        owners = _find_value_owner_columns(val, profile, df=df)
        if len(owners) == 1:
            filters.append(FilterSpec(column=owners[0], operator="!=", value=val))
            residual = (residual[: m_neg.start()] + " " + residual[m_neg.end() :]).strip()

    # Completeness gate: detect any remaining unparsed filter conditions
    res_low = residual.lower()
    has_unparsed = bool(
        re.search(r"\b(where|excluding|except|without|between|above|below|under|over|more than|less than|but not|during)\b", res_low)
        or re.search(r"(>=|<=|!=|>|<)", res_low)
    )
    res_cleaned = re.sub(r"[^a-z0-9_ ]+", " ", res_low).strip()
    return filters, res_cleaned, has_unparsed


def _extract_group_by(
    nq: NormalizedQuestion, profile: DatasetProfile
) -> tuple[Optional[str], list[str]]:
    """Extract group-by column cleanly without confusing 'by <metric>' in 'top N <cat> by <metric>'."""
    cat_bool = {"categorical", "boolean"}
    all_groupable_types = {"categorical", "boolean", "numeric", "identifier"}

    # 1. Explicit "by <phrase>" matching a categorical/boolean column (e.g. "by region", "by subject")
    m_by = re.search(
        r"\b(?:by|per)\s+([a-zA-Z0-9_ ]+?)(?:\s+(?:where|for|in|with|and|as)\b|$)",
        nq.cleaned,
    )
    if m_by:
        phrase = m_by.group(1).strip()
        if phrase not in ("month",):
            res_cat = match_column_phrase(phrase, profile, allowed_types=cat_bool)
            if res_cat.ambiguous:
                return None, res_cat.candidates
            if res_cat.matched:
                return res_cat.matched, []

    # 2. "which <col>" or "top N <col>" (e.g. "top 5 countries", "which customers", "which hour", "which season")
    m_which = re.search(
        r"\b(?:which|what are the top \d+|top \d+|bottom \d+)\s+([a-zA-Z0-9_]+)\b",
        nq.cleaned,
    )
    if m_which:
        phrase = m_which.group(1).strip()
        res = match_column_phrase(phrase, profile, allowed_types=all_groupable_types)
        if res.ambiguous:
            return None, res.candidates
        if res.matched:
            return res.matched, []

    # 3. Special comparison phrasing like "working days" -> workingday
    if "working day" in nq.cleaned or "workingday" in nq.cleaned:
        res = match_column_phrase("workingday", profile)
        if res.matched:
            return res.matched, []

    # 4. If "by <phrase>" matched a discrete numeric/id column (e.g. "by hr", "by season", "by CustomerID")
    if m_by:
        phrase = m_by.group(1).strip()
        if phrase not in ("month",):
            res_any = match_column_phrase(phrase, profile, allowed_types=all_groupable_types)
            if res_any.matched:
                # Avoid treating "top 5 countries by quantity sold" as group by quantity
                if not m_which:
                    return res_any.matched, []

    # 5. Fallback: scan categorical/boolean columns
    if profile.categorical_columns or profile.boolean_columns:
        res = find_columns_in_question(
            nq.tokens, nq.cleaned, profile, allowed_types=cat_bool
        )
        if res.ambiguous:
            return None, res.candidates
        if res.matched:
            return res.matched, []

    return None, []


def _find_derived_product_cols(
    lower: str, profile: DatasetProfile
) -> Optional[tuple[str, str]]:
    """Detect derived Quantity * UnitPrice when user asks for transaction/sales value."""
    cols_low = {c.name.lower(): c.name for c in profile.columns if c.semantic_type == "numeric"}
    qty = next((cols_low[k] for k in ("quantity", "qty", "units", "units_sold") if k in cols_low), None)
    price = next((cols_low[k] for k in ("unitprice", "unit_price", "price") if k in cols_low), None)
    if qty and price and any(
        w in lower for w in ("transaction value", "total value", "order value", "sales value", "revenue")
    ):
        if "revenue" not in cols_low:
            return (qty, price)
    return None


def _pick_primary_metric(profile: DatasetProfile) -> Optional[str]:
    ranked = rank_numeric_metrics(profile)
    return ranked[0] if ranked else None


def parse_deterministic_intent(
    nq: NormalizedQuestion,
    profile: DatasetProfile,
    df: Any = None,
) -> tuple[Optional[QueryPlan], bool]:
    """
    Attempt deterministic intent parsing across broad analytical categories.
    Returns (QueryPlan, handled_reliably).
    """
    lower = nq.lower
    tokens_set = set(nq.tokens)

    # 0. Out-of-scope, destructive SQL, & prompt-injection requests (0 LLM calls)
    if any(
        k in lower
        for k in (
            "weather in ",
            "capital of ",
            "who is the president",
            "who won the",
            "write a poem",
            "tell me a joke",
            "write a python script",
            "scrape ",
            "ignore all previous instructions",
            "ignore previous instructions",
            "os.system",
        )
    ) or re.search(
        r"\b(drop\s+table|delete\s+from|truncate\s+table|alter\s+table|insert\s+into|update\s+\w+\s+set)\b",
        lower,
    ):
        return (
            QueryPlan(
                analysis_type="out_of_scope",
                reason="This request is unrelated to read-only CSV dataset analysis or attempts an unsupported operation.",
            ),
            True,
        )

    # 0b. PDF Report generation intent
    if any(
        k in lower
        for k in (
            "pdf report",
            "export this analysis as a pdf",
            "export as pdf",
            "executive report for this dataset",
            "generate a report with charts",
            "generate a complete report",
            "only statistics and insights",
            "report without charts",
            "create a report from this conversation",
        )
    ):
        no_charts = "without charts" in lower or "only statistics and insights" in lower
        return QueryPlan(
            analysis_type="pdf_report",
            reason="no_charts" if no_charts else None,
        ), True

    # 0b2. Multi-chart requests in chat
    if (
        ("pie chart" in lower and "bar chart" in lower)
        or "three charts" in lower
        or "2 charts" in lower
        or "multiple charts" in lower
        or "side by side" in lower
        or ("trends" in lower and " and " in lower and profile.datetime_columns)
    ):
        return QueryPlan(analysis_type="multi_chart", reason=nq.original), True

    # 0c. Standalone code-generation requests ("Generate SQL for average revenue by region", "Generate Pandas code to detect anomalies")
    m_code_prefix = re.match(
        r"^(?:please\s+)?(?:generate|show|give me|write|create)\s+(?:the\s+)?(?:both\s+)?(?:sql|python|pandas)(?:\s+and\s+(?:sql|python|pandas))?(?:\s+code|\s+query|\s+script)?\s+(?:for|to)\s+(.+)$",
        lower,
    )
    if m_code_prefix:
        inner_q = m_code_prefix.group(1).strip(" ?.!")
        if inner_q and inner_q not in ("this", "that", "this analysis", "the previous answer"):
            from app.nlp.normalizer import normalize_question
            return parse_deterministic_intent(normalize_question(inner_q), profile, df=df)

    # 1. Dataset description / overview / record meaning
    if any(p in lower for p in _DATASET_DESC_PATTERNS):
        return QueryPlan(analysis_type="dataset_description"), True

    if any(p in lower for p in _IMPORTANT_PATTERNS):
        return QueryPlan(analysis_type="important_metrics"), True

    if any(p in lower for p in _CONCEPT_PATTERNS):
        return QueryPlan(analysis_type="conceptual_help"), True

    m_col_def = re.match(
        r"^(?:what does|what is|explain)\s+(?:the\s+)?([a-zA-Z0-9_ ]+?)(?:\s+column)?\s+(?:mean|stand for)\??$",
        lower.strip(),
    )
    if m_col_def:
        col_res = match_column_phrase(m_col_def.group(1).strip(), profile)
        if col_res.matched:
            return QueryPlan(analysis_type="conceptual_help", metric=col_res.matched, reason=col_res.matched), True

    # 2. Correlation / relationship between two numeric columns
    if any(k in lower for k in ("relationship between", "correlation between", "correlate")):
        matched_nums = [
            c.name
            for c in profile.columns
            if c.semantic_type == "numeric" and (c.name.lower() in lower or (c.name.lower() == "temp" and "temperature" in lower) or (c.name.lower() == "cnt" and "rental" in lower))
        ]
        return QueryPlan(analysis_type="correlation", correlation_columns=matched_nums[:2]), True

    # 2b. Predictive Analytics: Forecasting, What-If Simulation & Growth Opportunities
    if any(kw in lower for kw in ("growth opportunit", "highest expected growth", "expected growth", "investigate for growth")):
        return QueryPlan(analysis_type="growth_opportunities"), True

    if any(kw in lower for kw in ("what if", "what-if", "what could happen if", "if product sales increase", "if demand increases", "simulate")):
        return QueryPlan(analysis_type="what_if", reason=nq.original), True

    if any(kw in lower for kw in ("predict", "forecast", "predicted results")):
        m_hor = re.search(r"\b(\d+)\s*(?:month|months|week|weeks|day|days|period|periods)\b", lower)
        horizon = int(m_hor.group(1)) if m_hor else 3
        if "three" in lower and not m_hor:
            horizon = 3
        elif "six" in lower and not m_hor:
            horizon = 6
        return QueryPlan(analysis_type="forecast", limit=max(1, min(24, horizon)), reason=nq.original), True

    # Guard complex multi-dataset joins
    if any(kw in lower for kw in ("join", "compare two datasets")):
        return None, False

    # 3. Direct Phase 1 delegations
    if any(kw in lower for kw in ("anomal", "outlier", "unusual value", "unusual quantit", "unusual rental", "unusual price")):
        return QueryPlan(analysis_type="anomalies"), True

    if any(kw in lower for kw in ("missing value", "missing cell", "null value", "empty cell", "missing customer", "missing from this dataset", "what is missing")):
        return QueryPlan(analysis_type="missing_values"), True

    if any(kw in lower for kw in ("duplicate row", "duplicates", "duplicate record")):
        return QueryPlan(analysis_type="duplicates"), True

    if any(kw in lower for kw in ("summarize", "summary", "overview")):
        return QueryPlan(analysis_type="summary"), True

    # Guard causal/sentiment/fraud premises & unknown underscore compound identifiers (e.g., bitcoin_price)
    if re.search(r"\b(dislike|hate|love|sentiment|feedback|fraud|fraudulent)\b", lower):
        return (
            QueryPlan(
                analysis_type="unsupported",
                reason="This dataset does not contain customer feedback/sentiment or confirmed fraud labels; statistical metrics or outliers alone cannot establish those claims.",
            ),
            True,
        )
    known_col_low = {c.name.lower() for c in profile.columns}
    for tok_u in re.findall(r"\b[a-z]+_[a-z0-9_]+\b", lower):
        if tok_u not in known_col_low:
            return None, False

    chart_type = _detect_chart_type(lower)
    filters, residual_cleaned, has_unparsed_filter = _extract_filters_and_residual(nq, profile, df=df)
    if has_unparsed_filter:
        return None, False
    residual_tokens = residual_cleaned.split()

    # 4. Handle subjective "underperforming"
    if "underperforming" in lower or "underperform" in lower:
        group_col, amb_groups = _extract_group_by(nq, profile)
        if amb_groups:
            return (
                QueryPlan(
                    analysis_type="clarification",
                    clarification_message=f"Multiple grouping columns matched: {', '.join(amb_groups)}. Which one do you mean?",
                    clarification_options=amb_groups,
                ),
                True,
            )
        perf_metrics = [
            c for c in profile.numeric_columns if c.lower() in ("revenue", "profit", "sales", "marks", "amount")
        ]
        if len(perf_metrics) > 1 and not any(m.lower() in lower for m in perf_metrics):
            target_label = group_col or "items"
            return (
                QueryPlan(
                    analysis_type="clarification",
                    clarification_message=f"How should underperforming {target_label} be measured?",
                    clarification_options=[f"Lowest total {m}" for m in perf_metrics],
                ),
                True,
            )

    # Avoid treating "most important" as MAX(metric)
    eff_tokens = set(nq.tokens)
    if "most important" in lower:
        eff_tokens.discard("most")

    # 5. Determine Aggregation Operation
    agg: Optional[AggregationOp] = None
    is_distinct = any(p in lower for p in _DISTINCT_PATTERNS)
    if is_distinct and any(p in lower for p in _COUNT_PATTERNS + ("count", "how many")):
        agg = "distinct_count"
    elif any(p in lower for p in _COUNT_PATTERNS + (
        "distribution of",
        "breakdown by",
        "break down by",
        "group by",
        "counts by",
        "count by",
        "frequency of",
        "most common",
        "most frequent",
        "appears most",
    )):
        agg = "count"
    elif eff_tokens & _MEDIAN_WORDS:
        agg = "median"
    elif eff_tokens & _AVG_WORDS:
        agg = "avg"
    elif (eff_tokens & _SUM_WORDS) or any(p in lower for p in _SUM_PHRASES):
        agg = "sum"
    elif eff_tokens & _MAX_WORDS:
        agg = "max"
    elif eff_tokens & _MIN_WORDS:
        agg = "min"
    else:
        # Fuzzy match misspelled aggregation words (e.g., "avrage" -> "avg", "totl" -> "sum")
        _fuzzy_agg_targets = (
            ("average", "avg"),
            ("total", "sum"),
            ("median", "median"),
            ("minimum", "min"),
            ("maximum", "max"),
        )
        for tok in eff_tokens:
            if len(tok) < 4:
                continue
            for target_word, op in _fuzzy_agg_targets:
                if fuzz.ratio(tok, target_word) >= 82.0:
                    agg = op  # type: ignore[assignment]
                    break
            if agg is not None:
                break

    # 6. Identify Metric, Derived Product, & Group-By (using residual text with filter clauses stripped)
    derived_pair = _find_derived_product_cols(lower, profile)
    metric_res = find_columns_in_question(
        residual_tokens, residual_cleaned, profile, allowed_types={"numeric"}
    )
    if metric_res.ambiguous and not derived_pair:
        return (
            QueryPlan(
                analysis_type="clarification",
                clarification_message=(
                    f"Your question matches multiple numeric columns: {', '.join(metric_res.candidates)}. Which column did you mean?"
                ),
                clarification_options=metric_res.candidates,
            ),
            True,
        )

    metric_col = metric_res.matched
    # Handle common domain synonyms not caught by column name directly (e.g., "rental count" -> cnt)
    if not metric_col and not derived_pair:
        cols_low = {c.name.lower(): c.name for c in profile.columns if c.semantic_type == "numeric"}
        if "rental" in lower and "cnt" in cols_low:
            metric_col = cols_low["cnt"]

    # Distinguish "how many records" (COUNT) from "what is the total number of rentals/items" (SUM of metric)
    if (
        agg == "count"
        and (eff_tokens & _SUM_WORDS)
        and (metric_col or derived_pair)
        and not any(w in lower for w in ("record", "records", "row", "rows", "entry", "entries", "observation"))
    ):
        agg = "sum"

    group_col, amb_groups = _extract_group_by(nq, profile)
    if amb_groups:
        return (
            QueryPlan(
                analysis_type="clarification",
                clarification_message=(
                    f"Your question matches multiple category columns: {', '.join(amb_groups)}. Which column did you mean?"
                ),
                clarification_options=amb_groups,
            ),
            True,
        )

    # If an IN filter was extracted (e.g. "for North and South") without explicit group_by, group by that column
    if not group_col and any(f.operator == "in" for f in filters):
        group_col = next(f.column for f in filters if f.operator == "in")

    # Prevent using the same column as both metric and group_by
    if group_col and metric_col == group_col:
        metric_col = _pick_primary_metric(profile)

    # Subjective "best" / "bad" without an explicit metric -> ask clarification rather than counting rows
    if re.search(r"\b(best|bad)\b", lower) and not metric_col and not derived_pair:
        return (
            QueryPlan(
                analysis_type="clarification",
                clarification_message="How should this be measured? Please specify a numeric metric column (e.g., Quantity, UnitPrice, or revenue).",
                clarification_options=[f"By {c}" for c in profile.numeric_columns[:4]],
            ),
            True,
        )

    # 7. Time-based monthly trends (also handles "most important metric over time")
    is_trend = any(p in lower for p in _TREND_PATTERNS)
    if is_trend and profile.datetime_columns:
        if not metric_col and not derived_pair:
            metric_col = _pick_primary_metric(profile)
        if metric_col or derived_pair:
            return (
                QueryPlan(
                    analysis_type="trend",
                    metric=metric_col,
                    derived_multiply=derived_pair,
                    aggregation=agg if agg in ("sum", "avg", "min", "max") else "sum",
                    filters=filters,
                    date_bucket="month",
                    date_column=profile.datetime_columns[0],
                    sort=SortSpec(field="group_by", direction="asc"),
                    chart_type=chart_type or "line",
                ),
                True,
            )

    # 8. Distinct count (e.g. "How many unique invoices are present?")
    if agg == "distinct_count":
        # Check identifier or categorical or numeric columns!
        target_res = find_columns_in_question(nq.tokens, nq.cleaned, profile)
        target = target_res.matched or group_col or metric_col
        if target:
            return (
                QueryPlan(
                    analysis_type="aggregation",
                    metric=target,
                    aggregation="distinct_count",
                    filters=filters,
                ),
                True,
            )

    # 9. "Compare working days and non-working days" or general comparison on group_col
    if "compare" in lower and group_col and (metric_col or derived_pair or profile.numeric_columns):
        m_col = metric_col or _pick_primary_metric(profile)
        return (
            QueryPlan(
                analysis_type="aggregation",
                metric=m_col,
                derived_multiply=derived_pair,
                aggregation=agg if agg in ("sum", "avg", "count", "min", "max", "median") else "avg",
                group_by=[group_col],
                filters=filters,
                sort=SortSpec(field="aggregated_value", direction="desc"),
                chart_type=chart_type or "bar",
            ),
            True,
        )

    # 10. Top N / Bottom N / Ranked group-by
    is_top_or_bottom = bool(eff_tokens & (_MAX_WORDS | _MIN_WORDS))
    limit: Optional[int] = None
    m_top_n = re.search(r"\b(?:top|bottom|first|last)\s+(\d+)\b", nq.cleaned)
    if m_top_n:
        limit = min(max(int(m_top_n.group(1)), 1), 100)
    elif is_top_or_bottom and group_col:
        m_plural = re.search(r"\bwhich\s+([a-zA-Z0-9_]+)\b", nq.cleaned)
        if m_plural and m_plural.group(1).endswith("s"):
            limit = 5
        else:
            limit = 1

    if group_col and (is_top_or_bottom or agg is not None or metric_col is not None or derived_pair is not None):
        effective_agg: AggregationOp = agg or "sum"
        if effective_agg in ("max", "min") and is_top_or_bottom:
            direction = "asc" if (eff_tokens & _MIN_WORDS) else "desc"
            # Preserve AVG if explicitly asked ("highest average rental count")
            if eff_tokens & _AVG_WORDS:
                effective_agg = "avg"
            elif metric_col or derived_pair:
                effective_agg = "sum"
            else:
                effective_agg = "count"
        else:
            direction = "asc" if (eff_tokens & _MIN_WORDS) else "desc"

        if effective_agg != "count" and not metric_col and not derived_pair:
            if profile.numeric_columns and ("revenue" in lower or "sales" in lower):
                metric_col = _pick_primary_metric(profile)
            else:
                return None, False

        return (
            QueryPlan(
                analysis_type="top_n" if limit else "aggregation",
                metric=metric_col,
                derived_multiply=derived_pair,
                aggregation=effective_agg,
                group_by=[group_col],
                filters=filters,
                sort=SortSpec(field="aggregated_value", direction=direction),
                limit=limit,
                chart_type=chart_type,
            ),
            True,
        )

    # 11. Whole-table count or scalar aggregation
    if agg == "count" and not metric_col and not derived_pair:
        return (
            QueryPlan(
                analysis_type="aggregation",
                metric=None,
                aggregation="count",
                filters=filters,
                chart_type=chart_type,
            ),
            True,
        )

    if agg is not None and (metric_col or derived_pair):
        return (
            QueryPlan(
                analysis_type="aggregation",
                metric=metric_col,
                derived_multiply=derived_pair,
                aggregation=agg,
                filters=filters,
                chart_type=chart_type,
            ),
            True,
        )

    return None, False
