// Connects the demo director (rules) to the painted scene and the carved-wood UI (pictures and input).
import * as G from '../state/game.js';
import { displayLine } from '../systems/dialogue/dialogue.js';
import { openDemoBarter } from '../ui/demo/barter.js';
import { fishCast, fishResult } from './minigames/fishing.js';
import { braid } from './minigames/braid.js';
import { wrestle } from './minigames/wrestle.js';
import { findPath, nearestInside } from '../systems/walk/walkarea.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function makeAdapter(ctx) {
  const { D, state, dialog, hud } = ctx;
  const sc = () => ctx.scene;
  const asset = (key) => (key ? ctx.manifest.painted[key] ?? null : null);
  const portraitOf = (speaker) => (speaker === 'player' ? asset(D.playerArt.portrait) : asset(D.npcs[speaker]?.art?.portrait));

  const text = (l) => {
    const { id, vars } = typeof l === 'string' ? { id: l } : l;
    const d = displayLine(D.dialogue, id, vars);
    const narration = d.speaker === 'narrator' || D.dialogue.lines[id]?.narration;
    return {
      name: d.speaker === 'player' ? 'You' : D.npcs[d.speaker]?.name ?? '',
      text: d.text, pending: d.efikPending, narration, player: d.speaker === 'player',
      portrait: narration ? null : portraitOf(d.speaker), speaker: d.speaker,
    };
  };

  const refreshBag = () => hud.setBag(Object.entries(state.inventory)
    .filter(([id, n]) => n > 0 && !D.items[id].keep).map(([id, n]) => ({ id, n, name: D.items[id].name })));

  const say = async (lines) => {
    const ls = (lines ?? []).map(text);
    // the speaker turns to you while they talk
    for (const l of ls) if (l.speaker && sc().actors[l.speaker] && sc().player) sc().actors[l.speaker].faceTowards(sc().player.x);
    await dialog.say(ls);
    refreshBag();
  };

  let objectiveDone = null;
  ctx.onInteract = async (t) => {
    const s = sc();
    if (!s.controls) return;
    const goal = s.target;
    if (goal && ((t.npc && t.npc === goal.npc) || (t.hotspot && t.hotspot === goal.hotspot))) {
      s.controls = false;
      s.setTarget(null);
      hud.setObjective(null);
      objectiveDone?.();
      return;
    }
    // anything else: people answer in their own words, places say why not now
    s.controls = false;
    if (t.npc) {
      const r = G.talk(state, D, t.npc);
      await say(r.lines ?? []);
      if (r.msgs?.length) await say(r.msgs);
    } else if (t.hotspot === 'to_square' && !G.gatheringOpen(state, D)) await say(['square.day']);
    else await say([{ id: 'demo.notyet', vars: { goal: ctx.objectiveText?.toLowerCase() ?? '' } }]);
    s.controls = true;
  };

  return {
    say,

    async scene(id, { title, present, intro, playerAt }) {
      hud.setObjective(null);
      const s = sc();
      const def = D.scenes[id];
      const keys = [def.bg, def.night, ...(def.props ?? []).map((p) => p.key), D.playerArt.sprite,
        ...present.map((n) => D.npcs[n].art.sprite)].filter(Boolean);
      if (s.def) await s.fade(true, 500);
      await s.loadKeys(keys);
      const night = id === 'square' ? 0 : 0;
      s.build(id, { present, noPlayer: intro === 'dawn' || (id === 'village' && !state.flags.arrived), playerAt, night });
      s.setTarget(null);
      refreshBag();
      await s.fade(false, 700);
      if (title) hud.title(title);
      if (title) await wait(900);
    },

    async refreshPeople(present) {
      const s = sc();
      for (const id of present) if (!s.actors[id]) s.addPerson(id, s.def.people?.[id]);
    },

    async choose(who, lines, prompt) {
      const head = prompt ? text(prompt) : { name: 'You', portrait: portraitOf('player'), player: true, text: '' };
      const i = await dialog.choose(head, lines.map((l) => text(l).text));
      const chosen = text(lines[i]);
      if (chosen.player) await dialog.say([{ ...chosen, portrait: portraitOf('player') }]);
      return i;
    },

    objective(step) {
      const s = sc();
      ctx.objectiveText = step.text;
      hud.setObjective(step.text);
      s.setTarget(step.target);
      s.controls = true;
      return new Promise((resolve) => { objectiveDone = () => { objectiveDone = null; resolve(); }; });
    },

    async walk(who, to) {
      const s = sc();
      const a = s.actors[who];
      if (!a) return;
      const path = s.nav ? findPath(s.nav, [a.x, a.y], to) : [to];
      await a.walkTo(path, 120);
      if (s.player) a.faceTowards(s.player.x);
    },

    async cinematic(shot) {
      const s = sc();
      if (shot === 'creekDawn') {
        s.camMul = 1.45;
        s.camFocus = [520, 300];
        s.fit(true);
        s.shot({ focus: [700, 400], mul: 1.0, ms: 14000, ease: 'Sine.easeInOut' });
        await wait(1600);
      }
      if (shot === 'canoeArrival') await canoeArrival(s, D);
    },

    wait: (ms) => wait(ms),

    async fishCast(params, info) { return fishCast(sc(), hud, params, info, D); },
    async fishResult(fish, msgs) { await fishResult(sc(), hud, fish, msgs.map((m) => text(m).text), D); refreshBag(); },

    async barter(traderId, { propose }) {
      const made = await openDemoBarter({
        hud, D, state, G, traderId, propose: (o, a) => { const r = propose(o, a); refreshBag(); return r; },
        text: (line, vars) => text({ id: line, vars }), iconFor: ctx.iconFor, portrait: portraitOf(traderId),
      });
      refreshBag();
      return made;
    },

    async giftShown(npc, item, ok) {
      if (ok) hud.toast(`Gave ${D.items[item].name.toLowerCase()}`, 'good');
      refreshBag();
    },

    braid: (cfg) => braid(sc(), hud, cfg, D),
    npcBout: async () => {},
    wrestle: (opp, cfg, skill) => wrestle(sc(), hud, opp, cfg, skill, D),

    async nightfall(step, present) {
      const s = sc();
      s.shot({ focus: [700, 420], mul: 1.08, ms: 6000 });
      await new Promise((resolve) => s.tweens.addCounter({
        from: 0, to: 1, duration: 6500, ease: 'Sine.easeInOut',
        onUpdate: (tw) => s.setNight(tw.getValue()), onComplete: resolve,
      }));
      // people go where their evening takes them
      for (const [id, a] of Object.entries(s.actors)) {
        if (id === 'player') continue;
        if (!present.includes(id)) s.tweens.add({ targets: [a.sprite, a.shadow], alpha: 0, duration: 800, onComplete: () => a.setHidden(true) });
      }
      for (const id of present) {
        const to = s.def.nightPeople?.[id];
        if (!to) continue;
        const a = s.actors[id] ?? s.addPerson(id, [to[0] + (to[0] > 700 ? 140 : -140), to[1] + 30]);
        a.night = 1;
        const path = s.nav ? findPath(s.nav, [a.x, a.y], to) : [to];
        a.walkTo(path, 110);
      }
      await s.releaseCamera(1200);
    },

    async end() {
      hud.setObjective(null);
      await ctx.onEnd?.();
    },
  };
}

async function canoeArrival(s, D) {
  const c = s.def.canoe;
  const canoe = s.add.image(c.from[0], c.from[1], 'canoe').setOrigin(0.5, 0.62).setScale(c.fromScale);
  s.extra.push(canoe);
  const player = s.addPlayer([c.from[0], c.from[1]], -1);
  player.extraScale = 0.85;
  s.camMul = 1.6;
  s.camFocus = [c.from[0] - 60, c.from[1]];
  s.fit(true);
  s.shot({ focus: [c.to[0] - 40, c.to[1] - 20], mul: 1.25, ms: 6000, ease: 'Sine.easeInOut' });
  const wake = s.add.particles(0, 0, 'soft', {
    speed: { min: 2, max: 8 }, lifespan: 1800, scale: { start: 0.05, end: 0.35 }, alpha: { start: 0.35, end: 0 },
    tint: 0xdfe8ee, frequency: 120, blendMode: 'ADD',
  }).setDepth(2);
  s.extra.push(wake);
  await new Promise((resolve) => s.tweens.addCounter({
    from: 0, to: 1, duration: 6000, ease: 'Sine.easeOut',
    onUpdate: (tw) => {
      const k = tw.getValue();
      const t = s.time.now / 1000;
      canoe.x = c.from[0] + (c.to[0] - c.from[0]) * k;
      canoe.y = c.from[1] + (c.to[1] - c.from[1]) * k + Math.sin(t * 2) * 1.2;
      canoe.setScale(c.fromScale + (c.toScale - c.fromScale) * k);
      canoe.setRotation(Math.sin(t * 1.6) * 0.02);
      player.x = canoe.x + canoe.displayWidth * 0.12;
      player.y = canoe.y + canoe.displayHeight * 0.05;
      canoe.setDepth(player.y + 1);
      wake.setPosition(canoe.x + canoe.displayWidth * 0.3, canoe.y + canoe.displayHeight * 0.2);
      wake.emitting = k < 0.92;
    },
    onComplete: resolve,
  }));
  // step out onto the dock
  const land = s.nav ? nearestInside(s.nav.area, c.land) : c.land;
  const sx = player.x, sy = player.y;
  await new Promise((resolve) => s.tweens.addCounter({
    from: 0, to: 1, duration: 650, ease: 'Sine.easeInOut',
    onUpdate: (tw) => {
      const k = tw.getValue();
      player.x = sx + (land[0] - sx) * k;
      player.y = sy + (land[1] - sy) * k;
      player.offsetY = -Math.sin(k * Math.PI) * 18;
      player.extraScale = 0.85 + 0.15 * k;
    },
    onComplete: () => { player.offsetY = 0; resolve(); },
  }));
  canoe.setDepth(c.to[1] - 30);
  s.releaseCamera(1400);
}
