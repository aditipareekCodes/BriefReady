from sqlalchemy import Boolean, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .database import Base


class FreelancerRecord(Base):
    __tablename__ = "freelancers"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)
    last_login_at: Mapped[str | None] = mapped_column(String(64), nullable=True)

    profile: Mapped["FreelancerProfileRecord | None"] = relationship(
        back_populates="freelancer", cascade="all, delete-orphan", uselist=False
    )
    sessions: Mapped[list["SessionRecord"]] = relationship(
        back_populates="freelancer", cascade="all, delete-orphan"
    )
    projects: Mapped[list["BriefRecord"]] = relationship(
        back_populates="freelancer", cascade="all, delete-orphan"
    )
    password_resets: Mapped[list["PasswordResetRecord"]] = relationship(
        back_populates="freelancer", cascade="all, delete-orphan"
    )


class FreelancerProfileRecord(Base):
    __tablename__ = "freelancer_profiles"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    photo_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    professional_title: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    bio: Mapped[str] = mapped_column(Text, nullable=False, default="")
    skills_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    studio_name: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    portfolio_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    contact_info: Mapped[str | None] = mapped_column(String(300), nullable=True)
    preferred_analysis_mode: Mapped[str] = mapped_column(String(20), nullable=False, default="auto")
    strict_evidence_check: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    hourly_rate: Mapped[float] = mapped_column(Float, nullable=False, default=1000.0)
    currency_code: Mapped[str] = mapped_column(String(12), nullable=False, default="INR")
    onboarding_completed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    onboarding_completed_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)

    freelancer: Mapped[FreelancerRecord] = relationship(back_populates="profile")


class SessionRecord(Base):
    __tablename__ = "freelancer_sessions"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    csrf_token: Mapped[str] = mapped_column(String(128), nullable=False)
    remember_me: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    user_agent: Mapped[str | None] = mapped_column(String(300), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(80), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    last_active_at: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[str] = mapped_column(String(64), nullable=False)
    revoked_at: Mapped[str | None] = mapped_column(String(64), nullable=True)

    freelancer: Mapped[FreelancerRecord] = relationship(back_populates="sessions")


class PasswordResetRecord(Base):
    __tablename__ = "password_reset_tokens"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[str] = mapped_column(String(64), nullable=False)
    used_at: Mapped[str | None] = mapped_column(String(64), nullable=True)

    freelancer: Mapped[FreelancerRecord] = relationship(back_populates="password_resets")


class BriefRecord(Base):
    __tablename__ = "briefs"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str | None] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=True
    )
    client_id: Mapped[str | None] = mapped_column(
        ForeignKey("clients.id", ondelete="SET NULL"), index=True, nullable=True
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    client_name: Mapped[str] = mapped_column(String(200), nullable=False)
    client_email: Mapped[str | None] = mapped_column(String(200), index=True, nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(40), nullable=False, default="in_review")
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    analysis_mode: Mapped[str] = mapped_column(String(20), nullable=False, default="demo")
    raw_client_request: Mapped[str] = mapped_column(Text, nullable=False)
    project_context: Mapped[str | None] = mapped_column(Text, nullable=True)
    target_deadline: Mapped[str | None] = mapped_column(String(64), nullable=True)
    budget_range: Mapped[str | None] = mapped_column(String(120), nullable=True)
    final_brief_json: Mapped[dict] = mapped_column(JSON, nullable=False)
    verification_summary_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    current_agreement_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    requirements: Mapped[list["RequirementRecord"]] = relationship(
        back_populates="brief", cascade="all, delete-orphan", order_by="RequirementRecord.position"
    )
    risks: Mapped[list["RiskRecord"]] = relationship(
        back_populates="brief", cascade="all, delete-orphan"
    )
    evidence: Mapped[list["EvidenceRecord"]] = relationship(
        back_populates="brief", cascade="all, delete-orphan"
    )
    decisions: Mapped[list["DecisionRecord"]] = relationship(
        back_populates="brief", cascade="all, delete-orphan"
    )
    questions: Mapped[list["QuestionRecord"]] = relationship(
        back_populates="brief", cascade="all, delete-orphan"
    )
    scenarios: Mapped[list["ScenarioRecord"]] = relationship(
        back_populates="brief", cascade="all, delete-orphan"
    )
    invitations: Mapped[list["ClientInvitationRecord"]] = relationship(
        back_populates="brief", cascade="all, delete-orphan", order_by="ClientInvitationRecord.created_at.desc()"
    )
    clarifications: Mapped[list["RequirementClarificationRecord"]] = relationship(
        back_populates="brief", cascade="all, delete-orphan", order_by="RequirementClarificationRecord.position"
    )
    blueprint: Mapped["ProductBlueprintRecord | None"] = relationship(
        back_populates="brief", cascade="all, delete-orphan", uselist=False
    )
    freelancer: Mapped["FreelancerRecord | None"] = relationship(back_populates="projects")
    client: Mapped["ClientRecord | None"] = relationship(back_populates="briefs")
    memory_applications: Mapped[list["BriefMemoryApplicationRecord"]] = relationship(
        back_populates="brief", cascade="all, delete-orphan"
    )
    meetings: Mapped[list["MeetingRecord"]] = relationship(
        back_populates="brief", cascade="all, delete-orphan", order_by="MeetingRecord.start_time.asc()"
    )


class RequirementRecord(Base):
    __tablename__ = "requirements"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(ForeignKey("briefs.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer, default=0)
    requirement_code: Mapped[str | None] = mapped_column(String(24), index=True, nullable=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    source_evidence: Mapped[str | None] = mapped_column(Text, nullable=True)
    evidence_source: Mapped[str] = mapped_column(String(32), nullable=False, default="original_request")
    verification_status: Mapped[str] = mapped_column(String(32), nullable=False)
    impact_level: Mapped[str] = mapped_column(String(20), nullable=False)
    scope_bucket: Mapped[str] = mapped_column(String(32), nullable=False)
    dependencies_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    origin: Mapped[str] = mapped_column(String(32), nullable=False, default="client_stated")
    verification_details_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    updated_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    confirmation_history_json: Mapped[list | None] = mapped_column(JSON, nullable=True)

    brief: Mapped[BriefRecord] = relationship(back_populates="requirements")


class RiskRecord(Base):
    __tablename__ = "risks"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(ForeignKey("briefs.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    kind: Mapped[str] = mapped_column(String(40), nullable=False)
    severity: Mapped[str] = mapped_column(String(20), nullable=False)
    source_evidence_a: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_evidence_b: Mapped[str | None] = mapped_column(Text, nullable=True)
    affected_requirements_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    resolved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    brief: Mapped[BriefRecord] = relationship(back_populates="risks")


class EvidenceRecord(Base):
    __tablename__ = "evidence_spans"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(ForeignKey("briefs.id", ondelete="CASCADE"), index=True)
    requirement_id: Mapped[str] = mapped_column(String(80), nullable=False)
    requirement_title: Mapped[str] = mapped_column(String(300), nullable=False)
    quote: Mapped[str] = mapped_column(Text, nullable=False)
    start_index: Mapped[int | None] = mapped_column(Integer, nullable=True)
    end_index: Mapped[int | None] = mapped_column(Integer, nullable=True)
    verification_status: Mapped[str] = mapped_column(String(32), nullable=False)
    evidence_source: Mapped[str] = mapped_column(String(32), nullable=False, default="original_request")
    note: Mapped[str | None] = mapped_column(Text, nullable=True)

    brief: Mapped[BriefRecord] = relationship(back_populates="evidence")


class DecisionRecord(Base):
    __tablename__ = "decisions"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(ForeignKey("briefs.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    impact_level: Mapped[str] = mapped_column(String(20), nullable=False)
    dependency_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    urgency: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="open")
    affected_component: Mapped[str] = mapped_column(String(200), nullable=False)
    recommended_action: Mapped[str] = mapped_column(Text, nullable=False)
    resolved_answer: Mapped[str | None] = mapped_column(Text, nullable=True)

    brief: Mapped[BriefRecord] = relationship(back_populates="decisions")


class QuestionRecord(Base):
    __tablename__ = "questions"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(ForeignKey("briefs.id", ondelete="CASCADE"), index=True)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    why_it_matters: Mapped[str] = mapped_column(Text, nullable=False)
    affected_requirement: Mapped[str] = mapped_column(String(300), nullable=False)
    priority: Mapped[str] = mapped_column(String(20), nullable=False)
    suggested_choices_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    confirmed_answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    voice_transcript: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="manual")

    brief: Mapped[BriefRecord] = relationship(back_populates="questions")


class ScenarioRecord(Base):
    __tablename__ = "scope_scenarios"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(ForeignKey("briefs.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    original_summary: Mapped[str] = mapped_column(Text, nullable=False)
    proposed_change: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="proposed")
    added_requirements_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    removed_requirements_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    modified_requirements_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    affected_components_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    dependencies_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    new_decisions_required_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    possible_risks_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    questions_for_client_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    consequence_summary: Mapped[str] = mapped_column(Text, nullable=False)
    estimated_debt_delta: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    brief: Mapped[BriefRecord] = relationship(back_populates="scenarios")


class ClientInvitationRecord(Base):
    __tablename__ = "client_invitations"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(ForeignKey("briefs.id", ondelete="CASCADE"), index=True)
    freelancer_id: Mapped[str | None] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=True
    )
    client_id: Mapped[str | None] = mapped_column(
        ForeignKey("clients.id", ondelete="SET NULL"), index=True, nullable=True
    )
    client_name: Mapped[str] = mapped_column(String(200), nullable=False)
    client_email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    token_prefix: Mapped[str] = mapped_column(String(16), nullable=False)
    access_code_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    require_email_otp: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    otp_code_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    otp_expires_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    otp_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    failed_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    locked_until: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    developer_review_status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending_review")
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[str] = mapped_column(String(64), nullable=False)
    submitted_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    revoked_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reviewed_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    project_summary_for_client: Mapped[str] = mapped_column(Text, nullable=False)
    include_blueprint: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    blueprint_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    preferred_language: Mapped[str] = mapped_column(String(24), nullable=False, default="en")
    conversational_mode: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    brief: Mapped[BriefRecord] = relationship(back_populates="invitations")
    questionnaire: Mapped["QuestionnaireRecord | None"] = relationship(
        back_populates="invitation", cascade="all, delete-orphan", uselist=False
    )
    questions: Mapped[list["QuestionnaireQuestionRecord"]] = relationship(
        back_populates="invitation",
        cascade="all, delete-orphan",
        order_by="QuestionnaireQuestionRecord.position",
    )
    responses: Mapped[list["ClientResponseRecord"]] = relationship(
        back_populates="invitation", cascade="all, delete-orphan"
    )
    feature_priorities: Mapped[list["FeaturePriorityRecord"]] = relationship(
        back_populates="invitation",
        cascade="all, delete-orphan",
        order_by="FeaturePriorityRecord.position",
    )
    budget_preference: Mapped["BudgetPreferenceRecord | None"] = relationship(
        back_populates="invitation", cascade="all, delete-orphan", uselist=False
    )
    audit_logs: Mapped[list["InvitationAuditLogRecord"]] = relationship(
        back_populates="invitation",
        cascade="all, delete-orphan",
        order_by="InvitationAuditLogRecord.created_at.desc()",
    )


class QuestionnaireRecord(Base):
    __tablename__ = "questionnaires"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    invitation_id: Mapped[str] = mapped_column(
        ForeignKey("client_invitations.id", ondelete="CASCADE"), unique=True, index=True
    )
    brief_id: Mapped[str] = mapped_column(ForeignKey("briefs.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    instructions: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    submitted_at: Mapped[str | None] = mapped_column(String(64), nullable=True)

    invitation: Mapped[ClientInvitationRecord] = relationship(back_populates="questionnaire")
    questions: Mapped[list["QuestionnaireQuestionRecord"]] = relationship(
        back_populates="questionnaire",
        order_by="QuestionnaireQuestionRecord.position",
    )


class QuestionnaireQuestionRecord(Base):
    __tablename__ = "questionnaire_questions"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    invitation_id: Mapped[str] = mapped_column(
        ForeignKey("client_invitations.id", ondelete="CASCADE"), index=True
    )
    questionnaire_id: Mapped[str | None] = mapped_column(
        ForeignKey("questionnaires.id", ondelete="CASCADE"), index=True, nullable=True
    )
    brief_id: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    category: Mapped[str] = mapped_column(String(48), nullable=False)
    question_type: Mapped[str] = mapped_column(String(32), nullable=False)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    helper_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    linked_requirement_id: Mapped[str | None] = mapped_column(String(80), nullable=True)

    invitation: Mapped[ClientInvitationRecord] = relationship(back_populates="questions")
    questionnaire: Mapped["QuestionnaireRecord | None"] = relationship(back_populates="questions")
    options: Mapped[list["QuestionOptionRecord"]] = relationship(
        back_populates="question",
        cascade="all, delete-orphan",
        order_by="QuestionOptionRecord.position",
    )


class QuestionOptionRecord(Base):
    __tablename__ = "question_options"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    question_id: Mapped[str] = mapped_column(
        ForeignKey("questionnaire_questions.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    label: Mapped[str] = mapped_column(String(300), nullable=False)
    value: Mapped[str] = mapped_column(String(300), nullable=False)
    is_special: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    question: Mapped[QuestionnaireQuestionRecord] = relationship(back_populates="options")


class ClientResponseRecord(Base):
    __tablename__ = "client_question_responses"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    invitation_id: Mapped[str] = mapped_column(
        ForeignKey("client_invitations.id", ondelete="CASCADE"), index=True
    )
    question_id: Mapped[str] = mapped_column(
        ForeignKey("questionnaire_questions.id", ondelete="CASCADE"), index=True
    )
    selected_options_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    other_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    text_answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    answered_at: Mapped[str] = mapped_column(String(64), nullable=False)
    input_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="text")
    detected_language: Mapped[str | None] = mapped_column(String(24), nullable=True)
    preferred_language: Mapped[str | None] = mapped_column(String(24), nullable=True)
    original_transcript: Mapped[str | None] = mapped_column(Text, nullable=True)
    english_translation: Mapped[str | None] = mapped_column(Text, nullable=True)
    transcript_confidence: Mapped[str | None] = mapped_column(String(24), nullable=True)
    voice_extracted_requirement: Mapped[str | None] = mapped_column(Text, nullable=True)
    user_edited_transcript: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    invitation: Mapped[ClientInvitationRecord] = relationship(back_populates="responses")


class FeaturePriorityRecord(Base):
    __tablename__ = "client_feature_priorities"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    invitation_id: Mapped[str] = mapped_column(
        ForeignKey("client_invitations.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    requirement_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    feature_title: Mapped[str] = mapped_column(String(300), nullable=False)
    feature_description: Mapped[str] = mapped_column(Text, nullable=False)
    suggested_priority: Mapped[str] = mapped_column(String(32), nullable=False, default="should_have")
    client_priority: Mapped[str | None] = mapped_column(String(32), nullable=True)
    client_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    origin: Mapped[str] = mapped_column(String(32), nullable=False, default="extracted")

    invitation: Mapped[ClientInvitationRecord] = relationship(back_populates="feature_priorities")


class BudgetPreferenceRecord(Base):
    __tablename__ = "client_budget_preferences"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    invitation_id: Mapped[str] = mapped_column(
        ForeignKey("client_invitations.id", ondelete="CASCADE"), unique=True, index=True
    )
    approximate_budget: Mapped[str] = mapped_column(String(120), nullable=False)
    budget_flexibility: Mapped[str] = mapped_column(String(40), nullable=False)
    preferred_timeline: Mapped[str] = mapped_column(String(120), nullable=False)
    willing_to_phase: Mapped[str] = mapped_column(String(40), nullable=False)
    essential_over_optional: Mapped[str] = mapped_column(String(40), nullable=False)
    additional_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    mismatch_warnings_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)

    invitation: Mapped[ClientInvitationRecord] = relationship(back_populates="budget_preference")


class InvitationAuditLogRecord(Base):
    __tablename__ = "invitation_audit_logs"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    invitation_id: Mapped[str] = mapped_column(
        ForeignKey("client_invitations.id", ondelete="CASCADE"), index=True
    )
    brief_id: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    event_type: Mapped[str] = mapped_column(String(48), nullable=False)
    actor: Mapped[str] = mapped_column(String(48), nullable=False)
    detail: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)

    invitation: Mapped[ClientInvitationRecord] = relationship(back_populates="audit_logs")


class RequirementClarificationRecord(Base):
    __tablename__ = "requirement_clarifications"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(ForeignKey("briefs.id", ondelete="CASCADE"), index=True)
    requirement_id: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    requirement_title: Mapped[str] = mapped_column(String(300), nullable=False)
    original_requirement_text: Mapped[str] = mapped_column(Text, nullable=False)
    original_source: Mapped[str] = mapped_column(Text, nullable=False)
    current_status: Mapped[str] = mapped_column(String(40), nullable=False, default="still_unclear")
    previous_status: Mapped[str | None] = mapped_column(String(40), nullable=True)
    client_question: Mapped[str | None] = mapped_column(Text, nullable=True)
    client_answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    remaining_information_needed: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolution_explanation: Mapped[str] = mapped_column(Text, nullable=False)
    supporting_evidence_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    follow_up_question: Mapped[str | None] = mapped_column(Text, nullable=True)
    follow_up_why: Mapped[str | None] = mapped_column(Text, nullable=True)
    follow_up_choices_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    asked_questions_history_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    manual_review_flagged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    freelancer_review_status: Mapped[str] = mapped_column(String(40), nullable=False, default="pending")
    freelancer_review_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)

    brief: Mapped[BriefRecord] = relationship(back_populates="clarifications")
    revisions: Mapped[list["ClarityRevisionRecord"]] = relationship(
        back_populates="clarification",
        cascade="all, delete-orphan",
        order_by="ClarityRevisionRecord.created_at.desc()",
    )


class ClarityRevisionRecord(Base):
    __tablename__ = "clarity_revisions"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    clarification_id: Mapped[str] = mapped_column(
        ForeignKey("requirement_clarifications.id", ondelete="CASCADE"), index=True
    )
    brief_id: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    requirement_id: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    actor: Mapped[str] = mapped_column(String(48), nullable=False)
    action: Mapped[str] = mapped_column(String(48), nullable=False)
    from_status: Mapped[str | None] = mapped_column(String(40), nullable=True)
    to_status: Mapped[str] = mapped_column(String(40), nullable=False)
    client_question: Mapped[str | None] = mapped_column(Text, nullable=True)
    client_answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    follow_up_question: Mapped[str | None] = mapped_column(Text, nullable=True)
    evidence_snapshot_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)

    clarification: Mapped[RequirementClarificationRecord] = relationship(back_populates="revisions")


class ProductBlueprintRecord(Base):
    __tablename__ = "product_blueprints"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), unique=True, index=True
    )
    freelancer_id: Mapped[str | None] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=True
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    generation_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="deterministic")
    status: Mapped[str] = mapped_column(String(40), nullable=False, default="draft")
    product_type_label: Mapped[str] = mapped_column(String(160), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    user_roles_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    user_journeys_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)
    approved_at: Mapped[str | None] = mapped_column(String(64), nullable=True)

    brief: Mapped[BriefRecord] = relationship(back_populates="blueprint")
    screens: Mapped[list["BlueprintScreenRecord"]] = relationship(
        back_populates="blueprint",
        cascade="all, delete-orphan",
        order_by="BlueprintScreenRecord.position",
    )
    feedback_items: Mapped[list["BlueprintFeedbackRecord"]] = relationship(
        back_populates="blueprint",
        cascade="all, delete-orphan",
        order_by="BlueprintFeedbackRecord.created_at.desc()",
    )
    revisions: Mapped[list["BlueprintRevisionRecord"]] = relationship(
        back_populates="blueprint",
        cascade="all, delete-orphan",
        order_by="BlueprintRevisionRecord.created_at.desc()",
    )


class BlueprintScreenRecord(Base):
    __tablename__ = "blueprint_screens"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    blueprint_id: Mapped[str] = mapped_column(
        ForeignKey("product_blueprints.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    slug: Mapped[str] = mapped_column(String(120), nullable=False)
    role_ids_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    layout_type: Mapped[str] = mapped_column(String(48), nullable=False, default="dashboard")
    purpose: Mapped[str] = mapped_column(Text, nullable=False)
    origin: Mapped[str] = mapped_column(String(32), nullable=False, default="client_stated")
    linked_requirement_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    source_quote: Mapped[str | None] = mapped_column(Text, nullable=True)
    confidence_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    expectation_status: Mapped[str] = mapped_column(String(32), nullable=False, default="suggested")
    freelancer_approved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    client_confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    elements_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    sample_data_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)

    blueprint: Mapped[ProductBlueprintRecord] = relationship(back_populates="screens")


class BlueprintFeedbackRecord(Base):
    __tablename__ = "blueprint_feedback"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    blueprint_id: Mapped[str] = mapped_column(
        ForeignKey("product_blueprints.id", ondelete="CASCADE"), index=True
    )
    invitation_id: Mapped[str | None] = mapped_column(
        ForeignKey("client_invitations.id", ondelete="CASCADE"), index=True, nullable=True
    )
    target_type: Mapped[str] = mapped_column(String(32), nullable=False)
    target_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    screen_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    target_title: Mapped[str] = mapped_column(String(240), nullable=False)
    freelancer_interpretation: Mapped[str] = mapped_column(Text, nullable=False)
    client_action: Mapped[str] = mapped_column(String(32), nullable=False)
    client_explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    proposed_change: Mapped[str | None] = mapped_column(Text, nullable=True)
    requested_role_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    requested_layout_type: Mapped[str | None] = mapped_column(String(48), nullable=True)
    is_draft: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    freelancer_resolution: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    freelancer_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    mutually_confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    resolved_at: Mapped[str | None] = mapped_column(String(64), nullable=True)

    blueprint: Mapped[ProductBlueprintRecord] = relationship(back_populates="feedback_items")


class BlueprintRevisionRecord(Base):
    __tablename__ = "blueprint_revisions"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    blueprint_id: Mapped[str] = mapped_column(
        ForeignKey("product_blueprints.id", ondelete="CASCADE"), index=True
    )
    actor: Mapped[str] = mapped_column(String(40), nullable=False)
    action: Mapped[str] = mapped_column(String(48), nullable=False)
    detail: Mapped[str] = mapped_column(Text, nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    snapshot_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)

    blueprint: Mapped[ProductBlueprintRecord] = relationship(back_populates="revisions")


class ClientRecord(Base):
    __tablename__ = "clients"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    canonical_name: Mapped[str] = mapped_column(String(200), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    normalized_email: Mapped[str | None] = mapped_column(String(200), index=True, nullable=True)
    company_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)

    briefs: Mapped[list["BriefRecord"]] = relationship(back_populates="client")
    memories: Mapped[list["ClientMemoryRecord"]] = relationship(
        back_populates="client",
        cascade="all, delete-orphan",
        order_by="ClientMemoryRecord.updated_at.desc()",
    )


class ClientMemoryRecord(Base):
    __tablename__ = "client_memories"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    client_id: Mapped[str] = mapped_column(
        ForeignKey("clients.id", ondelete="CASCADE"), index=True, nullable=False
    )
    source_brief_id: Mapped[str | None] = mapped_column(
        ForeignKey("briefs.id", ondelete="SET NULL"), index=True, nullable=True
    )
    source_brief_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    memory_key: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False, default="other")
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    preference_value: Mapped[str] = mapped_column(String(300), nullable=False)
    normalized_value: Mapped[str] = mapped_column(String(300), index=True, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    source_evidence: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), index=True, nullable=False, default="suggested")
    conflicts_with_memory_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)
    confirmed_at: Mapped[str | None] = mapped_column(String(64), nullable=True)

    client: Mapped[ClientRecord] = relationship(back_populates="memories")


class BriefMemoryApplicationRecord(Base):
    __tablename__ = "brief_memory_applications"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    client_id: Mapped[str] = mapped_column(
        ForeignKey("clients.id", ondelete="CASCADE"), index=True, nullable=False
    )
    memory_id: Mapped[str] = mapped_column(
        ForeignKey("client_memories.id", ondelete="CASCADE"), index=True, nullable=False
    )
    decision: Mapped[str] = mapped_column(String(24), nullable=False, default="pending")
    decided_by: Mapped[str | None] = mapped_column(String(32), nullable=True)
    conflict_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    project_override_value: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)

    brief: Mapped[BriefRecord] = relationship(back_populates="memory_applications")
    memory: Mapped[ClientMemoryRecord] = relationship()


class GoogleOAuthStateRecord(Base):
    __tablename__ = "google_oauth_states"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    state_token: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    redirect_after: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[str] = mapped_column(String(64), nullable=False)
    used_at: Mapped[str | None] = mapped_column(String(64), nullable=True)


class GoogleOAuthConnectionRecord(Base):
    __tablename__ = "google_oauth_connections"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    google_email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    encrypted_access_token: Mapped[str] = mapped_column(Text, nullable=False)
    encrypted_refresh_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    token_expires_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    scopes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="connected")
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)


class MeetingRecord(Base):
    __tablename__ = "meetings"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    client_id: Mapped[str | None] = mapped_column(
        ForeignKey("clients.id", ondelete="SET NULL"), index=True, nullable=True
    )
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    agenda: Mapped[str] = mapped_column(Text, nullable=False, default="")
    start_time: Mapped[str] = mapped_column(String(64), nullable=False)
    end_time: Mapped[str] = mapped_column(String(64), nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    timezone: Mapped[str] = mapped_column(String(80), nullable=False, default="UTC")
    attendees_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    linked_question_ids_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    linked_scenario_ids_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    linked_requirement_ids_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    google_event_id: Mapped[str | None] = mapped_column(String(200), index=True, nullable=True)
    google_calendar_html_link: Mapped[str | None] = mapped_column(String(500), nullable=True)
    meet_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    conference_request_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    conference_status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="scheduled")
    source_kind: Mapped[str] = mapped_column(String(24), nullable=False, default="calendar")
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)
    cancelled_at: Mapped[str | None] = mapped_column(String(64), nullable=True)

    brief: Mapped[BriefRecord] = relationship(back_populates="meetings")


class SecurityAuditLogRecord(Base):
    __tablename__ = "security_audit_logs"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str | None] = mapped_column(String(80), index=True, nullable=True)
    actor_type: Mapped[str] = mapped_column(String(32), nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    resource_type: Mapped[str | None] = mapped_column(String(48), nullable=True)
    resource_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    detail: Mapped[str] = mapped_column(Text, nullable=False)
    ip_address: Mapped[str | None] = mapped_column(String(80), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), index=True, nullable=False)


# --- Phase 1 Intelligence Models: Feasibility, Ambiguity Cost, Vague-Word Decoder ---


class FeasibilityAssessmentRecord(Base):
    __tablename__ = "feasibility_assessments"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    project_type: Mapped[str] = mapped_column(String(160), nullable=False, default="Web / Software App")
    budget_amount: Mapped[float | None] = mapped_column(Float, nullable=True)
    budget_currency: Mapped[str] = mapped_column(String(12), nullable=False, default="INR")
    deadline_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    platforms_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    constraints_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    performance_expectations_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="caution")
    summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    estimated_min_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    estimated_max_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    assumptions_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    analysis_mode: Mapped[str] = mapped_column(String(20), nullable=False, default="demo")
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)

    conflicts: Mapped[list["FeasibilityConflictRecord"]] = relationship(
        back_populates="assessment", cascade="all, delete-orphan"
    )


class FeasibilityConflictRecord(Base):
    __tablename__ = "feasibility_conflicts"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    assessment_id: Mapped[str] = mapped_column(
        ForeignKey("feasibility_assessments.id", ondelete="CASCADE"), index=True, nullable=False
    )
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    category: Mapped[str] = mapped_column(String(48), nullable=False)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(String(20), nullable=False, default="high")
    confidence: Mapped[str] = mapped_column(String(32), nullable=False, default="medium")
    related_requirement_ids_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    supporting_evidence: Mapped[str] = mapped_column(Text, nullable=False, default="")
    recommended_resolution: Mapped[str] = mapped_column(Text, nullable=False, default="")
    selected_tradeoff_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    resolved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)

    assessment: Mapped[FeasibilityAssessmentRecord] = relationship(back_populates="conflicts")
    tradeoffs: Mapped[list["TradeOffOptionRecord"]] = relationship(
        back_populates="conflict", cascade="all, delete-orphan"
    )


class TradeOffOptionRecord(Base):
    __tablename__ = "trade_off_options"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    conflict_id: Mapped[str] = mapped_column(
        ForeignKey("feasibility_conflicts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    option_label: Mapped[str] = mapped_column(String(16), nullable=False, default="A")
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    what_changes: Mapped[str] = mapped_column(Text, nullable=False)
    retained_features_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    removed_or_postponed_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    timeline_impact: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    budget_impact: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    risks_and_assumptions: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_selected: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    conflict: Mapped[FeasibilityConflictRecord] = relationship(back_populates="tradeoffs")


class AmbiguityEstimateRecord(Base):
    __tablename__ = "ambiguity_estimates"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    requirement_id: Mapped[str] = mapped_column(
        ForeignKey("requirements.id", ondelete="CASCADE"), index=True, nullable=False
    )
    requirement_code: Mapped[str] = mapped_column(String(24), nullable=False)
    requirement_title: Mapped[str] = mapped_column(String(300), nullable=False)
    source_evidence: Mapped[str | None] = mapped_column(Text, nullable=True)
    missing_information: Mapped[str] = mapped_column(Text, nullable=False)
    why_it_affects_dev: Mapped[str] = mapped_column(Text, nullable=False)
    best_case_hours: Mapped[float] = mapped_column(Float, nullable=False, default=2.0)
    worst_case_hours: Mapped[float] = mapped_column(Float, nullable=False, default=6.0)
    hourly_rate: Mapped[float] = mapped_column(Float, nullable=False, default=1000.0)
    currency_code: Mapped[str] = mapped_column(String(12), nullable=False, default="INR")
    min_cost: Mapped[float] = mapped_column(Float, nullable=False, default=2000.0)
    max_cost: Mapped[float] = mapped_column(Float, nullable=False, default=6000.0)
    assumptions_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    uncertainty_level: Mapped[str] = mapped_column(String(20), nullable=False, default="medium")
    resolved_uncertainty: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)


class AmbiguitySnapshotRecord(Base):
    __tablename__ = "ambiguity_snapshots"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    total_unresolved: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_min_hours: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_max_hours: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_min_cost: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_max_cost: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    hourly_rate: Mapped[float] = mapped_column(Float, nullable=False, default=1000.0)
    currency_code: Mapped[str] = mapped_column(String(12), nullable=False, default="INR")
    trigger_reason: Mapped[str] = mapped_column(String(200), nullable=False, default="analysis")
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)


class VagueTermRecord(Base):
    __tablename__ = "vague_terms"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    requirement_id: Mapped[str | None] = mapped_column(
        ForeignKey("requirements.id", ondelete="SET NULL"), index=True, nullable=True
    )
    requirement_code: Mapped[str | None] = mapped_column(String(24), nullable=True)
    vague_term: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(48), nullable=False, default="subjective_quality")
    original_sentence: Mapped[str] = mapped_column(Text, nullable=False)
    why_ambiguous: Mapped[str] = mapped_column(Text, nullable=False)
    clarification_question: Mapped[str] = mapped_column(Text, nullable=False)
    options_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    selected_option_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    custom_answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    clarified_requirement: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="detected")
    approved_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    approved_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)


# --- Phase 2: GitHub Integration & Requirement Coverage Models ---


class GitHubOAuthStateRecord(Base):
    __tablename__ = "github_oauth_states"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    state_token: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    redirect_after: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[str] = mapped_column(String(64), nullable=False)
    used_at: Mapped[str | None] = mapped_column(String(64), nullable=True)


class GitHubConnectionRecord(Base):
    __tablename__ = "github_oauth_connections"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    github_login: Mapped[str | None] = mapped_column(String(160), nullable=True)
    github_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    encrypted_access_token: Mapped[str] = mapped_column(Text, nullable=False)
    scopes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="connected")
    last_validated_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    last_error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)


class GitHubRepositoryMappingRecord(Base):
    __tablename__ = "github_repository_mappings"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    repo_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    repo_owner: Mapped[str] = mapped_column(String(160), nullable=False)
    repo_name: Mapped[str] = mapped_column(String(200), nullable=False)
    full_name: Mapped[str] = mapped_column(String(360), nullable=False)
    default_branch: Mapped[str] = mapped_column(String(100), nullable=False, default="main")
    webhook_configured: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    html_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_private: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    last_synced_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    last_sync_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    last_sync_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)


class GitHubIssueMappingRecord(Base):
    __tablename__ = "github_issue_mappings"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    requirement_id: Mapped[str] = mapped_column(
        ForeignKey("requirements.id", ondelete="CASCADE"), index=True, nullable=False
    )
    requirement_code: Mapped[str] = mapped_column(String(24), nullable=False)
    repo_full_name: Mapped[str] = mapped_column(String(360), nullable=False)
    github_issue_number: Mapped[int] = mapped_column(Integer, nullable=False)
    github_issue_url: Mapped[str] = mapped_column(String(500), nullable=False)
    issue_title: Mapped[str] = mapped_column(String(360), nullable=False)
    issue_state: Mapped[str] = mapped_column(String(32), nullable=False, default="open")
    dev_status: Mapped[str] = mapped_column(String(32), nullable=False, default="not_started")
    linked_commits_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    linked_prs_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    potential_out_of_scope: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Round 3: traceability + independent functional acceptance (never derived from merge state).
    github_issue_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    issue_body_excerpt: Mapped[str | None] = mapped_column(Text, nullable=True)
    issue_labels_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    issue_assignee: Mapped[str | None] = mapped_column(String(160), nullable=True)
    issue_created_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    issue_updated_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    link_source: Mapped[str] = mapped_column(String(24), nullable=False, default="created")
    mapping_status: Mapped[str] = mapped_column(String(24), nullable=False, default="active")
    mapped_by: Mapped[str | None] = mapped_column(String(200), nullable=True)
    acceptance_status: Mapped[str] = mapped_column(String(24), nullable=False, default="not_tested")
    acceptance_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    accepted_by: Mapped[str | None] = mapped_column(String(200), nullable=True)
    acceptance_updated_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    last_synced_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)


class GitHubWebhookEventRecord(Base):
    __tablename__ = "github_webhook_events"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    delivery_id: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    brief_id: Mapped[str | None] = mapped_column(String(80), index=True, nullable=True)
    event_type: Mapped[str] = mapped_column(String(80), nullable=False)
    repo_full_name: Mapped[str] = mapped_column(String(360), nullable=False)
    requirement_code: Mapped[str | None] = mapped_column(String(24), nullable=True)
    payload_summary: Mapped[str] = mapped_column(Text, nullable=False)
    signature_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    flagged_out_of_scope: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    action: Mapped[str | None] = mapped_column(String(48), nullable=True)
    processing_status: Mapped[str] = mapped_column(String(24), nullable=False, default="processed")
    processing_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)


# --- Phase 3: Verifiable Agreement ("Notarized Brief"), Acceptance Tests, Scope Creep Radar ---


class ApprovedBriefVersionRecord(Base):
    __tablename__ = "approved_brief_versions"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    canonical_snapshot_json: Mapped[dict] = mapped_column(JSON, nullable=False)
    sha256_hash: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending_signatures")
    freelancer_approved_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    client_approved_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    change_summary: Mapped[str] = mapped_column(Text, nullable=False, default="Initial agreement snapshot")
    last_verified_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)

    approvals: Mapped[list["ApprovalRecord"]] = relationship(
        back_populates="version", cascade="all, delete-orphan"
    )


class ApprovalRecord(Base):
    __tablename__ = "agreement_approvals"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    version_id: Mapped[str] = mapped_column(
        ForeignKey("approved_brief_versions.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(String(120), nullable=False)
    user_role: Mapped[str] = mapped_column(String(32), nullable=False)
    actor_name: Mapped[str] = mapped_column(String(200), nullable=False)
    approval_status: Mapped[str] = mapped_column(String(32), nullable=False, default="approved")
    document_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    ip_address: Mapped[str | None] = mapped_column(String(80), nullable=True)
    approved_at: Mapped[str] = mapped_column(String(64), nullable=False)

    version: Mapped[ApprovedBriefVersionRecord] = relationship(back_populates="approvals")


class AcceptanceTestRecord(Base):
    __tablename__ = "acceptance_tests"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    requirement_id: Mapped[str] = mapped_column(
        ForeignKey("requirements.id", ondelete="CASCADE"), index=True, nullable=False
    )
    requirement_code: Mapped[str] = mapped_column(String(24), nullable=False)
    requirement_title: Mapped[str] = mapped_column(String(300), nullable=False)
    given_clause: Mapped[str] = mapped_column(Text, nullable=False)
    when_clause: Mapped[str] = mapped_column(Text, nullable=False)
    then_clause: Mapped[str] = mapped_column(Text, nullable=False)
    test_status: Mapped[str] = mapped_column(String(32), nullable=False, default="ready")
    clarification_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)


class ChangeRequestRecord(Base):
    __tablename__ = "scope_change_requests"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    request_text: Mapped[str] = mapped_column(Text, nullable=False)
    classification: Mapped[str] = mapped_column(String(32), nullable=False)
    matched_requirement_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    matched_requirement_code: Mapped[str | None] = mapped_column(String(24), nullable=True)
    agreement_evidence: Mapped[str | None] = mapped_column(Text, nullable=True)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    confidence: Mapped[str] = mapped_column(String(20), nullable=False, default="medium")
    estimated_additional_hours: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    estimated_additional_cost: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    currency_code: Mapped[str] = mapped_column(String(12), nullable=False, default="INR")
    deadline_impact: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    dependencies_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    risks_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    assumptions_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="proposed")
    freelancer_decision: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    client_decision: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    resulting_version_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)
    # --- Scope Creep Radar v2 (added via safe ALTER TABLE ADD COLUMN migrations) ---
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="manual")
    source_ref: Mapped[str | None] = mapped_column(String(240), nullable=True)
    dedupe_key: Mapped[str | None] = mapped_column(String(160), index=True, nullable=True)
    related_requirement_codes_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    evidence_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    clarification_questions_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    reference_version_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reference_basis: Mapped[str | None] = mapped_column(String(40), nullable=True)
    estimate_basis: Mapped[str | None] = mapped_column(Text, nullable=True)
    freelancer_response: Mapped[str | None] = mapped_column(Text, nullable=True)
    client_response: Mapped[str | None] = mapped_column(Text, nullable=True)
    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    # Round 3: intake metadata, preserved original analysis, editable impact proposal.
    priority: Mapped[str] = mapped_column(String(16), nullable=False, default="medium")
    category: Mapped[str] = mapped_column(String(40), nullable=False, default="feature")
    submitted_by_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    submitted_by_role: Mapped[str] = mapped_column(String(24), nullable=False, default="freelancer")
    related_requirement_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    attachment_name: Mapped[str | None] = mapped_column(String(240), nullable=True)
    attachment_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    reference_version_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    reference_version_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    original_analysis_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    impact_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    proposal_edited_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    estimate_low_hours: Mapped[float | None] = mapped_column(Float, nullable=True)
    estimate_high_hours: Mapped[float | None] = mapped_column(Float, nullable=True)
    missing_information_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    source_meeting_item_id: Mapped[str | None] = mapped_column(String(80), index=True, nullable=True)
    # Earlier analyses replaced by a re-analysis (e.g. after the client answered a clarification). Append-only.
    analysis_history_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)

    events: Mapped[list["ScopeChangeEventRecord"]] = relationship(
        back_populates="change_request",
        cascade="all, delete-orphan",
        order_by="ScopeChangeEventRecord.created_at",
    )


class ScopeChangeEventRecord(Base):
    """Append-only decision / version history for a Scope Creep Radar change request."""

    __tablename__ = "scope_change_events"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    change_request_id: Mapped[str] = mapped_column(
        ForeignKey("scope_change_requests.id", ondelete="CASCADE"), index=True, nullable=False
    )
    brief_id: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    event_type: Mapped[str] = mapped_column(String(48), nullable=False)
    actor_role: Mapped[str] = mapped_column(String(24), nullable=False)
    actor_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    from_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    to_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    snapshot_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)

    change_request: Mapped[ChangeRequestRecord] = relationship(back_populates="events")


class EmailOtpChallengeRecord(Base):
    """
    One-time email verification codes (password reset + client portal email verification).
    Codes are never stored in plaintext: only an HMAC-SHA256 of (per-record salt + code) keyed with a
    server-side pepper is persisted.
    """

    __tablename__ = "email_otp_challenges"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    purpose: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    subject_key: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    otp_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    salt: Mapped[str] = mapped_column(String(64), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[str] = mapped_column(String(64), nullable=False)
    consumed_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    invalidated_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    delivered: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)


# --- Phase 4: Live Meeting Copilot & Jira Integration Models ---


class MeetingTranscriptRecord(Base):
    __tablename__ = "meeting_transcripts"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    meeting_id: Mapped[str] = mapped_column(
        ForeignKey("meetings.id", ondelete="CASCADE"), index=True, nullable=False
    )
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    source_type: Mapped[str] = mapped_column(String(48), nullable=False, default="uploaded_transcript")
    consent_obtained: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    consent_note: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    raw_transcript: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    # Round 3: processing lifecycle + source metadata (audio bytes are never stored).
    processing_status: Mapped[str] = mapped_column(String(24), nullable=False, default="ready_for_review")
    language: Mapped[str | None] = mapped_column(String(16), nullable=True)
    original_filename: Mapped[str | None] = mapped_column(String(240), nullable=True)
    file_mime: Mapped[str | None] = mapped_column(String(80), nullable=True)
    file_size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    content_sha256: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    transcription_provider: Mapped[str | None] = mapped_column(String(40), nullable=True)
    analysis_provider: Mapped[str | None] = mapped_column(String(40), nullable=True)
    has_timestamps: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    has_speakers: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    attempt_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # Provenance of transcripts imported from an external provider (e.g. Google Meet REST API). NULL otherwise.
    external_provider: Mapped[str | None] = mapped_column(String(40), nullable=True)
    external_ref: Mapped[str | None] = mapped_column(String(255), index=True, nullable=True)
    external_parent_ref: Mapped[str | None] = mapped_column(String(255), nullable=True)
    clarified_question_ids_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    unresolved_question_ids_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    new_questions_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    action_items_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)

    segments: Mapped[list["TranscriptSegmentRecord"]] = relationship(
        back_populates="transcript", cascade="all, delete-orphan", order_by="TranscriptSegmentRecord.position"
    )
    suggestions: Mapped[list["MeetingSuggestionRecord"]] = relationship(
        back_populates="transcript", cascade="all, delete-orphan"
    )


class TranscriptSegmentRecord(Base):
    __tablename__ = "transcript_segments"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    transcript_id: Mapped[str] = mapped_column(
        ForeignKey("meeting_transcripts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    meeting_id: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    timestamp_label: Mapped[str] = mapped_column(String(32), nullable=False, default="00:00")
    speaker: Mapped[str | None] = mapped_column(String(120), nullable=True)
    # False when the source transcript had no timestamp for this line (timestamp_label is then empty).
    has_timestamp: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    start_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    text: Mapped[str] = mapped_column(Text, nullable=False)

    transcript: Mapped[MeetingTranscriptRecord] = relationship(back_populates="segments")


class MeetingSuggestionRecord(Base):
    __tablename__ = "meeting_suggestions"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    transcript_id: Mapped[str] = mapped_column(
        ForeignKey("meeting_transcripts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    meeting_id: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    suggestion_type: Mapped[str] = mapped_column(String(48), nullable=False)
    classification: Mapped[str] = mapped_column(String(32), nullable=False, default="discussed")
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    detail: Mapped[str] = mapped_column(Text, nullable=False)
    timestamp_label: Mapped[str] = mapped_column(String(32), nullable=False, default="00:00")
    speaker: Mapped[str | None] = mapped_column(String(120), nullable=True)
    transcript_quote: Mapped[str] = mapped_column(Text, nullable=False, default="")
    linked_requirement_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    linked_requirement_code: Mapped[str | None] = mapped_column(String(24), nullable=True)
    review_status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    edited_detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # Round 3: structured extraction + evidence + human review trail.
    segment_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    has_timestamp: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    confidence: Mapped[str | None] = mapped_column(String(16), nullable=True)
    extraction_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    extraction_source: Mapped[str | None] = mapped_column(String(16), nullable=True)
    item_owner: Mapped[str | None] = mapped_column(String(160), nullable=True)
    due_date_text: Mapped[str | None] = mapped_column(String(120), nullable=True)
    priority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    requirement_category: Mapped[str | None] = mapped_column(String(32), nullable=True)
    confirmation_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by: Mapped[str | None] = mapped_column(String(200), nullable=True)
    evidence_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    change_request_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    proposed_scenario_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    transcript: Mapped[MeetingTranscriptRecord] = relationship(back_populates="suggestions")


class JiraOAuthStateRecord(Base):
    __tablename__ = "jira_oauth_states"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    state_token: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    redirect_after: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[str] = mapped_column(String(64), nullable=False)
    used_at: Mapped[str | None] = mapped_column(String(64), nullable=True)


class JiraConnectionRecord(Base):
    __tablename__ = "jira_oauth_connections"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    cloud_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    site_url: Mapped[str | None] = mapped_column(String(300), nullable=True)
    site_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    account_email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    encrypted_access_token: Mapped[str] = mapped_column(Text, nullable=False)
    encrypted_refresh_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    token_expires_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    scopes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="connected")
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)


class JiraProjectMappingRecord(Base):
    __tablename__ = "jira_project_mappings"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    freelancer_id: Mapped[str] = mapped_column(
        ForeignKey("freelancers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    cloud_id: Mapped[str] = mapped_column(String(120), nullable=False)
    project_id: Mapped[str] = mapped_column(String(80), nullable=False)
    project_key: Mapped[str] = mapped_column(String(40), nullable=False)
    project_name: Mapped[str] = mapped_column(String(200), nullable=False)
    epic_issue_key: Mapped[str | None] = mapped_column(String(64), nullable=True)
    epic_issue_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)


class JiraIssueMappingRecord(Base):
    __tablename__ = "jira_issue_mappings"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    requirement_id: Mapped[str | None] = mapped_column(
        ForeignKey("requirements.id", ondelete="SET NULL"), index=True, nullable=True
    )
    requirement_code: Mapped[str] = mapped_column(String(24), nullable=False)
    jira_issue_id: Mapped[str] = mapped_column(String(80), nullable=False)
    jira_issue_key: Mapped[str] = mapped_column(String(64), nullable=False)
    jira_issue_url: Mapped[str] = mapped_column(String(500), nullable=False)
    issue_type: Mapped[str] = mapped_column(String(32), nullable=False, default="Story")
    summary: Mapped[str] = mapped_column(String(360), nullable=False)
    status_name: Mapped[str] = mapped_column(String(64), nullable=False, default="To Do")
    estimated_hours: Mapped[float | None] = mapped_column(Float, nullable=True)
    potential_out_of_scope: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    last_synced_at: Mapped[str] = mapped_column(String(64), nullable=False)


class JiraWebhookEventRecord(Base):
    __tablename__ = "jira_webhook_events"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    delivery_key: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    brief_id: Mapped[str | None] = mapped_column(String(80), index=True, nullable=True)
    webhook_event: Mapped[str] = mapped_column(String(100), nullable=False)
    issue_key: Mapped[str | None] = mapped_column(String(64), nullable=True)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    flagged_out_of_scope: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)


# ─────────────────────────── Round 3: GitHub traceability ───────────────────────────


class GitHubWorkItemLinkRecord(Base):
    """A pull request or commit associated with an approved requirement (one row per relationship)."""

    __tablename__ = "github_work_links"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    requirement_id: Mapped[str | None] = mapped_column(String(80), index=True, nullable=True)
    requirement_code: Mapped[str | None] = mapped_column(String(24), nullable=True)
    repo_full_name: Mapped[str] = mapped_column(String(360), nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)  # pull_request | commit
    external_id: Mapped[str] = mapped_column(String(80), nullable=False)  # PR number or commit SHA
    title: Mapped[str] = mapped_column(String(400), nullable=False, default="")
    url: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    state: Mapped[str] = mapped_column(String(24), nullable=False, default="open")
    is_draft: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    merged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    merged_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    review_state: Mapped[str | None] = mapped_column(String(32), nullable=True)
    author: Mapped[str | None] = mapped_column(String(160), nullable=True)
    head_branch: Mapped[str | None] = mapped_column(String(255), nullable=True)
    link_source: Mapped[str] = mapped_column(String(24), nullable=False, default="reference")
    link_status: Mapped[str] = mapped_column(String(24), nullable=False, default="linked")
    linked_by: Mapped[str | None] = mapped_column(String(200), nullable=True)
    source_updated_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)


class GitHubTraceEventRecord(Base):
    """Append-only history of mapping, development-status and acceptance-status changes."""

    __tablename__ = "github_trace_events"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    requirement_id: Mapped[str | None] = mapped_column(String(80), index=True, nullable=True)
    mapping_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    from_value: Mapped[str | None] = mapped_column(String(200), nullable=True)
    to_value: Mapped[str | None] = mapped_column(String(200), nullable=True)
    actor: Mapped[str | None] = mapped_column(String(200), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)


class GitHubSyncRunRecord(Base):
    __tablename__ = "github_sync_runs"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    brief_id: Mapped[str] = mapped_column(
        ForeignKey("briefs.id", ondelete="CASCADE"), index=True, nullable=False
    )
    repo_full_name: Mapped[str] = mapped_column(String(360), nullable=False)
    trigger: Mapped[str] = mapped_column(String(16), nullable=False, default="manual")
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="running")
    issues_seen: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    pulls_seen: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    commits_seen: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    links_created: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    rate_limit_remaining: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rate_limit_reset_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[str] = mapped_column(String(64), nullable=False)
    finished_at: Mapped[str | None] = mapped_column(String(64), nullable=True)


# ─────────────────────────── Round 3: meeting review trail ───────────────────────────


class MeetingItemEventRecord(Base):
    """Version history for an extracted meeting item: every edit/review action, with before/after."""

    __tablename__ = "meeting_item_events"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    suggestion_id: Mapped[str] = mapped_column(
        ForeignKey("meeting_suggestions.id", ondelete="CASCADE"), index=True, nullable=False
    )
    brief_id: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    action: Mapped[str] = mapped_column(String(40), nullable=False)
    actor: Mapped[str | None] = mapped_column(String(200), nullable=True)
    from_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    to_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    before_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    after_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)

