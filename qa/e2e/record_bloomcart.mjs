// BriefReady QA - recorded BloomCart walkthrough (real app, real clicks) with on-screen captions.
// Two independent browser contexts: freelancer (Arjun) and client (Priya). Videos: 1920x1080 WebM.
// Secrets (password, access code, invitation token) are never shown: password fields are masked by the browser,
// the access code and invitation link are blurred on screen.
// Usage: PW_TOOLS=<dir with node_modules/playwright> node qa/e2e/record_bloomcart.mjs
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

const require = createRequire(path.join(process.env.PW_TOOLS, 'package.json'));
const { chromium } = require('playwright');

process.on('unhandledRejection', (e) => console.log('[warn] unhandled', String(e).slice(0, 200)));
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173';
const QA = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const OUT = path.join(QA, 'recordings');
fs.mkdirSync(OUT, { recursive: true });
const SIZE = { width: 1920, height: 1080 };
const PASSWORD = 'Bloom-QA-Pass-2026!';
const STAMP = Date.now();
const SAMPLE = path.join(QA, 'e2e', 'sample_budget_en.wav');
const log = { freelancer: [], client: [], steps: [] };

const REQUEST = `Hi, I run a flower and gift business called BloomCart. I want a modern website where customers can browse flowers and gifts, place orders, make online payments and track their deliveries.

The website should look premium, attractive and professional. It should work perfectly on mobile and desktop. I also want an admin dashboard where I can manage products and orders.

I need fast delivery functionality, good security, customer notifications and something similar to popular shopping websites.

My budget is around ₹25,000 and I want the complete website ready within 15 days. Please make sure everything works smoothly.`;
const REPLY = 'Thank you for sharing your requirements. Before starting development, I would like to clarify the project scope, delivery expectations, payment methods, budget and technical requirements. I will use BriefReady to identify missing information and send you a structured questionnaire.';
const TRANSCRIPT = `Client: I want customers to receive flowers on the same day.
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
Client: I will provide the required account details.`;
// Realistic answers, mapped onto the ACTUAL generated questions by topic keywords.
const ANSWERS = [
  [/goal|primary|objective/i, 'Let customers in Thane and Mulund order fresh flower bouquets, customized gift boxes, chocolates and greeting cards online.'],
  [/launch date|deadline|timeline|v1 launch/i, 'A functional MVP within 15 days. Budget is ₹25,000 for the initial version; additional features can be considered separately.'],
  [/modern website|browse|catalog|requirement 2/i, 'Approximately 100 products initially. Guest checkout is sufficient for the first version; customer accounts can be added later. Payments: UPI, cards and cash on delivery.'],
  [/fast delivery|security|requirement 6/i, 'Fast delivery means same-day delivery for orders placed before 2 PM, in Thane, Mulund and nearby Mumbai locations. No real-time GPS — order status updates are enough for v1.'],
  [/design|brand/i, 'Pastel pink and white branding, mobile-first and simple.'],
  [/materials|assets|provide/i, 'I will provide product photos and our logo. I will manage products and orders myself using the admin dashboard.'],
  [/sign in|login|account/i, 'Guest checkout is sufficient for the first version. Customer accounts can be added later.'],
  [/anything else|users|workflow/i, 'I will manage products and orders using the admin dashboard.'],
];

function rel(ctxLog, t0) { return (Date.now() - t0) / 1000; }

async function setupOverlay(page) {
  await page.addStyleTag({ content: `
    #qa-cap{position:fixed;left:50%;bottom:34px;transform:translateX(-50%);max-width:1300px;z-index:2147483647;
      background:rgba(23,27,60,.92);color:#fff;font:600 26px/1.35 'Segoe UI',Inter,sans-serif;padding:14px 28px;border-radius:16px;
      box-shadow:0 12px 40px rgba(0,0,0,.25);text-align:center;pointer-events:none}
    #qa-card{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;
      background:linear-gradient(135deg,#171b3c 0%,#3b3486 55%,#7769d8 100%);color:#fff;font-family:'Segoe UI',Inter,sans-serif;text-align:center;padding:80px}
    #qa-card h1{font-size:64px;margin:0 0 18px;font-weight:700;letter-spacing:-.5px} #qa-card p{font-size:30px;margin:0;max-width:1300px;opacity:.92;line-height:1.4}
    #qa-card small{margin-top:28px;font-size:20px;opacity:.7}
    .qa-blur{filter:blur(8px)!important}
    [data-demo-video]{display:none!important}` }).catch(() => {});
}
async function caption(page, who, t0, text, ms = 3200) {
  await setupOverlay(page);
  await page.evaluate((txt) => {
    let el = document.getElementById('qa-cap');
    if (!el) { el = document.createElement('div'); el.id = 'qa-cap'; document.body.appendChild(el); }
    el.textContent = txt;
  }, text).catch(() => {});
  const start = rel(null, t0);
  await page.waitForTimeout(ms);
  log[who].push({ start, end: rel(null, t0), text });
}
async function clearCaption(page) { await page.evaluate(() => document.getElementById('qa-cap')?.remove()).catch(() => {}); }
async function card(page, who, t0, title, sub, ms = 3500, small = '') {
  // A card injected while the app is still navigating (e.g. the redirect after sign-up) is wiped
  // before it paints, so wait for the page to settle, retry once, and record whether it was shown.
  let shown = false;
  for (let attempt = 0; attempt < 2 && !shown; attempt++) {
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await setupOverlay(page);
    shown = await page.evaluate(([a, b, c]) => {
      document.getElementById('qa-cap')?.remove();
      const el = document.createElement('div'); el.id = 'qa-card';
      el.innerHTML = `<h1></h1><p></p><small></small>`; el.querySelector('h1').textContent = a; el.querySelector('p').textContent = b; el.querySelector('small').textContent = c;
      document.body.appendChild(el);
      return true;
    }, [title, sub, small]).catch(() => false);
    if (shown) { await page.waitForTimeout(300); shown = await page.locator('#qa-card').count().then((n) => n > 0).catch(() => false); }
  }
  const start = rel(null, t0);
  await page.waitForTimeout(ms);
  await page.evaluate(() => document.getElementById('qa-card')?.remove()).catch(() => {});
  log[who].push({ start, end: rel(null, t0), text: `${title} — ${sub}`, card: true, shown });
}
async function scrollThrough(page, steps = 6, dy = 380, pause = 650) {
  for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, dy); await page.waitForTimeout(pause); }
}
async function blurSecrets(page, secrets) {
  await setupOverlay(page);
  await page.evaluate((list) => {
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n; while ((n = walk.nextNode())) { if (list.some((s) => s && n.nodeValue.includes(s))) n.parentElement?.classList.add('qa-blur'); }
    document.querySelectorAll('input').forEach((i) => { if (list.some((s) => s && i.value.includes(s))) i.classList.add('qa-blur'); });
  }, secrets).catch(() => {});
}
async function step(name, fn) {
  const t = Date.now();
  try { await fn(); log.steps.push({ name, status: 'PASS', ms: Date.now() - t }); console.log('[PASS]', name); }
  catch (e) { log.steps.push({ name, status: 'FAIL', ms: Date.now() - t, error: String(e).slice(0, 400) }); console.log('[FAIL]', name, String(e).slice(0, 200)); }
}
async function clickText(page, re, opts = {}) {
  const loc = page.getByRole('button', { name: re }).first();
  await loc.scrollIntoViewIfNeeded({ timeout: 8000 });
  await loc.click({ timeout: 8000, ...opts });
}
async function nav(page, href) {
  const link = page.locator(`aside a[href="${href}"]`).first();
  if (await link.count()) { await link.click(); } else { await page.goto(BASE + href); }
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(900);
}

const browser = await chromium.launch({ channel: 'msedge', headless: true, slowMo: 40 });
const F = await browser.newContext({ viewport: SIZE, recordVideo: { dir: OUT, size: SIZE } });
const fp = await F.newPage();
const tF = Date.now();
let token = '';
let code = '';

await step('F01 Opening card + landing page', async () => {
  await fp.goto(BASE + '/', { waitUntil: 'networkidle' });
  await card(fp, 'freelancer', tF, 'BriefReady', 'Most software projects do not fail because developers cannot write code. They struggle because clients and developers begin with different expectations.', 6000, 'Clarity before code · BloomCart walkthrough · fictional demo data');
  await caption(fp, 'freelancer', tF, 'BriefReady helps freelancers and clients establish clarity before code.', 3000);
  await scrollThrough(fp, 4, 450, 600);
  await clearCaption(fp);
});
await step('F02 Register freelancer Arjun Mehta', async () => {
  // Shown on the freshly loaded register page: on the scrolled landing page the card never painted.
  await fp.goto(BASE + '/register', { waitUntil: 'networkidle' });
  await card(fp, 'freelancer', tF, 'Scene 1', 'Initial client request', 2600);
  await caption(fp, 'freelancer', tF, 'Arjun Mehta, a full-stack freelancer, creates his BriefReady workspace.', 1500);
  await fp.fill('#reg-name', 'Arjun Mehta');
  await fp.fill('#reg-email', `arjun.mehta+demo${STAMP}@bloomcart-qa.test`);
  if (await fp.$('#reg-studio')) await fp.fill('#reg-studio', 'Arjun Mehta Studio');
  await fp.fill('#reg-password', PASSWORD);
  const c = await fp.$('#reg-confirm-password, #reg-confirm'); if (c) await c.fill(PASSWORD);
  await fp.click('button[type="submit"]');
  await fp.waitForURL(/\/app/, { timeout: 20000 });
  await fp.waitForTimeout(1500);
  for (const sel of ['button:has-text("Skip")', 'button:has-text("Close")', 'button[aria-label="Close tour"]']) { const b = await fp.$(sel); if (b) { await b.click().catch(() => {}); await fp.waitForTimeout(300); } }
  await clearCaption(fp);
});
await step('F03 Create BloomCart project from the vague request', async () => {
  await nav(fp, '/app/new');
  await caption(fp, 'freelancer', tF, 'Priya Sharma (BloomCart) sends a vague request: premium website, fast delivery, ₹25,000, 15 days.', 2500);
  await fp.fill('#brief-name', 'BloomCart — Online Flower and Gift Delivery Platform');
  await fp.fill('#client-name', 'Priya Sharma');
  await fp.fill('#target-deadline', '15 days');
  await fp.fill('#budget-range', '₹25,000');
  await fp.fill('#project-context', REPLY);
  await fp.locator('#raw-request').pressSequentially(REQUEST.slice(0, 160), { delay: 8 });
  await fp.fill('#raw-request', REQUEST);
  await fp.locator('#raw-request').scrollIntoViewIfNeeded();
  await caption(fp, 'freelancer', tF, 'Arjun pastes the request exactly as received — BriefReady will separate facts from assumptions.', 3000);
  await fp.click('button[type="submit"]');
  await fp.waitForURL((u) => !u.pathname.endsWith('/app/new'), { timeout: 60000 });
  await fp.waitForLoadState('networkidle');
  await clearCaption(fp);
});
await step('F04 Requirement intelligence: insights + evidence', async () => {
  await card(fp, 'freelancer', tF, 'Scene 2', 'AI requirement intelligence', 2600, 'This run uses BriefReady\'s deterministic engine because no Gemini API key is configured');
  await nav(fp, '/app/analysis');
  await caption(fp, 'freelancer', tF, 'Requirements are split into confirmed, unclear and missing — each with a stable BR-ID.', 3200);
  await scrollThrough(fp, 6, 420, 700);
  await nav(fp, '/app/evidence');
  await caption(fp, 'freelancer', tF, 'Requirement Sources: every requirement is linked to the client\'s exact words.', 3200);
  await scrollThrough(fp, 4, 420, 700);
  await clearCaption(fp);
});
await step('F05 Vague-Word Decoder', async () => {
  await nav(fp, '/app/vague-decoder');
  await clickText(fp, /Scan Request Notes/i);
  await fp.waitForTimeout(2500);
  await caption(fp, 'freelancer', tF, 'Vague words like “premium”, “fast delivery”, “good security” and “works smoothly” become measurable choices.', 3600);
  await scrollThrough(fp, 7, 420, 700);
  await clearCaption(fp);
});
await step('F06 Ambiguity Cost Meter', async () => {
  await nav(fp, '/app/ambiguity-cost');
  await clickText(fp, /Recalculate Exposure/i).catch(() => {});
  await fp.waitForTimeout(2000);
  await caption(fp, 'freelancer', tF, 'Unresolved ambiguity is shown as a best-case / worst-case hour range — risk exposure, not a quote.', 3600);
  await scrollThrough(fp, 4, 420, 700);
  await clearCaption(fp);
});
await step('F07 Feasibility & contradictions', async () => {
  await nav(fp, '/app/feasibility');
  await clickText(fp, /Run Full Feasibility Check/i).catch(() => {});
  await fp.waitForTimeout(3000);
  await caption(fp, 'freelancer', tF, 'Budget and deadline are checked against the requested scope, with trade-off options.', 3600);
  await scrollThrough(fp, 6, 420, 750);
  await clearCaption(fp);
});
await step('F08 Open decisions', async () => {
  await nav(fp, '/app/assumption-debt');
  await caption(fp, 'freelancer', tF, 'Open Decisions keeps assumptions separate from confirmed requirements.', 3000);
  await scrollThrough(fp, 3, 420, 700);
  await clearCaption(fp);
});
await step('F09 Create client invitation', async () => {
  await card(fp, 'freelancer', tF, 'Scene 3', 'Client collaboration', 2600);
  const inv = await fp.evaluate(async () => {
    const briefs = await (await fetch('/api/briefs', { credentials: 'include' })).json();
    const csrf = document.cookie.match(/briefready_csrf=([^;]+)/)?.[1] || '';
    const r = await fetch(`/api/briefs/${briefs[0].id}/invitations`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ expiresInDays: 7, mode: 'auto' }) });
    return r.json();
  });
  token = inv.invitationToken; code = inv.accessCode;
  if (!token) throw new Error('invitation not created');
  await nav(fp, '/app/client-portal');
  await blurSecrets(fp, [code, token]);
  await caption(fp, 'freelancer', tF, 'A one-time, expiring invitation with a private access code is generated for Priya (code hidden here).', 3800);
  await blurSecrets(fp, [code, token]);
  await clearCaption(fp);
});
log.splitAfterInvitation = rel(null, tF);

// ---------------- Client context
const C = await browser.newContext({ viewport: SIZE, recordVideo: { dir: OUT, size: SIZE } });
const cp = await C.newPage();
const tC = Date.now();
await step('C01 Client opens invitation and enters access code', async () => {
  await cp.goto(`${BASE}/client-portal/${token}`, { waitUntil: 'networkidle' });
  await setupOverlay(cp);
  await cp.addStyleTag({ content: 'input.font-mono{filter:blur(8px)!important}' });
  await caption(cp, 'client', tC, 'Priya opens the private link in her own browser — no account needed.', 3000);
  await cp.fill('input.font-mono', code);
  await clickText(cp, /Open Project Questions/i);
  await cp.waitForTimeout(2500);
  if (!(await cp.locator('textarea').count())) {
    // Transient network error seen once under heavy local load: retry once, like a user would, and record it.
    log.portalRetry = (await cp.innerText('body')).slice(0, 300);
    await clickText(cp, /Open Project Questions/i);
    await cp.locator('textarea').first().waitFor({ timeout: 15000 });
  }
  await clearCaption(cp);
});
await step('C02 Client answers the generated questions', async () => {
  await caption(cp, 'client', tC, 'She answers the questions BriefReady generated from the gaps in her own request.', 3000);
  const areas = cp.locator('textarea');
  const n = await areas.count();
  for (let i = 0; i < n; i++) {
    const ta = areas.nth(i);
    const prompt = await ta.evaluate((el) => {
      let p = el.parentElement;
      while (p && !/Question \d+ of \d+/.test(p.innerText)) {
        if (/Request something new/.test(p.innerText)) return null; // the separate change-request form
        p = p.parentElement;
      }
      return p ? p.innerText.split('\n').find((l) => l.trim().endsWith('?') || l.includes('?')) || p.innerText.slice(0, 200) : null;
    });
    if (prompt === null) continue; // not a question (e.g. the separate "Change requests" box): leave it empty
    const ans = (ANSWERS.find(([re]) => re.test(prompt)) || [null, 'Not sure yet — happy to discuss on a call.'])[1];
    await ta.scrollIntoViewIfNeeded();
    await ta.fill(ans);
    await cp.waitForTimeout(350);
  }
  await clearCaption(cp);
});
await step('C03 Audio upload on a question (real provider)', async () => {
  const fileInput = cp.locator('input[type="file"]').nth(1);
  await fileInput.scrollIntoViewIfNeeded().catch(() => {});
  await fileInput.setInputFiles(SAMPLE);
  await cp.waitForTimeout(1200);
  const btn = cp.getByRole('button', { name: /^Transcribe/i }).first();
  await btn.scrollIntoViewIfNeeded();
  await caption(cp, 'client', tC, 'Voice answers: Priya uploads a short recording (synthetic test voice) and clicks Transcribe.', 2600);
  await btn.click();
  await cp.waitForTimeout(6000);
  const body = await cp.innerText('body');
  const blocked = /no remaining credits|quota|not configured|not available/i.test(body);
  await caption(cp, 'client', tC, blocked
    ? 'Honest result: the configured speech provider has no credits, so BriefReady shows an actionable error and keeps her typed answer.'
    : 'The transcript appears in this question’s editable answer box.', 4500);
  log.transcription = blocked ? 'BLOCKED (provider quota)' : 'transcribed';
  await clearCaption(cp);
});
await step('C04 Client completes remaining steps and submits', async () => {
  for (let s = 0; s < 4; s++) {
    await clickText(cp, /^Continue$/i);
    await cp.waitForTimeout(1500);
    if (s === 1) {
      // Budget step: Priya genuinely answers. The ranges are US-dollar only, so she leaves the range
      // at "Not sure yet" and states her rupee budget and 15-day deadline in the notes.
      await cp.locator('select:has(option[value="somewhat_flexible"])').selectOption('strict');
      await cp.locator('select:has(option[value="1-2 months"])').selectOption('2-4 weeks (Urgent MVP)');
      await cp.locator('select:has(option[value="open_to_it"])').first().selectOption('yes');
      const notes = cp.getByPlaceholder(/fixed launch events/i);
      await notes.scrollIntoViewIfNeeded();
      await notes.fill('Budget is ₹25,000 for the MVP and I need it within 15 days. Extra features can come in a later phase.');
      log.budgetStep = { flexibility: 'strict', timeline: '2-4 weeks (Urgent MVP)', range: 'Not sure yet (USD-only options)', notes: '₹25,000 / 15 days' };
      await caption(cp, 'client', tC, 'Budget & timeline: a strict cap, 2–4 weeks, phasing OK. The ranges are in US dollars, so she writes ₹25,000 and 15 days in the notes.', 3600);
    }
    await scrollThrough(cp, 2, 400, 500);
  }
  await caption(cp, 'client', tC, 'Review & submit. Questions she is unsure about can be skipped and stay open for follow-up; an empty form is not accepted.', 3000);
  await clickText(cp, /Submit Clarification Form/i);
  await cp.waitForTimeout(3500);
  await caption(cp, 'client', tC, 'Submitted. Arjun is notified in his workspace.', 2600);
  await clearCaption(cp);
});
await C.close();
log.clientVideo = await cp.video().path();

// ---------------- Freelancer again
log.resumeFreelancer = rel(null, tF);
await step('F10 Clarity loop after client answers', async () => {
  await fp.bringToFront();
  await card(fp, 'freelancer', tF, 'Scene 4', 'Clarity loop', 2600);
  await nav(fp, '/app/client-responses');
  await caption(fp, 'freelancer', tF, 'Priya’s answers arrive in Arjun’s workspace for review.', 3000);
  await scrollThrough(fp, 4, 420, 700);
  const approve = fp.getByRole('button', { name: /Approve/i }).first();
  if (await approve.count()) { await approve.scrollIntoViewIfNeeded(); await approve.click().catch(() => {}); await fp.waitForTimeout(2500); }
  const tLedger = Date.now();
  await nav(fp, '/app/clarity-loop');
  // Measure how long the ledger shows its loading state (run 9 showed ~15 s once while the API answered in <0.1 s).
  await fp.getByText(/Loading requirement clarification ledger/i).waitFor({ state: 'hidden', timeout: 45000 }).catch(() => {});
  log.clarityLedgerLoadMs = Date.now() - tLedger;
  await clickText(fp, /Re-evaluate Responses/i).catch((e) => { log.reEvaluateClick = String(e).slice(0, 120); });
  await fp.waitForTimeout(3000);
  await caption(fp, 'freelancer', tF, 'Each requirement is re-checked: clarified, still unclear, or needs one follow-up question.', 3600);
  await scrollThrough(fp, 6, 420, 700);
  await clearCaption(fp);
});
await step('F11 Scope priorities (MVP vs phase 2)', async () => {
  await card(fp, 'freelancer', tF, 'Scene 5', 'Scope negotiation', 2600);
  await nav(fp, '/app/scope-negotiator');
  await caption(fp, 'freelancer', tF, 'Must-have vs later: core e-commerce stays in the ₹25,000 MVP; extras move to phase two.', 3600);
  await scrollThrough(fp, 5, 420, 700);
  await nav(fp, '/app/health-check');
  await caption(fp, 'freelancer', tF, 'Project Readiness summarises what is still blocking a confident start.', 3000);
  await scrollThrough(fp, 3, 420, 700);
  await clearCaption(fp);
});
await step('F12 Scope Creep Radar', async () => {
  await card(fp, 'freelancer', tF, 'Scene 6', 'Scope creep detection', 2600);
  await nav(fp, '/app/scope-creep');
  await caption(fp, 'freelancer', tF, 'New request from Priya: “Please develop a native Android and iOS application too.”', 3000);
  const newBtn = fp.getByRole('button', { name: /Log a new request/i }).first();
  if (await newBtn.count()) { await newBtn.click().catch(() => {}); await fp.waitForTimeout(800); }
  await fp.fill('#sg-title', 'Native Android and iOS apps');
  if (await fp.$('#sg-by')) await fp.fill('#sg-by', 'Priya Sharma');
  await fp.fill('#sg-text', 'Please develop a native Android and iOS application too.');
  await fp.locator('#sg-text').press('Tab');
  const submit = fp.locator('form button[type="submit"]').last();
  await submit.scrollIntoViewIfNeeded(); await submit.click();
  await fp.waitForTimeout(3500);
  await caption(fp, 'freelancer', tF, 'The request is logged for review and never auto-approved into the scope. Impact classification needs an approved scope baseline.', 4500);
  await scrollThrough(fp, 4, 420, 700);
  await clearCaption(fp);
});
await step('F13 Meeting Copilot (pasted fictional transcript)', async () => {
  await card(fp, 'freelancer', tF, 'Scene 7', 'Meeting Copilot', 2600, 'Fictional transcript pasted as text — not a recording of a real meeting');
  await nav(fp, '/app/meetings');
  await clickText(fp, /Add recording or transcript/i);
  await fp.waitForTimeout(900);
  await fp.getByLabel(/Meeting Title/i).fill('BloomCart scope call');
  await fp.getByLabel(/Duration in minutes/i).fill('20');
  await clickText(fp, /^Create meeting$/i);
  await fp.waitForTimeout(2500);
  await fp.getByRole('tab', { name: /Paste text/i }).click();
  await fp.waitForTimeout(600);
  const ta = fp.locator('textarea').last();
  await ta.scrollIntoViewIfNeeded();
  await ta.fill(TRANSCRIPT);
  await fp.getByLabel(/All participants consented/i).check();
  await fp.getByLabel(/I understand and am authorized/i).check();
  await caption(fp, 'freelancer', tF, 'With participant consent confirmed, the copilot extracts decisions, action items, dependencies and scope changes.', 3500);
  await clickText(fp, /Upload and analyze/i);
  await fp.waitForFunction(() => !/Analyzing/.test(document.body.innerText), null, { timeout: 60000 }).catch(() => {});
  await fp.waitForTimeout(2500);
  await scrollThrough(fp, 8, 420, 800);
  await caption(fp, 'freelancer', tF, 'Suggestions stay “needs review” until Arjun approves them — nothing changes the brief silently.', 3600);
  await clearCaption(fp);
});
await step('F14 Integrations status (honest)', async () => {
  await card(fp, 'freelancer', tF, 'Scene 8', 'Development integrations', 2400);
  await nav(fp, '/app/github');
  await caption(fp, 'freelancer', tF, 'GitHub, Jira and Google Calendar need OAuth credentials; they are not configured in this environment.', 3600);
  await clearCaption(fp);
});
await step('F15 Final project brief', async () => {
  await card(fp, 'freelancer', tF, 'Scene 9', 'Final project brief', 2600);
  await nav(fp, '/app/final-brief');
  await caption(fp, 'freelancer', tF, 'The final brief: overview, deliverables, out-of-scope items, acceptance criteria and assumptions.', 3600);
  await scrollThrough(fp, 10, 420, 800);
  const exp = fp.getByRole('button', { name: /Export \.md/i }).first();
  if (await exp.count()) {
    const [dl] = await Promise.all([fp.waitForEvent('download', { timeout: 8000 }).catch(() => null), exp.click()]);
    if (dl) { const p = path.join(QA, 'recordings', 'BloomCart_final_brief.md'); await dl.saveAs(p); log.exported = p; }
  }
  await clearCaption(fp);
});
await step('F16 Dashboard + closing', async () => {
  await nav(fp, '/app');
  await caption(fp, 'freelancer', tF, 'The dashboard reflects the real BloomCart project data.', 3200);
  await scrollThrough(fp, 5, 420, 700);
  await card(fp, 'freelancer', tF, 'BriefReady', 'From vague requests to clear, actionable and traceable project requirements — BriefReady brings clarity before code.', 6000);
});
await F.close();
log.freelancerVideo = await fp.video().path();
await browser.close();

const vids = fs.readdirSync(OUT).filter((f) => f.endsWith('.webm')).map((f) => ({ f, t: fs.statSync(path.join(OUT, f)).mtimeMs })).sort((a, b) => a.t - b.t);
fs.writeFileSync(path.join(OUT, 'recording_log.json'), JSON.stringify({ ...log, videos: vids.map((v) => v.f) }, null, 2));
console.log('videos:', vids.map((v) => v.f).join(', '));
