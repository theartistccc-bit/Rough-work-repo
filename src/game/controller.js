// Glue between the world, the game model and the UI: what happens when you act on something.
import * as G from '../state/game.js';
import { displayLine } from '../systems/dialogue/dialogue.js';
import { partStatus, missingMaterials } from '../systems/repair/repair.js';
import { resolveIngredients } from '../systems/cooking/cooking.js';
import { castParams } from '../systems/fishing/fishing.js';
import { stageOf } from '../systems/relationships/relationships.js';
import { saveGame } from '../systems/save/save.js';
import { makeRng } from '../systems/rng.js';
import { timingBar, labour, fireTending, wrestling, clapping } from '../ui/minigames.js';
import { openBarter } from '../ui/barterPanel.js';
import { openBag, openJournal } from '../ui/journal.js';
import { esc } from '../ui/ui.js';

export class Controller {
  constructor({ D, state, ui }) {
    this.D = D;
    this.state = state;
    this.ui = ui;
    this.chapter = G.chapterOf(D, state);
    ui.onHudButton = (b) => (b === 'bag' ? this.bag() : this.journal());
    addEventListener('keydown', (e) => {
      if (ui.busy || e.repeat) return;
      if (e.code === 'KeyB' || e.code === 'KeyI') this.bag();
      if (e.code === 'KeyJ') this.journal();
    });
  }

  // ---------- text ----------
  text(id, vars) {
    const l = displayLine(this.D.dialogue, id, vars);
    const name = l.speaker === 'player' ? 'You' : this.D.npcs[l.speaker]?.name ?? '';
    return { ...l, name, pending: l.efikPending, narration: l.speaker === 'narrator' };
  }

  say(ids, vars) {
    return this.ui.say(ids.filter(Boolean).map((id) => this.text(id, vars)));
  }

  async sayMsgs(msgs = []) {
    if (msgs.length) await this.ui.say(msgs.map((m) => this.text(m.id, m.vars)));
  }

  /** After any action: messages, quest toasts, autosave, and the chapter ending. */
  async after(res) {
    if (!res) return;
    await this.sayMsgs(res.msgs);
    const q = res.quests;
    if (q) {
      for (const id of q.completed) this.ui.toast(`✓ ${this.D.quests.quests[id].title}`, 'quest');
      for (const id of q.unlocked) this.ui.toast(`New: ${this.D.quests.quests[id].title}`, 'new');
    }
    this.save();
    if (q?.chapterJustCompleted) this.pendingChapterEnd = true;
  }

  save() { saveGame(this.state); }

  objective() {
    const id = this.chapter.quests.find((q) => this.state.quests.status[q] === 'active');
    return id ? { id, ...this.D.quests.quests[id] } : null;
  }

  // ---------- panels ----------
  bag() {
    if (this.ui.busy) return;
    openBag({
      ui: this.ui, D: this.D, state: this.state,
      onEat: async (id) => {
        const r = G.eatItem(this.state, this.D, id);
        this.ui.closePanel();
        if (r.ok) this.ui.toast(`You eat the ${this.D.items[id].name.toLowerCase()}.`);
        await this.after(r);
      },
    });
  }

  journal() {
    if (this.ui.busy) return;
    openJournal({ ui: this.ui, D: this.D, state: this.state, chapter: this.chapter });
  }

  // ---------- acting on things ----------
  async interact(target) {
    if (this.ui.busy || !target) return;
    if (target.kind === 'npc') return this.person(target.id);
    switch (target.type) {
      case 'hut': return this.hut();
      case 'hearth': return this.hearth();
      case 'gather': return this.gather(target.id);
      case 'fish': return this.fish();
      case 'square': return this.square();
      default:
    }
  }

  async person(id) {
    const { D, state } = this;
    const npc = D.npcs[id];
    if (!state.talked[id]) await this.talkTo(id);
    if (this.ui.busy) return;
    const entry = G.npcEntry(state, D, id);
    const trader = D.barter.traders[id] && G.traderOpen(state, D, id);
    const gifts = Object.keys(state.inventory).filter((i) => !D.items[i].keep && state.inventory[i] > 0);
    const stage = stageOf(state.relationships[id], D.relationships.stages).label;
    this.ui.panel({
      title: npc.name,
      html: `<p>${esc(npc.role)}. <em>Now: ${esc(entry.activity)}.</em></p><p class="note">${esc(stage)}</p>`,
      buttons: [
        { label: 'Talk', onClick: async () => { this.ui.closePanel(); await this.talkTo(id); } },
        ...(trader ? [{ label: 'Barter', onClick: () => this.barter(id) }] : []),
        { label: 'Give a gift', kind: 'alt', disabled: !gifts.length, onClick: () => this.giftMenu(id, gifts) },
        { label: 'Leave', kind: 'alt', onClick: () => this.ui.closePanel() },
      ],
    });
  }

  async talkTo(id) {
    const r = G.talk(this.state, this.D, id);
    await this.say(r.lines ?? []);
    await this.after(r);
  }

  giftMenu(id, gifts) {
    const { D, state } = this;
    this.ui.panel({
      title: `A gift for ${D.npcs[id].name}`,
      html: '<p>What will you give? They may not want it.</p>',
      buttons: [
        ...gifts.map((i) => ({
          label: D.items[i].name, sub: `× ${state.inventory[i]}`,
          onClick: async () => {
            this.ui.closePanel();
            const r = G.gift(state, D, id, i);
            if (r.line) await this.say([r.line]);
            if (r.ok) this.ui.toast(`You gave ${D.items[i].name.toLowerCase()}.`);
            await this.after(r);
          },
        })),
        { label: 'Never mind', kind: 'alt', onClick: () => this.ui.closePanel() },
      ],
    });
  }

  barter(id) {
    openBarter({
      ui: this.ui, D: this.D, state: this.state, G, traderId: id,
      text: (line, vars) => this.text(line, vars),
      onResult: (r) => {
        if (r.ok) this.ui.toast('Trade made.');
        for (const qid of r.quests?.completed ?? []) this.ui.toast(`✓ ${this.D.quests.quests[qid].title}`, 'quest');
        if (r.quests?.chapterJustCompleted) this.pendingChapterEnd = true;
        this.save();
      },
    });
  }

  // ---------- home ----------
  async hut() {
    const { D, state } = this;
    if (!state.flags.compound_given) return this.say(['hut.locked']);
    const def = D.repairs.hut;
    const clock = D.rules.clock;
    const partButtons = Object.entries(def.parts).map(([pid, p]) => {
      const st = partStatus(state.hut, pid);
      const miss = missingMaterials(def, pid, state.inventory);
      const need = Object.entries(miss).map(([i, n]) => `${n} more ${D.items[i].name.toLowerCase()}`).join(', ');
      if (st === 'done') return { label: `${p.label}: mended`, disabled: true, kind: 'alt' };
      if (st === 'in_progress') return { label: `Work on the ${p.label.toLowerCase()}`, sub: `${state.hut.parts[pid].work}/${p.work}`, onClick: () => this.repair(pid) };
      return need
        ? { label: `${p.label}`, sub: `needs ${need}`, disabled: true, kind: 'alt' }
        : { label: `Repair the ${p.label.toLowerCase()}`, sub: `uses ${Object.entries(p.needs).map(([i, n]) => `${n} ${D.items[i].name.toLowerCase()}`).join(', ')}`, onClick: () => this.repair(pid) };
    });
    const hints = Object.entries(def.parts).filter(([pid]) => partStatus(state.hut, pid) === 'broken').map(([, p]) => `<li>${esc(p.hint)}</li>`).join('');
    this.ui.panel({
      title: def.name,
      html: state.flags.hut_repaired ? '<p>The hut is whole. It is yours.</p>' : `<p>Broken, but yours.</p>${hints ? `<ul class="hints">${hints}</ul>` : ''}`,
      buttons: [
        ...partButtons,
        { label: D.rules.rest.label, kind: 'alt', disabled: state.minutes >= D.rules.rest.waitUntil, onClick: async () => { this.ui.closePanel(); await this.after(G.rest(state, D)); } },
        { label: 'Sleep', kind: 'alt', disabled: state.minutes < clock.eveningStart, sub: state.minutes < clock.eveningStart ? 'after dark' : '', onClick: () => this.sleep() },
        { label: 'Leave', kind: 'alt', onClick: () => this.ui.closePanel() },
      ],
    });
  }

  async repair(pid) {
    const { D, state } = this;
    const p = D.repairs.hut.parts[pid];
    const start = G.repairStart(state, D, pid);
    if (!start.ok) return;
    const doneMsgs = [];
    const why = await labour(this.ui, {
      title: `Mending the ${p.label.toLowerCase()}`,
      text: 'Press Work (or E / Space) again and again.',
      progress: state.hut.parts[pid].work / p.work,
      onTap: () => {
        const r = G.repairWork(state, D, pid);
        if (r.ok) doneMsgs.push(...r.msgs);
        for (const id of r.quests?.completed ?? []) this.ui.toast(`✓ ${D.quests.quests[id].title}`, 'quest');
        if (r.quests?.chapterJustCompleted) this.pendingChapterEnd = true;
        return { ok: r.ok, done: r.partDone, progress: state.hut.parts[pid].work / p.work, message: r.ok ? '' : this.text('hunger.weak').text };
      },
    });
    this.ui.closePanel();
    this.save();
    if (doneMsgs.length) await this.sayMsgs(doneMsgs);
    if (why === 'weak') await this.say(['hunger.weak']);
    this.scene?.refreshHut();
  }

  async sleep() {
    this.ui.closePanel();
    const r = G.sleep(this.state, this.D);
    if (!r.ok) return;
    this.scene?.fadeNight();
    await this.after(r);
    await this.morningNews();
  }

  async morningNews() {
    const news = this.state.news ?? [];
    if (!news.length) return;
    this.ui.panel({
      title: this.text('village.news.header').text,
      html: `<ul class="news">${news.map((n) => `<li>${esc(this.text(n.id, n.vars).text)}</li>`).join('')}</ul>`,
      buttons: [{ label: 'Start the day', onClick: () => this.ui.closePanel() }],
    });
    this.state.news = [];
  }

  async hearth() {
    const { D, state } = this;
    if (!state.flags.compound_given) return this.say(['hut.locked']);
    const R = D.recipes.recipes;
    const buttons = state.recipesKnown.map((rid) => {
      const r = resolveIngredients(R[rid], state.inventory, D.items);
      const need = r.missing.map((m) => (m.category ? `a ${m.category}` : D.items[m.item].name.toLowerCase())).join(', ');
      return { label: `Cook ${R[rid].name.toLowerCase()}`, sub: r.ok ? `fills ${D.items[R[rid].makes].food}` : `needs ${need}`, disabled: !r.ok, onClick: () => this.cook(rid) };
    });
    const dishes = Object.keys(state.inventory).filter((i) => D.items[i].food > 0);
    this.ui.panel({
      title: 'Your hearth',
      html: '<p>Wood for the fire, food for the pot.</p>',
      buttons: [
        ...buttons,
        ...dishes.map((i) => ({ label: `Eat ${D.items[i].name.toLowerCase()}`, sub: `× ${state.inventory[i]}`, onClick: () => this.eat(i) })),
        { label: 'Leave', kind: 'alt', onClick: () => this.ui.closePanel() },
      ],
    });
  }

  async cook(rid) {
    const { D, state } = this;
    const recipe = D.recipes.recipes[rid];
    const fire = await fireTending(this.ui, {
      title: `Cooking ${recipe.name.toLowerCase()}`,
      text: 'Keep the fire in the green until the food is cooked.',
      cfg: D.recipes.fire,
    });
    const r = G.cookRecipe(state, D, rid, fire.success ? fire.quality : 0);
    this.ui.closePanel();
    await this.after(r);
    if (r.ok) {
      this.ui.panel({
        title: recipe.name,
        html: `<p>Hot from the fire.</p>`,
        buttons: [
          { label: 'Eat it now', onClick: () => this.eat(r.dish) },
          { label: 'Keep it for later', kind: 'alt', onClick: () => this.ui.closePanel() },
        ],
      });
    }
  }

  async eat(id) {
    this.ui.closePanel();
    const r = G.eatItem(this.state, this.D, id);
    if (r.ok) this.ui.toast(`You eat the ${this.D.items[id].name.toLowerCase()}.`);
    await this.after(r);
  }

  // ---------- work outside ----------
  async gather(spotId) {
    const r = G.gather(this.state, this.D, spotId);
    if (r.ok) {
      for (const [id, n] of Object.entries(r.gained)) this.ui.toast(`+${n} ${this.D.items[id].name}`);
      this.scene?.workPuff();
    }
    await this.after(r);
  }

  async fish() {
    const { D, state } = this;
    const can = G.canFishNow(state, D);
    if (!can.ok) return this.sayMsgs(can.msgs);
    const rng = makeRng((state.day * 1000 + state.minutes) | 0);
    let again = true;
    while (again) {
      const params = castParams(state.skills.fishing, D.fishing, rng);
      const cast = await timingBar(this.ui, {
        title: 'Fishing at the dock',
        text: 'Wait for it... pull when the marker crosses the green.',
        params,
      });
      const r = G.fishCast(state, D, cast, Math.random);
      this.ui.closePanel();
      await this.after(r);
      if (!r.ok) return;
      again = await new Promise((resolve) => this.ui.panel({
        title: r.caught ? D.items[r.caught].name : 'Nothing this time',
        html: `<p>${r.caught ? 'Into the basket it goes.' : 'The river keeps its fish, for now.'}</p>`,
        buttons: [
          { label: 'Cast again', onClick: () => { this.ui.closePanel(); resolve(true); } },
          { label: 'Done', kind: 'alt', onClick: () => { this.ui.closePanel(); resolve(false); } },
        ],
      }));
      if (again && !G.canFishNow(state, D).ok) { await this.say(['hunger.weak']); again = false; }
    }
  }

  // ---------- the moonlight gathering ----------
  async square() {
    const { D, state } = this;
    if (!G.gatheringOpen(state, D)) return this.say(['square.day']);
    const r = G.attendGathering(state, D);
    await this.after(r);
    const plan = r.plan;
    await this.ui.say([
      { narration: true, text: `${plan.featuredLabel}. ${plan.featuredDesc}` },
      ...plan.vignettes.map((v) => ({ narration: true, text: v })),
    ]);
    await this.gatheringMenu();
  }

  async gatheringMenu() {
    const { D, state } = this;
    const cfg = D.festivals.moonlight;
    const plan = G.tonightsGathering(state, D);
    const comp = D.npcs[cfg.companion];
    const opp = cfg.wrestlers[1];
    const star = (id) => (plan.featured === id ? '★ ' : '');
    this.ui.panel({
      title: 'The moonlight gathering',
      html: `<p>${esc(plan.featuredLabel)}. The fire crackles; someone starts a song.</p>`,
      buttons: [
        { label: `${star('storytelling')}Listen to a tale`, onClick: () => this.tale() },
        { label: `${star('wrestling')}Watch the wrestling`, onClick: () => this.activity('watch') },
        { label: `${star('wrestling')}Challenge ${D.npcs[opp].name}`, onClick: () => this.wrestle(opp) },
        { label: `${star('games')}${star('dancing')}Join the clapping game`, onClick: () => this.clap() },
        { label: `Look for ${comp.name}`, onClick: () => this.activity('companion') },
        { label: 'Go home', kind: 'alt', onClick: () => this.leaveGathering() },
      ],
    });
  }

  async tale() {
    const { D } = this;
    this.ui.closePanel();
    const t = D.festivals.moonlight.tales[0];
    const teller = D.npcs[t.teller].name;
    await this.ui.say(t.en.map((text) => ({ name: teller, text, pending: true })));
    await this.after(G.gatheringActivity(this.state, D, 'tale'));
    return this.backToFire();
  }

  async activity(kind, outcome) {
    this.ui.closePanel();
    await this.after(G.gatheringActivity(this.state, this.D, kind, outcome));
    return this.backToFire();
  }

  async wrestle(opp) {
    const { D } = this;
    const won = await wrestling(this.ui, {
      title: `Wrestling ${D.npcs[opp].name}`,
      text: 'Press Push (or E / Space) as fast as you can to drive your opponent out of the ring.',
      cfg: D.festivals.moonlight.wrestling,
      opponentSkill: D.wrestlingSkill[opp],
    });
    return this.activity('wrestle', { won, opponent: opp });
  }

  async clap() {
    const r = await clapping(this.ui, { cfg: this.D.festivals.moonlight.clapping, rng: Math.random });
    return this.activity('clap', { good: r.good });
  }

  async backToFire() {
    if (!G.gatheringOpen(this.state, this.D)) return this.leaveGathering();
    return this.gatheringMenu();
  }

  async leaveGathering() {
    this.ui.closePanel();
    await this.say([this.D.festivals.moonlight.closingLine, 'gathering.leave']);
    if (this.pendingChapterEnd) this.chapterEnd();
  }

  chapterEnd() {
    this.pendingChapterEnd = false;
    const c = this.chapter;
    const s = this.ui.showScreen(`<div class="end"><p class="kicker">${esc(c.title)}</p><h1>${esc(c.endTitle)}</h1><p>${esc(c.endText)}</p>
      <button class="big">Keep living in ${esc(this.D.world.name)}</button></div>`);
    s.querySelector('button').addEventListener('click', () => this.ui.hideScreen());
  }
}
