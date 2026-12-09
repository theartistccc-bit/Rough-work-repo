// Plays the whole presentation demo in a headless browser like a (quick) player and screenshots each beat.
//   npx vite --port 5179 &   then   node scripts/demo-shots.mjs <outDir> <width> <height> [prefix] [touch] [scene]
// scene = N starts at the Nth scene (earlier ones fast-forwarded) and stops when that scene ends.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [out = 'shots', W = '1920', H = '1080', prefix = 'after', touch = '', sceneArg = ''] = process.argv.slice(2);
const only = sceneArg !== '';
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: +W, height: +H }, hasTouch: !!touch, isMobile: !!touch });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const t0 = Date.now();
await page.goto(`http://localhost:5179/?debug${only ? `&scene=${sceneArg}` : ''}`);
const shots = new Set();
let n = only ? Number(sceneArg) * 10 : 0;
const shot = async (name) => {
  if (shots.has(name)) return;
  shots.add(name);
  n += 1;
  const file = `${out}/${prefix}-${String(n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('shot', file, `${((Date.now() - t0) / 1000).toFixed(1)}s`);
};

await page.waitForSelector('.d-title .begin:not([disabled])', { timeout: 60000 });
await page.waitForTimeout(1500);
if (!only || sceneArg === '0') await shot('title');
await page.click('.d-title .begin');
let firstScene = null;

const state = () => page.evaluate(() => {
  const c = window.__ofion.ctx, s = c.scene;
  const q = (sel) => document.querySelector(sel);
  return {
    scene: s.sceneId,
    dialog: c.dialog.open,
    choices: !!q('.d-choices'),
    typing: c.dialog.typing,
    speaker: q('.d-name')?.textContent ?? (q('.d-dialog.narration') ? 'narration' : ''),
    text: q('.d-text')?.textContent ?? '',
    barter: !!q('.d-panel.barter'),
    game: !q('.d-game')?.hidden ? (q('.g-bar') ? 'fish' : q('.g-track') ? 'braid' : q('.g-tug') ? 'wrestle' : 'wait') : null,
    controls: s.controls, target: s.target, end: !!q('.d-screen.end:not([hidden])'),
    title: q('.d-card.show h2')?.textContent ?? '',
  };
});

let lastScene = null, sceneLines = 0, guard = 0, braidShot = false, wrestleShots = 0, fishShots = 0;
while (guard++ < 4000) {
  const st = await state();
  if (st.end) { await page.waitForTimeout(1300); await shot('end'); break; }
  if (st.scene !== lastScene) {
    if (only && firstScene && st.scene) break;
    lastScene = st.scene; sceneLines = 0;
  }
  if (!firstScene && (st.dialog || st.controls || st.game)) firstScene = st.scene;
  const key = `${st.scene}`;
  if (st.dialog && st.choices) {
    await page.waitForTimeout(400);
    await shot(`${key}-choice-${st.speaker || 'you'}`.replace(/\s+/g, '_'));
    await page.click('.d-choices button');
    continue;
  }
  if (st.dialog) {
    if (st.typing) { await page.waitForTimeout(500); continue; }
    sceneLines += 1;
    if (sceneLines <= 2 || /Nkoyo|Ekanem|Asuquo/.test(st.speaker)) await shot(`${key}-talk-${st.speaker || 'narration'}`.replace(/\s+/g, '_'));
    await page.keyboard.press('Space');
    await page.waitForTimeout(120);
    continue;
  }
  if (st.barter) {
    await page.waitForTimeout(400);
    await shot(`${key}-barter-open`);
    // ask for one yam, offer all fish
    await page.click('.d-goods:first-of-type li:first-child [data-d="1"]').catch(() => {});
    const offers = await page.$$('.d-cols section:last-child .d-goods li');
    for (const li of offers) {
      const nm = await li.$eval('.nm', (e) => e.textContent);
      if (/Tilapia|Mullet|Mudfish/.test(nm)) { const plus = await li.$('[data-d="1"]'); await plus.click(); await page.waitForTimeout(50); const again = await li.$('[data-d="1"]:not([disabled])'); if (again) await again.click(); }
    }
    await page.waitForTimeout(300);
    await shot(`${key}-barter-offer`);
    await page.click('.d-panel-row .d-btn:first-child');
    await page.waitForTimeout(500);
    await shot(`${key}-barter-reply`);
    await page.click('.d-panel-row .d-btn:last-child');
    continue;
  }
  if (st.game === 'fish') {
    if (fishShots++ < 1) await shot(`${key}-fishing-bite`);
    // wait until the marker is in the green, then pull
    await page.waitForFunction(() => {
      const z = document.querySelector('.g-bar .zone'), m = document.querySelector('.g-bar .mk');
      if (!z || !m) return true;
      const l = parseFloat(z.style.left), w = parseFloat(z.style.width), p = parseFloat(m.style.left);
      return p > l + w * 0.3 && p < l + w * 0.7;
    }, null, { timeout: 8000, polling: 16 }).catch(() => {});
    await page.keyboard.press('Space');
    await page.waitForTimeout(500);
    if (fishShots === 1) await shot(`${key}-fish-caught`);
    continue;
  }
  if (st.game === 'braid') {
    await page.waitForFunction(() => {
      const dots = [...document.querySelectorAll('.g-track .beat:not(.ok):not(.miss)')];
      if (!dots.length || document.querySelector('.d-game').hidden) return true;
      return dots.some((d) => { const x = new DOMMatrix(getComputedStyle(d).transform).m41; return Math.abs(x - 46) < 12; });
    }, null, { timeout: 4000, polling: 16 }).catch(() => {});
    if (!braidShot) { braidShot = true; await shot(`${key}-braiding`); }
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
    continue;
  }
  if (st.game === 'wrestle') {
    for (let i = 0; i < 12; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(45); }
    if (wrestleShots++ === 4) await shot(`${key}-wrestling`);
    continue;
  }
  if (st.controls && st.target) {
    await page.waitForTimeout(1600);
    await shot(`${key}-objective-${JSON.stringify(st.target).replace(/\W+/g, '')}`);
    // walk there for real (pathfinding), then act
    await page.evaluate(() => {
      const s = window.__ofion.ctx.scene;
      const t = s.target;
      s.goTo(s.approachFor(t));
    });
    await page.waitForTimeout(1400);
    await shot(`${key}-walking-${JSON.stringify(st.target).replace(/\W+/g, '')}`);
    await page.waitForFunction(() => !window.__ofion.ctx.scene.player?.walking, null, { timeout: 15000 }).catch(() => {});
    await page.evaluate(() => { const s = window.__ofion.ctx.scene; s.interact(s.target); });
    continue;
  }
  if (st.title && st.title !== lastScene + 'T') { await page.waitForTimeout(250); await shot(`${key}-arrive`); }
  await page.waitForTimeout(150);
}
console.log('total', ((Date.now() - t0) / 1000).toFixed(1), 's');
console.log('errors', JSON.stringify(errors));
process.exit(0);
