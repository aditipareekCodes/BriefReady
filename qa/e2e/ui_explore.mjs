// BriefReady QA - browser exploration: every workspace page at 3 viewports, console/network errors, overflow,
// i18n leftovers, client portal in a separate browser context. Local QA backend + Vite dev server only.
// Usage: PW_TOOLS=<dir with node_modules/playwright> node qa/e2e/ui_explore.mjs [label]
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

const require = createRequire(path.join(process.env.PW_TOOLS, 'package.json'));
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173';
const LABEL = process.argv[2] || 'before';
const QA = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SHOTS = path.join(QA, 'screenshots', LABEL);
fs.mkdirSync(SHOTS, { recursive: true });
const PASSWORD = 'Bloom-QA-Pass-2026!';
const STAMP = Date.now();
const results = [];
const rec = (area, test, status, detail = '') => {
  results.push({ area, test, status, detail: String(detail).slice(0, 600) });
  console.log(`[${status}] ${area} :: ${test} ${detail ? '- ' + String(detail).slice(0, 140) : ''}`);
};

const PAGES = ['/app', '/app/briefs', '/app/new', '/app/analysis', '/app/evidence', '/app/feasibility', '/app/ambiguity-cost',
  '/app/vague-decoder', '/app/assumption-debt', '/app/questions', '/app/clarity-loop', '/app/scope-negotiator', '/app/health-check',
  '/app/scope-creep', '/app/final-brief', '/app/github', '/app/jira', '/app/client-portal', '/app/client-responses', '/app/client-memory',
  '/app/meetings', '/app/settings', '/app/profile'];
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, tablet: { width: 768, height: 1024 }, mobile: { width: 390, height: 844 } };
const REQUEST = `Hi, I run a flower and gift business called BloomCart. I want a modern website where customers can browse flowers and gifts, place orders, make online payments and track their deliveries.

The website should look premium, attractive and professional. It should work perfectly on mobile and desktop. I also want an admin dashboard where I can manage products and orders.

I need fast delivery functionality, good security, customer notifications and something similar to popular shopping websites.

My budget is around ₹25,000 and I want the complete website ready within 15 days. Please make sure everything works smoothly.`;

function watch(page, bucket) {
  page.on('pageerror', (e) => bucket.push({ type: 'pageerror', url: page.url(), msg: e.message }));
  page.on('console', (m) => { if (m.type() === 'error') bucket.push({ type: 'console', url: page.url(), msg: m.text() }); });
  page.on('response', (r) => {
    const u = r.url();
    if (r.status() >= 500 || (r.status() >= 400 && !/\/api\/auth\/me|\/integrations\/|\/github\/|\/jira|google-meet/.test(u))) {
      bucket.push({ type: 'http', url: page.url(), msg: `${r.status()} ${r.request().method()} ${u.replace(BASE, '')}` });
    }
  });
  page.on('requestfailed', (r) => bucket.push({ type: 'requestfailed', url: page.url(), msg: `${r.failure()?.errorText} ${r.url().replace(BASE, '')}` }));
}

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];

// ---------------- Freelancer context
const fctx = await browser.newContext({ viewport: VIEWPORTS.desktop });
const fp = await fctx.newPage();
watch(fp, errors);
await fp.goto(`${BASE}/register`, { waitUntil: 'networkidle' });
await fp.screenshot({ path: path.join(SHOTS, 'register.png') });
const email = `arjun.mehta+ui${STAMP}@bloomcart-qa.test`;
await fp.fill('#reg-name', 'Arjun Mehta');
await fp.fill('#reg-email', email);
if (await fp.$('#reg-studio')) await fp.fill('#reg-studio', 'Arjun Mehta Studio');
await fp.fill('#reg-password', PASSWORD);
const confirm = await fp.$('#reg-confirm-password, #reg-confirm');
if (confirm) await confirm.fill(PASSWORD);
await fp.click('button[type="submit"]');
await fp.waitForURL(/\/app/, { timeout: 20000 }).then(() => rec('Auth', 'Register through UI lands in workspace', 'PASS', fp.url()))
  .catch(async () => { rec('Auth', 'Register through UI lands in workspace', 'FAIL', fp.url()); await fp.screenshot({ path: path.join(SHOTS, 'register_fail.png') }); });
await fp.waitForTimeout(1500);
await fp.screenshot({ path: path.join(SHOTS, 'first_login_dashboard.png') });
// Dismiss product tour if shown
for (const sel of ['button:has-text("Skip")', 'button:has-text("Close")', 'button[aria-label="Close tour"]']) {
  const b = await fp.$(sel); if (b) { await b.click().catch(() => {}); await fp.waitForTimeout(300); }
}
// Empty states (no project yet)
for (const p of ['/app', '/app/analysis', '/app/final-brief']) {
  await fp.goto(BASE + p, { waitUntil: 'networkidle' });
  await fp.screenshot({ path: path.join(SHOTS, `empty_${p.replace(/\//g, '_')}.png`) });
}
// Create project through the UI form
await fp.goto(`${BASE}/app/new`, { waitUntil: 'networkidle' });
await fp.click('button[type="submit"]');
await fp.waitForTimeout(500);
rec('Project', 'Empty create form stays on page (validation)', fp.url().endsWith('/app/new') ? 'PASS' : 'FAIL', fp.url());
await fp.fill('#brief-name', 'BloomCart — Online Flower and Gift Delivery Platform');
await fp.fill('#client-name', 'Priya Sharma');
await fp.fill('#client-email', `priya.sharma+ui${STAMP}@bloomcart-qa.test`);
await fp.fill('#target-deadline', '15 days');
await fp.fill('#budget-range', '₹25,000');
await fp.fill('#project-context', 'Thank you for sharing your requirements. Before starting development, I would like to clarify the project scope, delivery expectations, payment methods, budget and technical requirements. I will use BriefReady to identify missing information and send you a structured questionnaire.');
await fp.fill('#raw-request', REQUEST);
await fp.screenshot({ path: path.join(SHOTS, 'new_project_filled.png'), fullPage: true });
const t0 = Date.now();
await fp.click('button[type="submit"]');
await fp.waitForURL((u) => !u.pathname.endsWith('/app/new'), { timeout: 60000 })
  .then(() => rec('Project', 'Create BloomCart project via UI', 'PASS', `${fp.url()} in ${Date.now() - t0} ms`))
  .catch(() => rec('Project', 'Create BloomCart project via UI', 'FAIL', fp.url()));
await fp.waitForLoadState('networkidle');
await fp.screenshot({ path: path.join(SHOTS, 'after_create.png'), fullPage: true });

// Every page at every viewport
for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
  await fp.setViewportSize(vp);
  for (const p of PAGES) {
    const before = errors.length;
    await fp.goto(BASE + p, { waitUntil: 'networkidle' }).catch(() => {});
    await fp.waitForTimeout(400);
    const info = await fp.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      text: (document.querySelector('main') || document.body).innerText.length,
      path: location.pathname,
      unlabeled: [...document.querySelectorAll('input:not([type=hidden]),select,textarea')].filter((el) => {
        const id = el.id; return !(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || (id && document.querySelector(`label[for="${id}"]`)) || el.closest('label') || el.getAttribute('title'));
      }).length,
      iconButtons: [...document.querySelectorAll('button')].filter((b) => !b.innerText.trim() && !b.getAttribute('aria-label') && !b.getAttribute('title')).length,
    }));
    const name = `${vpName}${p.replace(/\//g, '_')}.png`;
    if (vpName === 'desktop' || ['/app', '/app/analysis', '/app/final-brief', '/app/scope-creep', '/app/client-portal', '/app/meetings', '/app/questions'].includes(p)) {
      await fp.screenshot({ path: path.join(SHOTS, name), fullPage: vpName === 'desktop' });
    }
    const newErr = errors.slice(before).filter((e) => e.type !== 'http' || !/401/.test(e.msg));
    const status = info.path !== p && p !== '/app/new' ? 'FAIL' : info.overflow > 2 ? 'FAIL' : newErr.length ? 'FAIL' : 'PASS';
    rec(`Layout:${vpName}`, p, status, `path=${info.path} overflowPx=${info.overflow} textLen=${info.text} unlabeledInputs=${info.unlabeled} iconBtnsNoName=${info.iconButtons} errors=${newErr.map((e) => e.msg).join(' | ').slice(0, 200)}`);
  }
}
await fp.setViewportSize(VIEWPORTS.desktop);

// Agreement page stays hidden
await fp.goto(`${BASE}/app/agreements`, { waitUntil: 'networkidle' });
rec('Flags', 'Agreement & Tests direct URL redirects', new URL(fp.url()).pathname === '/app' ? 'PASS' : 'FAIL', fp.url());
rec('Flags', 'Agreement & Tests not in sidebar', (await fp.$('a[href="/app/agreements"]')) ? 'FAIL' : 'PASS');

// Session persists after reload
await fp.goto(`${BASE}/app/analysis`, { waitUntil: 'networkidle' });
await fp.reload({ waitUntil: 'networkidle' });
rec('Auth', 'Session persists after refresh', new URL(fp.url()).pathname === '/app/analysis' ? 'PASS' : 'FAIL', fp.url());

// i18n sweep
const enWords = /\b(Requirements?|Project|Settings|Questions?|Client|Generate|Save|Cancel|Submit|Dashboard|Upload|Analysis|Meeting|Scope)\b/g;
for (const lang of ['hi', 'mr']) {
  await fp.evaluate((l) => localStorage.setItem('briefready_language_v1', l), lang);
  for (const p of ['/app', '/app/analysis', '/app/questions', '/app/scope-creep', '/app/final-brief', '/app/meetings', '/app/settings', '/app/client-portal']) {
    await fp.goto(BASE + p, { waitUntil: 'networkidle' });
    await fp.waitForTimeout(300);
    const chrome = await fp.evaluate(() => {
      const nodes = [...document.querySelectorAll('nav, aside, header, h1, h2, h3, button, label, th')];
      return nodes.map((n) => n.innerText).join(' \n ');
    });
    const leftovers = [...new Set((chrome.match(enWords) || []))];
    await fp.screenshot({ path: path.join(SHOTS, `i18n_${lang}${p.replace(/\//g, '_')}.png`) });
    rec(`i18n:${lang}`, p, leftovers.length ? 'FAIL' : 'PASS', leftovers.length ? `English UI words in nav/headings/buttons/labels: ${leftovers.join(', ')}` : '');
  }
}
await fp.evaluate(() => localStorage.setItem('briefready_language_v1', 'en'));

// ---------------- Client context (separate cookies)
const inv = await fp.evaluate(async () => {
  const me = await (await fetch('/api/briefs', { credentials: 'include' })).json();
  const b = me[0];
  const csrf = document.cookie.match(/briefready_csrf=([^;]+)/)?.[1];
  const r = await fetch(`/api/briefs/${b.id}/invitations`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf || '' }, body: JSON.stringify({ expiresInDays: 7, mode: 'auto' }) });
  return { status: r.status, body: await r.json() };
});
rec('Invitation', 'Create invitation from workspace session', inv.status === 201 ? 'PASS' : 'FAIL', `HTTP ${inv.status}`);
if (inv.status === 201) {
  fs.writeFileSync(path.join(QA, 'api_artifacts', '.ui_invite_secret.json'), JSON.stringify({ token: inv.body.invitationToken, code: inv.body.accessCode }));
  const cctx = await browser.newContext({ viewport: VIEWPORTS.desktop });
  const cp = await cctx.newPage();
  watch(cp, errors);
  await cp.goto(`${BASE}/client-portal/${inv.body.invitationToken}`, { waitUntil: 'networkidle' });
  await cp.screenshot({ path: path.join(SHOTS, 'client_portal_gate.png'), fullPage: true });
  const codeInput = await cp.$('input[type="text"]');
  if (codeInput) {
    await codeInput.fill('WRONG9');
    await cp.keyboard.press('Enter');
    await cp.waitForTimeout(1200);
    await cp.screenshot({ path: path.join(SHOTS, 'client_portal_wrong_code.png') });
    rec('Client portal', 'Wrong access code shows an error', (await cp.innerText('body')).match(/invalid|incorrect|wrong|not valid|didn/i) ? 'PASS' : 'FAIL');
    await codeInput.fill(inv.body.accessCode);
    await cp.keyboard.press('Enter');
    await cp.waitForTimeout(2500);
    await cp.screenshot({ path: path.join(SHOTS, 'client_portal_questionnaire.png'), fullPage: true });
    rec('Client portal', 'Access code opens questionnaire', (await cp.$$('textarea')).length > 0 ? 'PASS' : 'FAIL', `${(await cp.$$('textarea')).length} textareas`);
    for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
      await cp.setViewportSize(vp);
      await cp.waitForTimeout(300);
      const ov = await cp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      await cp.screenshot({ path: path.join(SHOTS, `client_portal_${vpName}.png`) });
      rec(`Layout:${vpName}`, 'client portal questionnaire', ov > 2 ? 'FAIL' : 'PASS', `overflowPx=${ov}`);
    }
  }
  await cctx.close();
}

fs.writeFileSync(path.join(QA, `ui_results_${LABEL}.json`), JSON.stringify({ base: BASE, label: LABEL, results, errors }, null, 2).replace(/client-portal\/[A-Za-z0-9_-]{16,}/g, 'client-portal/<token-redacted>'));
const sum = results.reduce((a, r) => ((a[r.status] = (a[r.status] || 0) + 1), a), {});
console.log('SUMMARY', JSON.stringify(sum), 'errors captured:', errors.length);
await browser.close();
