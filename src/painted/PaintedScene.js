// One Phaser scene that turns a painting into a place: the painting with life on it, people who
// breathe and walk, walkable ground and hotspots marked over the art, and a camera that fills the screen.
import Phaser from 'phaser';
import { addPainting, buildMask } from './bgShader.js';
import { addEffects, makeTextures } from './effects.js';
import { Actor } from './Actor.js';
import { areaFrom, buildNav, findPath, inside, nearestInside } from '../systems/walk/walkarea.js';

const WALK_SPEED = 165;
const REACH = 1.25; // in sprite heights

export class PaintedScene extends Phaser.Scene {
  constructor() { super('painted'); }

  init() {
    this.ctx = this.registry.get('demo');
    this.ctx.scene = this;
    this.navs = {};
    this.actors = {};
    this.camMul = 1;
    this.camFocus = null;
    this.controls = false;
    this.nightLevel = 0;
  }

  preload() {
    const m = this.ctx.manifest.painted;
    for (const key of this.ctx.firstKeys) this.load.image(key, m[key]);
  }

  create() {
    makeTextures(this);
    this.makeMarker();
    this.cameras.main.setBackgroundColor('#120b07');
    this.scale.on('resize', () => this.fit());
    this.input.on('pointerdown', (p) => this.onTap(p));
    this.input.on('pointermove', (p) => { this.hoverPt = p; });
    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT');
    this.input.keyboard.on('keydown', (e) => {
      if (e.repeat || !this.controls || this.ctx.blocked()) return;
      if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') { e.preventDefault?.(); if (this.near) this.interact(this.near); }
    });
    this.ctx.onReady?.(this);
  }

  /** Load more painted assets in the background (or now, if needed). */
  loadKeys(keys, onProgress) {
    const m = this.ctx.manifest.painted;
    const icons = this.ctx.manifest.icons ?? {};
    const todo = keys.filter((k) => !this.textures.exists(k));
    if (!todo.length) return Promise.resolve();
    return new Promise((resolve) => {
      for (const k of todo) this.load.image(k, m[k] ?? icons[k.replace(/^icon_/, '')]);
      if (onProgress) this.load.on('progress', onProgress);
      this.load.once('complete', () => { this.load.off('progress'); resolve(); });
      this.load.start();
    });
  }

  makeMarker() {
    if (this.textures.exists('marker')) return;
    const t = this.textures.createCanvas('marker', 40, 52);
    const c = t.getContext();
    c.shadowColor = 'rgba(255,190,90,0.9)';
    c.shadowBlur = 10;
    c.fillStyle = '#ffd88a';
    c.strokeStyle = '#5a2e12';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(20, 46); c.lineTo(34, 22); c.lineTo(20, 6); c.lineTo(6, 22); c.closePath();
    c.fill(); c.stroke();
    t.refresh();
  }

  // ---------- building a scene ----------
  clear() {
    for (const a of Object.values(this.actors)) a.destroy();
    this.actors = {};
    this.player = null;
    this.painting?.destroy();
    this.effects?.destroy();
    for (const p of this.props ?? []) p.destroy();
    this.props = [];
    this.marker?.destroy(); this.ring?.destroy();
    this.marker = null; this.ring = null;
    this.extra?.forEach((o) => o.destroy());
    this.extra = [];
    this.target = null;
    this.nightLevel = 0;
    this.mistFade = 1;
  }

  build(sceneId, { present = [], noPlayer = false, playerAt = null, night = 0 } = {}) {
    const { D } = this.ctx;
    const def = D.scenes[sceneId];
    const size = D.sceneSize;
    this.clear();
    this.sceneId = sceneId;
    this.def = def;
    this.size = size;
    const maskKey = buildMask(this, `mask_${sceneId}`, def, size);
    this.painting = addPainting(this, { day: def.bg, night: def.night, maskKey, size });
    this.painting.obj.setDepth(-100);
    this.effects = addEffects(this, def, size);
    for (const p of def.props ?? []) {
      this.props.push(this.add.image(p.x, p.y, p.key).setOrigin(0).setDepth(p.front ? 9990 : p.y));
    }
    if (def.walk && !this.navs[sceneId]) this.navs[sceneId] = buildNav(areaFrom(def.walk));
    this.nav = this.navs[sceneId] ?? null;
    this.light = def.light ?? {};

    for (const id of present) this.addPerson(id, (night && def.nightPeople?.[id]) || def.people?.[id]);
    if (!noPlayer) {
      const at = playerAt ? def.hotspots?.[playerAt]?.approach : def.player?.at;
      this.addPlayer(at ?? [size.w / 2, size.h * 0.8], def.player?.face ?? 1);
    }
    this.setNight(night);
    this.camMul = 1;
    this.camFocus = this.player ? null : [size.w / 2, size.h / 2];
    this.fit(true);
  }

  addPerson(id, pos) {
    const { D } = this.ctx;
    const npc = D.npcs[id];
    if (!pos || !npc?.art) return null;
    const a = new Actor(this, { id, key: npc.art.sprite, x: pos[0], y: pos[1], depth: this.def.depth, light: this.light, name: npc.name, face: pos[0] > this.size.w / 2 ? -1 : 1 });
    a.night = this.nightLevel;
    this.actors[id] = a;
    return a;
  }

  addPlayer(pos, face) {
    const a = new Actor(this, { id: 'player', key: this.ctx.D.playerArt.sprite, x: pos[0], y: pos[1], depth: this.def.depth, light: this.light, name: 'You', face });
    this.actors.player = a;
    this.player = a;
    return a;
  }

  setNight(v) {
    this.nightLevel = v;
    this.painting?.setMix(v);
    this.effects?.setNight(v);
    this.mistFade = 1 - v * 0.6;
    for (const a of Object.values(this.actors)) a.night = v;
  }

  // ---------- camera ----------
  coverZoom() {
    const { width, height } = this.scale;
    return Math.max(width / this.size.w, height / this.size.h);
  }

  fit(snap = false) {
    if (!this.size) return;
    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.size.w, this.size.h);
    cam.setZoom(this.coverZoom() * this.camMul);
    if (snap) {
      const f = this.focusPoint();
      cam.centerOn(f[0], f[1]);
    }
  }

  focusPoint() {
    if (this.camFocus) return this.camFocus;
    if (this.player) return [this.player.x, this.player.y - this.player.height * 0.5];
    return [this.size.w / 2, this.size.h / 2];
  }

  /** Smooth camera move. mul > 1 zooms in past "fill the screen". */
  shot({ focus, mul = 1, ms = 1200, ease = 'Sine.easeInOut' }) {
    return new Promise((resolve) => {
      const from = { mul: this.camMul, x: this.focusPoint()[0], y: this.focusPoint()[1] };
      const to = { mul, x: focus?.[0] ?? from.x, y: focus?.[1] ?? from.y };
      this.tweens.addCounter({
        from: 0, to: 1, duration: ms, ease,
        onUpdate: (tw) => {
          const k = tw.getValue();
          this.camMul = from.mul + (to.mul - from.mul) * k;
          this.camFocus = [from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k];
        },
        onComplete: resolve,
      });
    });
  }

  releaseCamera(ms = 900) {
    if (!this.player) return Promise.resolve();
    const p = [this.player.x, this.player.y - this.player.height * 0.5];
    return this.shot({ focus: p, mul: 1, ms }).then(() => { this.camFocus = null; });
  }

  fade(out, ms = 450) {
    return new Promise((resolve) => {
      const cam = this.cameras.main;
      if (out) { cam.fadeOut(ms, 18, 11, 7); cam.once('camerafadeoutcomplete', resolve); }
      else { cam.fadeIn(ms, 18, 11, 7); cam.once('camerafadeincomplete', resolve); }
    });
  }

  // ---------- targets and input ----------
  /** target: { npc } | { hotspot } -- draws the marker; null clears it */
  setTarget(target) {
    this.target = target;
    if (!this.marker) {
      this.marker = this.add.image(0, 0, 'marker').setDepth(9600).setOrigin(0.5, 1);
      this.ring = this.add.image(0, 0, 'ring').setDepth(5).setBlendMode('ADD').setTint(0xffcf7a);
    }
    this.marker.setVisible(!!target);
    this.ring.setVisible(!!target?.hotspot);
  }

  targetPos(t) {
    if (t.npc) {
      const a = this.actors[t.npc];
      return a ? [a.x, a.y - a.sprite.displayHeight - 6] : null;
    }
    const h = this.def.hotspots?.[t.hotspot];
    return h ? [h.at[0], h.at[1] - 26] : null;
  }

  /** What is under a tap / the cursor. */
  pick(wx, wy) {
    const list = Object.values(this.actors).filter((a) => a !== this.player && !a.hidden)
      .sort((a, b) => b.y - a.y);
    for (const a of list) if (a.contains(wx, wy)) return { npc: a.id };
    for (const [id, h] of Object.entries(this.def.hotspots ?? {})) {
      if (Phaser.Math.Distance.Between(wx, wy, h.at[0], h.at[1]) < 42) return { hotspot: id };
    }
    return null;
  }

  labelFor(t) {
    if (t.npc) return `Talk to ${this.ctx.D.npcs[t.npc].name}`;
    return this.def.hotspots[t.hotspot].label;
  }

  approachFor(t) {
    if (t.hotspot) return this.def.hotspots[t.hotspot].approach;
    const a = this.actors[t.npc];
    const side = this.player && this.player.x < a.x ? -1 : 1;
    const p = [a.x + side * a.sprite.displayWidth * 0.8, a.y + 2];
    return this.nav ? nearestInside(this.nav.area, p) : p;
  }

  onTap(pointer) {
    if (!this.controls || this.ctx.blocked() || !this.player) return;
    const w = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const hit = this.pick(w.x, w.y);
    this.tapRing(hit ? this.approachFor(hit) : [w.x, w.y]);
    this.goTo(hit ? this.approachFor(hit) : [w.x, w.y]).then((arrived) => {
      if (arrived && hit && this.controls) this.interact(hit);
    });
  }

  tapRing([x, y]) {
    const r = this.add.image(x, y, 'ring').setDepth(6).setBlendMode('ADD').setTint(0xfff0c8).setScale(0.1, 0.04).setAlpha(0.9);
    this.tweens.add({ targets: r, scaleX: 0.35, scaleY: 0.13, alpha: 0, duration: 500, onComplete: () => r.destroy() });
  }

  goTo(p) {
    if (!this.player) return Promise.resolve(false);
    const path = this.nav ? findPath(this.nav, [this.player.x, this.player.y], p) : [p];
    this.walkToken = (this.walkToken ?? 0) + 1;
    const token = this.walkToken;
    return this.player.walkTo(path, WALK_SPEED).then(() => token === this.walkToken);
  }

  interact(t) {
    this.player?.stop();
    if (t.npc) this.player?.faceTowards(this.actors[t.npc].x);
    if (t.npc) this.actors[t.npc]?.faceTowards(this.player.x);
    this.ctx.onInteract?.(t);
  }

  keyMove(dt) {
    if (!this.controls || this.ctx.blocked() || !this.player) return false;
    const k = this.keys;
    let dx = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    let dy = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    if (!dx && !dy) { if (this.keyWalking) { this.player.walking = false; this.keyWalking = false; } return false; }
    this.walkToken = (this.walkToken ?? 0) + 1;
    this.player.path = [];
    const len = Math.hypot(dx, dy);
    const sp = WALK_SPEED * (this.player.scale / 0.3) * dt;
    const p = this.player;
    const tryMove = (x, y) => (!this.nav || inside(this.nav.area, [x, y]) ? ((p.x = x), (p.y = y), true) : false);
    const nx = p.x + (dx / len) * sp, ny = p.y + (dy / len) * sp * 0.7;
    if (!tryMove(nx, ny)) { tryMove(nx, p.y) || tryMove(p.x, ny); }
    p.walking = true;
    this.keyWalking = true;
    p.face(dx);
    return true;
  }

  nearest() {
    if (!this.player) return null;
    let best = null, bestD = this.player.height * REACH;
    for (const a of Object.values(this.actors)) {
      if (a === this.player || a.hidden) continue;
      if (this.ctx.canTalk && !this.ctx.canTalk(a.id)) continue; // background people
      const d = Phaser.Math.Distance.Between(a.x, a.y, this.player.x, this.player.y);
      // in reach by the smaller of the two (a big near player must not reach someone far back)
      const reach = Math.min(this.player.height, a.height ?? this.player.height) * REACH;
      if (d < Math.min(bestD, reach)) { best = { npc: a.id }; bestD = d; }
    }
    for (const [id, h] of Object.entries(this.def.hotspots ?? {})) {
      const d = Phaser.Math.Distance.Between(h.approach[0], h.approach[1], this.player.x, this.player.y);
      if (d < bestD) { best = { hotspot: id }; bestD = d; }
    }
    return best;
  }

  toScreen(x, y) {
    const cam = this.cameras.main;
    return [(x - cam.worldView.x) * cam.zoom, (y - cam.worldView.y) * cam.zoom];
  }

  // ---------- frame ----------
  update(time, deltaMs) {
    if (!this.def) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    const t = time / 1000;
    this.keyMove(dt);
    for (const a of Object.values(this.actors)) a.update(dt, t);
    this.effects?.update(dt, t);
    this.onFrame?.(dt, t);

    // camera: follow gently; stays inside the painting
    const cam = this.cameras.main;
    cam.setZoom(this.coverZoom() * this.camMul);
    const f = this.focusPoint();
    const cx = cam.midPoint.x, cy = cam.midPoint.y;
    const k = this.camFocus ? 1 : Math.min(1, dt * 4);
    cam.centerOn(cx + (f[0] - cx) * k, cy + (f[1] - cy) * k);

    // objective marker
    if (this.marker && this.target) {
      const p = this.targetPos(this.target);
      if (p) this.marker.setPosition(p[0], p[1] + Math.sin(t * 4) * 5).setScale(0.6 / Math.max(0.6, cam.zoom / 1.4));
      if (this.target.hotspot) {
        const h = this.def.hotspots[this.target.hotspot];
        this.ring.setPosition(h.at[0], h.at[1]).setScale(0.32 + Math.sin(t * 3) * 0.03, 0.12 + Math.sin(t * 3) * 0.01).setAlpha(0.55 + Math.sin(t * 3) * 0.2);
      }
    }

    // what you could act on: under the cursor, or close by
    let label = null, at = null;
    if (this.controls && !this.ctx.blocked()) {
      let t2 = null;
      if (this.hoverPt && this.sys.game.device.input.mouse) {
        const w = cam.getWorldPoint(this.hoverPt.x, this.hoverPt.y);
        t2 = this.pick(w.x, w.y);
      }
      this.near = this.nearest();
      t2 = t2 ?? this.near;
      if (t2) {
        label = this.labelFor(t2);
        const p = t2.npc ? [this.actors[t2.npc].x, this.actors[t2.npc].y - this.actors[t2.npc].sprite.displayHeight - 10] : [this.def.hotspots[t2.hotspot].at[0], this.def.hotspots[t2.hotspot].at[1] - 30];
        at = this.toScreen(p[0], p[1]);
        if (this.target && JSON.stringify(t2) === JSON.stringify(this.target)) at[1] -= 34;
      }
      this.input.setDefaultCursor(t2 && this.hoverPt ? 'pointer' : 'default');
    } else this.near = null;
    this.ctx.hud.setPrompt(label, at?.[0], at?.[1]);
  }
}
