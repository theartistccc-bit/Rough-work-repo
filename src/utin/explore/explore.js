// Explore: the existing walking character on a painting (the painted demo's scene and actors), drawn on a
// transparent canvas above the video layer. Loaded on demand with Phaser, so the title and first clip
// come up fast. The stick / keys move the player; tapping the ground walks there.
import Phaser from 'phaser';
import { PaintedScene } from '../../painted/PaintedScene.js';
import { makeTextures } from '../../painted/effects.js';
import { inside } from '../../systems/walk/walkarea.js';
import { drawnStripFor, STRIPS } from '../../painted/walkFrames.js';

const WALK_SPEED = 165; // painting px/s at scale 0.3; a node can set walkSpeed

class ExploreScene extends PaintedScene {
  preload() {
    super.preload();
    // a drawn walk strip in the manifest replaces the cut-out walk
    for (const key of this.ctx.walkSprites ?? []) {
      const d = drawnStripFor(this.ctx.manifest, key);
      if (d) { this.load.image(`${key}_walk`, d.url); STRIPS[`${key}_walk`] = d.frames; }
      // drawn strips for each direction: <sprite>_walk_side / _front / _back
      for (const v of ['side', 'front', 'back']) {
        const url = this.ctx.manifest.painted?.[`${key}_walk_${v}`];
        if (url) this.load.image(`${key}_walk_${v}`, url);
      }
    }
  }

  create() {
    makeTextures(this);
    this.makeMarker();
    this.cameras.main.transparent = true;
    this.scale.on('resize', () => this.fit());
    this.input.on('pointerdown', (p) => this.onTap(p));
    this.input.on('pointermove', (p) => { this.hoverPt = p; });
    this.ctx.onReady?.(this);
  }

  /** Stick and keys, through the shared Input (analog: a light push walks slower). */
  keyMove(dt) {
    const p = this.player;
    if (!this.controls || this.ctx.blocked() || !p) return false;
    const v = this.ctx.input.vector();
    const len = Math.hypot(v.x, v.y);
    if (len < 0.12) {
      if (this.keyWalking) { p.walking = false; this.keyWalking = false; }
      return false;
    }
    this.walkToken = (this.walkToken ?? 0) + 1;
    p.path = [];
    const sp = (this.walkSpeed ?? WALK_SPEED) * Math.min(1, len) * (p.scale / 0.3) * dt;
    const tryMove = (x, y) => (!this.nav || inside(this.nav.area, [x, y]) ? ((p.x = x), (p.y = y), true) : false);
    const ys = this.ctx.D.walk?.groundYScale ?? 0.7; // a step toward the camera covers fewer pixels
    const nx = p.x + (v.x / len) * sp, ny = p.y + (v.y / len) * sp * ys;
    if (!tryMove(nx, ny)) { tryMove(nx, p.y) || tryMove(p.x, ny); }
    p.walking = true;
    this.keyWalking = true;
    p.face(v.x);
    return true;
  }

  /** Tap-to-walk, at this scene's speed. */
  goTo(pt) {
    if (!this.player) return Promise.resolve(false);
    const ok = super.goTo(pt);
    this.player.speed = this.walkSpeed ?? WALK_SPEED;
    return ok;
  }
}

/**
 * Start the Phaser layer. Returns { ready, enter(node, api), setVisible(v) }.
 * ctx: { D, manifest, input, hud, talk, minimap }
 */
export function createExplore(parent, ctx) {
  const painting = ctx.D.scenes[ctx.node.painting];
  const people = ctx.node.people ?? [];
  const keys = [painting.bg, painting.night, ctx.D.playerArt.sprite, ...people.map((id) => ctx.D.npcs[id]?.art?.sprite)].filter(Boolean);
  const sceneCtx = {
    D: ctx.D, manifest: ctx.manifest, input: ctx.input, firstKeys: keys,
    walkSprites: [ctx.D.playerArt.sprite, ...people.map((id) => ctx.D.npcs[id]?.art?.sprite)].filter(Boolean),
    blocked: () => ctx.talk.open,
    hud: { setPrompt: () => {} },
  };
  const ready = new Promise((resolve) => {
    sceneCtx.onReady = (s) => {
      // rest until the walk begins, so the videos have the phone to themselves
      if (!parent.classList.contains('on')) game.loop.sleep();
      resolve(s);
    };
  });
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    transparent: true,
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    render: { antialias: true, powerPreference: 'low-power' },
    fps: { target: 60 },
    scene: [ExploreScene],
    callbacks: { preBoot: (g) => g.registry.set('demo', sceneCtx) },
  });

  function setVisible(v) {
    parent.classList.toggle('on', v);
    if (v) game.loop.wake(); else setTimeout(() => { if (!parent.classList.contains('on')) game.loop.sleep(); }, 400);
  }

  /** Walk the village until the node's tasks are done. */
  async function enter(node, { onQuest }) {
    const s = await ready;
    const { D } = ctx;
    const def = D.scenes[node.painting];
    // a later walk (e.g. the market) brings its own painting and people
    await s.loadKeys([def.bg, def.night, ...(node.people ?? []).map((id) => D.npcs[id]?.art?.sprite)].filter(Boolean));
    sceneCtx.canTalk = (id) => node.tasks.some((t) => t.talk === id) || !!node.idle?.[id];
    s.build(node.painting, { present: node.people ?? [] });
    if (node.start) { s.player.x = node.start[0]; s.player.y = node.start[1]; }
    s.player.face(-1);
    s.camMul = node.zoom ?? 1;
    // walking speed in his own heights per second, so he looks right at every depth (speed is in
    // painting px at scale 0.3, which Actor scales by depth)
    s.walkSpeed = node.walkSpeed ?? (D.walk.speed * 0.3 * s.player.baseH);
    s.fit(true);
    const allHotspots = def.hotspots ?? {};
    let taskIndex = 0;
    let resolveDone;
    const done = new Promise((r) => { resolveDone = r; });

    const applyTask = () => {
      const t = node.tasks[taskIndex];
      // only the current task's place is open; people can always be spoken to
      s.def = { ...def, hotspots: t?.go ? { [t.go]: allHotspots[t.go] } : {} };
      s.setTarget(t ? (t.talk ? { npc: t.talk } : { hotspot: t.go }) : null);
      if (t?.quest) onQuest(t.quest);
      const at = t?.talk ? s.actors[t.talk] : t?.go ? { x: allHotspots[t.go].at[0], y: allHotspots[t.go].at[1] } : null;
      if (node.minimap !== false) ctx.minimap.setTarget(at ? [(at.x / D.sceneSize.w) * 100, (at.y / D.sceneSize.h) * 100] : null);
    };

    sceneCtx.onInteract = async (target) => {
      const t = node.tasks[taskIndex];
      s.controls = false;
      if (target.npc) {
        if (t?.talk === target.npc) {
          await ctx.talk.lines(D.dialogue.conversations[t.conversation].lines);
          taskIndex += 1;
          applyTask();
        } else if (node.idle?.[target.npc]) await ctx.talk.lines([node.idle[target.npc]]);
      } else if (target.hotspot && t?.go === target.hotspot) {
        taskIndex += 1;
        applyTask();
      }
      s.controls = true;
      if (taskIndex >= node.tasks.length) { s.controls = false; resolveDone(); }
    };

    // the context button and the "Talk · name" pill follow what is near
    let last = null;
    sceneCtx.hud.setPrompt = (label, x, y) => {
      const near = s.near;
      const key = near ? JSON.stringify(near) : null;
      if (near?.npc) {
        ctx.hud.setTalk(`Talk · ${D.npcs[near.npc].name}`, x, y);
        ctx.hud.setAction('Talk', { pulse: true });
      } else if (near?.hotspot) {
        ctx.hud.setTalk(label, x, y);
        ctx.hud.setAction('Go', { pulse: true });
      } else {
        ctx.hud.setTalk(null);
        ctx.hud.setAction('Explore', { enabled: false });
      }
      last = key;
    };
    const offAct = ctx.input.on('action', (phase) => {
      if (phase === 'down' && s.controls && !ctx.talk.open && s.near) s.interact(s.near);
    });

    // mini-map follows the player
    let px = s.player.x, py = s.player.y, heading = 0;
    s.onFrame = () => {
      const p = s.player;
      if (!p || node.minimap === false) return; // the mini-map is of the village
      const dx = p.x - px, dy = p.y - py;
      if (Math.hypot(dx, dy) > 0.5) heading = (Math.atan2(dx, -dy) * 180) / Math.PI;
      px = p.x; py = p.y;
      ctx.minimap.setPlayer([(p.x / D.sceneSize.w) * 100, (p.y / D.sceneSize.h) * 100], heading);
    };

    applyTask();
    s.controls = true;
    await done;
    offAct();
    s.onFrame = null;
    sceneCtx.hud.setPrompt = () => {};
    ctx.hud.setTalk(null);
    s.setTarget(null);
    ctx.minimap.setTarget(null);
    return last;
  }

  return { ready, enter, setVisible, game };
}
