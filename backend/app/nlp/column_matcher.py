"""Schema-aware column matching with exact, normalized, synonym, and RapidFuzz matching."""

from dataclasses import dataclass, field
import re
from typing import Optional

from rapidfuzz import fuzz

from app.models import ColumnProfile, DatasetProfile

FUZZY_THRESHOLD = 78.0
AMBIGUITY_GAP = 8.0

_COLUMN_SYNONYMS: dict[str, list[str]] = {
    "revenue": ["sales", "income", "turnover", "earnings", "amount"],
    "profit": ["margin", "net_income", "gain"],
    "customer": ["client", "buyer", "account", "customers"],
    "customerid": ["customer", "customers", "client", "clients", "buyer"],
    "invoiceno": ["invoice", "invoices", "order", "orders"],
    "stockcode": ["sku", "product_code", "item_code"],
    "description": ["product", "products", "item", "items", "product_name"],
    "country": ["countries", "nation", "region"],
    "quantity": ["quantities", "qty", "units_ordered", "quantity_sold"],
    "unitprice": ["price", "prices", "unit_price", "unit_cost"],
    "cnt": ["rental", "rentals", "rental_count", "total_rentals"],
    "hr": ["hour", "hours", "time_of_day"],
    "temp": ["temperature"],
    "product": ["item", "sku", "goods", "products"],
    "region": ["area", "territory", "zone", "location", "regions"],
    "marks": ["score", "scores", "grade", "grades"],
    "attendance_pct": ["attendance", "presence"],
    "bill_amount": ["bill", "cost", "charge", "charges", "fee"],
    "wait_time_mins": ["wait", "waiting", "delay"],
    "units_sold": ["quantity", "qty", "units", "volume"],
}


def _norm_name(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


@dataclass
class ColumnMatchResult:
    matched: Optional[str] = None
    candidates: list[str] = field(default_factory=list)
    ambiguous: bool = False
    method: str = "none"
    score: float = 0.0


def match_column_phrase(
    phrase: str,
    profile: DatasetProfile,
    allowed_types: Optional[set[str]] = None,
    fuzzy_threshold: float = FUZZY_THRESHOLD,
) -> ColumnMatchResult:
    """Match a natural-language phrase to a dataset column using ordered rules."""
    candidates_pool: list[ColumnProfile] = [
        c for c in profile.columns if allowed_types is None or c.semantic_type in allowed_types
    ]
    if not candidates_pool or not phrase.strip():
        return ColumnMatchResult()

    phrase_clean = phrase.strip()
    phrase_norm = _norm_name(phrase_clean)

    # 1. Exact column name
    exact = [c.name for c in candidates_pool if c.name.lower() == phrase_clean.lower()]
    if len(exact) == 1:
        return ColumnMatchResult(matched=exact[0], candidates=exact, method="exact", score=100.0)

    # 2. Normalized column name
    norm_matches = [c.name for c in candidates_pool if _norm_name(c.name) == phrase_norm]
    if len(norm_matches) == 1:
        return ColumnMatchResult(
            matched=norm_matches[0], candidates=norm_matches, method="normalized", score=98.0
        )

    # 3. Word/phrase substring match (detect ambiguity if multiple columns contain the phrase)
    if len(phrase_norm) >= 3:
        phrase_words = set(phrase_norm.split())
        word_hits = []
        for c in candidates_pool:
            col_norm = _norm_name(c.name)
            col_words = set(col_norm.split())
            if phrase_norm in col_norm or phrase_words.issubset(col_words):
                word_hits.append(c.name)
        if len(word_hits) == 1:
            return ColumnMatchResult(
                matched=word_hits[0], candidates=word_hits, method="phrase", score=92.0
            )
        if len(word_hits) > 1:
            return ColumnMatchResult(
                matched=None, candidates=word_hits, ambiguous=True, method="phrase_ambiguous", score=90.0
            )

    # 4. Explicit synonym match
    syn_hits = []
    for c in candidates_pool:
        col_norm = _norm_name(c.name).replace(" ", "_")
        syns = _COLUMN_SYNONYMS.get(col_norm, []) + _COLUMN_SYNONYMS.get(c.name.lower(), [])
        if any(_norm_name(s) == phrase_norm or _norm_name(s) in phrase_norm.split() for s in syns):
            syn_hits.append(c.name)
    if len(syn_hits) == 1:
        return ColumnMatchResult(
            matched=syn_hits[0], candidates=syn_hits, method="synonym", score=88.0
        )
    if len(syn_hits) > 1:
        return ColumnMatchResult(
            matched=None, candidates=syn_hits, ambiguous=True, method="synonym_ambiguous", score=86.0
        )

    # 5. RapidFuzz similarity matching (also test singular stem for plurals like 'quantities' -> 'quantity')
    phrase_singular = (
        phrase_norm[:-3] + "y"
        if phrase_norm.endswith("ies") and len(phrase_norm) > 4
        else (phrase_norm[:-1] if phrase_norm.endswith("s") and len(phrase_norm) > 3 else phrase_norm)
    )
    scored: list[tuple[str, float]] = []
    for c in candidates_pool:
        col_norm = _norm_name(c.name)
        score = max(
            fuzz.ratio(phrase_norm, col_norm),
            fuzz.token_sort_ratio(phrase_norm, col_norm),
            fuzz.ratio(phrase_singular, col_norm),
        )
        if score >= fuzzy_threshold:
            scored.append((c.name, float(score)))

    scored.sort(key=lambda item: item[1], reverse=True)
    if not scored:
        return ColumnMatchResult()

    top_col, top_score = scored[0]
    close = [col for col, sc in scored if (top_score - sc) <= AMBIGUITY_GAP]
    if len(close) > 1:
        return ColumnMatchResult(
            matched=None, candidates=close, ambiguous=True, method="fuzzy_ambiguous", score=top_score
        )

    return ColumnMatchResult(
        matched=top_col, candidates=[top_col], method="rapidfuzz", score=top_score
    )


def find_columns_in_question(
    tokens: list[str],
    cleaned_question: str,
    profile: DatasetProfile,
    allowed_types: Optional[set[str]] = None,
) -> ColumnMatchResult:
    """Scan n-grams (2-word, then 1-word) in a question to locate a matching column."""
    # Try 2-word phrases first, then single words (skip tiny stopwords)
    stopwords = {
        "the", "a", "an", "of", "by", "for", "in", "on", "to", "is", "are", "was",
        "what", "which", "who", "how", "many", "show", "me", "find", "get", "give",
        "total", "sum", "average", "avg", "mean", "min", "max", "top", "bottom",
        "highest", "lowest", "best", "worst", "most", "least", "all", "records", "rows",
    }

    ngrams: list[str] = []
    for i in range(len(tokens) - 1):
        if tokens[i] not in stopwords or tokens[i + 1] not in stopwords:
            ngrams.append(f"{tokens[i]} {tokens[i + 1]}")
    for t in tokens:
        if t not in stopwords and len(t) >= 3:
            ngrams.append(t)

    # First check direct phrase match against full question for multi-word column names
    for c in profile.columns:
        if allowed_types and c.semantic_type not in allowed_types:
            continue
        col_norm = _norm_name(c.name)
        if col_norm and col_norm in cleaned_question:
            # Check if another column also matches
            res = match_column_phrase(col_norm, profile, allowed_types=allowed_types)
            if res.matched or res.ambiguous:
                return res

    best: Optional[ColumnMatchResult] = None
    for ng in ngrams:
        res = match_column_phrase(ng, profile, allowed_types=allowed_types)
        if res.ambiguous:
            return res
        if res.matched and (best is None or res.score > best.score):
            best = res

    return best or ColumnMatchResult()
