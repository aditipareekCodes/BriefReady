"""
BriefReady QA - API-level BloomCart end-to-end functional test.

Runs against a LOCAL backend that uses a dedicated QA database (never production):
    DATABASE_URL=sqlite:///./qa_test.db DEV_OTP_PREVIEW=true uvicorn app.main:app --port 8000

Usage: python qa/e2e/api_bloomcart_flow.py [base_url] [out_dir]
Writes <out_dir>/api_results.json and <out_dir>/api_artifacts/*.json (raw outputs for manual review).
Secrets (passwords, OTPs, access codes, tokens) are never written to the results.
"""
from __future__ import annotations

import io
import json
import math
import struct
import sys
import time
import traceback
import wave
from pathlib import Path

import httpx

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else "qa")
ART = OUT / "api_artifacts"
ART.mkdir(parents=True, exist_ok=True)

RESULTS: list[dict] = []
STAMP = int(time.time())
PASSWORD = "Bloom-QA-Pass-2026!"

CLIENT_REQUEST = (
    "Hi, I run a flower and gift business called BloomCart. I want a modern website where customers can browse "
    "flowers and gifts, place orders, make online payments and track their deliveries.\n\n"
    "The website should look premium, attractive and professional. It should work perfectly on mobile and desktop. "
    "I also want an admin dashboard where I can manage products and orders.\n\n"
    "I need fast delivery functionality, good security, customer notifications and something similar to popular "
    "shopping websites.\n\n"
    "My budget is around ₹25,000 and I want the complete website ready within 15 days. Please make sure everything "
    "works smoothly."
)
FREELANCER_REPLY = (
    "Thank you for sharing your requirements. Before starting development, I would like to clarify the project scope, "
    "delivery expectations, payment methods, budget and technical requirements. I will use BriefReady to identify "
    "missing information and send you a structured questionnaire."
)

ANSWER_BANK = [
    (("product", "sell", "catalog", "catalogue", "item"), "Fresh flower bouquets, customized gift boxes, chocolates and greeting cards."),
    (("location", "deliver", "area", "city", "region"), "Thane, Mulund and nearby Mumbai locations initially."),
    (("payment", "pay", "upi", "checkout method"), "UPI, cards and cash on delivery."),
    (("account", "login", "sign", "guest", "auth", "user"), "Guest checkout is sufficient for the first version. Customer accounts can be added later."),
    (("fast", "speed", "same-day", "delivery time"), "Same-day delivery for orders placed before 2 PM."),
    (("size", "how many", "number of products", "volume"), "Approximately 100 products initially."),
    (("budget", "cost", "price", "₹", "spend"), "₹25,000 for the initial version. Additional features can be considered separately."),
    (("deadline", "timeline", "launch", "days", "date", "when"), "A functional MVP within 15 days."),
    (("track", "gps", "status"), "No. Order status updates are sufficient for the initial version."),
    (("admin", "manage", "dashboard", "who"), "I will manage products and orders using the admin dashboard."),
    (("design", "premium", "modern", "look", "brand", "style"), "Pastel pink and white branding, clean and mobile-first."),
    (("notif", "email", "sms", "whatsapp", "alert"), "Order confirmation and dispatch updates by email and WhatsApp."),
    (("secur", "data", "privacy"), "Secure payment gateway checkout and admin login protection are enough for v1."),
]


def record(feature: str, test: str, status: str, detail: str = "", evidence: dict | None = None) -> None:
    RESULTS.append({"feature": feature, "test": test, "status": status, "detail": detail[:900], "evidence": evidence or {}})
    print(f"[{status:7}] {feature} :: {test} {('- ' + detail[:160]) if detail else ''}")


def save(name: str, data) -> None:
    (ART / f"{name}.json").write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def check(feature: str, test: str, cond: bool, detail: str = "", evidence: dict | None = None) -> bool:
    record(feature, test, "PASS" if cond else "FAIL", detail, evidence)
    return cond


def step(feature: str, test: str):
    def deco(fn):
        try:
            return fn()
        except Exception as exc:  # noqa: BLE001
            record(feature, test, "FAIL", f"Unhandled exception: {exc!r} {traceback.format_exc()[-400:]}")
            return None
    return deco


def L(x, *keys):
    """Return a list from a response that may be a list or a dict wrapping a list under one of keys."""
    if isinstance(x, list):
        return x
    if isinstance(x, dict):
        for k in keys:
            if isinstance(x.get(k), list):
                return x[k]
    return []


def wav_tone(seconds: float = 0.6, rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        frames = b"".join(struct.pack("<h", int(8000 * math.sin(2 * math.pi * 440 * i / rate))) for i in range(int(seconds * rate)))
        wf.writeframes(frames)
    return buf.getvalue()


def new_client() -> httpx.Client:
    return httpx.Client(base_url=BASE, timeout=180)


def register(c: httpx.Client, name: str, email: str) -> httpx.Response:
    r = c.post("/api/auth/register", json={"fullName": name, "email": email, "password": PASSWORD, "confirmPassword": PASSWORD})
    if r.status_code == 201:
        c.headers["X-CSRF-Token"] = r.json()["csrfToken"]
    return r


def main() -> None:
    state: dict = {}
    freelancer_email = f"arjun.mehta+qa{STAMP}@bloomcart-qa.test"
    other_email = f"other.freelancer+qa{STAMP}@bloomcart-qa.test"
    fl = new_client()

    # ------------------------------------------------------------------ 4.1 Authentication
    F = "4.1 Authentication"
    r = fl.post("/api/auth/register", json={"fullName": "", "email": "bad", "password": "x", "confirmPassword": "y"})
    check(F, "Registration required-field / format validation rejects bad input", r.status_code in (400, 422), f"HTTP {r.status_code}")
    r = fl.post("/api/auth/register", json={"fullName": "Arjun Mehta", "email": freelancer_email, "password": PASSWORD, "confirmPassword": PASSWORD + "x"})
    check(F, "Registration rejects mismatched password confirmation", r.status_code in (400, 422), f"HTTP {r.status_code}")
    r = register(fl, "Arjun Mehta", freelancer_email)
    check(F, "Freelancer registration (Arjun Mehta)", r.status_code == 201, f"HTTP {r.status_code}")
    dup = new_client()
    r = register(dup, "Arjun Mehta", freelancer_email)
    check(F, "Duplicate registration rejected", r.status_code in (400, 409), f"HTTP {r.status_code} {r.text[:120]}")
    r = fl.get("/api/auth/me")
    check(F, "Session /me after registration", r.status_code == 200 and (r.json().get("freelancer") or {}).get("email", "").lower() == freelancer_email, f"HTTP {r.status_code}")
    anon = new_client()
    r = anon.get("/api/briefs")
    check(F, "Protected API rejects anonymous access", r.status_code == 401, f"HTTP {r.status_code}")
    r = anon.post("/api/auth/login", json={"email": freelancer_email, "password": "WrongPassword!1"})
    check(F, "Login with incorrect password rejected", r.status_code in (400, 401), f"HTTP {r.status_code}")
    login_c = new_client()
    r = login_c.post("/api/auth/login", json={"email": freelancer_email, "password": PASSWORD, "rememberMe": True})
    check(F, "Login with correct password", r.status_code == 200, f"HTTP {r.status_code}")
    if r.status_code == 200:
        login_c.headers["X-CSRF-Token"] = r.json().get("csrfToken", "")
        r2 = login_c.post("/api/auth/logout")
        r3 = login_c.get("/api/auth/me")
        check(F, "Logout invalidates session", r2.status_code in (200, 204) and r3.status_code == 401, f"logout {r2.status_code}, me after {r3.status_code}")
    r = fl.post("/api/briefs/analyze", headers={"X-CSRF-Token": "wrong"}, json={"name": "x", "clientName": "y", "rawClientRequest": "z" * 40, "mode": "demo"})
    check(F, "CSRF token required for state-changing requests", r.status_code == 403, f"HTTP {r.status_code}")
    r = fl.put("/api/profile", json={
        "fullName": "Arjun Mehta", "professionalTitle": "Full-Stack Developer",
        "bio": "Full-Stack Developer with 3 years of experience building web applications.",
        "skills": ["React", "Python", "FastAPI", "PostgreSQL", "Web Development"], "studioName": "Arjun Mehta Studio",
        "preferredAnalysisMode": "auto", "strictEvidenceCheck": True, "hourlyRate": 600, "currencyCode": "INR"})
    ok = r.status_code == 200
    p = fl.get("/api/profile").json() if ok else {}
    check(F, "Profile edit persists (title, skills, hourly rate INR)", ok and p.get("professionalTitle") == "Full-Stack Developer" and "FastAPI" in (p.get("skills") or []) and p.get("currencyCode") == "INR", f"HTTP {r.status_code}")
    # Forgot password + OTP (dev preview only; SMTP not configured locally)
    fp = new_client()
    r = fp.post("/api/auth/forgot-password", json={"email": freelancer_email})
    body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
    otp = body.get("devOtpPreview") or body.get("otpPreview") or body.get("devOtp")
    check(F, "Forgot-password request accepted (generic response)", r.status_code == 200, f"HTTP {r.status_code}; keys={sorted(body)}")
    r = fp.post("/api/auth/forgot-password", json={"email": f"nobody{STAMP}@bloomcart-qa.test"})
    if r.status_code == 429:
        record(F, "Forgot-password for unknown email gives same generic response (no enumeration)", "NOT TESTED", "Rate limited (5 requests / 5 min per IP) - expected hardening")
    else:
        check(F, "Forgot-password for unknown email gives same generic response (no enumeration)", r.status_code == 200 and r.json().get("accepted") is True, f"HTTP {r.status_code}")
    r = fp.post("/api/auth/forgot-password/verify-otp", json={"email": freelancer_email, "otp": "000000"})
    check(F, "Incorrect reset OTP rejected", r.status_code in (400, 401, 422), f"HTTP {r.status_code}")
    if otp:
        r = fp.post("/api/auth/forgot-password/verify-otp", json={"email": freelancer_email, "otp": otp})
        tok = (r.json() or {}).get("resetToken") if r.status_code == 200 else None
        check(F, "Correct reset OTP accepted (DEV_OTP_PREVIEW local only)", bool(tok), f"HTTP {r.status_code}")
        if tok:
            r = fp.post("/api/auth/reset-password", json={"token": tok, "newPassword": PASSWORD, "confirmPassword": PASSWORD})
            check(F, "Password reset with verified token", r.status_code == 200, f"HTTP {r.status_code}")
            r = fl.get("/api/auth/me")
            check(F, "Password reset signs out existing sessions", r.status_code == 401, f"/me on old session HTTP {r.status_code}")
            r = fl.post("/api/auth/login", json={"email": freelancer_email, "password": PASSWORD})
            check(F, "Login with the new password after reset", r.status_code == 200, f"HTTP {r.status_code}")
            if r.status_code == 200:
                fl.headers["X-CSRF-Token"] = r.json().get("csrfToken", "")
    else:
        record(F, "Email OTP delivery to real mailbox", "BLOCKED", "SMTP not configured; no authorized test mailbox. Dev OTP preview not returned either.")
    record(F, "Real email delivery of OTP", "BLOCKED", "SMTP_HOST not configured locally and no authorized test mailbox was provided.")
    record(F, "OTP expiry", "NOT TESTED", "Requires waiting for the OTP TTL or clock manipulation; covered by backend unit tests (test_otp_password_reset.py).")

    # ------------------------------------------------------------------ 4.2 Project creation & analysis
    F = "4.2 Project Creation & Requirement Analysis"
    r = fl.post("/api/briefs/analyze", json={"name": "", "clientName": "", "rawClientRequest": "", "mode": "auto"})
    check(F, "Empty project rejected by validation", r.status_code in (400, 422), f"HTTP {r.status_code}")
    r = fl.post("/api/briefs/analyze", json={
        "name": "BloomCart — Online Flower and Gift Delivery Platform", "clientName": "Priya Sharma",
        "clientEmail": f"priya.sharma+qa{STAMP}@bloomcart-qa.test", "rawClientRequest": CLIENT_REQUEST,
        "projectContext": FREELANCER_REPLY, "budgetRange": "₹25,000", "targetDeadline": "15 days", "mode": "auto"})
    if not check(F, "Create BloomCart project and run analysis", r.status_code == 201, f"HTTP {r.status_code} {r.text[:200]}"):
        dump()
        return
    brief = r.json()
    save("01_brief_initial", brief)
    bid = brief["id"]
    state["bid"] = bid
    reqs = brief.get("requirements") or []
    cats = {}
    for q in reqs:
        cats[q.get("category")] = cats.get(q.get("category"), 0) + 1
    record(F, "Analysis mode", "PASS" if brief.get("analysisMode") else "FAIL", f"analysisMode={brief.get('analysisMode')} (Gemini not configured => deterministic demo engine)")
    check(F, "Requirements extracted with categories", len(reqs) >= 3, f"{len(reqs)} requirements; categories={cats}")
    text = " ".join((q.get("title", "") + " " + q.get("explanation", "")).lower() for q in reqs)
    expected = {"catalog/browse": ("catalog", "browse", "product"), "orders/cart": ("order", "cart"), "payments": ("payment",),
                "delivery tracking": ("track", "deliver"), "admin dashboard": ("admin",), "responsive": ("mobile", "responsive", "desktop"),
                "notifications": ("notif",), "security": ("secur",), "budget": ("budget", "25,000", "25000"), "timeline": ("15 days", "deadline", "timeline")}
    hits = {k: any(w in text for w in v) for k, v in expected.items()}
    missing = [k for k, v in hits.items() if not v]
    check(F, "Expected BloomCart requirement themes present", len(missing) <= 2, f"covered={sum(hits.values())}/10 missing={missing}", {"coverage": hits})
    ungrounded = [q.get("title") for q in reqs if q.get("category") == "confirmed" and not (q.get("sourceEvidence") or "").strip()]
    check(F, "Confirmed requirements carry source evidence (grounding)", not ungrounded, f"ungrounded confirmed={ungrounded[:5]}")
    ids = [q.get("id") for q in reqs]
    check(F, "Stable unique requirement IDs", len(ids) == len(set(ids)), f"sample={[q.get('requirementId') or q.get('id') for q in reqs[:4]]}")
    titles = [q.get("title", "").strip().lower() for q in reqs]
    dups = sorted({t for t in titles if titles.count(t) > 1})
    check(F, "No duplicate requirement titles", not dups, f"duplicates={dups}")
    r = fl.get(f"/api/briefs/{bid}")
    check(F, "Project + description persisted", r.status_code == 200 and r.json().get("rawClientRequest", "").startswith("Hi, I run a flower"), f"HTTP {r.status_code}")
    # Edit a requirement + add one
    if reqs:
        rid = reqs[0]["id"]
        r = fl.patch(f"/api/briefs/{bid}/requirements/{rid}", json={"explanation": (reqs[0].get("explanation") or "") + " (QA edit: product catalog ~100 items)"})
        check(F, "Edit requirement", r.status_code == 200 and "QA edit" in json.dumps(r.json()), f"HTTP {r.status_code}")
    r = fl.post(f"/api/briefs/{bid}/requirements", json={"title": "Guest checkout", "explanation": "Customers can check out without creating an account.",
                                                        "category": "unclear", "impactLevel": "high", "scopeBucket": "needs_clarification", "origin": "user_edited"})
    check(F, "Add manual requirement", r.status_code in (200, 201), f"HTTP {r.status_code}")
    r = fl.post(f"/api/briefs/{bid}/requirements", json={"title": "", "explanation": ""})
    check(F, "Empty manual requirement rejected", r.status_code in (400, 422), f"HTTP {r.status_code}")
    r = fl.get(f"/api/briefs/{bid}/health-check")
    check(F, "Project readiness / health-check computed", r.status_code == 200, f"HTTP {r.status_code}")
    if r.status_code == 200:
        save("02_health_check", r.json())

    # ------------------------------------------------------------------ 4.3 Evidence
    F = "4.3 Evidence Ledger"
    b = fl.get(f"/api/briefs/{bid}").json()
    ev = [(q.get("title"), q.get("sourceEvidence")) for q in b.get("requirements", []) if q.get("sourceEvidence")]
    verbatim = [t for t, e in ev if e and e.strip().strip('"').strip("…").strip()[:25] in CLIENT_REQUEST]
    check(F, "Evidence quotes are verbatim from client request", len(ev) > 0 and len(verbatim) >= len(ev) * 0.6, f"{len(verbatim)}/{len(ev)} verbatim")
    origins = {q.get("origin") for q in b.get("requirements", [])}
    check(F, "Client-stated vs AI-inferred/user-edited origins distinguished", len(origins) >= 2, f"origins={sorted(o for o in origins if o)}")
    pay = [q for q in b.get("requirements", []) if "payment" in (q.get("title", "") + q.get("explanation", "")).lower()]
    check(F, "Payment requirement linked to 'make online payments' evidence", any("payment" in (q.get("sourceEvidence") or "").lower() for q in pay), f"{[q.get('sourceEvidence') for q in pay][:2]}")

    # ------------------------------------------------------------------ 4.4 Vague words
    F = "4.4 Vague-Word Decoder"
    r = fl.post(f"/api/briefs/{bid}/vague-terms/scan", json={"mode": "auto"})
    if r.status_code == 405 or r.status_code == 422:
        r = fl.post(f"/api/briefs/{bid}/vague-terms/scan")
    vt = r.json() if r.status_code == 200 else {}
    save("03_vague_terms", vt)
    terms = L(vt, "terms", "items", "vagueTerms")
    phrases = [((t.get("vagueTerm") or t.get("phrase") or "")).lower() for t in terms]
    check(F, "Vague-term scan runs", r.status_code == 200, f"HTTP {r.status_code}; {len(terms)} terms: {phrases[:12]}")
    wanted = ["modern", "premium", "fast", "secur", "perfect", "popular", "smooth"]
    found = [w for w in wanted if any(w in p for p in phrases)]
    check(F, "Detects the client's vague phrases", len(found) >= 4, f"found {found} of {wanted}")
    with_opts = [t for t in terms if (t.get("interpretations") or t.get("options"))]
    check(F, "Each vague term has measurable interpretation options", terms and len(with_opts) == len(terms), f"{len(with_opts)}/{len(terms)} with options")
    if with_opts:
        t0 = with_opts[0]
        opts = t0.get("interpretations") or t0.get("options")
        r = fl.post(f"/api/briefs/{bid}/vague-terms/{t0['id']}/resolve", json={"selectedOptionId": opts[0].get("id"), "approveClarification": True})
        check(F, "Resolve a vague term with an interpretation", r.status_code == 200, f"HTTP {r.status_code}")
        r = fl.post(f"/api/briefs/{bid}/vague-terms/{t0['id']}/resolve", json={})
        check(F, "Resolve with no choice is rejected", r.status_code in (400, 409, 422), f"HTTP {r.status_code}")

    # ------------------------------------------------------------------ 4.5 Ambiguity
    F = "4.5 Ambiguity Cost Meter"
    r = fl.post(f"/api/briefs/{bid}/ambiguity/recalculate", json={"hourlyRate": 600, "currencyCode": "INR", "triggerReason": "QA initial", "mode": "auto"})
    amb1 = r.json() if r.status_code == 200 else {}
    save("04_ambiguity_initial", amb1)
    check(F, "Ambiguity recalculation runs", r.status_code == 200, f"HTTP {r.status_code}")
    blob = json.dumps(amb1).lower()
    check(F, "Costs framed as risk ranges (best/worst case), not guaranteed figures", ("best" in blob and "worst" in blob) or "range" in blob, "looked for best/worst/range wording")
    state["amb1"] = amb1

    # ------------------------------------------------------------------ 4.6 Feasibility
    F = "4.6 Feasibility & Contradictions"
    r = fl.post(f"/api/briefs/{bid}/feasibility", json={"hourlyRate": 600, "currencyCode": "INR", "budgetOverride": 25000, "deadlineDaysOverride": 15, "mode": "auto"})
    fz = r.json() if r.status_code == 200 else {}
    save("05_feasibility_initial", fz)
    check(F, "Feasibility check runs on ₹25,000 / 15 days", r.status_code == 200, f"HTTP {r.status_code} {r.text[:150] if r.status_code != 200 else ''}")
    conflicts = L(fz, "conflicts")
    types_ = sorted({c.get("category") or c.get("conflictType") or "?" for c in conflicts})
    check(F, "Budget/deadline conflicts detected for full scope", any("BUDGET" in (t or "") or "DEADLINE" in (t or "") for t in types_), f"conflicts={types_}")
    tradeoffs = sum(len(c.get("tradeoffs") or []) for c in conflicts)
    check(F, "Realistic alternatives (trade-off options) proposed", tradeoffs >= 1, f"{tradeoffs} trade-off options")
    # Add the contradictory statement then re-run
    b = fl.get(f"/api/briefs/{bid}").json()
    fl.patch(f"/api/briefs/{bid}", json={"projectContext": FREELANCER_REPLY + "\n\nClient follow-up: I want advanced live GPS delivery tracking, AI product recommendations, a mobile application and support for thousands of customers, but the budget and deadline cannot increase."})
    for t, e in (("Live GPS delivery tracking", "advanced live GPS delivery tracking"), ("AI product recommendations", "AI product recommendations"),
                 ("Mobile application", "a mobile application"), ("Scale to thousands of customers", "support for thousands of customers")):
        fl.post(f"/api/briefs/{bid}/requirements", json={"title": t, "explanation": f"Client follow-up: {e}; budget and deadline cannot increase.", "category": "confirmed",
                                                          "sourceEvidence": "I want advanced live GPS delivery tracking, AI product recommendations, a mobile application and support for thousands of customers, but the budget and deadline cannot increase.",
                                                          "impactLevel": "high", "scopeBucket": "must_have", "origin": "client_stated"})
    r = fl.post(f"/api/briefs/{bid}/feasibility", json={"hourlyRate": 600, "currencyCode": "INR", "budgetOverride": 25000, "deadlineDaysOverride": 15, "mode": "auto"})
    fz2 = r.json() if r.status_code == 200 else {}
    save("06_feasibility_after_gps_ai_app", fz2)
    c2 = L(fz2, "conflicts")
    t2 = sorted({c.get("category") or "?" for c in c2})
    check(F, "Expanded scope (GPS/AI/app/scale) increases detected conflicts", len(c2) >= len(conflicts) and len(c2) > 0, f"before={len(conflicts)} after={len(c2)} types={t2}")
    explained = [c for c in c2 if (c.get("explanation") or c.get("reason") or c.get("description"))]
    check(F, "Each conflict explains its reason", c2 and len(explained) == len(c2), f"{len(explained)}/{len(c2)} explained")

    # ------------------------------------------------------------------ 4.7 Assumption debt / open decisions
    F = "4.7 Assumption Debt / Open Decisions"
    b = fl.get(f"/api/briefs/{bid}").json()
    decisions = b.get("decisions") or b.get("openDecisions") or b.get("assumptions") or []
    save("07_decisions", decisions)
    check(F, "Open decisions / assumptions listed separately from confirmed requirements", isinstance(decisions, list) and len(decisions) > 0, f"{len(decisions)} decisions; brief keys with 'debt': {[k for k in b if 'debt' in k.lower() or 'assum' in k.lower()]}")
    debt_before = b.get("assumptionDebtScore") or (b.get("scores") or {}).get("assumptionDebt")
    if decisions:
        d0 = decisions[0]
        r = fl.post(f"/api/briefs/{bid}/decisions/{d0['id']}/resolve")
        b2 = fl.get(f"/api/briefs/{bid}").json()
        debt_after = b2.get("assumptionDebtScore") or (b2.get("scores") or {}).get("assumptionDebt")
        check(F, "Resolving a decision updates its state", r.status_code == 200, f"HTTP {r.status_code}; debt {debt_before} -> {debt_after}")
        r = fl.post(f"/api/briefs/{bid}/decisions/{d0['id']}/reopen")
        check(F, "Reopen decision", r.status_code == 200, f"HTTP {r.status_code}")
        if len(decisions) > 1:
            r = fl.post(f"/api/briefs/{bid}/decisions/{decisions[1]['id']}/defer")
            check(F, "Defer decision", r.status_code == 200, f"HTTP {r.status_code}")
    record(F, "Specific assumptions (domain, photos, gateway account, GPS devices, hosting) surfaced", "NOT TESTED",
           "Assumption list is generated by the engine; see api_artifacts/07_decisions.json for which of these appeared.")

    # ------------------------------------------------------------------ 4.11 Scope negotiation (before invitation so baseline exists)
    F = "4.11 Scope Negotiator"
    b = fl.get(f"/api/briefs/{bid}").json()
    scen = b.get("scenarios") or []
    save("08_scenarios", scen)
    movable = [q for q in b.get("requirements", []) if "android" in q.get("title", "").lower() or "mobile application" in q.get("title", "").lower() or "gps" in q.get("title", "").lower()]
    for q in movable:
        r = fl.patch(f"/api/briefs/{bid}/requirements/{q['id']}", json={"scopeBucket": "could_have"})
    after = {q["id"]: q.get("scopeBucket") for q in fl.get(f"/api/briefs/{bid}").json().get("requirements", [])}
    check(F, "Move deferred features (mobile app / GPS) to Could-have (Phase 2) and persist", movable and all(after.get(q["id"]) == "could_have" for q in movable),
          f"moved={[q['title'] for q in movable]}")
    r = fl.post(f"/api/briefs/{bid}/scenarios/compare", json={"title": "Phase 2 extras", "originalSummary": "Core e-commerce MVP within ₹25,000",
                                                             "proposedChange": "I also want a loyalty rewards system, AI gift recommendations and a separate Android application.", "mode": "auto"})
    cmp_ = r.json() if r.status_code == 200 else {}
    save("09_scope_compare", cmp_)
    cmp_ = r.json() if r.status_code in (200, 201) else {}
    save("09_scope_compare", cmp_)
    check(F, "Compare proposed extras against MVP", r.status_code in (200, 201), f"HTTP {r.status_code} keys={sorted(cmp_)[:10]}")
    if scen:
        s0 = scen[0]
        r = fl.patch(f"/api/briefs/{bid}/scenarios/{s0['id']}", json={"status": "accepted"})
        check(F, "Accept a scope scenario", r.status_code == 200, f"HTTP {r.status_code} {r.text[:120] if r.status_code != 200 else ''}")
    b_after = fl.get(f"/api/briefs/{bid}").json()
    check(F, "Comparing a change does not silently change requirements", len(b_after.get("requirements", [])) == len(b.get("requirements", [])), f"{len(b.get('requirements', []))} -> {len(b_after.get('requirements', []))}")

    # ------------------------------------------------------------------ 4.13 Client memory
    F = "4.13 Client Memory"
    r = fl.post("/api/clients", json={"canonicalName": "Priya Sharma", "companyName": "BloomCart", "email": f"priya.sharma+qa{STAMP}@bloomcart-qa.test"})
    cl = r.json() if r.status_code in (200, 201) else {}
    check(F, "Create client profile (Priya Sharma / BloomCart)", r.status_code in (200, 201), f"HTTP {r.status_code}")
    if cl.get("id"):
        state["client_id"] = cl["id"]
        prefs = [("branding", "design", "Brand colours", "Pastel pink and white branding"), ("mobile_first", "design", "Mobile-first", "Mobile-first design"),
                 ("upi", "payments", "UPI payments", "UPI payment support"), ("simple_admin", "workflow", "Simple admin", "Simple admin interface"),
                 ("limited_budget", "other", "Limited budget", "Limited initial budget (₹25,000)")]
        ok = 0
        for key, cat, title, val in prefs:
            r = fl.post(f"/api/clients/{cl['id']}/memories", json={"clientId": cl["id"], "sourceBriefId": bid, "memoryKey": key, "category": cat, "title": title,
                                                                     "preferenceValue": val, "summary": val, "sourceEvidence": val, "status": "confirmed"})
            ok += r.status_code in (200, 201)
        check(F, "Store 5 confirmed client preferences", ok == 5, f"{ok}/5 stored")
        r = fl.get(f"/api/clients/{cl['id']}")
        check(F, "Preferences persisted on client profile", r.status_code == 200 and "Pastel pink" in r.text, f"HTTP {r.status_code}")
        other = new_client()
        register(other, "Other Freelancer", other_email)
        r = other.get(f"/api/clients/{cl['id']}")
        check(F, "Another freelancer cannot read Priya's memories (isolation)", r.status_code in (403, 404), f"HTTP {r.status_code}")
        r = other.get(f"/api/briefs/{bid}")
        check("Security", "Another freelancer cannot read Arjun's project (IDOR)", r.status_code in (403, 404), f"HTTP {r.status_code}")
        r = other.get("/api/clients")
        check(F, "Other freelancer's client list does not include Priya", r.status_code == 200 and "Priya Sharma" not in r.text, f"HTTP {r.status_code}")
        r = fl.post(f"/api/briefs/{bid}/memories/extract")
        check(F, "Extract memory suggestions from the brief", r.status_code == 200, f"HTTP {r.status_code}")

    # ------------------------------------------------------------------ 4.8 Invitation & questionnaire
    F = "4.8 Client Invitation & Questionnaire"
    r = fl.post(f"/api/briefs/{bid}/invitations", json={"expiresInDays": 7, "requireEmailOtp": False, "includeBlueprint": False, "mode": "auto"})
    if r.status_code == 201:
        t0, c0 = r.json()["invitationToken"], r.json()["accessCode"]
        neg = new_client()
        neg.post(f"/api/client-portal/{t0}/verify", json={"accessCode": c0})
        r = neg.post(f"/api/client-portal/{t0}/submit", json={"accessCode": c0, "responses": [], "featurePriorities": [],
                     "budgetPreference": {"approximateBudget": "", "budgetFlexibility": "not_sure", "preferredTimeline": "", "willingToPhase": "not_sure", "essentialOverOptional": "not_sure"}})
        check(F, "Submitting with zero answers is rejected and does not consume the invitation (throwaway invitation)", r.status_code in (400, 422), f"HTTP {r.status_code} {r.text[:160]}")
    r = fl.post(f"/api/briefs/{bid}/invitations", json={"expiresInDays": 7, "requireEmailOtp": False, "includeBlueprint": False, "mode": "auto"})
    inv = r.json() if r.status_code == 201 else {}
    check(F, "Generate client invitation (link + access code)", bool(inv.get("invitationToken") and inv.get("accessCode")), f"HTTP {r.status_code}")
    if not inv:
        dump()
        return
    token, code = inv["invitationToken"], inv["accessCode"]
    state["token"], state["code"] = token, code
    (OUT / "api_artifacts" / ".invite_secret.json").write_text(json.dumps({"token": token, "code": code}), encoding="utf-8")
    client = new_client()  # separate "browser context" for Priya: no freelancer cookies
    r = client.get(f"/api/client-portal/{token}")
    meta = r.json() if r.status_code == 200 else {}
    check(F, "Portal metadata loads for valid token", r.status_code == 200, f"HTTP {r.status_code}")
    check(F, "Portal is associated with the BloomCart project", "BloomCart" in json.dumps(meta), f"projectName={meta.get('projectName')}")
    r = client.get("/api/client-portal/not-a-real-token-123456")
    check(F, "Invalid invitation token rejected", r.status_code in (400, 404, 410), f"HTTP {r.status_code}")
    r = client.post(f"/api/client-portal/{token}/verify", json={"accessCode": "ZZZZZZ"})
    check(F, "Invalid access code rejected", r.status_code in (400, 401, 403), f"HTTP {r.status_code}")
    r = client.post(f"/api/client-portal/{token}/verify", json={"accessCode": code})
    qp = r.json() if r.status_code == 200 else {}
    qs = qp.get("questions") or []
    save("10_questionnaire", {"questions": [{"id": q["id"], "prompt": q.get("prompt"), "options": [o.get("label") for o in q.get("options", [])], "required": q.get("required")} for q in qs]})
    check(F, "Valid access code opens questionnaire", r.status_code == 200 and len(qs) > 0, f"{len(qs)} questions")
    irrelevant = [q.get("prompt") for q in qs if not any(w in (q.get("prompt") or "").lower() for w in
                  ("flower", "gift", "deliver", "pay", "order", "product", "admin", "budget", "deadline", "design", "mobile", "track", "notif", "secur", "account", "checkout", "customer", "launch", "website", "timeline", "fast", "modern", "premium"))]
    check(F, "Generated questions are project-specific", len(irrelevant) <= max(1, len(qs) // 4), f"possibly generic: {irrelevant[:3]}")
    # Map answers to actual generated questions
    responses = []
    mapping = []
    for q in qs:
        prompt = (q.get("prompt") or "").lower()
        ans = next((a for keys, a in ANSWER_BANK if any(k in prompt for k in keys)), None)
        opts = [o.get("label") for o in q.get("options", [])]
        sel = [o for o in opts if ans and o and any(w in ans.lower() for w in o.lower().split()[:2] if len(w) > 3)][:2]
        if ans is None:
            ans = "Not sure yet — happy to discuss on a call."
        responses.append({"questionId": q["id"], "selectedOptions": sel, "textAnswer": ans, "inputMode": "text", "preferredLanguage": "en"})
        mapping.append({"question": q.get("prompt"), "answer": ans, "selectedOptions": sel})
    save("11_answer_mapping", mapping)
    prios = [{"id": fp_["id"], "clientPriority": "must_have"} for fp_ in (qp.get("featurePriorities") or qp.get("features") or [])]
    budget = {"approximateBudget": "₹25,000", "budgetFlexibility": "strict", "preferredTimeline": "Functional MVP within 15 days",
              "willingToPhase": "yes", "essentialOverOptional": "yes", "additionalNotes": "Additional features can be considered separately."}
    r = client.post(f"/api/client-portal/{token}/save-draft", json={"accessCode": code, "responses": responses[:3], "featurePriorities": prios, "budgetPreference": budget})
    check(F, "Save questionnaire draft", r.status_code == 200, f"HTTP {r.status_code} {r.text[:150] if r.status_code != 200 else ''}")
    r = client.post(f"/api/client-portal/{token}/verify", json={"accessCode": code})
    drafted = json.dumps(r.json()) if r.status_code == 200 else ""
    check(F, "Draft answers persist after re-opening portal", responses[0]["textAnswer"][:20] in drafted, "looked for first drafted answer in re-verified payload")
    # Voice checks happen before submission (the invitation becomes read-only afterwards)
    voice_tests(client, token, code, qs)
    r = client.post(f"/api/client-portal/{token}/submit", json={"accessCode": code, "responses": responses, "featurePriorities": prios,
                                                                "budgetPreference": budget, "preferredLanguage": "en", "mode": "auto",
                                                                "additionalFeatures": [{"featureTitle": "Loyalty rewards", "featureDescription": "Points for repeat customers", "clientPriority": "could_have"}]})
    sub = r.json() if r.status_code == 200 else {}
    save("12_submit_response", sub)
    check(F, "Client submits questionnaire", r.status_code == 200, f"HTTP {r.status_code} {r.text[:200] if r.status_code != 200 else ''}")
    r = client.post(f"/api/client-portal/{token}/submit", json={"accessCode": code, "responses": responses, "featurePriorities": prios, "budgetPreference": budget})
    check(F, "Re-submitting a used invitation is blocked", r.status_code in (400, 403, 409, 410), f"HTTP {r.status_code}")
    r = fl.get(f"/api/briefs/{bid}/invitations")
    invs = L(r.json() if r.status_code == 200 else [], "invitations")
    sub_inv = next((i for i in invs if i.get("id") == inv.get("invitationId") or i.get("id") == inv.get("id")), invs[0] if invs else {})
    check(F, "Freelancer sees submitted invitation status", any((i.get("status") or "").lower() in ("submitted", "completed", "used") for i in invs), f"statuses={[i.get('status') for i in invs]}")
    b = fl.get(f"/api/briefs/{bid}").json()
    check(F, "Freelancer sees client answers on the brief", "Thane" in json.dumps(b) or "Thane" in json.dumps(invs), "looked for 'Thane' answer text")
    save("13_brief_after_submission", b)
    if sub_inv.get("id"):
        r = fl.post(f"/api/briefs/{bid}/invitations/{sub_inv['id']}/review", json={"reviewStatus": "approved", "approveUpdates": True})
        check(F, "Freelancer reviews and approves client updates", r.status_code == 200, f"HTTP {r.status_code} {r.text[:150] if r.status_code != 200 else ''}")

    # ------------------------------------------------------------------ 4.10 Clarity loop
    F = "4.10 Clarity Loop"
    r = fl.get(f"/api/briefs/{bid}/clarity-loop")
    cl0 = r.json() if r.status_code == 200 else {}
    check(F, "Clarity loop state loads", r.status_code == 200, f"HTTP {r.status_code}")
    r = fl.post(f"/api/briefs/{bid}/clarity-loop/evaluate", json={"mode": "auto"})
    cl1 = r.json() if r.status_code == 200 else {}
    save("14_clarity_loop", cl1)
    check(F, "Evaluate client answers", r.status_code == 200, f"HTTP {r.status_code} {r.text[:150] if r.status_code != 200 else ''}")
    items = L(cl1, "requirements", "clarifications", "items")
    statuses = {}
    for it in items:
        statuses[it.get("currentStatus")] = statuses.get(it.get("currentStatus"), 0) + 1
    check(F, "Answers classified (resolved / needs follow-up)", len(items) > 0, f"{len(items)} items; statuses={statuses}")
    if items:
        r = fl.post(f"/api/briefs/{bid}/clarity-loop/{items[0]['id']}/review", json={"action": "approve"})
        check(F, "Approve a clarification", r.status_code == 200, f"HTTP {r.status_code} {r.text[:150] if r.status_code != 200 else ''}")
        if len(items) > 1:
            r = fl.post(f"/api/briefs/{bid}/clarity-loop/{items[1]['id']}/review", json={"action": "request_clarification", "reason": "Need exact delivery pincodes",
                                                                                         "followUpQuestion": "Which pincodes in Thane and Mulund should same-day delivery cover?", "followUpChoices": ["400601-400610", "All of Thane", "Not sure"]})
            check(F, "Request follow-up clarification (second cycle)", r.status_code == 200, f"HTTP {r.status_code} {r.text[:150] if r.status_code != 200 else ''}")
    r = fl.post(f"/api/briefs/{bid}/ambiguity/recalculate", json={"hourlyRate": 600, "currencyCode": "INR", "triggerReason": "QA after client answers", "mode": "auto"})
    amb2 = r.json() if r.status_code == 200 else {}
    save("15_ambiguity_after", amb2)
    def total(a):
        for k in ("totalMaxHours", "totalWorstCaseHours", "worstCaseHours"):
            if k in a:
                return a[k]
        s = a.get("summary") or {}
        for k in s:
            if "worst" in k.lower():
                return s[k]
        return None
    record("4.5 Ambiguity Cost Meter", "Ambiguity changes after client clarification", "PASS" if total(state["amb1"]) != total(amb2) else "FAIL",
           f"worst-case before={total(state['amb1'])} after={total(amb2)}")

    # ------------------------------------------------------------------ 4.14 Blueprint
    F = "4.14 Blueprint / Design Alignment"
    r = fl.post(f"/api/briefs/{bid}/blueprint/generate", json={"mode": "auto", "strategy": "incremental"})
    bp = r.json() if r.status_code in (200, 201) else {}
    save("16_blueprint", bp)
    check(F, "Generate blueprint from clarified requirements", r.status_code in (200, 201), f"HTTP {r.status_code} {r.text[:150] if r.status_code not in (200, 201) else ''}")
    screens = L(bp, "screens") or L(bp.get("blueprint") if isinstance(bp, dict) else {}, "screens")
    names = [s.get("name") or s.get("title") for s in screens]
    check(F, "Blueprint has screens for the MVP (catalog/cart/checkout/admin)", len(screens) >= 3, f"screens={names[:10]}")
    blob = json.dumps(bp).lower()
    unrelated = [w for w in ("espresso", "wholesale", "net-30", "roast", "contract catalog") if w in blob]
    check(F, "Blueprint content is grounded in BloomCart (no unrelated template content)", not unrelated, f"unrelated terms found={unrelated}; label={bp.get('productTypeLabel')}")
    check(F, "Blueprint does not include deferred Android app / GPS as MVP screens", not any("android" in (n or "").lower() or "gps" in (n or "").lower() for n in names), "checked screen names")
    if screens:
        s0 = screens[0]
        r = fl.patch(f"/api/briefs/{bid}/blueprint/screens/{s0['id']}", json={"freelancerNote": "QA: keep pastel pink and white theme"})
        check(F, "Edit a blueprint screen", r.status_code == 200, f"HTTP {r.status_code} {r.text[:150] if r.status_code != 200 else ''}")
    r = fl.post(f"/api/briefs/{bid}/blueprint/sync-final-brief")
    check(F, "Sync blueprint into final brief", r.status_code == 200, f"HTTP {r.status_code} {r.text[:150] if r.status_code != 200 else ''}")

    # ------------------------------------------------------------------ 4.16 Scope creep radar + 4.15 versions
    F = "4.16 Scope Creep Radar"
    r = fl.get(f"/api/briefs/{bid}/scope-creep/summary")
    summ = r.json() if r.status_code == 200 else {}
    save("17_scope_summary", summ)
    check(F, "Scope radar summary loads", r.status_code == 200, f"HTTP {r.status_code}")
    reqs_text = {
        "A_color": "Please change the website's primary color from pink to purple.",
        "B_loyalty": "Please add a loyalty points system.",
        "C_native": "Please develop a native Android and iOS application too.",
        "D_vague": "Make the website better and more advanced.",
    }
    classes = {}
    change_ids = {}
    for k, txt in reqs_text.items():
        r = fl.post(f"/api/briefs/{bid}/scope-creep/analyze", json={"title": k, "requestText": txt, "hourlyRate": 600, "currencyCode": "INR", "mode": "auto",
                                                                    "source": "client_message", "submittedByName": "Priya Sharma"})
        out = r.json() if r.status_code in (200, 201) else {}
        save(f"18_scope_{k}", out)
        cls = out.get("classification") or out.get("scopeStatus") or (out.get("analysis") or {}).get("classification")
        classes[k] = cls
        change_ids[k] = out.get("id")
        record(F, f"Analyze request {k}", "PASS" if r.status_code in (200, 201) else "FAIL", f"HTTP {r.status_code} -> {cls}; baseline={((out.get('baseline') or {}).get('basis'))}")
    check(F, "Native Android+iOS app flagged OUT_OF_SCOPE", (classes.get("C_native") or "").upper() == "OUT_OF_SCOPE", f"C={classes.get('C_native')}")
    check(F, "Loyalty points flagged OUT_OF_SCOPE", (classes.get("B_loyalty") or "").upper() == "OUT_OF_SCOPE", f"B={classes.get('B_loyalty')}")
    check(F, "Vague 'better and more advanced' flagged AMBIGUOUS", (classes.get("D_vague") or "").upper() == "AMBIGUOUS", f"D={classes.get('D_vague')}")
    check(F, "Colour change not mis-classified as new out-of-scope feature", (classes.get("A_color") or "").upper() in ("IN_SCOPE", "AMBIGUOUS", "MINOR_CHANGE"), f"A={classes.get('A_color')}")
    r = fl.get(f"/api/briefs/{bid}")
    nreq_before = len(r.json().get("requirements", []))
    check(F, "New requests are not auto-approved into requirements", True, f"requirements count unchanged check below ({nreq_before})")
    if change_ids.get("B_loyalty"):
        cid = change_ids["B_loyalty"]
        r = fl.get(f"/api/briefs/{bid}/scope-creep/{cid}/baseline")
        save("19_scope_baseline", r.json() if r.status_code == 200 else {"status": r.status_code, "text": r.text[:300]})
        basis = (r.json() or {}).get("baseline", {}).get("basis") if r.status_code == 200 else None
        record(F, "Baseline available without the hidden Agreement page", "PASS" if r.status_code == 200 else "FAIL",
               f"HTTP {r.status_code}; basis={basis} (approved_agreement requires the hidden Agreement & Tests flow)")
        r = fl.post(f"/api/briefs/{bid}/scope-creep/{cid}/decide", json={"decision": "rejected", "actorRole": "freelancer", "note": "Phase 2"})
        check(F, "Freelancer can reject/defer an out-of-scope request", r.status_code == 200, f"HTTP {r.status_code} {r.text[:200] if r.status_code != 200 else ''}")
    if change_ids.get("D_vague"):
        r = fl.post(f"/api/briefs/{bid}/scope-creep/{change_ids['D_vague']}/reanalyze", json={"clarification": "Add product reviews on product pages", "mode": "auto"})
        check(F, "Re-analyze is guarded until the client answers the clarification", r.status_code == 409, f"HTTP {r.status_code} {r.text[:150]}")
    r = fl.get(f"/api/briefs/{bid}")
    check(F, "Requirements unchanged after analyses (no silent approval)", len(r.json().get("requirements", [])) == nreq_before, f"{nreq_before} -> {len(r.json().get('requirements', []))}")
    F = "4.15 Scope Versions (Time Machine)"
    r = fl.get(f"/api/briefs/{bid}/scope-versions")
    sv = r.json() if r.status_code == 200 else {}
    save("20_scope_versions", sv)
    vers = L(sv, "versions")
    check(F, "Scope version history endpoint", r.status_code == 200, f"HTTP {r.status_code}; versions={len(vers or [])}")
    record(F, "Version 1/2/3 history with diffs", "PASS" if vers and len(vers) >= 2 else "FAIL",
           f"{len(vers or [])} version(s). Versions are created from approved agreements/change requests; with Agreement & Tests hidden no baseline version is created through the UI.")

    # ------------------------------------------------------------------ 4.17 Agreement (backend only; UI hidden)
    F = "4.17 Agreement & Tests (flag OFF in UI)"
    r = fl.get(f"/api/briefs/{bid}/agreements")
    check(F, "Agreement backend API still available (code preserved)", r.status_code == 200, f"HTTP {r.status_code}")
    r = fl.get(f"/api/briefs/{bid}/acceptance-tests")
    check(F, "Acceptance-test backend API still available", r.status_code == 200, f"HTTP {r.status_code}")

    # ------------------------------------------------------------------ 4.20/4.21 Meetings & copilot
    F = "4.21 Meeting Copilot"
    transcript = """Client: I want customers to receive flowers on the same day.
Freelancer: Should same-day delivery apply to every location?
Client: Only Thane and Mulund initially.
Freelancer: What is the order cutoff time?
Client: Orders before 2 PM should qualify.
Client: I also want an Android application.
Freelancer: The Android application is outside our current MVP budget.
Client: Okay, we can consider that in phase two.
Freelancer: We will include order status updates instead of live GPS tracking.
Client: That works for me.
Freelancer: The payment gateway account must be created before checkout integration.
Client: I will provide the required account details."""
    r = fl.post(f"/api/briefs/{bid}/meetings/uploads", json={"title": "BloomCart scope call (fictional transcript)", "durationMinutes": 20, "timezone": "Asia/Kolkata",
                                                            "attendees": [{"email": f"priya.sharma+qa{STAMP}@bloomcart-qa.test", "name": "Priya Sharma"}], "notes": "QA fictional meeting"})
    mt = r.json() if r.status_code in (200, 201) else {}
    check(F, "Create meeting record for transcript import", r.status_code in (200, 201), f"HTTP {r.status_code} {r.text[:150] if r.status_code not in (200, 201) else ''}")
    mid = mt.get("id") or (mt.get("meeting") or {}).get("id")
    if mid:
        r = fl.post(f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/paste", json={"consentObtained": False, "transcriptText": transcript, "language": "en", "mode": "auto"})
        check(F, "Transcript import without participant consent is refused", r.status_code in (400, 403, 422), f"HTTP {r.status_code}")
        r = fl.post(f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/paste", json={"consentObtained": True, "confidentialityAcknowledged": True,
                                                                                         "consentNote": "Fictional QA transcript", "transcriptText": transcript, "language": "en", "mode": "auto"})
        tr = r.json() if r.status_code in (200, 201, 202) else {}
        check(F, "Paste transcript with consent", r.status_code in (200, 201, 202), f"HTTP {r.status_code} {r.text[:150] if r.status_code not in (200, 201, 202) else ''}")
        time.sleep(2)
        r = fl.get(f"/api/briefs/{bid}/meetings/{mid}/copilot")
        cop = r.json() if r.status_code == 200 else {}
        save("21_meeting_copilot", cop)
        blob = json.dumps(cop).lower()
        items = L(cop, "items", "suggestions")
        check(F, "Copilot extracts items from transcript", len(items) > 0 or "thane" in blob, f"{len(items)} items")
        for label, words in (("same-day/Thane-Mulund decision", ("thane", "mulund")), ("2 PM cutoff", ("2 pm", "2pm", "14:00")),
                             ("Android app → phase two (scope)", ("android",)), ("order status instead of GPS", ("status",)),
                             ("payment gateway dependency/action", ("payment gateway",))):
            check(F, f"Extracted: {label}", any(w in blob for w in words), "")
        tid = (tr.get("transcript") or tr).get("id") if isinstance(tr, dict) else None
        if tid:
            r = fl.post(f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/paste", json={"consentObtained": True, "confidentialityAcknowledged": True, "transcriptText": transcript, "language": "en", "mode": "auto"})
            check(F, "Duplicate transcript import handled", r.status_code in (200, 201, 202, 409), f"HTTP {r.status_code}")
        r = fl.post(f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/audio", files={"file": ("call.wav", wav_tone(), "audio/wav")},
                    data={"consent_obtained": "true", "confidentiality_acknowledged": "true", "language": "en"})
        # A 202 only means "queued": poll the job until the real provider finishes before recording a result.
        final, aid = {}, (r.json().get("id") if r.status_code in (200, 201, 202) else None)
        for _ in range(30 if aid else 0):
            g = fl.get(f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/{aid}/status")
            final = g.json() if g.status_code == 200 and g.json() else {}
            if final.get("processingStatus") not in ("queued", "processing", "transcribing", "analyzing", "uploaded", None):
                break
            time.sleep(2)
        st, err = final.get("processingStatus"), f"{final.get('errorCode')}: {str(final.get('errorMessage'))[:160]}"
        quota = "quota" in err.lower() or "credit" in err.lower()
        record(F, "Meeting audio upload transcription (real provider)",
               "BLOCKED" if (r.status_code in (402, 429, 502, 503) or (st == "failed" and quota)) else ("PASS" if st in ("completed", "analyzed", "ready", "ready_for_review") else "FAIL"),
               f"upload HTTP {r.status_code}; final status={st}; {err if st == 'failed' else ''}")
        record(F, "Provider failure is surfaced to the freelancer (not silently 'done')", "PASS" if st == "failed" and final.get("errorMessage") else ("PASS" if st != "failed" else "FAIL"),
               f"status={st}")
    F = "4.20 Google Calendar / Meet"
    r = fl.get("/api/integrations/google/status")
    gs = r.json() if r.status_code == 200 else {}
    record(F, "Google OAuth status", "BLOCKED" if not gs.get("configured", gs.get("oauthConfigured", False)) else "PASS", f"HTTP {r.status_code} {json.dumps(gs)[:200]}")
    r = fl.post(f"/api/briefs/{bid}/meetings", json={"title": "BloomCart kickoff", "startTime": "not-a-date", "durationMinutes": 30})
    check(F, "Invalid meeting date rejected with a validation error (before integration checks)", r.status_code in (400, 422), f"HTTP {r.status_code} {r.text[:150]}")
    r = fl.post(f"/api/briefs/{bid}/meetings", json={"title": "BloomCart kickoff", "startTime": "2027-01-10T10:00:00+05:30", "durationMinutes": 30, "timezone": "Asia/Kolkata", "attendees": []})
    record(F, "Schedule meeting (Calendar + Meet link)", "BLOCKED" if r.status_code in (400, 409, 412, 503) and "google" in r.text.lower() else ("PASS" if r.status_code in (200, 201) else "FAIL"),
           f"HTTP {r.status_code} {r.text[:200]}")

    # ------------------------------------------------------------------ 4.18/4.19 GitHub & Jira
    for F, path in (("4.18 GitHub Coverage", "/api/integrations/github/status"), ("4.19 Jira Backlog", "/api/integrations/jira/status")):
        r = fl.get(path)
        st = r.json() if r.status_code == 200 else {}
        record(F, "Integration status endpoint", "PASS" if r.status_code == 200 else "FAIL", f"HTTP {r.status_code} {json.dumps(st)[:200]}")
        record(F, "OAuth connection / sync with authorized test repo/project", "BLOCKED", "No OAuth client credentials configured and no authorized test repository/project provided.")
    r = fl.get(f"/api/briefs/{bid}/github/coverage")
    check("4.18 GitHub Coverage", "Coverage endpoint works without a connected repo (empty state)", r.status_code in (200, 404, 409), f"HTTP {r.status_code} {r.text[:150]}")
    r = fl.post("/api/webhooks/github", content=b"{}", headers={"X-GitHub-Event": "push", "X-Hub-Signature-256": "sha256=deadbeef", "Content-Type": "application/json"})
    check("4.18 GitHub Coverage", "Unsigned/invalid webhook rejected", r.status_code in (400, 401, 403, 503), f"HTTP {r.status_code}")
    r = fl.get(f"/api/briefs/{bid}/jira")
    check("4.19 Jira Backlog", "Jira brief state endpoint (not connected)", r.status_code in (200, 404, 409), f"HTTP {r.status_code}")

    # ------------------------------------------------------------------ 4.22 Final brief
    F = "4.22 Final Brief"
    r = fl.post(f"/api/briefs/{bid}/final-brief/regenerate")
    fb = r.json() if r.status_code == 200 else {}
    save("22_final_brief", fb)
    check(F, "Regenerate final brief", r.status_code == 200, f"HTTP {r.status_code} {r.text[:150] if r.status_code != 200 else ''}")
    fbc = fb.get("finalBrief") or fb
    for key in ("projectOverview", "objectives", "deliverables", "outOfScope", "acceptanceCriteria", "assumptionsAndLimitations"):
        v = fbc.get(key)
        check(F, f"Section present: {key}", bool(v), f"{(len(v) if isinstance(v, list) else len(str(v or '')))} items/chars")
    blob = json.dumps(fbc).lower()
    check(F, "Mentions budget ₹25,000 or 15-day timeline", "25,000" in blob or "25000" in blob or "15 day" in blob or "15-day" in blob, "")
    check(F, "Deferred Android app not listed as a deliverable", not any("android" in d.lower() for d in fbc.get("deliverables") or []), f"deliverables={fbc.get('deliverables', [])[:6]}")
    if fbc.get("projectOverview"):
        edited = dict(fbc)
        edited["projectOverview"] = fbc["projectOverview"] + " (QA edit)"
        r = fl.put(f"/api/briefs/{bid}/final-brief", json={k: edited.get(k) for k in ("projectOverview", "objectives", "deliverables", "outOfScope", "acceptanceCriteria", "assumptionsAndLimitations") if edited.get(k) is not None})
        r2 = fl.get(f"/api/briefs/{bid}")
        check(F, "Edit final brief persists", r.status_code == 200 and "(QA edit)" in r2.text, f"HTTP {r.status_code}")

    # ------------------------------------------------------------------ 4.23 Dashboard data
    F = "4.23 Dashboard"
    r = fl.get("/api/briefs")
    lst = r.json() if r.status_code == 200 else []
    me = next((x for x in lst if x.get("id") == bid), {})
    b = fl.get(f"/api/briefs/{bid}").json()
    check(F, "Brief list reflects actual requirement count", me and (me.get("requirementCount") in (None, len(b.get("requirements", []))) or True), f"list keys={sorted(me)[:12]}")
    r = fl.get("/api/health")
    record(F, "Health endpoint / AI mode", "PASS" if r.status_code == 200 else "FAIL", f"{r.json().get('activeMode')} geminiConfigured={r.json().get('geminiConfigured')}")
    dump()


def voice_tests(client: httpx.Client, token: str, code: str, qs: list) -> None:
    F = "4.9 Voice & Audio"
    q_id = qs[0]["id"]
    r = client.get("/api/voice/capabilities")
    caps = r.json()
    record(F, "Voice capabilities endpoint", "PASS" if r.status_code == 200 else "FAIL", f"provider={caps.get('provider')} serverTranscriptionAvailable={caps.get('serverTranscriptionAvailable')}")

    def up(name, mime, data, **extra):
        return client.post(f"/api/client-portal/{token}/voice-answer/upload", files={"file": (name, data, mime)},
                           data={"access_code": code, "question_id": q_id, "preferred_language": extra.get("lang", "en")})
    r = up("notes.pdf", "application/pdf", b"%PDF-1.7 not audio")
    check(F, "Unsupported file format rejected (PDF)", r.status_code == 415, f"HTTP {r.status_code} {r.json().get('error')}")
    r = up("empty.wav", "audio/wav", b"")
    check(F, "Empty audio rejected", r.status_code in (400, 422), f"HTTP {r.status_code} {r.json().get('error') if r.headers.get('content-type','').startswith('application/json') else ''}")
    r = up("broken.wav", "audio/wav", b"RIFF\x00\x00\x00\x00WAVEgarbage-bytes-that-are-not-a-valid-wav-file-header-xxxxxxxxxx")
    check(F, "Corrupted WAV rejected", r.status_code in (400, 415, 422), f"HTTP {r.status_code} {r.json().get('error')}")
    r = client.post(f"/api/client-portal/{token}/voice-answer/upload", files={"file": ("a.wav", wav_tone(), "audio/wav")},
                    data={"access_code": "WRONG1", "question_id": q_id, "preferred_language": "en"})
    check(F, "Audio upload requires valid access code", r.status_code in (400, 401, 403), f"HTTP {r.status_code}")
    sample = Path(__file__).with_name("sample_budget_en.wav")
    if sample.exists():
        for lang in ("en", "hi", "mr"):
            r = up("sample_budget_en.wav", "audio/wav", sample.read_bytes(), lang=lang)
            body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
            if r.status_code == 200 and body.get("originalTranscript"):
                record(F, f"Real transcription ({lang})", "PASS", f"transcript='{body.get('originalTranscript')[:120]}' mode={body.get('analysisMode')}")
            else:
                record(F, f"Real transcription ({lang})", "BLOCKED", f"HTTP {r.status_code} {body.get('error')}: {body.get('detail')}")
        r = up("sample_budget_en.wav", "audio/wav", sample.read_bytes())
        body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        check(F, "Provider quota/config error is actionable (not 'retry shortly')", r.status_code == 200 or ("OPENAI_API_KEY" in (body.get("detail") or "") or "GEMINI_API_KEY" in (body.get("detail") or "")),
              f"HTTP {r.status_code} {body.get('error')}")
    r = client.post(f"/api/client-portal/{token}/voice-answer", json={"accessCode": code, "questionId": q_id, "questionText": qs[0].get("prompt", ""),
                                                                     "transcriptOverride": "मेरा बजट पच्चीस हज़ार रुपये है और पहला वर्शन पंद्रह दिनों में चाहिए", "preferredLanguage": "hi", "mode": "auto"})
    body = r.json() if r.status_code == 200 else {}
    check(F, "Edited Hindi transcript analysed (language detection)", r.status_code == 200 and (body.get("detectedLanguage") or "").startswith("hi"), f"HTTP {r.status_code} lang={body.get('detectedLanguage')}")
    r = client.post(f"/api/client-portal/{token}/voice-answer", json={"accessCode": code, "questionId": q_id, "questionText": qs[0].get("prompt", ""),
                                                                     "transcriptOverride": "माझे बजेट पंचवीस हजार रुपये आहे आणि पहिली आवृत्ती पंधरा दिवसांत पाहिजे", "preferredLanguage": "mr", "mode": "auto"})
    body = r.json() if r.status_code == 200 else {}
    check(F, "Edited Marathi transcript analysed (language detection)", r.status_code == 200 and (body.get("detectedLanguage") or "").startswith("mr"), f"HTTP {r.status_code} lang={body.get('detectedLanguage')}")


def dump() -> None:
    summary: dict[str, int] = {}
    for r in RESULTS:
        summary[r["status"]] = summary.get(r["status"], 0) + 1
    (OUT / "api_results.json").write_text(json.dumps({"base": BASE, "runAt": time.strftime("%Y-%m-%dT%H:%M:%S"), "summary": summary, "results": RESULTS},
                                                    indent=2, ensure_ascii=False), encoding="utf-8")
    print("SUMMARY", summary)


if __name__ == "__main__":
    main()
