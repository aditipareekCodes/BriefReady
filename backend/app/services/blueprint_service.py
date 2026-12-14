import re
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from ..exceptions import BriefReadyError, EntityNotFoundError, GeminiAPIError, GeminiUnavailableError
from ..models import (
    BlueprintFeedbackRecord,
    BlueprintRevisionRecord,
    BlueprintScreenRecord,
    BriefRecord,
    DecisionRecord,
    EvidenceRecord,
    ProductBlueprintRecord,
)
from ..schemas import (
    BlueprintElementSchema,
    BlueprintFeedbackSchema,
    BlueprintJourneySchema,
    BlueprintJourneyStepSchema,
    BlueprintOrigin,
    BlueprintRevisionSchema,
    BlueprintRoleSchema,
    BlueprintScreenSchema,
    ClientBlueprintFeedbackItemInput,
    ClientBlueprintPayloadSchema,
    ExpectationMatchSummarySchema,
    ExpectationStatus,
    GeminiBlueprintOutput,
    ProductBlueprintSchema,
    ResolveBlueprintFeedbackRequest,
    UpdateBlueprintScreenRequest,
)
from .evidence_service import detect_fabricated_specifics, find_quote_span
from .extraction_service import build_final_brief
from .gemini_service import GeminiService
from .mapper import brief_record_to_schema


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return cleaned[:60] or f"screen-{uuid.uuid4().hex[:4]}"


def _gather_client_answers_text(brief: BriefRecord) -> str:
    chunks: list[str] = []
    for inv in brief.invitations:
        for resp in inv.responses:
            opts = list(resp.selected_options_json or [])
            if opts:
                chunks.append(", ".join(opts))
            if resp.other_text:
                chunks.append(resp.other_text)
            if resp.text_answer:
                chunks.append(resp.text_answer)
    for ev in brief.evidence:
        if getattr(ev, "evidence_source", "") == "client_questionnaire" and ev.quote:
            chunks.append(ev.quote)
    return "\n".join(chunks)


def _detect_domain(text: str) -> str:
    low = text.lower()
    if any(k in low for k in ["patient", "clinic", "telehealth", "doctor", "medical", "intake", "hipaa", "ehr"]):
        return "healthcare"
    if any(k in low for k in ["course", "student", "lesson", "quiz", "curriculum", "cohort", "tutor", "campus", "shuttle"]):
        return "education"
    if any(k in low for k in ["cart", "checkout", "wholesale", "sku", "ecommerce", "storefront", "net-30", "reorder", "catalog", "roastery"]):
        return "ecommerce"
    if any(k in low for k in ["book", "booking", "appointment", "calendar", "reservation", "pilates", "studio", "schedule", "slot"]):
        return "booking"
    if any(k in low for k in ["community", "feed", "post", "comment", "creator", "follow", "social", "forum", "message"]):
        return "social"
    if any(k in low for k in ["analytics", "kpi", "triage", "sla", "ticket", "report", "metric", "admin panel", "inventory"]):
        return "dashboard"
    if any(k in low for k in ["saas", "workspace", "subscription", "tenant", "workflow", "portal", "dispatch"]):
        return "saas"
    return "custom"


class BlueprintService:
    """
    Generates, incrementally updates, verifies, reconciles, and syncs
    project-specific Visual Product Blueprints for BriefReady Expectation Match.
    """

    def __init__(self, gemini_service: GeminiService | None = None):
        self.gemini = gemini_service or GeminiService()

    def _verify_origin_and_status(
        self,
        *,
        brief: BriefRecord,
        answers_blob: str,
        raw_origin: str,
        source_quote: Optional[str],
        linked_req_id: Optional[str],
        confidence_note: Optional[str],
    ) -> tuple[BlueprintOrigin, ExpectationStatus, Optional[str], Optional[str], bool]:
        """
        Verify source quotes against immutable original request or submitted client responses.
        Never allows unverified AI suggestions to become confirmed automatically.
        """
        req_by_id = {r.id: r for r in brief.requirements}
        linked_req = req_by_id.get(linked_req_id) if linked_req_id else None

        quote = (source_quote or "").strip() or (
            linked_req.source_evidence if linked_req and linked_req.source_evidence else None
        )
        found_orig = bool(quote and find_quote_span(brief.raw_client_request, quote)[2])
        found_ans = bool(quote and answers_blob and find_quote_span(answers_blob, quote)[2])

        if raw_origin == "client_stated" and (found_orig or found_ans):
            # Guard against fabricated providers/tech/dates on blueprint elements
            combined_blob = f"{brief.raw_client_request}\n{answers_blob}"
            if quote and detect_fabricated_specifics(quote, combined_blob):
                return (
                    "ai_suggested",
                    "suggested",
                    None,
                    "Suggested element — quote specifics could not be matched to client sources.",
                    False,
                )
            if linked_req and linked_req.category in {"unclear", "missing"}:
                return (
                    "client_stated",
                    "unresolved",
                    quote,
                    confidence_note or f"Mentioned in source text, but '{linked_req.title}' still needs scope clarification.",
                    False,
                )
            return (
                "client_stated",
                "confirmed",
                quote,
                confidence_note,
                True,  # Freelancer interpretation confirmed from source quote; still awaits client_confirmed
            )

        if raw_origin == "freelancer_edited":
            return (
                "freelancer_edited",
                "unresolved",
                quote if (found_orig or found_ans) else None,
                confidence_note or "Added by freelancer; awaiting client review.",
                True,
            )

        # AI suggestion fallback (strictly cannot auto-confirm)
        return (
            "ai_suggested",
            "suggested",
            None,
            confidence_note or "AI-suggested element based on project domain; requires client and freelancer confirmation.",
            False,
        )

    def _build_draft_blueprint_data(
        self,
        *,
        brief: BriefRecord,
        mode: Literal["auto", "demo", "gemini"],
    ) -> tuple[str, str, str, list[dict], list[dict], list[dict], Optional[str]]:
        """
        Returns (generation_mode, product_type_label, summary, roles, journeys, screens_payload, error_note).
        """
        answers_blob = _gather_client_answers_text(brief)
        use_gemini = mode == "gemini" or (
            mode == "auto" and self.gemini.settings.is_gemini_configured
        )

        if use_gemini:
            req_lines = "\n".join(
                f"- [{r.category.upper()}] id={r.id} | title={r.title} | evidence={r.source_evidence or 'None'} | detail={r.explanation}"
                for r in brief.requirements
            )
            try:
                ai_out = self.gemini.generate_product_blueprint(
                    project_name=brief.name,
                    client_name=brief.client_name,
                    raw_client_request=brief.raw_client_request,
                    requirements_context=req_lines,
                    client_answers_context=answers_blob,
                )
                return self._normalize_gemini_blueprint(brief, answers_blob, ai_out)
            except (GeminiUnavailableError, GeminiAPIError) as exc:
                if mode == "gemini":
                    raise
                gen_mode, ptype, summary, roles, journeys, screens = self._build_deterministic_blueprint(
                    brief, answers_blob
                )
                return gen_mode, ptype, summary, roles, journeys, screens, f"Gemini fallback to deterministic blueprint: {exc}"

        gen_mode, ptype, summary, roles, journeys, screens = self._build_deterministic_blueprint(
            brief, answers_blob
        )
        return gen_mode, ptype, summary, roles, journeys, screens, None

    def _normalize_gemini_blueprint(
        self,
        brief: BriefRecord,
        answers_blob: str,
        ai_out: GeminiBlueprintOutput,
    ) -> tuple[str, str, str, list[dict], list[dict], list[dict], Optional[str]]:
        req_by_title = {r.title.lower(): r.id for r in brief.requirements}
        slug_to_id: dict[str, str] = {}
        screens_raw: list[dict] = []

        for s in ai_out.screens:
            sid = _uid("scr")
            slug_to_id[s.slug] = sid

        for idx, s in enumerate(ai_out.screens):
            sid = slug_to_id[s.slug]
            linked_req_id = (
                req_by_title.get(s.linked_requirement_title.lower())
                if s.linked_requirement_title
                else None
            )
            origin, status, quote, conf_note, f_approved = self._verify_origin_and_status(
                brief=brief,
                answers_blob=answers_blob,
                raw_origin=s.origin,
                source_quote=s.source_quote,
                linked_req_id=linked_req_id,
                confidence_note=s.confidence_note,
            )

            elements: list[dict] = []
            for el in s.elements:
                el_req_id = (
                    req_by_title.get(el.linked_requirement_title.lower())
                    if el.linked_requirement_title
                    else linked_req_id
                )
                e_origin, e_status, e_quote, e_note, e_f_approved = self._verify_origin_and_status(
                    brief=brief,
                    answers_blob=answers_blob,
                    raw_origin=el.origin,
                    source_quote=el.source_quote,
                    linked_req_id=el_req_id,
                    confidence_note=el.confidence_note,
                )
                elements.append(
                    BlueprintElementSchema(
                        id=_uid("el"),
                        element_type=el.element_type,
                        label=el.label,
                        description=el.description,
                        value_preview=el.value_preview,
                        options=list(el.options),
                        target_screen_id=slug_to_id.get(el.target_screen_slug or ""),
                        origin=e_origin,
                        linked_requirement_id=el_req_id,
                        source_quote=e_quote,
                        confidence_note=e_note,
                        expectation_status=e_status,
                        freelancer_approved=e_f_approved,
                        client_confirmed=False,
                    ).model_dump(by_alias=True)
                )

            screens_raw.append(
                {
                    "id": sid,
                    "position": idx,
                    "title": s.title,
                    "slug": s.slug,
                    "role_ids": list(s.role_ids) or ["role-primary"],
                    "layout_type": s.layout_type,
                    "purpose": s.purpose,
                    "origin": origin,
                    "linked_requirement_id": linked_req_id,
                    "source_quote": quote,
                    "confidence_note": conf_note,
                    "expectation_status": status,
                    "freelancer_approved": f_approved,
                    "client_confirmed": False,
                    "elements": elements,
                    "sample_data": {
                        "isSimulated": True,
                        "items": s.sample_items or [
                            {"title": f"{brief.name} Sample Item", "subtitle": s.purpose, "status": "Active"}
                        ],
                    },
                }
            )

        first_screen_id = screens_raw[0]["id"] if screens_raw else ""
        roles = [
            BlueprintRoleSchema(
                id=r.id,
                name=r.name,
                description=r.description,
                entry_screen_id=slug_to_id.get(r.entry_screen_slug, first_screen_id),
            ).model_dump(by_alias=True)
            for r in ai_out.user_roles
        ] or [
            BlueprintRoleSchema(
                id="role-primary",
                name="Primary User",
                description="Core product end user.",
                entry_screen_id=first_screen_id,
            ).model_dump(by_alias=True)
        ]

        journeys = []
        for j in ai_out.user_journeys:
            steps = []
            for s_slug, act in zip(j.step_screen_slugs, j.step_actions):
                if s_slug in slug_to_id:
                    s_match = next(sr for sr in screens_raw if sr["slug"] == s_slug)
                    steps.append(
                        BlueprintJourneyStepSchema(
                            screen_id=s_match["id"],
                            screen_title=s_match["title"],
                            action_label=act,
                        )
                    )
            if steps:
                journeys.append(
                    BlueprintJourneySchema(
                        id=_uid("jrn"),
                        role_id=j.role_id,
                        title=j.title,
                        summary=j.summary,
                        steps=steps,
                    ).model_dump(by_alias=True)
                )

        return (
            "gemini",
            ai_out.product_type_label,
            ai_out.summary,
            roles,
            journeys,
            screens_raw,
            None,
        )

    def _build_deterministic_blueprint(
        self,
        brief: BriefRecord,
        answers_blob: str,
    ) -> tuple[str, str, str, list[dict], list[dict], list[dict]]:
        raw_text = f"{brief.name} {brief.project_context or ''} {brief.raw_client_request} {answers_blob}"
        domain = _detect_domain(raw_text)
        raw_low = raw_text.lower()

        domain_labels = {
            "ecommerce": "Commerce & Wholesale Ordering Platform",
            "booking": "Scheduling & Booking Application",
            "healthcare": "Healthcare Portal & Intake Application",
            "education": "Learning & Campus Operations Platform",
            "social": "Community & Creator Workspace",
            "dashboard": "Operations & Analytics Dashboard",
            "saas": "SaaS Product & Workflow Portal",
            "custom": "Custom Interactive Web Application",
        }
        product_type_label = domain_labels.get(domain, "Custom Web Application")
        # The commerce template below was written for B2B wholesale (contract pricing, Net-30). Consumer stores
        # (e.g. flowers & gifts) get a neutral retail variant so the client never sees unrelated sample content.
        is_wholesale = any(k in raw_low for k in ["wholesale", "net-30", "net 30", "roastery", "contract pric", "b2b", "sku"])
        if domain == "ecommerce" and not is_wholesale:
            product_type_label = "Online Store & Ordering Platform"

        # Extract roles strictly from project requirements/text + optional AI-suggested admin
        roles: list[dict] = []
        has_admin = any(k in raw_low for k in ["admin", "ops", "staff", "manager", "driver", "seller", "instructor", "therapist", "doctor"])
        has_customer = any(k in raw_low for k in ["cafe", "customer", "client", "member", "student", "patient", "buyer", "user"])

        if domain == "ecommerce" and not is_wholesale:
            roles.append({"id": "role-buyer", "name": "Customer", "description": "Browse products, add to cart, check out, and follow order status.", "entryScreenId": ""})
        elif domain == "ecommerce":
            roles.append({"id": "role-buyer", "name": "Buyer / Account", "description": "Browse catalog, view pricing, and place/track orders.", "entryScreenId": ""})
        elif domain == "booking":
            roles.append({"id": "role-client", "name": "Member / Guest", "description": "Browse services/classes, pick timeslots, and confirm bookings.", "entryScreenId": ""})
        elif domain == "healthcare":
            roles.append({"id": "role-patient", "name": "Patient", "description": "Complete intake, schedule visits, and view care updates.", "entryScreenId": ""})
        elif domain == "education":
            roles.append({"id": "role-learner", "name": "Student / Participant", "description": "Access resources, reserve sessions, or track progress.", "entryScreenId": ""})
        else:
            roles.append({"id": "role-user", "name": "End User" if has_customer else "Primary User", "description": "Core authenticated or public user interacting with the main workflow.", "entryScreenId": ""})

        primary_role_id = roles[0]["id"]
        admin_role_id = "role-admin"
        if has_admin or any("admin" in r.title.lower() or "ops" in r.title.lower() for r in brief.requirements):
            roles.append({
                "id": admin_role_id,
                "name": "Ops / Admin",
                "description": "Manage records, approvals, configurations, and operations.",
                "entryScreenId": "",
            })
        else:
            # Keep admin role only if clearly relevant to operational workflows
            if any(k in raw_low for k in ["manage", "moderate", "inventory", "export", "report", "triage"]):
                roles.append({
                    "id": admin_role_id,
                    "name": "Team Admin (Suggested)",
                    "description": "AI-suggested operational role to manage content and exports.",
                    "entryScreenId": "",
                })

        has_admin_role = len(roles) > 1

        # Match relevant requirements
        def find_req(*keywords: str):
            for r in brief.requirements:
                combo = f"{r.title} {r.explanation}".lower()
                if any(k in combo for k in keywords):
                    return r
            return None

        screens: list[dict] = []

        def add_screen(
            *,
            slug: str,
            title: str,
            layout_type: str,
            role_ids: list[str],
            purpose: str,
            req=None,
            force_ai_suggested: bool = False,
            sample_data: Optional[dict] = None,
        ) -> dict:
            sid = _uid("scr")
            raw_origin = (
                "ai_suggested"
                if force_ai_suggested or req is None or req.origin == "ai_inferred"
                else "client_stated"
            )
            origin, status, quote, conf_note, f_approved = self._verify_origin_and_status(
                brief=brief,
                answers_blob=answers_blob,
                raw_origin=raw_origin,
                source_quote=req.source_evidence if req else None,
                linked_req_id=req.id if req else None,
                confidence_note=(
                    f"Needs clarification: {req.explanation}"
                    if req and req.category != "confirmed"
                    else None
                ),
            )
            scr = {
                "id": sid,
                "position": len(screens),
                "title": title,
                "slug": slug,
                "role_ids": role_ids,
                "layout_type": layout_type,
                "purpose": purpose,
                "origin": origin,
                "linked_requirement_id": req.id if req else None,
                "source_quote": quote,
                "confidence_note": conf_note,
                "expectation_status": status,
                "freelancer_approved": f_approved,
                "client_confirmed": False,
                "elements": [],
                "sample_data": sample_data or {"isSimulated": True, "items": []},
            }
            screens.append(scr)
            return scr

        def make_el(
            *,
            el_type: str,
            label: str,
            desc: str,
            req=None,
            target_screen_id: Optional[str] = None,
            value_preview: Optional[str] = None,
            options: Optional[list[str]] = None,
            force_ai: bool = False,
        ) -> dict:
            raw_origin = (
                "ai_suggested"
                if force_ai or req is None or req.origin == "ai_inferred"
                else "client_stated"
            )
            origin, status, quote, conf_note, f_approved = self._verify_origin_and_status(
                brief=brief,
                answers_blob=answers_blob,
                raw_origin=raw_origin,
                source_quote=req.source_evidence if req else None,
                linked_req_id=req.id if req else None,
                confidence_note=(
                    f"AI-suggested control for completeness — confirm whether needed in v1."
                    if raw_origin == "ai_suggested"
                    else None
                ),
            )
            return BlueprintElementSchema(
                id=_uid("el"),
                element_type=el_type,  # type: ignore[arg-type]
                label=label,
                description=desc,
                value_preview=value_preview,
                options=options or [],
                target_screen_id=target_screen_id,
                origin=origin,
                linked_requirement_id=req.id if req else None,
                source_quote=quote,
                confidence_note=conf_note,
                expectation_status=status,
                freelancer_approved=f_approved,
                client_confirmed=False,
            ).model_dump(by_alias=True)

        # Build domain-tailored screens anchored strictly to extracted requirements
        auth_req = find_req("login", "log in", "account", "sso", "auth", "sign in")
        pricing_req = find_req("price", "pricing", "catalog", "class", "product", "service", "shuttle", "item", "menu")
        payment_req = find_req("stripe", "payment", "invoice", "net-30", "checkout", "billing", "deposit")
        tracking_req = find_req("track", "map", "status", "history", "order", "pass", "booking", "appointment")
        admin_req = find_req("admin", "inventory", "sku", "export", "csv", "triage", "queue", "manage", "driver")

        if domain == "ecommerce" and not is_wholesale:
            pay_methods = [
                label
                for pattern, label in (
                    (r"\bupi\b", "UPI"),
                    (r"\b(cards?|online payments?|payment gateway)\b", "Card / online payment"),
                    (r"\b(cash on delivery|cod)\b", "Cash on Delivery"),
                    (r"\b(wallets?|paytm|gpay|phonepe)\b", "Wallet"),
                )
                if re.search(pattern, raw_low)
            ] or ["Payment method to be confirmed"]
            sample_products = [
                {"id": f"prd-{i}", "title": f"Sample product {i}", "category": "Category to be confirmed", "price": "Price set by client", "stock": "In stock"}
                for i in (1, 2, 3)
            ]
            s_home = add_screen(
                slug="storefront-home",
                title="Storefront Home",
                layout_type="landing",
                role_ids=[primary_role_id],
                purpose=f"Landing page for {brief.name} where customers discover featured products and start shopping.",
                req=auth_req or brief.requirements[0] if brief.requirements else None,
                sample_data={
                    "isSimulated": True,
                    "headline": f"{brief.name} — Online Store",
                    "items": [{"title": p["title"], "subtitle": "Featured (sample)", "status": p["price"], "meta": p["stock"]} for p in sample_products],
                },
            )
            s_catalog = add_screen(
                slug="catalog-listing",
                title="Product Catalog",
                layout_type="catalog",
                role_ids=[primary_role_id],
                purpose="Browse products with search and category filters.",
                req=pricing_req,
                sample_data={"isSimulated": True, "items": sample_products},
            )
            s_detail = add_screen(
                slug="item-details",
                title="Product Detail & Add to Cart",
                layout_type="detail",
                role_ids=[primary_role_id],
                purpose="View product photos, description and price, then add the item to the cart.",
                req=pricing_req,
                sample_data={"isSimulated": True, "items": [{"title": "Sample product 1", "subtitle": "Description provided by client", "status": "Price set by client"}]},
            )
            s_checkout = add_screen(
                slug="order-checkout",
                title="Cart, Checkout & Payment",
                layout_type="checkout",
                role_ids=[primary_role_id],
                purpose="Review the cart, enter delivery details and choose a payment method.",
                req=payment_req,
                sample_data={"isSimulated": True, "items": [{"title": "Simulated Order #1001", "subtitle": "2 items in cart", "status": "Simulated Total"}]},
            )
            s_track = add_screen(
                slug="order-tracking",
                title="Order Status",
                layout_type="workflow",
                role_ids=[primary_role_id],
                purpose="Show the customer the current stage of their order.",
                req=tracking_req,
                force_ai_suggested=tracking_req is None,
                sample_data={
                    "isSimulated": True,
                    "steps": ["Order Placed", "Confirmed", "Out for Delivery", "Delivered"],
                    "items": [{"title": "Order #1001", "subtitle": "Delivery date to be confirmed", "status": "Confirmed"}],
                },
            )

            s_home["elements"] = [
                make_el(el_type="hero_banner", label="Featured Products Banner", desc="Highlights featured products and links to the catalog.", req=pricing_req, target_screen_id=s_catalog["id"]),
                make_el(el_type="action_button", label="Shop Now", desc="Opens the product catalog.", req=pricing_req, target_screen_id=s_catalog["id"]),
                make_el(el_type="action_button", label="Track My Order", desc="Opens order status for an existing order.", req=tracking_req, target_screen_id=s_track["id"], force_ai=tracking_req is None),
            ]
            s_catalog["elements"] = [
                make_el(el_type="search_filter", label="Search & Category Filters", desc="Filter products by category or keyword.", req=pricing_req),
                make_el(el_type="data_card", label="Product Cards", desc="Click a product to view its details.", req=pricing_req, target_screen_id=s_detail["id"]),
                make_el(el_type="action_button", label="View Cart & Checkout", desc="Jump to the simulated cart and checkout.", req=payment_req, target_screen_id=s_checkout["id"]),
            ]
            s_detail["elements"] = [
                make_el(el_type="tab_group", label="Description / Delivery Info Tabs", desc="Switch between product description and delivery information.", req=pricing_req, options=["Description", "Delivery"]),
                make_el(el_type="action_button", label="Add to Cart & Checkout", desc="Adds the item to the simulated cart and opens checkout.", req=payment_req or pricing_req, target_screen_id=s_checkout["id"]),
            ]
            s_checkout["elements"] = [
                make_el(el_type="form_field", label="Payment Method Selector", desc="Payment methods taken from the client's request and answers.", req=payment_req, options=pay_methods),
                make_el(el_type="action_button", label="Place Simulated Order", desc="Confirms the simulated order and opens Order Status.", req=payment_req, target_screen_id=s_track["id"]),
            ]
            s_track["elements"] = [
                make_el(el_type="workflow_step", label="Order Status Timeline", desc="Shows order stages; live courier/GPS tracking is not assumed.", req=tracking_req, force_ai=tracking_req is None),
            ]

        elif domain == "ecommerce":
            s_home = add_screen(
                slug="overview-home",
                title="Wholesale Portal Overview",
                layout_type="landing",
                role_ids=[primary_role_id],
                purpose=f"Welcome signed-in accounts into {brief.name} with quick reorder and catalog entry.",
                req=auth_req or brief.requirements[0] if brief.requirements else None,
                sample_data={
                    "isSimulated": True,
                    "headline": f"{brief.name} — Client Ordering Hub",
                    "items": [
                        {"title": "House Espresso Blend (5lb)", "subtitle": "Contract Tier A", "status": "$42.00 / bag", "meta": "In Stock"},
                        {"title": "Single Origin Ethiopian", "subtitle": "Contract Tier A", "status": "$48.50 / bag", "meta": "Low Stock"},
                        {"title": "Decaf Swiss Water (5lb)", "subtitle": "Standard Tier", "status": "$44.00 / bag", "meta": "In Stock"},
                    ],
                },
            )
            s_catalog = add_screen(
                slug="catalog-listing",
                title="Contract Catalog & Pricing",
                layout_type="catalog",
                role_ids=[primary_role_id],
                purpose="Browse SKUs with account-specific pricing and search/category filters.",
                req=pricing_req,
                sample_data={
                    "isSimulated": True,
                    "items": [
                        {"id": "sku-1", "title": "Roaster Signature Espresso (5lb)", "category": "Espresso", "price": "$42.00", "stock": "48 bags"},
                        {"id": "sku-2", "title": "Colombia Huila Filter Roast (2lb)", "category": "Filter", "price": "$21.50", "stock": "32 bags"},
                        {"id": "sku-3", "title": "Cold Brew Concentrate Case", "category": "Cold Brew", "price": "$64.00", "stock": "19 cases"},
                    ],
                },
            )
            s_detail = add_screen(
                slug="item-details",
                title="Product Detail & Quick Reorder",
                layout_type="detail",
                role_ids=[primary_role_id],
                purpose="Inspect product specs, quantity packs, and add to simulated order cart.",
                req=find_req("reorder", "shipment") or pricing_req,
                sample_data={
                    "isSimulated": True,
                    "items": [{"title": "Roaster Signature Espresso (5lb)", "subtitle": "Weekly wholesale roast · Minimum 2 bags", "status": "$42.00"}],
                },
            )
            s_checkout = add_screen(
                slug="order-checkout",
                title="Checkout & Payment Selection",
                layout_type="checkout",
                role_ids=[primary_role_id],
                purpose="Review simulated cart items and select instant card or Net-30 invoice workflow.",
                req=payment_req,
                sample_data={
                    "isSimulated": True,
                    "items": [{"title": "Simulated Order #1042", "subtitle": "2 items ready for confirmation", "status": "Simulated Total"}],
                },
            )
            s_track = add_screen(
                slug="order-tracking",
                title="Order History & Shipment Tracking",
                layout_type="workflow",
                role_ids=[primary_role_id],
                purpose="Track fulfillment stages from roastery dispatch through delivery.",
                req=tracking_req,
                force_ai_suggested=tracking_req is None,
                sample_data={
                    "isSimulated": True,
                    "steps": ["Order Placed", "Roasted & Packed", "Dispatched", "Delivered"],
                    "items": [{"title": "Shipment #WR-884", "subtitle": "Estimated arrival: Tomorrow 9:00 AM", "status": "Dispatched"}],
                },
            )

            s_home["elements"] = [
                make_el(el_type="hero_banner", label="Account Portal Welcome & Quick Reorder", desc="Shows signed-in account tier and one-click access to catalog.", req=auth_req, target_screen_id=s_catalog["id"]),
                make_el(el_type="action_button", label="Browse Contract Catalog", desc="Opens filtered SKU listing with contract prices.", req=pricing_req, target_screen_id=s_catalog["id"]),
                make_el(el_type="action_button", label="View Recent Order Tracking", desc="Checks fulfillment status for active shipments.", req=tracking_req, target_screen_id=s_track["id"], force_ai=tracking_req is None),
            ]
            s_catalog["elements"] = [
                make_el(el_type="search_filter", label="Search SKUs & Filter Categories", desc="Filter catalog by roast/category.", req=pricing_req),
                make_el(el_type="data_card", label="SKU Cards With Tiered Contract Pricing", desc="Click any product to inspect specs or add to cart.", req=pricing_req, target_screen_id=s_detail["id"]),
                make_el(el_type="action_button", label="Proceed to Checkout", desc="Jump to simulated cart & checkout screen.", req=payment_req, target_screen_id=s_checkout["id"]),
            ]
            s_detail["elements"] = [
                make_el(el_type="tab_group", label="Product Specs / Order History Tabs", desc="Switch between item specifications and past shipment quantities.", req=pricing_req, options=["Specifications", "Past Orders"]),
                make_el(el_type="action_button", label="Add to Simulated Order & Checkout", desc="Adds item to simulated cart and opens checkout.", req=payment_req or pricing_req, target_screen_id=s_checkout["id"]),
            ]
            s_checkout["elements"] = [
                make_el(el_type="form_field", label="Payment Method Selector", desc="Choose instant card payment or Net-30 VIP invoice.", req=payment_req, options=["Card Checkout", "Net-30 Invoice (Approved Accounts)"]),
                make_el(el_type="action_button", label="Submit Simulated Order", desc="Confirms simulated order and advances to Order Tracking.", req=payment_req, target_screen_id=s_track["id"]),
            ]
            s_track["elements"] = [
                make_el(el_type="workflow_step", label="Fulfillment Milestone Tracker", desc="Shows live status stages and courier tracking details.", req=tracking_req),
            ]

        elif domain in {"booking", "healthcare", "education"}:
            item_noun = "Appointments" if domain == "healthcare" else "Classes / Sessions" if domain == "booking" else "Sessions & Seats"
            s_home = add_screen(
                slug="portal-home",
                title=f"{brief.name} Home",
                layout_type="landing",
                role_ids=[primary_role_id],
                purpose=f"Primary entry hub for {brief.client_name} users to start scheduling or view upcoming bookings.",
                req=auth_req or brief.requirements[0] if brief.requirements else None,
                sample_data={
                    "isSimulated": True,
                    "headline": f"{brief.name} — Interactive Member Portal",
                    "items": [
                        {"title": f"Available {item_noun}", "subtitle": "Browse open timeslots", "status": "Open"},
                        {"title": "Upcoming Reservations", "subtitle": "View pass or confirmation", "status": "Scheduled"},
                    ],
                },
            )
            s_browse = add_screen(
                slug="schedule-catalog",
                title=f"Browse {item_noun}",
                layout_type="catalog",
                role_ids=[primary_role_id],
                purpose="Search and filter available options, dates, and capacity.",
                req=pricing_req or brief.requirements[0] if brief.requirements else None,
                sample_data={
                    "isSimulated": True,
                    "items": [
                        {"id": "slot-1", "title": "Morning Core Session — 8:30 AM", "category": "Morning", "price": "4 spots left", "stock": "Available"},
                        {"id": "slot-2", "title": "Midday Express Session — 12:15 PM", "category": "Afternoon", "price": "7 spots left", "stock": "Available"},
                        {"id": "slot-3", "title": "Evening Guided Session — 6:00 PM", "category": "Evening", "price": "2 spots left", "stock": "Limited"},
                    ],
                },
            )
            s_book = add_screen(
                slug="booking-form",
                title="Reservation & Details Form",
                layout_type="booking",
                role_ids=[primary_role_id],
                purpose="Select timeslot, review policies, and complete simulated reservation.",
                req=payment_req or brief.requirements[0] if brief.requirements else None,
                sample_data={"isSimulated": True, "items": [{"title": "Selected Slot", "subtitle": "Tomorrow · 8:30 AM", "status": "Pending Confirmation"}]},
            )
            s_confirm = add_screen(
                slug="confirmation-pass",
                title="Confirmation & Schedule Status",
                layout_type="workflow",
                role_ids=[primary_role_id],
                purpose="Displays simulated booking confirmation code and reminder preferences.",
                req=tracking_req,
                force_ai_suggested=tracking_req is None,
                sample_data={
                    "isSimulated": True,
                    "steps": ["Slot Selected", "Details Verified", "Confirmed", "Reminder Sent"],
                    "items": [{"title": "Confirmation #BR-409", "subtitle": "Calendar pass generated (Simulated)", "status": "Confirmed"}],
                },
            )

            s_home["elements"] = [
                make_el(el_type="hero_banner", label="Quick Schedule Launcher", desc="Direct CTA to view open availability.", req=auth_req, target_screen_id=s_browse["id"]),
                make_el(el_type="action_button", label=f"View {item_noun}", desc="Navigates to searchable availability catalog.", req=pricing_req, target_screen_id=s_browse["id"]),
            ]
            s_browse["elements"] = [
                make_el(el_type="search_filter", label="Filter by Time / Category", desc="Filter schedule interactively inside the prototype.", req=pricing_req),
                make_el(el_type="data_card", label="Selectable Session Cards", desc="Click an option to open reservation form.", req=pricing_req, target_screen_id=s_book["id"]),
            ]
            s_book["elements"] = [
                make_el(el_type="form_field", label="Date & Time Slot Picker", desc="Choose preferred date and time option.", req=brief.requirements[0] if brief.requirements else None, options=["Tomorrow 8:30 AM", "Tomorrow 12:15 PM", "Friday 6:00 PM"]),
                make_el(el_type="action_button", label="Confirm Simulated Booking", desc="Advances prototype to confirmation view.", req=payment_req, target_screen_id=s_confirm["id"]),
            ]
            s_confirm["elements"] = [
                make_el(el_type="workflow_step", label="Reservation Progress Tracker", desc="Shows confirmation & notification state.", req=tracking_req, force_ai=tracking_req is None),
            ]
        else:
            # SaaS / Dashboard / Social / Custom adaptable flow driven directly by requirements
            s_home = add_screen(
                slug="workspace-overview",
                title=f"{brief.name} Workspace",
                layout_type="dashboard",
                role_ids=[primary_role_id],
                purpose=f"Main application hub reflecting the core workflows requested for {brief.client_name}.",
                req=brief.requirements[0] if brief.requirements else None,
                sample_data={
                    "isSimulated": True,
                    "metrics": [
                        {"label": "Active Items", "value": "24"},
                        {"label": "Pending Review", "value": "5"},
                        {"label": "Completed Today", "value": "12"},
                    ],
                    "items": [
                        {"id": "rec-1", "title": r.title, "category": r.category.title(), "price": r.impact_level.upper(), "stock": r.scope_bucket.replace("_", " ")}
                        for r in brief.requirements[:4]
                    ],
                },
            )
            s_list = add_screen(
                slug="records-queue",
                title="Core Workflow & Records View",
                layout_type="catalog",
                role_ids=[primary_role_id],
                purpose="Filterable workspace queue for day-to-day actions.",
                req=pricing_req or tracking_req or (brief.requirements[1] if len(brief.requirements) > 1 else None),
                sample_data={
                    "isSimulated": True,
                    "items": [
                        {"id": "w-1", "title": "Priority Request #101", "category": "Active", "price": "High", "stock": "In Progress"},
                        {"id": "w-2", "title": "Scheduled Task #102", "category": "Queued", "price": "Medium", "stock": "Ready"},
                    ],
                },
            )
            s_detail = add_screen(
                slug="record-detail",
                title="Record Detail & Actions",
                layout_type="detail",
                role_ids=[primary_role_id],
                purpose="Inspect details, tabs, and trigger simulated status updates.",
                req=brief.requirements[0] if brief.requirements else None,
                sample_data={"isSimulated": True, "items": [{"title": "Selected Item #101", "subtitle": "Interactive prototype preview", "status": "Active"}]},
            )
            s_form = add_screen(
                slug="submit-action",
                title="Create / Update Item Form",
                layout_type="form",
                role_ids=[primary_role_id],
                purpose="Simulated input form for creating or updating workspace items.",
                req=payment_req or auth_req,
                force_ai_suggested=(payment_req is None and auth_req is None),
                sample_data={"isSimulated": True, "items": []},
            )

            s_home["elements"] = [
                make_el(el_type="metric_card", label="Key Workspace Summary Metrics", desc="Displays real-time counts and operational status.", req=brief.requirements[0] if brief.requirements else None),
                make_el(el_type="action_button", label="Open Workflow Queue", desc="Browse and filter workspace items.", req=brief.requirements[0] if brief.requirements else None, target_screen_id=s_list["id"]),
                make_el(el_type="action_button", label="New Submission / Action", desc="Opens interactive input form.", req=payment_req or auth_req, target_screen_id=s_form["id"], force_ai=(payment_req is None and auth_req is None)),
            ]
            s_list["elements"] = [
                make_el(el_type="search_filter", label="Search & Status Filter", desc="Filter items by keyword or workflow state.", req=pricing_req),
                make_el(el_type="data_card", label="Interactive Item List", desc="Click any item to view details.", req=brief.requirements[0] if brief.requirements else None, target_screen_id=s_detail["id"]),
            ]
            s_detail["elements"] = [
                make_el(el_type="tab_group", label="Overview / Activity Tabs", desc="Inspect structured details and activity timeline.", req=brief.requirements[0] if brief.requirements else None, options=["Details", "Activity"]),
                make_el(el_type="action_button", label="Open Action Form", desc="Modify or submit a new entry.", req=None, target_screen_id=s_form["id"], force_ai=True),
            ]
            s_form["elements"] = [
                make_el(el_type="form_field", label="Primary Input Fields", desc="Simulated form inputs matching workflow requirements.", req=brief.requirements[0] if brief.requirements else None, options=["Standard Option", "Priority Option"]),
                make_el(el_type="action_button", label="Run Simulated Submit", desc="Validates input locally and returns to overview.", req=None, target_screen_id=s_home["id"], force_ai=True),
            ]

        # Optional Admin Screen when warranted by requirements/text
        if has_admin_role:
            s_admin = add_screen(
                slug="admin-operations",
                title="Admin & Operations Dashboard",
                layout_type="dashboard",
                role_ids=[admin_role_id],
                purpose="Internal management controls, exports, and configuration oversight.",
                req=admin_req,
                force_ai_suggested=admin_req is None,
                sample_data={
                    "isSimulated": True,
                    "metrics": [
                        {"label": "Pending Approvals", "value": "3"},
                        {"label": "Exports Ready", "value": "CSV"},
                    ],
                    "items": [
                        {"id": "adm-1", "title": "Operations Queue Item", "category": "Admin", "price": "Ready", "stock": "Verified"}
                    ],
                },
            )
            s_admin["elements"] = [
                make_el(el_type="metric_card", label="Operational Queue KPIs", desc="Admin summary indicators.", req=admin_req, force_ai=admin_req is None),
                make_el(el_type="action_button", label="Trigger CSV / Report Preview", desc="Simulates admin export or bulk action.", req=admin_req, force_ai=admin_req is None),
            ]

        # Wire role entry screens & build user journeys
        for role in roles:
            matching = [s for s in screens if role["id"] in s["role_ids"]]
            role["entryScreenId"] = matching[0]["id"] if matching else (screens[0]["id"] if screens else "")

        journeys: list[dict] = []
        primary_screens = [s for s in screens if primary_role_id in s["role_ids"]]
        if len(primary_screens) >= 2:
            journeys.append(
                BlueprintJourneySchema(
                    id=_uid("jrn"),
                    role_id=primary_role_id,
                    title=f"Core {roles[0]['name']} Flow",
                    summary="End-to-end primary workflow across the main application screens.",
                    steps=[
                        BlueprintJourneyStepSchema(
                            screen_id=s["id"],
                            screen_title=s["title"],
                            action_label=f"Explore {s['title']}",
                        )
                        for s in primary_screens
                    ],
                ).model_dump(by_alias=True)
            )
        if has_admin_role:
            adm_screens = [s for s in screens if admin_role_id in s["role_ids"]]
            if adm_screens:
                journeys.append(
                    BlueprintJourneySchema(
                        id=_uid("jrn"),
                        role_id=admin_role_id,
                        title="Admin Operations Check",
                        summary="Verify internal controls, management queues, and exports.",
                        steps=[
                            BlueprintJourneyStepSchema(
                                screen_id=s["id"],
                                screen_title=s["title"],
                                action_label=f"Inspect {s['title']}",
                            )
                            for s in adm_screens
                        ],
                    ).model_dump(by_alias=True)
                )

        summary = (
            f"Interactive {product_type_label} prototype generated from {len(brief.requirements)} project requirements "
            f"across {len(screens)} screen(s) and {len(roles)} role(s)."
        )
        return "deterministic", product_type_label, summary, roles, journeys, screens

    def generate_or_update_blueprint(
        self,
        *,
        brief_record: BriefRecord,
        mode: Literal["auto", "demo", "gemini"] = "auto",
        strategy: Literal["incremental", "fresh_unlocked"] = "incremental",
    ) -> ProductBlueprintRecord:
        now_iso = _now_iso()
        existing = brief_record.blueprint

        gen_mode, ptype, summary, roles, journeys, candidate_screens, fallback_note = (
            self._build_draft_blueprint_data(brief=brief_record, mode=mode)
        )

        if existing is None:
            bp = ProductBlueprintRecord(
                id=_uid("bp"),
                brief_id=brief_record.id,
                freelancer_id=brief_record.freelancer_id,
                version=1,
                generation_mode=gen_mode,
                status="draft",
                product_type_label=ptype,
                summary=summary,
                user_roles_json=roles,
                user_journeys_json=journeys,
                last_error=fallback_note,
                created_at=now_iso,
                updated_at=now_iso,
            )
            for sc in candidate_screens:
                bp.screens.append(
                    BlueprintScreenRecord(
                        id=sc["id"],
                        blueprint_id=bp.id,
                        position=sc["position"],
                        title=sc["title"],
                        slug=sc["slug"],
                        role_ids_json=sc["role_ids"],
                        layout_type=sc["layout_type"],
                        purpose=sc["purpose"],
                        origin=sc["origin"],
                        linked_requirement_id=sc["linked_requirement_id"],
                        source_quote=sc["source_quote"],
                        confidence_note=sc["confidence_note"],
                        expectation_status=sc["expectation_status"],
                        freelancer_approved=sc["freelancer_approved"],
                        client_confirmed=sc["client_confirmed"],
                        elements_json=sc["elements"],
                        sample_data_json=sc["sample_data"],
                    )
                )
            bp.revisions.append(
                BlueprintRevisionRecord(
                    id=_uid("bprev"),
                    blueprint_id=bp.id,
                    actor="system",
                    action="generated",
                    detail=f"Generated v1 Visual Product Blueprint ({gen_mode}) with {len(candidate_screens)} screens.",
                    version=1,
                    snapshot_json={"screenCount": len(candidate_screens), "generationMode": gen_mode},
                    created_at=now_iso,
                )
            )
            brief_record.blueprint = bp
            return bp

        # Safe partial/incremental regeneration preserving locked/confirmed/modified/client_requested items!
        preserved_screens: list[BlueprintScreenRecord] = []
        locked_keys: set[str] = set()
        preserved_count = 0
        updated_count = 0
        added_count = 0

        existing_by_req = {
            s.linked_requirement_id: s for s in existing.screens if s.linked_requirement_id
        }
        existing_by_slug = {s.slug: s for s in existing.screens}

        for sc_rec in existing.screens:
            is_locked = (
                sc_rec.expectation_status in {"confirmed", "modified", "rejected", "requested_addition"}
                or sc_rec.freelancer_approved
                or sc_rec.client_confirmed
                or sc_rec.origin in {"freelancer_edited", "client_requested"}
            )
            if is_locked or strategy == "incremental":
                if is_locked:
                    preserved_screens.append(sc_rec)
                    preserved_count += 1
                    if sc_rec.linked_requirement_id:
                        locked_keys.add(f"req:{sc_rec.linked_requirement_id}")
                    locked_keys.add(f"slug:{sc_rec.slug}")
                    locked_keys.add(f"title:{sc_rec.title.lower()}")

        if strategy == "fresh_unlocked":
            # Keep only locked screens, replace unlocked screens with fresh generation
            preserved_ids = {s.id for s in preserved_screens}
            for s in list(existing.screens):
                if s.id not in preserved_ids:
                    existing.screens.remove(s)
        else:
            # Incremental: keep ALL existing screens, update unlocked elements only when affected, append new ones
            preserved_screens = list(existing.screens)
            for s in existing.screens:
                if s.linked_requirement_id:
                    locked_keys.add(f"req:{s.linked_requirement_id}")
                locked_keys.add(f"slug:{s.slug}")
                locked_keys.add(f"title:{s.title.lower()}")

        # Append/update non-locked candidate screens
        for cand in candidate_screens:
            req_key = f"req:{cand['linked_requirement_id']}" if cand["linked_requirement_id"] else ""
            slug_key = f"slug:{cand['slug']}"
            title_key = f"title:{cand['title'].lower()}"
            if (
                (req_key and req_key in locked_keys)
                or slug_key in locked_keys
                or title_key in locked_keys
            ):
                continue

            # If existing unlocked screen matches slug/req in fresh_unlocked, replace cleanly
            existing.screens.append(
                BlueprintScreenRecord(
                    id=cand["id"],
                    blueprint_id=existing.id,
                    position=len(existing.screens),
                    title=cand["title"],
                    slug=cand["slug"],
                    role_ids_json=cand["role_ids"],
                    layout_type=cand["layout_type"],
                    purpose=cand["purpose"],
                    origin=cand["origin"],
                    linked_requirement_id=cand["linked_requirement_id"],
                    source_quote=cand["source_quote"],
                    confidence_note=cand["confidence_note"],
                    expectation_status=cand["expectation_status"],
                    freelancer_approved=cand["freelancer_approved"],
                    client_confirmed=cand["client_confirmed"],
                    elements_json=cand["elements"],
                    sample_data_json=cand["sample_data"],
                )
            )
            added_count += 1

        # Refresh entry screen IDs cleanly
        if existing.screens:
            valid_ids = {s.id for s in existing.screens}
            merged_roles = list(existing.user_roles_json or []) or roles
            for r in merged_roles:
                if r.get("entryScreenId") not in valid_ids:
                    match = next((s for s in existing.screens if r["id"] in (s.role_ids_json or [])), existing.screens[0])
                    r["entryScreenId"] = match.id
            existing.user_roles_json = merged_roles

        existing.version += 1
        existing.generation_mode = gen_mode
        existing.last_error = fallback_note
        existing.updated_at = now_iso
        existing.revisions.insert(
            0,
            BlueprintRevisionRecord(
                id=_uid("bprev"),
                blueprint_id=existing.id,
                actor="system",
                action="incremental_regeneration",
                detail=(
                    f"Updated blueprint to v{existing.version} ({gen_mode}): "
                    f"preserved {preserved_count} locked/confirmed screen(s), added {added_count} new screen(s)."
                ),
                version=existing.version,
                snapshot_json={
                    "preservedCount": preserved_count,
                    "updatedCount": updated_count,
                    "addedCount": added_count,
                },
                created_at=now_iso,
            ),
        )
        return existing

    def update_screen_by_freelancer(
        self,
        *,
        blueprint: ProductBlueprintRecord,
        screen_id: str,
        payload: UpdateBlueprintScreenRequest,
    ) -> ProductBlueprintRecord:
        screen = next((s for s in blueprint.screens if s.id == screen_id), None)
        if screen is None:
            raise EntityNotFoundError("BlueprintScreen", screen_id)

        now_iso = _now_iso()
        if payload.title is not None:
            screen.title = payload.title.strip()
        if payload.purpose is not None:
            screen.purpose = payload.purpose.strip()
        if payload.layout_type is not None:
            screen.layout_type = payload.layout_type
        if payload.role_ids is not None:
            screen.role_ids_json = payload.role_ids
        if payload.elements is not None:
            screen.elements_json = [el.model_dump(by_alias=True) for el in payload.elements]
        if payload.freelancer_approved is not None:
            screen.freelancer_approved = payload.freelancer_approved
        if payload.expectation_status is not None:
            # Rule: freelancer alone cannot force client_confirmed=True
            screen.expectation_status = payload.expectation_status
        elif payload.title is not None or payload.purpose is not None or payload.elements is not None:
            if screen.origin == "ai_suggested":
                screen.origin = "freelancer_edited"

        blueprint.updated_at = now_iso
        blueprint.revisions.insert(
            0,
            BlueprintRevisionRecord(
                id=_uid("bprev"),
                blueprint_id=blueprint.id,
                actor="freelancer",
                action="screen_edited",
                detail=payload.edit_note or f"Freelancer updated screen '{screen.title}'.",
                version=blueprint.version,
                snapshot_json={"screenId": screen.id, "expectationStatus": screen.expectation_status},
                created_at=now_iso,
            ),
        )
        return blueprint

    def save_client_feedback(
        self,
        *,
        brief_record: BriefRecord,
        blueprint: ProductBlueprintRecord,
        invitation_id: str,
        items: list[ClientBlueprintFeedbackItemInput],
        is_draft: bool,
    ) -> ProductBlueprintRecord:
        now_iso = _now_iso()

        # Replace existing draft items for this invitation cleanly
        for existing in list(blueprint.feedback_items):
            if existing.invitation_id == invitation_id and existing.is_draft:
                blueprint.feedback_items.remove(existing)

        screen_by_id = {s.id: s for s in blueprint.screens}

        for item in items:
            interp = item.target_title
            if item.target_type == "screen" and item.target_id and item.target_id in screen_by_id:
                sc = screen_by_id[item.target_id]
                interp = f"{sc.title}: {sc.purpose}"
            elif item.target_type == "element" and item.screen_id and item.screen_id in screen_by_id:
                sc = screen_by_id[item.screen_id]
                el_match = next(
                    (e for e in (sc.elements_json or []) if e.get("id") == item.target_id),
                    None,
                )
                if el_match:
                    interp = f"{el_match.get('label')}: {el_match.get('description')}"

            fb = BlueprintFeedbackRecord(
                id=_uid("bpfb"),
                blueprint_id=blueprint.id,
                invitation_id=invitation_id,
                target_type=item.target_type,
                target_id=item.target_id,
                screen_id=item.screen_id,
                target_title=item.target_title.strip(),
                freelancer_interpretation=interp,
                client_action=item.client_action,
                client_explanation=item.client_explanation.strip() if item.client_explanation else None,
                proposed_change=item.proposed_change.strip() if item.proposed_change else None,
                requested_role_id=item.requested_role_id,
                requested_layout_type=item.requested_layout_type,
                is_draft=is_draft,
                freelancer_resolution="pending",
                mutually_confirmed=False,
                created_at=now_iso,
            )
            blueprint.feedback_items.insert(0, fb)

            if not is_draft:
                # Finalized client submission updates client side ONLY — NEVER sets freelancer_approved=True!
                if item.target_type == "screen" and item.target_id and item.target_id in screen_by_id:
                    sc = screen_by_id[item.target_id]
                    if item.client_action == "confirm":
                        sc.client_confirmed = True
                        if sc.freelancer_approved and sc.origin == "client_stated":
                            sc.expectation_status = "confirmed"
                            fb.mutually_confirmed = True
                            fb.freelancer_resolution = "mutually_confirmed"
                            fb.resolved_at = now_iso
                        elif sc.origin == "ai_suggested":
                            # AI suggestions still wait for explicit freelancer sign-off!
                            sc.expectation_status = "unresolved"
                    elif item.client_action == "modify":
                        sc.client_confirmed = False
                        sc.expectation_status = "modified"
                    elif item.client_action == "reject":
                        sc.client_confirmed = False
                        sc.expectation_status = "rejected"

                elif item.target_type == "element" and item.screen_id and item.screen_id in screen_by_id:
                    sc = screen_by_id[item.screen_id]
                    els = list(sc.elements_json or [])
                    for el in els:
                        if el.get("id") == item.target_id:
                            if item.client_action == "confirm":
                                el["clientConfirmed"] = True
                                if el.get("freelancerApproved") and el.get("origin") == "client_stated":
                                    el["expectationStatus"] = "confirmed"
                                    fb.mutually_confirmed = True
                                    fb.freelancer_resolution = "mutually_confirmed"
                                    fb.resolved_at = now_iso
                                elif el.get("origin") == "ai_suggested":
                                    el["expectationStatus"] = "unresolved"
                            elif item.client_action == "modify":
                                el["clientConfirmed"] = False
                                el["expectationStatus"] = "modified"
                            elif item.client_action in {"reject", "remove_element"}:
                                el["clientConfirmed"] = False
                                el["expectationStatus"] = "rejected"
                    sc.elements_json = els

                elif item.client_action == "request_new_screen":
                    new_screen = BlueprintScreenRecord(
                        id=_uid("scr"),
                        blueprint_id=blueprint.id,
                        position=len(blueprint.screens),
                        title=item.target_title.strip(),
                        slug=_slugify(item.target_title),
                        role_ids_json=[item.requested_role_id] if item.requested_role_id else [
                            blueprint.user_roles_json[0]["id"] if blueprint.user_roles_json else "role-user"
                        ],
                        layout_type=(
                            item.requested_layout_type
                            if item.requested_layout_type in {
                                "landing", "catalog", "detail", "form", "booking", "checkout", "dashboard", "workflow", "settings"
                            }
                            else "form"
                        ),
                        purpose=item.client_explanation or item.proposed_change or "Requested by client during blueprint review.",
                        origin="client_requested",
                        linked_requirement_id=None,
                        source_quote=item.client_explanation or item.target_title,
                        confidence_note="Newly requested by client — awaiting freelancer review.",
                        expectation_status="requested_addition",
                        freelancer_approved=False,
                        client_confirmed=True,
                        elements_json=[],
                        sample_data_json={"isSimulated": True, "items": []},
                    )
                    blueprint.screens.append(new_screen)
                    fb.screen_id = new_screen.id
                    fb.target_id = new_screen.id

                elif item.client_action == "request_new_element" and item.screen_id and item.screen_id in screen_by_id:
                    sc = screen_by_id[item.screen_id]
                    els = list(sc.elements_json or [])
                    new_el_id = _uid("el")
                    els.append(
                        BlueprintElementSchema(
                            id=new_el_id,
                            element_type="action_button",
                            label=item.target_title.strip(),
                            description=item.client_explanation or item.proposed_change or "Requested by client in prototype review.",
                            origin="client_requested",
                            source_quote=item.client_explanation or item.target_title,
                            confidence_note="Newly requested by client — awaiting freelancer approval.",
                            expectation_status="requested_addition",
                            freelancer_approved=False,
                            client_confirmed=True,
                        ).model_dump(by_alias=True)
                    )
                    sc.elements_json = els
                    fb.target_id = new_el_id

        blueprint.updated_at = now_iso
        if not is_draft:
            blueprint.status = "client_reviewed"
            blueprint.revisions.insert(
                0,
                BlueprintRevisionRecord(
                    id=_uid("bprev"),
                    blueprint_id=blueprint.id,
                    actor="client",
                    action="client_feedback_submitted",
                    detail=f"Client submitted {len(items)} expectation review item(s) via clarification portal.",
                    version=blueprint.version,
                    snapshot_json={"submittedFeedbackCount": len(items)},
                    created_at=now_iso,
                ),
            )
        return blueprint

    def resolve_feedback(
        self,
        *,
        brief_record: BriefRecord,
        blueprint: ProductBlueprintRecord,
        feedback_id: str,
        payload: ResolveBlueprintFeedbackRequest,
    ) -> ProductBlueprintRecord:
        fb = next((f for f in blueprint.feedback_items if f.id == feedback_id), None)
        if fb is None:
            raise EntityNotFoundError("BlueprintFeedback", feedback_id)

        now_iso = _now_iso()
        note = (payload.note or "").strip() or None
        screen = next((s for s in blueprint.screens if s.id == (fb.screen_id or fb.target_id)), None)

        if payload.resolution == "accept_client_change":
            fb.freelancer_resolution = "accepted"
            fb.mutually_confirmed = True
            fb.freelancer_note = note or "Accepted client expectation change."
            fb.resolved_at = now_iso
            if screen is not None and fb.target_type in {"screen", "new_screen"}:
                if fb.client_action == "reject":
                    screen.expectation_status = "rejected"
                    screen.freelancer_approved = True
                    screen.client_confirmed = True
                else:
                    if fb.proposed_change:
                        screen.purpose = fb.proposed_change
                    screen.expectation_status = "confirmed"
                    screen.freelancer_approved = True
                    screen.client_confirmed = True
            elif screen is not None and fb.target_type in {"element", "new_element"}:
                els = list(screen.elements_json or [])
                for el in els:
                    if el.get("id") == fb.target_id:
                        if fb.client_action in {"reject", "remove_element"}:
                            el["expectationStatus"] = "rejected"
                        else:
                            if fb.proposed_change:
                                el["description"] = fb.proposed_change
                            el["expectationStatus"] = "confirmed"
                        el["freelancerApproved"] = True
                        el["clientConfirmed"] = True
                screen.elements_json = els

            # Reuse EvidenceRecord cleanly for accepted client blueprint change
            brief_record.evidence.append(
                EvidenceRecord(
                    id=_uid("ev"),
                    brief_id=brief_record.id,
                    requirement_id=(screen.linked_requirement_id if screen and screen.linked_requirement_id else fb.target_id or fb.id),
                    requirement_title=fb.target_title,
                    quote=f"Blueprint Expectation Match ({fb.client_action}): {fb.proposed_change or fb.client_explanation or fb.target_title}",
                    start_index=None,
                    end_index=None,
                    verification_status="verified",
                    evidence_source="client_questionnaire",
                    note=f"Mutually confirmed by client & freelancer. {note or ''}".strip(),
                )
            )

        elif payload.resolution == "mark_mutually_confirmed":
            # Mutual confirmation guard: requires existing client confirmation or explicit acceptance
            if fb.client_action != "confirm" and not fb.mutually_confirmed:
                raise BriefReadyError(
                    "Cannot mark mutually confirmed while client requested modification or rejection. Choose 'Accept Client Change' or resolve via counter-proposal first.",
                    status_code=409,
                    code="mutual_confirmation_blocked",
                )
            fb.freelancer_resolution = "mutually_confirmed"
            fb.mutually_confirmed = True
            fb.freelancer_note = note or "Mutually confirmed by freelancer and client."
            fb.resolved_at = now_iso
            if screen is not None and fb.target_type == "screen":
                screen.expectation_status = "confirmed"
                screen.freelancer_approved = True
                screen.client_confirmed = True
            elif screen is not None and fb.target_type == "element":
                els = list(screen.elements_json or [])
                for el in els:
                    if el.get("id") == fb.target_id:
                        el["expectationStatus"] = "confirmed"
                        el["freelancerApproved"] = True
                        el["clientConfirmed"] = True
                screen.elements_json = els

        elif payload.resolution == "counter_propose":
            fb.freelancer_resolution = "counter_proposed"
            fb.mutually_confirmed = False
            fb.freelancer_note = note or "Freelancer counter-proposed an alternative approach; awaiting client confirmation."
            fb.resolved_at = None
            if screen is not None and fb.target_type in {"screen", "new_screen"}:
                screen.expectation_status = "unresolved"
                screen.freelancer_approved = True
                screen.client_confirmed = False
            elif screen is not None and fb.target_type in {"element", "new_element"}:
                els = list(screen.elements_json or [])
                for el in els:
                    if el.get("id") == fb.target_id:
                        el["expectationStatus"] = "unresolved"
                        el["freelancerApproved"] = True
                        el["clientConfirmed"] = False
                screen.elements_json = els

        else:  # keep_original
            fb.freelancer_resolution = "kept_original"
            fb.mutually_confirmed = False
            fb.freelancer_note = note or "Kept original interpretation; difference flagged unresolved for client alignment."
            fb.resolved_at = None
            if screen is not None and fb.target_type in {"screen", "new_screen"}:
                screen.expectation_status = "unresolved"
                screen.freelancer_approved = True
                screen.client_confirmed = False
            elif screen is not None and fb.target_type in {"element", "new_element"}:
                els = list(screen.elements_json or [])
                for el in els:
                    if el.get("id") == fb.target_id:
                        el["expectationStatus"] = "unresolved"
                        el["freelancerApproved"] = True
                        el["clientConfirmed"] = False
                screen.elements_json = els

        # Check overall mutual status
        if blueprint.feedback_items and all(f.mutually_confirmed for f in blueprint.feedback_items if not f.is_draft):
            blueprint.status = "mutually_confirmed"
            blueprint.approved_at = now_iso
        else:
            blueprint.status = "client_reviewed"

        blueprint.updated_at = now_iso
        blueprint.revisions.insert(
            0,
            BlueprintRevisionRecord(
                id=_uid("bprev"),
                blueprint_id=blueprint.id,
                actor="freelancer",
                action=payload.resolution,
                detail=f"Freelancer resolved '{fb.target_title}' via {payload.resolution.replace('_', ' ')}: {fb.freelancer_note}",
                version=blueprint.version,
                snapshot_json={"feedbackId": fb.id, "mutuallyConfirmed": fb.mutually_confirmed},
                created_at=now_iso,
            ),
        )
        return blueprint

    def sync_to_final_brief(
        self,
        *,
        brief_record: BriefRecord,
        blueprint: ProductBlueprintRecord,
    ) -> ProductBlueprintRecord:
        now_iso = _now_iso()
        confirmed_screens: list[str] = []
        confirmed_functionalities: list[str] = []
        rejected_features: list[str] = []
        modified_requirements: list[str] = []
        new_client_requests: list[str] = []
        unresolved_differences: list[str] = []

        for sc in blueprint.screens:
            is_screen_mutually_confirmed = (
                sc.expectation_status == "confirmed"
                and sc.freelancer_approved
                and sc.client_confirmed
            )
            if is_screen_mutually_confirmed:
                confirmed_screens.append(f"{sc.title} ({sc.layout_type})")
            elif sc.expectation_status == "rejected":
                rejected_features.append(f"Screen excluded: {sc.title}")
            elif sc.expectation_status == "modified":
                modified_requirements.append(f"Screen modified: {sc.title} — {sc.purpose}")
                unresolved_differences.append(f"Modified screen pending sign-off: {sc.title}")
            elif sc.expectation_status == "requested_addition":
                new_client_requests.append(f"Client-requested screen: {sc.title} — {sc.purpose}")
                unresolved_differences.append(f"Requested addition awaiting approval: {sc.title}")
            elif sc.expectation_status in {"unresolved", "suggested"}:
                unresolved_differences.append(f"{sc.title} ({sc.expectation_status.replace('_', ' ')})")

            for el in sc.elements_json or []:
                lbl = el.get("label", "Element")
                st = el.get("expectationStatus", "suggested")
                if st == "confirmed" and el.get("freelancerApproved") and el.get("clientConfirmed"):
                    confirmed_functionalities.append(f"{sc.title} → {lbl}")
                elif st == "rejected":
                    rejected_features.append(f"{sc.title} → {lbl} (excluded)")
                elif st == "modified":
                    modified_requirements.append(f"{sc.title} → {lbl}")
                elif st == "requested_addition":
                    new_client_requests.append(f"{sc.title} → {lbl} (client requested)")
                elif st == "unresolved":
                    unresolved_differences.append(f"{sc.title} → {lbl} (unresolved)")

        submitted_fb = [f for f in blueprint.feedback_items if not f.is_draft]
        mutually_count = sum(1 for f in submitted_fb if f.mutually_confirmed)
        pending_count = sum(1 for f in submitted_fb if not f.mutually_confirmed)

        # Reuse DecisionRecord for any unresolved blueprint conflicts not yet in decisions
        existing_dec_titles = {d.title.lower() for d in brief_record.decisions}
        for diff in unresolved_differences[:5]:
            dec_title = f"Align Blueprint Expectation: {diff[:140]}"
            if dec_title.lower() not in existing_dec_titles:
                brief_record.decisions.append(
                    DecisionRecord(
                        id=_uid("dec"),
                        brief_id=brief_record.id,
                        title=dec_title,
                        description="Unresolved difference or AI suggestion in Visual Product Blueprint awaiting mutual confirmation.",
                        impact_level="medium",
                        dependency_count=1,
                        urgency="before_build",
                        status="open",
                        affected_component="Expectation Match Blueprint",
                        recommended_action="Confirm or adjust scope in Visual Product Blueprint → Expectation Match.",
                    )
                )
                existing_dec_titles.add(dec_title.lower())

        schema_now = brief_record_to_schema(brief_record)
        base_fb = build_final_brief(
            name=schema_now.name,
            client_name=schema_now.client_name,
            project_context=schema_now.project_context,
            requirements=schema_now.requirements,
            decisions=schema_now.decisions,
        )
        base_fb.confirmed_screens = confirmed_screens
        base_fb.confirmed_functionalities = confirmed_functionalities
        base_fb.modified_requirements = modified_requirements
        base_fb.rejected_features = rejected_features
        base_fb.new_client_requests = new_client_requests
        base_fb.unresolved_differences = unresolved_differences
        base_fb.client_feedback_summary = (
            f"{len(submitted_fb)} client review action(s) recorded: {mutually_count} mutually confirmed, {pending_count} pending alignment."
            if submitted_fb
            else "No client blueprint review submitted yet."
        )
        base_fb.freelancer_approval_status = blueprint.status
        base_fb.blueprint_version = blueprint.version
        base_fb.blueprint_sign_off_status = (
            "Mutually Confirmed"
            if blueprint.status == "mutually_confirmed"
            else "Awaiting Mutual Confirmation"
        )
        for rej in rejected_features:
            if rej not in base_fb.out_of_scope:
                base_fb.out_of_scope.append(rej)

        brief_record.final_brief_json = base_fb.model_dump(by_alias=True)
        brief_record.updated_at = now_iso

        blueprint.revisions.insert(
            0,
            BlueprintRevisionRecord(
                id=_uid("bprev"),
                blueprint_id=blueprint.id,
                actor="freelancer",
                action="synced_final_brief",
                detail=f"Synced Blueprint v{blueprint.version} ({len(confirmed_screens)} confirmed screens, {len(unresolved_differences)} unresolved items) to Final Brief.",
                version=blueprint.version,
                snapshot_json={
                    "confirmedScreensCount": len(confirmed_screens),
                    "unresolvedCount": len(unresolved_differences),
                },
                created_at=now_iso,
            ),
        )
        return blueprint

    def to_schema(self, blueprint: ProductBlueprintRecord) -> ProductBlueprintSchema:
        screens: list[BlueprintScreenSchema] = []
        total_elements = 0
        mutually_confirmed = 0
        client_only = 0
        freelancer_only = 0
        ai_suggested = 0
        modified = 0
        rejected = 0
        requested_additions = 0
        unresolved_diffs = 0

        for s in sorted(blueprint.screens, key=lambda x: x.position):
            els = [BlueprintElementSchema.model_validate(e) for e in (s.elements_json or [])]
            total_elements += len(els)

            if s.freelancer_approved and s.client_confirmed and s.expectation_status == "confirmed":
                mutually_confirmed += 1
            elif s.client_confirmed and not s.freelancer_approved:
                client_only += 1
            elif s.freelancer_approved and not s.client_confirmed:
                freelancer_only += 1

            if s.expectation_status == "suggested":
                ai_suggested += 1
            elif s.expectation_status == "modified":
                modified += 1
                unresolved_diffs += 1
            elif s.expectation_status == "rejected":
                rejected += 1
            elif s.expectation_status == "requested_addition":
                requested_additions += 1
                unresolved_diffs += 1
            elif s.expectation_status == "unresolved":
                unresolved_diffs += 1

            screens.append(
                BlueprintScreenSchema(
                    id=s.id,
                    position=s.position,
                    title=s.title,
                    slug=s.slug,
                    role_ids=list(s.role_ids_json or []),
                    layout_type=s.layout_type,  # type: ignore[arg-type]
                    purpose=s.purpose,
                    origin=s.origin,  # type: ignore[arg-type]
                    linked_requirement_id=s.linked_requirement_id,
                    source_quote=s.source_quote,
                    confidence_note=s.confidence_note,
                    expectation_status=s.expectation_status,  # type: ignore[arg-type]
                    freelancer_approved=s.freelancer_approved,
                    client_confirmed=s.client_confirmed,
                    elements=els,
                    sample_data=dict(s.sample_data_json or {}),
                )
            )

        roles = [BlueprintRoleSchema.model_validate(r) for r in (blueprint.user_roles_json or [])]
        journeys = [BlueprintJourneySchema.model_validate(j) for j in (blueprint.user_journeys_json or [])]
        feedback_items = [
            BlueprintFeedbackSchema(
                id=f.id,
                blueprint_id=f.blueprint_id,
                invitation_id=f.invitation_id,
                target_type=f.target_type,  # type: ignore[arg-type]
                target_id=f.target_id,
                screen_id=f.screen_id,
                target_title=f.target_title,
                freelancer_interpretation=f.freelancer_interpretation,
                client_action=f.client_action,  # type: ignore[arg-type]
                client_explanation=f.client_explanation,
                proposed_change=f.proposed_change,
                requested_role_id=f.requested_role_id,
                requested_layout_type=f.requested_layout_type,
                is_draft=f.is_draft,
                freelancer_resolution=f.freelancer_resolution,  # type: ignore[arg-type]
                freelancer_note=f.freelancer_note,
                mutually_confirmed=f.mutually_confirmed,
                created_at=f.created_at,
                resolved_at=f.resolved_at,
            )
            for f in blueprint.feedback_items
        ]
        revisions = [
            BlueprintRevisionSchema(
                id=rev.id,
                actor=rev.actor,
                action=rev.action,
                detail=rev.detail,
                version=rev.version,
                snapshot=dict(rev.snapshot_json or {}),
                created_at=rev.created_at,
            )
            for rev in blueprint.revisions
        ]

        summary = ExpectationMatchSummarySchema(
            total_screens=len(screens),
            total_elements=total_elements,
            mutually_confirmed_count=mutually_confirmed,
            client_confirmed_only_count=client_only,
            freelancer_approved_only_count=freelancer_only,
            ai_suggested_count=ai_suggested,
            modified_count=modified,
            rejected_count=rejected,
            requested_additions_count=requested_additions,
            unresolved_differences_count=unresolved_diffs
            + sum(1 for f in feedback_items if not f.is_draft and not f.mutually_confirmed),
        )
        return ProductBlueprintSchema(
            id=blueprint.id,
            brief_id=blueprint.brief_id,
            version=blueprint.version,
            generation_mode=blueprint.generation_mode,  # type: ignore[arg-type]
            status=blueprint.status,  # type: ignore[arg-type]
            product_type_label=blueprint.product_type_label,
            summary=blueprint.summary,
            user_roles=roles,
            user_journeys=journeys,
            screens=screens,
            feedback_items=feedback_items,
            revisions=revisions,
            match_summary=summary,
            last_error=blueprint.last_error,
            created_at=blueprint.created_at,
            updated_at=blueprint.updated_at,
            approved_at=blueprint.approved_at,
        )

    def to_client_payload(
        self,
        *,
        brief_record: BriefRecord,
        blueprint: ProductBlueprintRecord,
        invitation_id: str,
    ) -> ClientBlueprintPayloadSchema:
        full = self.to_schema(blueprint)
        inv_feedback = [f for f in full.feedback_items if f.invitation_id == invitation_id]
        # Strip any private internal notes if present; keep only client-facing clarity indicators
        return ClientBlueprintPayloadSchema(
            blueprint_id=full.id,
            project_name=brief_record.name,
            client_name=brief_record.client_name,
            version=full.version,
            generation_mode=full.generation_mode,
            product_type_label=full.product_type_label,
            summary=full.summary,
            disclaimer=full.disclaimer,
            user_roles=full.user_roles,
            user_journeys=full.user_journeys,
            screens=full.screens,
            feedback_items=inv_feedback,
        )
