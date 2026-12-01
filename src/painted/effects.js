// Life on top of the painting: mist, glints, fire, lamps, fireflies, dust in light, stars, birds.
// Everything is cheap: soft dots and a few particle emitters, so a low-end phone keeps 60 fps.
import Phaser from 'phaser';

const rnd = Phaser.Math.FloatBetween;
const hex = (c) => Phaser.Display.Color.HexStringToColor(c).color;

/** Generated textures shared by all scenes. */
export function makeTextures(scene) {
  const T = scene.textures;
  const radial = (key, size, stops) => {
    if (T.exists(key)) return;
    const t = T.createCanvas(key, size, size);
    const c = t.getContext();
    const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [o, col] of stops) g.addColorStop(o, col);
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
    t.refresh();
  };
  radial('soft', 128, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]);
  radial('dot', 16, [[0, 'rgba(255,255,255,1)'], [0.5, 'rgba(255,255,255,0.6)'], [1, 'rgba(255,255,255,0)']]);
  radial('shadow', 128, [[0, 'rgba(0,0,0,0.85)'], [0.5, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]);
  radial('puff', 256, [[0, 'rgba(255,255,255,0.6)'], [0.5, 'rgba(255,255,255,0.25)'], [1, 'rgba(255,255,255,0)']]);
  if (!T.exists('flame')) {
    const t = T.createCanvas('flame', 32, 48);
    const c = t.getContext();
    const g = c.createRadialGradient(16, 32, 0, 16, 30, 22);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.7)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(16, 0);
    c.bezierCurveTo(30, 22, 30, 46, 16, 46);
    c.bezierCurveTo(2, 46, 2, 22, 16, 0);
    c.fill();
    t.refresh();
  }
  if (!T.exists('ray')) {
    const t = T.createCanvas('ray', 64, 256);
    const c = t.getContext();
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 256);
    const side = c.createLinearGradient(0, 0, 64, 0);
    side.addColorStop(0, 'rgba(0,0,0,1)');
    side.addColorStop(0.5, 'rgba(0,0,0,0)');
    side.addColorStop(1, 'rgba(0,0,0,1)');
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = side;
    c.fillRect(0, 0, 64, 256);
    t.refresh();
  }
  if (!T.exists('bird')) {
    const t = T.createCanvas('bird', 40, 16);
    const c = t.getContext();
    c.strokeStyle = 'rgba(30,22,20,0.9)';
    c.lineWidth = 2.2;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(2, 4); c.quadraticCurveTo(11, 3, 20, 12); c.quadraticCurveTo(29, 3, 38, 4);
    c.stroke();
    t.refresh();
  }
  if (!T.exists('ring')) {
    const t = T.createCanvas('ring', 128, 128);
    const c = t.getContext();
    c.strokeStyle = 'rgba(255,255,255,1)';
    c.lineWidth = 5;
    c.beginPath(); c.arc(64, 64, 58, 0, Math.PI * 2); c.stroke();
    t.refresh();
  }
}

function pointIn(poly) {
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const geom = new Phaser.Geom.Polygon(poly.flat());
  for (let i = 0; i < 40; i++) {
    const x = rnd(Math.min(...xs), Math.max(...xs)), y = rnd(Math.min(...ys), Math.max(...ys));
    if (geom.contains(x, y)) return [x, y];
  }
  return [xs[0], ys[0]];
}

/**
 * Build a scene's effects. Returns { update(dt, t), setNight(v), destroy() }.
 * night: 0 = day, 1 = full night (village fades between them).
 */
export function addEffects(scene, def, size) {
  const fx = def.effects ?? {};
  const parts = [];
  const ticks = [];
  const nightOnly = [];
  const dayOnly = [];
  const add = (o) => { parts.push(o); return o; };

  if (fx.sun) {
    const s = add(scene.add.image(fx.sun.x, fx.sun.y, 'soft').setBlendMode('ADD').setTint(hex(fx.sun.color)).setDepth(1).setScale(fx.sun.r / 40));
    ticks.push((dt, t) => s.setAlpha(fx.sun.alpha * (0.85 + 0.15 * Math.sin(t * 0.7))));
  }

  if (fx.moon) {
    const m = add(scene.add.image(fx.moon.x, fx.moon.y, 'soft').setBlendMode('ADD').setTint(0xcfe0ff).setScale(fx.moon.r / 28).setDepth(1));
    ticks.push((dt, t) => m.setAlpha(0.35 + 0.05 * Math.sin(t * 0.5)));
  }

  if (fx.stars) {
    for (let i = 0; i < fx.stars.count; i++) {
      const [x, y] = pointIn(fx.stars.poly);
      const st = add(scene.add.image(x, y, 'dot').setBlendMode('ADD').setScale(rnd(0.15, 0.35)).setDepth(1));
      const ph = rnd(0, 6), sp = rnd(0.8, 2.4);
      ticks.push((dt, t) => st.setAlpha(0.25 + 0.6 * Math.max(0, Math.sin(t * sp + ph))));
    }
  }

  if (fx.mist) {
    const m = fx.mist;
    const [x0, x1] = m.xRange ?? [-200, size.w + 200];
    for (let i = 0; i < m.count; i++) {
      const p = add(scene.add.image(rnd(x0, x1), rnd(m.band[0], m.band[1]), 'puff')
        .setTint(hex(m.color)).setScale(rnd(2.2, 3.6), rnd(0.5, 0.9)).setDepth(2));
      const ph = rnd(0, 6), base = m.alpha * rnd(0.6, 1), v = m.speed * rnd(0.6, 1.4);
      ticks.push((dt, t) => {
        p.x += v * dt;
        if (p.x - p.displayWidth / 2 > x1 + 100) p.x = x0 - p.displayWidth / 2;
        p.setAlpha(base * (0.75 + 0.25 * Math.sin(t * 0.25 + ph)) * (scene.mistFade ?? 1));
      });
    }
  }

  if (fx.glints) {
    for (let i = 0; i < fx.glints.count; i++) {
      const [x, y] = pointIn(fx.glints.poly);
      const g = add(scene.add.image(x, y, 'dot').setBlendMode('ADD').setTint(hex(fx.glints.color)).setScale(rnd(0.25, 0.6), rnd(0.12, 0.2)).setDepth(2));
      const ph = rnd(0, 6), sp = rnd(1.5, 3.5);
      ticks.push((dt, t) => g.setAlpha(Math.pow(Math.max(0, Math.sin(t * sp + ph)), 8) * 0.9));
      dayOnly.push(g);
    }
  }

  if (fx.rays) {
    for (const r of fx.rays) {
      const ray = add(scene.add.image(r.x, r.y, 'ray').setOrigin(0.5, 0).setDisplaySize(r.w, r.h).setAngle(r.angle).setBlendMode('ADD').setTint(0xffe2b0).setDepth(9000));
      ticks.push((dt, t) => ray.setAlpha(r.alpha * (0.7 + 0.3 * Math.sin(t * 0.4))));
    }
  }

  if (fx.motes) {
    for (let i = 0; i < fx.motes.count; i++) {
      const [x, y] = pointIn(fx.motes.poly);
      const d = add(scene.add.image(x, y, 'dot').setBlendMode('ADD').setTint(hex(fx.motes.color)).setScale(rnd(0.12, 0.3)).setDepth(9001));
      const ph = rnd(0, 6), vx = rnd(-4, 4), vy = rnd(-3, 3);
      const home = [x, y];
      ticks.push((dt, t) => {
        d.x = home[0] + Math.sin(t * 0.3 + ph) * 18 + vx * Math.sin(t * 0.11);
        d.y = home[1] + Math.cos(t * 0.23 + ph) * 14 + vy * Math.cos(t * 0.13);
        d.setAlpha(0.15 + 0.35 * Math.max(0, Math.sin(t * 0.7 + ph)));
      });
    }
  }

  for (const f of fx.fires ?? []) {
    const s = f.scale;
    const glow = add(scene.add.image(f.x, f.y - 30 * s, 'soft').setBlendMode('ADD').setTint(0xff8a3a).setScale(7 * s).setDepth(8999));
    const ground = add(scene.add.image(f.x, f.y + 10 * s, 'soft').setBlendMode('ADD').setTint(0xff9a4a).setScale(9 * s, 3 * s).setDepth(3));
    const flames = add(scene.add.particles(f.x, f.y, 'flame', {
      x: { min: -26 * s, max: 26 * s }, y: { min: -8 * s, max: 4 * s },
      speedY: { min: -110 * s, max: -55 * s }, speedX: { min: -12 * s, max: 12 * s },
      lifespan: { min: 420, max: 820 }, scale: { start: 1.3 * s, end: 0.1 * s },
      alpha: { start: 0.85, end: 0 }, tint: [0xffd27a, 0xff9a3a, 0xff6a2a], blendMode: 'ADD',
      frequency: 30, quantity: 2,
    }).setDepth(f.y + 1));
    const embers = add(scene.add.particles(f.x, f.y - 30 * s, 'dot', {
      x: { min: -20 * s, max: 20 * s },
      speedY: { min: -160 * s, max: -70 * s }, speedX: { min: -30 * s, max: 30 * s },
      accelerationX: { min: -20, max: 20 },
      lifespan: { min: 900, max: 2200 }, scale: { start: 0.35 * Math.max(0.6, s), end: 0 },
      alpha: { start: 1, end: 0 }, tint: [0xffe0a0, 0xffb060], blendMode: 'ADD', frequency: 90,
    }).setDepth(8998));
    const smoke = s > 0.6 ? add(scene.add.particles(f.x, f.y - 90 * s, 'puff', {
      speedY: { min: -40, max: -20 }, speedX: { min: -8, max: 14 }, lifespan: 4000,
      scale: { start: 0.3, end: 1.4 }, alpha: { start: 0.12, end: 0 }, tint: 0x8a8aa0, frequency: 260,
    }).setDepth(8997)) : null;
    ticks.push((dt, t) => {
      const fl = 0.82 + Math.sin(t * 11) * 0.06 + Math.sin(t * 23.7) * 0.05 + Math.sin(t * 4.1) * 0.07;
      scene.fireFlicker = fl;
      glow.setAlpha(0.42 * fl * (f.night ? scene.nightLevel ?? 0 : 1));
      ground.setAlpha(0.5 * fl * (f.night ? scene.nightLevel ?? 0 : 1));
    });
    if (f.night) nightOnly.push(flames, embers, ...(smoke ? [smoke] : []));
  }

  for (const l of fx.lights ?? []) {
    const g = add(scene.add.image(l.x, l.y, 'soft').setBlendMode('ADD').setTint(0xffa850).setScale(0.55).setDepth(4));
    const ph = rnd(0, 6);
    ticks.push((dt, t) => g.setAlpha((0.45 + 0.12 * Math.sin(t * 9 + ph) + 0.08 * Math.sin(t * 17 + ph)) * (def.night ? scene.nightLevel ?? 0 : 1)));
  }

  if (fx.fireflies) {
    for (let i = 0; i < fx.fireflies.count; i++) {
      const [x, y] = pointIn(fx.fireflies.poly);
      const d = add(scene.add.image(x, y, 'dot').setBlendMode('ADD').setTint(0xd8ff8a).setScale(0.3).setDepth(9002));
      const ph = rnd(0, 6), r = rnd(10, 30);
      ticks.push((dt, t) => {
        d.x = x + Math.sin(t * 0.5 + ph) * r;
        d.y = y + Math.cos(t * 0.37 + ph * 2) * r * 0.6;
        d.setAlpha(Math.max(0, Math.sin(t * 1.7 + ph)) * (scene.nightLevel ?? 0));
      });
    }
  }

  if (fx.birds) {
    for (let i = 0; i < fx.birds.count; i++) {
      const b = add(scene.add.image(rnd(-300, size.w), rnd(fx.birds.y[0], fx.birds.y[1]), 'bird').setScale(rnd(0.35, 0.6)).setDepth(5));
      const v = rnd(18, 34), ph = rnd(0, 6), base = b.scaleX;
      ticks.push((dt, t) => {
        b.x += v * dt;
        b.y += Math.sin(t * 0.6 + ph) * 4 * dt;
        if (b.x > size.w + 60) { b.x = -60; b.y = rnd(fx.birds.y[0], fx.birds.y[1]); }
        b.setScale(base, base * (0.5 + 0.5 * Math.abs(Math.sin(t * 5 + ph))));
        b.setAlpha(1 - (scene.nightLevel ?? 0));
      });
    }
  }

  return {
    update(dt, t) { for (const f of ticks) f(dt, t); },
    setNight(v) {
      for (const o of nightOnly) { o.emitting = v > 0.3; o.setVisible(v > 0.05); }
      for (const o of dayOnly) o.setVisible(v < 0.5);
    },
    destroy() { for (const p of parts) p.destroy(); },
  };
}
