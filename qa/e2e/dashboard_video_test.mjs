// BriefReady QA - "Watch Product Demo" dashboard card: real-browser checks on desktop and mobile + fallback.
// Usage: PW_TOOLS=<dir with node_modules/playwright> node qa/e2e/dashboard_video_test.mjs [base] [fallbackBase]
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

const require = createRequire(path.join(process.env.PW_TOOLS, 'package.json'));
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:5173';
const FALLBACK = process.argv[3] || 'http://127.0.0.1:5174';
const QA = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SHOTS = path.join(QA, 'screenshots', 'dashboard_video');
fs.mkdirSync(SHOTS, { recursive: true });
const PASSWORD = 'Bloom-QA-Pass-2026!';
const DEMO = JSON.parse(fs.readFileSync(path.join(QA, 'demo', 'compose_summary.json'), 'utf8')); // { duration: 'm:ss', total_seconds }
const results = [];
const rec = (area, test, ok, detail = '') => { results.push({ area, test, status: ok ? 'PASS' : 'FAIL', detail }); console.log(ok ? '[PASS]' : '[FAIL]', area, '::', test, detail); };

async function registerAndDismiss(page, base, tag) {
  await page.goto(base + '/register', { waitUntil: 'networkidle' });
  await page.fill('#reg-name', 'Arjun Mehta');
  await page.fill('#reg-email', `arjun.video.${tag}.${Date.now()}@bloomcart-qa.test`);
  await page.fill('#reg-password', PASSWORD);
  const c = await page.$('#reg-confirm-password, #reg-confirm'); if (c) await c.fill(PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/app/, { timeout: 20000 });
  await page.waitForTimeout(1200);
  for (const sel of ['button:has-text("Skip")', 'button:has-text("Close")', 'button[aria-label="Close tour"]']) { const b = await page.$(sel); if (b) { await b.click().catch(() => {}); await page.waitForTimeout(300); } }
}
async function createBrief(page) {
  await page.evaluate(async () => {
    const csrf = document.cookie.match(/briefready_csrf=([^;]+)/)?.[1] || '';
    await fetch('/api/briefs/analyze', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify({ name: 'BloomCart — Online Flower and Gift Delivery Platform', clientName: 'Priya Sharma', mode: 'demo',
        rawClientRequest: 'Flower and gift shop website with catalog, cart, online payments, delivery tracking and an admin dashboard. Budget ₹25,000, 15 days.' }) });
  });
}

const browser = await chromium.launch({ channel: 'msedge' });
for (const [label, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport, isMobile: label === 'mobile', hasTouch: label === 'mobile' });
  const page = await ctx.newPage();
  const mp4Requests = [];
  const consoleErrors = [];
  page.on('request', (r) => { if (/\.mp4(\?|$)/.test(r.url())) mp4Requests.push(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error' && !/401|Unauthorized/.test(m.text())) consoleErrors.push(m.text()); });
  const A = `video:${label}`;

  await registerAndDismiss(page, BASE, label);
  // Empty state (first-time freelancer)
  const emptyCard = page.locator('section[data-demo-video]');
  rec(A, 'Card shown on the empty dashboard (first-time user)', await emptyCard.isVisible().catch(() => false));

  await createBrief(page);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const card = page.locator('section[data-demo-video]');
  await card.scrollIntoViewIfNeeded();
  rec(A, 'Card shown on the populated dashboard', await card.isVisible());
  rec(A, 'Title "Watch Product Demo"', (await card.locator('h2').first().innerText()).trim() === 'Watch Product Demo');
  const badge = await card.innerText();
  rec(A, 'Duration displayed', badge.includes(DEMO.duration), badge.replace(/\s+/g, ' ').slice(0, 120));
  const poster = card.locator('img');
  rec(A, 'Thumbnail lazy-loaded', (await poster.count()) === 1 && (await poster.getAttribute('loading')) === 'lazy');
  const posterOk = await poster.evaluate((img) => img.complete && img.naturalWidth > 0).catch(() => false);
  rec(A, 'Thumbnail image loads', posterOk);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  rec(A, 'No horizontal overflow', overflow <= 1, `overflowPx=${overflow}`);
  rec(A, 'No video bytes requested before the user presses play', mp4Requests.length === 0, `mp4 requests=${mp4Requests.length}`);
  await card.screenshot({ path: path.join(SHOTS, `${label}_card.png`) });

  const play = card.getByRole('button', { name: /Play the product demo video/i });
  rec(A, 'Accessible play button with duration in its name', (await play.count()) === 1, await play.getAttribute('aria-label'));
  await play.click();
  const dialog = page.getByRole('dialog', { name: /Watch Product Demo/i });
  await dialog.waitFor({ timeout: 5000 });
  rec(A, 'Opens an accessible modal dialog (aria-modal)', (await dialog.getAttribute('aria-modal')) === 'true');
  const focusedLabel = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  rec(A, 'Focus moves to the Close button', focusedLabel === 'Close video', String(focusedLabel));
  const v = dialog.locator('video');
  const attrs = await v.evaluate((el) => ({ controls: el.controls, autoplay: el.autoplay, preload: el.preload, paused: el.paused, tracks: el.textTracks.length, kind: el.textTracks[0]?.kind, src: el.currentSrc || el.querySelector('source')?.src }));
  rec(A, 'Native controls (play/pause, volume, fullscreen), no autoplay, preload=none', attrs.controls && !attrs.autoplay && attrs.preload === 'none' && attrs.paused, JSON.stringify(attrs));
  rec(A, 'English captions track available', attrs.tracks === 1 && attrs.kind === 'captions');
  const playback = await v.evaluate(async (el) => {
    el.muted = true; // headless autoplay policy; user clicks in a real browser are not muted
    try { await el.play(); } catch (e) { return { error: String(e) }; }
    await new Promise((r) => setTimeout(r, 2500));
    const t1 = el.currentTime; el.pause(); const pausedOk = el.paused;
    el.volume = 0.4; const vol = el.volume;
    return { t1, pausedOk, vol, w: el.videoWidth, h: el.videoHeight, duration: el.duration };
  });
  rec(A, 'Video actually plays (time advances) and pauses', !playback.error && playback.t1 > 0.5 && playback.pausedOk, JSON.stringify(playback));
  rec(A, 'Volume control works', playback.vol === 0.4);
  rec(A, `Video is 1920x1080, ${DEMO.duration}`, playback.w === 1920 && playback.h === 1080 && Math.abs(playback.duration - DEMO.total_seconds) < 2, String(playback.duration));
  const fs1 = await v.evaluate(async (el) => { try { await el.requestFullscreen(); const ok = document.fullscreenElement === el; await document.exitFullscreen(); return ok; } catch (e) { return String(e); } });
  rec(A, 'Fullscreen works', fs1 === true, String(fs1));
  rec(A, 'Video requested only after opening the player', mp4Requests.length > 0, `mp4 requests=${mp4Requests.length}`);
  await page.screenshot({ path: path.join(SHOTS, `${label}_modal.png`) });
  const modalOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  rec(A, 'Modal fits the viewport', modalOverflow <= 1, `overflowPx=${modalOverflow}`);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  rec(A, 'Escape closes the dialog', (await dialog.count()) === 0);
  const back = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || '');
  rec(A, 'Focus returns to the play button', /Play the product demo video/.test(back), back);
  await play.click(); await dialog.waitFor();
  await page.mouse.click(5, 5);
  await page.waitForTimeout(300);
  rec(A, 'Clicking the backdrop closes the dialog', (await dialog.count()) === 0);
  rec(A, 'No console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  await ctx.close();
}

// Fallback: no VITE_DEMO_VIDEO_URL configured -> no broken player
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await registerAndDismiss(page, FALLBACK, 'fallback');
  const card = page.locator('section[data-demo-video]');
  await card.scrollIntoViewIfNeeded().catch(() => {});
  const text = await card.innerText().catch(() => '');
  rec('video:fallback', 'Shows "available soon" note', /available here soon/i.test(text), text.replace(/\s+/g, ' ').slice(0, 120));
  rec('video:fallback', 'No play button and no <video> element', (await card.getByRole('button').count()) === 0 && (await page.locator('video').count()) === 0);
  await card.screenshot({ path: path.join(SHOTS, 'fallback_card.png') }).catch(() => {});
  await ctx.close();
}
await browser.close();
const summary = results.reduce((a, r) => ((a[r.status] = (a[r.status] || 0) + 1), a), {});
fs.writeFileSync(path.join(QA, 'ui_results_dashboard_video.json'), JSON.stringify({ base: BASE, fallback: FALLBACK, summary, results }, null, 2));
console.log('SUMMARY', JSON.stringify(summary));
