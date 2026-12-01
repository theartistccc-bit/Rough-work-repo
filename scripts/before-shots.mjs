import { chromium } from 'playwright';
const out = process.argv[2];
const b = await chromium.launch({ args: ['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist'] });
for (const [name, vp, touch] of [['desktop-1920x1080', { width: 1920, height: 1080 }, false], ['phone-844x390', { width: 844, height: 390 }, true]]) {
  const p = await b.newPage({ viewport: vp, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
  await p.goto('http://localhost:5179/?debug' + (touch ? '&touch' : ''));
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${out}/before-title-${name}.png` });
  await p.click('[data-a=new]');
  await p.waitForTimeout(6500);
  for (let i = 0; i < 8; i++) { await p.keyboard.press('Space'); await p.waitForTimeout(250); }
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/before-village-${name}.png` });
  await p.close();
}
await b.close();
