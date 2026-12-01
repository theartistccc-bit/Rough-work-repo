// Quick look: open the demo, wait, screenshot. node scripts/peek.mjs out.png [w h] [waitMs]
import { chromium } from 'playwright';
const [out, w = 1920, h = 1080, ms = 6000] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('console', m.type(), m.text()); });
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto('http://localhost:5179/?debug');
await p.waitForTimeout(+ms);
await p.screenshot({ path: out });
console.log(await p.evaluate(() => window.__ofion?.game?.renderer?.type));
process.exit(0);
