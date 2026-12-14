from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


VerificationStatus = Literal["confirmed", "unclear", "missing", "unverified", "needs_review"]
EvidenceVerification = Literal["verified", "partial", "unverified"]
ImpactLevel = Literal["high", "medium", "low"]
BriefStatus = Literal["ready", "in_review", "needs_clarification", "draft"]
ScopeBucket = Literal["must_have", "should_have", "could_have", "needs_clarification"]
RequirementCategory = Literal["confirmed", "unclear", "missing"]
RequirementOrigin = Literal["client_stated", "ai_inferred", "user_edited"]
RiskKind = Literal["contradiction", "scope_risk", "technical_dependency"]
DecisionUrgency = Literal["immediate", "before_build", "later"]
DecisionStatus = Literal["open", "answered", "deferred"]
QuestionStatus = Literal["pending", "sent", "answered"]
ScenarioStatus = Literal["proposed", "accepted", "rejected"]
AnalysisMode = Literal["demo", "gemini"]
EvidenceSource = Literal["original_request", "client_questionnaire", "manual", "meeting"]

InvitationStatus = Literal["pending", "used", "revoked", "expired"]
DeveloperReviewStatus = Literal["pending_review", "approved", "changes_requested"]
QuestionnaireCategory = Literal[
    "objectives",
    "design",
    "functionality",
    "authentication",
    "payments",
    "integrations",
    "delivery",
    "content",
    "budget",
    "project_specific",
]
QuestionType = Literal["single_select", "multi_select", "text"]
FeaturePriorityChoice = Literal[
    "must_have",
    "should_have",
    "could_have",
    "not_needed",
    "need_more_info",
]
BudgetFlexibility = Literal["strict", "somewhat_flexible", "flexible", "not_sure"]
PhasingWillingness = Literal["yes", "open_to_it", "no", "not_sure"]


class EvidenceSpanSchema(CamelModel):
    id: str
    requirement_id: str
    requirement_title: str
    quote: str
    start_index: Optional[int] = None
    end_index: Optional[int] = None
    verification_status: EvidenceVerification
    evidence_source: EvidenceSource = "original_request"
    note: Optional[str] = None


class RequirementVerificationDetailSchema(CamelModel):
    quote_verified: bool = False
    semantic_support: Literal["strong", "partial", "weak", "none"] = "none"
    fabricated_specifics_flagged: list[str] = Field(default_factory=list)
    downgraded_from_confirmed: bool = False
    verification_note: Optional[str] = None
    origin_type: Literal["client_fact", "ai_suggestion", "manual"] = "client_fact"


class BriefVerificationSummarySchema(CamelModel):
    total_requirements: int = 0
    verified_client_facts: int = 0
    downgraded_claims: int = 0
    flagged_hallucinations: int = 0
    unverified_risks: int = 0
    note: str = "Verification checks verbatim source matching and semantic alignment; no numeric score proves factual correctness."


class RequirementItemSchema(CamelModel):
    id: str
    requirement_code: Optional[str] = None
    title: str
    explanation: str
    category: RequirementCategory
    source_evidence: Optional[str] = None
    evidence_source: EvidenceSource = "original_request"
    verification_status: VerificationStatus
    impact_level: ImpactLevel
    scope_bucket: ScopeBucket
    dependencies: list[str] = Field(default_factory=list)
    origin: RequirementOrigin = "client_stated"
    verification_details: Optional[RequirementVerificationDetailSchema] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    confirmation_history: list[dict] = Field(default_factory=list)


class RiskContradictionSchema(CamelModel):
    id: str
    title: str
    description: str
    kind: RiskKind
    severity: ImpactLevel
    source_evidence_a: Optional[str] = None
    source_evidence_b: Optional[str] = None
    affected_requirements: list[str] = Field(default_factory=list)
    resolved: bool = False


class UnresolvedDecisionSchema(CamelModel):
    id: str
    title: str
    description: str
    impact_level: ImpactLevel
    dependency_count: int = 1
    urgency: DecisionUrgency
    status: DecisionStatus = "open"
    affected_component: str
    recommended_action: str
    resolved_answer: Optional[str] = None


class ClientQuestionSchema(CamelModel):
    id: str
    question: str
    why_it_matters: str
    affected_requirement: str
    priority: ImpactLevel
    suggested_choices: list[str] = Field(default_factory=list)
    status: QuestionStatus = "pending"
    confirmed_answer: Optional[str] = None
    voice_transcript: Optional[str] = None
    source_mode: Literal["manual", "voice_approved"] = "manual"


class ScopeScenarioSchema(CamelModel):
    id: str
    title: str
    original_summary: str
    proposed_change: str
    created_at: str
    status: ScenarioStatus = "proposed"
    added_requirements: list[str] = Field(default_factory=list)
    removed_requirements: list[str] = Field(default_factory=list)
    modified_requirements: list[str] = Field(default_factory=list)
    affected_components: list[str] = Field(default_factory=list)
    dependencies: list[str] = Field(default_factory=list)
    new_decisions_required: list[str] = Field(default_factory=list)
    possible_risks: list[str] = Field(default_factory=list)
    questions_for_client: list[str] = Field(default_factory=list)
    consequence_summary: str
    estimated_debt_delta: int = 0


class FinalBriefContentSchema(CamelModel):
    project_overview: str
    objectives: list[str] = Field(default_factory=list)
    deliverables: list[str] = Field(default_factory=list)
    out_of_scope: list[str] = Field(default_factory=list)
    acceptance_criteria: list[str] = Field(default_factory=list)
    assumptions_and_limitations: list[str] = Field(default_factory=list)
    confirmed_screens: list[str] = Field(default_factory=list)
    confirmed_functionalities: list[str] = Field(default_factory=list)
    modified_requirements: list[str] = Field(default_factory=list)
    rejected_features: list[str] = Field(default_factory=list)
    new_client_requests: list[str] = Field(default_factory=list)
    unresolved_differences: list[str] = Field(default_factory=list)
    client_feedback_summary: Optional[str] = None
    freelancer_approval_status: Optional[str] = None
    blueprint_version: Optional[int] = None
    blueprint_sign_off_status: Optional[str] = None
    applied_client_preferences: list[str] = Field(default_factory=list)


class ProjectBriefSchema(CamelModel):
    id: str
    name: str
    client_id: Optional[str] = None
    client_name: str
    client_email: Optional[str] = None
    created_at: str
    updated_at: str
    status: BriefStatus
    is_demo: bool
    analysis_mode: AnalysisMode
    raw_client_request: str
    project_context: Optional[str] = None
    target_deadline: Optional[str] = None
    budget_range: Optional[str] = None
    requirements: list[RequirementItemSchema] = Field(default_factory=list)
    risks: list[RiskContradictionSchema] = Field(default_factory=list)
    evidence: list[EvidenceSpanSchema] = Field(default_factory=list)
    decisions: list[UnresolvedDecisionSchema] = Field(default_factory=list)
    questions: list[ClientQuestionSchema] = Field(default_factory=list)
    scenarios: list[ScopeScenarioSchema] = Field(default_factory=list)
    final_brief: FinalBriefContentSchema
    verification_summary: Optional[BriefVerificationSummarySchema] = None


# Request payloads
class AnalyzeBriefRequest(CamelModel):
    name: str = Field(min_length=2, max_length=200)
    client_name: str = Field(min_length=2, max_length=200)
    client_email: Optional[str] = Field(default=None, max_length=200)
    client_id: Optional[str] = Field(default=None, max_length=80)
    raw_client_request: str = Field(min_length=20, max_length=50000)
    project_context: Optional[str] = None
    target_deadline: Optional[str] = None
    budget_range: Optional[str] = None
    mode: Literal["auto", "demo", "gemini"] = "auto"


class UpdateBriefMetaRequest(CamelModel):
    name: Optional[str] = None
    client_name: Optional[str] = None
    status: Optional[BriefStatus] = None
    project_context: Optional[str] = None
    target_deadline: Optional[str] = None
    budget_range: Optional[str] = None


class CreateRequirementRequest(CamelModel):
    title: str = Field(min_length=2)
    explanation: str = Field(min_length=2)
    category: RequirementCategory = "unclear"
    source_evidence: Optional[str] = None
    impact_level: ImpactLevel = "medium"
    scope_bucket: ScopeBucket = "must_have"
    dependencies: list[str] = Field(default_factory=list)
    origin: RequirementOrigin = "user_edited"


class UpdateRequirementRequest(CamelModel):
    title: Optional[str] = None
    explanation: Optional[str] = None
    category: Optional[RequirementCategory] = None
    source_evidence: Optional[str] = None
    impact_level: Optional[ImpactLevel] = None
    scope_bucket: Optional[ScopeBucket] = None
    dependencies: Optional[list[str]] = None
    origin: Optional[RequirementOrigin] = None


class DecisionResolveRequest(CamelModel):
    answer: Optional[str] = None


class CreateQuestionRequest(CamelModel):
    question: str = Field(min_length=5)
    why_it_matters: str = "Clarifies scope before implementation."
    affected_requirement: str = "General Project Scope"
    priority: ImpactLevel = "medium"
    suggested_choices: list[str] = Field(default_factory=list)
    voice_transcript: Optional[str] = None
    source_mode: Literal["manual", "voice_approved"] = "manual"


class AnswerQuestionRequest(CamelModel):
    answer: str = Field(min_length=1)


class CompareScopeRequest(CamelModel):
    title: str = Field(min_length=2, max_length=200)
    original_summary: str = Field(min_length=5)
    proposed_change: str = Field(min_length=5)
    mode: Literal["auto", "demo", "gemini"] = "auto"


class UpdateScenarioStatusRequest(CamelModel):
    status: ScenarioStatus


class ScoreBreakdownSchema(CamelModel):
    readiness_score: int
    assumption_debt_score: int
    confirmed_count: int
    unclear_count: int
    missing_count: int
    open_decisions_count: int
    high_impact_open_count: int
    unverified_count: int
    unresolved_risks_count: int
    formula_notes: list[str]


class HealthDimensionSchema(CamelModel):
    id: str
    title: str
    score: int
    status: Literal["pass", "warning", "fail"]
    summary: str


class BriefHealthCheckSchema(CamelModel):
    brief_id: str
    overall_health: int
    verdict: Literal["go", "conditional_go", "hold"]
    verdict_label: str
    dimensions: list[HealthDimensionSchema]
    scores: ScoreBreakdownSchema


class BackendHealthResponse(CamelModel):
    connected: bool = True
    gemini_configured: bool
    active_mode: AnalysisMode
    model_name: str
    last_checked_at: str
    message: str


# Structured Gemini Output Schemas (strict JSON schema for LLM)
class GeminiExtractedRequirement(BaseModel):
    title: str
    explanation: str
    category: RequirementCategory
    source_evidence: Optional[str] = None
    impact_level: ImpactLevel
    scope_bucket: ScopeBucket


class GeminiExtractedRisk(BaseModel):
    title: str
    description: str
    kind: RiskKind
    severity: ImpactLevel
    source_evidence_a: Optional[str] = None
    source_evidence_b: Optional[str] = None


class GeminiExtractedDecision(BaseModel):
    title: str
    description: str
    impact_level: ImpactLevel
    dependency_count: int = 1
    urgency: DecisionUrgency
    affected_component: str
    recommended_action: str


class GeminiExtractedQuestion(BaseModel):
    question: str
    why_it_matters: str
    affected_requirement: str
    priority: ImpactLevel
    suggested_choices: list[str] = Field(default_factory=list)


class GeminiExtractionOutput(BaseModel):
    requirements: list[GeminiExtractedRequirement]
    risks: list[GeminiExtractedRisk] = Field(default_factory=list)
    decisions: list[GeminiExtractedDecision] = Field(default_factory=list)
    questions: list[GeminiExtractedQuestion] = Field(default_factory=list)
    project_overview: str
    objectives: list[str] = Field(default_factory=list)
    deliverables: list[str] = Field(default_factory=list)
    out_of_scope: list[str] = Field(default_factory=list)
    acceptance_criteria: list[str] = Field(default_factory=list)
    assumptions_and_limitations: list[str] = Field(default_factory=list)


class GeminiScopeComparisonOutput(BaseModel):
    added_requirements: list[str] = Field(default_factory=list)
    removed_requirements: list[str] = Field(default_factory=list)
    modified_requirements: list[str] = Field(default_factory=list)
    affected_components: list[str] = Field(default_factory=list)
    dependencies: list[str] = Field(default_factory=list)
    new_decisions_required: list[str] = Field(default_factory=list)
    possible_risks: list[str] = Field(default_factory=list)
    questions_for_client: list[str] = Field(default_factory=list)
    consequence_summary: str
    estimated_debt_delta: int = 0


# --- Client Clarification Portal Schemas ---
class QuestionOptionSchema(CamelModel):
    id: str
    label: str
    value: str
    is_special: bool = False


class QuestionnaireQuestionSchema(CamelModel):
    id: str
    category: QuestionnaireCategory
    question_type: QuestionType
    prompt: str
    helper_text: Optional[str] = None
    required: bool = True
    linked_requirement_id: Optional[str] = None
    options: list[QuestionOptionSchema] = Field(default_factory=list)


class FeaturePrioritySchema(CamelModel):
    id: str
    requirement_id: Optional[str] = None
    feature_title: str
    feature_description: str
    suggested_priority: FeaturePriorityChoice = "should_have"
    client_priority: Optional[FeaturePriorityChoice] = None
    client_note: Optional[str] = None
    origin: Literal["extracted", "ai_suggested", "client_added"] = "extracted"


class ClientQuestionResponseSchema(CamelModel):
    question_id: str
    selected_options: list[str] = Field(default_factory=list)
    other_text: Optional[str] = None
    text_answer: Optional[str] = None
    answered_at: Optional[str] = None
    input_mode: Literal["text", "voice", "mixed"] = "text"
    detected_language: Optional[str] = None
    preferred_language: Optional[str] = None
    original_transcript: Optional[str] = None
    english_translation: Optional[str] = None
    transcript_confidence: Optional[Literal["clear", "unclear"]] = None
    voice_extracted_requirement: Optional[str] = None
    user_edited_transcript: bool = False


class BudgetPreferenceSchema(CamelModel):
    approximate_budget: str
    budget_flexibility: BudgetFlexibility
    preferred_timeline: str
    willing_to_phase: PhasingWillingness
    essential_over_optional: PhasingWillingness
    additional_notes: Optional[str] = None
    mismatch_warnings: list[str] = Field(default_factory=list)
    updated_at: Optional[str] = None


class InvitationAuditLogSchema(CamelModel):
    id: str
    event_type: str
    actor: str
    detail: str
    created_at: str


class ClientInvitationSummarySchema(CamelModel):
    id: str
    brief_id: str
    client_name: str
    client_email: Optional[str] = None
    token_prefix: str
    require_email_otp: bool
    otp_verified: bool
    status: InvitationStatus
    developer_review_status: DeveloperReviewStatus
    created_at: str
    expires_at: str
    submitted_at: Optional[str] = None
    revoked_at: Optional[str] = None
    reviewed_at: Optional[str] = None
    project_summary_for_client: str
    total_questions: int
    answered_questions: int
    completion_percent: int
    questions: list[QuestionnaireQuestionSchema] = Field(default_factory=list)
    responses: list[ClientQuestionResponseSchema] = Field(default_factory=list)
    feature_priorities: list[FeaturePrioritySchema] = Field(default_factory=list)
    budget_preference: Optional[BudgetPreferenceSchema] = None
    audit_logs: list[InvitationAuditLogSchema] = Field(default_factory=list)
    include_blueprint: bool = True
    blueprint_id: Optional[str] = None
    preferred_language: Literal["en", "hi", "mr"] = "en"
    conversational_mode: bool = False


class CreateInvitationRequest(CamelModel):
    client_email: Optional[str] = None
    expires_in_days: int = Field(default=14, ge=1, le=90)
    require_email_otp: bool = False
    include_blueprint: bool = True
    mode: Literal["auto", "demo", "gemini"] = "auto"


class CreateInvitationResponse(CamelModel):
    invitation: ClientInvitationSummarySchema
    invitation_token: str
    access_code: str
    portal_path: str


class ClientPortalMetadataResponse(CamelModel):
    project_name: str
    client_name: str
    status: InvitationStatus
    require_email_otp: bool
    otp_verified: bool
    masked_email: Optional[str] = None
    expires_at: str
    project_summary_for_client: str
    include_blueprint: bool = True


class VerifyAccessRequest(CamelModel):
    access_code: str = Field(min_length=4, max_length=16)
    otp_code: Optional[str] = None


class RequestOtpResponse(CamelModel):
    sent: bool
    delivery_mode: Literal["email", "simulated", "none"]
    message: str
    masked_email: Optional[str] = None
    resend_available_in_seconds: int = 0
    otp_expires_in_seconds: int = 600
    # DEVELOPMENT ONLY preview (APP_ENV=development + DEV_OTP_PREVIEW=true + SMTP not configured).
    simulated_otp_preview: Optional[str] = None


class ClientPortalQuestionnairePayload(CamelModel):
    project_name: str
    client_name: str
    project_summary: str
    expires_at: str
    submitted_at: Optional[str] = None
    status: InvitationStatus
    questions: list[QuestionnaireQuestionSchema]
    feature_priorities: list[FeaturePrioritySchema]
    existing_responses: list[ClientQuestionResponseSchema] = Field(default_factory=list)
    existing_budget_preference: Optional[BudgetPreferenceSchema] = None
    preferred_language: Literal["en", "hi", "mr"] = "en"
    conversational_mode: bool = False
    returning_client_memories: list["BriefMemoryApplicationSchema"] = Field(default_factory=list)
    scheduled_meetings: list["MeetingSchema"] = Field(default_factory=list)


class AdditionalFeatureInput(CamelModel):
    feature_title: str = Field(min_length=2, max_length=200)
    feature_description: str = ""
    client_priority: FeaturePriorityChoice = "should_have"
    client_note: Optional[str] = None


class ClientFeaturePrioritySubmission(CamelModel):
    id: str
    client_priority: FeaturePriorityChoice
    client_note: Optional[str] = None


class ClientPortalDraftSaveRequest(CamelModel):
    access_code: str = Field(min_length=4, max_length=16)
    otp_code: Optional[str] = None
    responses: list[ClientQuestionResponseSchema] = Field(default_factory=list)
    feature_priorities: list[ClientFeaturePrioritySubmission] = Field(default_factory=list)
    budget_preference: Optional[BudgetPreferenceSchema] = None
    preferred_language: Literal["en", "hi", "mr"] = "en"
    conversational_mode: bool = False


class ClientPortalDraftSaveResponse(CamelModel):
    saved: bool
    saved_at: str
    answered_questions: int


class ClientPortalSubmitRequest(CamelModel):
    access_code: str = Field(min_length=4, max_length=16)
    otp_code: Optional[str] = None
    responses: list[ClientQuestionResponseSchema]
    feature_priorities: list[ClientFeaturePrioritySubmission]
    additional_features: list[AdditionalFeatureInput] = Field(default_factory=list)
    budget_preference: BudgetPreferenceSchema
    blueprint_feedback: list["ClientBlueprintFeedbackItemInput"] = Field(default_factory=list)
    memory_decisions: list["MemoryApplicationDecisionRequest"] = Field(default_factory=list)
    preferred_language: Literal["en", "hi", "mr"] = "en"
    conversational_mode: bool = False
    mode: Literal["auto", "demo", "gemini"] = "auto"


class ClientPortalSubmitResponse(CamelModel):
    submitted: bool
    submitted_at: str
    project_name: str
    answered_questions: int
    mismatch_warnings: list[str] = Field(default_factory=list)
    message: str


class DeveloperReviewRequest(CamelModel):
    review_status: DeveloperReviewStatus
    approve_updates: bool = True


# Gemini structured output for questionnaire & reanalysis
class GeminiQuestionnaireOption(BaseModel):
    label: str
    is_special: bool = False


class GeminiQuestionnaireQuestion(BaseModel):
    category: QuestionnaireCategory
    question_type: QuestionType
    prompt: str
    helper_text: Optional[str] = None
    linked_requirement_title: Optional[str] = None
    options: list[GeminiQuestionnaireOption] = Field(default_factory=list)


class GeminiSuggestedFeature(BaseModel):
    feature_title: str
    feature_description: str
    suggested_priority: FeaturePriorityChoice = "should_have"


class GeminiQuestionnaireOutput(BaseModel):
    project_summary_for_client: str
    questions: list[GeminiQuestionnaireQuestion]
    suggested_features: list[GeminiSuggestedFeature] = Field(default_factory=list)


class GeminiReanalysisOutput(BaseModel):
    updated_requirements: list[GeminiExtractedRequirement]
    new_contradictions_or_risks: list[GeminiExtractedRisk] = Field(default_factory=list)
    follow_up_questions: list[GeminiExtractedQuestion] = Field(default_factory=list)
    budget_mismatch_warnings: list[str] = Field(default_factory=list)
    updated_overview: str
    updated_objectives: list[str] = Field(default_factory=list)
    updated_deliverables: list[str] = Field(default_factory=list)
    updated_out_of_scope: list[str] = Field(default_factory=list)
    updated_acceptance_criteria: list[str] = Field(default_factory=list)
    updated_assumptions: list[str] = Field(default_factory=list)


# --- Freelancer Auth & Profile Schemas ---
class FreelancerSchema(CamelModel):
    id: str
    email: str
    full_name: str
    is_active: bool
    created_at: str
    last_login_at: Optional[str] = None


class FreelancerProfileSchema(CamelModel):
    id: str
    freelancer_id: str
    full_name: str
    photo_url: Optional[str] = None
    professional_title: str = ""
    bio: str = ""
    skills: list[str] = Field(default_factory=list)
    studio_name: str = ""
    portfolio_url: Optional[str] = None
    contact_info: Optional[str] = None
    preferred_analysis_mode: Literal["auto", "demo", "gemini"] = "auto"
    strict_evidence_check: bool = True
    hourly_rate: float = 1000.0
    currency_code: str = "INR"
    onboarding_completed: bool = False
    onboarding_completed_at: Optional[str] = None
    updated_at: str


class AuthStateResponse(CamelModel):
    authenticated: bool
    freelancer: FreelancerSchema
    profile: FreelancerProfileSchema
    csrf_token: str
    session_expires_at: str


class RegisterRequest(CamelModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: str = Field(min_length=5, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)
    studio_name: Optional[str] = Field(default="", max_length=200)


class LoginRequest(CamelModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=128)
    remember_me: bool = False


class ForgotPasswordRequest(CamelModel):
    email: str = Field(min_length=3, max_length=200)


class ForgotPasswordResponse(CamelModel):
    accepted: bool
    message: str
    # Seconds until another code may be requested / how long a code stays valid (same for every email,
    # whether or not an account exists, so the response cannot be used to enumerate accounts).
    resend_available_in_seconds: int = 60
    otp_expires_in_seconds: int = 600
    # DEVELOPMENT ONLY (APP_ENV=development and DEV_OTP_PREVIEW=true and no SMTP). Never set in production.
    dev_otp_preview: Optional[str] = None


class VerifyResetOtpRequest(CamelModel):
    email: str = Field(min_length=3, max_length=200)
    otp: str = Field(min_length=6, max_length=12)


class VerifyResetOtpResponse(CamelModel):
    verified: bool
    reset_token: str
    expires_in_seconds: int


class ResetPasswordRequest(CamelModel):
    token: str = Field(min_length=10, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)


class UpdateProfileRequest(CamelModel):
    full_name: str = Field(min_length=2, max_length=150)
    photo_url: Optional[str] = Field(default=None, max_length=2_000_000)
    professional_title: str = Field(default="", max_length=160)
    bio: str = Field(default="", max_length=3000)
    skills: list[str] = Field(default_factory=list)
    studio_name: str = Field(default="", max_length=200)
    portfolio_url: Optional[str] = Field(default=None, max_length=500)
    contact_info: Optional[str] = Field(default=None, max_length=300)
    preferred_analysis_mode: Literal["auto", "demo", "gemini"] = "auto"
    strict_evidence_check: bool = True
    hourly_rate: Optional[float] = Field(default=None, ge=1, le=1_000_000)
    currency_code: Optional[str] = Field(default=None, min_length=2, max_length=12)


class UpdateOnboardingStatusRequest(CamelModel):
    completed: bool


class ChangePasswordRequest(CamelModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)


class SessionSummarySchema(CamelModel):
    id: str
    created_at: str
    last_active_at: str
    expires_at: str
    remember_me: bool
    user_agent: Optional[str] = None
    ip_address: Optional[str] = None
    is_current: bool = False


# --- Clarity Loop — Intelligent Requirement Resolution Schemas ---
ClarityStatus = Literal[
    "confirmed",
    "clarified",
    "partially_clarified",
    "still_unclear",
    "conflicting",
    "awaiting_response",
]
ClarityReviewStatus = Literal[
    "pending",
    "approved",
    "clarification_requested",
    "manually_resolved",
]


class ClarityEvidenceItemSchema(CamelModel):
    source_type: Literal["original_request", "client_response", "freelancer_resolution"]
    quote: str
    verified: bool
    recorded_at: str
    note: Optional[str] = None


class ClarityRevisionSchema(CamelModel):
    id: str
    actor: str
    action: str
    from_status: Optional[ClarityStatus] = None
    to_status: ClarityStatus
    client_question: Optional[str] = None
    client_answer: Optional[str] = None
    explanation: str
    follow_up_question: Optional[str] = None
    evidence_snapshot: list[ClarityEvidenceItemSchema] = Field(default_factory=list)
    created_at: str


class RequirementClarificationSchema(CamelModel):
    id: str
    brief_id: str
    requirement_id: str
    requirement_title: str
    original_requirement_text: str
    original_source: str
    current_status: ClarityStatus
    previous_status: Optional[ClarityStatus] = None
    client_question: Optional[str] = None
    client_answer: Optional[str] = None
    remaining_information_needed: Optional[str] = None
    resolution_explanation: str
    supporting_evidence: list[ClarityEvidenceItemSchema] = Field(default_factory=list)
    follow_up_question: Optional[str] = None
    follow_up_why: Optional[str] = None
    follow_up_choices: list[str] = Field(default_factory=list)
    asked_questions_history: list[str] = Field(default_factory=list)
    manual_review_flagged: bool = False
    freelancer_review_status: ClarityReviewStatus = "pending"
    freelancer_review_note: Optional[str] = None
    updated_at: str
    revisions: list[ClarityRevisionSchema] = Field(default_factory=list)


class ClarityLoopSummarySchema(CamelModel):
    total_requirements: int
    resolved_requirements: int
    confirmed_count: int
    clarified_count: int
    partially_clarified_count: int
    still_unclear_count: int
    conflicting_count: int
    awaiting_response_count: int
    manual_review_count: int


class ClarityLoopDashboardSchema(CamelModel):
    brief_id: str
    brief_name: str
    client_name: str
    summary: ClarityLoopSummarySchema
    requirements: list[RequirementClarificationSchema] = Field(default_factory=list)


class ClarityEvaluateRequest(CamelModel):
    mode: Literal["auto", "demo", "gemini"] = "auto"


class ClarityReviewRequest(CamelModel):
    action: Literal["approve", "request_clarification", "mark_resolved"]
    reason: Optional[str] = Field(default=None, max_length=2000)
    follow_up_question: Optional[str] = Field(default=None, max_length=1000)
    follow_up_choices: list[str] = Field(default_factory=list)


class GeminiClarityItem(BaseModel):
    requirement_id: str
    evaluated_status: ClarityStatus
    resolution_explanation: str
    remaining_information_needed: Optional[str] = None
    cited_original_quote: Optional[str] = None
    cited_client_quote: Optional[str] = None
    follow_up_question: Optional[str] = None
    follow_up_why: Optional[str] = None
    follow_up_choices: list[str] = Field(default_factory=list)


class GeminiClarityEvaluationOutput(BaseModel):
    evaluations: list[GeminiClarityItem] = Field(default_factory=list)


# --- Visual Product Blueprint & Expectation Match Schemas ---
BlueprintOrigin = Literal[
    "client_stated",
    "freelancer_edited",
    "ai_suggested",
    "client_requested",
]
ExpectationStatus = Literal[
    "confirmed",
    "suggested",
    "modified",
    "rejected",
    "unresolved",
    "requested_addition",
]
BlueprintLayoutType = Literal[
    "landing",
    "catalog",
    "detail",
    "form",
    "booking",
    "checkout",
    "dashboard",
    "workflow",
    "settings",
]
BlueprintElementType = Literal[
    "navigation",
    "hero_banner",
    "search_filter",
    "metric_card",
    "data_card",
    "data_table",
    "form_field",
    "action_button",
    "tab_group",
    "workflow_step",
    "status_banner",
]
BlueprintFeedbackAction = Literal[
    "confirm",
    "modify",
    "reject",
    "remove_element",
    "request_new_screen",
    "request_new_element",
]
FreelancerFeedbackResolution = Literal[
    "pending",
    "accepted",
    "counter_proposed",
    "kept_original",
    "mutually_confirmed",
]


class BlueprintRoleSchema(CamelModel):
    id: str
    name: str
    description: str
    entry_screen_id: str


class BlueprintJourneyStepSchema(CamelModel):
    screen_id: str
    screen_title: str
    action_label: str


class BlueprintJourneySchema(CamelModel):
    id: str
    role_id: str
    title: str
    summary: str
    steps: list[BlueprintJourneyStepSchema] = Field(default_factory=list)


class BlueprintElementSchema(CamelModel):
    id: str
    element_type: BlueprintElementType
    label: str
    description: str
    value_preview: Optional[str] = None
    options: list[str] = Field(default_factory=list)
    target_screen_id: Optional[str] = None
    origin: BlueprintOrigin = "client_stated"
    linked_requirement_id: Optional[str] = None
    source_quote: Optional[str] = None
    confidence_note: Optional[str] = None
    expectation_status: ExpectationStatus = "suggested"
    freelancer_approved: bool = False
    client_confirmed: bool = False


class BlueprintScreenSchema(CamelModel):
    id: str
    position: int = 0
    title: str
    slug: str
    role_ids: list[str] = Field(default_factory=list)
    layout_type: BlueprintLayoutType = "dashboard"
    purpose: str
    origin: BlueprintOrigin = "client_stated"
    linked_requirement_id: Optional[str] = None
    source_quote: Optional[str] = None
    confidence_note: Optional[str] = None
    expectation_status: ExpectationStatus = "suggested"
    freelancer_approved: bool = False
    client_confirmed: bool = False
    elements: list[BlueprintElementSchema] = Field(default_factory=list)
    sample_data: dict = Field(default_factory=dict)


class BlueprintFeedbackSchema(CamelModel):
    id: str
    blueprint_id: str
    invitation_id: Optional[str] = None
    target_type: Literal["screen", "element", "new_screen", "new_element"]
    target_id: Optional[str] = None
    screen_id: Optional[str] = None
    target_title: str
    freelancer_interpretation: str
    client_action: BlueprintFeedbackAction
    client_explanation: Optional[str] = None
    proposed_change: Optional[str] = None
    requested_role_id: Optional[str] = None
    requested_layout_type: Optional[str] = None
    is_draft: bool = True
    freelancer_resolution: FreelancerFeedbackResolution = "pending"
    freelancer_note: Optional[str] = None
    mutually_confirmed: bool = False
    created_at: str
    resolved_at: Optional[str] = None


class BlueprintRevisionSchema(CamelModel):
    id: str
    actor: str
    action: str
    detail: str
    version: int
    snapshot: dict = Field(default_factory=dict)
    created_at: str


class ExpectationMatchSummarySchema(CamelModel):
    total_screens: int
    total_elements: int
    mutually_confirmed_count: int
    client_confirmed_only_count: int
    freelancer_approved_only_count: int
    ai_suggested_count: int
    modified_count: int
    rejected_count: int
    requested_additions_count: int
    unresolved_differences_count: int


class ProductBlueprintSchema(CamelModel):
    id: str
    brief_id: str
    version: int
    generation_mode: Literal["gemini", "deterministic"]
    status: Literal["draft", "in_review", "client_reviewed", "mutually_confirmed", "generation_failed"]
    product_type_label: str
    summary: str
    disclaimer: str = "Interactive scope prototype for expectation alignment — not final UI design or production code."
    user_roles: list[BlueprintRoleSchema] = Field(default_factory=list)
    user_journeys: list[BlueprintJourneySchema] = Field(default_factory=list)
    screens: list[BlueprintScreenSchema] = Field(default_factory=list)
    feedback_items: list[BlueprintFeedbackSchema] = Field(default_factory=list)
    revisions: list[BlueprintRevisionSchema] = Field(default_factory=list)
    match_summary: ExpectationMatchSummarySchema
    last_error: Optional[str] = None
    created_at: str
    updated_at: str
    approved_at: Optional[str] = None


class ClientBlueprintPayloadSchema(CamelModel):
    blueprint_id: str
    project_name: str
    client_name: str
    version: int
    generation_mode: Literal["gemini", "deterministic"]
    product_type_label: str
    summary: str
    disclaimer: str
    user_roles: list[BlueprintRoleSchema] = Field(default_factory=list)
    user_journeys: list[BlueprintJourneySchema] = Field(default_factory=list)
    screens: list[BlueprintScreenSchema] = Field(default_factory=list)
    feedback_items: list[BlueprintFeedbackSchema] = Field(default_factory=list)


class GenerateBlueprintRequest(CamelModel):
    mode: Literal["auto", "demo", "gemini"] = "auto"
    strategy: Literal["incremental", "fresh_unlocked"] = "incremental"


class UpdateBlueprintScreenRequest(CamelModel):
    title: Optional[str] = None
    purpose: Optional[str] = None
    layout_type: Optional[BlueprintLayoutType] = None
    role_ids: Optional[list[str]] = None
    expectation_status: Optional[ExpectationStatus] = None
    freelancer_approved: Optional[bool] = None
    elements: Optional[list[BlueprintElementSchema]] = None
    edit_note: Optional[str] = None


class ResolveBlueprintFeedbackRequest(CamelModel):
    resolution: Literal[
        "accept_client_change",
        "keep_original",
        "counter_propose",
        "mark_mutually_confirmed",
    ]
    note: Optional[str] = Field(default=None, max_length=2000)


class ClientBlueprintFeedbackItemInput(CamelModel):
    target_type: Literal["screen", "element", "new_screen", "new_element"]
    target_id: Optional[str] = None
    screen_id: Optional[str] = None
    target_title: str = Field(min_length=2, max_length=240)
    client_action: BlueprintFeedbackAction
    client_explanation: Optional[str] = Field(default=None, max_length=2000)
    proposed_change: Optional[str] = Field(default=None, max_length=2000)
    requested_role_id: Optional[str] = None
    requested_layout_type: Optional[str] = None


class ClientBlueprintFetchRequest(CamelModel):
    access_code: str = Field(min_length=4, max_length=16)
    otp_code: Optional[str] = None


class ClientBlueprintSaveDraftRequest(CamelModel):
    access_code: str = Field(min_length=4, max_length=16)
    otp_code: Optional[str] = None
    feedback_items: list[ClientBlueprintFeedbackItemInput] = Field(default_factory=list)


# Gemini Structured Blueprint Output
class GeminiBlueprintElement(BaseModel):
    id: str
    element_type: BlueprintElementType
    label: str
    description: str
    value_preview: Optional[str] = None
    options: list[str] = Field(default_factory=list)
    target_screen_slug: Optional[str] = None
    origin: Literal["client_stated", "ai_suggested"] = "ai_suggested"
    linked_requirement_title: Optional[str] = None
    source_quote: Optional[str] = None
    confidence_note: Optional[str] = None


class GeminiBlueprintScreen(BaseModel):
    slug: str
    title: str
    role_ids: list[str] = Field(default_factory=list)
    layout_type: BlueprintLayoutType
    purpose: str
    origin: Literal["client_stated", "ai_suggested"] = "ai_suggested"
    linked_requirement_title: Optional[str] = None
    source_quote: Optional[str] = None
    confidence_note: Optional[str] = None
    elements: list[GeminiBlueprintElement] = Field(default_factory=list)
    sample_items: list[dict] = Field(default_factory=list)


class GeminiBlueprintRole(BaseModel):
    id: str
    name: str
    description: str
    entry_screen_slug: str


class GeminiBlueprintJourney(BaseModel):
    role_id: str
    title: str
    summary: str
    step_screen_slugs: list[str] = Field(default_factory=list)
    step_actions: list[str] = Field(default_factory=list)


class GeminiBlueprintOutput(BaseModel):
    product_type_label: str
    summary: str
    user_roles: list[GeminiBlueprintRole] = Field(default_factory=list)
    user_journeys: list[GeminiBlueprintJourney] = Field(default_factory=list)
    screens: list[GeminiBlueprintScreen] = Field(default_factory=list)


# Voice-First & Multilingual Schemas
SupportedLanguage = Literal["en", "hi", "mr"]
TranscriptConfidence = Literal["clear", "unclear"]


class VoiceQuestionSuggestionSchema(CamelModel):
    id: str
    question: str
    why_it_matters: str
    affected_requirement: str
    priority: ImpactLevel = "medium"
    suggested_choices: list[str] = Field(default_factory=list)
    approved: bool = True


class FreelancerVoiceQuestionsRequest(CamelModel):
    audio_base64: Optional[str] = None
    mime_type: Optional[str] = None
    duration_seconds: Optional[float] = Field(default=None, ge=0, le=120)
    transcript_override: Optional[str] = None
    preferred_language: Literal["en", "hi", "mr", "auto"] = "auto"
    mode: Literal["auto", "demo", "gemini"] = "auto"


class FreelancerVoiceQuestionsResponse(CamelModel):
    original_transcript: str
    english_translation: str
    detected_language: str
    transcript_confidence: TranscriptConfidence
    confidence_reason: Optional[str] = None
    analysis_mode: AnalysisMode
    proposed_questions: list[VoiceQuestionSuggestionSchema] = Field(default_factory=list)


class ApproveVoiceQuestionsRequest(CamelModel):
    voice_transcript: str = Field(min_length=1)
    questions: list[CreateQuestionRequest] = Field(min_length=1)


class ClientVoiceAnswerRequest(CamelModel):
    access_code: str = Field(min_length=4, max_length=16)
    otp_code: Optional[str] = None
    question_id: str
    question_text: str = ""
    question_options: list[str] = Field(default_factory=list)
    audio_base64: Optional[str] = None
    mime_type: Optional[str] = None
    duration_seconds: Optional[float] = Field(default=None, ge=0, le=120)
    transcript_override: Optional[str] = None
    english_translation_override: Optional[str] = None
    preferred_language: Literal["en", "hi", "mr", "auto"] = "en"
    mode: Literal["auto", "demo", "gemini"] = "auto"


class ClientVoiceAnswerResponse(CamelModel):
    question_id: str
    original_transcript: str
    english_translation: str
    detected_language: str
    transcript_confidence: TranscriptConfidence
    confidence_reason: Optional[str] = None
    needs_retry: bool = False
    extracted_requirement: Optional[str] = None
    matched_options: list[str] = Field(default_factory=list)
    analysis_mode: AnalysisMode


class ConversationalNextRequest(CamelModel):
    access_code: str = Field(min_length=4, max_length=16)
    otp_code: Optional[str] = None
    current_question_id: str
    response: ClientQuestionResponseSchema
    preferred_language: SupportedLanguage = "en"
    follow_up_count_for_question: int = Field(default=0, ge=0, le=3)
    mode: Literal["auto", "demo", "gemini"] = "auto"


class ConversationalNextResponse(CamelModel):
    needs_follow_up: bool = False
    follow_up_question: Optional[str] = None
    follow_up_why: Optional[str] = None
    follow_up_choices: list[str] = Field(default_factory=list)
    resolution_status: Literal["resolved", "needs_follow_up", "unclear_speech", "skipped"]
    summary_for_client: str


class GeminiProposedQuestionItem(BaseModel):
    question: str
    why_it_matters: str
    affected_requirement: str
    priority: ImpactLevel = "medium"
    suggested_choices: list[str] = Field(default_factory=list)


class GeminiFreelancerVoiceOutput(BaseModel):
    original_transcript: str
    english_translation: str
    detected_language: str
    transcript_confidence: TranscriptConfidence = "clear"
    confidence_reason: Optional[str] = None
    proposed_questions: list[GeminiProposedQuestionItem] = Field(default_factory=list)


class GeminiClientVoiceOutput(BaseModel):
    original_transcript: str
    english_translation: str
    detected_language: str
    transcript_confidence: TranscriptConfidence = "clear"
    confidence_reason: Optional[str] = None
    extracted_requirement: Optional[str] = None
    matched_options: list[str] = Field(default_factory=list)


class GeminiConversationalFollowUpOutput(BaseModel):
    needs_follow_up: bool = False
    follow_up_question: Optional[str] = None
    follow_up_why: Optional[str] = None
    follow_up_choices: list[str] = Field(default_factory=list)
    summary_for_client: str = ""


# --- Persistent Client Identity & Memory Schemas ---
MemoryStatus = Literal["suggested", "confirmed", "outdated", "rejected"]
MemoryCategory = Literal[
    "technology",
    "design",
    "workflow",
    "payments",
    "security",
    "timeline",
    "communication",
    "other",
]
MemoryApplicationDecision = Literal["pending", "applied", "declined"]


class ClientMemorySchema(CamelModel):
    id: str
    client_id: str
    source_brief_id: Optional[str] = None
    source_brief_name: Optional[str] = None
    memory_key: str
    category: MemoryCategory = "other"
    title: str
    preference_value: str
    summary: str
    source_evidence: str
    status: MemoryStatus = "suggested"
    conflicts_with_memory_id: Optional[str] = None
    created_at: str
    updated_at: str
    confirmed_at: Optional[str] = None


class ClientSchema(CamelModel):
    id: str
    canonical_name: str
    email: Optional[str] = None
    company_name: Optional[str] = None
    notes: Optional[str] = None
    project_count: int = 0
    confirmed_memory_count: int = 0
    suggested_memory_count: int = 0
    created_at: str
    updated_at: str
    memories: list[ClientMemorySchema] = Field(default_factory=list)


class CreateClientRequest(CamelModel):
    canonical_name: str = Field(min_length=2, max_length=200)
    email: Optional[str] = Field(default=None, max_length=200)
    company_name: Optional[str] = Field(default=None, max_length=200)
    notes: Optional[str] = Field(default=None, max_length=2000)


class CreateMemoryRequest(CamelModel):
    client_id: str
    source_brief_id: Optional[str] = None
    memory_key: str = Field(min_length=2, max_length=80)
    category: MemoryCategory = "other"
    title: str = Field(min_length=2, max_length=240)
    preference_value: str = Field(min_length=1, max_length=300)
    summary: str = Field(min_length=2, max_length=1000)
    source_evidence: str = Field(min_length=3, max_length=1000)
    status: MemoryStatus = "confirmed"


class UpdateMemoryRequest(CamelModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=240)
    preference_value: Optional[str] = Field(default=None, min_length=1, max_length=300)
    summary: Optional[str] = Field(default=None, min_length=2, max_length=1000)
    category: Optional[MemoryCategory] = None
    status: Optional[MemoryStatus] = None
    source_evidence: Optional[str] = Field(default=None, min_length=3, max_length=1000)


class BriefMemoryApplicationSchema(CamelModel):
    id: str
    brief_id: str
    client_id: str
    memory_id: str
    decision: MemoryApplicationDecision = "pending"
    decided_by: Optional[str] = None
    conflict_note: Optional[str] = None
    project_override_value: Optional[str] = None
    created_at: str
    updated_at: str
    memory: ClientMemorySchema


class MemoryApplicationDecisionRequest(CamelModel):
    application_id: Optional[str] = None
    memory_id: Optional[str] = None
    decision: Literal["applied", "declined"]
    project_override_value: Optional[str] = Field(default=None, max_length=300)


# --- Google Calendar + Google Meet Integration Schemas ---
MeetingStatus = Literal["scheduled", "rescheduled", "cancelled"]
ConferenceStatus = Literal["pending", "success", "failure", "unknown"]


class MeetingAttendeeSchema(CamelModel):
    email: str = Field(min_length=3, max_length=200)
    name: Optional[str] = Field(default=None, max_length=200)


class GoogleIntegrationStatusSchema(CamelModel):
    configured: bool
    connected: bool
    google_email: Optional[str] = None
    status: Literal["unconfigured", "disconnected", "connected", "error"]
    redirect_uri: str
    message: str
    # Opt-in Google Meet REST API read scope (transcript import); granted separately via incremental consent.
    meet_transcripts_granted: bool = False


class GoogleAuthUrlResponse(CamelModel):
    auth_url: str
    state: str


class MeetingSchema(CamelModel):
    id: str
    brief_id: str
    client_id: Optional[str] = None
    title: str
    agenda: str = ""
    start_time: str
    end_time: str
    duration_minutes: int
    timezone: str
    attendees: list[MeetingAttendeeSchema] = Field(default_factory=list)
    linked_question_ids: list[str] = Field(default_factory=list)
    linked_scenario_ids: list[str] = Field(default_factory=list)
    linked_requirement_ids: list[str] = Field(default_factory=list)
    google_event_id: Optional[str] = None
    google_calendar_html_link: Optional[str] = None
    meet_url: Optional[str] = None
    conference_request_id: Optional[str] = None
    conference_status: ConferenceStatus = "pending"
    status: MeetingStatus = "scheduled"
    # calendar = scheduled via Google Calendar; upload = created only to hold an uploaded recording/transcript.
    source_kind: Literal["calendar", "upload"] = "calendar"
    auto_approved_changes: bool = False
    created_at: str
    updated_at: str
    cancelled_at: Optional[str] = None


def _validate_iso_datetime(value: str) -> str:
    """Reject unparseable meeting times with a 422 before any calendar integration is contacted."""
    from datetime import datetime as _dt

    try:
        _dt.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError("startTime must be an ISO 8601 date-time, for example 2027-01-10T10:00:00+05:30.") from exc
    return value.strip()


class CreateMeetingRequest(CamelModel):
    title: str = Field(min_length=2, max_length=240)
    agenda: str = Field(default="", max_length=3000)
    start_time: str = Field(min_length=10, max_length=64)
    duration_minutes: int = Field(default=30, ge=10, le=240)
    timezone: str = Field(default="UTC", min_length=2, max_length=80)
    attendees: list[MeetingAttendeeSchema] = Field(default_factory=list)
    linked_question_ids: list[str] = Field(default_factory=list)
    linked_scenario_ids: list[str] = Field(default_factory=list)
    linked_requirement_ids: list[str] = Field(default_factory=list)

    @field_validator("start_time")
    @classmethod
    def _start_time_is_iso(cls, value: str) -> str:
        return _validate_iso_datetime(value)


class RescheduleMeetingRequest(CamelModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=240)
    agenda: Optional[str] = Field(default=None, max_length=3000)
    start_time: str = Field(min_length=10, max_length=64)
    duration_minutes: int = Field(default=30, ge=10, le=240)
    timezone: str = Field(default="UTC", min_length=2, max_length=80)
    attendees: Optional[list[MeetingAttendeeSchema]] = None

    @field_validator("start_time")
    @classmethod
    def _start_time_is_iso(cls, value: str) -> str:
        return _validate_iso_datetime(value)


class SecurityAuditLogSchema(CamelModel):
    id: str
    actor_type: str
    event_type: str
    resource_type: Optional[str] = None
    resource_id: Optional[str] = None
    detail: str
    created_at: str


# --- Phase 1 Schemas: Contradiction & Feasibility, Ambiguity Cost Meter, Vague-Word Decoder ---

ConflictCategory = Literal[
    "BUDGET_CONFLICT",
    "DEADLINE_CONFLICT",
    "REQUIREMENT_CONFLICT",
    "TECHNICAL_CONFLICT",
    "DEPENDENCY_CONFLICT",
    "PERFORMANCE_CONFLICT",
]
FeasibilityStatus = Literal["feasible", "caution", "infeasible", "insufficient_info"]


class TradeOffOptionSchema(CamelModel):
    id: str
    conflict_id: str
    option_label: str
    title: str
    what_changes: str
    retained_features: list[str] = Field(default_factory=list)
    removed_or_postponed: list[str] = Field(default_factory=list)
    timeline_impact: str
    budget_impact: str
    risks_and_assumptions: str
    is_selected: bool = False


class FeasibilityConflictSchema(CamelModel):
    id: str
    assessment_id: str
    brief_id: str
    category: ConflictCategory
    title: str
    explanation: str
    severity: ImpactLevel
    confidence: Literal["high", "medium", "low"] = "medium"
    related_requirement_ids: list[str] = Field(default_factory=list)
    supporting_evidence: str = ""
    recommended_resolution: str = ""
    selected_tradeoff_id: Optional[str] = None
    resolved: bool = False
    tradeoffs: list[TradeOffOptionSchema] = Field(default_factory=list)
    created_at: str
    updated_at: str


class FeasibilityAssessmentSchema(CamelModel):
    id: str
    brief_id: str
    project_type: str
    budget_amount: Optional[float] = None
    budget_currency: str = "INR"
    deadline_days: Optional[int] = None
    platforms: list[str] = Field(default_factory=list)
    constraints: list[str] = Field(default_factory=list)
    performance_expectations: list[str] = Field(default_factory=list)
    status: FeasibilityStatus
    summary: str
    estimated_min_hours: int
    estimated_max_hours: int
    assumptions: list[str] = Field(default_factory=list)
    analysis_mode: AnalysisMode = "demo"
    conflicts: list[FeasibilityConflictSchema] = Field(default_factory=list)
    created_at: str
    updated_at: str


class RunFeasibilityRequest(CamelModel):
    hourly_rate: Optional[float] = Field(default=None, ge=1, le=1_000_000)
    currency_code: Optional[str] = Field(default=None, max_length=12)
    budget_override: Optional[float] = Field(default=None, ge=0)
    deadline_days_override: Optional[int] = Field(default=None, ge=1, le=3650)
    mode: Literal["auto", "demo", "gemini"] = "auto"


class SelectTradeOffRequest(CamelModel):
    tradeoff_id: str
    resolve_conflict: bool = True


class AmbiguityEstimateSchema(CamelModel):
    id: str
    brief_id: str
    requirement_id: str
    requirement_code: str
    requirement_title: str
    source_evidence: Optional[str] = None
    missing_information: str
    why_it_affects_dev: str
    best_case_hours: float
    worst_case_hours: float
    hourly_rate: float
    currency_code: str
    min_cost: float
    max_cost: float
    assumptions: list[str] = Field(default_factory=list)
    uncertainty_level: ImpactLevel
    resolved_uncertainty: bool = False
    created_at: str
    updated_at: str


class AmbiguitySnapshotSchema(CamelModel):
    id: str
    brief_id: str
    total_unresolved: int
    total_min_hours: float
    total_max_hours: float
    total_min_cost: float
    total_max_cost: float
    hourly_rate: float
    currency_code: str
    trigger_reason: str
    created_at: str


class AmbiguityDashboardSchema(CamelModel):
    brief_id: str
    hourly_rate: float
    currency_code: str
    confirmed_budget: Optional[str] = None
    total_unresolved: int
    total_min_hours: float
    total_max_hours: float
    total_min_cost: float
    total_max_cost: float
    assumptions_note: str
    estimates: list[AmbiguityEstimateSchema] = Field(default_factory=list)
    history: list[AmbiguitySnapshotSchema] = Field(default_factory=list)


class RunAmbiguityRequest(CamelModel):
    hourly_rate: Optional[float] = Field(default=None, ge=1, le=1_000_000)
    currency_code: Optional[str] = Field(default=None, max_length=12)
    trigger_reason: str = Field(default="manual_recalculation", max_length=180)
    mode: Literal["auto", "demo", "gemini"] = "auto"


class VagueTermOptionSchema(CamelModel):
    id: str
    label: str
    explanation: str
    measurable_target: str


class VagueTermSchema(CamelModel):
    id: str
    brief_id: str
    requirement_id: Optional[str] = None
    requirement_code: Optional[str] = None
    vague_term: str
    category: str
    original_sentence: str
    why_ambiguous: str
    clarification_question: str
    options: list[VagueTermOptionSchema] = Field(default_factory=list)
    selected_option_id: Optional[str] = None
    custom_answer: Optional[str] = None
    clarified_requirement: Optional[str] = None
    status: Literal["detected", "clarified", "needs_follow_up"] = "detected"
    approved_by: Optional[str] = None
    approved_at: Optional[str] = None
    created_at: str
    updated_at: str


class ScanVagueTermsRequest(CamelModel):
    mode: Literal["auto", "demo", "gemini"] = "auto"


class ResolveVagueTermRequest(CamelModel):
    selected_option_id: Optional[str] = None
    custom_answer: Optional[str] = Field(default=None, max_length=2000)
    request_further_clarification: bool = False
    approve_clarification: bool = True


# Gemini structured outputs for Phase 1
class GeminiTradeOffItem(BaseModel):
    option_label: str = "A"
    title: str
    what_changes: str
    retained_features: list[str] = Field(default_factory=list)
    removed_or_postponed: list[str] = Field(default_factory=list)
    timeline_impact: str
    budget_impact: str
    risks_and_assumptions: str


class GeminiConflictItem(BaseModel):
    category: ConflictCategory
    title: str
    explanation: str
    severity: ImpactLevel = "high"
    confidence: Literal["high", "medium", "low"] = "medium"
    related_requirement_ids: list[str] = Field(default_factory=list)
    supporting_evidence: str = ""
    recommended_resolution: str = ""
    tradeoffs: list[GeminiTradeOffItem] = Field(default_factory=list)


class GeminiFeasibilityOutput(BaseModel):
    project_type: str
    budget_amount: Optional[float] = None
    budget_currency: str = "INR"
    deadline_days: Optional[int] = None
    platforms: list[str] = Field(default_factory=list)
    constraints: list[str] = Field(default_factory=list)
    performance_expectations: list[str] = Field(default_factory=list)
    estimated_min_hours: int = 40
    estimated_max_hours: int = 80
    assumptions: list[str] = Field(default_factory=list)
    summary: str
    conflicts: list[GeminiConflictItem] = Field(default_factory=list)


class GeminiAmbiguityItem(BaseModel):
    requirement_id: str
    missing_information: str
    why_it_affects_dev: str
    best_case_hours: float
    worst_case_hours: float
    assumptions: list[str] = Field(default_factory=list)
    uncertainty_level: ImpactLevel = "medium"


class GeminiAmbiguityOutput(BaseModel):
    items: list[GeminiAmbiguityItem] = Field(default_factory=list)


class GeminiVagueOptionItem(BaseModel):
    label: str
    explanation: str
    measurable_target: str


class GeminiVagueTermItem(BaseModel):
    vague_term: str
    category: str = "subjective_quality"
    original_sentence: str
    why_ambiguous: str
    clarification_question: str
    requirement_id: Optional[str] = None
    options: list[GeminiVagueOptionItem] = Field(default_factory=list)


class GeminiVagueTermOutput(BaseModel):
    terms: list[GeminiVagueTermItem] = Field(default_factory=list)


# --- Phase 2: GitHub Integration & Requirement Coverage Schemas ---


class GitHubIntegrationStatusSchema(CamelModel):
    configured: bool
    connected: bool
    github_login: Optional[str] = None
    github_name: Optional[str] = None
    status: Literal["unconfigured", "disconnected", "connected", "error"]
    callback_url: str
    message: str


class GitHubAuthUrlResponse(CamelModel):
    auth_url: str
    state: str


class GitHubRepoSummarySchema(CamelModel):
    id: str
    name: str
    full_name: str
    owner: str
    private: bool = False
    default_branch: str = "main"
    html_url: str


class SelectGitHubRepoRequest(CamelModel):
    repo_owner: str = Field(min_length=1, max_length=160)
    repo_name: str = Field(min_length=1, max_length=200)
    repo_id: Optional[str] = None
    default_branch: str = Field(default="main", max_length=100)


class GitHubRepoMappingSchema(CamelModel):
    id: str
    brief_id: str
    repo_id: Optional[str] = None
    repo_owner: str
    repo_name: str
    full_name: str
    default_branch: str
    webhook_configured: bool = False
    updated_at: str


class GitHubIssueMappingSchema(CamelModel):
    id: str
    brief_id: str
    requirement_id: str
    requirement_code: str
    repo_full_name: str
    github_issue_number: int
    github_issue_url: str
    issue_title: str
    issue_state: str
    dev_status: Literal["not_started", "in_progress", "pr_opened", "merged"]
    linked_commits: list[dict] = Field(default_factory=list)
    linked_prs: list[dict] = Field(default_factory=list)
    potential_out_of_scope: bool = False
    updated_at: str


class GitHubWebhookAlertSchema(CamelModel):
    id: str
    event_type: str
    repo_full_name: str
    requirement_code: Optional[str] = None
    payload_summary: str
    flagged_out_of_scope: bool = False
    created_at: str


class GitHubCoverageDashboardSchema(CamelModel):
    brief_id: str
    repo_mapping: Optional[GitHubRepoMappingSchema] = None
    total_confirmed_requirements: int
    issues_created: int
    not_started: int
    in_progress: int
    pr_opened: int
    merged: int
    unlinked_requirements: list[str] = Field(default_factory=list)
    coverage_percent: int
    issue_mappings: list[GitHubIssueMappingSchema] = Field(default_factory=list)
    recent_events: list[GitHubWebhookAlertSchema] = Field(default_factory=list)
    verification_disclaimer: str = (
        "Merged PRs indicate code integration only; verify functional completion via Acceptance Tests before sign-off."
    )


# --- Phase 3: Verifiable Agreement ("Notarized Brief"), Acceptance Tests, Scope Creep Radar ---


class AgreementApprovalItemSchema(CamelModel):
    id: str
    version_id: str
    user_id: str
    user_role: Literal["freelancer", "client"]
    actor_name: str
    approval_status: str
    document_hash: str
    approved_at: str


class ApprovedBriefVersionSchema(CamelModel):
    id: str
    brief_id: str
    version_number: int
    sha256_hash: str
    status: Literal["pending_signatures", "approved", "superseded"]
    freelancer_approved_at: Optional[str] = None
    client_approved_at: Optional[str] = None
    change_summary: str
    canonical_snapshot: dict
    approvals: list[AgreementApprovalItemSchema] = Field(default_factory=list)
    last_verified_at: Optional[str] = None
    created_at: str


class AcceptanceTestSchema(CamelModel):
    id: str
    brief_id: str
    requirement_id: str
    requirement_code: str
    requirement_title: str
    given_clause: str
    when_clause: str
    then_clause: str
    test_status: Literal["ready", "needs_clarification", "verified_by_human"]
    clarification_note: Optional[str] = None
    created_at: str
    updated_at: str


class AgreementVerifyResponse(CamelModel):
    version_id: str
    version_number: int
    stored_hash: str
    computed_hash: str
    integrity_valid: bool
    checked_at: str
    note: str
    project_name: Optional[str] = None
    agreement_status: Optional[Literal["pending_signatures", "approved", "superseded"]] = None
    freelancer_approved_at: Optional[str] = None
    client_approved_at: Optional[str] = None
    last_verified_at: Optional[str] = None
    change_summary: Optional[str] = None
    approvals: list[AgreementApprovalItemSchema] = Field(default_factory=list)


class TestIntegrityRequest(CamelModel):
    budget_range: Optional[str] = Field(default=None, max_length=200)
    target_deadline: Optional[str] = Field(default=None, max_length=200)
    deliverable: Optional[str] = Field(default=None, max_length=500)
    requirement_title: Optional[str] = Field(default=None, max_length=400)


class TestIntegrityResponse(CamelModel):
    version_id: str
    version_number: int
    original_hash: str
    modified_hash: str
    integrity_valid: bool
    is_demo_test: bool = True
    modified_fields: list[str] = Field(default_factory=list)
    explanation: str
    checked_at: str


class CreateAgreementVersionRequest(CamelModel):
    change_summary: str = Field(default="Snapshot created for sign-off", max_length=500)


class AgreementApproveRequest(CamelModel):
    version_id: Optional[str] = None


class ClientAgreementApproveRequest(CamelModel):
    access_code: str = Field(min_length=4, max_length=16)
    otp_code: Optional[str] = None
    version_id: Optional[str] = None


ChangeRequestStatus = Literal[
    "in_scope",
    "needs_clarification",
    "proposed",
    "under_review",
    "awaiting_client",
    "clarification_requested",
    "approved",
    "rejected",
    "withdrawn",
]


class ScopeEvidenceItemSchema(CamelModel):
    """A piece of the approved scope that supports a classification (never invented)."""

    kind: Literal[
        "requirement",
        "unresolved_requirement",
        "acceptance_criterion",
        "deliverable",
        "out_of_scope",
        "constraint",
        "approved_change",
        "decision",
        "no_match",
    ]
    reference: Optional[str] = None
    title: str
    quote: Optional[str] = None
    overlap_terms: list[str] = Field(default_factory=list)
    # Round 3: traceability back to the exact baseline item (verbatim excerpt lives in `quote`).
    source_id: Optional[str] = None
    source_label: Optional[str] = None
    polarity: Optional[str] = None


class ClarificationQuestionSchema(CamelModel):
    code: str
    text: str
    params: dict[str, str] = Field(default_factory=dict)


class ChangeRequestEventSchema(CamelModel):
    id: str
    revision: int
    event_type: str
    actor_role: str
    actor_name: Optional[str] = None
    from_status: Optional[str] = None
    to_status: Optional[str] = None
    note: Optional[str] = None
    created_at: str


class ChangeRequestSchema(CamelModel):
    id: str
    brief_id: str
    title: str
    request_text: str
    classification: Literal["IN_SCOPE", "OUT_OF_SCOPE", "AMBIGUOUS"]
    matched_requirement_id: Optional[str] = None
    matched_requirement_code: Optional[str] = None
    related_requirement_codes: list[str] = Field(default_factory=list)
    agreement_evidence: Optional[str] = None
    evidence: list[ScopeEvidenceItemSchema] = Field(default_factory=list)
    explanation: str
    analysis_mode: Literal["rules", "gemini", "legacy"] = "rules"
    confidence: Literal["high", "medium", "low"]
    estimate_available: bool = False
    estimate_category: Optional[str] = None
    estimated_additional_hours: float
    estimated_additional_cost: float
    estimated_days_min: Optional[int] = None
    estimated_days_max: Optional[int] = None
    currency_code: str
    deadline_impact: str
    dependencies: list[str] = Field(default_factory=list)
    risks: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    clarification_questions: list[ClarificationQuestionSchema] = Field(default_factory=list)
    status: ChangeRequestStatus
    recommended_action: str
    freelancer_decision: str
    client_decision: str
    freelancer_response: Optional[str] = None
    client_response: Optional[str] = None
    resulting_version_number: Optional[int] = None
    reference_basis: Optional[str] = None
    reference_version_number: Optional[int] = None
    source: str = "manual"
    source_ref: Optional[str] = None
    revision: int = 1
    events: list[ChangeRequestEventSchema] = Field(default_factory=list)
    created_at: str
    updated_at: str


class AnalyzeChangeRequestInput(CamelModel):
    title: str = Field(default="New Client Request", min_length=2, max_length=240)
    request_text: str = Field(min_length=5, max_length=8000)
    hourly_rate: Optional[float] = Field(default=None, ge=1, le=1_000_000)
    currency_code: Optional[str] = Field(default=None, max_length=12)
    mode: Literal["auto", "demo", "gemini"] = "auto"
    source: Literal[
        "manual", "client_message", "developer_task", "client_portal", "meeting", "github", "jira", "email", "call"
    ] = "manual"
    source_ref: Optional[str] = Field(default=None, max_length=240)
    # Round 3 intake metadata (all optional; older clients omit them).
    priority: Literal["low", "medium", "high", "critical"] = "medium"
    category: Literal[
        "feature", "integration", "platform", "workflow_change", "deliverable", "content", "design",
        "performance", "other",
    ] = "feature"
    related_requirement_id: Optional[str] = Field(default=None, max_length=80)
    submitted_by_name: Optional[str] = Field(default=None, max_length=200)


class DecideChangeRequestInput(CamelModel):
    """Legacy decision endpoint payload (kept for API compatibility)."""

    decision: Literal["approved", "rejected"]
    actor_role: Literal["freelancer", "client"] = "freelancer"
    note: Optional[str] = Field(default=None, max_length=4000)


class ChangeRequestActionInput(CamelModel):
    action: Literal[
        "send_to_client",
        "record_client_approval",
        "reject",
        "withdraw",
        "mark_in_scope",
        "mark_out_of_scope",
        "reopen",
        "update_estimate",
        # Round 3 governance actions
        "review",
        "request_clarification",
        "link_requirement",
    ]
    note: Optional[str] = Field(default=None, max_length=4000)
    estimated_additional_hours: Optional[float] = Field(default=None, ge=0, le=10_000)
    deadline_impact: Optional[str] = Field(default=None, max_length=190)
    requirement_id: Optional[str] = Field(default=None, max_length=80)


class ClientChangeRequestAccessInput(CamelModel):
    access_code: str = Field(min_length=4, max_length=16)
    otp_code: Optional[str] = None


class ClientChangeRequestDecisionInput(CamelModel):
    access_code: str = Field(min_length=4, max_length=16)
    otp_code: Optional[str] = None
    decision: Literal["accept", "reject", "request_clarification"]
    note: Optional[str] = Field(default=None, max_length=4000)


class ClientChangeRequestSubmitInput(CamelModel):
    access_code: str = Field(min_length=4, max_length=16)
    otp_code: Optional[str] = None
    title: str = Field(default="New request from client", min_length=2, max_length=240)
    request_text: str = Field(min_length=5, max_length=8000)


class ScopeReferenceSchema(CamelModel):
    basis: Literal["approved_agreement", "no_approved_baseline", "pending_agreement", "current_brief"]
    version_number: Optional[int] = None
    version_status: Optional[str] = None
    approved_at: Optional[str] = None
    confirmed_requirement_count: int = 0
    acceptance_criteria_count: int = 0
    out_of_scope_count: int = 0
    approved_change_count: int = 0
    budget_range: Optional[str] = None
    target_deadline: Optional[str] = None
    requirement_codes: list[str] = Field(default_factory=list)


class ScopeIntegrationStatusSchema(CamelModel):
    github_repo: Optional[str] = None
    github_unlinked_events: int = 0
    jira_project: Optional[str] = None
    jira_unlinked_events: int = 0
    unanalysed_items: int = 0


class ScopeRadarSummarySchema(CamelModel):
    reference: ScopeReferenceSchema
    total: int = 0
    in_scope: int = 0
    out_of_scope: int = 0
    ambiguous: int = 0
    pending_change_requests: int = 0
    awaiting_client: int = 0
    approved: int = 0
    rejected: int = 0
    pending_hours: float = 0.0
    pending_cost: float = 0.0
    approved_hours: float = 0.0
    approved_cost: float = 0.0
    currency_code: str = "INR"
    hourly_rate: float = 0.0
    integrations: ScopeIntegrationStatusSchema


class ClientChangeRequestItemSchema(CamelModel):
    """What the client sees: no internal notes, rates or freelancer-only fields beyond the quoted estimate."""

    id: str
    title: str
    request_text: str
    classification: Literal["IN_SCOPE", "OUT_OF_SCOPE", "AMBIGUOUS"]
    explanation: str
    related_requirement_codes: list[str] = Field(default_factory=list)
    clarification_questions: list[ClarificationQuestionSchema] = Field(default_factory=list)
    estimate_available: bool = False
    estimated_additional_hours: float = 0.0
    estimated_additional_cost: float = 0.0
    estimated_days_min: Optional[int] = None
    estimated_days_max: Optional[int] = None
    currency_code: str = "INR"
    status: ChangeRequestStatus
    freelancer_response: Optional[str] = None
    client_response: Optional[str] = None
    revision: int = 1
    updated_at: str


class ScopeIntegrationScanResponse(CamelModel):
    created: list[ChangeRequestSchema] = Field(default_factory=list)
    skipped_duplicates: int = 0
    scanned: int = 0
    github_connected: bool = False
    jira_connected: bool = False


# --- Phase 4: Live Meeting Copilot & Jira Integration Schemas ---


class TranscriptSegmentSchema(CamelModel):
    id: str
    position: int
    timestamp_label: str
    has_timestamp: bool = True
    speaker: Optional[str] = None
    text: str


class MeetingSuggestionSchema(CamelModel):
    id: str
    transcript_id: str
    meeting_id: str
    brief_id: str
    suggestion_type: str
    classification: Literal["mentioned", "suggested", "discussed", "agreed", "unclear"]
    title: str
    detail: str
    timestamp_label: str
    speaker: Optional[str] = None
    transcript_quote: str
    linked_requirement_id: Optional[str] = None
    linked_requirement_code: Optional[str] = None
    review_status: Literal[
        "pending", "approved", "rejected", "accepted", "needs_clarification", "reviewed", "sent_to_scope"
    ]
    edited_detail: Optional[str] = None
    reviewed_at: Optional[str] = None
    has_timestamp: bool = True
    segment_id: Optional[str] = None
    confidence: Optional[str] = None


class MeetingTranscriptSchema(CamelModel):
    id: str
    meeting_id: str
    brief_id: str
    source_type: str
    consent_obtained: bool
    consent_note: str
    raw_transcript: str
    summary: str
    clarified_question_ids: list[str] = Field(default_factory=list)
    unresolved_question_ids: list[str] = Field(default_factory=list)
    new_questions: list[str] = Field(default_factory=list)
    action_items: list[str] = Field(default_factory=list)
    segments: list[TranscriptSegmentSchema] = Field(default_factory=list)
    suggestions: list[MeetingSuggestionSchema] = Field(default_factory=list)
    created_at: str


class UploadMeetingTranscriptRequest(CamelModel):
    consent_obtained: bool
    consent_note: str = Field(default="All meeting participants consented to transcript analysis.", max_length=300)
    source_type: Literal["uploaded_transcript", "imported_transcript", "whisper_audio", "gemini_audio"] = "uploaded_transcript"
    transcript_text: Optional[str] = Field(default=None, max_length=50000)
    audio_base64: Optional[str] = None
    mime_type: Optional[str] = None
    mode: Literal["auto", "demo", "gemini"] = "auto"


class ReviewMeetingSuggestionRequest(CamelModel):
    action: Literal["approve", "reject", "edit_and_approve"]
    edited_detail: Optional[str] = Field(default=None, max_length=3000)


class JiraIntegrationStatusSchema(CamelModel):
    configured: bool
    oauth_configured: bool = False
    connected: bool
    auth_mode: Optional[Literal["oauth", "api_token"]] = None
    account_email: Optional[str] = None
    site_name: Optional[str] = None
    site_url: Optional[str] = None
    status: Literal["unconfigured", "disconnected", "connected", "error"]
    callback_url: str
    message: str


class JiraApiTokenConnectRequest(CamelModel):
    site_url: str = Field(min_length=10, max_length=300)
    account_email: str = Field(min_length=5, max_length=200)
    api_token: str = Field(min_length=8, max_length=500)


class JiraAuthUrlResponse(CamelModel):
    auth_url: str
    state: str


class JiraSiteSchema(CamelModel):
    id: str
    name: str
    url: str


class SelectJiraSiteRequest(CamelModel):
    cloud_id: str = Field(min_length=1, max_length=120)
    site_name: Optional[str] = None
    site_url: Optional[str] = None


class JiraProjectSummarySchema(CamelModel):
    id: str
    key: str
    name: str
    cloud_id: str


class SelectJiraProjectRequest(CamelModel):
    cloud_id: str = Field(min_length=1, max_length=120)
    project_id: str = Field(min_length=1, max_length=80)
    project_key: str = Field(min_length=1, max_length=40)
    project_name: str = Field(min_length=1, max_length=200)


class JiraProjectMappingSchema(CamelModel):
    id: str
    brief_id: str
    cloud_id: str
    project_id: str
    project_key: str
    project_name: str
    epic_issue_key: Optional[str] = None
    epic_issue_url: Optional[str] = None
    updated_at: str


class JiraIssueMappingSchema(CamelModel):
    id: str
    brief_id: str
    requirement_id: Optional[str] = None
    requirement_code: str
    jira_issue_id: str
    jira_issue_key: str
    jira_issue_url: str
    issue_type: Literal["Epic", "Story"]
    summary: str
    status_name: str
    estimated_hours: Optional[float] = None
    potential_out_of_scope: bool = False
    last_synced_at: str


class JiraDashboardSchema(CamelModel):
    brief_id: str
    project_mapping: Optional[JiraProjectMappingSchema] = None
    issues: list[JiraIssueMappingSchema] = Field(default_factory=list)
    epic_preview_title: str
    story_preview_count: int


# Gemini structured outputs for Phases 3 & 4
class GeminiAcceptanceTestItem(BaseModel):
    requirement_id: str
    given_clause: str
    when_clause: str
    then_clause: str
    needs_clarification: bool = False
    clarification_note: Optional[str] = None


class GeminiAcceptanceTestOutput(BaseModel):
    tests: list[GeminiAcceptanceTestItem] = Field(default_factory=list)


class GeminiScopeCreepOutput(BaseModel):
    classification: Literal["IN_SCOPE", "OUT_OF_SCOPE", "AMBIGUOUS"]
    matched_requirement_code: Optional[str] = None
    explanation: str
    confidence: Literal["high", "medium", "low"] = "medium"
    estimated_additional_hours: float = 8.0
    deadline_impact: str = "TBD upon change-request sign-off"
    dependencies: list[str] = Field(default_factory=list)
    risks: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)


class GeminiMeetingTranscriptionOutput(BaseModel):
    transcript: str
    detected_language: str = "en"
    has_speech: bool = True
    confidence_note: Optional[str] = None


class GeminiMeetingSuggestionItem(BaseModel):
    suggestion_type: Literal[
        "new_requirement",
        "updated_requirement",
        "decision",
        "client_preference",
        "budget_change",
        "deadline_change",
        "contradiction",
        "scope_change",
        "open_question",
        "action_item",
        "risk",
        "dependency",
    ]
    classification: Literal["mentioned", "suggested", "discussed", "agreed", "unclear"] = "discussed"
    title: str
    detail: str
    # Ignored by the copilot: timestamps always come from the transcript segment that contains the verified quote.
    timestamp_label: str = ""
    speaker: Optional[str] = None
    transcript_quote: str
    linked_requirement_code: Optional[str] = None
    # Round 3 (all optional; each is re-checked against the verbatim quote before it is kept).
    owner: Optional[str] = None
    due_date_text: Optional[str] = None
    priority: Optional[Literal["high", "medium", "low"]] = None
    requirement_category: Optional[Literal["functional", "non_functional"]] = None
    confirmation_status: Optional[Literal["confirmed", "proposed", "hypothetical", "unclear"]] = None
    clarification_question: Optional[str] = None


class GeminiMeetingCopilotOutput(BaseModel):
    summary: str
    clarified_question_ids: list[str] = Field(default_factory=list)
    new_questions: list[str] = Field(default_factory=list)
    action_items: list[str] = Field(default_factory=list)
    suggestions: list[GeminiMeetingSuggestionItem] = Field(default_factory=list)
