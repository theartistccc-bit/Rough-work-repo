// Fishing from the canoe, drawn in the painting: the line goes out, the float bobs, a bite,
// then pull while the marker is in the green (rules: systems/fishing).
import Phaser from 'phaser';
import { stepMarker, resolveCast } from '../../systems/fishing/fishing.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function rodTip(s) {
  const p = s.player;
  const [fx, fy] = s.def.fishing.rod;
  const dir = p.sprite.flipX ? -1 : 1;
  return [p.x + dir * Math.abs(fx) * p.sprite.displayHeight, p.y + fy * p.sprite.displayHeight];
}

function ensureRig(s) {
  if (s.rig) return s.rig;
  const line = s.add.graphics().setDepth(9995);
  const float = s.add.image(0, 0, 'dot').setTint(0xf4e6c8).setScale(0.5).setDepth(9996);
  const rig = { line, float, fx: 0, fy: 0, out: false, dip: 0 };
  s.extra.push(line, float);
  s.onFrame = (dt, t) => {
    line.clear();
    if (!rig.out) { float.setVisible(false); return; }
    float.setVisible(true);
    const bob = Math.sin(t * 3) * 1.5 + rig.dip;
    float.setPosition(rig.fx, rig.fy + bob);
    const [tx, ty] = rodTip(s);
    line.lineStyle(1.4, 0xf2e8d4, 0.75);
    const curve = new Phaser.Curves.QuadraticBezier(
      new Phaser.Math.Vector2(tx, ty),
      new Phaser.Math.Vector2((tx + rig.fx) / 2, Math.max(ty, rig.fy) + 30 - rig.tension * 40),
      new Phaser.Math.Vector2(rig.fx, rig.fy + bob),
    );
    curve.draw(line, 24);
  };
  rig.tension = 0;
  s.rig = rig;
  return rig;
}

function ripple(s, x, y, big = false) {
  for (let i = 0; i < (big ? 3 : 1); i++) {
    const r = s.add.image(x, y, 'ring').setDepth(4).setTint(0xf0f4ff).setAlpha(0.7).setScale(0.02, 0.008);
    s.tweens.add({ targets: r, scaleX: big ? 0.5 : 0.28, scaleY: big ? 0.16 : 0.09, alpha: 0, delay: i * 220, duration: 1300, onComplete: () => r.destroy() });
  }
}

function splash(s, x, y, n = 14) {
  const e = s.add.particles(x, y, 'dot', {
    speed: { min: 40, max: 140 }, angle: { min: 220, max: 320 }, gravityY: 320, lifespan: 700,
    scale: { start: 0.35, end: 0.05 }, tint: 0xeaf3ff, alpha: { start: 0.9, end: 0 }, emitting: false,
  }).setDepth(9997);
  e.explode(n);
  s.time.delayedCall(900, () => e.destroy());
}

/** One cast: resolves { hit, quality }. */
export async function fishCast(s, hud, params, info, D) {
  const rig = ensureRig(s);
  const [fx0, fy0] = s.def.fishing.float;
  const target = [fx0 + Phaser.Math.Between(-40, 40), fy0 + Phaser.Math.Between(-12, 12)];
  hud.setObjective(`Fishing · ${info.caught} of ${info.want}`);
  // cast: the float flies out
  const [tx, ty] = rodTip(s);
  rig.out = true;
  rig.dip = 0;
  await new Promise((resolve) => s.tweens.addCounter({
    from: 0, to: 1, duration: 650, ease: 'Sine.easeOut',
    onUpdate: (tw) => {
      const k = tw.getValue();
      rig.fx = tx + (target[0] - tx) * k;
      rig.fy = ty + (target[1] - ty) * k - Math.sin(k * Math.PI) * 120;
    },
    onComplete: resolve,
  }));
  ripple(s, rig.fx, rig.fy + 4);
  hud.gameStrip(`<div class="g-wait">Watch the float…</div>`);
  await wait(900 + Math.random() * 1700);
  // a bite
  rig.dip = 7;
  ripple(s, rig.fx, rig.fy + 4, true);
  s.cameras.main.shake(120, 0.0015);
  return new Promise((resolve) => {
    const g = hud.gameStrip(`
      <div class="g-label">A bite! Pull when the marker is in the green.</div>
      <div class="g-bar"><i class="zone" style="left:${params.zoneStart}%;width:${params.zoneWidth}%"></i><b class="mk"></b></div>
      <button class="d-btn big g-act">Pull <small>E · Space · tap</small></button>`);
    const mk = g.querySelector('.mk');
    let st = { pos: 0, dir: 1 }, over = false, last = performance.now();
    const tick = (now) => {
      if (over) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      st = stepMarker(st.pos, st.dir, params.speed, dt);
      mk.style.left = `${st.pos}%`;
      rig.dip = 7 + Math.sin(now / 60) * 2;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const press = (e) => {
      if (over) return;
      if (e?.type === 'keydown' && !['KeyE', 'Space', 'Enter'].includes(e.code)) return;
      e?.preventDefault?.();
      over = true;
      removeEventListener('keydown', press);
      const r = resolveCast(params, st.pos);
      g.querySelector('.g-bar').classList.add(r.hit ? 'good' : 'bad');
      setTimeout(() => { hud.closeGame(); resolve(r); }, 380);
    };
    g.querySelector('.g-act').addEventListener('click', press);
    addEventListener('keydown', press);
  });
}

/** Show what came out of the water. */
export async function fishResult(s, hud, fish, texts, D) {
  const rig = s.rig;
  const from = [rig.fx, rig.fy];
  rig.out = false;
  if (!fish) {
    splash(s, from[0], from[1], 6);
    hud.toast(texts[0] ?? 'Nothing this time.');
    await wait(700);
    return;
  }
  splash(s, from[0], from[1], 18);
  ripple(s, from[0], from[1], true);
  const p = s.player;
  const icon = s.add.image(from[0], from[1], s.textures.exists('icon_fish') ? 'icon_fish' : 'dot').setDepth(9998).setScale(0.05);
  await new Promise((resolve) => s.tweens.addCounter({
    from: 0, to: 1, duration: 900, ease: 'Sine.easeInOut',
    onUpdate: (tw) => {
      const k = tw.getValue();
      icon.x = from[0] + (p.x - from[0]) * k;
      icon.y = from[1] + (p.y - p.height * 0.6 - from[1]) * k - Math.sin(k * Math.PI) * 160;
      icon.setScale(0.05 + 0.4 * Math.sin(k * Math.PI) + 0.05 * k).setRotation(k * 6);
    },
    onComplete: resolve,
  }));
  icon.destroy();
  hud.toast(`+1 ${D.items[fish].name}`, 'good');
  await wait(300);
}
