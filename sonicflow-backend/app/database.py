"""
SQLAlchemy engine, session factory, and declarative base.

Import `Base` from here in every model module so Alembic's autogenerate can
discover all tables through a single metadata object.
"""
from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import settings

_SQLITE = settings.DATABASE_URL.startswith("sqlite")

engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,  # avoids stale-connection errors after DB idle/restart
    connect_args={"timeout": 30} if _SQLITE else {},
    future=True,
)

if _SQLITE:
    @event.listens_for(engine, "connect")
    def _sqlite_wal(dbapi_conn, _record) -> None:
        # WAL lets status polls read while a background analysis writes; without it they hit "database is locked".
        dbapi_conn.execute("PRAGMA journal_mode=WAL")

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    pass


# Import all models so the metadata is populated before creating tables.
from app import models  # noqa: F401,F403
from app.models.scenario import Scenario, ScenarioType

# For local development, create the schema automatically if it is missing.
Base.metadata.create_all(bind=engine)


def _add_missing_sqlite_columns() -> None:
    """
    create_all() creates missing tables but never alters existing ones, so a
    local SQLite DB from an older version would lack newly added nullable
    columns. Add them in place. Postgres deployments use the Alembic
    migrations instead.
    """
    if not settings.DATABASE_URL.startswith("sqlite"):
        return
    from sqlalchemy import inspect, text

    insp = inspect(engine)
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            existing = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in existing or not col.nullable:
                    continue
                col_type = col.type.compile(dialect=engine.dialect)
                conn.execute(text(f'ALTER TABLE "{table.name}" ADD COLUMN "{col.name}" {col_type}'))


_add_missing_sqlite_columns()


def seed_scenarios() -> None:
    db = SessionLocal()
    try:
        for scenario_type, display_name, description in [
            (ScenarioType.PRESENTATION_PRACTICE, "Presentation Practice", "Practice delivering a structured presentation with timed feedback."),
            (ScenarioType.INTERVIEW_SIMULATION, "Interview Simulation", "Mock interview with an AI coach asking follow-up and challenge questions."),
            (ScenarioType.GROUP_DISCUSSION, "Group Discussion", "Simulated multi-participant discussion to practice turn-taking and clarity."),
            (ScenarioType.CASUAL_CONVERSATION, "Casual Conversation", "Low-pressure open conversation practice."),
            (ScenarioType.PUBLIC_SPEAKING, "Public Speaking", "Practice speaking to a larger simulated audience with pacing feedback."),
            (ScenarioType.MEETING_SIMULATION, "Meeting Simulation", "Simulated work meeting to practice concise, structured communication."),
        ]:
            if db.query(Scenario).filter(Scenario.type == scenario_type).first() is None:
                db.add(Scenario(type=scenario_type, display_name=display_name, description=description))
        db.commit()
    finally:
        db.close()


seed_scenarios()


def get_db() -> Generator:
    """FastAPI dependency that yields a request-scoped DB session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
