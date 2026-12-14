from typing import Generator
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from .config import get_settings


class Base(DeclarativeBase):
    pass


def _build_engine():
    settings = get_settings()
    # SQLite: wait up to 30 s for a competing writer instead of the 5 s default. A project analysis
    # holds the write lock for several seconds, so concurrent requests otherwise failed with
    # "database is locked" (HTTP 500). Connection setting only; the database file is unchanged.
    connect_args = {"check_same_thread": False, "timeout": 30} if settings.database_url.startswith("sqlite") else {}
    return create_engine(settings.database_url, connect_args=connect_args, future=True)


engine = _build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_columns() -> None:
    """
    Safely add newly introduced columns on existing databases (additive ALTER TABLE ... ADD COLUMN only;
    never drops, renames or rewrites data). Uses the SQLAlchemy inspector so it works on SQLite and
    server databases alike.
    """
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
        # Scope Creep Radar v2 (additive, nullable or defaulted -> safe for existing rows)
        ("scope_change_requests", "source", "VARCHAR(32) NOT NULL DEFAULT 'manual'"),
        ("scope_change_requests", "source_ref", "VARCHAR(240)"),
        ("scope_change_requests", "dedupe_key", "VARCHAR(160)"),
        ("scope_change_requests", "related_requirement_codes_json", "JSON"),
        ("scope_change_requests", "evidence_json", "JSON"),
        ("scope_change_requests", "clarification_questions_json", "JSON"),
        ("scope_change_requests", "reference_version_number", "INTEGER"),
        ("scope_change_requests", "reference_basis", "VARCHAR(40)"),
        ("scope_change_requests", "estimate_basis", "TEXT"),
        ("scope_change_requests", "freelancer_response", "TEXT"),
        ("scope_change_requests", "client_response", "TEXT"),
        ("scope_change_requests", "revision", "INTEGER NOT NULL DEFAULT 1"),
        # Round 3: GitHub traceability, scope governance intake, meeting intelligence (additive only)
        ("github_oauth_connections", "last_validated_at", "VARCHAR(64)"),
        ("github_oauth_connections", "last_error_code", "VARCHAR(64)"),
        ("github_repository_mappings", "html_url", "VARCHAR(500)"),
        ("github_repository_mappings", "is_private", "INTEGER NOT NULL DEFAULT 0"),
        ("github_repository_mappings", "last_synced_at", "VARCHAR(64)"),
        ("github_repository_mappings", "last_sync_status", "VARCHAR(32)"),
        ("github_repository_mappings", "last_sync_error", "TEXT"),
        ("github_issue_mappings", "github_issue_id", "VARCHAR(40)"),
        ("github_issue_mappings", "issue_body_excerpt", "TEXT"),
        ("github_issue_mappings", "issue_labels_json", "JSON NOT NULL DEFAULT '[]'"),
        ("github_issue_mappings", "issue_assignee", "VARCHAR(160)"),
        ("github_issue_mappings", "issue_created_at", "VARCHAR(64)"),
        ("github_issue_mappings", "issue_updated_at", "VARCHAR(64)"),
        ("github_issue_mappings", "link_source", "VARCHAR(24) NOT NULL DEFAULT 'created'"),
        ("github_issue_mappings", "mapping_status", "VARCHAR(24) NOT NULL DEFAULT 'active'"),
        ("github_issue_mappings", "mapped_by", "VARCHAR(200)"),
        ("github_issue_mappings", "acceptance_status", "VARCHAR(24) NOT NULL DEFAULT 'not_tested'"),
        ("github_issue_mappings", "acceptance_note", "TEXT"),
        ("github_issue_mappings", "accepted_by", "VARCHAR(200)"),
        ("github_issue_mappings", "acceptance_updated_at", "VARCHAR(64)"),
        ("github_issue_mappings", "last_synced_at", "VARCHAR(64)"),
        ("github_webhook_events", "action", "VARCHAR(48)"),
        ("github_webhook_events", "processing_status", "VARCHAR(24) NOT NULL DEFAULT 'processed'"),
        ("github_webhook_events", "processing_error", "TEXT"),
        ("scope_change_requests", "priority", "VARCHAR(16) NOT NULL DEFAULT 'medium'"),
        ("scope_change_requests", "category", "VARCHAR(40) NOT NULL DEFAULT 'feature'"),
        ("scope_change_requests", "submitted_by_name", "VARCHAR(200)"),
        ("scope_change_requests", "submitted_by_role", "VARCHAR(24) NOT NULL DEFAULT 'freelancer'"),
        ("scope_change_requests", "related_requirement_id", "VARCHAR(80)"),
        ("scope_change_requests", "attachment_name", "VARCHAR(240)"),
        ("scope_change_requests", "attachment_text", "TEXT"),
        ("scope_change_requests", "reference_version_id", "VARCHAR(80)"),
        ("scope_change_requests", "reference_version_hash", "VARCHAR(64)"),
        ("scope_change_requests", "original_analysis_json", "JSON"),
        ("scope_change_requests", "impact_json", "JSON"),
        ("scope_change_requests", "proposal_edited_at", "VARCHAR(64)"),
        ("scope_change_requests", "estimate_low_hours", "FLOAT"),
        ("scope_change_requests", "estimate_high_hours", "FLOAT"),
        ("scope_change_requests", "missing_information_json", "JSON NOT NULL DEFAULT '[]'"),
        ("scope_change_requests", "source_meeting_item_id", "VARCHAR(80)"),
        ("meetings", "source_kind", "VARCHAR(24) NOT NULL DEFAULT 'calendar'"),
        ("meeting_transcripts", "processing_status", "VARCHAR(24) NOT NULL DEFAULT 'ready_for_review'"),
        ("meeting_transcripts", "language", "VARCHAR(16)"),
        ("meeting_transcripts", "original_filename", "VARCHAR(240)"),
        ("meeting_transcripts", "file_mime", "VARCHAR(80)"),
        ("meeting_transcripts", "file_size_bytes", "INTEGER"),
        ("meeting_transcripts", "transcription_provider", "VARCHAR(40)"),
        ("meeting_transcripts", "analysis_provider", "VARCHAR(40)"),
        ("meeting_transcripts", "has_timestamps", "INTEGER NOT NULL DEFAULT 1"),
        ("meeting_transcripts", "has_speakers", "INTEGER NOT NULL DEFAULT 0"),
        ("meeting_transcripts", "error_code", "VARCHAR(64)"),
        ("meeting_transcripts", "error_message", "TEXT"),
        ("meeting_transcripts", "attempt_count", "INTEGER NOT NULL DEFAULT 0"),
        ("meeting_transcripts", "updated_at", "VARCHAR(64)"),
        ("transcript_segments", "has_timestamp", "INTEGER NOT NULL DEFAULT 1"),
        ("transcript_segments", "start_seconds", "FLOAT"),
        ("meeting_suggestions", "segment_id", "VARCHAR(80)"),
        ("meeting_suggestions", "has_timestamp", "INTEGER NOT NULL DEFAULT 1"),
        ("meeting_suggestions", "confidence", "VARCHAR(16)"),
        ("meeting_suggestions", "extraction_reason", "TEXT"),
        ("meeting_suggestions", "extraction_source", "VARCHAR(16)"),
        ("meeting_suggestions", "item_owner", "VARCHAR(160)"),
        ("meeting_suggestions", "due_date_text", "VARCHAR(120)"),
        ("meeting_suggestions", "priority", "VARCHAR(16)"),
        ("meeting_suggestions", "requirement_category", "VARCHAR(32)"),
        ("meeting_suggestions", "confirmation_status", "VARCHAR(24)"),
        ("meeting_suggestions", "review_note", "TEXT"),
        ("meeting_suggestions", "reviewed_by", "VARCHAR(200)"),
        ("meeting_suggestions", "evidence_id", "VARCHAR(80)"),
        ("meeting_suggestions", "change_request_id", "VARCHAR(80)"),
        ("meeting_suggestions", "proposed_scenario_id", "VARCHAR(80)"),
        ("meeting_suggestions", "version", "INTEGER NOT NULL DEFAULT 1"),
        # Round 3 completion: GitHub rate-limit back-off + scope re-analysis history (nullable / defaulted)
        ("github_sync_runs", "rate_limit_reset_at", "VARCHAR(64)"),
        ("scope_change_requests", "analysis_history_json", "JSON NOT NULL DEFAULT '[]'"),
        # Google Meet transcript import provenance (nullable -> existing rows untouched)
        ("meeting_transcripts", "external_provider", "VARCHAR(40)"),
        ("meeting_transcripts", "external_ref", "VARCHAR(255)"),
        ("meeting_transcripts", "external_parent_ref", "VARCHAR(255)"),
        # Agreement verification tracking & meeting upload deduplication
        ("approved_brief_versions", "last_verified_at", "VARCHAR(64)"),
        ("meeting_transcripts", "content_sha256", "VARCHAR(64)"),
    ]
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    with engine.begin() as conn:
        for table, column, col_def in migrations:
            if table not in existing_tables:
                continue
            existing_cols = {c["name"] for c in inspector.get_columns(table)}
            if column not in existing_cols:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {col_def}"))
        # Safely backfill stable BR-XXX codes for any existing requirements. An uncoded requirement is
        # displayed as BR-{position+1}, so it keeps that code; only if another requirement of the same brief
        # already holds it does it get the next free number (never a duplicate, never a renumbering).
        missing_codes = conn.execute(
            text(
                "SELECT id, brief_id, position FROM requirements WHERE requirement_code IS NULL OR requirement_code = '' ORDER BY brief_id, position"
            )
        ).fetchall()
        if missing_codes:
            from .services.mapper import next_requirement_code

            taken_by_brief: dict[str, set[str]] = {}
            for req_id, brief_id, pos in missing_codes:
                taken = taken_by_brief.get(brief_id)
                if taken is None:
                    taken = {
                        str(row[0]).strip().upper()
                        for row in conn.execute(
                            text(
                                "SELECT requirement_code FROM requirements WHERE brief_id = :bid "
                                "AND requirement_code IS NOT NULL AND requirement_code != ''"
                            ),
                            {"bid": brief_id},
                        ).fetchall()
                    }
                    taken_by_brief[brief_id] = taken
                code = next_requirement_code(taken, int(pos or 0))
                taken.add(code)
                conn.execute(
                    text("UPDATE requirements SET requirement_code = :code WHERE id = :id"),
                    {"code": code, "id": req_id},
                )


def init_db() -> None:
    from . import models  # noqa: F401
    Base.metadata.create_all(bind=engine)
    _ensure_columns()
