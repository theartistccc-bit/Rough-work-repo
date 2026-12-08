// Screenshots of one full walk cycle in the village at phone landscape size (844x390), full frame
// plus a close crop, with the game stepped by hand at exactly 60 fps.
//   npx vite --port 5181 &   then   node scripts/walk-shots.mjs <outDir> <prefix> [right|left|up|down]
//   env: START=x,y (where he starts)  SHOTS=8 (per stride)  GIF=1 (also every 2nd frame, for a GIF)
//        DUMP=1 (save the baked walk textures)  PORT=5181
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const [out = 'shots', prefix = 'walk', dir = 'right'] = process.argv.slice(2);
const PORT = process.env.PORT ?? '5181';
const SHOTS = Number(process.env.SHOTS ?? 8);
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME ?? undefined, args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await (await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://localhost:${PORT}/?debug&node=village`);
await page.waitForSelector('.u-begin');
await page.tap('.u-begin');
await page.waitForFunction(() => document.querySelector('.u-canvas.on'), null, { timeout: 90000 });
await page.waitForTimeout(1200);
const defaults = { left: '880,600', right: '600,600', down: '520,470', up: '520,560' };
const [sx, sy] = (process.env.START ?? defaults[dir]).split(',').map(Number);
await page.evaluate(async ([x, y]) => {
  const sc = await window.__utin.slice.xp.ready;
  sc.player.x = x; sc.player.y = y;
}, [sx, sy]);
await page.waitForTimeout(3000); // let the camera settle on him

if (process.env.DUMP) {
  const urls = await page.evaluate(async (dumpKey) => {
    const sc = await window.__utin.slice.xp.ready;
    return Object.fromEntries(sc.textures.getTextureKeys().filter((k) => k.includes(dumpKey))
      .map((k) => [k, sc.textures.get(k).getSourceImage().toDataURL('image/png')]));
  }, process.env.DUMPKEY ?? '__walk');
  for (const [k, u] of Object.entries(urls)) writeFileSync(`${out}/${k}.png`, Buffer.from(u.split(',')[1], 'base64'));
}

const crop = () => page.evaluate(async () => {
  const sc = await window.__utin.slice.xp.ready;
  const p = sc.player;
  const [x, y] = sc.toScreen(p.x, p.y);
  const h = p.baseH * p.scale * sc.cameras.main.zoom;
  return { x: Math.max(0, x - h * 0.75), y: Math.max(0, y - h * 1.15), width: h * 1.5, height: h * 1.3 };
});
const state = () => page.evaluate(async () => {
  const sc = await window.__utin.slice.xp.ready;
  const p = sc.player;
  return { x: +p.x.toFixed(1), y: +p.y.toFixed(1), frame: p.sprite.frame?.name, tex: p.sprite.texture.key, phase: +p.gait.phase.toFixed(3), amp: +(p.gait.amp ?? 1).toFixed(2), flip: p.sprite.flipX };
});
const key = { right: 'ArrowRight', left: 'ArrowLeft', up: 'ArrowUp', down: 'ArrowDown' }[dir];
await page.screenshot({ path: `${out}/${prefix}-0-standing-crop.png`, clip: await crop() });
await page.evaluate(async () => {
  const xp = window.__utin.slice.xp;
  xp.game.loop.sleep();
  let t = performance.now();
  window.__step = (n) => { for (let i = 0; i < n; i++) { t += 1000 / 60; xp.game.step(t, 1000 / 60); } };
});
await page.keyboard.down(key);
await page.evaluate(() => window.__step(30)); // get going
// how many game frames one stride takes, so the shots cover exactly one cycle
const p0 = (await state()).phase;
await page.evaluate(() => window.__step(10));
const p1 = (await state()).phase;
// drawn strips have no gait phase: STRIDE_FRAMES (default 40) game frames per cycle
const perStride = p1 !== p0 ? (2 * Math.PI) / ((p1 - p0) / 10) : Number(process.env.STRIDE_FRAMES ?? 40);
console.log('frames per stride', perStride.toFixed(1), 'steps/s', (120 / perStride).toFixed(2));
for (let i = 1; i <= SHOTS; i++) {
  const c = await crop();
  if (i === Math.ceil(SHOTS / 2)) await page.screenshot({ path: `${out}/${prefix}-full.png` });
  await page.screenshot({ path: `${out}/${prefix}-${i}-crop.png`, clip: c });
  console.log('shot', i, JSON.stringify(await state()));
  const want = Math.round((i * perStride) / SHOTS) - Math.round(((i - 1) * perStride) / SHOTS);
  await page.evaluate((n) => window.__step(n), want);
}
if (process.env.GIF) {
  const n = Math.round(perStride / 2);
  for (let i = 0; i < n; i++) {
    await page.screenshot({ path: `${out}/${prefix}-gif-${String(i).padStart(3, '0')}.png`, clip: await crop() });
    await page.evaluate(() => window.__step(2));
  }
}
await page.keyboard.up(key);
for (let i = 1; i <= 4; i++) {
  await page.evaluate(() => window.__step(5));
  await page.screenshot({ path: `${out}/${prefix}-stop${i}-crop.png`, clip: await crop() });
  console.log('stop', i, JSON.stringify(await state()));
}
await page.evaluate(() => window.__step(40));
await page.screenshot({ path: `${out}/${prefix}-stopped-crop.png`, clip: await crop() });
console.log('end', JSON.stringify(await state()));
console.log('errors:', errors.length ? errors : 'none');
await b.close();
