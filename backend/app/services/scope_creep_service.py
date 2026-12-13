"""
Scope Creep Radar / scope governance.

Compares a new request against the *approved* scope baseline, classifies it IN_SCOPE / OUT_OF_SCOPE /
AMBIGUOUS with verbatim, traceable evidence, generates an editable change-impact proposal for real
additions, and runs the request through an audited workflow that only a client approval can complete.

Baseline rule (what counts as "approved scope")
-----------------------------------------------
* The latest agreement version whose status is ``approved`` (signed by both parties), its confirmed
  requirements, the final-brief deliverables / acceptance criteria / exclusions / limitations stored in
  that snapshot, ready acceptance tests generated for those confirmed requirement codes, and change
  requests the client approved. Answered decisions are shown as context only and never decide a result.
* Drafts, pending-signature versions, AI suggestions, unconfirmed requirements and unapproved change
  requests are never baseline. Unconfirmed items in the approved snapshot only ever push towards
  AMBIGUOUS.
* If no approved version exists the analysis says so (``reference_basis = "no_approved_baseline"``) and
  the request is always AMBIGUOUS with the recommended action ``create_approved_baseline``.
* Every analysis stores the baseline version id, number and SHA-256 hash, plus an immutable copy of the
  first analysis in ``original_analysis_json``.

Classification rules (deterministic, no API key needed)
-------------------------------------------------------
Request text is tokenised (stop words and vague words removed, light stemming) and compared to each
baseline item. ``n`` = shared terms, ``N`` = request terms, ratio = n / N.
1. N < 2                                    -> AMBIGUOUS (too short), confidence low (score 0).
2. No approved baseline / empty baseline    -> AMBIGUOUS, confidence low (score 0).
3. Conflict: an explicit exclusion matches strongly (n >= 2, ratio >= 0.3) AND an approved item matches
   strongly (n >= 3, or n >= 2 with ratio >= 0.5) with n_pos >= n_exc - 1, and the exclusion match contains
   at least one term the approved item does not cover -> AMBIGUOUS (conflict ``approved_vs_exclusion``),
   confidence low.
4. Strong exclusion that dominates           -> OUT_OF_SCOPE; score = n_exc / N (high >= 0.6, else medium).
5. Contradictory approved items (one approved item mentions the requested terms in a negated / limiting
   way - "no", "not", "without", "except", ... - while another approved item or a limitation affirms
   them)                                     -> AMBIGUOUS (conflict), confidence low.
6. Strong match with an unconfirmed item     -> AMBIGUOUS, confidence medium.
7. Strong approved match covering the request (<= 2 uncovered terms, or <= 3 when no additive wording)
                                             -> IN_SCOPE; score = ratio (high >= 0.6, else medium).
   Partial / weak approved match             -> AMBIGUOUS; score = ratio (medium if strong, else low).
8. Nothing related                           -> OUT_OF_SCOPE; score = min(0.55, 1 - best ratio of any
   item) - absence of evidence is weaker than an explicit exclusion, so it is capped at medium.

Gemini (optional, mode auto/gemini) can only *agree* with the rules (its explanation is appended) or
*disagree*, which downgrades the result to AMBIGUOUS. It never supplies estimates, requirement codes
outside the baseline, money, dates or approvals, and its output is validated by a Pydantic schema.

Workflow (internal DB status -> presented state)
-----------------------------------------------
proposed -> DRAFT, under_review -> UNDER_FREELANCER_REVIEW, awaiting_client -> AWAITING_CLIENT_APPROVAL,
needs_clarification / clarification_requested -> NEEDS_CLARIFICATION, approved -> APPROVED,
rejected -> REJECTED, withdrawn -> WITHDRAWN, in_scope -> IN_SCOPE. Allowed transitions live in
``ACTION_RULES``; anything else is rejected with ``change_request_invalid_transition``. Only a client
decision in the portal, or the freelancer recording an explicit client approval with a note, approves a
request - and approval runs in one DB transaction (new requirement, acceptance tests, evidence-ledger
entry, new agreement version built from the previous approved snapshot, events).
"""
from __future__ import annotations

import copy
import hashlib
import math
import re
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Iterable, Literal, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..exceptions import BriefReadyError, ConflictError, GeminiAPIError, GeminiUnavailableError
from ..models import (
    AcceptanceTestRecord,
    ApprovedBriefVersionRecord,
    BriefRecord,
    ChangeRequestRecord,
    DecisionRecord,
    EvidenceRecord,
    FreelancerProfileRecord,
    GitHubConnectionRecord,
    GitHubRepositoryMappingRecord,
    GitHubWebhookEventRecord,
    JiraConnectionRecord,
    JiraProjectMappingRecord,
    JiraWebhookEventRecord,
    MeetingItemEventRecord,
    MeetingSuggestionRecord,
    RequirementRecord,
    ScenarioRecord,
    ScopeChangeEventRecord,
)
from ..schemas import (
    AnalyzeChangeRequestInput,
    ChangeRequestActionInput,
    ClarificationQuestionSchema,
    DecideChangeRequestInput,
    ScopeEvidenceItemSchema,
    ScopeIntegrationScanResponse,
    ScopeIntegrationStatusSchema,
    ScopeReferenceSchema,
)
from ..schemas_scope import (
    ESTIMATE_UNAVAILABLE_SENTENCE,
    AnalysisBaselineSchema,
    AnalysisHistoryEntrySchema,
    BaselineRefSchema,
    BaselineRequirementSchema,
    BriefClauseSchema,
    BudgetImpactSchema,
    ChangeRequestDetailSchema,
    ChangeRequestEventDetailSchema,
    ClientChangeRequestDetailSchema,
    ClientImpactViewSchema,
    EffortEstimateSchema,
    ImpactProposalEditInput,
    ImpactProposalSchema,
    InfoItemSchema,
    ScopeAnalysisSchema,
    ScopeIntakeFields,
    ScopeRadarDashboardSchema,
    ScopeVersionSchema,
    TechnicalImpactItemSchema,
    TimelineImpactSchema,
)
from ..security import sanitize_untrusted_text
from .agreement_service import AgreementService, compute_canonical_sha256
from .gemini_service import GeminiService
from .indic_terms import DV_END, DV_START, devanagari_tokens, dv, english_gloss, has_devanagari

FINAL_STATUSES = {"approved", "rejected", "withdrawn"}
OPEN_STATUSES = {"proposed", "under_review", "needs_clarification", "clarification_requested", "awaiting_client"}
ALL_STATUSES = OPEN_STATUSES | FINAL_STATUSES | {"in_scope"}
BR_CODE_RE = re.compile(r"\bBR-\d{3,}\b", re.IGNORECASE)
EXCERPT_LIMIT = 600

WORKFLOW_STATE = {
    "proposed": "DRAFT",
    "under_review": "UNDER_FREELANCER_REVIEW",
    "awaiting_client": "AWAITING_CLIENT_APPROVAL",
    "needs_clarification": "NEEDS_CLARIFICATION",
    "clarification_requested": "NEEDS_CLARIFICATION",
    "approved": "APPROVED",
    "rejected": "REJECTED",
    "withdrawn": "WITHDRAWN",
    "in_scope": "IN_SCOPE",
}

# action -> (statuses it may start from, classifications it applies to (None = any))
ACTION_RULES: dict[str, tuple[set[str], Optional[set[str]]]] = {
    "review": ({"proposed", "clarification_requested"}, {"OUT_OF_SCOPE"}),
    "edit_proposal": ({"proposed", "under_review", "clarification_requested", "needs_clarification"}, {"OUT_OF_SCOPE"}),
    "update_estimate": (set(OPEN_STATUSES), {"OUT_OF_SCOPE", "AMBIGUOUS"}),
    "send_to_client": ({"proposed", "under_review", "needs_clarification", "clarification_requested"}, {"OUT_OF_SCOPE"}),
    "request_clarification": ({"proposed", "under_review", "needs_clarification", "clarification_requested"}, None),
    "record_client_approval": (set(OPEN_STATUSES), {"OUT_OF_SCOPE"}),
    "reject": (set(OPEN_STATUSES), None),
    "withdraw": (ALL_STATUSES - {"approved", "withdrawn"}, None),
    "link_requirement": ({"in_scope", "proposed", "under_review", "needs_clarification", "clarification_requested"}, None),
    "mark_in_scope": (set(OPEN_STATUSES), {"OUT_OF_SCOPE", "AMBIGUOUS"}),
    "mark_out_of_scope": (set(OPEN_STATUSES) | {"in_scope"}, {"IN_SCOPE", "AMBIGUOUS"}),
    "reopen": ({"rejected", "withdrawn", "in_scope"}, None),
    # Re-run the classification with the client's clarification answer (see ScopeCreepService.reanalyze).
    "reanalyze": ({"clarification_requested", "needs_clarification"}, None),
}

_STOPWORDS = {
    "the", "and", "for", "with", "from", "that", "this", "these", "those", "want", "wants", "need", "needs",
    "also", "website", "site", "app", "application", "system", "feature", "features", "please", "should",
    "would", "could", "can", "will", "able", "have", "has", "had", "into", "onto", "our", "your", "their",
    "them", "they", "there", "here", "some", "any", "all", "more", "add", "adding", "added", "new", "make",
    "like", "just", "only", "too", "very", "page", "pages", "screen", "user", "users", "customer",
    "customers", "client", "clients", "via", "using", "use", "allow", "allows", "let", "lets", "get",
    "when", "then", "given", "who", "what", "which", "where", "how", "are", "was", "were", "been", "being",
    "its", "it's", "not", "but", "out", "scope", "phase", "v1", "support", "supports", "option", "options",
    # vague words that carry no scope meaning on their own
    "better", "best", "good", "great", "nice", "nicer", "improve", "improved", "improvement", "fix", "fixes",
    "stuff", "thing", "things", "something", "hmm", "okay", "change", "changes", "update", "updates", "tweak",
    "tweaks", "small", "quick", "simple", "asap", "request", "requests", "item", "items",
}
# Pronouns / fillers that are not stopwords for matching but say nothing about WHAT is requested. Only used to
# decide whether an unmatched request carries enough evidence to be called OUT_OF_SCOPE.
_FILLER_TOKENS = {
    "you", "your", "yours", "we", "our", "ours", "us", "me", "mine", "bit", "lot", "lots", "kind", "sort", "way",
    "ways", "maybe", "perhaps", "etc", "now", "soon", "again", "really", "much", "many", "few", "think", "look",
    "feel", "idea", "fine", "done", "did", "does", "doe", "anything", "everything", "else", "abit", "somehow",
}
# Words that signal the client is asking for something extra.
_ADDITIVE_SIGNALS = re.compile(
    r"\b(add|adding|another|extra|additional|new|also|integrate|integration|plus|as well|on top)\b", re.I
)
_NEGATION = r"\b(?:no|not|without|never|exclud\w*|except|cannot|won't)\b"
# Hindi / Marathi equivalents (Devanagari, nukta-tolerant). See indic_terms.py for the scope of this support.
_DV_ADDITIVE = re.compile(
    DV_START + "(?:" + dv("भी|और|अतिरिक्त|एक और|नया|नई|नए|जोड|जोडना|जोडें|जोडिए|जोड दें|अलावा|नवीन|नवी|नवा|"
                          "अजून|आणखी|जोडा|जोडू|जोडायचे|देखील|सुद्धा") + ")" + DV_END
)
_DV_ACCEPTANCE = re.compile(
    DV_START + "(?:" + dv("चाहिए|जरूरी|आवश्यक|पाहिजे|हवे|हवी|हवं|असावे|असायला|सक्षम|ताकि|जेणेकरून|प्रत्येक|हर|"
                          "कम से कम|किमान|के अंदर|च्या आत") + ")" + DV_END
)

# Known work categories -> (keywords, min hours, max hours, dependency hints). Only used when matched.
_ESTIMATE_CATEGORIES: list[tuple[str, tuple[str, ...], float, float, list[str]]] = [
    ("realtime", ("live chat", "chat", "websocket", "real-time", "realtime", "video call", "messaging"), 16, 28,
     ["Real-time messaging backend", "Notification & moderation controls"]),
    ("payments", ("payment", "subscription", "wallet", "refund", "stripe", "razorpay", "upi", "invoice", "billing"),
     12, 20, ["Payment provider webhooks", "Failure / refund state handling"]),
    ("integration", ("erp", "quickbooks", "salesforce", "hubspot", "zapier", "api sync", "sync", "crm", "webhook"),
     14, 26, ["Third-party API credentials and sandbox", "Error handling & retries"]),
    ("location", ("gps", "map", "maps", "geolocation", "live tracking", "fleet"), 14, 24,
     ["Maps / location provider", "Background location permissions"]),
    ("reporting", ("analytics", "dashboard", "report", "reports", "export", "csv", "chart"), 8, 16,
     ["Reporting queries", "Role permission checks"]),
    ("auth", ("login", "sign in", "signup", "sso", "otp", "2fa", "oauth", "google login", "password"), 6, 12,
     ["Identity provider configuration", "Session / security review"]),
    ("notifications", ("email", "sms", "whatsapp", "push notification", "notification", "reminder"), 6, 12,
     ["Messaging provider account", "Template & opt-out handling"]),
    ("localization", ("language", "translation", "multilingual", "hindi", "marathi", "localization"), 8, 16,
     ["Translation content", "Locale QA"]),
    ("mobile", ("android", "ios", "mobile app", "play store", "app store"), 40, 80,
     ["App store accounts", "Device QA matrix"]),
    ("search", ("search", "filter", "filters", "sort"), 6, 12, ["Indexing / query tuning"]),
    ("ui", ("design", "theme", "dark mode", "layout", "animation", "redesign", "branding", "logo"), 4, 10,
     ["Design review", "Visual regression QA"]),
    ("content", ("blog", "cms", "faq", "content", "upload", "gallery", "image"), 6, 12, ["Content model & admin UI"]),
]

# Technical-impact areas -> keywords. A hit marks the area "indicated"; otherwise "to_be_assessed".
_TECH_SIGNALS: dict[str, tuple[str, ...]] = {
    "architecture": ("real-time", "realtime", "websocket", "offline", "multi-tenant", "microservice", "mobile app",
                     "android", "ios", "architecture", "migration", "rewrite", "live chat"),
    "api": ("api", "endpoint", "webhook", "integration", "integrate", "sync", "rest", "graphql"),
    "database": ("store", "save", "history", "record", "records", "report", "export", "import", "data", "field",
                 "database", "upload", "profile", "audit", "points", "ledger"),
    "integration": ("stripe", "razorpay", "paypal", "quickbooks", "salesforce", "hubspot", "zapier", "erp", "crm",
                    "whatsapp", "sms", "twilio", "slack", "maps", "payment", "sso", "oauth", "google"),
    "infrastructure": ("hosting", "server", "scale", "scaling", "cdn", "storage", "video", "streaming",
                       "push notification", "queue", "cron", "backup", "performance", "load"),
}

_ROLE_RE = re.compile(
    r"\b(users?|buyers?|sellers?|admins?|administrators?|customers?|clients?|staff|managers?|visitors?|members?|"
    r"guests?|teams?|owners?|drivers?|agents?|students?|teachers?|patients?|doctors?|vendors?|employees?|baristas?|"
    r"partners?|operators?|editors?|roles?)\b", re.I)
_LOCATION_RE = re.compile(
    r"\b(page|pages|screen|screens|dashboard|portal|checkout|cart|header|footer|menu|sidebar|form|modal|email|"
    r"admin|app|website|site|mobile|android|ios|web|report|tab|settings|profile|history)\b", re.I)
_ACCEPTANCE_RE = re.compile(
    r"\b(should|must|so that|expect\w*|able to|needs? to|has to|within|at least|no more than|every|each)\b", re.I)
_PROVIDER_RE = re.compile(
    r"\b(stripe|razorpay|paypal|quickbooks|salesforce|hubspot|zapier|twilio|whatsapp|google|apple|microsoft|"
    r"slack|sendgrid|mailchimp|shopify|xero|zoho|firebase|aws|azure)\b", re.I)

_RECOMMENDED_ACTION = {
    "in_scope": "link_to_requirement",
    "needs_clarification": "ask_client_clarification",
    "needs_clarification_sent": "await_client_clarification",
    "clarification_requested": "answer_client_clarification",
    "proposed": "send_change_request",
    "under_review": "send_change_request",
    "proposed_no_estimate": "add_estimate_then_send",
    "awaiting_client": "await_client_decision",
    "client_answered": "reanalyze_with_client_answer",
    "approved": "plan_approved_change",
    "rejected": "no_action",
    "withdrawn": "no_action",
}

_POLARITY = {
    "requirement": "supports", "acceptance_criterion": "supports", "deliverable": "supports",
    "approved_change": "supports", "out_of_scope": "excludes", "unresolved_requirement": "unconfirmed",
    "constraint": "context", "decision": "context", "no_match": "none",
}


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _stem(word: str) -> str:
    for suffix in ("ings", "ing", "ies", "ers", "ed", "es", "er", "s"):
        if len(word) > len(suffix) + 3 and word.endswith(suffix):
            return word[: -len(suffix)] + ("y" if suffix == "ies" else "")
    return word


def tokenize(text: str) -> set[str]:
    tokens = {
        _stem(w)
        for w in re.findall(r"[a-z0-9][a-z0-9\-]{2,}", (text or "").lower())
        if w not in _STOPWORDS and not w.isdigit()
    }
    if has_devanagari(text):
        # Hindi / Marathi: glossary words compare with the English scope vocabulary; other content words are
        # kept as Devanagari tokens so a Devanagari scope still compares with a Devanagari request.
        english, native = devanagari_tokens(text)
        tokens |= {_stem(w) for w in english if w not in _STOPWORDS} | native
    return tokens


def _keyword_text(text: str) -> str:
    """Lower-cased text for keyword tables; Devanagari glossary words are replaced by their English term."""
    return english_gloss(text) if has_devanagari(text) else (text or "").lower()


def _clip(text: Optional[str], limit: int = 280) -> Optional[str]:
    if not text:
        return None
    text = " ".join(str(text).split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _verbatim(text: Optional[str], limit: int = EXCERPT_LIMIT) -> Optional[str]:
    """A verbatim excerpt: the stripped source text or a prefix of it (never re-worded, no ellipsis)."""
    if not text:
        return None
    s = str(text).strip()
    return s[:limit] if s else None


def _dedupe_key_for_text(title: str, text: str) -> str:
    norm = " ".join(sorted(tokenize(f"{title} {text}"))) or " ".join(f"{title} {text}".lower().split())
    return "text:" + hashlib.sha256(norm.encode("utf-8")).hexdigest()[:40]


def _kw_hits(text: str, keywords: Iterable[str]) -> list[str]:
    lower = f" {_keyword_text(text)} "
    return [k for k in keywords if re.search(rf"(?<![a-z]){re.escape(k)}(?![a-z])", lower)]


def _label(score: float, *, high: float = 0.6, medium: float = 0.35) -> Literal["high", "medium", "low"]:
    return "high" if score >= high else ("medium" if score >= medium else "low")


@dataclass
class ScopeItem:
    kind: str
    reference: Optional[str]
    source_id: Optional[str]
    title: str
    texts: list[str]
    tokens: set[str]
    positive: bool  # does matching this item mean "covered by scope"?
    label: str

    @property
    def quote(self) -> Optional[str]:
        return _verbatim(self.texts[-1] if self.texts else None)

    @property
    def raw(self) -> str:
        return " \n ".join(self.texts).lower()

    def best_clause(self, terms: Iterable[str]) -> Optional[str]:
        terms = set(terms)
        best, best_n = None, -1
        for t in self.texts:
            n = len(tokenize(t) & terms)
            if n > best_n:
                best, best_n = t, n
        return _verbatim(best)


@dataclass
class ScopeReference:
    basis: Literal["approved_agreement", "no_approved_baseline"]
    version_id: Optional[str]
    version_number: Optional[int]
    version_hash: Optional[str]
    version_status: Optional[str]
    approved_at: Optional[str]
    integrity_valid: Optional[bool]
    snapshot: dict
    items: list[ScopeItem] = field(default_factory=list)

    @property
    def requirement_codes(self) -> list[str]:
        return [i.reference for i in self.items if i.kind == "requirement" and i.reference]

    @property
    def approved_change_ids(self) -> list[str]:
        return [i.source_id for i in self.items if i.kind == "approved_change" and i.source_id]

    def baseline_ref(self) -> BaselineRefSchema:
        return BaselineRefSchema(
            basis=self.basis, version_id=self.version_id, version_number=self.version_number,
            version_hash=self.version_hash, version_status=self.version_status, approved_at=self.approved_at,
            integrity_valid=self.integrity_valid, approved_change_ids=self.approved_change_ids,
        )

    def to_schema(self) -> ScopeReferenceSchema:
        return ScopeReferenceSchema(
            basis=self.basis,
            version_number=self.version_number,
            version_status=self.version_status,
            approved_at=self.approved_at,
            confirmed_requirement_count=sum(1 for i in self.items if i.kind == "requirement"),
            acceptance_criteria_count=sum(1 for i in self.items if i.kind == "acceptance_criterion"),
            out_of_scope_count=sum(1 for i in self.items if i.kind == "out_of_scope"),
            approved_change_count=sum(1 for i in self.items if i.kind == "approved_change"),
            budget_range=self.snapshot.get("budgetRange"),
            target_deadline=self.snapshot.get("targetDeadline"),
            requirement_codes=self.requirement_codes,
        )


@dataclass
class Classification:
    classification: Literal["IN_SCOPE", "OUT_OF_SCOPE", "AMBIGUOUS"]
    confidence: Literal["high", "medium", "low"]
    explanation: str
    related_codes: list[str]
    evidence: list[dict]
    questions: list[dict]
    matched_code: Optional[str]
    estimate_category: Optional[str] = None
    estimate_hours: float = 0.0
    dependencies: list[str] = field(default_factory=list)
    analysis_mode: str = "rules"
    confidence_score: float = 0.0
    confidence_basis: str = ""
    conflicts: list[dict] = field(default_factory=list)
    estimate_range: tuple[int, int] = (0, 0)
    no_baseline: bool = False


def _final_brief_list(fb: dict, *keys: str) -> list[str]:
    for k in keys:
        v = fb.get(k)
        if isinstance(v, list):
            return [str(x) for x in v if str(x).strip()]
    return []


def _err(message: str, code: str, status_code: int = 422) -> BriefReadyError:
    return BriefReadyError(message, status_code=status_code, code=code)


class ScopeCreepService:
    # ------------------------------------------------------------------ baseline

    @staticmethod
    def _approved_version(db: Session, brief_id: str) -> Optional[ApprovedBriefVersionRecord]:
        return db.scalars(
            select(ApprovedBriefVersionRecord)
            .where(ApprovedBriefVersionRecord.brief_id == brief_id, ApprovedBriefVersionRecord.status == "approved")
            .order_by(ApprovedBriefVersionRecord.version_number.desc())
        ).first()

    @staticmethod
    def resolve_reference(db: Session, brief: BriefRecord) -> ScopeReference:
        """Only the latest *approved* agreement version (plus client-approved change requests) is baseline."""
        approved = ScopeCreepService._approved_version(db, brief.id)
        if approved is not None:
            snapshot = dict(approved.canonical_snapshot_json or {})
            ref = ScopeReference(
                basis="approved_agreement",
                version_id=approved.id,
                version_number=approved.version_number,
                version_hash=approved.sha256_hash,
                version_status=approved.status,
                approved_at=approved.client_approved_at or approved.freelancer_approved_at,
                integrity_valid=compute_canonical_sha256(approved.canonical_snapshot_json or {}) == approved.sha256_hash,
                snapshot=snapshot,
            )
            ref.items = ScopeCreepService._collect_items(db, brief, snapshot, approved.version_number)
        else:
            ref = ScopeReference(
                basis="no_approved_baseline", version_id=None, version_number=None, version_hash=None,
                version_status=None, approved_at=None, integrity_valid=None, snapshot={},
            )
            # Client-approved change requests are still approved scope even without a signed version.
            ref.items = ScopeCreepService._approved_change_items(db, brief)
        return ref

    @staticmethod
    def _approved_change_items(db: Session, brief: BriefRecord) -> list[ScopeItem]:
        items = []
        for cr in db.scalars(
            select(ChangeRequestRecord).where(
                ChangeRequestRecord.brief_id == brief.id, ChangeRequestRecord.status == "approved"
            ).order_by(ChangeRequestRecord.created_at.asc())
        ).all():
            items.append(ScopeItem(
                "approved_change", cr.id, cr.id, cr.title, [cr.title, cr.request_text],
                tokenize(f"{cr.title} {cr.request_text}"), True, f"Approved change request {cr.id}",
            ))
        return items

    @staticmethod
    def _collect_items(db: Session, brief: BriefRecord, snap: dict, version_number: Optional[int]) -> list[ScopeItem]:
        v = f"Agreement v{version_number}" if version_number else "Agreement"
        items: list[ScopeItem] = []
        for r in snap.get("confirmedRequirements") or []:
            texts = [str(r.get(k)) for k in ("title", "explanation", "sourceEvidence") if str(r.get(k) or "").strip()]
            items.append(ScopeItem(
                "requirement", r.get("code"), r.get("id"), str(r.get("title") or ""), texts,
                tokenize(" ".join(texts)), True, f"{v} · confirmed requirement {r.get('code') or ''}".strip(),
            ))
        for r in snap.get("unresolvedItemsSeparate") or []:
            texts = [str(r.get(k)) for k in ("title", "explanation", "sourceEvidence") if str(r.get(k) or "").strip()]
            items.append(ScopeItem(
                "unresolved_requirement", r.get("code"), r.get("id"), str(r.get("title") or ""), texts,
                tokenize(" ".join(texts)), False, f"{v} · unconfirmed item {r.get('code') or ''}".strip(),
            ))
        confirmed_codes = {i.reference for i in items if i.kind == "requirement"}
        for t in db.scalars(select(AcceptanceTestRecord).where(AcceptanceTestRecord.brief_id == brief.id)).all():
            if t.requirement_code not in confirmed_codes or t.test_status == "needs_clarification":
                continue
            clause = f"Given {t.given_clause}, when {t.when_clause}, then {t.then_clause}"
            items.append(ScopeItem(
                "acceptance_criterion", t.requirement_code, t.id, t.requirement_title, [clause],
                tokenize(f"{t.requirement_title} {t.when_clause} {t.then_clause}"), True,
                f"Acceptance test for {t.requirement_code}",
            ))
        fb = snap.get("finalBrief") or {}
        for idx, d in enumerate(_final_brief_list(fb, "deliverables")):
            items.append(ScopeItem("deliverable", None, f"finalBrief.deliverables[{idx}]", _clip(d, 160) or d, [d],
                                   tokenize(d), True, f"{v} · deliverable"))
        for idx, a in enumerate(_final_brief_list(fb, "acceptanceCriteria", "acceptance_criteria")):
            items.append(ScopeItem("acceptance_criterion", None, f"finalBrief.acceptanceCriteria[{idx}]",
                                   _clip(a, 160) or a, [a], tokenize(a), True, f"{v} · acceptance criterion"))
        for idx, o in enumerate(_final_brief_list(fb, "outOfScope", "out_of_scope", "rejectedFeatures", "rejected_features")):
            items.append(ScopeItem("out_of_scope", None, f"finalBrief.outOfScope[{idx}]", _clip(o, 160) or o, [o],
                                   tokenize(o), False, f"{v} · explicitly out of scope"))
        for idx, c in enumerate(_final_brief_list(fb, "assumptionsAndLimitations", "assumptions_and_limitations")):
            items.append(ScopeItem("constraint", None, f"finalBrief.assumptionsAndLimitations[{idx}]",
                                   _clip(c, 160) or c, [c], tokenize(c), False, f"{v} · assumption / limitation"))
        for d in db.scalars(select(DecisionRecord).where(
                DecisionRecord.brief_id == brief.id, DecisionRecord.status == "answered")).all():
            if not (d.resolved_answer or "").strip():
                continue
            texts = [d.title, d.resolved_answer]
            items.append(ScopeItem("decision", None, d.id, d.title, texts, tokenize(" ".join(texts)), False,
                                   "Confirmed decision"))
        items.extend(ScopeCreepService._approved_change_items(db, brief))
        return items

    # ------------------------------------------------------------------ classification

    @staticmethod
    def _estimate(text: str) -> tuple[Optional[str], float, list[str], tuple[int, int]]:
        lower = f" {_keyword_text(text)} "
        for name, keywords, lo, hi, deps in _ESTIMATE_CATEGORIES:
            if any(re.search(rf"(?<![a-z]){re.escape(k)}(?![a-z])", lower) for k in keywords):
                return name, round((lo + hi) / 2.0, 1), deps, (int(lo), int(hi))
        return None, 0.0, [], (0, 0)

    @staticmethod
    def _negated_terms(item: ScopeItem, terms: Iterable[str]) -> set[str]:
        # The negation must govern the term within the same clause (only spaces / commas / "or" / "and" in
        # between, at most 3 words) - it never reaches across sentence punctuation or separate texts.
        out = set()
        for text in item.texts:
            for clause in re.split(r"[.;:!?\n()]+", text.lower()):
                for term in terms:
                    if re.search(_NEGATION + r"(?:[ \t,/]+[\w\-]+){0,3}?[ \t,/]+" + re.escape(term), clause):
                        out.add(term)
        return out

    @staticmethod
    def classify(ref: ScopeReference, title: str, text: str) -> Classification:
        full = f"{title} {text}"
        req_tokens = tokenize(text) | tokenize(title if title.lower() not in {"new client request", "new request from client"} else "")
        n_req = max(1, len(req_tokens))
        scored: list[tuple[int, ScopeItem, list[str]]] = []
        for item in ref.items:
            overlap = req_tokens & item.tokens
            if overlap:
                scored.append((len(overlap), item, sorted(overlap)))
        scored.sort(key=lambda s: (-s[0], 0 if s[1].kind == "requirement" else 1))
        positives = [s for s in scored if s[1].positive]
        exclusions = [s for s in scored if s[1].kind == "out_of_scope"]
        unresolved = [s for s in scored if s[1].kind == "unresolved_requirement"]
        context = [s for s in scored if s[1].kind in {"constraint", "decision"} and s[0] >= 2]
        has_scope = any(i.kind in {"requirement", "deliverable", "approved_change"} for i in ref.items)
        known_codes = set(ref.requirement_codes)
        best_any_ratio = (scored[0][0] / n_req) if scored else 0.0

        def ev(entries: Iterable[tuple[int, ScopeItem, list[str]]], limit: int = 4) -> list[dict]:
            out = []
            for n, item, terms in list(entries)[:limit]:
                excerpt = item.best_clause(terms)
                out.append({
                    "kind": item.kind, "reference": item.reference, "title": item.title, "quote": excerpt,
                    "overlap_terms": terms[:8], "source_kind": item.kind, "source_id": item.source_id,
                    "source_label": item.label, "excerpt": excerpt, "polarity": _POLARITY.get(item.kind, "context"),
                    "match_score": round(min(1.0, n / n_req), 3),
                })
            return out

        def no_match(title_txt: str) -> list[dict]:
            return [{"kind": "no_match", "reference": None, "title": title_txt, "quote": None, "overlap_terms": [],
                     "source_kind": "no_match", "source_id": None, "source_label": title_txt, "excerpt": None,
                     "polarity": "none", "match_score": 0.0}]

        def codes(entries: Iterable[tuple[int, ScopeItem, list[str]]]) -> list[str]:
            seen: list[str] = []
            for _n, item, _t in entries:
                ref_code = (item.reference or "").upper()
                if ref_code and ref_code in known_codes and ref_code not in seen:
                    seen.append(ref_code)
            return seen[:5]

        cat, hours, deps, rng = ScopeCreepService._estimate(full)

        def result(cls, conf, expl, related, evidence, questions, matched, *, score, basis, conflicts=None,
                   with_estimate=False, no_baseline=False) -> Classification:
            evidence = list(evidence) + [e for e in ev(context, 2) if e not in evidence]
            return Classification(
                cls, conf, expl, related, evidence, questions, matched,
                cat, hours if with_estimate else 0.0, deps if cls != "IN_SCOPE" else [], "rules",
                round(max(0.0, min(1.0, score)), 3), basis, conflicts or [], rng if with_estimate else (0, 0),
                no_baseline,
            )

        if len(req_tokens) < 2:
            return result(
                "AMBIGUOUS", "low",
                "The request is too short to compare against the approved scope. Ask the client for more detail.",
                [], no_match("Not enough detail to compare"),
                [{"code": "describe_expected_behaviour", "text": "Could you describe what should happen, who uses it and where it appears?", "params": {}}],
                None, score=0.0, basis=f"Only {len(req_tokens)} meaningful term(s) in the request; at least 2 are needed.",
            )

        if ref.basis != "approved_agreement":
            return result(
                "AMBIGUOUS", "low",
                "No approved scope version exists yet (no agreement version signed by both parties), so this request "
                "cannot be classified as in or out of scope. Drafts and pending versions are never used as the baseline.",
                [], no_match("No approved agreement version"),
                [{"code": "no_approved_scope", "text": "Should this be included in the first agreed version of the scope?", "params": {}}],
                None, score=0.0, basis="No approved baseline: rule forces AMBIGUOUS.", no_baseline=True,
            )

        if not has_scope:
            return result(
                "AMBIGUOUS", "low",
                "The approved version contains no confirmed requirements or deliverables to compare against.",
                [], no_match("No confirmed requirements in the approved scope"),
                [{"code": "no_approved_scope", "text": "Should this be included in the first agreed version of the scope?", "params": {}}],
                None, score=0.0, basis="Approved baseline is empty: rule forces AMBIGUOUS.",
            )

        best_pos = positives[0] if positives else None
        if best_pos and best_pos[0] == 1 and 1 / n_req < 0.34:
            best_pos = None  # a single shared generic word (e.g. "buyer") is not a real relation
        best_exc = exclusions[0] if exclusions else None

        def strong_pos(entry) -> bool:
            return bool(entry) and (entry[0] >= 3 or (entry[0] >= 2 and entry[0] / n_req >= 0.5))

        exc_strong = bool(best_exc) and best_exc[0] >= 2 and best_exc[0] / n_req >= 0.3

        # 3) Conflict: approved item AND explicit exclusion both match strongly, and the exclusion match is not
        #    just vocabulary the approved item already covers (the request names something the exclusion adds).
        exc_distinct = set(best_exc[2]) - best_pos[1].tokens if (best_exc and best_pos) else set()
        if exc_strong and strong_pos(best_pos) and best_pos[0] >= best_exc[0] - 1 and exc_distinct:
            label = best_pos[1].reference or best_pos[1].title
            return result(
                "AMBIGUOUS", "low",
                f"Conflicting evidence: the request matches approved item {label} (“{best_pos[1].title}”) and also "
                f"an explicit exclusion (“{best_exc[1].title}”). Confirm with the client which one applies.",
                codes(positives), ev([best_exc, best_pos] + positives[1:3]),
                [{"code": "resolve_conflict", "params": {"code": label, "title": best_exc[1].title},
                  "text": f"The approved scope includes {label} but excludes “{best_exc[1].title}”. Which one does this request fall under?"}],
                None, score=min(best_pos[0], best_exc[0]) / n_req,
                basis=f"{best_pos[0]} terms match {label} and {best_exc[0]} terms match an exclusion (of {n_req}).",
                conflicts=[{"code": "approved_vs_exclusion", "references": [x for x in [best_pos[1].reference, best_exc[1].source_id] if x],
                            "description": f"Matches approved item {label} and exclusion “{best_exc[1].title}”."}],
            )

        # 4) Request names something the agreement explicitly excludes.
        if exc_strong and (not best_pos or best_exc[0] >= best_pos[0]):
            score = best_exc[0] / n_req
            return result(
                "OUT_OF_SCOPE", _label(score),
                f"The approved scope explicitly lists this as out of scope: “{best_exc[1].title}”.",
                codes(positives), ev([best_exc] + positives[:2]), [], None,
                score=score, basis=f"{best_exc[0]} of {n_req} request terms match an explicit exclusion.",
                with_estimate=True,
            )

        # 5) Contradictory approved items (negation in one, affirmation in another / a limitation).
        strong_items = [s for s in positives if s[0] >= 2]
        for s in strong_items:
            negated = ScopeCreepService._negated_terms(s[1], s[2])
            if not negated:
                continue
            others = [o for o in strong_items if o is not s and set(o[2]) & negated
                      and not ScopeCreepService._negated_terms(o[1], set(o[2]) & negated)]
            a = s[1].reference or s[1].title
            if others or len(negated) >= max(1, len(s[2]) // 2):
                other = others[0] if others else None
                b = (other[1].reference or other[1].title) if other else None
                desc = (f"{a} limits “{', '.join(sorted(negated))}” while {b} includes it." if b
                        else f"{a} mentions “{', '.join(sorted(negated))}” only in a negated / limiting way.")
                return result(
                    "AMBIGUOUS", "low",
                    f"Conflicting evidence in the approved scope: {desc} Confirm with the client before doing any work.",
                    codes([s] + ([other] if other else [])), ev([s] + ([other] if other else []) + positives[:2]),
                    [{"code": "resolve_conflict", "params": {"code": a, "title": s[1].title},
                      "text": f"The approved scope is contradictory about “{', '.join(sorted(negated))}” ({desc}). Which applies?"}],
                    None, score=s[0] / n_req, basis=f"Negated terms {sorted(negated)} in {a}.",
                    conflicts=[{"code": "contradictory_requirements",
                                "references": [x for x in [s[1].reference or s[1].source_id, other[1].reference if other else None] if x],
                                "description": desc}],
                )
        for c in [x for x in scored if x[1].kind == "constraint"]:
            if c[0] >= 2 and c[0] / n_req >= 0.3 and strong_pos(best_pos):
                negated = ScopeCreepService._negated_terms(c[1], c[2])
                if negated:
                    label = best_pos[1].reference or best_pos[1].title
                    return result(
                        "AMBIGUOUS", "low",
                        f"Conflicting evidence: {label} covers part of this request, but an approved limitation "
                        f"(“{c[1].title}”) restricts it. Confirm with the client.",
                        codes(positives), ev([best_pos, c] + positives[1:2]),
                        [{"code": "resolve_conflict", "params": {"code": label, "title": c[1].title},
                          "text": f"{label} seems to cover this, but the limitation “{c[1].title}” restricts it. Which applies?"}],
                        None, score=min(best_pos[0], c[0]) / n_req, basis=f"Approved item {label} vs limitation with negated terms {sorted(negated)}.",
                        conflicts=[{"code": "approved_vs_constraint", "references": [x for x in [best_pos[1].reference, c[1].source_id] if x],
                                    "description": f"{label} vs limitation “{c[1].title}”."}],
                    )

        # 6) Request touches an item the client never confirmed.
        if unresolved and unresolved[0][0] >= 2 and (not best_pos or unresolved[0][0] >= best_pos[0]):
            item = unresolved[0][1]
            return result(
                "AMBIGUOUS", "medium",
                f"This relates to {item.reference or 'an item'} (“{item.title}”), which was never confirmed in the approved scope.",
                codes(positives), ev(unresolved[:2] + positives[:2]),
                [{"code": "confirm_unresolved_item", "params": {"code": item.reference or "", "title": item.title},
                  "text": f"Is {item.reference or 'this item'} (“{item.title}”) part of the agreed scope or a new addition?"}],
                None, score=unresolved[0][0] / n_req,
                basis=f"{unresolved[0][0]} of {n_req} request terms match an unconfirmed item.",
            )

        if best_pos:
            overlap_n, item, _terms = best_pos
            covered = set().union(*(s[1].tokens for s in positives[:3]))
            uncovered = sorted(req_tokens - covered)
            ratio = overlap_n / n_req
            strong = strong_pos(best_pos)
            additive = bool(_ADDITIVE_SIGNALS.search(full) or _DV_ADDITIVE.search(full))
            explicit = [c.upper() for c in BR_CODE_RE.findall(full) if c.upper() in known_codes]
            related = explicit + [c for c in codes(positives) if c not in explicit]
            label = item.reference or item.title
            basis = f"{overlap_n} of {n_req} request terms match {label}; {len(uncovered)} not covered by the approved scope."
            if strong and (len(uncovered) <= 2 or (not additive and len(uncovered) <= 3)):
                return result(
                    "IN_SCOPE", "high" if ratio >= 0.6 else "medium",
                    f"Covered by the approved scope: {label} (“{item.title}”).",
                    related[:5], ev(positives), [], related[0] if related else None,
                    score=ratio, basis=basis,
                )
            question = {
                "code": "confirm_part_of_requirement",
                "params": {"code": item.reference or "", "title": item.title, "terms": ", ".join(uncovered[:5])},
                "text": (
                    f"Is “{', '.join(uncovered[:5]) or 'this'}” part of {label} (“{item.title}”) "
                    "as already agreed, or an addition to it?"
                ),
            }
            return result(
                "AMBIGUOUS", "medium" if strong else "low",
                (
                    f"Partly matches {label} (“{item.title}”), but it also asks for "
                    f"{', '.join(uncovered[:5]) or 'details'} that the approved scope does not mention."
                ),
                related[:5], ev(positives), [question], related[0] if related else None,
                score=ratio, basis=basis,
            )

        # 8a) Nothing relates AND the request names no concrete capability: insufficient evidence, never OUT_OF_SCOPE.
        concrete = req_tokens - _FILLER_TOKENS
        if not cat and len(concrete) < 3:
            return result(
                "AMBIGUOUS", "low",
                "The request does not describe a concrete capability and nothing in the approved scope relates to "
                "it, so there is not enough evidence to call it in or out of scope. Ask the client what exactly "
                "should change.",
                [], no_match("Not enough detail to compare"),
                [{"code": "describe_expected_behaviour", "params": {},
                  "text": "Could you describe what should happen, who uses it and where it appears?"}],
                None, score=0.0,
                basis=f"Only {len(concrete)} concrete term(s), no recognised work type and no match in the approved scope.",
            )

        # 8) Nothing in the approved scope relates to the request.
        score = min(0.55, 1.0 - best_any_ratio)
        return result(
            "OUT_OF_SCOPE", _label(score),
            "Nothing in the approved scope (requirements, acceptance criteria, deliverables or approved changes) covers this request.",
            [], no_match("No related item in the approved scope"), [], None,
            score=score, basis=f"No approved item shares a meaningful term with the request (best overlap ratio {best_any_ratio:.2f}).",
            with_estimate=True,
        )

    # ------------------------------------------------------------------ analysis helpers

    @staticmethod
    def _missing_information(title: str, text: str, result: Classification) -> list[dict]:
        full = f"{title} {text}"
        gloss = _keyword_text(full)
        out: list[dict] = []
        if result.no_baseline:
            out.append({"code": "approved_baseline",
                        "text": "An approved scope version (agreement signed by both parties) to compare against."})
        if len(tokenize(full)) < 6:
            out.append({"code": "expected_behaviour", "text": "What exactly should happen, step by step."})
        if not _ROLE_RE.search(gloss):
            out.append({"code": "affected_users", "text": "Who will use it (which user roles are affected)."})
        if not _LOCATION_RE.search(gloss):
            out.append({"code": "location", "text": "Where it appears (pages, screens or platforms)."})
        if not (_ACCEPTANCE_RE.search(gloss) or _DV_ACCEPTANCE.search(full)):
            out.append({"code": "acceptance", "text": "How the client will check that it is done (acceptance criteria)."})
        if result.estimate_category in {"integration", "payments", "notifications", "location", "auth"} and not _PROVIDER_RE.search(gloss):
            out.append({"code": "third_party",
                        "text": "Which third-party service or account will be used, and who provides the credentials."})
        if result.classification == "OUT_OF_SCOPE" and not result.estimate_category:
            out.append({"code": "work_size",
                        "text": "The size of the work (number of screens, records, user roles or integrations involved)."})
        return out

    @staticmethod
    def _rate_info(db: Session, freelancer_id: str) -> Optional[tuple[float, str]]:
        """Hourly rate + currency from the freelancer profile, or None when pricing information is missing."""
        profile = db.scalars(
            select(FreelancerProfileRecord).where(FreelancerProfileRecord.freelancer_id == freelancer_id)
        ).first()
        if profile is None or not profile.hourly_rate or float(profile.hourly_rate) <= 0 or not (profile.currency_code or "").strip():
            return None
        return float(profile.hourly_rate), profile.currency_code.strip().upper()

    @staticmethod
    def _rate(db: Session, freelancer_id: str) -> tuple[float, str]:
        info = ScopeCreepService._rate_info(db, freelancer_id)
        return info if info else (0.0, "INR")

    @staticmethod
    def _timeline(low: Optional[float], high: Optional[float]) -> TimelineImpactSchema:
        if not low or not high:
            return TimelineImpactSchema(available=False, note="Timeline impact cannot be estimated until the effort is known.")
        lo_d, hi_d = max(1, math.ceil(low / 8.0)), max(1, math.ceil(high / 5.0))
        return TimelineImpactSchema(
            available=True, low_working_days=lo_d, high_working_days=hi_d,
            note=(f"About {lo_d}–{hi_d} additional working days, derived from the effort range (8 h/day best case, "
                  "5 productive h/day worst case). No calendar dates are committed before client approval."),
        )

    @staticmethod
    def _budget(low: Optional[float], high: Optional[float], rate: Optional[tuple[float, str]]) -> BudgetImpactSchema:
        if not rate:
            return BudgetImpactSchema(
                available=False,
                note="Pricing information is missing: add an hourly rate and currency to the freelancer profile to calculate the budget impact.",
            )
        if not low or not high:
            return BudgetImpactSchema(available=False, currency_code=rate[1], hourly_rate=rate[0],
                                      note="Budget impact cannot be calculated until the effort is estimated.")
        return BudgetImpactSchema(
            available=True, low_amount=round(low * rate[0], 2), high_amount=round(high * rate[0], 2),
            currency_code=rate[1], hourly_rate=rate[0],
            note=f"Range = effort hours × hourly rate ({rate[1]} {rate[0]:,.0f}/h from the freelancer profile).",
        )

    @staticmethod
    def _technical_impact(text: str, notes: Optional[dict[str, str]] = None) -> list[TechnicalImpactItemSchema]:
        out = []
        for area, kws in _TECH_SIGNALS.items():
            hits = _kw_hits(text, kws)
            out.append(TechnicalImpactItemSchema(
                area=area, status="indicated" if hits else "to_be_assessed", signals=hits[:6],
                note=(notes or {}).get(area),
            ))
        return out

    @staticmethod
    def _build_impact(*, title: str, text: str, evidence: list[dict], related_codes: list[str],
                      missing: list[dict], category: Optional[str], rng: tuple[int, int], deps: list[str],
                      rate: Optional[tuple[float, str]], project_name: str, mode: str) -> ImpactProposalSchema:
        full = f"{title} {text}"
        clauses = [
            BriefClauseSchema(source_kind=e["source_kind"], source_label=e.get("source_label") or e["source_kind"],
                              reference=e.get("reference"), text=e["excerpt"])
            for e in evidence if e.get("excerpt") and e.get("source_kind") not in {"no_match"}
        ]
        functional = [f"Adds behaviour that is not part of the approved scope: {_clip(title, 200)}."]
        for e in evidence:
            if e.get("polarity") == "supports" and e.get("reference"):
                functional.append(f"Touches the approved item {e['reference']} (“{_clip(e.get('title'), 120)}”).")
            elif e.get("polarity") == "excludes":
                functional.append(f"Reverses an explicit exclusion in the approved scope (“{_clip(e.get('title'), 160)}”).")
        functional = list(dict.fromkeys(functional))[:8]
        role_m = _ROLE_RE.search(full)
        role = f"an authorised {role_m.group(0).lower().rstrip('s')}" if role_m else "an authorised user"
        testing = [{
            "given": f"{role} is working in the approved {project_name or 'project'} scope",
            "when": f"they use the new capability “{_clip(title, 160)}”",
            "then": "the behaviour described in the approved change request is delivered exactly as specified",
        }]
        for code in related_codes[:2]:
            testing.append({
                "given": f"the existing approved requirement {code}",
                "when": "this change is delivered",
                "then": f"the acceptance tests for {code} still pass",
            })
        if category and rng[0] and rng[1]:
            low, high = float(rng[0]), float(rng[1])
            effort = EffortEstimateSchema(
                available=True, low_hours=low, high_hours=high, basis="rules", category=category,
                assumptions=[
                    f"Rule-based range for '{category}' work ({rng[0]}–{rng[1]} h); review and adjust before sending to the client.",
                    "Excludes work already covered by approved requirements.",
                ],
            )
        else:
            low = high = None
            details = [m["text"] for m in missing if m["code"] != "approved_baseline"] or [
                "The size of the work (number of screens, records, user roles or integrations involved).",
                "How the client will check that it is done (acceptance criteria).",
            ]
            effort = EffortEstimateSchema(available=False, unavailable_reason=ESTIMATE_UNAVAILABLE_SENTENCE,
                                          missing_details=details)
        risks = ["Starting work before the client approves this change risks unpaid effort."]
        if related_codes:
            risks.append(f"May affect approved requirement(s) {', '.join(related_codes[:5])}; regression testing is needed.")
        if not effort.available:
            risks.append("Effort is unknown until the missing details are clarified.")
        risks.extend(f"Depends on: {d}." for d in deps[:3])
        assumptions = list(effort.assumptions)
        if category in {"integration", "payments", "notifications", "location", "auth"}:
            assumptions.append("The client provides the third-party accounts, credentials and sandbox access.")
        return ImpactProposalSchema(
            request_summary=_clip(f"{title}: {text}", 600) or title,
            current_scope_clauses=clauses[:6],
            proposed_scope_change=_clip(f"Add to the approved scope: {title}. {text}", 1200) or title,
            functional_impact=functional,
            technical_impact=ScopeCreepService._technical_impact(full),
            dependencies=related_codes[:5],
            dependency_notes=list(deps[:6]),
            testing_impact=testing,
            timeline_impact=ScopeCreepService._timeline(low, high),
            effort=effort,
            budget=ScopeCreepService._budget(low, high, rate),
            risks=risks,
            assumptions=assumptions,
            generated_by="gemini" if mode == "gemini" else "rules",
        )

    @staticmethod
    def _build_analysis(ref: ScopeReference, result: Classification, missing: list[dict],
                        source_excerpt: Optional[str]) -> ScopeAnalysisSchema:
        evidence = [e for e in result.evidence]
        clauses = [
            BriefClauseSchema(source_kind=e["source_kind"], source_label=e["source_label"], reference=e.get("reference"),
                              text=e["excerpt"])
            for e in evidence if e.get("excerpt") and e.get("polarity") in {"supports", "excludes", "unconfirmed"}
        ]
        recommended = (
            "create_approved_baseline" if result.no_baseline
            else {"IN_SCOPE": "link_to_requirement", "OUT_OF_SCOPE": "generate_change_proposal"}.get(
                result.classification, "request_clarification")
        )
        return ScopeAnalysisSchema(
            classification=result.classification,
            baseline=ref.baseline_ref(),
            matching_requirement_codes=[c for c in result.related_codes if c in set(ref.requirement_codes)],
            matching_clauses=clauses,
            acceptance_criteria_refs=[c for c in clauses if c.source_kind == "acceptance_criterion"],
            evidence=[
                {k: e.get(k) for k in ("source_kind", "source_id", "reference", "source_label", "excerpt", "polarity",
                                        "overlap_terms", "match_score")}
                for e in evidence
            ],
            conflicts=result.conflicts,
            explanation=result.explanation[:4000],
            confidence=result.confidence,
            confidence_score=result.confidence_score,
            confidence_basis=result.confidence_basis[:600],
            missing_information=missing,
            clarification_questions=result.questions,
            recommended_action=recommended,
            analysis_mode="gemini" if result.analysis_mode == "gemini" else "rules",
            estimate_category=result.estimate_category,
            analysed_at=_now_iso(),
            source_excerpt=(source_excerpt or None) and source_excerpt[:4000],
        )

    # ------------------------------------------------------------------ serialisation

    @staticmethod
    def _estimate_meta(rec: ChangeRequestRecord) -> tuple[bool, Optional[str], Optional[int], Optional[int]]:
        basis = rec.estimate_basis or ""
        if rec.estimate_basis is None and rec.reference_basis is None:
            # Legacy rows (created before the radar rework) always carried a numeric estimate.
            available = rec.estimated_additional_hours > 0
            category = None
        else:
            available = bool(basis) and rec.estimated_additional_hours > 0
            category = basis.split(":", 1)[1] if ":" in basis else (basis or None)
        if not available:
            return False, category, None, None
        lo = rec.estimate_low_hours or rec.estimated_additional_hours
        hi = rec.estimate_high_hours or rec.estimated_additional_hours
        return True, category, max(1, math.ceil(lo / 8.0)), max(1, math.ceil(hi / 5.0))

    @staticmethod
    def _recommended(rec: ChangeRequestRecord, estimate_available: bool) -> str:
        if ScopeCreepService._can_reanalyze(rec) and rec.classification == "AMBIGUOUS":
            return _RECOMMENDED_ACTION["client_answered"]
        if rec.status == "needs_clarification" and (rec.reference_basis or "").startswith("no_approved_baseline"):
            return "create_approved_baseline"
        if rec.status in {"proposed", "under_review"} and not estimate_available:
            return _RECOMMENDED_ACTION["proposed_no_estimate"]
        if rec.status == "needs_clarification" and rec.freelancer_decision == "clarification_sent":
            return _RECOMMENDED_ACTION["needs_clarification_sent"]
        return _RECOMMENDED_ACTION.get(rec.status, "review")

    @staticmethod
    def _awaiting_party(rec: ChangeRequestRecord) -> Optional[str]:
        if rec.status == "awaiting_client":
            return "client"
        if rec.status == "needs_clarification":
            return "client" if rec.freelancer_decision == "clarification_sent" else "freelancer"
        if rec.status in {"proposed", "under_review", "clarification_requested"}:
            return "freelancer"
        return None

    @staticmethod
    def allowed_actions(rec: ChangeRequestRecord) -> list[str]:
        out = []
        available, *_ = ScopeCreepService._estimate_meta(rec)
        for action, (froms, classes) in ACTION_RULES.items():
            if rec.status not in froms or (classes is not None and rec.classification not in classes):
                continue
            if action == "send_to_client" and not available:
                continue
            if action == "edit_proposal" and not rec.impact_json:
                continue
            if action == "update_estimate":
                continue  # legacy API action; the UI edits the full proposal instead
            if action == "reanalyze" and not ScopeCreepService._can_reanalyze(rec):
                continue
            out.append(action)
        return out

    @staticmethod
    def _analysis_of(rec: ChangeRequestRecord) -> Optional[ScopeAnalysisSchema]:
        if not isinstance(rec.original_analysis_json, dict):
            return None
        try:
            return ScopeAnalysisSchema.model_validate(rec.original_analysis_json)
        except Exception:  # pragma: no cover - defensive: never break listing on a malformed legacy row
            return None

    @staticmethod
    def _impact_of(rec: ChangeRequestRecord) -> Optional[ImpactProposalSchema]:
        if not isinstance(rec.impact_json, dict):
            return None
        try:
            return ImpactProposalSchema.model_validate(rec.impact_json)
        except Exception:  # pragma: no cover
            return None

    @staticmethod
    def to_schema(rec: ChangeRequestRecord, *, include_events: bool = True) -> ChangeRequestDetailSchema:
        available, category, dmin, dmax = ScopeCreepService._estimate_meta(rec)
        status_val = rec.status if rec.status in ALL_STATUSES else "proposed"
        evidence = [ScopeEvidenceItemSchema(**e) for e in (rec.evidence_json or []) if isinstance(e, dict)]
        if not evidence and rec.agreement_evidence:
            evidence = [ScopeEvidenceItemSchema(kind="requirement" if rec.matched_requirement_code else "no_match",
                                                reference=rec.matched_requirement_code,
                                                title=rec.agreement_evidence[:160], quote=rec.agreement_evidence)]
        related = list(rec.related_requirement_codes_json or [])
        if not related and rec.matched_requirement_code:
            related = [rec.matched_requirement_code]
        analysis = ScopeCreepService._analysis_of(rec)
        return ChangeRequestDetailSchema(
            id=rec.id,
            brief_id=rec.brief_id,
            title=rec.title,
            request_text=rec.request_text,
            classification=rec.classification if rec.classification in {"IN_SCOPE", "OUT_OF_SCOPE", "AMBIGUOUS"} else "AMBIGUOUS",  # type: ignore[arg-type]
            matched_requirement_id=rec.matched_requirement_id,
            matched_requirement_code=rec.matched_requirement_code,
            related_requirement_codes=related,
            agreement_evidence=rec.agreement_evidence,
            evidence=evidence,
            explanation=rec.explanation,
            analysis_mode="gemini" if "gemini" in (rec.reference_basis or "") else ("rules" if rec.reference_basis else "legacy"),
            confidence=rec.confidence if rec.confidence in {"high", "medium", "low"} else "medium",  # type: ignore[arg-type]
            estimate_available=available,
            estimate_category=category,
            estimated_additional_hours=rec.estimated_additional_hours if available else 0.0,
            estimated_additional_cost=rec.estimated_additional_cost if available else 0.0,
            estimated_days_min=dmin,
            estimated_days_max=dmax,
            currency_code=rec.currency_code,
            deadline_impact=rec.deadline_impact,
            dependencies=list(rec.dependencies_json or []),
            risks=list(rec.risks_json or []),
            assumptions=list(rec.assumptions_json or []),
            clarification_questions=[
                ClarificationQuestionSchema(code=q.get("code", "custom"), text=q.get("text", ""),
                                            params={k: str(v) for k, v in (q.get("params") or {}).items()})
                for q in (rec.clarification_questions_json or []) if isinstance(q, dict)
            ],
            status=status_val,  # type: ignore[arg-type]
            recommended_action=ScopeCreepService._recommended(rec, available),
            freelancer_decision=rec.freelancer_decision,
            client_decision=rec.client_decision,
            freelancer_response=rec.freelancer_response,
            client_response=rec.client_response,
            resulting_version_number=rec.resulting_version_number,
            reference_basis=(rec.reference_basis or "").replace("+gemini", "") or None,
            reference_version_number=rec.reference_version_number,
            source=rec.source or "manual",
            source_ref=rec.source_ref,
            revision=rec.revision or 1,
            events=[
                ChangeRequestEventDetailSchema(
                    id=e.id, revision=e.revision, event_type=e.event_type, actor_role=e.actor_role,
                    actor_name=e.actor_name, from_status=e.from_status, to_status=e.to_status, note=e.note,
                    created_at=e.created_at, changes=(e.snapshot_json or {}).get("changes"),
                )
                for e in sorted(rec.events, key=lambda e: e.created_at)
            ] if include_events else [],
            created_at=rec.created_at,
            updated_at=rec.updated_at,
            workflow_state=WORKFLOW_STATE.get(status_val, "DRAFT"),  # type: ignore[arg-type]
            awaiting_party=ScopeCreepService._awaiting_party(rec),  # type: ignore[arg-type]
            allowed_actions=ScopeCreepService.allowed_actions(rec),
            priority=rec.priority or "medium",
            category=rec.category or "feature",
            submitted_by_name=rec.submitted_by_name,
            submitted_by_role=rec.submitted_by_role or "freelancer",
            related_requirement_id=rec.related_requirement_id,
            attachment_name=rec.attachment_name,
            attachment_text=rec.attachment_text,
            reference_version_id=rec.reference_version_id,
            reference_version_hash=rec.reference_version_hash,
            confidence_score=analysis.confidence_score if analysis else None,
            analysis=analysis,
            impact=ScopeCreepService._impact_of(rec),
            proposal_edited_at=rec.proposal_edited_at,
            estimate_low_hours=rec.estimate_low_hours,
            estimate_high_hours=rec.estimate_high_hours,
            missing_information=[InfoItemSchema(**m) for m in (rec.missing_information_json or []) if isinstance(m, dict)],
            source_meeting_item_id=rec.source_meeting_item_id,
            analysis_history=ScopeCreepService._analysis_history(rec),
            client_responded_at=ScopeCreepService._client_responded_at(rec) if rec.client_response else None,
        )

    @staticmethod
    def _client_responded_at(rec: ChangeRequestRecord) -> Optional[str]:
        """Timestamp of the client's latest answer / decision (portal events), if any."""
        times = [e.created_at for e in rec.events if e.actor_role == "client" and e.event_type.startswith("client_")]
        return max(times) if times else None

    @staticmethod
    def _analysis_history(rec: ChangeRequestRecord) -> list[AnalysisHistoryEntrySchema]:
        out: list[AnalysisHistoryEntrySchema] = []
        for h in rec.analysis_history_json or []:
            if not isinstance(h, dict):
                continue
            analysis = None
            if isinstance(h.get("analysis"), dict):
                try:
                    analysis = ScopeAnalysisSchema.model_validate(h["analysis"])
                except Exception:  # pragma: no cover - never break the detail view on a malformed history row
                    analysis = None
            cls = h.get("classification") or (analysis.classification if analysis else "AMBIGUOUS")
            out.append(AnalysisHistoryEntrySchema(
                analysis_round=int(h.get("analysis_round") or 1), analysis=analysis,
                classification=cls if cls in {"IN_SCOPE", "OUT_OF_SCOPE", "AMBIGUOUS"} else "AMBIGUOUS",
                replaced_at=str(h.get("replaced_at") or ""), replaced_by=h.get("replaced_by"),
                reason=str(h.get("reason") or "client_clarification"), revision=int(h.get("revision") or 1),
            ))
        return out

    @staticmethod
    def _can_reanalyze(rec: ChangeRequestRecord) -> bool:
        """Only after the client answered (portal reply / question) and only with an answer not analysed yet.

        "Not analysed yet" = the client's latest portal event is newer than the latest re-analysis. (Comparing the
        answer TEXT is wrong: a client may legitimately give the same short answer, e.g. "No", to a new question.)
        """
        answer = (rec.client_response or "").strip()
        if not answer:
            return False
        if rec.status == "clarification_requested":
            pass
        elif rec.status == "needs_clarification":
            if rec.freelancer_decision == "clarification_sent":
                return False  # waiting for the client's NEXT answer
        else:
            return False
        client_times = [e.created_at for e in rec.events if e.actor_role == "client" and e.event_type.startswith("client_")]
        if not client_times:
            return False
        analysed_times = [e.created_at for e in rec.events if e.event_type == "reanalysed"]
        return not analysed_times or max(client_times) > max(analysed_times)

    @staticmethod
    def _client_can_reply(rec: ChangeRequestRecord) -> bool:
        return rec.status == "awaiting_client" or (
            rec.status == "needs_clarification" and rec.freelancer_decision == "clarification_sent")

    @staticmethod
    def to_client_schema(rec: ChangeRequestRecord) -> ClientChangeRequestDetailSchema:
        full = ScopeCreepService.to_schema(rec, include_events=False)
        impact = full.impact
        client_impact = None
        if impact is not None and rec.status in {"awaiting_client", "clarification_requested", "approved", "rejected"}:
            client_impact = ClientImpactViewSchema(
                request_summary=impact.request_summary, current_scope_clauses=impact.current_scope_clauses,
                proposed_scope_change=impact.proposed_scope_change, functional_impact=impact.functional_impact,
                testing_impact=impact.testing_impact, timeline_impact=impact.timeline_impact,
                effort=impact.effort, budget_available=impact.budget.available, budget_low=impact.budget.low_amount,
                budget_high=impact.budget.high_amount, budget_currency=impact.budget.currency_code,
                budget_note="" if impact.budget.available else "pricing_missing",
                risks=impact.risks, assumptions=impact.assumptions,
            )
        return ClientChangeRequestDetailSchema(
            id=full.id, title=full.title, request_text=full.request_text, classification=full.classification,
            explanation=full.explanation, related_requirement_codes=full.related_requirement_codes,
            clarification_questions=full.clarification_questions, estimate_available=full.estimate_available,
            estimated_additional_hours=full.estimated_additional_hours,
            estimated_additional_cost=full.estimated_additional_cost, estimated_days_min=full.estimated_days_min,
            estimated_days_max=full.estimated_days_max, currency_code=full.currency_code, status=full.status,
            freelancer_response=full.freelancer_response, client_response=full.client_response,
            revision=full.revision, updated_at=full.updated_at, workflow_state=full.workflow_state,
            can_decide=rec.status == "awaiting_client", can_reply=ScopeCreepService._client_can_reply(rec),
            reference_version_number=rec.reference_version_number, impact=client_impact,
            client_responded_at=ScopeCreepService._client_responded_at(rec) if rec.client_response else None,
        )

    # ------------------------------------------------------------------ queries

    @staticmethod
    def list_requests(db: Session, brief_id: str) -> list[ChangeRequestDetailSchema]:
        rows = db.scalars(
            select(ChangeRequestRecord)
            .where(ChangeRequestRecord.brief_id == brief_id)
            .order_by(ChangeRequestRecord.created_at.desc())
        ).all()
        return [ScopeCreepService.to_schema(r) for r in rows]

    @staticmethod
    def list_for_client(db: Session, brief_id: str) -> list[ClientChangeRequestDetailSchema]:
        rows = db.scalars(
            select(ChangeRequestRecord)
            .where(
                ChangeRequestRecord.brief_id == brief_id,
                ChangeRequestRecord.status.in_(
                    ["awaiting_client", "clarification_requested", "needs_clarification", "approved", "rejected"]),
            )
            .order_by(ChangeRequestRecord.updated_at.desc())
        ).all()
        # Only items that were actually shared with the client (or decided by them) are visible.
        return [
            ScopeCreepService.to_client_schema(r)
            for r in rows
            if r.freelancer_decision in {"sent", "clarification_sent"} or r.client_decision != "pending"
        ]

    @staticmethod
    def summary(db: Session, brief: BriefRecord) -> ScopeRadarDashboardSchema:
        ref = ScopeCreepService.resolve_reference(db, brief)
        rate = ScopeCreepService._rate_info(db, brief.freelancer_id or "")
        all_rows = list(db.scalars(select(ChangeRequestRecord).where(ChangeRequestRecord.brief_id == brief.id)).all())
        rows = [r for r in all_rows if r.status != "withdrawn"]
        s = ScopeRadarDashboardSchema(
            reference=ref.to_schema(), currency_code=rate[1] if rate else "INR", hourly_rate=rate[0] if rate else 0.0,
            integrations=ScopeCreepService._integration_status(db, brief), pricing_available=rate is not None,
            baseline_version_id=ref.version_id, baseline_version_hash=ref.version_hash,
            baseline_requirements=[
                BaselineRequirementSchema(id=i.source_id, code=i.reference, title=i.title)
                for i in ref.items if i.kind == "requirement" and i.reference
            ],
        )
        s.withdrawn = len(all_rows) - len(rows)
        s.total = len(rows)
        for r in rows:
            available, *_ = ScopeCreepService._estimate_meta(r)
            if r.classification == "IN_SCOPE":
                s.in_scope += 1
            elif r.classification == "OUT_OF_SCOPE":
                s.out_of_scope += 1
            else:
                s.ambiguous += 1
            if r.status in {"proposed", "under_review", "needs_clarification", "clarification_requested"}:
                s.pending_change_requests += 1
            if r.status == "proposed":
                s.draft += 1
            if r.status == "under_review":
                s.under_review += 1
            if r.status in {"needs_clarification", "clarification_requested"}:
                s.pending_clarification += 1
            if r.status == "awaiting_client":
                s.awaiting_client += 1
                s.pending_approval += 1
            if r.status in OPEN_STATUSES and available:
                s.pending_hours += r.estimated_additional_hours
                s.pending_cost += r.estimated_additional_cost
            if r.status == "approved":
                s.approved += 1
                if available:
                    s.approved_hours += r.estimated_additional_hours
                    s.approved_cost += r.estimated_additional_cost
            if r.status == "rejected":
                s.rejected += 1
        s.pending_hours, s.pending_cost = round(s.pending_hours, 1), round(s.pending_cost, 2)
        s.approved_hours, s.approved_cost = round(s.approved_hours, 1), round(s.approved_cost, 2)
        return s

    @staticmethod
    def _version_schema(db: Session, v: ApprovedBriefVersionRecord, baseline_id: Optional[str]) -> ScopeVersionSchema:
        creator = db.scalars(select(ChangeRequestRecord).where(
            ChangeRequestRecord.brief_id == v.brief_id,
            ChangeRequestRecord.resulting_version_number == v.version_number)).first()
        snap = v.canonical_snapshot_json or {}
        return ScopeVersionSchema(
            id=v.id, version_number=v.version_number, status=v.status, created_at=v.created_at,
            change_summary=v.change_summary, sha256_hash=v.sha256_hash,
            integrity_valid=compute_canonical_sha256(snap) == v.sha256_hash,
            freelancer_approved_at=v.freelancer_approved_at, client_approved_at=v.client_approved_at,
            confirmed_requirement_count=len(snap.get("confirmedRequirements") or []),
            created_by_change_request_id=creator.id if creator else None,
            created_by_change_request_title=creator.title if creator else None,
            is_current_baseline=v.id == baseline_id,
        )

    @staticmethod
    def list_versions(db: Session, brief: BriefRecord) -> list[ScopeVersionSchema]:
        baseline = ScopeCreepService._approved_version(db, brief.id)
        rows = db.scalars(select(ApprovedBriefVersionRecord).where(ApprovedBriefVersionRecord.brief_id == brief.id)
                          .order_by(ApprovedBriefVersionRecord.version_number.desc())).all()
        return [ScopeCreepService._version_schema(db, v, baseline.id if baseline else None) for v in rows]

    @staticmethod
    def analysis_baseline(db: Session, brief: BriefRecord, rec: ChangeRequestRecord) -> AnalysisBaselineSchema:
        analysis = ScopeCreepService._analysis_of(rec)
        baseline = analysis.baseline if analysis else BaselineRefSchema(
            basis=(rec.reference_basis or "no_approved_baseline").replace("+gemini", "") if (rec.reference_basis or "").replace("+gemini", "") in {
                "approved_agreement", "no_approved_baseline", "pending_agreement", "current_brief"} else "no_approved_baseline",  # type: ignore[arg-type]
            version_id=rec.reference_version_id, version_number=rec.reference_version_number,
            version_hash=rec.reference_version_hash,
        )
        current = ScopeCreepService._approved_version(db, brief.id)
        ver = db.get(ApprovedBriefVersionRecord, baseline.version_id) if baseline.version_id else None
        if ver is not None and ver.brief_id != brief.id:
            ver = None
        integrity_now = (compute_canonical_sha256(ver.canonical_snapshot_json or {}) == ver.sha256_hash) if ver else None
        still = bool(current and baseline.version_id and current.id == baseline.version_id)
        if baseline.basis != "approved_agreement":
            note = "This request was analysed when no approved scope version existed; it was compared against nothing and kept AMBIGUOUS."
        elif ver is None:
            note = "The baseline version recorded for this analysis no longer exists."
        elif not integrity_now:
            note = "WARNING: the stored baseline snapshot no longer matches its SHA-256 hash."
        elif still:
            note = "The analysis used the current approved baseline."
        else:
            note = "A newer approved baseline exists; re-check this request against it if it is still open."
        return AnalysisBaselineSchema(
            change_request_id=rec.id, baseline=baseline,
            version=ScopeCreepService._version_schema(db, ver, current.id if current else None) if ver else None,
            still_current_baseline=still, integrity_valid_now=integrity_now,
            matching_clauses=analysis.matching_clauses if analysis else [], note=note,
        )

    @staticmethod
    def _integration_status(db: Session, brief: BriefRecord) -> ScopeIntegrationStatusSchema:
        repo = db.scalars(select(GitHubRepositoryMappingRecord).where(GitHubRepositoryMappingRecord.brief_id == brief.id)).first()
        jira = db.scalars(select(JiraProjectMappingRecord).where(JiraProjectMappingRecord.brief_id == brief.id)).first()
        gh_events = db.scalars(select(GitHubWebhookEventRecord).where(
            GitHubWebhookEventRecord.brief_id == brief.id, GitHubWebhookEventRecord.flagged_out_of_scope.is_(True))).all()
        jr_events = db.scalars(select(JiraWebhookEventRecord).where(
            JiraWebhookEventRecord.brief_id == brief.id, JiraWebhookEventRecord.flagged_out_of_scope.is_(True))).all()
        existing = {k for k in db.scalars(select(ChangeRequestRecord.dedupe_key).where(
            ChangeRequestRecord.brief_id == brief.id, ChangeRequestRecord.dedupe_key.is_not(None))).all()}
        unanalysed = sum(1 for e in gh_events if (k := ScopeCreepService._github_key(e)) and k not in existing)
        unanalysed += sum(1 for e in jr_events if e.issue_key and f"jira:{e.issue_key}" not in existing)
        return ScopeIntegrationStatusSchema(
            github_repo=getattr(repo, "full_name", None) if repo else None,
            github_unlinked_events=len(gh_events),
            jira_project=jira.project_key if jira else None,
            jira_unlinked_events=len(jr_events),
            unanalysed_items=unanalysed,
        )

    # ------------------------------------------------------------------ creation

    @staticmethod
    def _find_duplicate(db: Session, brief_id: str, key: str) -> Optional[ChangeRequestRecord]:
        return db.scalars(
            select(ChangeRequestRecord).where(
                ChangeRequestRecord.brief_id == brief_id,
                ChangeRequestRecord.dedupe_key == key,
                ChangeRequestRecord.status.not_in(["withdrawn"]),
            )
        ).first()

    @staticmethod
    def _add_event(db: Session, rec: ChangeRequestRecord, event_type: str, actor_role: str, *,
                   actor_name: Optional[str] = None, from_status: Optional[str] = None,
                   to_status: Optional[str] = None, note: Optional[str] = None,
                   changes: Optional[dict] = None) -> None:
        snapshot = {
            "classification": rec.classification, "status": rec.status,
            "estimatedAdditionalHours": rec.estimated_additional_hours,
            "estimateLowHours": rec.estimate_low_hours, "estimateHighHours": rec.estimate_high_hours,
            "estimatedAdditionalCost": rec.estimated_additional_cost, "currencyCode": rec.currency_code,
            "deadlineImpact": rec.deadline_impact,
        }
        if changes:
            snapshot["changes"] = changes
        evt = ScopeChangeEventRecord(
            id=_uid("sce"), change_request_id=rec.id, brief_id=rec.brief_id, revision=rec.revision or 1,
            event_type=event_type, actor_role=actor_role, actor_name=(actor_name or None) and actor_name[:190],
            from_status=from_status, to_status=to_status, note=(note or None) and note[:4000],
            snapshot_json=snapshot, created_at=_now_iso(),
        )
        db.add(evt)
        rec.events.append(evt)

    @staticmethod
    def _baseline_requirement(ref: ScopeReference, requirement_id: str) -> Optional[ScopeItem]:
        return next((i for i in ref.items if i.kind == "requirement" and requirement_id in {i.source_id, i.reference}), None)

    @staticmethod
    def _apply_estimate(rec: ChangeRequestRecord, low: Optional[float], high: Optional[float], basis: str,
                        rate: Optional[tuple[float, str]]) -> None:
        if low and high:
            mid = round((low + high) / 2.0, 1)
            rec.estimate_low_hours, rec.estimate_high_hours = round(low, 1), round(high, 1)
            rec.estimated_additional_hours = mid
            rec.estimated_additional_cost = round(mid * rate[0], 2) if rate else 0.0
            rec.estimate_basis = basis
            lo_d, hi_d = max(1, math.ceil(low / 8.0)), max(1, math.ceil(high / 5.0))
            rec.deadline_impact = (f"+{lo_d}-{hi_d} working days (estimate)" if lo_d != hi_d
                                   else f"+{lo_d} working days (estimate)")[:190]
        else:
            rec.estimate_low_hours = rec.estimate_high_hours = None
            rec.estimated_additional_hours = rec.estimated_additional_cost = 0.0
            rec.estimate_basis = ""
        if rate:
            rec.currency_code = rate[1]

    @staticmethod
    def _create(
        db: Session, *, brief: BriefRecord, freelancer_id: str, title: str, text: str, source: str,
        source_ref: Optional[str], dedupe_key: str, mode: str = "demo", hourly_rate: Optional[float] = None,
        currency_code: Optional[str] = None, actor_role: str = "freelancer", actor_name: Optional[str] = None,
        priority: str = "medium", category: str = "feature", submitted_by_name: Optional[str] = None,
        submitted_by_role: Optional[str] = None, related_requirement_id: Optional[str] = None,
        attachment_name: Optional[str] = None, attachment_text: Optional[str] = None,
        source_meeting_item_id: Optional[str] = None, source_excerpt: Optional[str] = None,
    ) -> ChangeRequestRecord:
        title = (title or "").strip()[:240] or "New request"
        text = (text or "").strip() or title
        ref = ScopeCreepService.resolve_reference(db, brief)
        linked = None
        if related_requirement_id:
            linked = ScopeCreepService._baseline_requirement(ref, related_requirement_id)
            if linked is None:
                raise _err("The related requirement must be a confirmed requirement of the approved baseline.",
                           "change_request_requirement_not_in_baseline")
        result = ScopeCreepService.classify(ref, title, text)
        result = ScopeCreepService._maybe_refine_with_gemini(brief, ref, title, text, result, mode)
        if linked is not None and linked.reference and linked.reference not in result.related_codes:
            # The human-selected related requirement is recorded as evidence, never as a classification override.
            terms = sorted(tokenize(f"{title} {text}") & linked.tokens)
            excerpt = linked.best_clause(terms)
            result.evidence.append({
                "kind": "requirement", "reference": linked.reference, "title": linked.title, "quote": excerpt,
                "overlap_terms": terms[:8], "source_kind": "requirement", "source_id": linked.source_id,
                "source_label": f"{linked.label} (selected by submitter)", "excerpt": excerpt, "polarity": "supports",
                "match_score": 0.0,
            })
            result.related_codes = (result.related_codes + [linked.reference])[:6]
        rate = ScopeCreepService._rate_info(db, freelancer_id)
        if hourly_rate and currency_code:
            rate = (float(hourly_rate), currency_code.strip().upper())
        missing = ScopeCreepService._missing_information(title, text, result)
        analysis = ScopeCreepService._build_analysis(ref, result, missing, source_excerpt)

        status = {"OUT_OF_SCOPE": "proposed", "AMBIGUOUS": "needs_clarification"}.get(result.classification, "in_scope")
        impact = None
        if result.classification == "OUT_OF_SCOPE":
            impact = ScopeCreepService._build_impact(
                title=title, text=text, evidence=result.evidence, related_codes=result.related_codes, missing=missing,
                category=result.estimate_category, rng=result.estimate_range, deps=result.dependencies, rate=rate,
                project_name=brief.name, mode=result.analysis_mode,
            )
        matched_req = None
        if result.matched_code:
            matched_req = next((r for r in brief.requirements if (r.requirement_code or "").upper() == result.matched_code.upper()), None)
        now = _now_iso()
        evidence_text = next((e.get("quote") or e.get("title") for e in result.evidence if e.get("kind") != "no_match"), None)
        rec = ChangeRequestRecord(
            id=_uid("chg"), brief_id=brief.id, freelancer_id=freelancer_id, title=title,
            request_text=text, classification=result.classification,
            matched_requirement_id=matched_req.id if matched_req else None,
            matched_requirement_code=result.matched_code,
            agreement_evidence=evidence_text or "Not covered by the approved scope.",
            explanation=result.explanation, confidence=result.confidence,
            estimated_additional_hours=0.0, estimated_additional_cost=0.0,
            currency_code=(rate[1] if rate else "INR"),
            deadline_impact=("No change to the agreed timeline" if result.classification == "IN_SCOPE"
                             else "Unknown until clarified" if result.classification == "AMBIGUOUS"
                             else "Needs an estimate from the freelancer"),
            dependencies_json=result.dependencies[:6] if result.classification != "IN_SCOPE" else [],
            risks_json=list(impact.risks) if impact else [],
            assumptions_json=list(impact.assumptions) if impact else (
                ["Compared against nothing: no approved scope version exists yet."] if result.no_baseline else []),
            status=status, freelancer_decision="pending", client_decision="pending",
            resulting_version_number=None, created_at=now, updated_at=now, source=source[:32], source_ref=source_ref,
            dedupe_key=dedupe_key, related_requirement_codes_json=result.related_codes,
            evidence_json=result.evidence, clarification_questions_json=result.questions,
            reference_version_number=ref.version_number, reference_version_id=ref.version_id,
            reference_version_hash=ref.version_hash,
            reference_basis=ref.basis + ("+gemini" if result.analysis_mode == "gemini" else ""),
            estimate_basis="", revision=1,
            priority=priority, category=category,
            submitted_by_name=((submitted_by_name or actor_name or None) and (submitted_by_name or actor_name or "")[:200]),
            submitted_by_role=submitted_by_role or actor_role,
            related_requirement_id=linked.source_id if linked else None,
            attachment_name=attachment_name, attachment_text=attachment_text,
            original_analysis_json={**analysis.model_dump(mode="json"),
                                    "original_proposal": impact.model_dump(mode="json") if impact else None},
            impact_json=impact.model_dump(mode="json") if impact else None,
            missing_information_json=missing, source_meeting_item_id=source_meeting_item_id,
        )
        if impact and impact.effort.available:
            ScopeCreepService._apply_estimate(rec, impact.effort.low_hours, impact.effort.high_hours,
                                              f"{'gemini' if result.analysis_mode == 'gemini' else 'rules'}:{result.estimate_category}",
                                              rate)
        db.add(rec)
        ScopeCreepService._add_event(db, rec, "created", actor_role, actor_name=actor_name, to_status=status,
                                     note=f"Source: {source}" + (f" ({source_ref})" if source_ref else "")
                                     + (f" · baseline v{ref.version_number}" if ref.version_number else " · no approved baseline"))
        return rec

    @staticmethod
    def _maybe_refine_with_gemini(brief: BriefRecord, ref: ScopeReference, title: str, text: str,
                                  result: Classification, mode: str) -> Classification:
        """Gemini may only agree (explanation appended) or disagree (-> AMBIGUOUS). Never estimates/codes/approvals."""
        if mode not in {"auto", "gemini"} or result.no_baseline or result.conflicts or not result.evidence:
            return result
        if result.evidence and result.evidence[0].get("title") == "Not enough detail to compare":
            return result
        gemini = GeminiService()
        if not gemini.configured and mode != "gemini":
            return result
        try:
            ctx = "\n".join(
                sanitize_untrusted_text(f"- [{i.kind}] {i.reference or ''} {i.title} ({i.quote or ''})", max_len=600)
                for i in ref.items[:80]
            )
            out = gemini.analyze_scope_creep(project_name=brief.name, approved_requirements_context=ctx,
                                             new_request_text=f"{title}: {text}")
        except (GeminiUnavailableError, GeminiAPIError):
            if mode == "gemini":
                raise
            return result
        except Exception:  # validation failures of model output are treated as "no refinement"
            return result
        suggested = out.classification if out.classification in {"IN_SCOPE", "OUT_OF_SCOPE", "AMBIGUOUS"} else None
        code = (out.matched_requirement_code or "").upper() or None
        if code and code not in set(ref.requirement_codes):
            code = None  # never accept an invented requirement code
        if suggested == result.classification:
            note = _clip(out.explanation, 600) or ""
            result.explanation = (result.explanation + (f" AI cross-check agrees: {note}" if note else ""))[:2000]
            result.analysis_mode = "gemini"
            return result
        if suggested is None:
            return result
        result.analysis_mode = "gemini"
        result.explanation = (
            f"{result.explanation} An AI cross-check suggested {suggested} instead, so the rules result was "
            "downgraded to AMBIGUOUS. Confirm with the client."
        )[:2000]
        if result.classification != "AMBIGUOUS":
            result.classification = "AMBIGUOUS"
            result.confidence = "low"
            result.estimate_hours = 0.0
            result.estimate_range = (0, 0)
            result.matched_code = None
            if not result.questions:
                result.questions = [{"code": "describe_expected_behaviour", "params": {},
                                     "text": "Could you describe what should happen, who uses it and where it appears?"}]
        return result

    @staticmethod
    def intake(db: Session, *, brief: BriefRecord, freelancer_id: str, actor_name: Optional[str],
               fields: ScopeIntakeFields, attachment_name: Optional[str] = None,
               attachment_text: Optional[str] = None, hourly_rate: Optional[float] = None,
               currency_code: Optional[str] = None) -> ChangeRequestDetailSchema:
        key = (f"{fields.source}:{fields.source_ref.strip().lower()}" if fields.source_ref
               else _dedupe_key_for_text(fields.title, fields.description))
        dup = ScopeCreepService._find_duplicate(db, brief.id, key)
        if dup is not None:
            raise ConflictError(
                f"This request was already analysed as change request {dup.id} ('{dup.title}').",
                code="change_request_duplicate",
            )
        rec = ScopeCreepService._create(
            db, brief=brief, freelancer_id=freelancer_id, title=fields.title, text=fields.description,
            source=fields.source, source_ref=fields.source_ref, dedupe_key=key, mode=fields.mode,
            hourly_rate=hourly_rate, currency_code=currency_code, actor_role="freelancer", actor_name=actor_name,
            priority=fields.priority, category=fields.category,
            submitted_by_name=fields.submitted_by_name or actor_name, submitted_by_role="freelancer",
            related_requirement_id=fields.related_requirement_id, attachment_name=attachment_name,
            attachment_text=attachment_text,
        )
        db.commit()
        db.refresh(rec)
        return ScopeCreepService.to_schema(rec)

    @staticmethod
    def analyze_request(db: Session, *, brief: BriefRecord, freelancer_id: str,
                        payload: AnalyzeChangeRequestInput, actor_name: Optional[str] = None) -> ChangeRequestDetailSchema:
        fields = ScopeIntakeFields(
            title=payload.title, description=payload.request_text, priority=payload.priority,
            category=payload.category, related_requirement_id=payload.related_requirement_id,
            source=payload.source, source_ref=payload.source_ref, submitted_by_name=payload.submitted_by_name,
            mode=payload.mode,
        )
        return ScopeCreepService.intake(db, brief=brief, freelancer_id=freelancer_id, actor_name=actor_name,
                                        fields=fields, hourly_rate=payload.hourly_rate,
                                        currency_code=payload.currency_code)

    @staticmethod
    def analyze_work_item(db: Session, *, brief: BriefRecord, title: str, text: str, source: str,
                          source_ref: str, dedupe_key: str, source_meeting_item_id: Optional[str] = None,
                          evidence_excerpt: Optional[str] = None, submitted_by_name: Optional[str] = None,
                          priority: Optional[str] = None, category: Optional[str] = None,
                          ) -> Optional[ChangeRequestRecord]:
        """
        Rule-based analysis for integration / meeting items (GitHub, Jira, Meeting Copilot).
        Returns the new ChangeRequestRecord, or None for duplicates. Does NOT commit (the caller does).
        Never approves anything: the result is a request in DRAFT / NEEDS_CLARIFICATION / IN_SCOPE.
        """
        if ScopeCreepService._find_duplicate(db, brief.id, dedupe_key) is not None:
            return None
        actor = {"github": "GitHub", "jira": "Jira", "meeting": "Meeting Copilot"}.get(source, source.capitalize())
        return ScopeCreepService._create(
            db, brief=brief, freelancer_id=brief.freelancer_id or "", title=title, text=text or title,
            source=source, source_ref=source_ref, dedupe_key=dedupe_key, mode="demo", actor_role="system",
            actor_name=actor, submitted_by_name=submitted_by_name or actor, submitted_by_role="system",
            priority=priority if priority in {"low", "medium", "high", "critical"} else "medium",
            category=category if category in {"feature", "integration", "platform", "workflow_change", "deliverable",
                                              "content", "design", "performance", "other"} else "feature",
            source_meeting_item_id=source_meeting_item_id or (source_ref if source == "meeting" else None),
            source_excerpt=evidence_excerpt,
        )

    @staticmethod
    def submit_from_client(db: Session, *, brief: BriefRecord, title: str, text: str,
                           client_name: Optional[str]) -> ClientChangeRequestDetailSchema:
        key = _dedupe_key_for_text(title, text)
        dup = ScopeCreepService._find_duplicate(db, brief.id, key)
        if dup is not None:
            raise ConflictError("You already submitted this request.", code="change_request_duplicate")
        rec = ScopeCreepService._create(
            db, brief=brief, freelancer_id=brief.freelancer_id or "", title=title, text=text,
            source="client_portal", source_ref=None, dedupe_key=key, mode="demo", actor_role="client",
            actor_name=client_name, submitted_by_name=client_name, submitted_by_role="client",
        )
        db.commit()
        db.refresh(rec)
        return ScopeCreepService.to_client_schema(rec)

    @staticmethod
    def scan_integrations(db: Session, *, brief: BriefRecord) -> ScopeIntegrationScanResponse:
        created: list[ChangeRequestRecord] = []
        skipped = scanned = 0
        for e in db.scalars(select(GitHubWebhookEventRecord).where(
                GitHubWebhookEventRecord.brief_id == brief.id,
                GitHubWebhookEventRecord.flagged_out_of_scope.is_(True))).all():
            key = ScopeCreepService._github_key(e)
            if not key:
                continue
            scanned += 1
            title = re.sub(r"^(PR|Issue) #\d+:\s*", "", e.payload_summary).strip() or e.payload_summary
            rec = ScopeCreepService.analyze_work_item(db, brief=brief, title=f"GitHub: {title}"[:240],
                                                      text=title, source="github", source_ref=key.split(":", 1)[1],
                                                      dedupe_key=key)
            if rec is None:
                skipped += 1
            else:
                created.append(rec)
        for e in db.scalars(select(JiraWebhookEventRecord).where(
                JiraWebhookEventRecord.brief_id == brief.id,
                JiraWebhookEventRecord.flagged_out_of_scope.is_(True))).all():
            if not e.issue_key:
                continue
            scanned += 1
            rec = ScopeCreepService.analyze_work_item(db, brief=brief, title=f"Jira {e.issue_key}: {e.summary}"[:240],
                                                      text=e.summary, source="jira", source_ref=e.issue_key,
                                                      dedupe_key=f"jira:{e.issue_key}")
            if rec is None:
                skipped += 1
            else:
                created.append(rec)
        db.commit()
        fid = brief.freelancer_id or ""
        gh = db.scalars(select(GitHubConnectionRecord).where(GitHubConnectionRecord.freelancer_id == fid)).first()
        jr = db.scalars(select(JiraConnectionRecord).where(JiraConnectionRecord.freelancer_id == fid)).first()
        return ScopeIntegrationScanResponse(
            created=[ScopeCreepService.to_schema(r) for r in created], skipped_duplicates=skipped, scanned=scanned,
            github_connected=gh is not None, jira_connected=jr is not None,
        )

    @staticmethod
    def _github_key(e: GitHubWebhookEventRecord) -> Optional[str]:
        if e.event_type not in {"issues", "pull_request"}:
            return None  # plain pushes are reported as unlinked work but not turned into change requests
        m = re.search(r"#(\d+)", e.payload_summary or "")
        kind = "pr" if e.event_type == "pull_request" else "issue"
        ident = m.group(1) if m else hashlib.sha256((e.payload_summary or "").encode()).hexdigest()[:10]
        return f"github:{(e.repo_full_name or '').lower()}#{kind}{ident}"

    # ------------------------------------------------------------------ workflow

    @staticmethod
    def _transition_error(rec: ChangeRequestRecord, action: str) -> BriefReadyError:
        return BriefReadyError(
            f"Cannot '{action}' a change request whose status is '{rec.status}' "
            f"(state {WORKFLOW_STATE.get(rec.status, rec.status)}, classification {rec.classification}).",
            status_code=409, code="change_request_invalid_transition",
        )

    @staticmethod
    def _check(rec: ChangeRequestRecord, action: str) -> None:
        froms, classes = ACTION_RULES[action]
        if rec.status not in froms or (classes is not None and rec.classification not in classes):
            raise ScopeCreepService._transition_error(rec, action)

    @staticmethod
    def _last_client_event_at(rec: ChangeRequestRecord) -> Optional[str]:
        times = [e.created_at for e in rec.events if e.actor_role == "client"]
        return max(times) if times else None

    @staticmethod
    def _commit_or_rollback(db: Session) -> None:
        try:
            db.commit()
        except Exception:
            db.rollback()
            raise

    @staticmethod
    def apply_action(db: Session, *, brief: BriefRecord, rec: ChangeRequestRecord, freelancer_id: str,
                     actor_name: Optional[str], payload: ChangeRequestActionInput) -> ChangeRequestDetailSchema:
        action, before = payload.action, rec.status
        note = (payload.note or "").strip() or None
        rate = ScopeCreepService._rate_info(db, freelancer_id)
        ScopeCreepService._check(rec, action)

        def set_status(new: str, event: str, **kw) -> None:
            rec.status = new
            ScopeCreepService._add_event(db, rec, event, "freelancer", actor_name=actor_name, from_status=before,
                                         to_status=new, note=note, **kw)

        try:
            if action == "update_estimate":
                if payload.estimated_additional_hours is None:
                    raise BriefReadyError("Provide the estimated additional hours.", status_code=422, code="validation_error")
                hours = round(float(payload.estimated_additional_hours), 1)
                old = {"low": rec.estimate_low_hours, "high": rec.estimate_high_hours}
                ScopeCreepService._apply_estimate(rec, hours or None, hours or None, "freelancer", rate)
                if payload.deadline_impact:
                    rec.deadline_impact = payload.deadline_impact[:190]
                if isinstance(rec.impact_json, dict):
                    ScopeCreepService._set_proposal_effort(rec, hours or None, hours or None, rate)
                if rec.status == "awaiting_client":
                    rec.revision = (rec.revision or 1) + 1
                ScopeCreepService._add_event(
                    db, rec, "estimate_updated", "freelancer", actor_name=actor_name, from_status=before,
                    to_status=rec.status,
                    note=note or f"{hours:g} h" + (f", {rec.currency_code} {rec.estimated_additional_cost:,.0f}" if rate else ""),
                    changes={"effort": {"before": old, "after": {"low": rec.estimate_low_hours, "high": rec.estimate_high_hours}}},
                )
            elif action == "review":
                set_status("under_review", "review_started")
            elif action == "send_to_client":
                available, *_ = ScopeCreepService._estimate_meta(rec)
                if not available:
                    raise BriefReadyError(
                        "Add an effort estimate before sending this change request to the client.",
                        status_code=409, code="change_request_needs_freelancer_review",
                    )
                if before == "clarification_requested":
                    last_client = ScopeCreepService._last_client_event_at(rec)
                    if not (rec.proposal_edited_at and last_client and rec.proposal_edited_at > last_client):
                        rec.revision = (rec.revision or 1) + 1
                rec.freelancer_response = note or rec.freelancer_response
                rec.freelancer_decision = "sent"
                rec.client_decision = "pending"
                set_status("awaiting_client", "sent_to_client")
            elif action == "request_clarification":
                if not note and not rec.clarification_questions_json:
                    raise _err("Write the question you want the client to answer.", "change_request_note_required")
                if note:
                    rec.clarification_questions_json = [
                        *[q for q in (rec.clarification_questions_json or []) if isinstance(q, dict)],
                        {"code": "custom", "text": note[:1000], "params": {}},
                    ][-8:]
                    rec.freelancer_response = note
                rec.freelancer_decision = "clarification_sent"
                rec.client_decision = "pending"
                set_status("needs_clarification", "clarification_requested_from_client")
            elif action == "record_client_approval":
                if not note:
                    raise _err("Record how and when the client approved this change (a note is required).",
                               "change_request_note_required")
                rec.client_decision = "approved"
                rec.client_response = note
                set_status("approved", "client_approval_recorded")
                ScopeCreepService._apply_approval(db, brief=brief, rec=rec, freelancer_id=freelancer_id,
                                                  actor="freelancer", actor_name=actor_name)
            elif action == "reject":
                if not note:
                    raise _err("A reason is required to reject a change request.", "change_request_reason_required")
                rec.freelancer_decision = "rejected"
                set_status("rejected", "rejected")
            elif action == "withdraw":
                set_status("withdrawn", "withdrawn")
            elif action == "link_requirement":
                if not payload.requirement_id:
                    raise _err("Choose the approved requirement this request belongs to.",
                               "change_request_requirement_not_in_baseline")
                ref = ScopeCreepService.resolve_reference(db, brief)
                item = ScopeCreepService._baseline_requirement(ref, payload.requirement_id)
                if item is None:
                    raise _err("The requirement must be a confirmed requirement of the approved baseline.",
                               "change_request_requirement_not_in_baseline")
                old = {"classification": rec.classification, "matchedRequirementCode": rec.matched_requirement_code}
                rec.classification = "IN_SCOPE"
                rec.matched_requirement_code = item.reference
                req_row = next((r for r in brief.requirements if r.id == item.source_id), None)
                rec.matched_requirement_id = req_row.id if req_row else item.source_id
                rec.related_requirement_id = item.source_id
                rec.related_requirement_codes_json = list(dict.fromkeys([item.reference, *(rec.related_requirement_codes_json or [])]))[:6]
                ScopeCreepService._apply_estimate(rec, None, None, "", None)
                rec.deadline_impact = "No change to the agreed timeline"
                set_status("in_scope", "linked_to_requirement",
                           changes={"classification": {"before": old["classification"], "after": "IN_SCOPE"},
                                    "matchedRequirementCode": {"before": old["matchedRequirementCode"], "after": item.reference}})
            elif action == "mark_in_scope":
                rec.classification = "IN_SCOPE"
                ScopeCreepService._apply_estimate(rec, None, None, "", None)
                rec.deadline_impact = "No change to the agreed timeline"
                set_status("in_scope", "reclassified_in_scope")
            elif action == "mark_out_of_scope":
                rec.classification = "OUT_OF_SCOPE"
                if not isinstance(rec.impact_json, dict):
                    cat, _h, deps, rng = ScopeCreepService._estimate(f"{rec.title} {rec.request_text}")
                    missing = list(rec.missing_information_json or [])
                    if not cat and not any(m.get("code") == "work_size" for m in missing if isinstance(m, dict)):
                        missing.append({"code": "work_size", "text": "The size of the work (number of screens, records, user roles or integrations involved)."})
                    rec.missing_information_json = missing
                    impact = ScopeCreepService._build_impact(
                        title=rec.title, text=rec.request_text,
                        evidence=[e for e in (rec.evidence_json or []) if isinstance(e, dict) and e.get("source_kind")],
                        related_codes=list(rec.related_requirement_codes_json or []), missing=missing,
                        category=cat, rng=rng, deps=deps, rate=rate, project_name=brief.name, mode="rules",
                    )
                    rec.impact_json = impact.model_dump(mode="json")
                    rec.dependencies_json = deps
                    rec.risks_json = list(impact.risks)
                    rec.assumptions_json = list(impact.assumptions)
                    if impact.effort.available:
                        ScopeCreepService._apply_estimate(rec, impact.effort.low_hours, impact.effort.high_hours, f"rules:{cat}", rate)
                    else:
                        rec.deadline_impact = "Needs an estimate from the freelancer"
                else:
                    # The kept proposal is shown again: restore its effort range, which mark_in_scope /
                    # link_requirement cleared, so the request's estimate matches what the proposal displays.
                    eff = rec.impact_json.get("effort") or {}
                    if eff.get("available") and eff.get("low_hours") and eff.get("high_hours"):
                        basis = eff.get("basis") or "rules"
                        if basis != "freelancer" and eff.get("category"):
                            basis = f"{basis}:{eff['category']}"
                        ScopeCreepService._apply_estimate(rec, float(eff["low_hours"]), float(eff["high_hours"]), basis, rate)
                    else:
                        rec.deadline_impact = "Needs an estimate from the freelancer"
                set_status("proposed", "reclassified_out_of_scope")
            elif action == "reopen":
                rec.revision = (rec.revision or 1) + 1
                rec.freelancer_decision = rec.client_decision = "pending"
                new = {"IN_SCOPE": "in_scope", "AMBIGUOUS": "needs_clarification"}.get(rec.classification, "proposed")
                if new == "in_scope":
                    new = "needs_clarification"
                    rec.classification = "AMBIGUOUS"
                set_status(new, "reopened")
            rec.updated_at = _now_iso()
            ScopeCreepService._commit_or_rollback(db)
        except Exception:
            db.rollback()
            raise
        db.refresh(rec)
        return ScopeCreepService.to_schema(rec)

    @staticmethod
    def _set_proposal_effort(rec: ChangeRequestRecord, low: Optional[float], high: Optional[float],
                             rate: Optional[tuple[float, str]]) -> None:
        impact = dict(rec.impact_json or {})
        if low and high:
            impact["effort"] = EffortEstimateSchema(
                available=True, low_hours=round(low, 1), high_hours=round(high, 1), basis="freelancer",
                category=(impact.get("effort") or {}).get("category"),
                assumptions=[a for a in (impact.get("effort") or {}).get("assumptions") or [] if not a.startswith("Rule-based range")],
            ).model_dump(mode="json")
        else:
            impact["effort"] = EffortEstimateSchema(
                available=False, unavailable_reason=ESTIMATE_UNAVAILABLE_SENTENCE,
                missing_details=[m.get("text") for m in (rec.missing_information_json or []) if isinstance(m, dict)],
            ).model_dump(mode="json")
        impact["timeline_impact"] = ScopeCreepService._timeline(low, high).model_dump(mode="json")
        impact["budget"] = ScopeCreepService._budget(low, high, rate).model_dump(mode="json")
        rec.impact_json = ImpactProposalSchema.model_validate(impact).model_dump(mode="json")

    @staticmethod
    def edit_proposal(db: Session, *, brief: BriefRecord, rec: ChangeRequestRecord, freelancer_id: str,
                      actor_name: Optional[str], payload: ImpactProposalEditInput) -> ChangeRequestDetailSchema:
        ScopeCreepService._check(rec, "edit_proposal")
        if not isinstance(rec.impact_json, dict):
            raise _err("This request has no change-impact proposal to edit.", "change_request_no_proposal", 409)
        if payload.expected_revision is not None and payload.expected_revision != (rec.revision or 1):
            raise ConflictError(
                f"The proposal changed since you opened it (now revision {rec.revision}). Reload and try again.",
                code="change_request_stale_revision",
            )
        rate = ScopeCreepService._rate_info(db, freelancer_id)
        before_impact = copy.deepcopy(rec.impact_json)
        impact = dict(rec.impact_json)
        for key in ("request_summary", "proposed_scope_change", "functional_impact", "dependency_notes", "assumptions", "risks"):
            val = getattr(payload, key)
            if val is not None:
                impact[key] = val
        if payload.testing_impact is not None:
            impact["testing_impact"] = [t.model_dump(mode="json") for t in payload.testing_impact]
        if payload.technical_notes is not None:
            impact["technical_impact"] = [
                {**t, "note": payload.technical_notes.get(t.get("area"), t.get("note"))}
                for t in impact.get("technical_impact") or []
            ]
        impact["generated_by"] = "freelancer"
        rec.impact_json = ImpactProposalSchema.model_validate(impact).model_dump(mode="json")
        if payload.low_hours is not None and payload.high_hours is not None:
            ScopeCreepService._apply_estimate(rec, payload.low_hours, payload.high_hours, "freelancer", rate)
            ScopeCreepService._set_proposal_effort(rec, payload.low_hours, payload.high_hours, rate)
        rec.risks_json = list(rec.impact_json.get("risks") or [])
        rec.assumptions_json = list(rec.impact_json.get("assumptions") or [])
        changes = {
            k: {"before": before_impact.get(k), "after": rec.impact_json.get(k)}
            for k in rec.impact_json
            if before_impact.get(k) != rec.impact_json.get(k) and k != "generated_by"
        }
        if not changes:
            raise _err("Nothing was changed in the proposal.", "change_request_no_changes")
        before = rec.status
        rec.revision = (rec.revision or 1) + 1
        rec.proposal_edited_at = _now_iso()
        if rec.status == "proposed":
            rec.status = "under_review"
        rec.updated_at = rec.proposal_edited_at
        ScopeCreepService._add_event(
            db, rec, "proposal_edited", "freelancer", actor_name=actor_name, from_status=before, to_status=rec.status,
            note=(payload.note or "").strip() or f"Edited: {', '.join(sorted(changes))}", changes=changes,
        )
        ScopeCreepService._commit_or_rollback(db)
        db.refresh(rec)
        return ScopeCreepService.to_schema(rec)

    @staticmethod
    def reanalyze(db: Session, *, brief: BriefRecord, rec: ChangeRequestRecord, freelancer_id: str,
                  actor_name: Optional[str], note: Optional[str] = None,
                  expected_revision: Optional[int] = None) -> ChangeRequestDetailSchema:
        """
        Clarification loop: re-run the rule-based classification on the ORIGINAL request plus the client's
        clarification answer(s), against the latest approved scope version. The classification may change.
        The replaced analysis is appended to `analysis_history_json` (never overwritten) and the request
        text itself is never modified. The new result goes back to the freelancer for review: nothing is sent
        to the client or approved automatically.
        """
        if not ScopeCreepService._can_reanalyze(rec):
            if not (rec.client_response or "").strip():
                raise BriefReadyError(
                    "The client has not answered yet; there is nothing new to re-analyse.",
                    status_code=409, code="change_request_no_client_answer",
                )
            raise ScopeCreepService._transition_error(rec, "reanalyze")
        if expected_revision is not None and expected_revision != (rec.revision or 1):
            raise ConflictError(
                f"The request changed since you opened it (now revision {rec.revision}). Reload and try again.",
                code="change_request_stale_revision",
            )
        prev = rec.original_analysis_json if isinstance(rec.original_analysis_json, dict) else {}
        prev_round = int(prev.get("analysis_round") or 1)
        # The previous analysis already holds every earlier answer (cumulative); append only the new one.
        answers = [a for a in ((prev.get("clarification_answer") or "").strip(), (rec.client_response or "").strip()) if a]
        answer_text = "\n".join(answers)[-8000:]
        # Classify the client's words only: a template label such as "Client clarification:" would otherwise be
        # tokenised as a requested capability and could flip an insufficient-evidence request to OUT_OF_SCOPE.
        analysis_text = f"{rec.request_text}\n\n{answer_text}"
        text = f"{rec.request_text}\n\nClient clarification: {answer_text}"

        ref = ScopeCreepService.resolve_reference(db, brief)
        result = ScopeCreepService.classify(ref, rec.title, analysis_text)
        result = ScopeCreepService._maybe_refine_with_gemini(brief, ref, rec.title, text, result, "auto")
        if rec.related_requirement_id:
            linked = ScopeCreepService._baseline_requirement(ref, rec.related_requirement_id)
            if linked is not None and linked.reference and linked.reference not in result.related_codes:
                terms = sorted(tokenize(f"{rec.title} {analysis_text}") & linked.tokens)
                excerpt = linked.best_clause(terms)
                result.evidence.append({
                    "kind": "requirement", "reference": linked.reference, "title": linked.title, "quote": excerpt,
                    "overlap_terms": terms[:8], "source_kind": "requirement", "source_id": linked.source_id,
                    "source_label": f"{linked.label} (selected by submitter)", "excerpt": excerpt,
                    "polarity": "supports", "match_score": 0.0,
                })
                result.related_codes = (result.related_codes + [linked.reference])[:6]
        rate = ScopeCreepService._rate_info(db, freelancer_id)
        missing = ScopeCreepService._missing_information(rec.title, analysis_text, result)
        analysis = ScopeCreepService._build_analysis(ref, result, missing, prev.get("source_excerpt"))
        analysis.analysis_round = prev_round + 1
        analysis.clarification_answer = answer_text or None

        now = _now_iso()
        before = {"classification": rec.classification, "status": rec.status, "confidence": rec.confidence,
                  "referenceVersionNumber": rec.reference_version_number}
        history = [h for h in (rec.analysis_history_json or []) if isinstance(h, dict)]
        history.append({
            "analysis_round": prev_round, "analysis": {k: v for k, v in prev.items() if k != "original_proposal"} or None,
            "classification": rec.classification, "replaced_at": now, "replaced_by": actor_name,
            "reason": "client_clarification", "revision": rec.revision or 1,
            "impact": copy.deepcopy(rec.impact_json) if isinstance(rec.impact_json, dict) else None,
        })
        rec.analysis_history_json = history

        was_out = rec.classification == "OUT_OF_SCOPE"
        rec.classification = result.classification
        matched_req = None
        if result.matched_code:
            matched_req = next((r for r in brief.requirements
                                if (r.requirement_code or "").upper() == result.matched_code.upper()), None)
        rec.matched_requirement_id = matched_req.id if matched_req else None
        rec.matched_requirement_code = result.matched_code
        evidence_text = next((e.get("quote") or e.get("title") for e in result.evidence if e.get("kind") != "no_match"), None)
        rec.agreement_evidence = evidence_text or "Not covered by the approved scope."
        rec.explanation = result.explanation
        rec.confidence = result.confidence
        rec.related_requirement_codes_json = result.related_codes
        rec.evidence_json = result.evidence
        rec.clarification_questions_json = result.questions
        rec.missing_information_json = missing
        rec.reference_version_number = ref.version_number
        rec.reference_version_id = ref.version_id
        rec.reference_version_hash = ref.version_hash
        rec.reference_basis = ref.basis + ("+gemini" if result.analysis_mode == "gemini" else "")
        rec.original_analysis_json = {**analysis.model_dump(mode="json"),
                                      "original_proposal": prev.get("original_proposal")}

        if result.classification == "OUT_OF_SCOPE":
            if not (was_out and isinstance(rec.impact_json, dict)):
                # A proposal the freelancer already prepared for this OUT_OF_SCOPE request is kept as-is.
                impact = ScopeCreepService._build_impact(
                    title=rec.title, text=text, evidence=result.evidence, related_codes=result.related_codes,
                    missing=missing, category=result.estimate_category, rng=result.estimate_range,
                    deps=result.dependencies, rate=rate, project_name=brief.name, mode=result.analysis_mode,
                )
                rec.impact_json = impact.model_dump(mode="json")
                rec.dependencies_json = result.dependencies[:6]
                rec.risks_json = list(impact.risks)
                rec.assumptions_json = list(impact.assumptions)
                if impact.effort.available:
                    ScopeCreepService._apply_estimate(
                        rec, impact.effort.low_hours, impact.effort.high_hours,
                        f"{'gemini' if result.analysis_mode == 'gemini' else 'rules'}:{result.estimate_category}", rate)
                else:
                    ScopeCreepService._apply_estimate(rec, None, None, "", None)
                    rec.deadline_impact = "Needs an estimate from the freelancer"
            new_status = "proposed"
        else:
            rec.impact_json = None
            rec.risks_json = []
            rec.assumptions_json = (["Compared against nothing: no approved scope version exists yet."]
                                    if result.no_baseline else [])
            rec.dependencies_json = result.dependencies[:6] if result.classification == "AMBIGUOUS" else []
            ScopeCreepService._apply_estimate(rec, None, None, "", None)
            rec.deadline_impact = ("No change to the agreed timeline" if result.classification == "IN_SCOPE"
                                   else "Unknown until clarified")
            new_status = "in_scope" if result.classification == "IN_SCOPE" else "needs_clarification"

        from_status = rec.status
        rec.status = new_status
        rec.freelancer_decision = "pending"
        rec.client_decision = "pending"
        rec.revision = (rec.revision or 1) + 1
        rec.updated_at = now
        after = {"classification": rec.classification, "status": rec.status, "confidence": rec.confidence,
                 "referenceVersionNumber": rec.reference_version_number}
        ScopeCreepService._add_event(
            db, rec, "reanalysed", "freelancer", actor_name=actor_name, from_status=from_status, to_status=new_status,
            note=(note or "").strip() or (
                f"Re-analysed with the client's answer against "
                + (f"approved scope v{ref.version_number}" if ref.version_number else "no approved baseline")
                + f": {before['classification']} → {rec.classification}."),
            changes={k: {"before": before[k], "after": after[k]} for k in before if before[k] != after[k]},
        )
        ScopeCreepService._commit_or_rollback(db)
        db.refresh(rec)
        return ScopeCreepService.to_schema(rec)

    @staticmethod
    def client_decide(db: Session, *, brief: BriefRecord, rec: ChangeRequestRecord, client_name: Optional[str],
                      decision: Literal["accept", "reject", "request_clarification"],
                      note: Optional[str]) -> ClientChangeRequestDetailSchema:
        note = (note or "").strip() or None
        replying = rec.status == "needs_clarification" and rec.freelancer_decision == "clarification_sent"
        if rec.status != "awaiting_client" and not (decision == "request_clarification" and replying):
            raise BriefReadyError(
                "This change request is not waiting for your decision.",
                status_code=409, code="change_request_not_pending",
            )
        before = rec.status
        try:
            if decision == "accept":
                rec.client_response = note
                rec.client_decision = "approved"
                rec.status = "approved"
            elif decision == "reject":
                if not note:
                    raise _err("Please give a reason for declining this change.", "change_request_reason_required")
                rec.client_response = note
                rec.client_decision = "rejected"
                rec.status = "rejected"
            else:
                if not note:
                    raise _err("Tell the freelancer what needs clarifying.", "change_request_note_required")
                rec.client_response = note
                rec.client_decision = "clarification_requested"
                rec.status = "clarification_requested"
            ScopeCreepService._add_event(db, rec, "client_replied" if replying else f"client_{decision}", "client",
                                         actor_name=client_name, from_status=before, to_status=rec.status, note=note)
            if rec.status == "approved":
                ScopeCreepService._apply_approval(db, brief=brief, rec=rec, freelancer_id=brief.freelancer_id or "",
                                                  actor="client", actor_name=client_name)
            rec.updated_at = _now_iso()
            db.commit()
        except Exception:
            db.rollback()
            raise
        db.refresh(rec)
        return ScopeCreepService.to_client_schema(rec)

    @staticmethod
    def _next_code(brief: BriefRecord) -> str:
        existing = {(r.requirement_code or "").upper() for r in brief.requirements}
        nums = [int(c[3:]) for c in existing if re.fullmatch(r"BR-\d+", c)]
        n = max([len(brief.requirements), *nums]) + 1 if (nums or brief.requirements) else 1
        while f"BR-{n:03d}" in existing:
            n += 1
        return f"BR-{n:03d}"

    @staticmethod
    def _create_version_in_tx(db: Session, *, brief: BriefRecord, freelancer_id: str, change_summary: str,
                              new_requirement: RequirementRecord, rec: ChangeRequestRecord) -> ApprovedBriefVersionRecord:
        """
        Like AgreementService.create_version but without committing (approval is one transaction) and built
        from the previous *approved* snapshot + the approved change, so unapproved draft edits never leak in.
        Old version rows are never modified except pending ones being marked superseded (existing rule).
        """
        existing = list(db.scalars(
            select(ApprovedBriefVersionRecord).where(ApprovedBriefVersionRecord.brief_id == brief.id)
            .order_by(ApprovedBriefVersionRecord.version_number.desc())).all())
        next_num = (existing[0].version_number + 1) if existing else 1
        approved = next((v for v in existing if v.status == "approved"), None)
        if approved is not None:
            snapshot = copy.deepcopy(approved.canonical_snapshot_json or {})
            snapshot["versionNumber"] = next_num
            reqs = list(snapshot.get("confirmedRequirements") or [])
            reqs.append({
                "code": new_requirement.requirement_code, "id": new_requirement.id, "title": new_requirement.title,
                "explanation": new_requirement.explanation, "sourceEvidence": new_requirement.source_evidence,
                "verificationStatus": new_requirement.verification_status, "scopeBucket": new_requirement.scope_bucket,
            })
            snapshot["confirmedRequirements"] = reqs
            snapshot["approvedChangeRequests"] = [*(snapshot.get("approvedChangeRequests") or []), {
                "id": rec.id, "title": rec.title, "requirementCode": new_requirement.requirement_code,
                "baseVersionNumber": approved.version_number,
            }]
        else:
            snapshot = AgreementService.build_canonical_snapshot(brief, next_num)
        for prev in existing:
            if prev.status == "pending_signatures":
                prev.status = "superseded"
        now = _now_iso()
        ver = ApprovedBriefVersionRecord(
            id=_uid("agv"), brief_id=brief.id, freelancer_id=freelancer_id or brief.freelancer_id or "",
            version_number=next_num, canonical_snapshot_json=snapshot, sha256_hash=compute_canonical_sha256(snapshot),
            status="pending_signatures", freelancer_approved_at=None, client_approved_at=None,
            change_summary=change_summary[:480], created_at=now,
        )
        brief.current_agreement_version = next_num
        brief.updated_at = now
        db.add(ver)
        return ver

    @staticmethod
    def _apply_approval(db: Session, *, brief: BriefRecord, rec: ChangeRequestRecord, freelancer_id: str,
                        actor: str, actor_name: Optional[str] = None) -> None:
        """
        Approved additions become (in the caller's single transaction): a confirmed requirement with the next
        BR code, acceptance tests from the proposal's testing impact, an Evidence Ledger entry quoting the
        approved request, an accepted scenario, and a new agreement version. Nothing is committed here.
        """
        if rec.classification == "IN_SCOPE" or rec.resulting_version_number is not None:
            return
        now = _now_iso()
        next_code = ScopeCreepService._next_code(brief)
        impact = ScopeCreepService._impact_of(rec)
        evidence_source = "client_questionnaire" if actor == "client" else "manual"
        req = RequirementRecord(
            id=_uid("req"), brief_id=brief.id, position=len(brief.requirements), requirement_code=next_code,
            title=rec.title[:280], explanation=(impact.proposed_scope_change if impact else rec.request_text),
            category="confirmed", source_evidence=rec.request_text[:400], evidence_source=evidence_source,
            verification_status="confirmed", impact_level="medium", scope_bucket="should_have",
            dependencies_json=list((impact.dependencies if impact else []) or []), origin="user_edited",
            created_at=now, updated_at=now,
            confirmation_history_json=[{"action": "change_request_approved", "changeRequestId": rec.id,
                                        "revision": rec.revision, "actor": actor, "actorName": actor_name,
                                        "timestamp": now}],
        )
        db.add(req)
        db.flush()
        tests = list(impact.testing_impact) if impact else []
        for t in tests:
            db.add(AcceptanceTestRecord(
                id=_uid("at"), brief_id=brief.id, requirement_id=req.id, requirement_code=next_code,
                requirement_title=req.title, given_clause=t.given, when_clause=t.when, then_clause=t.then,
                test_status="ready", clarification_note=f"From approved change request {rec.id} (revision {rec.revision}).",
                created_at=now, updated_at=now,
            ))
        approver = "the client in the client portal" if actor == "client" else "the freelancer on the client's behalf"
        db.add(EvidenceRecord(
            id=_uid("ev"), brief_id=brief.id, requirement_id=req.id, requirement_title=req.title,
            quote=rec.request_text[:4000], start_index=None, end_index=None, verification_status="verified",
            evidence_source=evidence_source,
            note=(f"Approved change request {rec.id} (revision {rec.revision}) approved by {approver}"
                  + (f" ({actor_name})" if actor_name else "") + f" on {now}."
                  + (f" Note: {rec.client_response[:500]}" if rec.client_response else "")),
        ))
        hours_txt = (f"{rec.estimate_low_hours:g}–{rec.estimate_high_hours:g} h" if rec.estimate_low_hours and rec.estimate_high_hours
                     else "effort to be confirmed")
        db.add(ScenarioRecord(
            id=_uid("scn"), brief_id=brief.id, title=f"Approved CR: {rec.title}"[:240],
            original_summary=f"Approved scope baseline v{rec.reference_version_number}" if rec.reference_version_number else "No approved baseline",
            proposed_change=rec.request_text, created_at=now, status="accepted",
            added_requirements_json=[f"{next_code}: {rec.title}"], removed_requirements_json=[],
            modified_requirements_json=[], affected_components_json=list(rec.dependencies_json or []),
            dependencies_json=list(rec.related_requirement_codes_json or []), new_decisions_required_json=[],
            possible_risks_json=list(rec.risks_json or []), questions_for_client_json=[],
            consequence_summary=f"Approved change adds {next_code} ({hours_txt}).", estimated_debt_delta=0,
        ))
        rec.related_requirement_codes_json = list(dict.fromkeys([*(rec.related_requirement_codes_json or []), next_code]))
        ScopeCreepService._link_source_meeting_item(db, brief=brief, rec=rec, req=req, now=now, actor_name=actor_name)
        db.flush()
        db.refresh(brief)
        ver = ScopeCreepService._create_version_in_tx(
            db, brief=brief, freelancer_id=freelancer_id, new_requirement=req, rec=rec,
            change_summary=f"Change request {rec.id} approved: {rec.title}",
        )
        rec.resulting_version_number = ver.version_number
        ScopeCreepService._add_event(
            db, rec, "agreement_version_created", "system", to_status=rec.status,
            note=(f"Agreement v{ver.version_number} created (pending signatures) with {next_code}, "
                  f"{len(tests)} acceptance test(s) and an evidence-ledger entry."),
        )

    @staticmethod
    def _link_source_meeting_item(db: Session, *, brief: BriefRecord, rec: ChangeRequestRecord, req: RequirementRecord,
                                  now: str, actor_name: Optional[str]) -> None:
        """Close the meeting -> scope -> requirement loop: the meeting item that raised this change request is linked
        to the requirement its approval created, and its proposed meeting evidence is grouped under that requirement.
        A link suggested automatically during extraction is replaced; a link a reviewer chose is never overridden."""
        item_id = rec.source_meeting_item_id or (rec.source_ref if rec.source == "meeting" else None)
        if not item_id:
            return
        sg = db.get(MeetingSuggestionRecord, item_id)
        if sg is None or sg.brief_id != brief.id:
            return
        if sg.linked_requirement_id:
            reviewer_linked = db.scalars(
                select(MeetingItemEventRecord.id).where(
                    MeetingItemEventRecord.suggestion_id == sg.id,
                    MeetingItemEventRecord.action.in_(("link_requirement", "legacy_link_requirement")),
                )
            ).first()
            if reviewer_linked is not None:
                return
        before = {"linkedRequirementId": sg.linked_requirement_id, "linkedRequirementCode": sg.linked_requirement_code,
                  "reviewStatus": sg.review_status, "version": sg.version or 1}
        sg.linked_requirement_id = req.id
        sg.linked_requirement_code = (req.requirement_code or "").upper() or None
        if sg.evidence_id:
            ev = db.get(EvidenceRecord, sg.evidence_id)
            if ev is not None and ev.evidence_source == "meeting" and ev.brief_id == brief.id:
                ev.requirement_id = req.id
                ev.requirement_title = req.title[:300]
        sg.version = (sg.version or 1) + 1
        db.add(MeetingItemEventRecord(
            id=_uid("mie"), suggestion_id=sg.id, brief_id=brief.id, action="linked_by_scope_approval",
            actor=(actor_name or None) and actor_name[:200], from_status=sg.review_status, to_status=sg.review_status,
            before_json=before,
            after_json={"linkedRequirementId": req.id, "linkedRequirementCode": sg.linked_requirement_code,
                        "changeRequestId": rec.id, "version": sg.version},
            note=f"Linked to {sg.linked_requirement_code or req.id} after change request {rec.id} was approved.",
            version=sg.version, created_at=now,
        ))

    @staticmethod
    def decide_request(db: Session, *, brief: BriefRecord, change_req: ChangeRequestRecord, freelancer_id: str,
                       payload: DecideChangeRequestInput) -> ChangeRequestDetailSchema:
        """Legacy endpoint: maps approve/reject onto the workflow actions (a default note is recorded)."""
        action = "record_client_approval" if payload.decision == "approved" else "reject"
        if change_req.status == "in_scope" and action == "record_client_approval":
            raise ScopeCreepService._transition_error(change_req, action)
        note = (payload.note or "").strip() or (
            "Client approval recorded by the freelancer via the legacy decision endpoint."
            if action == "record_client_approval" else "Rejected via the legacy decision endpoint."
        )
        return ScopeCreepService.apply_action(
            db, brief=brief, rec=change_req, freelancer_id=freelancer_id, actor_name=None,
            payload=ChangeRequestActionInput(action=action, note=note),
        )
