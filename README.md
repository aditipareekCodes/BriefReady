<div align="center">

# 🚀 BriefReady

### Clarity Before Code.

**AI-Powered Requirement Intelligence, Scope Governance & Development Traceability**

*Transform vague client conversations into clear, evidence-backed, actionable software requirements.*

[![Live Application](https://img.shields.io/badge/Live-Application-6554C0?style=for-the-badge&logo=vercel)](https://brief-ready-sand.vercel.app)
[![Demo Video](https://img.shields.io/badge/Watch-Demo-red?style=for-the-badge&logo=youtube)](https://youtu.be/pmLdO1dK_KI)
[![GitHub](https://img.shields.io/badge/Source-Code-181717?style=for-the-badge&logo=github)](https://github.com/aditipareekCodes/BriefReady)

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Google_Gemini-4285F4)
![SQLite](https://img.shields.io/badge/Database-SQLite-003B57?logo=sqlite)
![Vercel](https://img.shields.io/badge/Frontend-Vercel-black?logo=vercel)
![Render](https://img.shields.io/badge/Backend-Render-46E3B7?logo=render)

**CodeAstra India 2026 | Team TechNova**

</div>

---

## 📌 Table of Contents

- [Project Overview](#-project-overview)
- [Problem Statement](#-problem-statement)
- [Our Solution](#-our-solution)
- [Flagship Innovations](#-flagship-innovations)
- [Complete Feature Showcase](#-complete-feature-showcase)
- [Real-World Use Case](#-real-world-use-case)
- [System Architecture](#-system-architecture)
- [Application Workflow](#-application-workflow)
- [Competitive Advantage](#-competitive-advantage)
- [Technology Stack](#-technology-stack)
- [Repository Structure](#-repository-structure)
- [Installation and Setup](#-installation-and-setup)
- [API Documentation](#-api-documentation)
- [Testing and Quality Assurance](#-testing-and-quality-assurance)
- [Security and Privacy](#-security-and-privacy)
- [Known Limitations](#-known-limitations)
- [Future Roadmap](#-future-roadmap)
- [Team TechNova](#-team-technova)

---

## 🌐 Project Overview

BriefReady is an AI-powered project clarification and scope intelligence platform designed for freelancers, software agencies, clients, and development teams.

Traditional project management tools organize tasks after requirements have been defined. BriefReady addresses the critical problem that occurs before development begins:

**What exactly are we building, why are we building it, and has everyone agreed?**

BriefReady establishes a traceable connection between:

- What the client originally requested.
- What the AI extracted from the conversation.
- What both parties clarified and approved.
- What developers are implementing.
- What changes are introduced during execution.

Instead of functioning as another task manager, BriefReady acts as a requirement intelligence and scope governance layer across the software development lifecycle.

### Explore BriefReady

| Resource | Link |
|---|---|
| Live Application | [Launch BriefReady](https://brief-ready-sand.vercel.app) |
| Product Demonstration | [Watch Demo](https://youtu.be/pmLdO1dK_KI) |
| Source Code | [GitHub Repository](https://github.com/aditipareekCodes/BriefReady) |
| Privacy Policy | [View Privacy Policy](https://brief-ready-sand.vercel.app/privacy.html) |
| QA Documentation | [Testing Reports](./qa/) |

---

## 🎯 Problem Statement

Software projects frequently begin with incomplete conversations, subjective expectations, unrealistic deadlines, and undocumented assumptions.

A client may request:

> "I want a modern, fast and secure e-commerce website with all important features. It should be ready as soon as possible."

Although this sounds like a requirement, it leaves critical questions unanswered:

- What does "modern" mean?
- How fast should the website load?
- Which payment methods are required?
- What is the approved budget?
- What is included in the first release?
- How will additional requests affect the original agreement?

These ambiguities create significant operational challenges.

| Challenge | Business Impact |
|---|---|
| Unclear requirements | Incorrect implementation and rework |
| Subjective expectations | Client dissatisfaction |
| Unrealistic deadlines | Delivery delays |
| Missing dependencies | Development blockers |
| Uncontrolled scope changes | Unpaid additional work |
| Disconnected development tasks | Poor requirement traceability |
| Undocumented meetings | Lost decisions and commitments |
| AI-generated assumptions | Incorrect project specifications |

The fundamental problem is not a lack of development tools.

**It is a lack of clarity, evidence, accountability, and shared understanding before and during development.**

---

## 💡 Our Solution

BriefReady introduces an intelligent clarification-to-execution workflow that converts unstructured project conversations into structured, evidence-backed requirements.

The platform combines:

- AI-powered requirement extraction.
- Evidence-based hallucination prevention.
- Requirement clarification and client collaboration.
- Budget and feasibility intelligence.
- Mutual scope baseline approval.
- Continuous scope monitoring.
- Development traceability through external integrations.
- Consent-based meeting intelligence.

### Our Design Philosophy

> AI should assist decisions, not silently make commitments on behalf of users.

Every important AI-generated suggestion remains reviewable. Unsupported assumptions are identified instead of being automatically accepted as client requirements.

```mermaid
flowchart LR
    A[Client Conversation] --> B[AI Requirement Extraction]
    B --> C[Evidence Verification]
    C --> D[Clarification]
    D --> E[Feasibility Analysis]
    E --> F[Approved Scope]
    F --> G[Development Execution]
    G --> H[Continuous Scope Monitoring]
    H --> D
```

---

## 🏆 Flagship Innovations

### 01. GitHub Requirement Coverage Tracker

**Connecting business requirements with actual engineering activity.**

Traditional GitHub workflows track issues, commits, and pull requests, but these activities do not automatically establish whether the original client requirements are being addressed.

BriefReady introduces requirement-level development traceability.

#### Key capabilities

- Stable requirement identifiers such as `BR-001`.
- GitHub OAuth-based repository authorization.
- Project-specific repository mapping.
- Conversion of approved requirements into GitHub Issues.
- Requirement-to-issue, commit, and pull request mapping.
- Requirement coverage visualization.
- Identification of unmapped requirements.
- Detection of potentially unlinked development work.
- Signature-verified webhook processing.
- Duplicate-safe synchronization.

```mermaid
flowchart TD
    A[Approved Requirement BR-001] --> B[GitHub Issue]
    B --> C[Developer Implementation]
    C --> D[Commit or Pull Request]
    D --> E[Requirement Coverage Tracker]
    E --> F[Coverage Dashboard]
    E --> G[Unmapped Work Detection]
    G --> H[Scope Creep Radar]
```

#### Why it matters

A project manager can understand which approved requirements have linked engineering activity and which still need attention.

BriefReady distinguishes development traceability from functional verification. A merged pull request alone does not prove that a requirement has been successfully implemented.

---

### 02. Intelligent Scope Creep Radar

**Detect scope expansion before it becomes expensive rework.**

Scope creep occurs when additional requests enter a project without proper evaluation of their cost, effort, or delivery impact.

BriefReady evaluates incoming requests against an approved scope baseline.

#### Intelligent classification

| Classification | Meaning |
|---|---|
| IN_SCOPE | Request is covered by the approved baseline |
| OUT_OF_SCOPE | Request introduces work outside the approved baseline |
| AMBIGUOUS | Additional clarification is required |

#### Key capabilities

- Comparison against approved requirements.
- Evidence-backed classification.
- Matching requirement identifiers.
- Identification of potentially unauthorized scope changes.
- Structured change proposals.
- Additional effort estimation.
- Cost and timeline impact when sufficient estimates are available.
- Client clarification requests.
- Human-reviewed scope decisions.
- Preservation of previous analysis history.

```mermaid
flowchart TD
    A[New Client Request] --> B[Compare Against Approved Scope]
    B --> C{Classification}
    C -->|In Scope| D[Link Existing Requirement]
    C -->|Out of Scope| E[Prepare Change Proposal]
    C -->|Ambiguous| F[Request Clarification]
    F --> B
    E --> G[Review Cost and Timeline Impact]
    G --> H[Human Approval Decision]
```

#### Why it matters

Freelancers and agencies can evaluate new work transparently before committing additional development time.

The system never automatically approves a scope expansion on behalf of the client or freelancer.

---

### 03. Live Meeting Copilot

**Turning project discussions into structured, reviewable intelligence.**

Important requirements are often discussed during meetings but never documented correctly.

BriefReady provides a meeting intelligence workflow that connects project discussions with existing requirements.

#### Key capabilities

- Google Calendar integration.
- Google Meet scheduling and meeting links.
- Meeting transcript import workflow.
- Manual transcript and recording upload.
- Consent-based microphone capture.
- Multilingual meeting analysis support.
- Speaker and timestamp attribution when available.
- Extraction of requirements and decisions.
- Identification of dependencies and risks.
- Detection of unresolved questions.
- Comparison with existing project requirements.
- Reviewable clarification and scope suggestions.

```mermaid
flowchart TD
    A[Project Meeting] --> B[Participant Consent]
    B --> C[Authorized Transcript or Audio]
    C --> D[Meeting Intelligence Engine]
    D --> E[Requirements]
    D --> F[Decisions and Action Items]
    D --> G[Risks and Dependencies]
    D --> H[Potential Scope Changes]
    E --> I[Freelancer Review]
    F --> I
    G --> I
    H --> I
    I --> J[Project Knowledge Base]
```

#### Why it matters

Project knowledge is no longer limited to manually written meeting notes.

Meeting outputs become actionable suggestions that can be reviewed and connected to the project.

**Privacy-first approach:** BriefReady requires consent before processing meeting content and does not claim to automatically capture every participant's Google Meet audio.

Google Meet transcript import requires appropriate account eligibility, available transcripts, and authorized API permissions.

---

## ✨ Complete Feature Showcase

### Requirement Intelligence

| Feature | Description |
|---|---|
| AI Requirement Extraction | Converts unstructured client input into structured requirements |
| Requirement Classification | Categorizes requirements as Confirmed, Unclear, or Missing |
| Stable Requirement IDs | Maintains traceable BR-XXX identifiers |
| Evidence Ledger | Connects requirements to supporting client statements |
| Hallucination Prevention | Detects unsupported AI-generated specifics |
| Contradiction Detection | Identifies conflicting project expectations |
| Feasibility Checker | Evaluates technical, budget, and deadline conflicts |
| Vague-Word Decoder | Converts subjective language into measurable choices |
| Ambiguity Cost Meter | Estimates potential effort and financial exposure |
| Project Readiness | Evaluates requirement clarity before development |

### Client Collaboration

| Feature | Description |
|---|---|
| Client Invitation | Invites clients into the clarification workflow |
| Client Questionnaire | Collects missing project information |
| Clarity Loop | Supports iterative clarification |
| Open Decisions | Highlights unresolved project decisions |
| Scope Priorities | Organizes requirements by importance |
| Scope Negotiation | Supports discussion of project boundaries |
| Client Memory | Preserves reviewed client preferences across projects |
| Mutual Scope Baseline | Establishes a reference for future scope evaluation |

### Execution and Governance

| Feature | Description |
|---|---|
| GitHub Coverage Tracker | Links approved requirements with engineering activity |
| Jira Backlog Integration | Converts structured requirements into development work items |
| Scope Creep Radar | Identifies potential changes outside the approved baseline |
| Change Impact Analysis | Estimates additional effort and cost where supported |
| Meeting Scheduling | Supports Calendar events and Google Meet links |
| Meeting Copilot | Extracts reviewable intelligence from authorized meeting content |
| Final Project Brief | Consolidates clarified project information |

### Accessibility and User Experience

- English, Hindi, and Marathi language support.
- Voice interaction and transcript-based workflows.
- Responsive workspace interface.
- Interactive dashboards and visual analytics.
- Project-specific navigation.
- Guided product tour.
- Authentication and profile management.
- Password recovery workflow.
- Configurable currency and hourly rates.

External integrations and voice features require appropriate provider configuration. See the known limitations section for deployment dependencies.

---

## 🛡️ Evidence-Based AI Intelligence

A major differentiator of BriefReady is its approach to trustworthy requirement extraction.

Instead of accepting every AI-generated statement as a confirmed requirement, BriefReady evaluates the supporting evidence.

```mermaid
flowchart TD
    A[Original Client Message] --> B[AI Extraction]
    B --> C[Evidence Validation]
    C --> D{Supported by Client Evidence?}
    D -->|Yes| E[Confirmed Requirement]
    D -->|No| F[Unclear or Missing Requirement]
    F --> G[Clarification Question]
    G --> H[Client Response]
    H --> C
```

### Hallucination prevention mechanisms

- Verbatim evidence quote validation.
- Semantic alignment checks.
- Detection of unsupported technology choices.
- Detection of invented budgets and deadlines.
- Separation of client facts from AI suggestions.
- Untrusted client input fencing.
- Automatic downgrading of unsupported confirmed claims.
- Human review for consequential decisions.

This approach reduces the risk of transforming an AI assumption into an unintended project commitment.

---

## 💰 Ambiguity Cost Intelligence

BriefReady makes unclear requirements financially understandable.

For each unresolved requirement, the system estimates a potential additional engineering effort range.

**Estimated ambiguity exposure:**

    Additional Engineering Hours × Hourly Rate

### Illustrative example

| Unclear Requirement | Potential Additional Effort |
|---|---:|
| Payment gateway selection | 4–8 hours |
| Delivery tracking behavior | 6–12 hours |
| Mobile responsiveness expectations | 3–6 hours |
| Total | 13–26 hours |

At an illustrative hourly rate of ₹800:

- Minimum estimated exposure: ₹10,400
- Maximum estimated exposure: ₹20,800

These figures represent potential risk exposure, not a confirmed invoice or guaranteed development cost.

By resolving ambiguity before implementation, teams can make better-informed budget and delivery decisions.

---

## 🛒 Real-World Use Case

### Scenario: BloomCart — Online Flower and Gift Store

A freelancer receives the following client request:

> "Build a beautiful flower delivery website with online payments, fast delivery, and a modern design. I need it within 15 days and my budget is ₹25,000."

### Step 1 — Requirement Extraction

BriefReady identifies:

| Requirement ID | Requirement | Status |
|---|---|---|
| BR-001 | Online flower catalog | Confirmed |
| BR-002 | Online payment support | Confirmed |
| BR-003 | Fast delivery | Unclear |
| BR-004 | Modern design | Unclear |
| BR-005 | Delivery coverage area | Missing |

### Step 2 — Clarification

The client answers structured questions:

- Delivery locations: Thane and Mulund.
- Payment methods: UPI, cards, and COD.
- Same-day delivery cutoff: 2 PM.
- Design preference: pastel colors.
- Native mobile application: future phase.

### Step 3 — Feasibility and Scope Approval

The freelancer reviews the budget, dependencies, and timeline before establishing the approved project baseline.

### Step 4 — Development Traceability

Approved requirements can be mapped to GitHub Issues or Jira work items.

### Step 5 — Scope Creep Detection

During development, the client requests:

> "Can we also add an Android application and a loyalty rewards system?"

BriefReady identifies these as potential out-of-scope additions and prepares them for impact evaluation and human review.

### Step 6 — Meeting Intelligence

A follow-up meeting is documented through the Meeting Copilot workflow. New decisions and unresolved questions are extracted for review.

### Expected outcome

- Clearer project expectations.
- Better visibility into development coverage.
- Reduced risk of undocumented commitments.
- Transparent evaluation of additional work.
- A traceable project knowledge base.

This is an illustrative workflow demonstrating the intended product experience.

---

## 🏗️ System Architecture

BriefReady uses a modular full-stack architecture that separates presentation, business logic, AI intelligence, persistence, and external integrations.

```mermaid
flowchart TB
    subgraph Users
        U1[Freelancer]
        U2[Client]
        U3[Development Team]
    end

    subgraph Frontend["Frontend - Vercel"]
        F1[React and TypeScript]
        F2[Workspace and Client Portal]
        F3[Dashboards and Analytics]
        F4[Multilingual Interface]
    end

    subgraph Backend["Backend - Render"]
        B1[FastAPI REST API]
        B2[Authentication and Validation]
        B3[Requirement Intelligence]
        B4[Feasibility and Ambiguity Engine]
        B5[Scope Governance Engine]
        B6[Meeting Copilot]
        B7[Integration Services]
    end

    subgraph Intelligence["AI Layer"]
        A1[Google Gemini]
        A2[Optional Audio Transcription]
        A3[Deterministic Validation Rules]
        A4[Evidence Verification]
    end

    subgraph Persistence["Data Layer"]
        D1[(SQLite Database)]
        D2[SQLAlchemy ORM]
        D3[Encrypted OAuth Tokens]
    end

    subgraph External["External Services"]
        E1[GitHub API]
        E2[Jira Cloud API]
        E3[Google Calendar API]
        E4[Google Meet API]
        E5[SMTP Email]
    end

    U1 --> F1
    U2 --> F2
    U3 --> F1
    F1 --> B1
    F2 --> B1
    F3 --> B1
    F4 --> B1

    B1 --> B2
    B1 --> B3
    B1 --> B4
    B1 --> B5
    B1 --> B6
    B1 --> B7

    B3 --> A1
    B3 --> A4
    B4 --> A3
    B5 --> A1
    B6 --> A2

    B1 --> D2
    D2 --> D1
    B7 --> D3

    B7 --> E1
    B7 --> E2
    B7 --> E3
    B7 --> E4
    B7 --> E5
```

### Architectural Principles

- Separation of concerns.
- Modular backend services.
- REST-based communication.
- Evidence-first AI processing.
- Human-in-the-loop governance.
- Provider-specific integration services.
- Encrypted external account tokens.
- Graceful handling of unavailable external services.
- Deterministic demo workflows for reproducibility.

---

## 🔄 Application Workflow

```mermaid
flowchart TD
    A[Create Project] --> B[Enter Client Requirements]
    B --> C[AI Extraction and Evidence Validation]
    C --> D[Confirmed Unclear Missing Classification]
    D --> E[Feasibility and Contradiction Analysis]
    E --> F[Vague Word and Ambiguity Analysis]
    F --> G[Client Questionnaire]
    G --> H[Clarification Loop]
    H --> I{Requirements Sufficiently Clear?}
    I -->|No| G
    I -->|Yes| J[Review and Approve Scope Baseline]
    J --> K[Generate Project Brief]
    K --> L[GitHub and Jira Integration]
    L --> M[Development Coverage Tracking]
    M --> N[Continuous Scope Monitoring]
    N --> O[Meeting Intelligence]
    O --> P{New Requirement or Change?}
    P -->|Yes| Q[Evaluate Scope and Impact]
    Q --> H
    P -->|No| M
```

BriefReady supports continuous clarification rather than treating requirements as a one-time document.

---

## ⚡ Competitive Advantage

BriefReady is designed to complement existing development tools rather than replace them.

| Capability | Conventional Task Managers | Standalone AI Assistants | BriefReady |
|---|---|---|---|
| Task organization | Strong | Limited | Supported through integrations |
| Requirement extraction | Often manual | Supported | Structured |
| Evidence-backed requirements | Usually manual | Variable | Core workflow |
| Ambiguity cost estimation | Usually manual | Ad hoc | Dedicated engine |
| Vague-language clarification | Usually manual | Supported conversationally | Structured choices |
| Requirement feasibility analysis | Often manual | Ad hoc | Dedicated engine |
| Client clarification workflow | Configurable | Limited | Integrated |
| Approved scope comparison | Often configurable | Context-dependent | Dedicated radar |
| Requirement-to-code traceability | Tool-dependent | Limited | GitHub coverage workflow |
| Meeting-to-requirement intelligence | Tool-dependent | Supported in some products | Project-linked workflow |
| Persistent reviewed client preferences | Tool-dependent | Variable | Client Memory |

### What makes BriefReady different?

BriefReady brings requirement intelligence, client clarification, scope governance, meeting intelligence, and engineering traceability into a connected workflow.

Its focus is not simply generating more tasks.

**Its focus is ensuring teams understand and evaluate what they are building before committing development resources.**

---

## 🛠️ Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19 | Component-based user interface |
| Programming Language | TypeScript | Type-safe frontend development |
| Build Tool | Vite | Frontend development and production builds |
| Styling | Tailwind CSS v4 | Responsive UI design |
| Routing | React Router | Application navigation |
| Visualization | Recharts | Interactive analytics |
| Animation | Framer Motion | Interface transitions |
| Icons | Lucide React | Consistent interface icons |
| Backend | FastAPI | REST API services |
| Backend Language | Python | Business logic and AI services |
| ORM | SQLAlchemy 2.0 | Database interaction |
| Validation | Pydantic v2 | Request and response validation |
| Database | SQLite | Application persistence |
| AI | Google Gemini | Contextual requirement intelligence |
| Audio | OpenAI Whisper / Gemini | Optional audio transcription |
| HTTP Integration | HTTPX | External API communication |
| Encryption | Cryptography / Fernet | OAuth token encryption |
| Authentication | Application Auth and OAuth 2.0 | User and provider authorization |
| Testing | Pytest | Backend regression testing |
| Frontend Hosting | Vercel | Production frontend deployment |
| Backend Hosting | Render | Production backend deployment |
| Version Control | Git and GitHub | Collaborative development |

---

## 📂 Repository Structure

```text
BriefReady/
│
├── backend/
│   ├── app/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── config.py
│   │   └── main.py
│   ├── tests/
│   ├── requirements.txt
│   └── .env.example
│
├── frontend/
│   ├── public/
│   │   └── privacy.html
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── types/
│   │   ├── i18n/
│   │   └── config/
│   ├── scripts/
│   ├── package.json
│   └── index.html
│
├── qa/
│   ├── TEST_PLAN.md
│   ├── FEATURE_TEST_MATRIX.md
│   ├── BUG_REPORT.md
│   ├── TEST_RESULTS.json
│   └── FINAL_QA_REPORT.md
│
├── .gitignore
└── README.md
```

### Important Backend Services

| Service | Responsibility |
|---|---|
| `extraction_service.py` | Structured requirement extraction |
| `evidence_service.py` | Evidence validation |
| `feasibility_service.py` | Conflict and feasibility analysis |
| `ambiguity_service.py` | Ambiguity effort estimation |
| `vague_word_service.py` | Subjective requirement clarification |
| `scope_creep_service.py` | Scope comparison and change intelligence |
| `github_service.py` | GitHub integration and traceability |
| `jira_service.py` | Jira backlog integration |
| `google_calendar_service.py` | Calendar and meeting scheduling |
| `meeting_copilot_service.py` | Meeting intelligence |
| `memory_service.py` | Reviewed client preferences |

---

## ⚙️ Installation and Setup

### Prerequisites

- Python 3.11 or a compatible newer version.
- Node.js compatible with the project's Vite version.
- npm.
- Git.
- Optional API credentials for live AI and external integrations.

### Step 1 — Clone the Repository

```bash
git clone https://github.com/aditipareekCodes/BriefReady.git
cd BriefReady
```

### Step 2 — Backend Configuration

Open a terminal in the repository root.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Generate a Fernet encryption key:

```powershell
.\.venv\Scripts\python.exe -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Store the generated key securely in your local `.env` file.

### Step 3 — Environment Variables

Configure the following variables as required:

```env
# AI Configuration
GEMINI_API_KEY=
OPENAI_API_KEY=

# OAuth Token Encryption
OAUTH_TOKEN_ENCRYPTION_KEY=

# Frontend
FRONTEND_URL=http://localhost:5173
FRONTEND_APP_URL=http://localhost:5173

# GitHub Integration
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITHUB_CALLBACK_URL=http://127.0.0.1:8000/api/integrations/github/callback
GITHUB_WEBHOOK_SECRET=

# Google Calendar and Meet
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://127.0.0.1:8000/api/integrations/google/callback

# Jira Integration
JIRA_CLIENT_ID=
JIRA_CLIENT_SECRET=
JIRA_CALLBACK_URL=http://127.0.0.1:8000/api/integrations/jira/callback
JIRA_WEBHOOK_SECRET=

# Email Configuration
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=
SMTP_PASSWORD=
SMTP_FROM_EMAIL=
```

Never commit actual credentials or `.env` files to a public repository.

### Step 4 — Start Backend

From the `backend` directory:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Backend URL:

    http://127.0.0.1:8000

Interactive API documentation:

    http://127.0.0.1:8000/docs

The application initializes required database tables and applies supported additive migrations during startup.

### Step 5 — Start Frontend

Open a second terminal in the repository root.

```powershell
cd frontend
npm install
npm run dev
```

Open:

    http://localhost:5173

### Step 6 — Explore Demo Mode

BriefReady supports deterministic demonstration workflows when live AI credentials are unavailable.

This allows reviewers to explore core requirement clarification and governance functionality without requiring every external API credential.

---

## 🔌 External Integration Configuration

### GitHub

1. Create a GitHub OAuth application.
2. Configure the homepage and callback URL.
3. Add the client ID and secret to the backend environment.
4. Authorize GitHub from the BriefReady workspace.
5. Select an authorized repository.
6. Map approved requirements to development activity.

### Google Calendar and Google Meet

1. Create a Google Cloud project.
2. Enable Google Calendar API and Google Meet API.
3. Configure the OAuth consent screen.
4. Create a Web Application OAuth client.
5. Configure authorized origins and callback URLs.
6. Configure required scopes:

```text
https://www.googleapis.com/auth/userinfo.email
https://www.googleapis.com/auth/calendar.events
https://www.googleapis.com/auth/meetings.space.readonly
```

7. Add authorized test users when using Testing mode.
8. Complete applicable Google verification requirements for public access.

Google Meet transcript availability depends on the user's account eligibility, meeting permissions, and whether transcription was enabled.

### Jira Cloud

1. Create an Atlassian OAuth 2.0 integration.
2. Configure callback URLs and required permissions.
3. Add the integration credentials to the backend.
4. Authorize the appropriate Jira Cloud site.
5. Select the destination project.
6. Review and synchronize approved requirements.

---

## ☁️ Production Deployment

| Component | Production Service |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Source Control | GitHub |

### Production URLs

**Frontend**

    https://brief-ready-sand.vercel.app

**Backend**

    https://briefready-mqfc.onrender.com

### Production OAuth Callbacks

```text
GitHub:
https://briefready-mqfc.onrender.com/api/integrations/github/callback

Google:
https://briefready-mqfc.onrender.com/api/integrations/google/callback

Jira:
https://briefready-mqfc.onrender.com/api/integrations/jira/callback
```

Production environment variables must reference the deployed frontend and backend rather than localhost.

Sensitive credentials are configured through deployment environment settings and must never be exposed in frontend code.

---

## 📡 API Documentation

BriefReady exposes modular REST APIs for requirement intelligence, project collaboration, and external integrations.

| Method | Endpoint | Purpose |
|---|---|---|
| GET / POST | `/api/briefs/{id}/feasibility` | Feasibility analysis |
| POST | `/api/briefs/{id}/feasibility/conflicts/{cid}/tradeoff` | Evaluate trade-offs |
| GET | `/api/briefs/{id}/ambiguity` | Ambiguity estimates |
| POST | `/api/briefs/{id}/ambiguity/recalculate` | Recalculate exposure |
| GET | `/api/briefs/{id}/vague-terms` | Retrieve vague requirements |
| POST | `/api/briefs/{id}/vague-terms/scan` | Scan subjective language |
| POST | `/api/briefs/{id}/vague-terms/{tid}/resolve` | Resolve vague requirement |
| GET | `/api/briefs/{id}/scope-creep` | Scope analysis history |
| POST | `/api/briefs/{id}/scope-creep/analyze` | Analyze new requests |
| POST | `/api/briefs/{id}/scope-creep/{cid}/decide` | Review scope decision |
| GET | `/api/briefs/{id}/github/coverage` | Requirement coverage |
| POST | `/api/briefs/{id}/github/sync` | Synchronize GitHub activity |
| POST | `/api/webhooks/github` | Receive GitHub events |
| GET | `/api/briefs/{id}/jira` | Jira integration state |
| POST | `/api/briefs/{id}/jira/push-backlog` | Create backlog work items |
| POST | `/api/webhooks/jira` | Receive Jira events |

Additional meeting and OAuth endpoints are documented through the FastAPI OpenAPI interface.

Local interactive documentation:

    http://127.0.0.1:8000/docs

---

## 🧪 Testing and Quality Assurance

BriefReady follows a structured quality assurance process covering functionality, integration behavior, regression prevention, and deployment readiness.

### Testing Strategy

| Testing Category | Coverage Area |
|---|---|
| Unit Testing | Business logic and validation |
| API Testing | Request and response behavior |
| Integration Testing | External provider workflows |
| Regression Testing | Previously identified defects |
| UI Testing | Navigation and user interactions |
| Localization Testing | Multilingual interface behavior |
| Security Testing | Authorization and webhook validation |
| Concurrency Testing | Database access under simultaneous requests |
| Production Build Testing | TypeScript compilation and Vite builds |
| End-to-End Testing | Requirement clarification and governance workflows |

### Recorded QA Evidence

The documented QA cycle includes:

- 212 passing backend tests in a recorded full-suite run.
- 20 identified defects, with 15 recorded as fixed.
- 20 successful end-to-end walkthrough checks.
- 48 successful demo video validation checks.
- Targeted regression testing for scope baseline approval.
- INR and USD budget persistence validation.
- Database concurrency regression testing.
- Frontend TypeScript, lint, and production build checks.

These figures represent recorded QA snapshots, not a claim that every subsequent deployment has been independently retested.

External OAuth and API workflows are tested separately from mocked provider responses.

### QA Reports

| Document | Link |
|---|---|
| Final QA Report | [FINAL_QA_REPORT.md](./qa/FINAL_QA_REPORT.md) |
| Test Plan | [TEST_PLAN.md](./qa/TEST_PLAN.md) |
| Feature Test Matrix | [FEATURE_TEST_MATRIX.md](./qa/FEATURE_TEST_MATRIX.md) |
| Bug Report | [BUG_REPORT.md](./qa/BUG_REPORT.md) |
| Machine-readable Results | [TEST_RESULTS.json](./qa/TEST_RESULTS.json) |

### Run Backend Tests

From the backend directory:

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```

### Run Frontend Validation

From the frontend directory:

```bash
npm run build
npm run lint
```

Backend tests use isolated test databases to avoid modifying application data.

---

## 🔐 Security and Privacy

Security is treated as a core architectural concern because BriefReady handles project requirements, client information, meeting content, and connected external accounts.

### Implemented Security Mechanisms

- OAuth 2.0 authorization workflows.
- OAuth state validation.
- Fernet-encrypted external account tokens.
- Backend request validation.
- Environment-based credential management.
- GitHub webhook signature verification.
- Duplicate-safe webhook processing.
- Rate limiting.
- Consent-based meeting processing.
- Evidence validation and untrusted input fencing.
- Human review before consequential scope changes.

### Privacy Principles

- Access external account data only for authorized application functionality.
- Require consent before processing meeting content.
- Separate AI suggestions from approved client commitments.
- Avoid exposing sensitive credentials in the frontend.
- Provide users with information about connected account data handling.

Read our [Privacy Policy](https://brief-ready-sand.vercel.app/privacy.html).

---

## 🚧 Known Limitations

BriefReady is an actively developed hackathon product.

The following limitations are documented transparently:

- Live AI analysis requires valid provider credentials and available API quota.
- Google Calendar, Google Meet, GitHub, and Jira require successful provider authorization.
- Google Meet transcript import depends on account eligibility, available transcripts, and approved permissions.
- Public Google OAuth access may require completion of Google's verification process.
- Audio transcription depends on configured provider availability.
- Meeting Copilot does not automatically stream all participants' Google Meet audio.
- Email-based password recovery requires a correctly configured SMTP provider.
- Multilingual coverage continues to be refined.
- Effort and cost estimates are decision-support indicators, not guaranteed quotations.
- GitHub coverage indicates linked engineering activity rather than verified functional correctness.
- SQLite is appropriate for the current prototype; larger deployments would benefit from a production-grade database.
- Experimental agreement fingerprint and acceptance-test modules are retained in the codebase but are not presented as active production features.

External integration functionality is subject to provider configuration and live end-to-end verification.

---

## 📈 Round 3 Enhancements

Round 3 focused on extending BriefReady from requirement clarification into continuous project governance.

| Improvement | Product Value |
|---|---|
| GitHub Requirement Coverage Tracker | Connects requirements with engineering activity |
| Intelligent Scope Creep Radar | Evaluates additional requests against approved scope |
| Live Meeting Copilot | Converts meeting content into reviewable project intelligence |
| Mutual Scope Baseline | Establishes a reference for scope monitoring |
| Multilingual Interface | Improves accessibility |
| Voice Interaction | Supports alternative input methods |
| Currency-aware Budget Handling | Supports different project currencies |
| UI and UX Refinement | Improves navigation and workflow clarity |
| Regression and Concurrency Fixes | Improves application reliability |
| Privacy Policy | Documents connected account data handling |

The product's evolution maintains its central objective:

**Clarity before development, accountability during development, and transparency throughout the project lifecycle.**

---

## 🔮 Future Roadmap

### Phase 1 — Integration Reliability

- Complete public OAuth verification requirements.
- Expand real-provider integration testing.
- Improve meeting transcript import reliability.
- Strengthen multilingual coverage.
- Enhance production monitoring.

### Phase 2 — Enterprise Readiness

- PostgreSQL migration.
- Organization-level workspaces.
- Granular role-based access control.
- Background job processing.
- Expanded audit logging.
- Automated CI/CD quality gates.

### Phase 3 — Intelligent Project Governance

- Slack and Microsoft Teams integration.
- Advanced requirement dependency graphs.
- Historical project-based effort estimation.
- Cross-project client intelligence.
- Predictive scope risk analysis.
- Expanded requirement-to-test traceability.
- Organization-level governance analytics.

---

## 🌍 Potential Impact

BriefReady is designed to support:

| Stakeholder | Expected Benefit |
|---|---|
| Freelancers | Better scope boundaries and reduced unpaid rework |
| Clients | Clearer expectations and transparent decisions |
| Software Agencies | More consistent project onboarding |
| Developers | Better understanding of approved requirements |
| Project Managers | Improved visibility into scope and execution |
| Small Businesses | More structured software project planning |

The long-term vision is to make evidence-backed requirement governance accessible to teams that cannot afford complex enterprise business analysis systems.

---

## 👩‍💻 Team TechNova

**CodeAstra India 2026**

| Team Member | Contribution |
|---|---|
| Aditi Pareek | Team Leadership, Frontend Development and Deployment |
| Shruti Rowlo | AI Engineering, Backend Development and Project Intelligence |
| Vaishnavi Pednekar | Integration, Testing and Documentation |

Developed collaboratively with a shared commitment to solving real-world software development challenges through intelligent, responsible, and practical technology.

---

## 🙏 Acknowledgements

We acknowledge the open-source communities and developer ecosystems behind React, FastAPI, Python, Google Gemini, GitHub, Atlassian, Vercel, and Render.

We also thank the CodeAstra India organizers, mentors, and reviewers for providing an opportunity to develop and refine BriefReady.

---

<div align="center">

# BriefReady

### Clear Requirements. Confident Development.

**Because the best software begins with the right understanding.**

[Explore BriefReady](https://brief-ready-sand.vercel.app) ·
[Watch Product Demo](https://youtu.be/pmLdO1dK_KI) ·
[View Source Code](https://github.com/aditipareekCodes/BriefReady)

**Built with innovation, collaboration, and purpose by Team TechNova.**

CodeAstra India 2026

</div>
