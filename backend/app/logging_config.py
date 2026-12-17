"""Structured lightweight logging without exposing raw CSV data or API secrets."""

import json
import logging
from typing import Any

from app.config import LOG_DIR


def _build_logger() -> logging.Logger:
    logger = logging.getLogger("queryon")
    if logger.handlers:
        return logger

    logger.setLevel(logging.INFO)
    log_file = LOG_DIR / "queryon.log"
    handler = logging.FileHandler(log_file, encoding="utf-8")
    handler.setFormatter(logging.Formatter("%(message)s"))
    logger.addHandler(handler)
    return logger


queryon_logger = _build_logger()


def log_event(event_type: str, **fields: Any) -> None:
    """Write a safe, structured JSON log record to data/logs/queryon.log."""
    safe_record = {"event": event_type, **fields}
    queryon_logger.info(json.dumps(safe_record, default=str))
