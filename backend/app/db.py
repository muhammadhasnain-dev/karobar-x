"""SQLAlchemy 2.0 (sync) database engine, SQLite pragmas, and session helpers."""

from __future__ import annotations

from collections.abc import Generator
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings

KARACHI_TZ = ZoneInfo("Asia/Karachi")


def utc_now() -> datetime:
    """Return timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


def karachi_now() -> datetime:
    """Return timezone-aware Asia/Karachi timestamp for business-day calculations."""
    return datetime.now(KARACHI_TZ)


class Base(DeclarativeBase):
    """Declarative base for all Karobar X ORM models."""


def _configure_sqlite_connection(dbapi_connection, _connection_record) -> None:
    """Enforce foreign keys, WAL mode, and busy timeout on every SQLite connection."""
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA busy_timeout=5000")
    finally:
        cursor.close()


def create_db_engine(database_url: str | None = None) -> Engine:
    """Create a SQLAlchemy engine with SQLite safety pragmas attached."""
    url = database_url or settings.database_url
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    eng = create_engine(url, connect_args=connect_args, future=True)
    if url.startswith("sqlite"):
        event.listen(eng, "connect", _configure_sqlite_connection)
    return eng


engine = create_db_engine()
SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
    class_=Session,
)


def init_db(target_engine: Engine | None = None) -> None:
    """Create all tables if they do not exist."""
    import app.models  # noqa: F401 - register ORM models on Base.metadata

    Base.metadata.create_all(bind=target_engine or engine)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
