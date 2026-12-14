# BriefReady — Product Demo Script

**Video:** `qa/demo/BriefReady_Product_Demo.mp4`. It runs 5:45 (345.7 s) at 1920×1080, H.264, 25 fps, 40.6 MB, with 12 chapters.
**Captions:** `BriefReady_Demo_Captions.srt` / `.vtt` (40 cues, English). The same text is burned into the video.
**Thumbnail:** `BriefReady_Demo_Thumbnail.png` (dashboard poster: `frontend/public/demo/BriefReady_Demo_Thumbnail.jpg`)

## How it was made
- **Real product, real clicks.** Playwright drove the local build (frontend at `http://127.0.0.1:5173`, isolated QA database) in **two separate browser contexts**:
  - Arjun Mehta, the freelancer;
  - Priya Sharma, the client, who has no account and uses only the private invitation link and access code.
- Nothing on screen is mocked. Data the app returned is shown as returned. Missing external credentials are shown as the app shows them.
- Script: `qa/e2e/record_bloomcart.mjs` (final run: 20/20 steps PASS, `qa/recordings/recording_log.json`). Composition: `qa/e2e/compose_demo.py`.
- Each segment is labelled "Freelancer view · Arjun Mehta" or "Client view · Priya Sharma (separate browser)".

## Narration and scenes
There is **no voice-over**: the narration is the on-screen caption text below. A presenter can read it aloud as a script.

| Time | Chapter | On screen | Narration (caption) |
|---|---|---|---|
| 0:00 | Opening | Title card, landing page | "Most software projects do not fail because developers cannot write code. They struggle because clients and developers begin with different expectations." · "BriefReady helps freelancers and clients establish clarity before code." |
| 0:18 | Scene 1: Initial client request | Sign-up, New Project with the client's message pasted | "Arjun Mehta, a full-stack freelancer, creates his BriefReady workspace." · "Priya Sharma (BloomCart) sends a vague request: premium website, fast delivery, ₹25,000, 15 days." · "Arjun pastes the request exactly as received — BriefReady will separate facts from assumptions." |
| 0:45 | Scene 2: AI requirement intelligence | Project Insights, Requirement Sources, Vague-Word Decoder, Ambiguity Cost Meter, Feasibility Checker, Open Decisions | Requirements split into confirmed / unclear / missing with BR-IDs. Each is linked to the client's exact words. "premium", "fast delivery", "good security" and "works smoothly" become measurable choices. Ambiguity is shown as a best/worst-case hour range (risk exposure, not a quote). Budget and deadline are checked against the scope. Assumptions are kept separate |
| 1:50 | Scene 3: Client collaboration | Invitation created (access code **blurred**) | "A one-time, expiring invitation with a private access code is generated for Priya (code hidden here)." |
| 2:04 | Scene 3: questionnaire (client browser) | Priya opens the link and answers the questions. The voice upload fails because of provider credits. She fills the budget step and submits | Answers to generated questions. **Voice:** a synthetic test voice is uploaded; the provider has no credits, so the app shows an actionable error and keeps the typed answer. **Budget:** strict cap, 2–4 weeks, phasing OK; the ranges are in US dollars, so she writes ₹25,000 and 15 days in the notes. Skipped questions stay open; an empty form is not accepted |
| 3:32 | Scene 4: Clarity loop | Client Responses, Clarification Tracker | "Priya's answers arrive in Arjun's workspace for review." · "Each requirement is re-checked: clarified, still unclear, or needs one follow-up question." |
| 3:58 | Scene 5: Scope negotiation | Scope Priorities, Project Readiness | Core e-commerce stays in the ₹25,000 MVP; extras move to phase two. Readiness shows what still blocks a confident start |
| 4:17 | Scene 6: Scope creep detection | Scope Creep Radar with Priya's request for native Android and iOS apps | The request is logged for review and never auto-approved. **Impact classification needs an approved scope baseline**, so the radar honestly shows "Ambiguous" (see BUG-004) |
| 4:37 | Scene 7: Meeting Copilot | Meeting created, fictional transcript pasted, both consent boxes ticked, analysed | The copilot extracts decisions, action items, dependencies and scope changes. Suggestions stay "needs review" until Arjun approves them |
| 5:04 | Scene 8: Development integrations | GitHub Coverage setup state | "GitHub, Jira and Google Calendar need OAuth credentials; they are not configured in this environment." |
| 5:11 | Scene 9: Final project brief | Final Brief and Markdown export, dashboard | The final brief: overview, deliverables, out-of-scope items, acceptance criteria and assumptions. The header shows **Budget ₹25,000** and **Deadline 2-4 weeks (Urgent MVP)**, Priya's own choice. The dashboard reflects the real project data |
| 5:39 | Closing | Title card | "From vague requests to clear, actionable and traceable project requirements — BriefReady brings clarity before code." |

## What the demo deliberately does not claim
- **Agreement & Tests is not shown.** It is intentionally hidden (`ENABLE_AGREEMENTS=false`).
- **Expectation Match and Change Tracker pages are not shown.** They were removed from routing by the team.
- **Voice transcription is not shown working.** It is shown as BLOCKED because the OpenAI account has no credits.
  - The audio is a synthetic test voice, not a real person or meeting.
  - The meeting transcript is fictional and pasted as text.
- **GitHub, Jira and Google are not connected.** They are shown in their real "not configured" state.
- **AI analysis ran in deterministic mode.** No `GEMINI_API_KEY` was configured. The video does not claim Gemini output.
- **No passwords, access codes, tokens or personal emails are readable.** Password fields are masked and the access code is blurred. The invitation list shows only the app's own token prefix. Account emails use the reserved `.test` domain.

## Known limitations
- Captions are English only, and there is no voice track.
- The Scope Creep Radar classification and version history cannot be shown working until BUG-004 is decided.
- Budget ranges are USD-only (BUG-018), which the caption states openly.

## Reproduce
```
# backend (isolated QA DB) and frontend running locally, then:
PW_TOOLS=<dir with playwright> node qa/e2e/record_bloomcart.mjs
python qa/e2e/compose_demo.py          # needs ffmpeg/ffprobe on PATH
```
