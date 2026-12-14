// Quick browser smoke test: INR/USD exact budget (BUG-018) and Lock Scope Baseline panels (BUG-004).
// Local QA stack only, fresh fictional account. Usage: PW_TOOLS=<dir> node qa/e2e/smoke_baseline_budget.mjs
import { createRequire } from 'module';
import path from 'path';
const require = createRequire(path.join(process.env.PW_TOOLS, 'package.json'));
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:5173';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name} ${detail}`); };

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const F = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const fp = await F.newPage();
await fp.goto(BASE + '/');
const email = `arjun.smoke${Date.now()}@bloomcart-qa.test`;
const reg = await fp.request.post(BASE + '/api/auth/register', { data: { fullName: 'Arjun Mehta', email, password: 'Bloom-QA-Pass-2026!', confirmPassword: 'Bloom-QA-Pass-2026!' } });
const csrf = (await reg.json()).csrfToken;
const H = { 'X-CSRF-Token': csrf };
const brief = await (await fp.request.post(BASE + '/api/briefs/analyze', { headers: H, data: { name: 'BloomCart', clientName: 'Priya Sharma', budgetRange: '15 days', targetDeadline: '15 days',
  rawClientRequest: 'Hi, I run a flower and gift business called BloomCart. I want a modern website where customers can browse products, place orders and pay online. My budget is around Rs 25,000 and I need it in 15 days.', mode: 'demo' } })).json();
const newInvite = async () => (await fp.request.post(BASE + `/api/briefs/${brief.id}/invitations`, { headers: H, data: { expiresInDays: 7, mode: 'demo' } })).json();

// ---- Client: questionnaire with exact INR budget
const inv1 = await newInvite();
const C = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const cp = await C.newPage();
await cp.goto(BASE + `/client-portal/${inv1.invitationToken}`, { waitUntil: 'networkidle' });
await cp.getByPlaceholder(/A7K9P2/i).fill(inv1.accessCode);
await cp.getByRole('button', { name: /Open Project Questions/i }).click();
await cp.locator('textarea').first().waitFor({ timeout: 20000 });
await cp.locator('textarea').first().fill('Fresh bouquets and gift boxes.');
for (let i = 0; i < 2; i++) { await cp.getByRole('button', { name: /^Continue$/ }).click(); await cp.waitForTimeout(600); }
const exact = cp.locator('#portal-budget-exact');
check('Budget step shows exact amount + currency', (await exact.count()) === 1 && (await cp.locator('#portal-budget-currency').inputValue()) === 'INR');
await exact.fill('25000');
await cp.locator('#portal-budget-currency').selectOption('USD');
const notSureSelected = await cp.getByRole('button', { name: /^Not sure yet$/ }).evaluate((b) => b.className.includes('bg-[#20254b]'));
check('Typing an exact amount deselects the ranges', !notSureSelected);
await cp.locator('#portal-budget-currency').selectOption('INR');
await cp.getByRole('button', { name: /^\$10,000 - \$20,000$/ }).click();
check('Choosing a range clears the exact amount', (await exact.inputValue()) === '');
await exact.fill('25,000');
check('Amount input keeps digits only', (await exact.inputValue()) === '25000');
for (let i = 0; i < 2; i++) { await cp.getByRole('button', { name: /^Continue$/ }).click(); await cp.waitForTimeout(600); }
check('Review step shows ₹25,000', (await cp.innerText('body')).includes('₹25,000'));
await cp.getByRole('button', { name: /Submit Clarification Form/i }).click();
await cp.waitForTimeout(3000);
const b2 = await (await fp.request.get(BASE + `/api/briefs/${brief.id}`)).json();
check('Brief budget becomes ₹25,000 after submit', b2.budgetRange === '₹25,000', `budgetRange=${b2.budgetRange}`);
check('No baseline card before the freelancer locks', (await cp.getByText(/Approve the agreed scope/i).count()) === 0);

// ---- Freelancer: lock baseline
await fp.goto(BASE + '/app/scope-creep', { waitUntil: 'networkidle' });
// New accounts get the product tour; dismiss it like a user would.
const skipTour = fp.getByRole('button', { name: /Skip Tutorial/i });
if (await skipTour.isVisible().catch(() => false)) await skipTour.click();
await fp.waitForTimeout(500);
const lockBtn = fp.getByRole('button', { name: /Lock scope baseline/i });
await lockBtn.waitFor({ timeout: 20000 });
check('Lock panel visible while no baseline', await lockBtn.isVisible());
await lockBtn.click();
await fp.getByText(/waiting for your client/i).waitFor({ timeout: 15000 }).then(() => check('Freelancer sees "waiting for your client"', true)).catch(() => check('Freelancer sees "waiting for your client"', false));

// ---- Client: approve in a fresh invitation (the first one was used)
const inv2 = await newInvite();
const C2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const cp2 = await C2.newPage();
await cp2.goto(BASE + `/client-portal/${inv2.invitationToken}`, { waitUntil: 'networkidle' });
await cp2.getByPlaceholder(/A7K9P2/i).fill(inv2.accessCode);
await cp2.getByRole('button', { name: /Open Project Questions/i }).click();
const card = cp2.locator('div', { has: cp2.getByRole('heading', { name: /Approve the agreed scope/i }) }).last();
await card.waitFor({ timeout: 20000 }).catch(() => {});
const cardText = (await card.count()) ? await cp2.innerText('body') : '';
check('Client sees "Approve the agreed scope" with the budget', (await card.count()) === 1 && cardText.includes('Budget: ₹25,000'), '');
await cp2.getByRole('button', { name: /Approve this scope/i }).click();
await cp2.getByText(/approved by you and your freelancer/i).waitFor({ timeout: 15000 }).then(() => check('Client approval confirmed', true)).catch(() => check('Client approval confirmed', false));

// ---- Freelancer: radar now has the baseline
await fp.reload({ waitUntil: 'networkidle' });
await fp.waitForTimeout(1500);
check('Radar uses the approved baseline (lock panel gone)', (await fp.getByRole('button', { name: /Lock scope baseline/i }).count()) === 0 && !(await fp.innerText('body')).includes('No approved scope'));
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`SUMMARY pass=${results.length - failed} fail=${failed}`);
process.exit(failed ? 1 : 0);
