// The village: map, people, movement, day and night. Game rules live in src/state and src/systems.
import Phaser from 'phaser';
import * as G from '../state/game.js';
import { darkness, gameMinutes, PHASE_LABEL } from '../systems/clock/clock.js';
import { speedMultiplier, hungerState } from '../systems/hunger/hunger.js';
import { standOffset } from '../systems/npc/schedule.js';

const WALK = 170;
const NPC_WALK = 95;
const REACH = 72;
const PHASE_ICON = { morning: '☀', afternoon: '☀', evening: '◐', night: '☾' };
const BASE_DROP = 70; // building base sits this far below its y in world.json

export class WorldScene extends Phaser.Scene {
  constructor() { super('world'); }

  init() {
    const { D, state, ui, controller, touch } = this.registry.get('game');
    Object.assign(this, { D, state, ui, controller, touch });
    controller.scene = this;
  }

  create() {
    const { D } = this;
    const W = D.world;
    this.physics.world.setBounds(0, 0, W.width, W.height);
    const ground = this.add.image(0, 0, 'ground').setOrigin(0).setDepth(-10);
    ground.setScale(W.width / ground.width, W.height / ground.height); // real art may be any size

    this.blockers = this.physics.add.staticGroup();
    for (const b of W.buildings) this.addBuilding(b);
    for (const p of W.props) {
      this.add.image(p.x, p.y, p.sprite).setOrigin(0.5, p.sprite === 'dock' ? 0 : 1).setDepth(p.sprite === 'dock' ? 1 : p.y);
      if (p.id === 'square_fire') this.fireAt = { x: p.x, y: p.y };
      if (p.id === 'hearth') this.hearthAt = { x: p.x, y: p.y };
      if (p.sprite === 'tree') this.block(p.x, p.y - 8, 40, 16);
      if (p.sprite === 'palm') this.block(p.x - 2, p.y - 6, 18, 10);
    }
    this.ripples = [];
    for (let i = 0; i < 26; i++) {
      const r = this.add.image((i * 197) % W.width, W.riverY + 24 + (i % 5) * 32, 'ripple').setDepth(0);
      this.ripples.push(r);
    }
    this.flame = this.add.image(this.fireAt.x, this.fireAt.y - 8, 'flame').setOrigin(0.5, 1).setDepth(this.fireAt.y + 1).setVisible(false);
    this.hearthFlame = this.add.image(this.hearthAt.x, this.hearthAt.y - 22, 'flame').setOrigin(0.5, 1).setScale(0.5).setDepth(this.hearthAt.y - 1).setVisible(false);
    this.moored = this.add.image(W.canoeLanding.x, W.canoeLanding.y, 'canoe_moored').setOrigin(0.5, 1).setDepth(2).setVisible(false);

    // people
    this.npcSprites = {};
    for (const [id, n] of Object.entries(D.npcs)) {
      const s = this.add.image(0, 0, n.sprite).setOrigin(0.5, 1);
      const label = this.add.text(0, 0, n.name, { fontFamily: 'Nunito, sans-serif', fontSize: '14px', fontStyle: 'bold', color: '#fff8e6', stroke: '#2a1a0d', strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(8000);
      this.npcSprites[id] = { s, label, first: true };
    }
    const sp = this.state.player;
    this.player = this.physics.add.image(sp.x, sp.y, 'player').setOrigin(0.5, 1);
    this.player.body.setSize(22, 12).setOffset(11, 70);
    this.player.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, this.blockers);

    this.marker = this.add.image(0, 0, 'marker').setOrigin(0.5, 1).setDepth(8500).setVisible(false);
    this.glow = this.add.image(this.fireAt.x, this.fireAt.y - 20, 'glow').setScale(2.6).setBlendMode(Phaser.BlendModes.ADD).setDepth(9001);
    this.hearthGlow = this.add.image(this.hearthAt.x, this.hearthAt.y - 20, 'glow').setScale(1.1).setBlendMode(Phaser.BlendModes.ADD).setDepth(9001);
    this.mist = [];
    for (let i = 0; i < 9; i++) {
      this.mist.push(this.add.image((i * 260) % W.width, W.riverY - 120 + (i % 3) * 70, 'mist').setScale(3.2, 1.2).setDepth(8900).setAlpha(0));
    }
    this.night = this.add.rectangle(0, 0, 10, 10, 0x0a0e30, 0).setOrigin(0).setScrollFactor(0).setDepth(9000);
    this.moon = this.add.circle(0, 0, 22, 0xfdf3d0).setScrollFactor(0).setDepth(9002);
    this.puff = this.add.particles(0, 0, 'ripple', { speed: { min: 20, max: 60 }, lifespan: 500, scale: { start: 1.2, end: 0 }, tint: 0xe8d9b0, emitting: false }).setDepth(8600);

    this.cameras.main.setBounds(0, 0, W.width, W.height);
    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
    this.scale.on('resize', () => this.fit());
    this.fit();

    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT');
    this.input.keyboard.on('keydown', (e) => {
      if (e.repeat || this.ui.busy || this.cutscene) return;
      if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') this.controller.interact(this.near);
    });

    this.refreshHut();
    this.placeNpcs(true);
    this.lastPhase = G.phase(this.state, this.D);
    this.saveTimer = 0;
    if (!this.state.flags.arrived) this.arrival();
    else { this.moored.setVisible(true); this.controller.morningNews(); }
  }

  fit() {
    const { width, height } = this.scale;
    const zoom = Phaser.Math.Clamp(Math.min(width / 900, height / 560), 0.55, 1.6);
    this.cameras.main.setZoom(zoom);
    this.night.setSize(width, height);
    this.moon.setPosition(width - 60, 70);
  }

  block(x, y, w, h) {
    const z = this.add.zone(x, y, w, h);
    this.physics.add.existing(z, true);
    this.blockers.add(z);
  }

  addBuilding(b) {
    const base = b.y + BASE_DROP;
    if (b.kind === 'player_hut') {
      this.hutParts = {};
      for (const part of ['walls', 'door', 'roof']) {
        this.hutParts[part] = this.add.image(b.x, base, `player_hut_${part}_broken`).setOrigin(0.5, 1).setDepth(base + (part === 'roof' ? 0.2 : part === 'door' ? 0.1 : 0));
      }
      this.block(b.x, base - 22, 126, 40);
      return;
    }
    if (b.kind === 'stall') {
      this.add.image(b.x, b.y + 60, 'stall').setOrigin(0.5, 1).setDepth(b.y + 60);
      this.block(b.x, b.y + 46, 110, 14);
      return;
    }
    const img = this.add.image(b.x, base, b.kind).setOrigin(0.5, 1).setDepth(base);
    this.block(b.x, base - 22, img.width * 0.72, 40);
  }

  refreshHut() {
    if (!this.hutParts) return;
    for (const [part, img] of Object.entries(this.hutParts)) {
      img.setTexture(`player_hut_${part}${this.state.hut.parts[part].done ? '' : '_broken'}`);
    }
  }

  fadeNight() {
    this.cameras.main.fadeOut(250, 10, 14, 48);
    this.time.delayedCall(450, () => { this.cameras.main.fadeIn(600, 10, 14, 48); this.placeNpcs(true); });
  }

  workPuff() {
    this.puff.emitParticleAt(this.player.x, this.player.y - 20, 8);
  }

  // ---------- story ----------
  arrival() {
    const W = this.D.world;
    this.cutscene = true;
    this.player.setVisible(false);
    const canoe = this.add.image(W.canoeStart.x, W.canoeStart.y, 'canoe').setOrigin(0.5, 1).setDepth(3);
    this.cameras.main.startFollow(canoe, true, 0.08, 0.08);
    this.tweens.add({
      targets: canoe, x: W.canoeLanding.x, y: W.canoeLanding.y, duration: 4200, ease: 'Sine.easeOut',
      onUpdate: () => { canoe.angle = Math.sin(this.time.now / 300) * 1.5; },
      onComplete: async () => {
        canoe.destroy();
        this.moored.setVisible(true);
        this.player.setVisible(true).setPosition(W.playerSpawn.x, W.playerSpawn.y);
        this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
        const conv = this.controller.chapter.scripted.arrivalConversation;
        await this.controller.say(this.D.dialogue.conversations[conv].lines);
        this.cutscene = false;
        await this.controller.after(G.runConversation(this.state, this.D, conv));
      },
    });
  }

  async checkCompound() {
    const sc = this.controller.chapter.scripted;
    if (!this.state.flags.arrived || this.state.flags.compound_given || this.ui.busy || this.cutscene) return;
    const t = sc.compoundTrigger;
    const place = this.D.world.places[t.place];
    const npc = this.npcSprites[t.npc].s;
    const npcThere = Phaser.Math.Distance.Between(npc.x, npc.y, place.x, place.y) < 80;
    const playerThere = Phaser.Math.Distance.Between(this.player.x, this.player.y, place.x, place.y) < t.radius;
    if (npcThere && playerThere) {
      this.cutscene = true;
      await this.controller.say(this.D.dialogue.conversations[sc.compoundConversation].lines);
      this.cutscene = false;
      await this.controller.after(G.runConversation(this.state, this.D, sc.compoundConversation));
    }
  }

  // ---------- people ----------
  npcTargets() {
    const { D, state } = this;
    const out = {};
    const byPlace = {};
    for (const id of Object.keys(D.npcs)) {
      const e = G.npcEntry(state, D, id);
      (byPlace[e.place] ??= []).push(id);
      out[id] = e;
    }
    for (const [place, ids] of Object.entries(byPlace)) {
      const p = D.world.places[place];
      const spread = place === D.festivals.moonlight.place ? 2.2 : 1;
      ids.forEach((id, i) => {
        const [ox, oy] = standOffset(i);
        out[id] = { ...out[id], x: p.x + ox * spread, y: p.y + oy * spread };
      });
    }
    return out;
  }

  placeNpcs(snap, dt = 0) {
    const targets = this.npcTargets();
    for (const [id, o] of Object.entries(this.npcSprites)) {
      const t = targets[id];
      const s = o.s;
      if (snap || o.first) { s.setPosition(t.x, t.y); o.first = false; }
      const dx = t.x - s.x, dy = t.y - s.y, d = Math.hypot(dx, dy);
      const step = NPC_WALK * dt * (t.escort ? 0.9 : 1);
      if (d > 2) {
        if (d > 900 && !snap) s.setPosition(t.x, t.y); // long trips happen off screen
        else { s.x += (dx / d) * Math.min(step, d); s.y += (dy / d) * Math.min(step, d); }
        s.setFlipX(dx < 0);
        s.setOrigin(0.5, 1 + Math.abs(Math.sin(this.time.now / 110)) * 0.02);
      } else s.setOrigin(0.5, 1);
      const arrived = d <= 2;
      s.setVisible(!(t.hidden && arrived) && s.x < this.D.world.width + 20);
      s.setDepth(s.y);
      o.entry = t;
      const near = Phaser.Math.Distance.Between(s.x, s.y, this.player.x, this.player.y) < 170;
      o.label.setPosition(s.x, s.y - 88).setVisible(s.visible && near);
    }
  }

  // ---------- frame ----------
  update(_t, deltaMs) {
    const dt = Math.min(0.1, deltaMs / 1000); // real time, so a slow phone never runs in slow motion
    const { D, state, ui } = this;
    const paused = ui.busy || this.cutscene;

    if (!paused && state.flags.arrived) {
      const before = state.day;
      const msgs = G.advanceTime(state, D, gameMinutes(dt, D.rules.clock));
      if (msgs.length) { this.controller.sayMsgs(msgs).then(() => this.controller.morningNews()); this.placeNpcs(true); }
      if (state.day !== before) this.refreshHut();
    }

    this.move(paused ? 0 : dt);
    this.placeNpcs(false, paused ? 0 : dt);
    for (const r of this.ripples) { r.x += dt * 14; if (r.x > D.world.width + 20) r.x = -20; }
    const mistA = Phaser.Math.Clamp(1 - (state.minutes - D.rules.clock.dayStart) / 150, 0, 1) * 0.55;
    for (const m of this.mist) { m.x += dt * 8; if (m.x > D.world.width + 300) m.x = -300; m.setAlpha(mistA); m.setVisible(mistA > 0.01); }
    this.drawLight();
    this.findNear();
    this.updateMarker();
    this.checkCompound();
    this.phaseChange();

    const H = D.rules.hunger;
    const obj = this.controller.objective();
    ui.updateHud({
      day: state.day, phase: PHASE_LABEL[G.phase(state, D)], phaseIcon: PHASE_ICON[G.phase(state, D)],
      hunger: state.hunger, hungerLabel: hungerState(state.hunger, H).label, objective: obj?.title,
    });
    if (this.controller.pendingChapterEnd && !ui.busy) this.controller.chapterEnd();

    state.player.x = Math.round(this.player.x);
    state.player.y = Math.round(this.player.y);
    this.saveTimer += dt;
    if (this.saveTimer > 20 && !paused) { this.saveTimer = 0; this.controller.save(); }
  }

  move(dt) {
    const k = this.keys;
    let dx = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    let dy = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    if (this.touch && (this.touch.vec.x || this.touch.vec.y)) { dx = this.touch.vec.x; dy = this.touch.vec.y; }
    const len = Math.hypot(dx, dy);
    if (!dt || !len) { this.player.setVelocity(0, 0); this.player.setOrigin(0.5, 1); return; }
    const sp = WALK * speedMultiplier(this.state.hunger, this.D.rules.hunger) * Math.min(1, len);
    this.player.setVelocity((dx / len) * sp, (dy / len) * sp);
    if (dx) this.player.setFlipX(dx < 0);
    this.player.setOrigin(0.5, 1 + Math.abs(Math.sin(this.time.now / 90)) * 0.03);
    // the river: only the dock reaches out over the water
    const dock = this.D.world.dock;
    const maxY = Math.abs(this.player.x - dock.x) < dock.halfWidth ? dock.maxY : this.D.world.riverY - 8;
    if (this.player.y > maxY) { this.player.y = maxY; this.player.setVelocityY(Math.min(0, this.player.body.velocity.y)); }
    this.player.setDepth(this.player.y);
  }

  drawLight() {
    const { D, state } = this;
    const dark = darkness(state.minutes, D.rules.clock);
    this.night.setFillStyle(0x0a0e30, dark * 0.6).setVisible(dark > 0.01);
    this.moon.setVisible(dark > 0.6).setAlpha(dark);
    const gathering = G.gatheringOpen(state, D) || dark > 0.3;
    const flicker = 0.85 + Math.sin(this.time.now / 90) * 0.08 + Math.sin(this.time.now / 37) * 0.05;
    this.flame.setVisible(gathering).setScale(1, flicker);
    this.glow.setVisible(gathering).setAlpha(dark * 0.9 * flicker);
    const home = state.flags.compound_given && dark > 0.2;
    this.hearthFlame.setVisible(home).setScale(0.5, 0.5 * flicker);
    this.hearthGlow.setVisible(home).setAlpha(dark * 0.6 * flicker);
  }

  findNear() {
    const { D } = this;
    const px = this.player.x, py = this.player.y;
    let best = null, bestD = REACH;
    for (const s of D.world.spots) {
      const d = Phaser.Math.Distance.Between(px, py, s.x, s.y);
      if (d < bestD) { best = s; bestD = d; }
    }
    for (const [id, o] of Object.entries(this.npcSprites)) {
      if (!o.s.visible) continue;
      const d = Phaser.Math.Distance.Between(px, py, o.s.x, o.s.y);
      if (d < bestD + 6) { best = { kind: 'npc', id }; bestD = d; }
    }
    // During the gathering the fire is the heart of the square: standing close to it beats the crowd.
    const sq = D.world.spots.find((s) => s.type === 'square');
    if (sq && G.gatheringOpen(this.state, D) && Phaser.Math.Distance.Between(px, py, sq.x, sq.y) < 90) {
      best = { ...sq, label: 'Join the gathering' };
    }
    if (this.cutscene || !this.player.visible) best = null;
    this.near = best;
    const label = !best ? null : best.kind === 'npc' ? `Talk to ${D.npcs[best.id].name}` : best.label;
    this.ui.setPrompt(this.ui.busy || !label ? null : `${this.touch?.isTouch ? '' : 'E · '}${label}`);
    this.touch?.setLabel(best ? (best.kind === 'npc' ? 'Talk' : 'Act') : 'Act');
  }

  updateMarker() {
    const obj = this.controller.objective();
    let pos = null;
    if (obj?.complete.type === 'talk' && this.npcSprites[obj.complete.npc]?.s.visible) {
      const s = this.npcSprites[obj.complete.npc].s; pos = { x: s.x, y: s.y - 92 };
    } else if (obj?.target) {
      const p = this.D.world.places[obj.target]; pos = { x: p.x, y: p.y - 70 };
    }
    if (!pos || this.cutscene) { this.marker.setVisible(false); return; }
    this.marker.setVisible(true).setPosition(pos.x, pos.y + Math.sin(this.time.now / 240) * 6);
  }

  phaseChange() {
    const p = G.phase(this.state, this.D);
    if (p === this.lastPhase) return;
    this.lastPhase = p;
    if (p === 'night') {
      this.ui.toast(`Night falls. The fire is lit in the ${this.D.world.places[this.D.festivals.moonlight.place].label.toLowerCase()}.`, 'new');
    }
    if (p === 'evening') this.ui.toast('The light turns gold. Evening.');
  }
}
