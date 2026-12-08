import re
import uuid
from typing import Literal, Optional
from ..schemas import (
    BriefVerificationSummarySchema,
    EvidenceSpanSchema,
    RequirementItemSchema,
    RequirementVerificationDetailSchema,
    RiskContradictionSchema,
)


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "into", "will", "should",
    "must", "need", "needs", "want", "wants", "user", "users", "system", "feature",
    "support", "allow", "ability", "screen", "page", "view", "data", "using", "have",
    "client", "app", "application", "project", "based", "when", "where", "what",
}

# Specific providers, frameworks, currencies, and numeric timeframes that must NEVER be fabricated
_NAMED_SPECIFICS_PATTERNS = [
    r"\bstripe\b", r"\bpaypal\b", r"\brazorpay\b", r"\bsquare\b", r"\bbraintree\b",
    r"\badyen\b", r"\bklarna\b", r"\bshopify\b",
    r"\breact\b", r"\bvue(?:\.js)?\b", r"\bangular\b", r"\bnext\.?js\b", r"\bsvelte\b",
    r"\bdjango\b", r"\bfastapi\b", r"\bflask\b", r"\bnode\.?js\b", r"\bexpress\b",
    r"\bpostgres(?:ql)?\b", r"\bmongodb\b", r"\bmysql\b", r"\bredis\b",
    r"\bfirebase\b", r"\bsupabase\b", r"\baws\b", r"\bazure\b", r"\bgcp\b",
    r"\$\s?\d[\d,]*(?:\.\d+)?[kKmM]?",
    r"\b\d+\s+(?:days?|weeks?|months?)\b",
]

_CONCEPT_SYNONYMS: dict[str, set[str]] = {
    "auth": {"login", "signin", "sign", "signup", "register", "password", "sso", "oauth", "account", "authentication"},
    "payment": {"pay", "checkout", "billing", "invoice", "subscription", "card", "deposit", "refund", "pricing"},
    "dashboard": {"analytics", "kpi", "metrics", "chart", "charts", "report", "reporting", "overview"},
    "booking": {"appointment", "schedule", "calendar", "slot", "reservation", "session"},
    "export": {"csv", "pdf", "download", "spreadsheet", "excel"},
    "notification": {"email", "sms", "alert", "alerts", "reminder", "reminders", "push"},
    "role": {"admin", "staff", "manager", "customer", "member", "permission", "permissions"},
    "search": {"filter", "filters", "lookup", "sort", "query"},
    "inventory": {"stock", "sku", "catalog", "product", "products", "warehouse", "order", "orders"},
}


def _semantic_tokens(text: str) -> set[str]:
    words = set(re.findall(r"[a-z0-9]{3,}", (text or "").lower())) - _STOPWORDS
    expanded = set(words)
    for concept, syn_set in _CONCEPT_SYNONYMS.items():
        if words & syn_set or concept in words:
            expanded.add(concept)
            expanded.update(syn_set)
    return expanded


def detect_fabricated_specifics(claim_text: str, source_text: str) -> list[str]:
    """
    Detect concrete providers, tech stacks, budgets, or deadlines present in an AI claim
    that do NOT appear anywhere in the source text.
    """
    claim_low = (claim_text or "").lower()
    source_low = (source_text or "").lower()
    flagged: list[str] = []
    for pat in _NAMED_SPECIFICS_PATTERNS:
        for match in re.finditer(pat, claim_low):
            token = match.group(0).strip()
            if token not in source_low and token not in flagged:
                flagged.append(token)
    return flagged


def verify_semantic_support(
    *,
    title: str,
    explanation: str,
    quote: str,
    full_source_text: str,
) -> tuple[Literal["strong", "partial", "weak", "none"], list[str], Optional[str]]:
    """
    Verify semantic alignment between a claim (title + explanation) and its cited quote,
    and flag fabricated specifics absent from the client's words.
    """
    claim_text = f"{title} {explanation}".strip()
    flagged = detect_fabricated_specifics(claim_text, f"{quote}\n{full_source_text}")

    claim_tokens = set(re.findall(r"[a-z0-9]{3,}", claim_text.lower())) - _STOPWORDS
    quote_tokens = _semantic_tokens(quote)

    if not claim_tokens or not quote.strip():
        return "none", flagged, "Missing quote or claim details."

    overlap = claim_tokens & quote_tokens
    ratio = len(overlap) / max(1, min(len(claim_tokens), 6))

    if flagged:
        return (
            "weak",
            flagged,
            f"Claim introduced unverified specifics not stated by client: {', '.join(flagged)}.",
        )
    if ratio >= 0.35 or len(overlap) >= 2:
        return "strong", [], None
    if len(overlap) == 1 or len(quote.strip()) >= 12:
        return "partial", [], "Quote exists in source text, though direct alignment is partial."
    return "none", [], "Cited quote does not semantically support the requirement claim."


def find_quote_span(source_text: str, quote: Optional[str]) -> tuple[Optional[int], Optional[int], bool]:
    """
    Locate a supporting quote inside the original client request.
    Returns (start_index, end_index, verified).
    """
    if not quote or not quote.strip():
        return None, None, False

    cleaned = quote.strip().strip('"').strip("'")
    if len(cleaned) < 4:
        return None, None, False

    idx = source_text.lower().find(cleaned.lower())
    if idx != -1:
        return idx, idx + len(cleaned), True

    # Whitespace-normalized regex fallback so minor line breaks/spaces still match exact words
    tokens = [re.escape(tok) for tok in cleaned.split() if tok]
    if len(tokens) >= 2:
        pattern = r"\s+".join(tokens)
        match = re.search(pattern, source_text, flags=re.IGNORECASE)
        if match:
            return match.start(), match.end(), True

    return None, None, False


class EvidenceService:
    """
    Unified Anti-Hallucination & Evidence Verification Gate across BriefReady pipelines:
    - Verifies verbatim quotes exist in original client text (or supplemental client responses).
    - Checks semantic alignment between claim and cited quote.
    - Detects fabricated payment providers, technologies, budgets, and deadlines.
    - Downgrades unsupported or fabricated 'confirmed' claims to 'unclear' / needs_review.
    - Distinguishes client facts from AI suggestions and never claims numeric scores prove accuracy.
    """

    @staticmethod
    def verify_requirements(
        raw_client_request: str,
        requirements: list[RequirementItemSchema],
        *,
        extra_verified_sources: Optional[str] = None,
    ) -> tuple[list[RequirementItemSchema], list[EvidenceSpanSchema]]:
        verified_reqs: list[RequirementItemSchema] = []
        evidence_spans: list[EvidenceSpanSchema] = []
        combined_source = raw_client_request if not extra_verified_sources else f"{raw_client_request}\n{extra_verified_sources}"

        for req in requirements:
            start_idx, end_idx, found = find_quote_span(raw_client_request, req.source_evidence)
            found_in_extra = False
            matched_exact: Optional[str] = None

            if found and start_idx is not None and end_idx is not None:
                matched_exact = raw_client_request[start_idx:end_idx]
            elif extra_verified_sources and req.source_evidence:
                ex_start, ex_end, found_in_extra = find_quote_span(extra_verified_sources, req.source_evidence)
                if found_in_extra and ex_start is not None and ex_end is not None:
                    matched_exact = extra_verified_sources[ex_start:ex_end]

            updated = req.model_copy(deep=True)
            is_verified_quote = bool(matched_exact)

            if updated.category == "missing":
                updated.verification_status = "unverified"
                ev_status = "unverified"
                quote_text = "No direct quote found in original request"
                note = "Missing prerequisite identified for client clarification."
                updated.verification_details = RequirementVerificationDetailSchema(
                    quote_verified=False,
                    semantic_support="none",
                    fabricated_specifics_flagged=[],
                    downgraded_from_confirmed=False,
                    verification_note=note,
                    origin_type="ai_suggestion",
                )
            elif is_verified_quote and matched_exact is not None:
                updated.source_evidence = matched_exact
                sem_level, flagged_specifics, sem_note = verify_semantic_support(
                    title=updated.title,
                    explanation=updated.explanation,
                    quote=matched_exact,
                    full_source_text=combined_source,
                )

                if updated.category == "confirmed" and (flagged_specifics or sem_level == "none"):
                    # Downgrade hallucinated specifics or semantically unsupported claims
                    updated.category = "unclear"
                    updated.verification_status = "needs_review"
                    if flagged_specifics:
                        updated.origin = "ai_inferred"
                    ev_status = "partial"
                    note = sem_note or "Downgraded: cited quote did not semantically support all claimed details."
                    updated.verification_details = RequirementVerificationDetailSchema(
                        quote_verified=True,
                        semantic_support=sem_level,
                        fabricated_specifics_flagged=flagged_specifics,
                        downgraded_from_confirmed=True,
                        verification_note=note,
                        origin_type="ai_suggestion",
                    )
                elif updated.category == "confirmed":
                    updated.verification_status = "confirmed"
                    ev_status = "verified"
                    note = sem_note
                    updated.verification_details = RequirementVerificationDetailSchema(
                        quote_verified=True,
                        semantic_support=sem_level,
                        fabricated_specifics_flagged=[],
                        downgraded_from_confirmed=False,
                        verification_note="Verbatim quote verified and semantically aligned.",
                        origin_type="manual" if updated.origin == "user_edited" else "client_fact",
                    )
                else:
                    updated.verification_status = "needs_review"
                    ev_status = "partial"
                    note = sem_note or "Quoted in source text, but scope requires measurable clarification."
                    updated.verification_details = RequirementVerificationDetailSchema(
                        quote_verified=True,
                        semantic_support=sem_level,
                        fabricated_specifics_flagged=flagged_specifics,
                        downgraded_from_confirmed=False,
                        verification_note=note,
                        origin_type="client_fact",
                    )
                quote_text = matched_exact
            else:
                was_confirmed = updated.category == "confirmed"
                if was_confirmed:
                    updated.category = "unclear"
                updated.origin = "ai_inferred" if was_confirmed else updated.origin
                updated.verification_status = "needs_review" if updated.source_evidence else "unverified"
                ev_status = "unverified"
                quote_text = updated.source_evidence or "No direct quote found in original request"
                flagged_specifics = detect_fabricated_specifics(
                    f"{updated.title} {updated.explanation}", combined_source
                )
                note = (
                    "Downgraded from Confirmed: supporting quote could not be verified verbatim in original text."
                    if was_confirmed
                    else "Supporting quote not verified verbatim in original request."
                )
                updated.verification_details = RequirementVerificationDetailSchema(
                    quote_verified=False,
                    semantic_support="none",
                    fabricated_specifics_flagged=flagged_specifics,
                    downgraded_from_confirmed=was_confirmed,
                    verification_note=note,
                    origin_type="ai_suggestion",
                )

            verified_reqs.append(updated)
            evidence_spans.append(
                EvidenceSpanSchema(
                    id=_uid("ev"),
                    requirement_id=updated.id,
                    requirement_title=updated.title,
                    quote=quote_text,
                    start_index=start_idx,
                    end_index=end_idx,
                    verification_status=ev_status,
                    evidence_source=updated.evidence_source,
                    note=note,
                )
            )

        return verified_reqs, evidence_spans

    @staticmethod
    def verify_risks(
        source_text: str,
        risks: list[RiskContradictionSchema],
    ) -> tuple[list[RiskContradictionSchema], int]:
        """Verify contradiction quotes against source text; clear unverified fabricated quotes."""
        verified: list[RiskContradictionSchema] = []
        unverified_count = 0
        for rk in risks:
            item = rk.model_copy(deep=True)
            if item.source_evidence_a:
                s, e, ok_a = find_quote_span(source_text, item.source_evidence_a)
                if ok_a and s is not None and e is not None:
                    item.source_evidence_a = source_text[s:e]
                else:
                    unverified_count += 1
                    item.source_evidence_a = None
            if item.source_evidence_b:
                s, e, ok_b = find_quote_span(source_text, item.source_evidence_b)
                if ok_b and s is not None and e is not None:
                    item.source_evidence_b = source_text[s:e]
                else:
                    unverified_count += 1
                    item.source_evidence_b = None
            verified.append(item)
        return verified, unverified_count

    @staticmethod
    def verify_scope_comparison(
        *,
        original_summary: str,
        proposed_change: str,
        added: list[str],
        removed: list[str],
        modified: list[str],
    ) -> tuple[list[str], list[str], list[str]]:
        """
        Filter or annotate Scope Time Machine diffs so fabricated claims with zero token
        overlap in either Version A or Version B are excluded from factual added/removed/modified lists.
        """
        combined = f"{original_summary}\n{proposed_change}"
        orig_tokens = _semantic_tokens(original_summary)
        prop_tokens = _semantic_tokens(proposed_change)
        all_tokens = orig_tokens | prop_tokens

        def _is_grounded(item: str, preferred_tokens: set[str]) -> bool:
            if detect_fabricated_specifics(item, combined):
                return False
            item_tokens = set(re.findall(r"[a-z0-9]{3,}", item.lower())) - _STOPWORDS
            if not item_tokens:
                return False
            return bool(item_tokens & (preferred_tokens or all_tokens))

        clean_added = [i for i in added if _is_grounded(i, prop_tokens)]
        clean_removed = [i for i in removed if _is_grounded(i, orig_tokens)]
        clean_modified = [i for i in modified if _is_grounded(i, all_tokens)]
        return clean_added, clean_removed, clean_modified

    @staticmethod
    def summarize_verification(
        requirements: list[RequirementItemSchema],
        unverified_risks: int = 0,
    ) -> BriefVerificationSummarySchema:
        verified_facts = sum(1 for r in requirements if r.category == "confirmed" and r.verification_status == "confirmed")
        downgraded = sum(
            1
            for r in requirements
            if r.verification_details and r.verification_details.downgraded_from_confirmed
        )
        flagged = sum(
            1
            for r in requirements
            if r.verification_details and len(r.verification_details.fabricated_specifics_flagged) > 0
        )
        return BriefVerificationSummarySchema(
            total_requirements=len(requirements),
            verified_client_facts=verified_facts,
            downgraded_claims=downgraded,
            flagged_hallucinations=flagged,
            unverified_risks=unverified_risks,
        )
