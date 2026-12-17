"""CSV file validation and safe parsing with Pandas."""

import csv
import io
from pathlib import Path
import re

import pandas as pd

from app.config import MAX_FILE_SIZE_BYTES, MAX_ROWS_PER_FILE


class CSVValidationError(ValueError):
    """Raised when an uploaded file fails CSV validation."""


def validate_and_parse_csv(filename: str, raw_bytes: bytes) -> pd.DataFrame:
    """Validate file metadata, encoding, headers, and structure, then return a DataFrame."""
    if not filename or not filename.lower().endswith(".csv"):
        raise CSVValidationError("Only .csv files are supported.")

    if not raw_bytes or len(raw_bytes.strip()) == 0:
        raise CSVValidationError("The uploaded CSV file is empty.")

    if len(raw_bytes) > MAX_FILE_SIZE_BYTES:
        max_mb = MAX_FILE_SIZE_BYTES // (1024 * 1024)
        raise CSVValidationError(
            f"File '{Path(filename).name}' exceeds the {max_mb} MB size limit."
        )

    # Reject obvious binary files (null bytes)
    if b"\x00" in raw_bytes[:4096]:
        raise CSVValidationError("File appears to be binary rather than a valid text CSV.")

    text: str | None = None
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            text = raw_bytes.decode(encoding)
            break
        except UnicodeDecodeError:
            continue

    if text is None:
        raise CSVValidationError("Unable to decode CSV file using UTF-8 or Latin-1.")

    # Inspect raw header row first so Pandas doesn't silently rename duplicate/blank headers
    lines = [line for line in text.splitlines() if line.strip()]
    if not lines:
        raise CSVValidationError("The uploaded CSV file contains no data rows.")

    try:
        header_reader = csv.reader([lines[0]])
        raw_headers = next(header_reader)
    except Exception as exc:
        raise CSVValidationError(f"Malformed CSV header row: {exc}") from exc

    if not raw_headers:
        raise CSVValidationError("CSV file has no columns.")

    cleaned_headers = [h.strip() for h in raw_headers]
    if any(h == "" for h in cleaned_headers):
        raise CSVValidationError(
            "CSV contains blank column header(s). Every column must have a non-empty name."
        )

    if len(set(cleaned_headers)) != len(cleaned_headers):
        seen: set[str] = set()
        dupes = []
        for h in cleaned_headers:
            if h in seen and h not in dupes:
                dupes.append(h)
            seen.add(h)
        raise CSVValidationError(
            f"CSV contains duplicate column header(s): {', '.join(dupes)}."
        )

    # Preserve leading-zero identifier columns (e.g. '00123', ZIP codes) as strings
    lead_zero_cols: dict[str, type] = {}
    try:
        sample_reader = csv.reader(io.StringIO(text))
        next(sample_reader, None)  # header already validated
        col_hits: list[bool] = [False] * len(cleaned_headers)
        for idx, row in enumerate(sample_reader):
            if idx >= 200:
                break
            for c_idx, val in enumerate(row[: len(cleaned_headers)]):
                s = val.strip()
                if re.match(r"^0\d+$", s):
                    col_hits[c_idx] = True
        for c_idx, hit in enumerate(col_hits):
            if hit:
                lead_zero_cols[cleaned_headers[c_idx]] = str
    except Exception:
        lead_zero_cols = {}

    try:
        df = pd.read_csv(
            io.StringIO(text),
            dtype=lead_zero_cols or None,
            keep_default_na=True,
            na_values=["", "NA", "N/A", "null", "NULL", "None"],
        )
    except pd.errors.EmptyDataError as exc:
        raise CSVValidationError("The uploaded CSV file has no parseable data.") from exc
    except pd.errors.ParserError as exc:
        raise CSVValidationError(f"Malformed CSV structure: {exc}") from exc
    except Exception as exc:
        raise CSVValidationError(f"Failed to parse CSV: {exc}") from exc

    # Normalize whitespace around column names without altering cell values
    df.columns = [str(c).strip() for c in df.columns]

    if df.empty or len(df) == 0:
        raise CSVValidationError("CSV has headers but zero data rows.")

    if len(df) > MAX_ROWS_PER_FILE:
        raise CSVValidationError(
            f"CSV has {len(df):,} rows, exceeding the {MAX_ROWS_PER_FILE:,} row limit."
        )

    return df
