// BriefReady QA - extra real-browser checks: settings & language persistence, search, and BUG-001 through the UI.
// Usage: PW_TOOLS=<dir with node_modules/playwright> node qa/e2e/ui_extra_checks.mjs [base]
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

const require = createRequire(path.join(process.env.PW_TOOLS, 'package.json'));
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:5173';
const QA = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SHOTS = path.join(QA, 'screenshots', 'extra');
fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
const rec = (area, test, ok, detail = '') => { results.push({ area, test, status: ok ? 'PASS' : 'FAIL', detail }); console.log(ok ? '[PASS]' : '[FAIL]', area, '::', test, detail); };

const browser = await chromium.launch({ channel: 'msedge' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
await p.goto(BASE + '/register', { waitUntil: 'networkidle' });
await p.fill('#reg-name', 'Arjun Mehta');
await p.fill('#reg-email', `arjun.extra.${Date.now()}@bloomcart-qa.test`);
await p.fill('#reg-password', 'Bloom-QA-Pass-2026!');
const c = await p.$('#reg-confirm-password, #reg-confirm'); if (c) await c.fill('Bloom-QA-Pass-2026!');
await p.click('button[type="submit"]');
await p.waitForURL(/\/app/);
await p.waitForTimeout(1200);
for (const sel of ['button:has-text("Skip")', 'button:has-text("Close")', 'button[aria-label="Close tour"]']) { const b = await p.$(sel); if (b) { await b.click().catch(() => {}); await p.waitForTimeout(300); } }

// BUG-001 through the UI: create a project, then press "Load sample projects" -> own project must survive
const own = await p.evaluate(async () => {
  const csrf = document.cookie.match(/briefready_csrf=([^;]+)/)?.[1] || '';
  const r = await fetch('/api/briefs/analyze', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
    body: JSON.stringify({ name: 'BloomCart — Online Flower and Gift Delivery Platform', clientName: 'Priya Sharma', mode: 'demo',
      rawClientRequest: 'Flower and gift shop website with catalog, cart, online payments and delivery tracking. Budget ₹25,000, 15 days.' }) });
  return (await r.json()).id;
});
await p.goto(BASE + '/app/briefs', { waitUntil: 'networkidle' });
const loadSamples = p.getByRole('button', { name: /Load sample projects/i }).first();
if (await loadSamples.count()) {
  await loadSamples.click();
  await p.waitForTimeout(2500);
  const ids = await p.evaluate(async () => (await (await fetch('/api/briefs', { credentials: 'include' })).json()).map((b) => ({ id: b.id, isDemo: b.isDemo })));
  rec('BUG-001 (UI)', '"Load sample projects" keeps the freelancer\'s own project', ids.some((b) => b.id === own && !b.isDemo), `own=${own}; total=${ids.length}; samples=${ids.filter((b) => b.isDemo).length}`);
} else {
  // Fallback: the button lives in the sidebar/empty states; use the same API the button calls
  const ids = await p.evaluate(async () => {
    const csrf = document.cookie.match(/briefready_csrf=([^;]+)/)?.[1] || '';
    return (await (await fetch('/api/demo/reset', { method: 'POST', credentials: 'include', headers: { 'X-CSRF-Token': csrf } })).json()).map((b) => ({ id: b.id, isDemo: b.isDemo }));
  });
  rec('BUG-001 (UI)', 'Sample-project reset keeps the freelancer\'s own project (button not visible on this page; API used)', ids.some((b) => b.id === own && !b.isDemo), `own=${own}`);
}
await p.screenshot({ path: path.join(SHOTS, 'after_load_samples.png') });

// Settings persistence
await p.goto(BASE + '/app/settings', { waitUntil: 'networkidle' });
const studio = p.getByLabel(/Studio|Workspace name|Business/i).first();
const role = p.getByLabel(/Role|Title/i).first();
let studioOk = false;
if (await studio.count()) {
  await studio.fill('Arjun Mehta Studio QA');
  if (await role.count()) await role.fill('Full-Stack Developer');
  await p.getByRole('button', { name: /Save workspace/i }).first().click();
  await p.waitForTimeout(1500);
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForTimeout(800);
  studioOk = (await p.getByLabel(/Studio|Workspace name|Business/i).first().inputValue()) === 'Arjun Mehta Studio QA';
}
rec('Settings', 'Workspace settings persist after reload', studioOk);

// Language persistence
const lang = p.getByRole('combobox').filter({ hasText: /English|हिन्दी|मराठी/ }).first();
let langOk = false;
if (await lang.count()) {
  await lang.selectOption({ label: 'हिन्दी' }).catch(async () => { await lang.selectOption('hi'); });
  await p.waitForTimeout(800);
  await p.reload({ waitUntil: 'networkidle' });
  langOk = /डैशबोर्ड|सेटिंग्स/.test(await p.innerText('aside'));
  await p.evaluate(() => localStorage.setItem('briefready_language_v1', 'en'));
}
rec('Multilingual', 'Language choice persists after reload', langOk);
await p.reload({ waitUntil: 'networkidle' });

// Global search
const search = p.getByPlaceholder(/Search projects/i).first();
let searchOk = false;
if (await search.count()) {
  await search.fill('BloomCart');
  await p.waitForTimeout(1200);
  searchOk = /BloomCart/.test(await p.innerText('body'));
  await p.screenshot({ path: path.join(SHOTS, 'search.png') });
}
rec('Search', 'Top-bar search finds the BloomCart project', searchOk);

await browser.close();
const summary = results.reduce((a, r) => ((a[r.status] = (a[r.status] || 0) + 1), a), {});
fs.writeFileSync(path.join(QA, 'ui_results_extra.json'), JSON.stringify({ base: BASE, summary, results }, null, 2));
console.log('SUMMARY', JSON.stringify(summary));
