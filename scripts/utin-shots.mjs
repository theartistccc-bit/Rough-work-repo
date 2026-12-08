// Plays the Utịn slice start to finish in a headless browser like a player, screenshotting each beat,
// and reports bytes loaded before the first clip plays and any gaps with no picture between clips.
//   npx vite --port 5181 &   then   node scripts/utin-shots.mjs <outDir> <width> <height> [touch] [fail]
//   fail = lose the fishing and wrestling QTEs on purpose (to see the fail branches)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [out = 'shots', W = '844', H = '390', touch = '', failArg = ''] = process.argv.slice(2);
const PORT = process.env.PORT ?? '5181';
const fail = failArg === 'fail';
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: +W, height: +H }, hasTouch: !!touch, isMobile: !!touch, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

// bytes over the wire (encoded) until the first clip is playing
let bytes = 0, counting = true;
const byUrl = {};
page.on('requestfinished', async (r) => {
  try {
    const s = await r.sizes();
    const n = s.responseBodySize + s.responseHeadersSize;
    if (counting) { bytes += n; const k = r.url().replace(/^https?:\/\/[^/]+/, '').split('?')[0]; byUrl[k] = (byUrl[k] ?? 0) + n; }
  } catch { /* ignore */ }
});

const t0 = Date.now();
let n = 0;
const shot = async (name) => {
  n += 1;
  const file = `${out}/${String(n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file });
  console.log('shot', file, `${((Date.now() - t0) / 1000).toFixed(1)}s`);
};
const sleep = (ms) => page.waitForTimeout(ms);
// go to a world point: headless rendering is slow (Phaser smooths its clock), so stand the player near
// the target first, let the camera settle, then tap the target for real
const walkTap = async (kind) => {
  const xy = await page.evaluate(async (kind) => {
    const sc = await window.__utin.slice.xp.ready;
    const t = kind === 'npc' ? { npc: Object.keys(sc.actors).find((k) => k !== 'player') } : { hotspot: Object.keys(sc.def.hotspots)[0] };
    const a = sc.approachFor(t);
    sc.player.x = a[0]; sc.player.y = a[1];
    return t;
  }, kind);
  await sleep(1500);
  // in reach: the action key (Space) talks / goes, exactly as a player would
  await page.keyboard.press('Space');
  return xy;
};

const tapAt = (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
const tap = async (sel) => {
  const el = await page.$(sel);
  const box = await el.boundingBox();
  if (touch) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

await page.goto(`http://localhost:${PORT}/?debug${process.env.NODE_START ? `&node=${process.env.NODE_START}` : ''}`);
await page.waitForSelector('.u-begin', { timeout: 20000 });
await page.waitForFunction(() => document.querySelector('.u-screen .art')?.complete);
await sleep(600);
await shot('title');
await tap('.u-begin');

// a frame-gap watchdog: sample the top layer every 50 ms; a moment with nothing opaque is a black flash
await page.evaluate(() => {
  window.__gaps = [];
  setInterval(() => {
    const v = window.__utin.video;
    const canvasOn = document.querySelector('.u-canvas.on');
    const screenUp = !document.querySelector('.u-screen').hidden;
    const top = v.current;
    let ok = canvasOn || screenUp;
    if (!ok && top) {
      if (top.tagName === 'IMG') ok = top.complete;
      else ok = top.readyState >= 2 || !!top.poster;
    }
    if (!ok) window.__gaps.push(`${window.__utin.slice.nodeId}:${top?.tagName}:${top?.readyState}:${top?.seeking}`);
  }, 50);
});

const state = () => page.evaluate(() => {
  const u = window.__utin, s = u.slice;
  const q = (sel) => document.querySelector(sel);
  const vis = (sel) => { const e = q(sel); return !!e && !e.hidden && e.offsetParent !== null; };
  const v = u.video.current;
  return {
    node: s.nodeId,
    talk: vis('.u-talkbox') && !q('.u-talkbox').classList.contains('choices'),
    choices: vis('.u-talkbox.choices'),
    card: vis('.u-card'),
    qte: vis('.u-qte') ? q('.u-qte').className.replace('u-qte ', '').split(' ')[0] : null,
    markerIn: !!q('.u-qte .marker.in'),
    beatNow: !!q('.u-qte .beat.now:not(.hit)'),
    nextMove: q('.u-qte .mv.next')?.textContent ?? null,
    end: vis('.u-screen.end'),
    vt: v?.tagName === 'VIDEO' ? v.currentTime : -1,
    canvas: !!q('.u-canvas.on'),
  };
});

const KEY = { '↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight' };
const WRONG = { '↑': 'ArrowLeft', '↓': 'ArrowRight', '←': 'ArrowUp', '→': 'ArrowDown' };
const seen = new Set();
const once = async (key, fn) => { if (!seen.has(key)) { seen.add(key); await fn(); } };
let lastBeatPress = 0;
let holding = false;
let firstPlay = null;

for (let i = 0; i < 6000; i++) {
  const s = await state();
  if (counting && s.vt > 0.3) {
    counting = false;
    firstPlay = ((Date.now() - t0) / 1000).toFixed(1);
  }
  if (s.end) { await sleep(700); await shot('end'); break; }

  // dialogue: read it, then move on
  if (s.talk) {
    await once(`talk-${s.node}`, async () => { await sleep(500); await shot(`${s.node}-talk`); });
    await sleep(350);
    await page.keyboard.press('Space');
    continue;
  }
  if (s.card) {
    await once(`card-${s.node}`, async () => { await sleep(450); await shot(`${s.node}-card`); });
    await sleep(500);
    await page.keyboard.press('Space');
    continue;
  }
  if (s.choices) {
    await once(`choices-${s.node}`, async () => { await sleep(500); await shot(`${s.node}-choices`); });
    await sleep(400);
    if (s.node === 'fish_retry') await page.keyboard.press(fail ? 'Digit2' : 'Digit1');
    else if (s.node === 'fire_talk') await page.keyboard.press('Digit2'); // offer a yam: see what she decides
    else await page.keyboard.press('Digit1');
    continue;
  }

  if (s.node === 'intro' || s.node === 'hair') {
    if (s.qte === 'rhythm') {
      await once(`${s.node}-lead`, async () => { await sleep(300); await shot(`${s.node}-leadin`); });
      if (s.beatNow && Date.now() - lastBeatPress > 250) {
        lastBeatPress = Date.now();
        await page.keyboard.down('Space');
        await once(`${s.node}-hit`, async () => shot(`${s.node}-press`));
        await page.keyboard.up('Space');
      }
    }
    if (s.node === 'intro' && s.vt > 3.2) await once('intro-mid', () => shot('intro-mid'));
  }
  if (s.node === 'arrival' && s.vt > 2.5) await once('arrival', () => shot('arrival-banner'));

  if (s.node === 'village' && s.canvas) {
    await once('village', async () => {
      await sleep(900);
      await shot('village-explore');
      // walk with the keys a little (stick mirrors them)
      await page.keyboard.down('ArrowLeft');
      await sleep(700);
      await shot('village-walking');
      await page.keyboard.up('ArrowLeft');
      // tap on the mother to walk over and talk
      await walkTap('npc');
    });
    // once she is done, tap the creek
    const goCreek = await page.evaluate(() => /creek/i.test(document.querySelector('.u-quest .text')?.textContent ?? ''));
    if (goCreek) {
      await once('creek', async () => {
        await sleep(500);
        await shot('village-quest-creek');
        await walkTap('hotspot');
      });
    }
  }

  if (s.node === 'fishing' && s.qte === 'timing') {
    await once('fishing', async () => { await sleep(500); await shot('fishing-qte'); });
    if (fail ? !s.markerIn : s.markerIn) { await page.keyboard.press('Space'); await sleep(200); }
  }
  if (s.node === 'fish_haul' && s.qte === 'mash') {
    await once('mash', async () => { await sleep(200); await shot('fish-haul-mash'); });
    await page.keyboard.press('Space');
  }
  if (s.node === 'fish_haul' && s.vt > 5.8) await once('haul-end', () => shot('fish-haul-end'));
  if (s.node === 'market_ok' && s.vt > 0.5) {
    await once('market-toasts', async () => {
      await sleep(250);
      await shot('market-trade-toasts');
      await page.keyboard.press('KeyB');
      await sleep(300);
      await shot('market-bag');
      await page.keyboard.press('KeyB');
    });
  }

  if (s.node === 'nightfall') {
    if (!holding) {
      await sleep(400);
      await shot('nightfall-before-rest');
      await page.keyboard.down('Space');
      holding = true;
    }
    if (s.vt > 4) await once('nightfall-mid', () => shot('nightfall-holding'));
  } else if (holding) { await page.keyboard.up('Space'); holding = false; }

  if ((s.node === 'wrestle_1' || s.node === 'wrestle_2') && s.qte === 'sequence' && s.nextMove) {
    await once(s.node, async () => { await sleep(300); await shot(`${s.node}-sequence`); });
    await sleep(220);
    await page.keyboard.press(fail ? WRONG[s.nextMove] : KEY[s.nextMove]);
    await sleep(120);
  }
  if (s.node === 'wrestle_lose' && s.vt > 3) await once('lose', () => shot('wrestle-lose'));
  if (s.node === 'ini_fire' && s.vt > 4.2) await once('fire', () => shot('fire'));
  await sleep(30);
}

const gaps = await page.evaluate(() => window.__gaps);
console.log(`first clip playing after ${firstPlay}s; bytes before it: ${(bytes / 1024 / 1024).toFixed(2)} MB`);
console.log(Object.entries(byUrl).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `  ${(v / 1024).toFixed(0)} KB ${k}`).join('\n'));
console.log('picture gaps (50 ms samples):', gaps.length, [...new Set(gaps)].join(' '));
console.log('errors:', errors.length ? errors : 'none');
console.log(`total ${((Date.now() - t0) / 1000).toFixed(1)}s`);
await b.close();
