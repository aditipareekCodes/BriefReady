import re
import uuid
from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..exceptions import AuthorizationError, BriefReadyError, EntityNotFoundError
from ..models import (
    BriefMemoryApplicationRecord,
    BriefRecord,
    ClientInvitationRecord,
    ClientMemoryRecord,
    ClientRecord,
)
from ..schemas import (
    BriefMemoryApplicationSchema,
    ClientMemorySchema,
    ClientSchema,
    FinalBriefContentSchema,
    MemoryCategory,
    MemoryStatus,
)
from .evidence_service import find_quote_span
from .mapper import memory_app_to_schema, memory_record_to_schema


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def normalize_text_key(value: str) -> str:
    return re.sub(r"\s+", " ", (value or "").strip().lower())


# Curated preference matchers grounded in explicit client statements (never fabricated!)
_PREFERENCE_RULES: list[
    tuple[str, MemoryCategory, str, list[tuple[str, str]]]
] = [
    (
        "frontend_framework",
        "technology",
        "Frontend Framework",
        [
            (r"\breact(?:\.js)?\b", "React"),
            (r"\bvue(?:\.js)?\b", "Vue"),
            (r"\bangular\b", "Angular"),
            (r"\bnext\.?js\b", "Next.js"),
            (r"\bsvelte(?:kit)?\b", "Svelte"),
            (r"\btailwind(?:\s+css)?\b", "Tailwind CSS"),
        ],
    ),
    (
        "backend_database",
        "technology",
        "Backend / Database Preference",
        [
            (r"\bpostgres(?:ql)?\b", "PostgreSQL"),
            (r"\bmongodb\b", "MongoDB"),
            (r"\bmysql\b", "MySQL"),
            (r"\bsupabase\b", "Supabase"),
            (r"\bfirebase\b", "Firebase"),
            (r"\bdjango\b", "Django"),
            (r"\bfastapi\b", "FastAPI"),
            (r"\bnode\.?js\b", "Node.js"),
        ],
    ),
    (
        "payment_provider",
        "payments",
        "Payment Provider",
        [
            (r"\bstripe\b", "Stripe"),
            (r"\bpaypal\b", "PayPal"),
            (r"\brazorpay\b", "Razorpay"),
            (r"\bsquare\b", "Square"),
            (r"\badyen\b", "Adyen"),
            (r"\binvoice(?:\s+billing|\s+net-?30)?\b", "Invoice / Net Billing"),
        ],
    ),
    (
        "auth_method",
        "security",
        "Authentication Preference",
        [
            (r"\bgoogle\s+(?:sso|oauth|login|sign-?in)\b", "Google SSO"),
            (r"\bmicrosoft\s+(?:sso|oauth|entra|login)\b", "Microsoft SSO"),
            (r"\bmagic\s+link\b", "Magic Link Passwordless"),
            (r"\b2fa\b|\btwo-?factor\b|\bmfa\b", "Two-Factor Authentication"),
            (r"\bemail\s*(?:/|and)?\s*password\b", "Email & Password"),
        ],
    ),
    (
        "hosting_platform",
        "technology",
        "Hosting & Infrastructure",
        [
            (r"\baws\b|\bamazon web services\b", "AWS"),
            (r"\bvercel\b", "Vercel"),
            (r"\bgoogle cloud\b|\bgcp\b", "Google Cloud"),
            (r"\bazure\b", "Microsoft Azure"),
            (r"\bcloudflare\b", "Cloudflare"),
        ],
    ),
    (
        "design_style",
        "design",
        "Design & Accessibility Standard",
        [
            (r"\bdark\s+mode\b", "Dark Mode Support"),
            (r"\bwcag\b|\baccessibility\b|\ba11y\b", "Accessibility (WCAG)"),
            (r"\bminimalist\b|\bclean\s+(?:ui|design)\b", "Clean Minimalist UI"),
            (r"\bmobile[- ]first\b|\bresponsive\b", "Mobile-First Responsive"),
        ],
    ),
    (
        "communication_preference",
        "communication",
        "Communication & Review Cadence",
        [
            (r"\bslack\b", "Slack Updates"),
            (r"\bweekly\s+(?:check-?in|call|sync|update|status)\b", "Weekly Status Sync"),
            (r"\bfigma\b", "Figma Prototype Reviews"),
        ],
    ),
    (
        "compliance_standard",
        "security",
        "Compliance Requirement",
        [
            (r"\bgdpr\b", "GDPR Compliance"),
            (r"\bhipaa\b", "HIPAA Compliance"),
            (r"\bsoc\s?2\b", "SOC 2 Controls"),
        ],
    ),
]


def _sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+|\n+", (text or "").strip())
    return [p.strip() for p in parts if len(p.strip()) >= 5]


class MemoryService:
    """
    Persistent per-client identity and preference memory service.
    Guarantees:
    - Strict per-freelancer & per-client isolation.
    - Every memory has verbatim source_evidence and source_brief_id provenance.
    - Deduplication across suggested/confirmed memories.
    - Conflicts between returning client general preferences and new project instructions
      flag the project application override WITHOUT silently overwriting general memory.
    """

    @staticmethod
    def resolve_or_create_client(
        db: Session,
        *,
        freelancer_id: str,
        client_name: str,
        client_email: Optional[str] = None,
        client_id: Optional[str] = None,
    ) -> ClientRecord:
        now = _now_iso()
        clean_name = (client_name or "").strip() or "Client"
        norm_name = normalize_text_key(clean_name)
        clean_email = (client_email or "").strip().lower() or None

        if client_id:
            rec = db.get(ClientRecord, client_id)
            if rec is None:
                raise EntityNotFoundError("Client", client_id)
            if rec.freelancer_id != freelancer_id:
                raise AuthorizationError("You do not have access to this client profile.")
            if clean_email and not rec.normalized_email:
                rec.email = clean_email
                rec.normalized_email = clean_email
                rec.updated_at = now
            return rec

        if clean_email:
            by_email = db.scalars(
                select(ClientRecord).where(
                    ClientRecord.freelancer_id == freelancer_id,
                    ClientRecord.normalized_email == clean_email,
                )
            ).first()
            if by_email is not None:
                return by_email

        by_name = db.scalars(
            select(ClientRecord).where(
                ClientRecord.freelancer_id == freelancer_id,
                ClientRecord.normalized_name == norm_name,
            )
        ).first()
        if by_name is not None:
            if clean_email and not by_name.normalized_email:
                by_name.email = clean_email
                by_name.normalized_email = clean_email
                by_name.updated_at = now
            return by_name

        client = ClientRecord(
            id=_uid("cli"),
            freelancer_id=freelancer_id,
            canonical_name=clean_name,
            normalized_name=norm_name,
            email=clean_email,
            normalized_email=clean_email,
            company_name=None,
            notes=None,
            created_at=now,
            updated_at=now,
        )
        db.add(client)
        db.flush()
        return client

    @staticmethod
    def client_to_schema(db: Session, client: ClientRecord) -> ClientSchema:
        proj_count = len(
            db.scalars(
                select(BriefRecord.id).where(
                    BriefRecord.freelancer_id == client.freelancer_id,
                    BriefRecord.client_id == client.id,
                )
            ).all()
        )
        mems = list(client.memories)
        confirmed_cnt = sum(1 for m in mems if m.status == "confirmed")
        suggested_cnt = sum(1 for m in mems if m.status == "suggested")
        return ClientSchema(
            id=client.id,
            canonical_name=client.canonical_name,
            email=client.email,
            company_name=client.company_name,
            notes=client.notes,
            project_count=proj_count,
            confirmed_memory_count=confirmed_cnt,
            suggested_memory_count=suggested_cnt,
            created_at=client.created_at,
            updated_at=client.updated_at,
            memories=[memory_record_to_schema(m) for m in mems],
        )

    @staticmethod
    def extract_candidates_from_text(
        *,
        source_text: str,
    ) -> list[dict[str, str]]:
        """
        Scan verbatim client text for reusable preferences (stack, payments, auth, design, etc.).
        Only matches explicit terms backed by an exact quote sentence.
        """
        candidates: list[dict[str, str]] = []
        seen_keys_vals: set[tuple[str, str]] = set()
        sentences = _sentences(source_text)

        for sentence in sentences:
            low = sentence.lower()
            for memory_key, category, label, value_patterns in _PREFERENCE_RULES:
                for pat, value_label in value_patterns:
                    if re.search(pat, low):
                        norm_val = normalize_text_key(value_label)
                        if (memory_key, norm_val) in seen_keys_vals:
                            continue
                        seen_keys_vals.add((memory_key, norm_val))
                        candidates.append(
                            {
                                "memory_key": memory_key,
                                "category": category,
                                "title": f"{label}: {value_label}",
                                "preference_value": value_label,
                                "summary": f"Client stated preference for {value_label} ({label.lower()}).",
                                "source_evidence": sentence[:500],
                            }
                        )
        return candidates

    @staticmethod
    def create_suggested_memories_for_brief(
        db: Session,
        *,
        brief: BriefRecord,
        client: ClientRecord,
        extra_text: str = "",
    ) -> list[ClientMemoryRecord]:
        """
        Extract reusable preference candidates from a project's text and store them as
        'suggested' (unconfirmed) memories without creating duplicates.
        """
        now = _now_iso()
        combined = brief.raw_client_request
        if extra_text.strip():
            combined = f"{combined}\n{extra_text.strip()}"

        raw_candidates = MemoryService.extract_candidates_from_text(source_text=combined)
        existing_mems = list(
            db.scalars(
                select(ClientMemoryRecord).where(
                    ClientMemoryRecord.client_id == client.id,
                    ClientMemoryRecord.freelancer_id == client.freelancer_id,
                )
            ).all()
        )
        existing_active = {
            (m.memory_key, m.normalized_value)
            for m in existing_mems
            if m.status in {"suggested", "confirmed"}
        }
        confirmed_by_key: dict[str, ClientMemoryRecord] = {
            m.memory_key: m for m in existing_mems if m.status == "confirmed"
        }

        created: list[ClientMemoryRecord] = []
        for cand in raw_candidates:
            norm_val = normalize_text_key(cand["preference_value"])
            if (cand["memory_key"], norm_val) in existing_active:
                continue

            # Check conflict with existing general confirmed preference on same memory_key
            existing_conf = confirmed_by_key.get(cand["memory_key"])
            conflict_id = (
                existing_conf.id
                if existing_conf and existing_conf.normalized_value != norm_val
                else None
            )

            mem = ClientMemoryRecord(
                id=_uid("mem"),
                freelancer_id=client.freelancer_id,
                client_id=client.id,
                source_brief_id=brief.id,
                source_brief_name=brief.name,
                memory_key=cand["memory_key"],
                category=cand["category"],
                title=cand["title"],
                preference_value=cand["preference_value"],
                normalized_value=norm_val,
                summary=cand["summary"],
                source_evidence=cand["source_evidence"],
                status="suggested",
                conflicts_with_memory_id=conflict_id,
                created_at=now,
                updated_at=now,
                confirmed_at=None,
            )
            db.add(mem)
            created.append(mem)
            existing_active.add((cand["memory_key"], norm_val))

        db.flush()
        return created

    @staticmethod
    def prepare_returning_client_applications(
        db: Session,
        *,
        brief: BriefRecord,
        client: ClientRecord,
    ) -> list[BriefMemoryApplicationRecord]:
        """
        Retrieve confirmed memories for a returning client (from other projects) and attach
        pending suggestion applications to this brief. Detects conflicts against new project
        instructions without overwriting general confirmed memories!
        """
        now = _now_iso()
        confirmed_mems = list(
            db.scalars(
                select(ClientMemoryRecord).where(
                    ClientMemoryRecord.client_id == client.id,
                    ClientMemoryRecord.freelancer_id == client.freelancer_id,
                    ClientMemoryRecord.status == "confirmed",
                )
            ).all()
        )
        existing_apps = {
            app.memory_id: app
            for app in db.scalars(
                select(BriefMemoryApplicationRecord).where(
                    BriefMemoryApplicationRecord.brief_id == brief.id
                )
            ).all()
        }

        new_candidates = MemoryService.extract_candidates_from_text(
            source_text=brief.raw_client_request
        )
        new_by_key = {c["memory_key"]: c["preference_value"] for c in new_candidates}

        apps: list[BriefMemoryApplicationRecord] = []
        for mem in confirmed_mems:
            # Skip memories originally extracted solely from this exact brief if it hasn't been used elsewhere yet?
            # Actually if source_brief_id == brief.id, it belongs to THIS brief; for returning client reuse,
            # focus on memories from previous projects OR already confirmed on the client profile.
            if mem.source_brief_id == brief.id:
                continue

            if mem.id in existing_apps:
                apps.append(existing_apps[mem.id])
                continue

            new_val = new_by_key.get(mem.memory_key)
            conflict_note: Optional[str] = None
            override_val: Optional[str] = None
            if new_val and normalize_text_key(new_val) != mem.normalized_value:
                conflict_note = (
                    f"New project instructions mention '{new_val}', which conflicts with previous "
                    f"general preference '{mem.preference_value}'. Use '{new_val}' for this project "
                    f"without overwriting the saved preference."
                )
                override_val = new_val

            app_rec = BriefMemoryApplicationRecord(
                id=_uid("bma"),
                brief_id=brief.id,
                client_id=client.id,
                memory_id=mem.id,
                decision="pending",
                decided_by=None,
                conflict_note=conflict_note,
                project_override_value=override_val,
                created_at=now,
                updated_at=now,
            )
            db.add(app_rec)
            apps.append(app_rec)

        db.flush()
        return apps

    @staticmethod
    def sync_final_brief_preferences(db: Session, brief: BriefRecord) -> None:
        """
        Reflect only explicitly approved ('applied') preferences (with project-specific overrides
        if conflicting) inside final_brief_json['appliedClientPreferences'].
        """
        db.flush()
        applied_apps = list(
            db.scalars(
                select(BriefMemoryApplicationRecord).where(
                    BriefMemoryApplicationRecord.brief_id == brief.id,
                    BriefMemoryApplicationRecord.decision == "applied",
                )
            ).all()
        )
        lines: list[str] = []
        for app_rec in applied_apps:
            mem = app_rec.memory
            if mem is None or mem.status in {"rejected", "outdated"}:
                continue
            chosen = app_rec.project_override_value or mem.preference_value
            suffix = (
                f" [Project override; general preference remains '{mem.preference_value}']"
                if app_rec.project_override_value
                and normalize_text_key(app_rec.project_override_value) != mem.normalized_value
                else f" [From prior project: {mem.source_brief_name or 'Client Profile'}]"
            )
            lines.append(f"{mem.title.split(':')[0]}: {chosen}{suffix}")

        fb = FinalBriefContentSchema.model_validate(brief.final_brief_json or {})
        fb.applied_client_preferences = lines
        brief.final_brief_json = fb.model_dump(by_alias=True)

    @staticmethod
    def list_client_applications_for_brief(
        db: Session,
        brief_id: str,
    ) -> list[BriefMemoryApplicationSchema]:
        apps = list(
            db.scalars(
                select(BriefMemoryApplicationRecord)
                .where(BriefMemoryApplicationRecord.brief_id == brief_id)
                .order_by(BriefMemoryApplicationRecord.created_at.asc())
            ).all()
        )
        result: list[BriefMemoryApplicationSchema] = []
        for a in apps:
            if a.memory is not None:
                result.append(memory_app_to_schema(a))
        return result

    @staticmethod
    def add_or_update_memory(
        db: Session,
        *,
        freelancer_id: str,
        client: ClientRecord,
        memory_key: str,
        category: MemoryCategory,
        title: str,
        preference_value: str,
        summary: str,
        source_evidence: str,
        status: MemoryStatus = "confirmed",
        source_brief: Optional[BriefRecord] = None,
    ) -> ClientMemoryRecord:
        now = _now_iso()
        norm_key = normalize_text_key(memory_key).replace(" ", "_")
        norm_val = normalize_text_key(preference_value)

        dup = db.scalars(
            select(ClientMemoryRecord).where(
                ClientMemoryRecord.client_id == client.id,
                ClientMemoryRecord.freelancer_id == freelancer_id,
                ClientMemoryRecord.memory_key == norm_key,
                ClientMemoryRecord.normalized_value == norm_val,
                ClientMemoryRecord.status.in_(["suggested", "confirmed"]),
            )
        ).first()
        if dup is not None:
            raise BriefReadyError(
                f"A memory for '{preference_value}' under '{memory_key}' already exists for this client.",
                status_code=409,
                code="duplicate_memory",
            )

        existing_conf = db.scalars(
            select(ClientMemoryRecord).where(
                ClientMemoryRecord.client_id == client.id,
                ClientMemoryRecord.freelancer_id == freelancer_id,
                ClientMemoryRecord.memory_key == norm_key,
                ClientMemoryRecord.status == "confirmed",
            )
        ).first()

        mem = ClientMemoryRecord(
            id=_uid("mem"),
            freelancer_id=freelancer_id,
            client_id=client.id,
            source_brief_id=source_brief.id if source_brief else None,
            source_brief_name=source_brief.name if source_brief else None,
            memory_key=norm_key,
            category=category,
            title=title.strip(),
            preference_value=preference_value.strip(),
            normalized_value=norm_val,
            summary=summary.strip(),
            source_evidence=source_evidence.strip(),
            status=status,
            conflicts_with_memory_id=existing_conf.id if existing_conf else None,
            created_at=now,
            updated_at=now,
            confirmed_at=now if status == "confirmed" else None,
        )
        db.add(mem)
        db.flush()
        return mem
