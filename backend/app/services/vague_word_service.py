import re
import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..exceptions import BriefReadyError, GeminiAPIError, GeminiUnavailableError
from ..models import (
    BriefRecord,
    EvidenceRecord,
    RequirementRecord,
    VagueTermRecord,
)
from ..schemas import (
    ResolveVagueTermRequest,
    ScanVagueTermsRequest,
    VagueTermOptionSchema,
    VagueTermSchema,
)
from .evidence_service import find_quote_span
from .gemini_service import GeminiService


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


_MEASURABLE_BYPASS_RE = re.compile(
    r"(?:\bunder\s+\d+(?:\.\d+)?\s*(?:s|sec|seconds|ms)\b|\baes-?256\b|\bwcag\b|\boauth\b|\bjwt\b|\bupi\s+via\s+\w+)",
    re.IGNORECASE,
)

_VAGUE_CATALOG: list[dict] = [
    {
        "term": "modern design",
        "pattern": re.compile(r"\b(modern(?:\s+design|\s+ui|\s+look)?|premium(?:\s+design|\s+look|\s+feel)?|attractive(?:\s+design)?|sleek)\b", re.IGNORECASE),
        "category": "design_expectations",
        "why": "Subjective aesthetics mean very different layouts, animation levels, and typography density to different people.",
        "question": "Which concrete visual direction best reflects your expectation for the interface?",
        "options": [
            (
                "Clean minimalist UI using standard reusable components (mobile-first)",
                "Uses a crisp, accessible grid and proven component system with fast turnaround.",
                "Responsive desktop + mobile layout targeting WCAG AA contrast using a structured design system.",
            ),
            (
                "Brand-led editorial aesthetic with custom illustrations & hero sections",
                "Focuses on custom visual assets supplied or approved before build.",
                "Custom landing hero + brand palette tokens signed off before frontend implementation.",
            ),
            (
                "Match an explicit reference website/Figma link",
                "Uses client-provided Figma frames or reference URLs as the visual benchmark.",
                "Visual layout aligned to client-approved Figma wireframe or reference specification.",
            ),
        ],
    },
    {
        "term": "fast",
        "pattern": re.compile(r"\b(fast(?:\s+checkout|\s+website|\s+loading|\s+app)?|quick|instant|snappy)\b", re.IGNORECASE),
        "category": "performance_expectations",
        "why": "'Fast' does not specify loading time targets, checkout step counts, or network assumptions.",
        "question": "What measurable speed or checkout flow expectation fits your project?",
        "options": [
            (
                "Target LCP under 2.5 seconds under agreed standard test conditions",
                "Includes asset compression, lazy-loading, and streamlined API responses for core pages.",
                "Core storefront/checkout pages target Largest Contentful Paint <= 2.5s under standard broadband tests.",
            ),
            (
                "Streamlined <= 2-step checkout (cart -> pay) without mandatory account creation",
                "Reduces user friction during checkout rather than enforcing multi-step registration.",
                "Single-screen / 2-step checkout flow with guest checkout support.",
            ),
            (
                "Standard optimization without fixed SLA latency guarantees",
                "Applies standard caching and clean queries without dedicated load-testing SLAs.",
                "Standard web performance optimization applied; no formal sub-second SLA target.",
            ),
        ],
    },
    {
        "term": "secure",
        "pattern": re.compile(r"\b((?:good\s+|strong\s+|high\s+)?security|secure(?:\s+payment|\s+login|\s+app)?|safe|protected)\b", re.IGNORECASE),
        "category": "security_expectations",
        "why": "'Secure' could mean basic HTTPS + hashed passwords, gateway-hosted tokenization, or full enterprise compliance audits.",
        "question": "Which concrete security & payment handling scope do you require for launch?",
        "options": [
            (
                "HTTPS, salted password hashing, CSRF protection, and hosted gateway checkout (no raw card storage)",
                "Delegates PCI card handling to a certified gateway (UPI/Razorpay/Stripe) with standard web hardening.",
                "Hosted payment checkout (zero raw card storage) + TLS + hashed auth + CSRF/rate-limiting.",
            ),
            (
                "Add role-based access control + email OTP / MFA verification",
                "Adds extra identity verification for sensitive admin or customer accounts.",
                "Role-based permissions + OTP/2FA login verification on sensitive actions.",
            ),
            (
                "Dedicated external security penetration test / compliance audit (Phase 2 scope)",
                "Requires formal third-party audit documentation beyond standard application security.",
                "External penetration testing scoped as separate milestone after MVP.",
            ),
        ],
    },
    {
        "term": "works perfectly / smoothly",
        "pattern": re.compile(
            r"\b(works?\s+(?:perfectly|smoothly|flawlessly|seamlessly)|(?:everything\s+)?works?\s+fine|perfectly|smoothly|flawless(?:ly)?|bug-?free|seamless(?:ly)?)\b",
            re.IGNORECASE,
        ),
        "category": "quality_expectations",
        "why": "'Works perfectly' has no testable definition: it does not say which devices, browsers, flows or defect levels are acceptable at handover.",
        "question": "How should we define 'working smoothly' so both sides can verify it at handover?",
        "options": [
            (
                "Agreed acceptance checklist for each core flow on named devices/browsers",
                "Every MVP flow (browse, cart, checkout, order status, admin) is tested against a written checklist before handover.",
                "All acceptance tests pass on latest Chrome, Safari (iOS) and one Android device before sign-off.",
            ),
            (
                "Checklist plus a fixed post-launch bug-fix window",
                "Adds a defined support period for defects found after launch.",
                "Acceptance checklist passes + 14-day post-launch window for fixing reported defects (no new features).",
            ),
            (
                "Best-effort testing without a written checklist",
                "Faster start, but 'done' remains open to interpretation.",
                "Developer smoke-tests main flows; no formal acceptance criteria agreed.",
            ),
        ],
    },
    {
        "term": "similar to popular websites",
        "pattern": re.compile(
            r"\b((?:something\s+)?(?:similar\s+to|like)\s+(?:popular|famous|big|other|top)\s+(?:shopping\s+|e-?commerce\s+)?(?:websites?|sites?|apps?|platforms?)|like\s+(?:amazon|flipkart|swiggy|zomato|myntra))\b",
            re.IGNORECASE,
        ),
        "category": "reference_expectations",
        "why": "Comparing to popular platforms implies features (accounts, wishlists, reviews, recommendations, live tracking) that large teams built over years; it is unclear which ones are expected.",
        "question": "Which specific features from popular shopping websites do you expect in the first version?",
        "options": [
            (
                "Core shopping flow only: catalog, cart, checkout, order status",
                "Matches the familiar purchase flow without platform-scale extras.",
                "MVP limited to product catalog, cart, checkout and order status updates.",
            ),
            (
                "Core flow plus 2-3 named extras (e.g. wishlist, reviews, coupons)",
                "Client lists the exact extras so they can be estimated.",
                "Core flow + client-named extras, each estimated separately before approval.",
            ),
            (
                "Share a reference website and mark the features to copy",
                "A concrete reference avoids guessing.",
                "Client provides one reference URL with the expected features highlighted.",
            ),
        ],
    },
    {
        "term": "simple / user-friendly",
        "pattern": re.compile(r"\b(simple|easy\s+to\s+use|user-?friendly|intuitive)\b", re.IGNORECASE),
        "category": "user_experience",
        "why": "Does not define which user steps are mandatory, onboarding guidance, or mobile accessibility.",
        "question": "What makes the experience 'simple / user-friendly' for your target users?",
        "options": [
            (
                "Minimal 3-field forms + mobile-friendly navigation + inline validation hints",
                "Focuses on low cognitive load and zero unnecessary configuration screens.",
                "Forms limited to essential inputs with real-time inline validation and responsive mobile nav.",
            ),
            (
                "Guided first-time onboarding walkthrough + contextual tooltips",
                "Helps non-technical first-time users learn key workflows inside the UI.",
                "Interactive first-run walkthrough + inline tooltips on complex fields.",
            ),
            (
                "Standard SaaS layout matching familiar e-commerce / booking patterns",
                "Follows familiar consumer patterns to minimize user learning curve.",
                "Standard navigation tabs, clear primary CTA buttons, and confirmation dialogs.",
            ),
        ],
    },
    {
        "term": "scalable / powerful",
        "pattern": re.compile(r"\b(scalable|powerful|flexible|robust)\b", re.IGNORECASE),
        "category": "architecture_scale",
        "why": "'Scalable' ranges from handling hundreds of daily users cleanly to multi-region auto-scaling.",
        "question": "What expected traffic and modularity level should we design for at launch?",
        "options": [
            (
                "Clean modular architecture supporting up to ~1,000 daily active users at launch",
                "Avoids premature distributed-system complexity while keeping code cleanly structured.",
                "Indexed database + stateless API design sized for initial ~1,000 DAU launch traffic.",
            ),
            (
                "High-volume ready (caching, background queues, and paginated endpoints)",
                "Builds async job queues and read caching for heavier catalog or webhook bursts.",
                "Background task queue + query caching + cursor pagination for catalog and reporting.",
            ),
            (
                "Configurable feature flags & extensible database schema for future modules",
                "Prioritizes clean extension points without heavy Day-1 cloud infrastructure costs.",
                "Modular service boundaries and normalized database schema ready for Phase 2 features.",
            ),
        ],
    },
]


def _split_sentences(text: str) -> list[str]:
    parts = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", text or "") if s.strip()]
    return parts or ([text.strip()] if text.strip() else [])


def _match_requirement_for_sentence(sentence: str, reqs: list[RequirementRecord]) -> Optional[RequirementRecord]:
    s_lower = sentence.lower()
    best_req: Optional[RequirementRecord] = None
    best_score = 0
    s_words = {w for w in re.findall(r"[a-z0-9]{4,}", s_lower)}
    for r in reqs:
        if r.source_evidence and (r.source_evidence.lower() in s_lower or s_lower in r.source_evidence.lower()):
            return r
        r_words = {w for w in re.findall(r"[a-z0-9]{4,}", (r.title + " " + r.explanation).lower())}
        overlap = len(s_words & r_words)
        if overlap > best_score:
            best_score = overlap
            best_req = r
    return best_req if best_score >= 1 else (reqs[0] if reqs else None)


class VagueWordService:
    """
    Feature 3: Vague-Word Decoder detecting subjective expressions and turning them
    into measurable, explicitly approved requirements linked to the Evidence Ledger.
    """

    @staticmethod
    def term_to_schema(rec: VagueTermRecord) -> VagueTermSchema:
        options = [
            VagueTermOptionSchema.model_validate(opt)
            for opt in list(rec.options_json or [])
            if isinstance(opt, dict)
        ]
        return VagueTermSchema(
            id=rec.id,
            brief_id=rec.brief_id,
            requirement_id=rec.requirement_id,
            requirement_code=rec.requirement_code,
            vague_term=rec.vague_term,
            category=rec.category,
            original_sentence=rec.original_sentence,
            why_ambiguous=rec.why_ambiguous,
            clarification_question=rec.clarification_question,
            options=options,
            selected_option_id=rec.selected_option_id,
            custom_answer=rec.custom_answer,
            clarified_requirement=rec.clarified_requirement,
            status=(
                rec.status if rec.status in {"detected", "clarified", "needs_follow_up"} else "detected"  # type: ignore[arg-type]
            ),
            approved_by=rec.approved_by,
            approved_at=rec.approved_at,
            created_at=rec.created_at,
            updated_at=rec.updated_at,
        )

    @staticmethod
    def list_terms(db: Session, brief_id: str) -> list[VagueTermSchema]:
        rows = list(
            db.scalars(
                select(VagueTermRecord)
                .where(VagueTermRecord.brief_id == brief_id)
                .order_by(VagueTermRecord.created_at.asc())
            ).all()
        )
        return [VagueWordService.term_to_schema(r) for r in rows]

    @staticmethod
    def scan_brief(
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        payload: Optional[ScanVagueTermsRequest] = None,
    ) -> list[VagueTermSchema]:
        now = _now_iso()
        req_payload = payload or ScanVagueTermsRequest()
        reqs = list(brief.requirements)
        sentences = _split_sentences(brief.raw_client_request)

        existing = list(
            db.scalars(
                select(VagueTermRecord).where(VagueTermRecord.brief_id == brief.id)
            ).all()
        )
        existing_keys = {(e.vague_term.lower(), e.original_sentence.lower()) for e in existing}

        detected_new: list[VagueTermRecord] = []

        # Deterministic vocabulary pass
        for sent in sentences:
            if _MEASURABLE_BYPASS_RE.search(sent):
                continue
            for entry in _VAGUE_CATALOG:
                m = entry["pattern"].search(sent)
                if not m:
                    continue
                matched_phrase = m.group(0)
                key = (matched_phrase.lower(), sent.lower())
                if key in existing_keys:
                    continue
                existing_keys.add(key)
                linked_req = _match_requirement_for_sentence(sent, reqs)
                opts = [
                    {
                        "id": _uid("vopt"),
                        "label": label,
                        "explanation": expl,
                        "measurableTarget": target,
                    }
                    for label, expl, target in entry["options"]
                ]
                detected_new.append(
                    VagueTermRecord(
                        id=_uid("vag"),
                        brief_id=brief.id,
                        freelancer_id=freelancer_id,
                        requirement_id=linked_req.id if linked_req else None,
                        requirement_code=(linked_req.requirement_code or f"BR-{linked_req.position + 1:03d}") if linked_req else None,
                        vague_term=matched_phrase,
                        category=entry["category"],
                        original_sentence=sent,
                        why_ambiguous=entry["why"],
                        clarification_question=entry["question"],
                        options_json=opts,
                        selected_option_id=None,
                        custom_answer=None,
                        clarified_requirement=None,
                        status="detected",
                        approved_by=None,
                        approved_at=None,
                        created_at=now,
                        updated_at=now,
                    )
                )

        # Optional Gemini augmentation (strictly grounded to verbatim original sentences)
        if req_payload.mode in {"auto", "gemini"}:
            gemini = GeminiService()
            if gemini.configured or req_payload.mode == "gemini":
                try:
                    req_ctx = "\n".join(
                        f"- {r.id} ({r.requirement_code or 'BR'}): {r.title}"
                        for r in reqs
                    )
                    g_out = gemini.decode_vague_terms(
                        project_name=brief.name,
                        raw_client_request=brief.raw_client_request,
                        requirements_context=req_ctx,
                    )
                    for item in g_out.terms[:8]:
                        s, e, ok = find_quote_span(brief.raw_client_request, item.original_sentence)
                        if not ok or s is None or e is None:
                            continue
                        orig_sent = brief.raw_client_request[s:e]
                        key = (item.vague_term.lower(), orig_sent.lower())
                        if key in existing_keys:
                            continue
                        if _MEASURABLE_BYPASS_RE.search(orig_sent):
                            continue
                        existing_keys.add(key)
                        linked_req = _match_requirement_for_sentence(orig_sent, reqs)
                        opts = [
                            {
                                "id": _uid("vopt"),
                                "label": opt.label,
                                "explanation": opt.explanation,
                                "measurableTarget": opt.measurable_target,
                            }
                            for opt in item.options[:3]
                        ]
                        if not opts:
                            continue
                        detected_new.append(
                            VagueTermRecord(
                                id=_uid("vag"),
                                brief_id=brief.id,
                                freelancer_id=freelancer_id,
                                requirement_id=linked_req.id if linked_req else None,
                                requirement_code=(linked_req.requirement_code or f"BR-{linked_req.position + 1:03d}") if linked_req else None,
                                vague_term=item.vague_term[:110],
                                category=item.category[:45],
                                original_sentence=orig_sent,
                                why_ambiguous=item.why_ambiguous,
                                clarification_question=item.clarification_question,
                                options_json=opts,
                                status="detected",
                                created_at=now,
                                updated_at=now,
                            )
                        )
                except (GeminiUnavailableError, GeminiAPIError):
                    if req_payload.mode == "gemini":
                        raise

        for rec in detected_new:
            db.add(rec)
        db.commit()
        return VagueWordService.list_terms(db, brief.id)

    @staticmethod
    def resolve_term(
        db: Session,
        *,
        brief: BriefRecord,
        term: VagueTermRecord,
        payload: ResolveVagueTermRequest,
        actor_label: str,
    ) -> VagueTermSchema:
        now = _now_iso()

        if payload.request_further_clarification:
            term.status = "needs_follow_up"
            term.custom_answer = (payload.custom_answer or "").strip() or term.custom_answer
            term.updated_at = now
            db.commit()
            db.refresh(term)
            return VagueWordService.term_to_schema(term)

        chosen_text: Optional[str] = None
        if payload.selected_option_id:
            opt = next(
                (o for o in list(term.options_json or []) if isinstance(o, dict) and o.get("id") == payload.selected_option_id),
                None,
            )
            if opt is None:
                raise BriefReadyError("Selected clarification option does not exist.", status_code=404, code="option_not_found")
            term.selected_option_id = payload.selected_option_id
            chosen_text = str(opt.get("measurableTarget") or opt.get("label") or "").strip()
        if payload.custom_answer and payload.custom_answer.strip():
            term.custom_answer = payload.custom_answer.strip()
            if not chosen_text:
                chosen_text = term.custom_answer

        if not chosen_text:
            raise BriefReadyError("Select a suggested option or enter a custom measurable answer.", status_code=422, code="clarification_empty")

        term.clarified_requirement = chosen_text
        term.status = "clarified" if payload.approve_clarification else "needs_follow_up"
        if payload.approve_clarification:
            term.approved_by = actor_label
            term.approved_at = now

            # Traceably update linked requirement & Evidence Ledger
            if term.requirement_id:
                req = db.get(RequirementRecord, term.requirement_id)
                if req and req.brief_id == brief.id:
                    history = list(req.confirmation_history_json or [])
                    history.append(
                        {
                            "action": "vague_word_clarified",
                            "vagueTerm": term.vague_term,
                            "clarifiedText": chosen_text,
                            "actor": actor_label,
                            "timestamp": now,
                        }
                    )
                    req.confirmation_history_json = history
                    if chosen_text not in req.explanation:
                        req.explanation = f"{req.explanation} Clarified ({term.vague_term}): {chosen_text}"
                    if req.category == "unclear":
                        req.category = "confirmed"
                    if req.verification_status in {"needs_review", "unverified"}:
                        req.verification_status = "confirmed"
                    req.updated_at = now

                    db.add(
                        EvidenceRecord(
                            id=_uid("ev"),
                            brief_id=brief.id,
                            requirement_id=req.id,
                            requirement_title=req.title,
                            quote=f"Original: \"{term.original_sentence}\" -> Agreed: \"{chosen_text}\"",
                            start_index=None,
                            end_index=None,
                            verification_status="verified",
                            evidence_source="client_questionnaire",
                            note=f"Vague term '{term.vague_term}' clarified by {actor_label}.",
                        )
                    )

        term.updated_at = now
        db.commit()
        db.refresh(term)
        return VagueWordService.term_to_schema(term)
