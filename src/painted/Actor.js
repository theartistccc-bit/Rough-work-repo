// A painted person: depth-scaled sprite, soft shadow under the feet, idle breathing, a walking bob,
// and light that matches the painting (warm on the side facing a fire).
import Phaser from 'phaser';
import { depthScale } from '../systems/walk/walkarea.js';
import { createGait, advanceGait, gaitFrame, groundDistance, viewFor } from '../systems/walk/gait.js';
import { makeWalk } from './walkFrames.js';
import { makeStepWalk } from './stepWalk.js';

const hex = (c) => Phaser.Display.Color.HexStringToColor(c);
const lerpColour = (a, b, t) => {
  const c = Phaser.Display.Color.Interpolate.ColorWithColor(a, b, 100, Math.round(t * 100));
  return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
};

/** Drawn walk strips for a sprite, one per direction, cut into frames (null if it has none). */
function makeStrips(scene, key, cfg) {
  const T = scene.textures;
  const keys = { side: `${key}_walk_side`, front: `${key}_walk_front`, back: `${key}_walk_back` };
  if (!cfg || !T.exists(keys.side)) return null;
  const n = cfg.frames ?? 8;
  const views = {};
  for (const [v, k] of Object.entries(keys)) {
    if (!T.exists(k)) { views[v] = keys.side; continue; }
    const tex = T.get(k);
    if (!tex.has(0)) {
      const img = tex.getSourceImage();
      const fw = Math.floor(img.width / n);
      for (let i = 0; i < n; i++) tex.add(i, 0, i * fw, 0, fw, img.height);
    }
    views[v] = k;
  }
  return { views, frames: n, stride: cfg.stride ?? 0.8, idle: cfg.idle ?? {} };
}

export class Actor {
  constructor(scene, { id, key, x, y, depth, light, name, face = 1 }) {
    Object.assign(this, { scene, id, depth, light, name });
    this.shadow = scene.add.image(x, y, 'shadow').setOrigin(0.5, 0.5);
    this.sprite = scene.add.image(x, y, key).setOrigin(0.5, 1);
    this.sprite.setFlipX(face < 0);
    // painted people are crisper and brighter than the scene; soften their colour to sit in it
    if (light?.saturate && this.sprite.preFX) this.sprite.preFX.addColorMatrix().saturate(light.saturate);
    this.baseKey = key;
    this.baseW = this.sprite.width;
    this.baseH = this.sprite.height;
    // walk style (data/paintings.json walk.style): "bob" = the whole figure steps and sways, as in the
    // first painted demo; "rig" = a cut-out walk cycle baked from the still (or a drawn strip)
    this.walkCfg = scene.ctx?.D?.walk ?? null;
    const style = this.walkCfg?.style ?? 'rig';
    this.walk = this.walkCfg && style === 'rig' ? makeWalk(scene, key, this.walkCfg, scene.ctx?.D?.rigs) : null;
    // "step": a front-facing walk (feet lift in turn, hips rise and shift), for people with a rig entry
    this.step = style === 'step' ? makeStepWalk(scene, key, scene.ctx?.D?.rigs?.[key], this.walkCfg.step) : null;
    this.stepU = 0;
    this.strips = this.walkCfg ? makeStrips(scene, key, this.walkCfg.strips) : null;
    if (this.strips) { this.walk = null; this.step = null; }
    this.stripView = 'front';
    this.facing = face < 0 ? -1 : 1;
    this.stepAmp = 0;
    this.view = 'side';
    this.gait = createGait();
    this.texMul = 1;
    this.x = x; this.y = y;
    this.prev = [x, y];
    this.phase = Math.random() * 10;
    this.walking = false;
    this.path = [];
    this.lean = 0; // used by wrestling
    this.extraScale = 1;
    this.offsetY = 0;
    this.night = 0;
    this.update(0, 0);
  }

  get height() { return this.sprite.displayHeight; }
  get scale() { return depthScale(this.depth, this.y) * this.extraScale; }

  /** Walk a list of points. speed is in painting px/s at scale 0.3, scaled by depth. */
  walkTo(path, speed = 150) {
    this.path = path.map((p) => [p[0], p[1]]);
    this.speed = speed;
    this.walking = this.path.length > 0;
    return new Promise((resolve) => { this.arrive = resolve; if (!this.walking) resolve(); });
  }

  stop() {
    this.path = [];
    this.walking = false;
    const a = this.arrive; this.arrive = null; a?.();
  }

  /** A small cloud of dust at the feet, sized to the person and coloured like the ground. */
  kickDust(s) {
    const L = this.light ?? {};
    if (L.dust === false || this.hidden) return;
    if (!this.dust) {
      // sizes come from this.dustSize at the moment each puff is made, then grow as it spreads
      this.dust = this.scene.add.particles(0, 0, 'soft', {
        emitting: false, lifespan: { min: 450, max: 800 },
        speedX: { onEmit: () => (Math.random() - 0.5) * this.dustSpeed * 2 },
        speedY: { onEmit: () => -Math.random() * this.dustSpeed * 0.5 },
        scale: { onEmit: () => this.dustSize * (0.7 + Math.random() * 0.5), onUpdate: (p, k, t, v) => v * 1.012 },
        alpha: { start: 0.5, end: 0 }, tint: Phaser.Display.Color.HexStringToColor(L.dust ?? '#c99c72').color,
      });
    }
    // 'soft' is 128 px across; a puff about the size of his foot
    this.dustSize = (this.baseH * s * 0.16) / 128;
    this.dustSpeed = this.baseH * s * 0.25;
    const lead = this.stripView === 'side' ? this.facing * this.baseW * s * 0.12 : 0;
    this.dust.setDepth(this.y + 0.2);
    this.dust.explode(5, this.x + lead, this.y - 1);
  }

  face(dx) { if (dx) { this.facing = dx < 0 ? -1 : 1; if (!this.strips || this.stripView === 'side') this.sprite.setFlipX(dx < 0); } }
  faceTowards(x) { this.face(x - this.x); }

  update(dt, t) {
    if (this.walking && this.path.length) {
      const [tx, ty] = this.path[0];
      const dx = tx - this.x, dy = ty - this.y;
      const d = groundDistance(dx, dy, this.walkCfg?.groundYScale ?? 1);
      const step = this.speed * (this.scale / 0.3) * dt;
      if (d <= step) { this.x = tx; this.y = ty; this.path.shift(); }
      else { this.x += (dx / d) * step; this.y += (dy / d) * step; }
      if (Math.abs(dx) > 1) this.face(dx);
      if (!this.path.length) this.stop();
    }
    const s = this.scale;
    const breathe = Math.sin(t * 2.1 + this.phase);
    let bob = 0, rot = 0;
    const spr = this.sprite;
    if (this.strips) {
      // drawn frames: pick the strip from the direction of travel, advance with the ground covered
      const S = this.strips, ys = this.walkCfg.groundYScale ?? 1;
      const mdx = this.x - this.prev[0], mdy = this.y - this.prev[1];
      const moved = groundDistance(mdx, mdy, ys);
      const stride = S.stride * this.baseH * s;
      const going = moved > 1e-6 && moved < stride;
      if (going) {
        const v = viewFor(mdx, mdy, ys, this.stripView === 'side' ? 'side' : 'toward');
        this.stripView = v === 'side' ? 'side' : v === 'toward' ? 'front' : 'back';
        this.stripU = ((this.stripU ?? 0) + moved / stride) % 1;
        this.stripIdle = 0;
      } else this.stripIdle = (this.stripIdle ?? 0) + dt;
      const v = S.views[this.stripView] ?? S.views.side;
      // a short pause (a frame or two between stick moves) keeps the stride going
      const f = (this.stripIdle ?? 1) < 0.12 ? Math.floor((this.stripU ?? 0) * S.frames) % S.frames : S.idle[this.stripView] ?? 0;
      // standing still: the painted standing picture (turned the way he was going), except when he
      // stopped walking away, where his back stays to us on a feet-together frame
      const stand = (this.stripIdle ?? 1) >= 0.12 && this.stripView !== 'back';
      if (this.stripView === 'side' || stand) spr.setFlipX(this.facing < 0); else spr.setFlipX(false);
      if (stand) {
        if (spr.texture.key !== this.baseKey) { spr.setTexture(this.baseKey); spr.setOrigin(0.5, 1); }
      } else if (spr.texture.key !== v || spr.frame.name !== f) {
        // a puff of dust as each foot comes down
        if (going && (f === 0 || f === S.frames / 2) && f !== this.lastStripFrame) this.kickDust(s);
        spr.setTexture(v, f); spr.setOrigin(0.5, 1);
      }
      this.lastStripFrame = f;
      this.texMul = 1;
    } else if (this.walk) {
      // the stride follows the ground actually covered, so the feet never slide
      const W = this.walk, ys = this.walkCfg.groundYScale;
      const mdx = this.x - this.prev[0], mdy = this.y - this.prev[1];
      const moved = groundDistance(mdx, mdy, ys);
      const stride = W.stride * this.baseH * s;
      if (moved > 1e-6 && moved < stride) this.view = viewFor(mdx, mdy, ys, this.view);
      advanceGait(this.gait, { dist: moved, stride, dt, settle: W.settle, ramp: this.walkCfg.rampTime });
      const f = gaitFrame(this.gait, W.frames, W.ramp, W.settle, W.offset);
      const v = W.views[this.view];
      if (f >= 0) {
        if (spr.texture.key !== v.tex || spr.frame.name !== f) { spr.setTexture(v.tex, f); spr.setOrigin(0.5, v.originY); }
        this.texMul = v.texScale;
      } else if (spr.texture.key !== this.baseKey) {
        spr.setTexture(this.baseKey);
        spr.setOrigin(0.5, 1);
        this.texMul = 1;
      }
    } else if (this.step) {
      // the cycle advances with the ground covered (two steps per cycle), so the feet don't slide
      const St = this.step;
      const moved = groundDistance(this.x - this.prev[0], this.y - this.prev[1], this.walkCfg.groundYScale ?? 1);
      const stepLen = St.cfg.stepLength * this.baseH * s;
      const going = moved > 1e-6 && moved < stepLen;
      if (going) this.stepU = (this.stepU + moved / (2 * stepLen)) % 1;
      else if (this.stepU % 0.5 > 1e-3) {
        // finish the step in progress, then stand
        const next = Math.ceil(this.stepU * 2 + 1e-6) / 2;
        this.stepU = Math.min(next, this.stepU + dt * 1.6) % 1;
      }
      const moving = going || this.stepU % 0.5 > 1e-3;
      const f = Math.floor(this.stepU * St.frames) % St.frames;
      if (moving) {
        if (spr.texture.key !== St.tex || spr.frame.name !== f) { spr.setTexture(St.tex, f); spr.setOrigin(0.5, 1); }
        rot = St.rots[f] * (spr.flipX ? -1 : 1);
      } else if (spr.texture.key !== this.baseKey) {
        spr.setTexture(this.baseKey);
        spr.setOrigin(0.5, 1);
      }
    } else if (this.walking) {
      const k = t * 9.5 + this.phase;
      bob = Math.abs(Math.sin(k)) * 0.028;
      rot = Math.sin(k) * 0.035;
    }
    this.prev[0] = this.x; this.prev[1] = this.y;
    const m = s * this.texMul;
    spr.setScale(m * (1 - breathe * 0.004), m * (1 + breathe * 0.009 - bob * 0.3));
    spr.setPosition(this.x + this.lean, this.y - bob * spr.height * s + this.offsetY);
    spr.setRotation(rot + this.lean * 0.004 + (this.tilt ?? 0));
    spr.setDepth(this.y);

    // shadow: wider than tall; at night, stretched away from the fire
    const L = this.light ?? {};
    const w = this.baseW * s * 0.95;
    this.shadow.setDepth(this.y - 0.5).setAlpha((L.shadow ?? 0.35) * (this.walking ? 0.85 + bob * 3 : 1) * (this.hidden ? 0 : 1));
    if (L.fire) {
      const ang = Math.atan2(this.y - L.fire[1], this.x - L.fire[0]);
      const far = Math.min(1, Phaser.Math.Distance.Between(this.x, this.y, L.fire[0], L.fire[1]) / 500);
      this.shadow.setPosition(this.x + Math.cos(ang) * w * 0.45, this.y + Math.sin(ang) * w * 0.12)
        .setRotation(ang).setScale((w * (1.5 + far)) / 128, (w * 0.32) / 128);
    } else {
      this.shadow.setPosition(this.x + w * 0.06, this.y).setRotation(0).setScale(w / 128, (w * 0.26) / 128);
    }
    this.applyLight(t);
    this.label?.setPosition(this.x, this.y - spr.displayHeight - 6).setDepth(9500);
  }

  applyLight(t) {
    const L = this.light ?? {};
    const spr = this.sprite;
    const base = hex(L.tint ?? '#ffffff');
    const tint = this.night && L.nightTint ? lerpColour(base, hex(L.nightTint), this.night) : base.color;
    if (L.fire) {
      // the side facing the fire is warm and flickers; the far side takes the moonlight
      const fl = this.scene.fireFlicker ?? 1;
      const warm = lerpColour(hex(L.warm), Phaser.Display.Color.ValueToColor(tint), 1 - Math.min(1, fl * 0.9));
      const cool = lerpColour(hex(L.cool), Phaser.Display.Color.ValueToColor(tint), 0.5);
      const fireLeft = L.fire[0] < this.x;
      const near = fireLeft !== spr.flipX ? warm : warm; // the painted face is lit regardless of flip
      const l = fireLeft ? near : cool, r = fireLeft ? cool : near;
      spr.setTint(l, r, lerpColour(Phaser.Display.Color.ValueToColor(l), hex('#3a2a28'), 0.25), lerpColour(Phaser.Display.Color.ValueToColor(r), hex('#3a2a28'), 0.25));
    } else if (L.ground) {
      const bottom = lerpColour(Phaser.Display.Color.ValueToColor(tint), hex(L.ground), L.groundMix ?? 0.3);
      spr.setTint(tint, tint, bottom, bottom);
    } else {
      spr.setTint(tint);
    }
  }

  setHidden(h) {
    this.hidden = h;
    this.sprite.setVisible(!h);
    this.shadow.setVisible(!h);
  }

  /** World-space hit box for taps. */
  contains(x, y) {
    const b = this.sprite.getBounds();
    return !this.hidden && Phaser.Geom.Rectangle.Contains(b, x, y);
  }

  destroy() {
    this.sprite.destroy();
    this.shadow.destroy();
    this.dust?.destroy();
    this.label?.destroy();
  }
}
