# BriefReady — Final QA Report

**Scope:** end-to-end QA of BriefReady with a realistic freelancer–client scenario, bug fixing, regression testing, the product demo video and its dashboard integration.
**Status:** testing complete. **Not ready to deploy** until the remaining items in §0 and §12 are handled. Nothing has been committed, pushed, merged or deployed.

## 0. Final round (owner decisions applied) — supersedes the counts below where they differ
| Item | Result |
|---|---|
| BUG-004 | **Fixed with Option 1: Lock Scope Baseline.** The freelancer locks the scope on the Scope Creep Radar and the client approves it in her portal; it is the baseline only after both approve. Agreement & Tests stays hidden. API-verified (`test_lock_scope_baseline_…`, `traces/scope_baseline_probe.json`); browser smoke test 12/12 (`qa/e2e/smoke_baseline_budget.mjs`) |
| BUG-018 | **Fixed:** exact budget amount with INR/USD currency in the budget step; stored in the existing field, so existing values are preserved. Typecheck/build + browser smoke test |
| BUG-013, BUG-015 | Fixed (neutral transcription message in EN/HI/MR + backend; stray PowerShell lines removed from both `.gitignore` files) |
| BUG-008 | Still open (76 hardcoded strings in 8 files + generated titles; not a quick fix) |
| BUG-020 (new) | Open: with a baseline, a colour change is classified out of scope (should be minor) |
| Bugs | **20 found · 15 fixed · 2 open (BUG-008 partial, BUG-020) · 3 deferred** |
| Features (50) | 34 PASS · 2 FAIL · 7 BLOCKED · 4 NOT TESTED · 3 INTENTIONALLY DISABLED |
| Tests run this round | Targeted backend tests (36 + 14 passed, `qa/backend_pytest_targeted.txt`), frontend typecheck, build, i18n parity, browser smoke test 12/12. The full backend suite was **not** rerun (212 passed before this round) |
| Demo video | Unchanged. It still shows the radar's earlier "Ambiguous" result and the USD-only budget step, recorded before these fixes |
| Repository hygiene | `qa/screenshots/` (132 MB) is now git-ignored. Videos, recordings, traces, `.env.local`, databases and invitation secrets are ignored too |

## 1. At a glance
| Item | Result |
|---|---|
| Features in the matrix | 50: **32 PASS**, **4 FAIL**, **7 BLOCKED** (external credentials/credits), **4 NOT TESTED**, **3 INTENTIONALLY DISABLED** (`FEATURE_TEST_MATRIX.md`) |
| Bugs found | **19**: 1 critical, 3 high, 7 medium, 8 low (`BUG_REPORT.md`) |
| Bugs fixed and re-tested | **11**: BUG-001, 002, 003, 005, 006, 007, 012, 014, 016, 017, 019 |
| Open / needs approval | **5**: BUG-004 (needs approval), BUG-018 (needs product decision), BUG-008 (partial), BUG-013, BUG-015 |
| Deferred | **3**: BUG-009, 010, 011 |
| Backend tests | **212 passed** (201 before + 11 new regression tests) |
| API end-to-end (152 checks) | 138 PASS · 3 FAIL (all BUG-004) · 9 BLOCKED · 2 NOT TESTED. Before fixes: 130 PASS · 8 FAIL |
| UI regression (97 checks) | 93 PASS · 4 FAIL. All 4 are English words in the Hindi/Marathi UI (BUG-008). The previous run had 6; the difference comes from generated content, not a fix. Before fixes: 88 PASS · 9 FAIL |
| Recorded walkthrough | 20 / 20 steps PASS (two separate browsers) |
| Dashboard demo video | 48 / 48 checks PASS (desktop, mobile, fallback) |
| Frontend static | `tsc` clean · build OK · lint 0 errors (39 earlier warnings) · i18n parity OK (hardcoded English strings 87 → 76) |

## 2. Repository and environments
- **Repository:** `C:\Users\saiki\Downloads\BriefReady-Push`, branch `feature/shruti-audio-fix` @ `9c2da4f`. Its content matches `origin/main` `8045432` (https://github.com/aditipareekCodes/BriefReady). All changes are uncommitted in the working tree.
- **Local QA stack:**
  - Backend: FastAPI on `127.0.0.1:8000`, with an isolated SQLite file `backend/qa_test.db`.
  - Frontend: Vite on `127.0.0.1:5173`.
  - No production database was touched.
- **Deployed site** https://brief-ready-sand.vercel.app: read-only GET checks only.
  - It serves `origin/main` without these fixes.
  - `/api/health` reports deterministic mode (`geminiConfigured:false`).
  - Agreement & Tests is hidden.
  - No accounts were created and no data was written.

## 3. Scenario and test accounts
- **People:** Arjun Mehta (freelancer, 3 years) and Priya Sharma (BloomCart, flowers and gifts). The request: "premium" site, fast delivery, ₹25,000, 15 days. Later pressure: loyalty points, native apps, live GPS, AI recommendations.
- **Accounts:** created fresh per run on the local QA DB only, as `arjun.mehta+demo<timestamp>@bloomcart-qa.test` (reserved `.test` domain).
  - The client never has an account: she uses the invitation link and access code.
  - The QA password is a constant in the scripts and never appears on screen.
- **Logging in yourself:** register any new account at http://127.0.0.1:5173/register. No real or production accounts were used.

## 4. What works (highlights, verified with data)
- **Requirement intelligence:**
  - requirements with stable BR-IDs and verbatim evidence;
  - the Vague-Word Decoder finds all of Priya's vague phrases;
  - the ambiguity cost is shown as a best/worst-case range;
  - feasibility gives "Web, 119–189 h" for the request, and "Web + Android + iOS, 194–308 h" after the app/GPS follow-up.
- **Client collaboration:**
  - one-time invitation, with invalid token/code rejected;
  - project-specific questions, draft save/resume;
  - partial answers allowed, empty forms refused;
  - the freelancer reviews and approves answers;
  - the Clarity Loop re-classifies requirements and runs a second follow-up cycle.
- **Scope control:**
  - MVP vs phase-two moves persist;
  - change requests are logged and never auto-approved (requirements stay 15 → 15);
  - Meeting Copilot needs consent and extracts the real decisions from a fictional transcript;
  - suggestions wait for review.
- **Output:** the final brief has all sections plus Markdown export; the dashboard and search reflect real data; settings and language persist.

## 5. What does not work yet
| Area | Status | Why |
|---|---|---|
| Scope Creep Radar classification, scope version history | FAIL, **BUG-004 needs approval** | Classification needs an approved scope baseline, which is only created on the hidden Agreement & Tests page. Requests come back "Ambiguous" and no versions exist. Three options are in BUG_REPORT; none implemented, because each changes agreed product behaviour |
| Budget step currency | FAIL, **BUG-018 needs a product decision** | Budget ranges are USD-only in every language, so a client cannot pick an INR budget from the list |
| Hindi / Marathi completeness | FAIL, BUG-008 partial | English remains in generated requirement titles and some buttons/chart labels |
| Real transcription, OTP email, Google, GitHub, Jira | BLOCKED | Missing credits or credentials (EXT-01…07). The app's handling of each missing provider was tested and is correct |

## 6. Bugs fixed in this QA (all re-tested)
| Bug | Severity | Fix | Proof |
|---|---|---|---|
| BUG-001 "Load sample projects" deleted the user's own projects | CRITICAL | User projects stored as non-sample; reset deletes only seeded sample IDs | 2 regression tests + browser check |
| BUG-002 User project labelled "Sample" | MEDIUM | Same root cause as BUG-001 | API flow |
| BUG-003 Empty questionnaire burned the one-time invitation | HIGH | Zero-answer submissions rejected (422 `empty_submission`) before the invitation is consumed; partial answers still allowed | Regression test; teammate tests pass |
| BUG-017 Pre-selected USD budget/timeline replaced the project's ₹25,000 / 15 days | HIGH | Portal starts at "Not sure yet"; undecided answers never overwrite a stated budget/deadline | Test fails on the old code and passes now; final brief keeps ₹25,000 |
| BUG-005 Vague-Word Decoder missed most vague phrases | MEDIUM | Wider patterns + new catalogue entries | Regression test |
| BUG-012 Every consumer store got a coffee-wholesale blueprint | MEDIUM | Retail store template; wholesale unchanged | 2 regression tests + grounding check |
| BUG-014 "Works on mobile" treated as native apps; client follow-ups ignored | MEDIUM | Native platforms only on explicit request; follow-ups read | Regression test |
| BUG-006 Meetings page overflowed on mobile | LOW | Long URI wraps | UI layout checks |
| BUG-007 Invalid meeting date returned "Google not configured" | LOW | ISO date validation → 422 | Regression test |
| BUG-016 Settings labels not tied to inputs | LOW | `id`/`htmlFor` pairs | Extra UI check |
| BUG-019 Concurrent requests failed with HTTP 500 "database is locked" | MEDIUM | SQLite connections wait up to 30 s for a competing writer (connection setting only) | Test fails on the old code and passes now; concurrency probe 5/72 → 0/182 errors |

## 7. Files changed (uncommitted)
**Backend:**
- `app/services/extraction_service.py`, `app/seed.py` (BUG-001/002)
- `app/routes/portal.py` (BUG-003)
- `app/services/reanalysis_service.py` (BUG-017)
- `app/services/vague_word_service.py` (BUG-005)
- `app/services/blueprint_service.py` (BUG-012)
- `app/services/feasibility_service.py` (BUG-014)
- `app/schemas.py` (BUG-007)
- `app/database.py` (BUG-019)
- new `tests/test_qa_regressions.py` (11 tests)

**Frontend:**
- `pages/ClientPortalPage.tsx` (BUG-017)
- `pages/SettingsPage.tsx` (BUG-016, i18n)
- `pages/MeetingsPage.tsx` (BUG-006)
- `pages/OverviewPage.tsx` (demo card, i18n)
- `i18n/messages/{dashboard,errors,settings}.ts` (EN/HI/MR)
- new `components/dashboard/DemoVideoCard.tsx`
- new `config/demoVideo.ts`
- new `public/demo/` (captions, poster; the MP4 is git-ignored)

**Not changed:** `config/features.ts` (Agreement & Tests stays off), the teammates' `.gitignore` files (BUG-015), and any database outside the QA file.

## 8. Recordings
- **Final recording:** `qa/recordings/`. It holds the freelancer and client WebM files, `recording_log.json` (20/20 steps) and the exported `BloomCart_final_brief.md`.
- **Earlier runs:** kept as evidence in `qa/recordings/regression_run*/`. These include the run that exposed BUG-017, a transient network error, and script mistakes caught on frame checks.
- **Privacy:**
  - the access code is blurred;
  - password fields are masked;
  - only the app's token prefix is visible;
  - all people and data are fictional.
- **Simulated input is labelled:** the audio is a synthetic test voice and the meeting transcript is pasted fictional text.

## 9. Demo video
- **Files:**
  - `qa/demo/BriefReady_Product_Demo.mp4`: 5:45, 1920×1080, H.264, 40.6 MB, 12 chapters
  - `BriefReady_Demo_Captions.srt` / `.vtt` (40 cues)
  - `BriefReady_Demo_Thumbnail.png`
  - `BriefReady_Demo_Script.md`
- **Content:**
  - it shows the real product in two browsers, with burned-in captions and no voice-over;
  - blocked integrations are shown as blocked;
  - hidden features are not shown;
  - no Gemini output is claimed.

## 10. Dashboard integration
- A **"Watch Product Demo"** card sits on the freelancer dashboard (`OverviewPage`), including the empty state for new users.
- **Player:**
  - opens in an accessible modal (focus trap, Escape, focus return, backdrop close, body scroll lock);
  - the video loads only when Play is pressed (0 MP4 requests before);
  - has a captions track;
  - when no video URL is configured, shows "available soon" instead.
- **Configuration:** `VITE_DEMO_VIDEO_URL`, `VITE_DEMO_VIDEO_POSTER`, `VITE_DEMO_VIDEO_CAPTIONS`, `VITE_DEMO_VIDEO_DURATION` (local values in `frontend/.env.local`, git-ignored).
- **Verified:** 48/48 checks on desktop, mobile and the no-URL fallback (`qa/ui_results_dashboard_video.json`, screenshots in `qa/screenshots/dashboard_video/`).
- **Hosting recommendation:** do not commit the 40 MB MP4 (it is git-ignored). Host it on the team's CDN or object storage and set `VITE_DEMO_VIDEO_URL` in Vercel. Captions and the poster are small and can ship in `public/demo/`. **No upload was made: this needs your approval.**

## 11. Preview
- App: http://127.0.0.1:5173 (local dev server, isolated QA backend on port 8000). Register a new account; the demo card is on the dashboard.

## 12. Deployment readiness and approvals needed
**Not ready to deploy yet.** It needs:
1. **BUG-004 decision.** Choose one: a minimal "Lock scope baseline" action, a provisional baseline from confirmed requirements, or re-enabling Agreement & Tests.
2. **BUG-018 decision:** currency-aware budget ranges, or an exact-amount field.
3. **Database:** for multi-user production, consider PostgreSQL instead of a single SQLite file. BUG-019 is fixed, but under heavy concurrent writes requests can wait several seconds.
4. **Configuration:** `GEMINI_API_KEY` (all analysis currently runs in deterministic mode) and a transcription provider with credits.
5. **Approval to commit and push** these changes, and to host the video.
6. A data migration (with approval) to relabel production projects stored as `is_demo=True` before the BUG-001 fix. Without it they keep a "sample" label, although they are now safe from deletion.

## 13. Deliverables index
| Deliverable | Path |
|---|---|
| Test plan | `qa/TEST_PLAN.md` |
| Feature test matrix | `qa/FEATURE_TEST_MATRIX.md` |
| Bug report | `qa/BUG_REPORT.md` |
| Aggregated results | `qa/TEST_RESULTS.json` (built by `qa/e2e/aggregate_results.py`) |
| Raw results | `qa/api_results_final.json`, `qa/ui_results_*.json`, `qa/backend_pytest_*.txt`, `qa/api_artifacts/` |
| Screenshots / traces / recordings | `qa/screenshots/`, `qa/traces/`, `qa/recordings/` |
| Demo video, script, captions, thumbnail | `qa/demo/` |
| Final report | `qa/FINAL_QA_REPORT.md` |

`qa/recordings/`, `qa/traces/`, invitation secrets and all MP4/WebM files are git-ignored (`qa/.gitignore`, `frontend/public/demo/.gitignore`). They stay on this machine as evidence and would not be pushed with the code.
