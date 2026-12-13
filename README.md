# BriefReady — Clarity Before Code

**BriefReady** is an AI-powered Project Clarification, Agreement, Execution & Scope Intelligence SaaS platform. It converts vague client project ideas into clear, verifiable, mutually approved, and traceable software requirements—connecting what the client requested, what both parties agreed upon, and what developers actually build in GitHub and Jira.

---

## Core Lifecycle & Capabilities

1. **AI Requirement Extraction & Hallucination Prevention** (`evidence_service.py`, `extraction_service.py`):
   - Extracts `confirmed`, `unclear`, and `missing` requirements with stable `BR-XXX` IDs (`BR-001`, `BR-002`, ...).
   - Verifies verbatim quote presence and semantic alignment; detects fabricated specifics (payment gateways, tech stacks, budgets, deadlines) and downgrades unsupported `confirmed` claims automatically.
   - Separates client facts from AI suggestions and fences untrusted prompts (`<<<UNTRUSTED_CLIENT_TEXT>>>`).

2. **Contradiction & Feasibility Checker** (`/app/feasibility`, `feasibility_service.py`):
   - Combines Python deterministic rules (budget vs estimated build hours, deadline vs minimum engineering days, offline vs continuous live sync, payment dependency gaps) with optional Gemini contextual contradiction analysis.
   - Never assumes budgets or deadlines when unstated.
   - Classifies conflicts (`BUDGET_CONFLICT`, `DEADLINE_CONFLICT`, `REQUIREMENT_CONFLICT`, `TECHNICAL_CONFLICT`, `DEPENDENCY_CONFLICT`, `PERFORMANCE_CONFLICT`), renders an interactive conflict graph, and offers 2–3 actionable MVP trade-off options.

3. **Ambiguity Cost Meter** (`/app/ambiguity-cost`, `ambiguity_service.py`):
   - Quantifies each unresolved requirement into missing detail explanations and best-case vs worst-case additional engineering hours multiplied by the freelancer's configurable hourly rate (`hourlyRate` + `currencyCode`).
   - Preserves before-and-after estimate history across Vague-Word and Clarity Loop clarifications, clearly distinguishing risk exposure from confirmed budget.

4. **Vague-Word Decoder** (`/app/vague-decoder`, `vague_word_service.py`):
   - Detects subjective wording (`modern design`, `fast checkout`, `secure`, `simple`, `scalable`) while skipping already-specific measurable targets (e.g., `under 2.5 seconds`).
   - Generates 3 measurable interpretation choices, custom answers, and follow-up requests; approved answers traceably update linked requirements and the Evidence Ledger.

5. **Verifiable Digital Agreement Record & Auto-Acceptance Tests** (`/app/agreements`, `agreement_service.py`):
   - Freezes canonical brief snapshots (`approved_brief_versions`) with a deterministic SHA-256 digital fingerprint (`hashlib.sha256`), dual freelancer + invited client approval records, and hash integrity verification (explicitly noted as data tamper verification, not statutory legal notarization).
   - Generates Given / When / Then acceptance criteria (`acceptance_tests`) linked to `BR-XXX` requirements, flagging unclear items for clarification instead of inventing behavior.

6. **Scope Creep Radar** (`/app/scope-creep`, `scope_creep_service.py`):
   - Compares new incoming requests, client messages, or unlinked Jira/GitHub tasks against the approved brief as `IN_SCOPE`, `OUT_OF_SCOPE`, or `AMBIGUOUS`.
   - Cites matching requirement IDs and evidence when covered, or generates structured Change Requests (hours, cost, deadline impact, risks) that create a new agreement version upon approval while preserving prior approved versions intact.

7. **GitHub Integration & Requirement Coverage Tracker** (`/app/github`, `github_service.py`):
   - GitHub OAuth 2.0 with CSRF state validation and Fernet-encrypted token storage at rest.
   - Maps authorized repositories per project and idempotently pushes confirmed `BR-XXX` requirements as GitHub Issues.
   - Syncs commits/PRs and ingests signature-verified (`X-Hub-Signature-256`), idempotent webhooks supporting references like `Closes BR-001`, flagging unlinked work as potential out-of-scope changes (without claiming merged PRs prove functional verification).

8. **Google Calendar/Meet + Live Meeting Copilot** (`/app/meetings`, `google_calendar_service.py`, `meeting_copilot_service.py`):
   - Real Google OAuth 2.0 + Calendar API v3 (`conferenceDataVersion=1`, `conferenceData.createRequest`) event scheduling, rescheduling, cancellation, and client portal Meet links—never fabricating Meet URLs or simulating connection state.
   - Requires explicit participant consent (`consentObtained=True`) before processing authorized transcripts, imported notes, or audio (`OPENAI_API_KEY` Whisper or Gemini audio, discarding raw audio bytes cleanly).
   - Extracts timestamped, speaker-attributed, verbatim-quoted suggestions (`mentioned`/`suggested`/`discussed`/`agreed`/`unclear`), compares against Clarity Loop questions, and updates requirements/Evidence Ledger/Scope proposals only after freelancer review.

9. **Jira Integration — Brief to Backlog** (`/app/jira`, `jira_service.py`):
   - Jira Cloud OAuth 2.0 (3LO) with encrypted access/refresh token storage, accessible-site project selection, and idempotent Epic + Story conversion carrying `BR-XXX`, original evidence, acceptance tests, and ambiguity hour suggestions.
   - Webhook handler (`POST /api/webhooks/jira`) flags unlinked Jira tasks cleanly in Scope Creep Radar.

10. **Persistent Client Memory Across Projects** (`/app/client-memory`, `memory_service.py`):
    - Stores per-freelancer client identities and review-gated preferences (`suggested` -> `confirmed`), detecting new-project overrides (e.g., general `React` vs project-specific `Vue`) without overwriting long-term memory.

---

## Project Structure

- `backend/` — FastAPI, SQLAlchemy 2.0, SQLite (`briefready.db`), Pydantic v2, Google Gemini (`google-genai`), `httpx`, `cryptography` (Fernet), Pytest suite (`tests/`).
- `frontend/` — React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router v7, Recharts, Framer Motion, Lucide React.

---

## Setup & Installation

### 1. Configure Environment Variables

```powershell
cd backend
copy .env.example .env
```

Fill in `backend/.env` as needed:
- `GEMINI_API_KEY`: Optional Google Gemini API key (leave placeholder/empty for deterministic Demo Mode).
- `OAUTH_TOKEN_ENCRYPTION_KEY`: Generate a Fernet key:
  ```powershell
  python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
  ```
- **Google Calendar + Meet OAuth**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (`http://127.0.0.1:8000/api/integrations/google/callback`).
  - In Google Cloud Console, enable **Google Calendar API**, configure OAuth consent screen (`calendar.events`, `userinfo.email`), add test users if in Testing mode, and check the Calendar Events box on consent.
- **GitHub OAuth + Webhooks**: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL` (`http://127.0.0.1:8000/api/integrations/github/callback`), `GITHUB_WEBHOOK_SECRET`.
- **Jira Cloud OAuth 2.0 (3LO)**: `JIRA_CLIENT_ID`, `JIRA_CLIENT_SECRET`, `JIRA_CALLBACK_URL` (`http://127.0.0.1:8000/api/integrations/jira/callback`), `JIRA_WEBHOOK_SECRET`.
- **Optional Whisper Audio Transcription**: `OPENAI_API_KEY` (falls back to Gemini audio or text transcript upload if omitted).

### 2. Backend Setup & Database Migrations

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

> **Database Migrations**: On startup, `init_db()` creates any newly added tables and applies idempotent, additive `ALTER TABLE` column migrations plus `BR-XXX` requirement code backfills on existing SQLite databases without erasing existing user data. Back up the database before the first start on a new version.

> **Behind a reverse proxy** (any hosted deployment): rate limits and audit logs use the connection's client address and never trust a client-sent `X-Forwarded-For`. Start uvicorn with `--proxy-headers --forwarded-allow-ips="<your proxy's IP>"` (or `FORWARDED_ALLOW_IPS`) so each user is limited separately instead of sharing the proxy's address.

> **Tests** (`venv\Scripts\python.exe -m pytest -q tests`) never use the configured database: `tests/conftest.py` points app startup at a throwaway SQLite file.

### 3. Frontend Setup

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` (Vite proxies `/api/*` directly to `http://127.0.0.1:8000`).

---

## Key API Endpoints

- **Feasibility & Conflicts**: `GET/POST /api/briefs/{id}/feasibility`, `POST /api/briefs/{id}/feasibility/conflicts/{cid}/tradeoff`
- **Ambiguity Cost Meter**: `GET /api/briefs/{id}/ambiguity`, `POST /api/briefs/{id}/ambiguity/recalculate`
- **Vague-Word Decoder**: `GET /api/briefs/{id}/vague-terms`, `POST /api/briefs/{id}/vague-terms/scan`, `POST /api/briefs/{id}/vague-terms/{tid}/resolve`
- **Agreements & Acceptance Tests**: `GET/POST /api/briefs/{id}/agreements`, `POST /api/briefs/{id}/agreements/approve`, `GET /api/briefs/{id}/agreements/{vid}/verify`, `POST /api/client-portal/{token}/agreement/approve`, `GET/POST /api/briefs/{id}/acceptance-tests`
- **Scope Creep Radar**: `GET /api/briefs/{id}/scope-creep`, `POST /api/briefs/{id}/scope-creep/analyze`, `POST /api/briefs/{id}/scope-creep/{cid}/decide`
- **GitHub Integration**: `/api/integrations/github/*`, `POST /api/briefs/{id}/github/repository|push-issues|sync`, `GET /api/briefs/{id}/github/coverage`, `POST /api/webhooks/github`
- **Meetings & Live Copilot**: `/api/integrations/google/*`, `/api/briefs/{id}/meetings/*`, `GET/POST /api/briefs/{id}/meetings/{mid}/copilot/*`
- **Jira Integration**: `/api/integrations/jira/*`, `POST /api/briefs/{id}/jira/project|push-backlog`, `GET /api/briefs/{id}/jira`, `POST /api/webhooks/jira`

---

## Running Tests & Verification

```powershell
# Backend full suite
cd backend
python -m pytest -v

# Frontend production build & linter
cd frontend
npm run build
npm run lint
```

---

## Security & Known Limitations

- **External Credentials**: Live Gemini, Google Calendar/Meet, GitHub, and Jira Cloud API calls require valid credentials in `backend/.env`. Automated test suites use mocked HTTP responses for external OAuth/REST providers so all flows are tested deterministically without leaking secrets.
- **Meeting Audio**: Google Calendar API scheduling does not stream live Google Meet audio; Meeting Copilot requires explicit participant consent and processes uploaded/imported transcripts or authorized audio files (discarding raw audio immediately after transcription).
- **Digital Agreement Record**: SHA-256 fingerprints verify document data integrity and detect unauthorized edits; they do not replace statutory legal notarization.
