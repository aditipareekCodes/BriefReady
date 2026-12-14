# BriefReady — QA Bug Report (final)

Scenario: **BloomCart** — freelancer **Arjun Mehta** (full-stack developer), client **Priya Sharma** (BloomCart, flowers & gifts). Fictional test data only.

| Environment | Details |
|---|---|
| Local | `C:\Users\saiki\Downloads\BriefReady-Push`, branch `feature/shruti-audio-fix` @ `9c2da4f` (same content as `origin/main` `8045432`) + uncommitted QA fixes. Backend `uvicorn` on an isolated QA SQLite DB (`backend/qa_test.db`), Vite dev server `http://127.0.0.1:5173` |
| Deployed | https://brief-ready-sand.vercel.app (read-only GET checks only; no accounts created, no production data touched). Runs `origin/main` without the fixes below; Render backend in deterministic mode (`geminiConfigured:false`) |

Evidence: `qa/api_results_before_fixes.json` → `qa/api_results_final.json`, `qa/ui_results_before.json` → `qa/ui_results_regression.json`, `qa/ui_results_dashboard_video.json`, `qa/ui_results_extra.json`, `qa/screenshots/{before,after,regression,dashboard_video,extra}/`, `qa/api_artifacts/`, `qa/recordings/`. Initial version of this report: `qa/traces/BUG_REPORT_initial_snapshot.md`.

Status values: FIXED AND VERIFIED · FIXED BUT NOT FULLY VERIFIED · OPEN · BLOCKED · DEFERRED · NEEDS APPROVAL

## Summary

| Severity | Found | Fixed and verified | Open / needs approval | Deferred |
|---|---|---|---|---|
| CRITICAL | 1 | 1 (BUG-001) | 0 | 0 |
| HIGH | 3 | 3 (BUG-003, 004, 017) | 0 | 0 |
| MEDIUM | 8 | 6 (BUG-002, 005, 012, 014, 018, 019) | 1 (BUG-020) | 1 (BUG-009) |
| LOW | 8 | 5 (BUG-006, 007, 013, 015, 016) | 1 (BUG-008 partial) | 2 (BUG-010, 011) |
| **Total** | **20** | **15** | **2** | **3** |

---

## A. Confirmed software bugs

### BUG-001 — "Load sample projects" deleted the freelancer's own projects — CRITICAL — FIXED AND VERIFIED
| Field | Value |
|---|---|
| Feature / route | Sample data · `POST /api/demo/reset` ("Load sample projects" in empty states/sidebar) |
| Environment / role | Local (reproduced); deployed runs the same unfixed code · Freelancer |
| Steps | 1. Register. 2. Create a project at `/app/new` (no Gemini key → deterministic analysis). 3. Trigger "Load sample projects". 4. `GET /api/briefs/{id}` |
| Expected | Only seeded sample projects are replaced |
| Actual (before) | The user's project was deleted (`GET` → 404) |
| Root cause | `ExtractionService._run_demo_pipeline` stored user projects with `is_demo=True`; `seed_demo_briefs(force_reset=True)` deleted every `is_demo=True` brief of the freelancer |
| Fix | `extraction_service.py`: user projects are stored `is_demo=False` (the engine is already recorded in `analysis_mode`). `seed.py`: reset deletes only the deterministic seeded sample IDs, which also protects older rows already stored with `is_demo=True` |
| Verification | Regression tests `test_user_project_analysed_without_gemini_is_not_a_sample`, `test_loading_sample_projects_never_deletes_user_projects`; browser session check in `qa/ui_results_extra.json` (BUG-001) PASS |
| Note | Production rows created before the fix still carry `is_demo=True`: they are now protected from deletion but keep the "sample" label (BUG-002) until a data migration flips them. No migration was run (production data → needs approval) |

### BUG-002 — User's own project labelled "Sample / DEMO" on the dashboard — MEDIUM — FIXED AND VERIFIED
Route `/app`. Before: "1 sample · 0 custom", DEMO badge, activity "Sample project loaded" (`screenshots/before/desktop_app.png`). Root cause = BUG-001. After: "0 sample · 1 yours" (`screenshots/regression/i18n_hi_app.png`).

### BUG-003 — An empty questionnaire submission consumed the one-time invitation — HIGH — FIXED AND VERIFIED
| Field | Value |
|---|---|
| Feature / route | Client questionnaire · `POST /api/client-portal/{token}/submit`, `/client-portal/:token` · Client |
| Steps | Generate invitation → open portal → submit with no answers |
| Expected | Rejected; invitation remains usable |
| Actual (before) | HTTP 200 `submitted:true`; invitation became `used`; the freelancer received nothing |
| Root cause | No server-side check for an empty final submission |
| Fix history | The first fix (earlier in this QA session) required **every** required question. That broke 3 existing teammate tests and contradicted the intended "Skip for now" design (skipped questions stay open and the Clarity Loop asks follow-ups). It was narrowed to the real defect: reject only a submission with **zero** answered questions (`empty_submission`, HTTP 422) before the invitation is consumed. Error text in EN/HI/MR |
| Files | `backend/app/routes/portal.py`, `frontend/src/i18n/messages/errors.ts` |
| Verification | `test_empty_submission_is_rejected_and_invitation_stays_usable_but_partial_is_allowed`; API flow check PASS; full backend suite passes, including `test_clarity_loop_complete_vague_partial_contradictory_and_unanswered_responses` |

### BUG-004 — Scope Creep Radar cannot classify requests while Agreement & Tests is hidden — HIGH — FIXED AND VERIFIED (Option 1 approved by the project owner)
| Field | Value |
|---|---|
| Feature / route | Scope Creep Radar `/app/scope-creep`, `POST /api/briefs/{id}/scope-creep/analyze`; scope versions (Time Machine) |
| Steps | Create BloomCart, complete the questionnaire, analyse Requests A (colour change), B (loyalty points), C (native Android + iOS), D ("better and more advanced") |
| Expected | A = minor change, B/C = OUT_OF_SCOPE with impact, D = AMBIGUOUS |
| Actual | All four = **AMBIGUOUS**: "No approved scope version exists yet (no agreement version signed by both parties)". The scope-version list stays empty, so Version 1/2/3 history cannot be produced |
| Root cause | The radar's baseline is, by design, an approved agreement version created on the Agreement & Tests page, which `ENABLE_AGREEMENTS=false` hides. No other UI path creates a baseline |
| What works | Requests are logged and never auto-approved; requirements unchanged (15 → 15); the freelancer can reject/defer; re-analysis is guarded until the client answers |
| Options (product decision needed) | 1. A minimal "Lock scope baseline" action on the Scope Creep Radar page calling the existing `agreements/versions` + `approve` APIs (the hidden page stays hidden). 2. A clearly labelled *provisional* baseline built from confirmed requirements when no approved version exists. 3. Re-enable Agreement & Tests. All three change agreed product behaviour → **not implemented** |
| Resolution (Option 1) | **Lock Scope Baseline with explicit approval by both parties**; Agreement & Tests stays hidden. The freelancer clicks "Lock scope baseline" on the Scope Creep Radar (snapshot of the confirmed scope + freelancer approval, existing agreement APIs). The client sees the locked scope in her portal (new `POST /api/client-portal/{token}/scope-baseline`) and approves it. The client cannot approve before the freelancer, nothing is created on her behalf, and approval works after the questionnaire was submitted. The radar uses the version as its baseline only when both have approved. If the client already submitted, the freelancer sends a new invitation link for the approval |
| Files | `backend/app/routes/portal.py`, `frontend/src/components/scope/ScopeBaselineLockPanel.tsx`, `frontend/src/components/portal/ClientScopeBaselinePanel.tsx`, `ScopeCreepRadarPage.tsx`, `ClientPortalPage.tsx`, `services/scopeApi.ts`, `i18n/messages/scopeCreep.ts` (EN/HI/MR) |
| Verification | `test_lock_scope_baseline_needs_freelancer_then_client_approval_and_unblocks_the_radar`: no baseline → 409; client before freelancer → 409; wrong code rejected; both approve → radar reference becomes `approved_agreement` and the native-app request no longer reports "no approved scope". Existing agreement tests pass. Browser smoke test `qa/e2e/smoke_baseline_budget.mjs` (12/12): lock → "waiting for your client" → client approves in a fresh portal link → radar uses the approved baseline. The demo video still shows the earlier "Ambiguous" state |

### BUG-005 — Vague-Word Decoder missed most vague phrases — MEDIUM — FIXED AND VERIFIED
Before: only `modern`, `attractive`, `fast`. Root cause: the `secure` pattern never matched "security"; no catalogue entries for "premium", "works perfectly/smoothly", "similar to popular shopping websites". Fix in `vague_word_service.py` (patterns + two catalogue entries, each with a project-relevant question and three measurable options). Verified: `test_vague_decoder_detects_bloomcart_vague_phrases`; recorded demo scene 2.

### BUG-006 — Meetings page overflowed horizontally on mobile — LOW — FIXED AND VERIFIED
`/app/meetings` at 390×844 had 75 px of horizontal scroll (the redirect-URI `<code>` did not wrap). Fix: `break-all` (`MeetingsPage.tsx`). Regression: overflowPx = 0.

### BUG-007 — Invalid meeting date returned "Google not configured" (503) — LOW — FIXED AND VERIFIED
Fix: ISO-8601 validator on `CreateMeetingRequest` / `RescheduleMeetingRequest.start_time` (`schemas.py`) → 422 before integration checks. Verified by the API flow and `test_invalid_meeting_start_time_is_a_validation_error`.

### BUG-008 — Hardcoded English in the Hindi / Marathi UI — LOW — OPEN (partially fixed)
Before: `npm run i18n:check` reported 87 hardcoded strings. Fixed: Settings section titles/subtitles and Dashboard "Requirement Health", "Recent Activity", "Target threshold" (11 strings, EN/HI/MR). Remaining: **76 strings in 8 files** (`DashboardCharts.tsx`, `InsightsCharts.tsx`, `AiAnalysisPage.tsx`, `AmbiguityCostPage.tsx`, `ClarityLoopPage.tsx`, `FeasibilityCheckerPage.tsx`, `ScopeNegotiatorPage.tsx`, `VagueWordDecoderPage.tsx`) plus button labels in `components/dashboard/dashboardUtils.ts` ("Review & ask client", "View decisions") that the `.tsx`-only checker does not scan. Recommended: move each string to the namespace dictionaries (the pattern used everywhere else).

### BUG-009 — Deterministic (no-Gemini) extraction splits the request into sentences — MEDIUM — DEFERRED
Local and **deployed**. Requirements are sentences ("Requirement 1: Hi, I run a flower and gift business called BloomCart." marked confirmed); "15 days" is stated but "Target Launch Timeline" is reported missing; deliverables in the final brief repeat these sentences. Root cause: the fallback engine is a sentence splitter; real extraction needs Gemini (EXT-01). Improving the fallback engine is a redesign → deferred.

### BUG-010 — Scope compare reports the MVP as "removed" — LOW — DEFERRED
`POST /api/briefs/{id}/scenarios/compare` (deterministic). Reachable only through the API: the Change Tracker page was removed from the UI by teammate commit `1bacf34`.

### BUG-011 — Anonymous pages log a 401 from `/api/auth/me` — LOW — DEFERRED
The register and client-portal pages call `/api/auth/me`; the browser logs "Failed to load resource: 401". No functional effect.

### BUG-012 — Blueprint for any consumer store used a coffee-wholesale template — MEDIUM — FIXED AND VERIFIED (new)
| Field | Value |
|---|---|
| Feature / route | Product blueprint (shown to the client in the portal) · `POST /api/briefs/{id}/blueprint/generate` |
| Actual (before) | BloomCart (flowers & gifts) got "Commerce & **Wholesale** Ordering Platform" with screens "Wholesale Portal Overview", "Contract Catalog & Pricing" and sample items "House Espresso Blend (5lb) $42.00 / bag", "Net-30 Invoice" (`qa/api_artifacts/16_blueprint_BEFORE_FIX_BUG-012.json`) |
| Root cause | `blueprint_service._build_deterministic_blueprint` had a single e-commerce template written for a B2B coffee roaster |
| Fix | A retail variant is used unless the request mentions wholesale / Net-30 / B2B / SKU: "Online Store & Ordering Platform", screens Storefront Home → Product Catalog → Product Detail & Add to Cart → Cart, Checkout & Payment → Order Status; neutral sample products; payment options taken from the client's words (UPI / card / cash on delivery / wallet); the order-status timeline explicitly does not assume live GPS. Wholesale projects keep the original template |
| Verification | `test_retail_store_blueprint_is_not_the_wholesale_coffee_template`, `test_wholesale_blueprint_keeps_the_wholesale_template`; API flow "Blueprint content is grounded in BloomCart" PASS (`label=Online Store & Ordering Platform`) |

### BUG-013 — Meeting transcription error says "Your typed answer is unchanged" — LOW — FIXED (wording)
When meeting audio transcription fails (e.g. quota), the freelancer sees the client-questionnaire wording "…Your typed answer is unchanged." (message reused from `audio_transcription_service.py` / `errors.transcription_quota_exceeded` in `MeetingCopilotPanel`). **Fixed:** the message is now neutral and correct in both places: "This audio was not transcribed … Any text you already entered is kept." (`frontend/src/i18n/messages/errors.ts` EN/HI/MR and `backend/app/services/audio_transcription_service.py`).

### BUG-014 — Feasibility treated "works on mobile" as native apps and ignored client follow-ups — MEDIUM — FIXED AND VERIFIED (new)
| Field | Value |
|---|---|
| Feature / route | Contradiction & Feasibility Checker · `POST /api/briefs/{id}/feasibility` |
| Actual (before) | "It should work perfectly on mobile and desktop" (a responsive website) produced platforms **Web + Android + iOS** and +24 h. Requirements the client added later (live GPS, mobile app) did not trigger module estimates because only the original request text was read |
| Fix | `feasibility_service.py`: native platforms only when the client asks for an app or names Android/iOS (word-boundary regex); detection reads the original request plus `client_stated` / `user_edited` requirements (AI-inferred items excluded) |
| Verification | `test_feasibility_treats_works_on_mobile_as_responsive_web_and_reads_client_followups`; API flow: BloomCart **Web, 119–189 h** → after the GPS/app follow-up **Web + Android + iOS, 194–308 h**; the recorded demo shows "Platforms: Web" |

### BUG-015 — `.gitignore` files contain a pasted PowerShell command — LOW — FIXED
The root `.gitignore` and `frontend/.gitignore` start with `@'` and end with `'@ | Set-Content -Encoding utf8 .gitignore`. The patterns in between still work; the first/last lines are junk patterns. **Fixed:** the two stray lines were removed from both files; the ignore patterns are unchanged (`.env` and the QA database are still ignored).

### BUG-016 — Settings form labels not associated with their inputs — LOW — FIXED AND VERIFIED (new)
Seven Settings fields (display name, professional title, studio name, default mode, three password fields) had a `<label>` without `htmlFor`, so screen readers announce unlabeled fields (the UI scan reported 8 unlabeled inputs). Fix: `id`/`htmlFor` pairs (`SettingsPage.tsx`). Verified: `ui_extra_checks.mjs` finds every field by its label; settings persist after reload.

### BUG-017 — Pre-selected USD budget/timeline overwrote the project's budget and deadline — HIGH — FIXED AND VERIFIED (new)
| Field | Value |
|---|---|
| Feature / route | Client questionnaire, step 3 "Budget & Timeline" (`/client-portal/:token`) → `POST /api/client-portal/{token}/submit` → brief header and Final Brief |
| Environment / role | Local; deployed runs the same unfixed code · Client, then Freelancer |
| Steps | 1. Freelancer creates BloomCart with Budget `₹25,000`, Deadline `15 days`. 2. Client opens the invitation and presses **Continue** on the budget step without choosing anything. 3. Submit. 4. Export the Final Brief |
| Expected | Nothing the client did not choose is recorded as her answer; the stated ₹25,000 / 15 days stay on the brief |
| Actual (before) | The step opened with **$10,000 – $20,000**, **Somewhat flexible** and **1–2 months** already selected. Those defaults were submitted as Priya's answer and replaced the brief header: Final Brief showed "Budget Range: $10,000 - $20,000", "Target Deadline: 1-2 months" (evidence: `qa/recordings/regression_run4_budget_defaults_overwrote_brief/BloomCart_final_brief.md`) |
| Root cause | `ClientPortalPage.tsx` initial state pre-selected concrete values; `reanalysis_service.py` copied any non-empty client budget/timeline over `brief.budget_range` / `target_deadline`, including "Not sure yet" |
| Fix | Portal starts undecided (`Not sure yet`, `not_sure`, `Flexible / Not sure yet`). Backend `_decided_value()` ignores undecided answers ("Not sure yet", "Flexible / Not sure yet", blank…), so they no longer replace a recorded budget/deadline. An explicit client choice still updates the brief (intended behaviour, unchanged) |
| Files | `frontend/src/pages/ClientPortalPage.tsx`, `backend/app/services/reanalysis_service.py`, `backend/tests/test_qa_regressions.py` |
| Verification | `test_undecided_client_budget_answer_keeps_the_stated_budget_and_deadline` (**fails on the original code**: `'Not sure yet' == '₹25,000'`; passes with the fix) and `test_explicit_client_budget_answer_still_updates_the_brief`. Re-recorded walkthrough (run 12): Priya chooses Strict / 2–4 weeks / phasing Yes and writes "₹25,000 … 15 days" in the notes; Final Brief shows **Budget Range ₹25,000**, **Target Deadline 2-4 weeks (Urgent MVP)** (her explicit choice) |

### BUG-018 — Budget ranges are offered in US dollars only — MEDIUM — FIXED AND VERIFIED
The budget step offers only `Under $10,000 … $60,000+` in every language, although the product ships Hindi and Marathi and the scenario is priced in rupees (₹25,000 ≈ under $300). An Indian client cannot state her budget in the list; in the demo Priya leaves the range at "Not sure yet" and writes the amount in the notes. Options: (1) show ranges in the freelancer's currency (the feasibility checker already has `currencyCode`, e.g. INR); (2) add an "Exact amount" free-text field. 

**Fix:** the budget step now has an **exact amount** field with a **currency** choice (INR ₹ / USD $). The amount is stored in the existing budget text field (e.g. `₹25,000`), so the backend schema and existing range values are unchanged. Picking a range clears the amount; a saved exact amount is restored when a draft is reopened. Files: `ClientPortalPage.tsx`, `i18n/messages/portal.ts` (EN/HI/MR). Verified by typecheck, build, i18n parity and the browser smoke test (exact amount + currency, range clears amount, review and brief show ₹25,000).


### BUG-019 — Concurrent requests failed with HTTP 500 "database is locked" (SQLite) — MEDIUM — FIXED AND VERIFIED (new)
| Field | Value |
|---|---|
| Feature / route | All authenticated API routes (seen on `GET /api/auth/me` while `/app/analysis` loaded) · backend database layer |
| Environment | Local SQLite (the default `DATABASE_URL` is SQLite). The deployed backend's database is not visible to QA |
| Steps | Run several project analyses at the same time as normal page loads (`qa/e2e/probe_sqlite_concurrency.py`: 6 analyses + 18 reads in parallel, 3 rounds) |
| Expected | Requests wait for the database and succeed |
| Actual (before) | **5 of 72 requests returned HTTP 500** (`sqlite3.OperationalError: database is locked`), including session checks. Also seen once in the UI regression run (evidence: `qa/traces/sqlite_concurrency_probe_BEFORE_fix.json`, `qa/traces/backend_server_before_BUG-019.log`) |
| Root cause | An analysis holds the SQLite write lock for several seconds; other connections give up after SQLite's default busy timeout (5 s nominal, ~6.7 s measured on this machine) |
| Fix | `backend/app/database.py`: SQLite connections wait up to 30 s (`timeout: 30`). Connection setting only; no change to the database file or data; non-SQLite databases unaffected |
| Verification | `test_sqlite_reader_waits_for_a_long_writer_instead_of_failing` (holds the lock for 9 s; **fails on the original code**, passes with the fix). Probe after the fix: 72/72 and 110/110 requests succeeded, 0 lock errors (10 × HTTP 429 are the app's own analysis rate limit). Under this heavy load some requests waited up to 18 s |
| Recommendation | For multi-user production, a server database (e.g. PostgreSQL) instead of a single SQLite file. Not changed (infrastructure decision) |

### BUG-020 — With a locked baseline, a colour change is classified "out of scope" — MEDIUM — OPEN (new, found after the BUG-004 fix)
Once a scope baseline is approved by both parties, the Scope Creep Radar classifies the BloomCart requests as: loyalty points **OUT_OF_SCOPE** (correct), native Android/iOS apps **OUT_OF_SCOPE** (correct), "better and more advanced" **AMBIGUOUS** (correct), but "change the website colour from pink to purple" **OUT_OF_SCOPE**: it should be a minor in-scope change (evidence: `qa/traces/scope_baseline_probe.json`, script `qa/e2e/probe_scope_baseline.py`). This was hidden before because no baseline could exist. Not fixed (time limit): the radar's classifier needs a rule for cosmetic changes to existing screens, plus a test.

---

## B. Issues found in this QA's own new work (fixed before handover)
| Item | What happened | Resolution |
|---|---|---|
| First BUG-003 fix | Required-question enforcement broke 3 teammate tests and the "Skip for now" design | Narrowed to empty submissions (see BUG-003); full suite green |
| Demo video modal | The new "Watch Product Demo" modal rendered *inside* the glass card (the card's `backdrop-filter` traps `position: fixed`); a backdrop click did not close it | Rendered through a React portal; 48/48 dashboard video checks PASS |

## C. QA-tooling corrections (not product bugs)
| Earlier result | Correction |
|---|---|
| "MVP / scope scenarios generated" FAIL | The Scope Priorities page does not use `brief.scenarios` (that belonged to the removed Change Tracker). Replaced by checks of the real bucket moves, which persist (PASS) |
| "Meeting audio upload transcription (real provider)" PASS on HTTP 202 | 202 only means queued. The job ends `failed / transcription_quota_exceeded`; it is now polled via `/copilot/transcripts/{id}/status` and recorded as **BLOCKED** (EXT-02). The failure is shown to the freelancer (PASS) |
| Blueprint "MVP screens" PASS | A keyword match hid BUG-012; a grounding check was added |
| Demo caption "Budget & timeline: ₹25,000 … 15 days" | The recording only pressed Continue, so the caption described answers Priya never gave (this exposed BUG-017). The script now makes her real choices and the caption says what she did |
| Re-recording runs 5–11 | Run 5: the budget selector hit the language dropdown. Run 6: the notes text went into the Change-request box (caught on a frame check). Runs 7–8: the Scene 1 title card did not paint on the scrolled landing page. Run 9: see the Clarification Tracker observation in F. Runs 10–11: the answer loop also typed into the client's (unsent) change-request box. All archived under `qa/recordings/regression_run*`; **run 12 is the final recording** (20/20 steps) |

## D. External configuration blockers (not software bugs)
| ID | Blocker | Impact |
|---|---|---|
| EXT-01 | `GEMINI_API_KEY` not configured (local **and** deployed: `activeMode: demo`) | All AI analysis runs in deterministic mode; real AI quality not evaluated |
| EXT-02 | The `OPENAI_API_KEY` account has no credits (`insufficient_quota`) | Real transcription (EN/HI/MR client voice answers, meeting audio) BLOCKED. Error handling verified: actionable 503 `transcription_quota_exceeded`, typed answer kept |
| EXT-03 | Deployed backend has no transcription provider | Upload/record transcription unavailable on the live site |
| EXT-04 | SMTP not configured; no authorized test mailbox | Real OTP email delivery not tested (OTP logic verified with the local dev preview) |
| EXT-05 | Google OAuth client not configured | Calendar/Meet scheduling and Meet import BLOCKED (setup guidance shown correctly) |
| EXT-06 | GitHub OAuth app + authorized test repository not provided | GitHub coverage connection/sync BLOCKED (empty state and webhook signature rejection verified) |
| EXT-07 | Jira OAuth + test project not provided | Jira backlog push BLOCKED |

## E. Intentionally disabled / removed
| Item | State |
|---|---|
| Agreement & Tests | Hidden by `ENABLE_AGREEMENTS=false` (`frontend/src/config/features.ts`); not in the sidebar; `/app/agreements` redirects to `/app`; backend APIs intact (200). Flag left **unchanged** |
| Expectation Match / Design Alignment page, Change Tracker (Scope Time Machine) page | Removed from routes by teammate commit `1bacf34`; backend APIs remain. The blueprint is still shown to the client in the portal |

## F. Observations (not confirmed bugs)
- **Ambiguity exposure rises after clarification** (worst case 30 h → 89 h) because Priya's answers add new requirements (9 → 15: UPI/COD, delivery zones, catalogue size) that start as unclear. Explainable, but the page does not say why; a short note would help non-technical users.
- **Transient "Unable to reach the BriefReady server"** once in a recording run while a 27-minute backend test suite was running; the request never reached the backend. Not reproducible (3/3 isolated attempts, 3 other recording runs, the UI regression). Kept as evidence: `qa/recordings/regression_run2_portal_network_error/`.
- **Clarification Tracker showed its loading state for ~15 s once** (recording run 9) while the backend answered every request in under 0.1 s (`qa/traces/clarity_timing_probe.json`: GET 0.01–0.04 s, evaluate 0.07–0.11 s). In runs 7–8 the step took its normal time; runs 10–12 measured 1.0–1.2 s (`recording_log.json` → `clarityLedgerLoadMs`). Not reproducible, so not filed as a bug; evidence kept in `qa/recordings/regression_run9_tracker_slow_load/`.
- Some deterministic questions are generic ("Which materials or assets will your team provide…") — linked to BUG-009.
- The frontend bundle is a single 2.5 MB chunk (Vite warning); 39 pre-existing lint warnings, 0 errors.

## G. UI/UX notes
- The client questionnaire is long on one screen (8 questions × full voice toolbar); consider collapsing the voice tools per question.
- The dashboard's "What to do next" asks to clarify "Target Launch Timeline" although the client stated 15 days (BUG-009).
