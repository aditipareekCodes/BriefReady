# BriefReady — Feature Test Matrix (final)

Scenario: Arjun Mehta (freelancer) × Priya Sharma (BloomCart). Local build, isolated QA DB. Statuses are defined in `TEST_PLAN.md` §6.

**Evidence keys**
- **API**: `qa/api_results_final.json` (section shown), plus raw responses in `qa/api_artifacts/`.
- **UI**: `qa/ui_results_regression.json`.
- **XUI**: `qa/ui_results_extra.json`.
- **VID**: `qa/ui_results_dashboard_video.json`.
- **REC**: final recorded walkthrough, `qa/recordings/recording_log.json` (step id).
- **PYT**: backend tests, `qa/backend_pytest_final.txt`.

| # | Feature | Status | What was verified | Evidence | Bugs |
|---|---|---|---|---|---|
| 1 | Landing page | PASS | Renders, navigation to sign-up, no overflow at 4 viewports | UI Layout, REC F01 | — |
| 2 | Registration | PASS | Validation errors, password mismatch, success, session cookie + CSRF token | API 4.1, REC F02 | — |
| 3 | Login / logout / session persistence | PASS | Wrong password rejected, login, logout invalidates session, session survives reload | API 4.1, UI Auth | — |
| 4 | Forgot password (OTP) | PASS | Generic response for unknown email (no enumeration); wrong OTP rejected; dev-preview OTP verifies; reset signs out other sessions; login with new password | API 4.1 | — |
| 5 | OTP email delivery | BLOCKED | SMTP not configured; no authorized test mailbox | API 4.1 | EXT-04 |
| 6 | OTP expiry | NOT TESTED | Needs waiting for TTL or clock change; covered by existing unit tests | API 4.1 | — |
| 7 | Security: CSRF, ownership | PASS | Wrong CSRF token rejected; other freelancer cannot read the brief | API Security, 4.1 | — |
| 8 | Project creation & requirement analysis | PASS | BloomCart request → requirements with BR-IDs, categories, evidence; budget/deadline stored; deterministic mode labelled honestly | API 4.2, REC F03 | BUG-001, BUG-002 fixed; BUG-009 deferred |
| 9 | Project Insights | PASS | Confirmed/unclear/missing counts match data | REC F04, UI | — |
| 10 | Requirement Sources (evidence ledger) | PASS | Each requirement quotes the client's words; spans valid | API 4.3, REC F04 | — |
| 11 | Vague-Word Decoder | PASS | Detects premium, fast delivery, good security, works smoothly/perfectly, similar to popular websites; measurable options | API 4.4, PYT, REC F05 | BUG-005 fixed |
| 12 | Ambiguity Cost Meter | PASS | Best/worst-case hours; changes after clarification (30→89 h worst case: requirements grew 9→15, see BUG_REPORT §F) | API 4.5, REC F06 | — |
| 13 | Feasibility & contradictions | PASS | BloomCart: Web only, 119–189 h; after GPS/app follow-up: Web+Android+iOS, 194–308 h; budget/deadline conflicts detected | API 4.6, PYT, REC F07 | BUG-014 fixed |
| 14 | Open Decisions / assumption debt | PASS | Decisions generated, kept separate from confirmed requirements, resolvable | API 4.7, REC F08 | — |
| 15 | Specific assumption list (domain, photos, gateway, GPS, hosting) | NOT TESTED | Engine output varies; recorded in `07_decisions.json` without asserting each item | API 4.7 | — |
| 16 | Questions for Client (generation) | PASS | Questions derived from gaps; answer→requirement mapping | API 4.8 (`10_questionnaire.json`, `11_answer_mapping.json`) | — |
| 17 | Client invitations | PASS | One-time link + access code generated; invalid token and invalid code rejected; re-submitting a used invitation blocked; status visible to the freelancer. Revoke / regenerate / expiry not exercised | API 4.8, REC F09/C01 | — |
| 18 | Client questionnaire (answers, skip, draft, submit) | PASS | Separate browser, no account; project-specific questions; draft saved and restored on re-open; partial submit allowed; empty submit rejected without consuming the invitation; freelancer sees and approves answers | API 4.8, PYT, REC C01–C04 | BUG-003 fixed |
| 19 | Client budget & timeline step | PASS | Undecided defaults no longer overwrite the stated budget/deadline (BUG-017, API-tested). Exact amount + INR/USD currency (BUG-018): browser smoke test: range selection clears the amount, digits only, review and brief show ₹25,000 | PYT, `e2e/smoke_baseline_budget.mjs` | BUG-017, BUG-018 fixed |
| 20 | Voice tools (dictate / record / upload UI, error handling) | PASS | Unsupported (PDF), empty and corrupted audio rejected; access code required; provider failure gives an actionable message and keeps the typed answer; edited Hindi and Marathi transcripts analysed with language detection | API 4.9, REC C03 | — |
| 21 | Real transcription EN / HI / MR | BLOCKED | OpenAI account has no credits (`transcription_quota_exceeded`) | API 4.9 | EXT-02 |
| 22 | Client Responses (freelancer review) | PASS | Answers and feature priorities shown; approve | REC F10 | — |
| 23 | Clarity Loop / Clarification Tracker | PASS | Dashboard loads; answers evaluated and classified (resolved / needs follow-up); approve a clarification; second follow-up cycle | API 4.10, REC F10 | — |
| 24 | Client Memory | PASS | Client profile created; 5 preferences stored and persisted; isolation from another freelancer; memory suggestions extracted from the brief | API 4.13 | — |
| 25 | Product blueprint (client portal) | PASS | Retail store gets storefront / catalogue / cart / checkout / order-status screens; no unrelated template content; deferred app/GPS not in MVP; screen edit; sync into final brief; wholesale template unchanged | API 4.14, PYT | BUG-012 fixed |
| 26 | Scope Negotiator / Scope Priorities | PASS | MVP vs later bucket moves persist | API 4.11, REC F11 | BUG-010 deferred |
| 27 | Project Readiness | PASS | Readiness score and blockers reflect data | REC F11 | — |
| 28 | Change requests (logging, freelancer actions) | PASS | Requests logged, never auto-approved; requirements unchanged (15→15); reject/defer work | API 4.16, REC F12 | — |
| 29 | Scope Creep Radar classification | FAIL | After locking a baseline (BUG-004 Option 1, both parties approve): loyalty points and native apps → OUT_OF_SCOPE (correct), vague request → AMBIGUOUS (correct), but a colour change → OUT_OF_SCOPE (should be minor) | API 4.16 | BUG-004 fixed; **BUG-020 open** |
| 30 | Scope versions (Time Machine history) | PASS | Version 1 is created once the freelancer and client both approve the baseline; later versions not exercised | API 4.15 | BUG-004 fixed |
| 31 | Meeting Copilot (pasted transcript) | PASS | Transcript import refused without consent; pasted with consent; extracts the same-day/Thane-Mulund decision, 2 PM cutoff, Android → phase two, order status instead of GPS, payment-gateway dependency; duplicate import handled; suggestions shown as needs-review | API 4.21, REC F13 | BUG-013 open (wording) |
| 32 | Meeting audio transcription | BLOCKED | Job ends `transcription_quota_exceeded`; failure shown to the freelancer | API 4.21 | EXT-02 |
| 33 | Google Calendar / Meet scheduling | BLOCKED | OAuth not configured; setup guidance correct; invalid date now a 422 | API 4.20, PYT | EXT-05; BUG-007 fixed |
| 34 | Google Meet import | BLOCKED | Needs Google OAuth | API 4.20 | EXT-05 |
| 35 | GitHub Coverage | BLOCKED | Empty state and webhook signature rejection verified; no OAuth app / test repo | API 4.18, REC F14 | EXT-06 |
| 36 | Jira Backlog | BLOCKED | No OAuth / test project | API 4.19 | EXT-07 |
| 37 | Final Project Brief + Markdown export | PASS | Sections, scope, acceptance criteria, assumptions; `.md` downloaded; budget ₹25,000 kept | API 4.22, REC F15 | — |
| 38 | Final Brief Print / PDF | NOT TESTED | Uses `window.print()`; not exercised headless | — | — |
| 39 | Dashboard overview | PASS | Brief list reflects the real requirement count; dashboard pages render the project's data | API 4.23, UI, REC F16 | — |
| 40 | Product demo video on dashboard (new) | PASS | 48/48: card, poster, lazy load, play/pause/volume/fullscreen, captions track, keyboard/focus, Escape/backdrop, fallback, desktop + mobile, 5:45 | VID | — |
| 41 | Global search | PASS | Top-bar search finds the BloomCart project | XUI | — |
| 42 | Settings (profile, workspace) | PASS | Profile edit persists (API); workspace settings persist after reload; every Settings field is found by its label | API 4.1, XUI | BUG-016 fixed |
| 43 | Language switch EN / HI / MR | PASS | Switch and persistence across reload | XUI, UI | — |
| 44 | Hindi / Marathi completeness | FAIL | English remains on /app, /app/analysis, /app/questions (generated titles, some buttons/labels); 76 hardcoded strings in 8 files | UI i18n:hi/mr, `traces/fe_i18n_final.txt` | **BUG-008 open (partial fix)** |
| 45 | Sample projects (load / reset) | PASS | Loading samples never deletes user projects; no duplicates | PYT, XUI | BUG-001 fixed |
| 46 | Responsive layout | PASS | No horizontal overflow on any page at desktop/tablet/mobile | UI Layout | BUG-006 fixed |
| 47 | Product tour | NOT TESTED | Appears for new users (seen in REC); steps not exercised | REC F02 | — |
| 48 | Agreement & Tests | INTENTIONALLY DISABLED | Hidden (`ENABLE_AGREEMENTS=false`), `/app/agreements` → `/app`; backend intact; flag unchanged | UI Flags, API 4.17 | — |
| 49 | Expectation Match / Design Alignment page | INTENTIONALLY DISABLED | Removed from routes by teammate commit `1bacf34` (intent assumed) | — | — |
| 50 | Change Tracker page | INTENTIONALLY DISABLED | Removed from routes by teammate commit `1bacf34` (intent assumed) | — | — |

## Totals
| Status | Count | Features |
|---|---|---|
| PASS | 34 | 1, 2, 3, 4, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 18, 19, 20, 22, 23, 24, 25, 26, 27, 28, 30, 31, 37, 39, 40, 41, 42, 43, 45, 46 |
| FAIL | 2 | 29, 44 |
| BLOCKED | 7 | 5, 21, 32, 33, 34, 35, 36 |
| NOT TESTED | 4 | 6, 15, 38, 47 |
| INTENTIONALLY DISABLED | 3 | 48, 49, 50 |

**Total: 50 features.**

Cross-cutting, not tied to one feature: **BUG-019** (HTTP 500 "database is locked" under concurrent requests on SQLite) was fixed and verified (see BUG_REPORT).
