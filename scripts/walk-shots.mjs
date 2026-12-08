// Screenshots of one walk cycle in the village at phone landscape size (full frame + a close crop).
//   npx vite --port 5181 &   then   node scripts/walk-shots.mjs <outDir> <prefix> [dir]
//   dir: right (default) | up | left | down
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [out = 'shots', prefix = 'walk', dir = 'right'] = process.argv.slice(2);
const PORT = process.env.PORT ?? '5181';
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await (await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://localhost:${PORT}/?debug&node=village`);
await page.waitForSelector('.u-begin');
await page.tap('.u-begin');
await page.waitForFunction(() => document.querySelector('.u-canvas.on'), null, { timeout: 90000 });
await page.waitForTimeout(1200);
// stand on the open path below the square
const [sx, sy] = (process.env.START ?? '860,600').split(',').map(Number);
await page.evaluate(async ([x, y]) => {
  const sc = await window.__utin.slice.xp.ready;
  sc.player.x = x; sc.player.y = y;
}, [sx, sy]);
await page.waitForTimeout(1500);

const crop = () => page.evaluate(async () => {
  const sc = await window.__utin.slice.xp.ready;
  const p = sc.player;
  const [x, y] = sc.toScreen(p.x, p.y);
  const h = p.sprite.displayHeight * sc.cameras.main.zoom;
  return { x: Math.max(0, x - h * 0.9), y: Math.max(0, y - h * 1.25), width: h * 1.8, height: h * 1.45 };
});
const key = { right: 'ArrowRight', left: 'ArrowLeft', up: 'ArrowUp', down: 'ArrowDown' }[dir];
await page.screenshot({ path: `${out}/${prefix}-0-standing.png` });
await page.screenshot({ path: `${out}/${prefix}-0-standing-crop.png`, clip: await crop() });
// step the game by hand at exactly 60 fps so the shots are evenly spaced in game time
await page.evaluate(async () => {
  const xp = window.__utin.slice.xp;
  xp.game.loop.sleep();
  let t = performance.now();
  window.__step = (n) => { for (let i = 0; i < n; i++) { t += 1000 / 60; xp.game.step(t, 1000 / 60); } };
});
const SPACING = Number(process.env.SPACING ?? 8); // frames between shots
await page.keyboard.down(key);
await page.evaluate(() => window.__step(20)); // get going
for (let i = 1; i <= 6; i++) {
  const c = await crop();
  await page.screenshot({ path: `${out}/${prefix}-${i}.png` });
  await page.screenshot({ path: `${out}/${prefix}-${i}-crop.png`, clip: c });
  const f = await page.evaluate(async () => { const sc = await window.__utin.slice.xp.ready; const p = sc.player; return { x: Math.round(p.x), y: Math.round(p.y), frame: p.sprite.frame?.name, tex: p.sprite.texture.key }; });
  console.log('shot', i, JSON.stringify(f));
  await page.evaluate((n) => window.__step(n), SPACING);
}
await page.keyboard.up(key);
await page.evaluate(() => window.__step(40));
await page.screenshot({ path: `${out}/${prefix}-7-stopped.png` });
await page.screenshot({ path: `${out}/${prefix}-7-stopped-crop.png`, clip: await crop() });
console.log('errors:', errors.length ? errors : 'none');
await b.close();
