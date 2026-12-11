"""Adapter selecting Member 1's app/ai_bedrock.py when available, else app/ai_stub.py.

Member 1 owns app/ai_bedrock.py and app/ai_schemas.py.
This module keeps Member 2 decoupled until Member 1 drops in ai_bedrock.py,
and switches over automatically with zero route changes.
"""

from __future__ import annotations

import logging

from app.ai_schemas import ParsedMessage
from app.config import settings

logger = logging.getLogger(__name__)


def _load_provider():
    if settings.ai_mode.lower() == "stub":
        from app import ai_stub

        return ai_stub
    try:
        from app import ai_bedrock  # type: ignore[import-not-found]

        return ai_bedrock
    except ImportError:
        from app import ai_stub

        return ai_stub


def parse_message(
    text: str, *, catalog_names: list[str] | None = None
) -> ParsedMessage:
    provider = _load_provider()
    return provider.parse_message(text, catalog_names=catalog_names)


def bedrock_health() -> dict[str, object]:
    provider = _load_provider()
    if hasattr(provider, "bedrock_health"):
        return provider.bedrock_health()
    return {
        "configured": False,
        "reachable": False,
        "model_id": settings.bedrock_model_id,
        "mode": "local_fallback",
    }
