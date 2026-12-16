"""Question preprocessing: normalization, tokenization, and number extraction."""

from dataclasses import dataclass
import re

_NUMBER_WORDS = {
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "twenty": 20,
}

_QUOTED_RE = re.compile(r"""['"]([^'"]+)['"]""")
_PUNCT_RE = re.compile(r"[^\w\s\-/<>=!.]")


@dataclass
class NormalizedQuestion:
    original: str
    lower: str
    cleaned: str
    tokens: list[str]
    numbers: list[float]
    quoted_strings: list[str]


def normalize_question(question: str) -> NormalizedQuestion:
    """Normalize whitespace and punctuation while preserving original text & quoted values."""
    original = " ".join(question.strip().split())
    quoted = _QUOTED_RE.findall(original)
    lower = original.lower()
    cleaned = _PUNCT_RE.sub(" ", lower)
    cleaned = " ".join(cleaned.split())

    raw_tokens = cleaned.split()
    tokens: list[str] = []
    numbers: list[float] = []

    for tok in raw_tokens:
        if tok in _NUMBER_WORDS:
            val = float(_NUMBER_WORDS[tok])
            numbers.append(val)
            tokens.append(str(int(val)))
        else:
            tokens.append(tok)
            if re.fullmatch(r"-?\d+(?:\.\d+)?", tok):
                numbers.append(float(tok))

    return NormalizedQuestion(
        original=original,
        lower=lower,
        cleaned=" ".join(tokens),
        tokens=tokens,
        numbers=numbers,
        quoted_strings=quoted,
    )
