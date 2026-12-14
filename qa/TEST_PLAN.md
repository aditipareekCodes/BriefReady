# BriefReady — End-to-End QA Test Plan

## 1. Scope and goal
Verify that BriefReady works for a realistic freelancer–client engagement from the first vague message to the final project brief, using the real application (real clicks, real API calls), then fix verified bugs and re-test.

**Scenario (fictional data only)**
- Freelancer: **Arjun Mehta**, full-stack developer, 3 years' experience.
- Client: **Priya Sharma**, owner of **BloomCart** (flowers and gifts, Thane / Mulund / Mumbai).
- Initial request: an online flower and gift store, "premium", "fast delivery", "works perfectly on mobile", **₹25,000** budget, **15 days**.
- Later scope pressure: colour change, loyalty points, native Android and iOS apps, "make it better and more advanced", live GPS tracking, AI recommendations.

## 2. Environments
| Environment | Use | Rules applied |
|---|---|---|
| Local backend | FastAPI on `http://127.0.0.1:8000`, isolated SQLite DB `backend/qa_test.db`, `DEV_OTP_PREVIEW=true` | All functional testing and every bug fix. No production data |
| Local frontend | Vite on `http://127.0.0.1:5173` (proxy `/api` → local backend); fallback instance on 5174 without a demo-video URL | Browser tests, recordings, dashboard video tests |
| Deployed site | https://brief-ready-sand.vercel.app | Read-only GET checks only (bundle, `/api/health`, feature flag). No accounts created, no data written |

Repository: `C:\Users\saiki\Downloads\BriefReady-Push`, branch `feature/shruti-audio-fix` @ `9c2da4f` (same content as `origin/main` `8045432`), verified before any change. No commit, push, merge or deploy was made.

## 3. Test accounts
- Created fresh for every run on the **local QA DB only**: `arjun.mehta+demo<timestamp>@bloomcart-qa.test` (freelancer). The client uses the invitation link and access code (no account).
- `.test` is a reserved domain, so nothing can be delivered to a real person. The password exists only as a constant in the QA scripts and is masked in every recording.
- No existing or production user account was accessed.

## 4. Approach
| Layer | Tool | What it proves |
|---|---|---|
| API end-to-end | `qa/e2e/api_bloomcart_flow.py` (httpx, 152 checks) | Every feature's behaviour and data with two separate sessions (freelancer, client). Outputs `qa/api_results_final.json` and `qa/api_artifacts/*.json` |
| UI exploration and regression | `qa/e2e/ui_explore.mjs` (Playwright, Edge) | Pages render real data, navigation, hidden-feature redirect, session persistence, overflow at 4 viewports, EN/HI/MR text, console errors |
| Extra UI checks | `qa/e2e/ui_extra_checks.mjs` | BUG-001 in a browser session, settings and language persistence, global search |
| Recorded walkthrough | `qa/e2e/record_bloomcart.mjs` | The full story in two independent browser contexts with captions; 20 steps must pass |
| Dashboard demo video | `qa/e2e/dashboard_video_test.mjs` | Card, player, captions, keyboard and focus handling, lazy loading, fallback, desktop and mobile |
| Backend unit and integration | `pytest` (existing suite + `backend/tests/test_qa_regressions.py`) | No regressions; each fixed bug has a regression test |
| Static | `tsc -b`, `npm run build`, `oxlint`, `npm run i18n:check` | Type safety, build, lint, translation parity |

## 5. Rules followed
- **Agreement & Tests** stays hidden (`ENABLE_AGREEMENTS=false` unchanged). It is verified as hidden, never demonstrated.
- External services are reported as **BLOCKED** when credentials, credits or an authorized test project are missing. They are never mocked into a pass: Gemini, OpenAI transcription, SMTP, Google, GitHub and Jira.
- Only the provider's real error is recorded, and the app's handling of that error is tested on its own.
- Page loading alone is never counted as a pass: each check asserts on data or behaviour.
- Secrets are masked or blurred in screenshots and videos: access code, invitation token and password.

## 6. Status definitions
| Status | Meaning |
|---|---|
| PASS | Behaviour verified with evidence |
| FAIL | Verified defect (linked to a BUG id) |
| BLOCKED | Cannot be verified without external credentials, credits or an authorized test project |
| NOT TESTED | Not exercised in this QA; reason stated |
| INTENTIONALLY DISABLED | Hidden or removed by the team on purpose; verified as hidden |

## 7. Entry and exit criteria
- **Entry:** repository and branch verified; isolated QA DB; baseline test results captured (`backend_pytest_initial.txt`, `api_results_before_fixes.json`, `ui_results_before.json`).
- **Exit:**
  - every feature has a status and evidence;
  - every verified bug is fixed and re-tested, or documented with a proposed solution when it needs approval;
  - the full backend suite passes;
  - the recorded walkthrough passes all 20 steps;
  - the demo video is integrated and tested on the dashboard.
