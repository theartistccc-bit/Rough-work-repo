// The presentation demo, played from data/demo.json. The director applies the real game rules
// (state/game.js); an adapter draws and asks the player. With a scripted adapter the whole
// demo runs in Vitest.
import * as G from '../../state/game.js';
import { entryAt } from '../npc/schedule.js';
import { castParams } from '../fishing/fishing.js';
import { braidResult } from '../hair/braid.js';
import { makeRng } from '../rng.js';

/** Who is in a painted scene right now: their schedule puts them in one of its places. */
export function presentIn(state, D, sceneDef, overrides = {}) {
  const places = sceneDef.places ?? [];
  return Object.keys(D.npcs).filter((id) => {
    if (!D.npcs[id].art) return false; // only people with a painting can be drawn
    if (id in overrides) return overrides[id] !== null;
    const e = entryAt(D.npcs[id].schedule, state.minutes);
    return places.includes(e.place) && !e.hidden;
  });
}

const fishIn = (state, D) => Object.keys(state.inventory).filter((i) => state.inventory[i] > 0 && D.items[i].category === 'fish');

export class Director {
  constructor({ D, state, script, adapter, rng = Math.random }) {
    Object.assign(this, { D, state, script, adapter, rng });
    this.log = [];
    this.overrides = {}; // scripted positions, e.g. someone waiting at the dock for the canoe
    this.sceneId = null;
  }

  /** Play the demo. fromScene > 0 plays the earlier scenes instantly with `fast` (an adapter) first. */
  async run({ fromScene = 0, fast = null } = {}) {
    const steps = this.script.steps;
    let start = 0;
    if (fromScene > 0 && fast) {
      const sceneAt = steps.map((s, i) => (s.do === 'scene' ? i : -1)).filter((i) => i >= 0);
      start = sceneAt[Math.min(fromScene, sceneAt.length - 1)];
      const real = this.adapter;
      this.adapter = fast;
      await this.steps(steps.slice(0, start));
      this.adapter = real;
    }
    await this.steps(steps.slice(start));
    return this.state;
  }

  async steps(list = []) {
    for (const step of list) {
      if (this.stopped) return;
      this.log.push(step.do);
      await this.step(step);
    }
  }

  async after(res) {
    if (!res) return;
    if (res.msgs?.length) await this.adapter.say(res.msgs);
  }

  present() {
    return presentIn(this.state, this.D, this.D.scenes[this.sceneId], this.overrides);
  }

  async step(s) {
    const { D, state, adapter } = this;
    switch (s.do) {
      case 'scene': {
        if (s.minutes !== undefined) state.minutes = s.minutes;
        this.overrides = { ...(s.place ?? {}) };
        this.sceneId = s.scene;
        await adapter.scene(s.scene, { title: s.title, present: this.present(), overrides: this.overrides, intro: s.intro, playerAt: s.playerAt });
        return;
      }
      case 'place': // move someone in or out of the current scene (story override of their schedule)
        Object.assign(this.overrides, s.place);
        await adapter.refreshPeople?.(this.present(), this.overrides);
        return;
      case 'say':
        return adapter.say(s.lines);
      case 'conversation': {
        const r = G.runConversation(state, D, s.id);
        await adapter.say(r.lines);
        return this.after(r);
      }
      case 'talk': {
        const r = G.talk(state, D, s.npc);
        await adapter.say(r.lines ?? []);
        return this.after(r);
      }
      case 'effects':
        return this.after(G.applyChoice(state, D, s.effects));
      case 'choose': {
        const opts = s.options.filter((o) => !o.ifItem || fishIn(state, D).length);
        const i = await adapter.choose(s.who, opts.map((o) => o.line), s.prompt);
        const o = opts[i] ?? opts[0];
        if (o.effects) G.applyChoice(state, D, o.effects);
        return this.steps(o.then);
      }
      case 'objective':
        return adapter.objective(s);
      case 'walk':
        return adapter.walk(s.who, s.to, s);
      case 'cinematic':
        return adapter.cinematic(s.shot, s);
      case 'wait':
        return adapter.wait?.(s.ms);
      case 'fish':
        return this.fish(s);
      case 'barter':
        return this.barter(s);
      case 'gift':
        return this.gift(s);
      case 'braid':
        return this.braid(s);
      case 'gathering':
        return this.gathering(s);
      case 'wrestle':
        return this.wrestle(s);
      case 'companion':
        return this.companion(s);
      case 'nightfall':
        state.minutes = s.minutes;
        return adapter.nightfall(s, this.present());
      case 'end':
        this.stopped = true;
        return adapter.end(s);
      default:
        throw new Error(`demo: unknown step ${s.do}`);
    }
  }

  // ---------- the creek ----------
  async fish(s) {
    const { D, state, adapter } = this;
    const rng = makeRng(state.day * 1000 + state.minutes);
    let caught = 0, casts = 0;
    while (caught < s.want && casts < s.maxCasts) {
      casts += 1;
      const params = castParams(state.skills.fishing, D.fishing, rng);
      const cast = await adapter.fishCast(params, { casts, caught, want: s.want });
      const r = G.fishCast(state, D, cast, this.rng);
      if (!r.ok) { await this.after(r); break; }
      if (r.caught) caught += 1;
      await adapter.fishResult(r.caught, r.msgs);
    }
    // A friend does not let you go home empty-handed: a favour, remembered, not paid for.
    if (caught < s.want && s.helpGift) {
      await adapter.say(s.helpLines);
      G.applyChoice(state, D, { give: s.helpGift });
    }
    return { caught, casts };
  }

  // ---------- the market ----------
  async barter(s) {
    const { D, state, adapter } = this;
    let trades = 0;
    while (trades < (s.atLeast ?? 1)) {
      const made = await adapter.barter(s.trader, {
        propose: (offer, ask) => {
          const r = G.trade(state, D, s.trader, offer, ask);
          if (r.ok) trades += 1;
          return r;
        },
      });
      if (!made && trades < (s.atLeast ?? 1)) await adapter.say(s.nudge ?? []);
      if (adapter.giveUpBarter?.()) break;
    }
    return trades;
  }

  async gift(s) {
    const { D, state, adapter } = this;
    const item = s.item === 'any_fish' ? fishIn(state, D)[0] : s.item;
    if (!item) return adapter.say(s.ifNone ?? []);
    const r = G.gift(state, D, s.npc, item);
    await adapter.giftShown?.(s.npc, item, r.ok);
    const lines = r.ok ? [{ id: 'gift.given', vars: { item: D.items[item].name.toLowerCase(), npc: D.npcs[s.npc].name } }] : [];
    if (r.line) lines.push(r.line);
    await adapter.say(lines);
    return this.steps(r.ok ? s.ifAccepted : s.ifRefused);
  }

  // ---------- the hair compound ----------
  async braid(s) {
    const cfg = this.script.minigames.braid;
    const r = await this.adapter.braid(cfg, s);
    const res = braidResult(r.hits, r.total, cfg);
    if (s.relationship?.[res.grade]) G.applyChoice(this.state, this.D, { relationship: s.relationship[res.grade] });
    return this.steps(s.then?.[res.grade]);
  }

  // ---------- the moonlight square ----------
  async gathering() {
    const { D, state, adapter } = this;
    const r = G.attendGathering(state, D);
    this.plan = r.plan;
    await adapter.say(r.msgs);
    // the village's own bout resolves whether or not the player is watching
    const w = G.gatheringActivity(state, D, 'watch');
    await adapter.npcBout?.(this.plan.wrestle);
    return this.after(w);
  }

  async wrestle(s) {
    const { D, state, adapter } = this;
    const won = await adapter.wrestle(s.opponent, D.festivals.moonlight.wrestling, D.wrestlingSkill[s.opponent]);
    await this.after(G.gatheringActivity(state, D, 'wrestle', { won, opponent: s.opponent }));
    return this.steps(won ? s.ifWon : s.ifLost);
  }

  async companion(s) {
    const r = G.gatheringActivity(this.state, this.D, 'companion');
    await this.after(r);
    return this.steps(s[r.mood] ?? s.friends);
  }
}
