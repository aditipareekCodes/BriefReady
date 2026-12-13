"""
Scope governance (Scope Creep Radar, round 3) schemas.

Every analysis the radar stores is validated through `ScopeAnalysisSchema` and every change-impact
proposal through `ImpactProposalSchema` before it is written, so free-form model output can never reach
the database or the UI unvalidated. Existing response classes from `schemas.py` are extended
(sub-classed) so the old JSON shape stays a strict subset of the new one.
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import Field, field_validator, model_validator

from .schemas import (
    CamelModel,
    ChangeRequestEventSchema,
    ChangeRequestSchema,
    ClientChangeRequestItemSchema,
    ScopeRadarSummarySchema,
)

ScopeSource = Literal[
    "manual", "client_portal", "meeting", "github", "jira", "email", "call",
    # legacy values accepted by the original analyse endpoint
    "client_message", "developer_task",
]
ScopePriority = Literal["low", "medium", "high", "critical"]
ScopeCategory = Literal[
    "feature", "integration", "platform", "workflow_change", "deliverable", "content", "design",
    "performance", "other",
]
SubmittedByRole = Literal["freelancer", "client", "system"]
ScopeClassificationLiteral = Literal["IN_SCOPE", "OUT_OF_SCOPE", "AMBIGUOUS"]
ConfidenceLabel = Literal["high", "medium", "low"]

# Presented workflow states. Internal DB statuses are mapped onto these (see scope_creep_service.WORKFLOW_STATE).
WorkflowState = Literal[
    "DRAFT",
    "UNDER_FREELANCER_REVIEW",
    "AWAITING_CLIENT_APPROVAL",
    "APPROVED",
    "REJECTED",
    "NEEDS_CLARIFICATION",
    "WITHDRAWN",
    "IN_SCOPE",
]
BaselineBasis = Literal["approved_agreement", "no_approved_baseline", "pending_agreement", "current_brief"]
EvidenceSourceKind = Literal[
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
EvidencePolarity = Literal["supports", "excludes", "unconfirmed", "context", "none"]
ImpactSignal = Literal["indicated", "to_be_assessed"]

ESTIMATE_UNAVAILABLE_SENTENCE = "An accurate estimate cannot be provided until the following details are clarified."


# ---------------------------------------------------------------------------------------------- analysis


class BaselineRefSchema(CamelModel):
    """The exact scope snapshot an analysis was compared against (reproducible / auditable)."""

    basis: BaselineBasis
    version_id: Optional[str] = None
    version_number: Optional[int] = None
    version_hash: Optional[str] = None
    version_status: Optional[str] = None
    approved_at: Optional[str] = None
    integrity_valid: Optional[bool] = None
    approved_change_ids: list[str] = Field(default_factory=list)


class EvidenceReferenceSchema(CamelModel):
    """One piece of baseline text that supports / contradicts the classification. Excerpts are verbatim."""

    source_kind: EvidenceSourceKind
    source_id: Optional[str] = None
    reference: Optional[str] = None
    source_label: str
    excerpt: Optional[str] = None
    polarity: EvidencePolarity = "context"
    overlap_terms: list[str] = Field(default_factory=list)
    match_score: float = 0.0


class BriefClauseSchema(CamelModel):
    source_kind: EvidenceSourceKind
    source_label: str
    reference: Optional[str] = None
    text: str


class ConflictSchema(CamelModel):
    code: Literal["approved_vs_exclusion", "contradictory_requirements", "approved_vs_constraint"]
    description: str
    references: list[str] = Field(default_factory=list)


class InfoItemSchema(CamelModel):
    code: str
    text: str


class ClarificationQuestionOutSchema(CamelModel):
    code: str
    text: str
    params: dict[str, str] = Field(default_factory=dict)


class ScopeAnalysisSchema(CamelModel):
    """Structured, validated output of one classification run."""

    classification: ScopeClassificationLiteral
    baseline: BaselineRefSchema
    matching_requirement_codes: list[str] = Field(default_factory=list)
    matching_clauses: list[BriefClauseSchema] = Field(default_factory=list)
    acceptance_criteria_refs: list[BriefClauseSchema] = Field(default_factory=list)
    evidence: list[EvidenceReferenceSchema] = Field(default_factory=list)
    conflicts: list[ConflictSchema] = Field(default_factory=list)
    explanation: str = Field(min_length=1, max_length=4000)
    confidence: ConfidenceLabel
    confidence_score: float = Field(ge=0.0, le=1.0)
    confidence_basis: str = Field(max_length=600)
    missing_information: list[InfoItemSchema] = Field(default_factory=list)
    clarification_questions: list[ClarificationQuestionOutSchema] = Field(default_factory=list)
    recommended_action: Literal[
        "link_to_requirement", "generate_change_proposal", "request_clarification", "create_approved_baseline"
    ]
    analysis_mode: Literal["rules", "gemini"] = "rules"
    estimate_category: Optional[str] = None
    analysed_at: str
    source_excerpt: Optional[str] = Field(default=None, max_length=4000)
    # 1 = first analysis; increases with every re-analysis (e.g. after the client answered a clarification).
    analysis_round: int = 1
    # The client's clarification answer(s) that were added to the request text for this analysis (verbatim).
    clarification_answer: Optional[str] = Field(default=None, max_length=8000)

    @model_validator(mode="after")
    def _codes_must_be_quoted(self) -> "ScopeAnalysisSchema":
        # Matching codes must be backed by at least one evidence item with the same reference.
        evidenced = {e.reference for e in self.evidence if e.reference}
        self.matching_requirement_codes = [c for c in self.matching_requirement_codes if c in evidenced]
        return self


# ---------------------------------------------------------------------------------------------- impact proposal


class TechnicalImpactItemSchema(CamelModel):
    area: Literal["architecture", "api", "database", "integration", "infrastructure"]
    status: ImpactSignal
    signals: list[str] = Field(default_factory=list)
    note: Optional[str] = Field(default=None, max_length=1000)


class AcceptanceCriterionDraftSchema(CamelModel):
    given: str = Field(min_length=3, max_length=1000)
    when: str = Field(min_length=3, max_length=1000)
    then: str = Field(min_length=3, max_length=1000)


class EffortEstimateSchema(CamelModel):
    available: bool
    low_hours: Optional[float] = Field(default=None, ge=0, le=10_000)
    high_hours: Optional[float] = Field(default=None, ge=0, le=10_000)
    basis: Optional[Literal["rules", "gemini", "freelancer"]] = None
    category: Optional[str] = None
    assumptions: list[str] = Field(default_factory=list)
    unavailable_reason: Optional[str] = None
    missing_details: list[str] = Field(default_factory=list)


class TimelineImpactSchema(CamelModel):
    available: bool
    low_working_days: Optional[int] = None
    high_working_days: Optional[int] = None
    note: str


class BudgetImpactSchema(CamelModel):
    available: bool
    low_amount: Optional[float] = None
    high_amount: Optional[float] = None
    currency_code: Optional[str] = None
    hourly_rate: Optional[float] = None
    note: str


class ImpactProposalSchema(CamelModel):
    request_summary: str = Field(max_length=2000)
    current_scope_clauses: list[BriefClauseSchema] = Field(default_factory=list)
    proposed_scope_change: str = Field(max_length=4000)
    functional_impact: list[str] = Field(default_factory=list)
    technical_impact: list[TechnicalImpactItemSchema] = Field(default_factory=list)
    dependencies: list[str] = Field(default_factory=list)
    dependency_notes: list[str] = Field(default_factory=list)
    testing_impact: list[AcceptanceCriterionDraftSchema] = Field(default_factory=list)
    timeline_impact: TimelineImpactSchema
    effort: EffortEstimateSchema
    budget: BudgetImpactSchema
    risks: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    generated_by: Literal["rules", "gemini", "freelancer"] = "rules"


def _clean_list(values: Optional[list[str]], *, max_items: int, max_len: int) -> Optional[list[str]]:
    if values is None:
        return None
    out = []
    for v in values[:max_items]:
        s = " ".join(str(v).split())[:max_len]
        if s:
            out.append(s)
    return out


class ImpactProposalEditInput(CamelModel):
    """Freelancer edits to the impact proposal. Budget/timeline are always recomputed server-side."""

    expected_revision: Optional[int] = Field(default=None, ge=1)
    request_summary: Optional[str] = Field(default=None, min_length=3, max_length=2000)
    proposed_scope_change: Optional[str] = Field(default=None, min_length=3, max_length=4000)
    functional_impact: Optional[list[str]] = Field(default=None, max_length=20)
    dependency_notes: Optional[list[str]] = Field(default=None, max_length=20)
    testing_impact: Optional[list[AcceptanceCriterionDraftSchema]] = Field(default=None, max_length=12)
    # area -> note; an empty note means "no note" (stored as null, so an unchanged empty field is not an edit).
    technical_notes: Optional[dict[str, Optional[str]]] = None
    low_hours: Optional[float] = Field(default=None, gt=0, le=10_000)
    high_hours: Optional[float] = Field(default=None, gt=0, le=10_000)
    assumptions: Optional[list[str]] = Field(default=None, max_length=20)
    risks: Optional[list[str]] = Field(default=None, max_length=20)
    note: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("functional_impact", "dependency_notes", "assumptions", "risks")
    @classmethod
    def _bounded(cls, v: Optional[list[str]]) -> Optional[list[str]]:
        return _clean_list(v, max_items=20, max_len=600)

    @field_validator("technical_notes")
    @classmethod
    def _tech_keys(cls, v: Optional[dict[str, Optional[str]]]) -> Optional[dict[str, Optional[str]]]:
        if v is None:
            return None
        allowed = {"architecture", "api", "database", "integration", "infrastructure"}
        bad = set(v) - allowed
        if bad:
            raise ValueError(f"Unknown technical impact area(s): {', '.join(sorted(bad))}")
        return {k: (" ".join(str(s or "").split())[:1000] or None) for k, s in v.items()}

    @model_validator(mode="after")
    def _range(self) -> "ImpactProposalEditInput":
        if (self.low_hours is None) != (self.high_hours is None):
            raise ValueError("Provide both lowHours and highHours for the effort range.")
        if self.low_hours is not None and self.high_hours is not None and self.high_hours < self.low_hours:
            raise ValueError("highHours must be greater than or equal to lowHours.")
        return self


# ---------------------------------------------------------------------------------------------- intake


class ScopeIntakeFields(CamelModel):
    """Validated freelancer intake form (the route builds this from multipart form fields)."""

    title: str = Field(min_length=2, max_length=240)
    description: str = Field(min_length=5, max_length=8000)
    priority: ScopePriority = "medium"
    category: ScopeCategory = "feature"
    related_requirement_id: Optional[str] = Field(default=None, max_length=80)
    source: ScopeSource = "manual"
    source_ref: Optional[str] = Field(default=None, max_length=240)
    submitted_by_name: Optional[str] = Field(default=None, max_length=200)
    mode: Literal["auto", "demo", "gemini"] = "auto"

    @field_validator("title", "description", "submitted_by_name", "source_ref")
    @classmethod
    def _strip(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.replace("\x00", "").strip()
        return v or None


# ---------------------------------------------------------------------------------------------- outputs


class ChangeRequestEventDetailSchema(ChangeRequestEventSchema):
    changes: Optional[dict] = None


class AnalysisHistoryEntrySchema(CamelModel):
    """An earlier analysis that a re-analysis replaced (kept verbatim for the audit trail)."""

    analysis_round: int
    analysis: Optional[ScopeAnalysisSchema] = None
    classification: ScopeClassificationLiteral
    replaced_at: str
    replaced_by: Optional[str] = None
    reason: str = "client_clarification"
    revision: int = 1


class ReanalyzeChangeRequestInput(CamelModel):
    note: Optional[str] = Field(default=None, max_length=2000)
    expected_revision: Optional[int] = Field(default=None, ge=1)


class ChangeRequestDetailSchema(ChangeRequestSchema):
    """Superset of the original ChangeRequestSchema (old clients keep working)."""

    workflow_state: WorkflowState
    awaiting_party: Optional[Literal["freelancer", "client"]] = None
    allowed_actions: list[str] = Field(default_factory=list)
    priority: str = "medium"
    category: str = "feature"
    submitted_by_name: Optional[str] = None
    submitted_by_role: str = "freelancer"
    related_requirement_id: Optional[str] = None
    attachment_name: Optional[str] = None
    attachment_text: Optional[str] = None
    reference_version_id: Optional[str] = None
    reference_version_hash: Optional[str] = None
    confidence_score: Optional[float] = None
    analysis: Optional[ScopeAnalysisSchema] = None
    impact: Optional[ImpactProposalSchema] = None
    proposal_edited_at: Optional[str] = None
    estimate_low_hours: Optional[float] = None
    estimate_high_hours: Optional[float] = None
    missing_information: list[InfoItemSchema] = Field(default_factory=list)
    source_meeting_item_id: Optional[str] = None
    analysis_history: list[AnalysisHistoryEntrySchema] = Field(default_factory=list)
    client_responded_at: Optional[str] = None
    events: list[ChangeRequestEventDetailSchema] = Field(default_factory=list)  # type: ignore[assignment]


class ClientImpactViewSchema(CamelModel):
    """What the client sees of a proposal: no internal rate, notes or technical flags."""

    request_summary: str
    current_scope_clauses: list[BriefClauseSchema] = Field(default_factory=list)
    proposed_scope_change: str
    functional_impact: list[str] = Field(default_factory=list)
    testing_impact: list[AcceptanceCriterionDraftSchema] = Field(default_factory=list)
    timeline_impact: TimelineImpactSchema
    effort: EffortEstimateSchema
    budget_available: bool = False
    budget_low: Optional[float] = None
    budget_high: Optional[float] = None
    budget_currency: Optional[str] = None
    budget_note: str = ""
    risks: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)


class ClientChangeRequestDetailSchema(ClientChangeRequestItemSchema):
    workflow_state: WorkflowState
    can_decide: bool = False
    can_reply: bool = False
    reference_version_number: Optional[int] = None
    client_responded_at: Optional[str] = None
    impact: Optional[ClientImpactViewSchema] = None


class BaselineRequirementSchema(CamelModel):
    id: Optional[str] = None
    code: str
    title: str


class ScopeRadarDashboardSchema(ScopeRadarSummarySchema):
    draft: int = 0
    under_review: int = 0
    pending_clarification: int = 0
    pending_approval: int = 0
    withdrawn: int = 0
    pricing_available: bool = False
    baseline_version_id: Optional[str] = None
    baseline_version_hash: Optional[str] = None
    baseline_requirements: list[BaselineRequirementSchema] = Field(default_factory=list)


class ScopeVersionSchema(CamelModel):
    id: str
    version_number: int
    status: str
    created_at: str
    change_summary: str
    sha256_hash: str
    integrity_valid: bool
    freelancer_approved_at: Optional[str] = None
    client_approved_at: Optional[str] = None
    confirmed_requirement_count: int = 0
    created_by_change_request_id: Optional[str] = None
    created_by_change_request_title: Optional[str] = None
    is_current_baseline: bool = False


class AnalysisBaselineSchema(CamelModel):
    change_request_id: str
    baseline: BaselineRefSchema
    version: Optional[ScopeVersionSchema] = None
    still_current_baseline: bool = False
    integrity_valid_now: Optional[bool] = None
    matching_clauses: list[BriefClauseSchema] = Field(default_factory=list)
    note: str
