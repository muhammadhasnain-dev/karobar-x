"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
import tempfile
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")

_DEFAULT_SQLITE_PATH = (
    (Path(tempfile.gettempdir()) / "karobar.db").as_posix()
    if os.getenv("VERCEL")
    else (BACKEND_DIR / "karobar.db").as_posix()
)


@dataclass(frozen=True)
class Settings:
    app_name: str = "Karobar X API"
    shop_name: str = "Madina General Store"
    database_url: str = os.getenv(
        "DATABASE_URL",
        f"sqlite:///{_DEFAULT_SQLITE_PATH}",
    )
    cors_origins_raw: str = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
    )
    ai_mode: str = os.getenv("AI_MODE", "auto")
    aws_region: str = os.getenv("AWS_REGION", "ap-southeast-2")
    bedrock_model_id: str = os.getenv(
        "BEDROCK_MODEL_ID",
        "apac.amazon.nova-lite-v1:0",
    )
    timezone: str = "Asia/Karachi"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.cors_origins_raw.split(",") if o.strip()]


settings = Settings()
