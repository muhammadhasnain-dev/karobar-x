"""Vercel Python serverless ASGI entrypoint for Karobar X backend."""

from __future__ import annotations

import os
import sys
from pathlib import Path

os.environ.setdefault("VERCEL", "1")

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app as fastapi_app, ensure_db_ready  # noqa: E402


async def app(scope, receive, send):
    """Strip /api prefix from Vercel routes and ensure SQLite DB is initialized."""
    if scope["type"] in {"http", "websocket"}:
        ensure_db_ready()
        path = scope.get("path", "")
        if path == "/api" or path.startswith("/api/"):
            trimmed = path[4:] or "/"
            scope = {**scope, "path": trimmed}
    await fastapi_app(scope, receive, send)
