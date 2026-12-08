from typing import Generator
from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from .config import get_settings


class Base(DeclarativeBase):
    pass


def _build_engine():
    settings = get_settings()
    connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
    return create_engine(settings.database_url, connect_args=connect_args, future=True)


engine = _build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_sqlite_columns() -> None:
    """Safely add newly introduced columns on existing SQLite databases."""
    migrations = [
        ("briefs", "freelancer_id", "VARCHAR(80)"),
        ("requirements", "evidence_source", "VARCHAR(32) NOT NULL DEFAULT 'original_request'"),
        ("evidence_spans", "evidence_source", "VARCHAR(32) NOT NULL DEFAULT 'original_request'"),
        ("client_invitations", "freelancer_id", "VARCHAR(80)"),
        ("client_invitations", "failed_attempts", "INTEGER NOT NULL DEFAULT 0"),
        ("client_invitations", "locked_until", "VARCHAR(64)"),
        ("client_invitations", "include_blueprint", "INTEGER NOT NULL DEFAULT 1"),
        ("client_invitations", "blueprint_id", "VARCHAR(80)"),
        ("questionnaire_questions", "questionnaire_id", "VARCHAR(80)"),
        ("questions", "voice_transcript", "TEXT"),
        ("questions", "source_mode", "VARCHAR(32) NOT NULL DEFAULT 'manual'"),
        ("client_question_responses", "input_mode", "VARCHAR(32) NOT NULL DEFAULT 'text'"),
        ("client_question_responses", "detected_language", "VARCHAR(24)"),
        ("client_question_responses", "preferred_language", "VARCHAR(24)"),
        ("client_question_responses", "original_transcript", "TEXT"),
        ("client_question_responses", "english_translation", "TEXT"),
        ("client_question_responses", "transcript_confidence", "VARCHAR(24)"),
        ("client_question_responses", "voice_extracted_requirement", "TEXT"),
        ("client_question_responses", "user_edited_transcript", "INTEGER NOT NULL DEFAULT 0"),
        ("client_invitations", "preferred_language", "VARCHAR(24) NOT NULL DEFAULT 'en'"),
        ("client_invitations", "conversational_mode", "INTEGER NOT NULL DEFAULT 0"),
        ("freelancer_profiles", "onboarding_completed", "INTEGER NOT NULL DEFAULT 0"),
        ("freelancer_profiles", "onboarding_completed_at", "VARCHAR(64)"),
        ("briefs", "client_id", "VARCHAR(80)"),
        ("briefs", "client_email", "VARCHAR(200)"),
        ("briefs", "verification_summary_json", "TEXT"),
        ("briefs", "current_agreement_version", "INTEGER NOT NULL DEFAULT 0"),
        ("requirements", "verification_details_json", "TEXT"),
        ("requirements", "requirement_code", "VARCHAR(24)"),
        ("requirements", "created_at", "VARCHAR(64)"),
        ("requirements", "updated_at", "VARCHAR(64)"),
        ("requirements", "confirmation_history_json", "TEXT"),
        ("client_invitations", "client_id", "VARCHAR(80)"),
        ("freelancer_profiles", "hourly_rate", "FLOAT NOT NULL DEFAULT 1000.0"),
        ("freelancer_profiles", "currency_code", "VARCHAR(12) NOT NULL DEFAULT 'INR'"),
    ]
    with engine.begin() as conn:
        for table, column, col_def in migrations:
            rows = conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
            existing_cols = {row[1] for row in rows}
            if rows and column not in existing_cols:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {col_def}"))
        # Safely backfill stable BR-XXX codes for any existing requirements
        missing_codes = conn.execute(
            text(
                "SELECT id, brief_id, position FROM requirements WHERE requirement_code IS NULL OR requirement_code = '' ORDER BY brief_id, position"
            )
        ).fetchall()
        if missing_codes:
            per_brief: dict[str, int] = {}
            for req_id, brief_id, _pos in missing_codes:
                idx = per_brief.get(brief_id, 0) + 1
                per_brief[brief_id] = idx
                conn.execute(
                    text("UPDATE requirements SET requirement_code = :code WHERE id = :id"),
                    {"code": f"BR-{idx:03d}", "id": req_id},
                )


def init_db() -> None:
    from . import models  # noqa: F401
    Base.metadata.create_all(bind=engine)
    if engine.dialect.name == "sqlite":
        _ensure_sqlite_columns()
