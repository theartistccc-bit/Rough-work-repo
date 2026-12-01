// The game model: one plain state object plus actions on it. No Phaser here, so the whole
// chapter can be played in tests. Actions return { ok, reason, msgs } where msgs are
// [{ id, vars }] line ids from data/dialogue.json for the UI to show.
import { add, remove, count } from '../systems/inventory/inventory.js';
import { tickHunger, eat, spendEnergy, canWork } from '../systems/hunger/hunger.js';
import { createRepairState, startPart, addWork, isComplete } from '../systems/repair/repair.js';
import { createTraderState, evaluateTrade, applyTrade, restockTrader } from '../systems/barter/barter.js';
import { pickFish } from '../systems/fishing/fishing.js';
import { cook } from '../systems/cooking/cooking.js';
import { initQuests, updateQuests, chapterDone } from '../systems/quests/quests.js';
import { entryAt, presentAt } from '../systems/npc/schedule.js';
import { offerGift, clampPoints } from '../systems/relationships/relationships.js';
import { planGathering, seedFor } from '../systems/gathering/gathering.js';
import { chooseTalk } from '../systems/dialogue/dialogue.js';
import { phaseOf, isNight } from '../systems/clock/clock.js';
import { makeRng } from '../systems/rng.js';

const msg = (id, vars) => ({ id, vars });

export function chapterOf(D, state) {
  return D.quests.chapters[state.chapter];
}

export function newGame(D) {
  const state = {
    version: 1,
    chapter: 'homecoming',
    day: 1,
    minutes: D.rules.clock.dayStart,
    season: D.rules.clock.season,
    hunger: D.rules.hunger.start,
    player: { ...D.world.playerSpawn },
    inventory: add({}, D.startingInventory),
    flags: {},
    counters: {},
    talked: {},
    chatDay: {},
    skills: { fishing: 0, cooking: 0, wrestling: D.wrestlingSkill.player },
    recipesKnown: Object.entries(D.recipes.recipes).filter(([, r]) => r.known).map(([id]) => id),
    ownFishDishes: 0,
    hut: createRepairState(D.repairs.hut),
    relationships: Object.fromEntries(Object.keys(D.npcs).map((id) => [id, 0])),
    giftsToday: {},
    tradesToday: {},
    fedToday: false,
    traders: Object.fromEntries(Object.entries(D.barter.traders).map(([id, def]) => [id, createTraderState(def)])),
    gathering: { attendedDay: 0, did: {} },
    news: [],
    chapterComplete: false,
  };
  state.quests = initQuests(D.quests.quests, chapterOf(D, state));
  return state;
}

export const facts = (s) => ({ flags: s.flags, counters: s.counters, talked: s.talked });

/** Re-check quests after any action. */
export function refresh(state, D) {
  const r = updateQuests(state.quests, D.quests.quests, facts(state));
  state.quests = r.state;
  let chapterJustCompleted = false;
  if (!state.chapterComplete && chapterDone(state.quests, chapterOf(D, state))) {
    state.chapterComplete = true;
    chapterJustCompleted = true;
  }
  return { completed: r.completed, unlocked: r.unlocked, chapterJustCompleted };
}

const done = (state, D, res) => ({ ...res, quests: refresh(state, D) });
const bump = (state, key, n = 1) => { state.counters[key] = (state.counters[key] ?? 0) + n; };

export const phase = (state, D) => phaseOf(state.minutes, D.rules.clock);
export const night = (state, D) => isNight(state.minutes, D.rules.clock);

/** Where an NPC is right now (schedule), with story overrides. */
export function npcEntry(state, D, npcId) {
  const scripted = chapterOf(D, state).scripted?.positions ?? [];
  for (const p of scripted) {
    if (p.npc !== npcId) continue;
    if (p.afterFlag && !state.flags[p.afterFlag]) continue;
    if (p.untilFlag && state.flags[p.untilFlag]) continue;
    return { place: p.place, activity: p.activity, hidden: false, escort: !!p.escort };
  }
  return entryAt(D.npcs[npcId].schedule, state.minutes);
}

// ---------- time ----------

export function advanceTime(state, D, minutes) {
  const msgs = [];
  state.minutes += minutes;
  state.hunger = tickHunger(state.hunger, minutes, D.rules.hunger);
  if (state.minutes >= D.rules.clock.collapseAt) {
    msgs.push(msg('collapse'));
    msgs.push(...newDay(state, D, { penalty: D.rules.hunger.collapsePenalty }));
  }
  return msgs;
}

/** Night passes. The village resolves its own evening whether the player came or not. */
export function newDay(state, D, { penalty = 0 } = {}) {
  const news = [];
  const cfg = D.festivals.moonlight;
  const present = presentAt(D.npcs, cfg.place, cfg.from + 30);
  const plan = planFor(state, D, present);
  const nm = (id) => D.npcs[id]?.name ?? id;
  if (state.gathering.attendedDay !== state.day) {
    news.push(msg('news.missed', { featured: plan.featuredLabel.toLowerCase() }));
  }
  news.push(msg('news.wrestle', { winner: nm(plan.wrestle.winner), loser: nm(plan.wrestle.loser) }));

  const rng = makeRng(seedFor(state.day, 3));
  news.push(msg('news.catch', { n: 2 + Math.floor(rng() * 4) }));
  for (const [id, def] of Object.entries(D.barter.traders)) state.traders[id] = restockTrader(state.traders[id], def);
  news.push(msg('news.restock'));

  state.day += 1;
  state.minutes = D.rules.clock.dayStart;
  state.hunger = Math.max(0, state.hunger - penalty);
  state.giftsToday = {};
  state.tradesToday = {};
  state.chatDay = {};
  state.fedToday = false;
  state.gathering.did = {};
  state.news = news;
  return [];
}

export function sleep(state, D) {
  const H = D.rules.hunger;
  if (!state.flags.compound_given) return { ok: false, reason: 'locked', msgs: [msg('hut.locked')] };
  if (state.minutes < D.rules.clock.eveningStart) return { ok: false, reason: 'too_early', msgs: [] };
  const leaky = !state.hut.parts.roof.done;
  newDay(state, D, { penalty: H.sleepCost + (leaky ? H.leakySleepExtraCost : 0) });
  return done(state, D, { ok: true, msgs: [msg(leaky ? 'hut.sleep.leaky' : 'hut.sleep')] });
}

export function rest(state, D) {
  const until = D.rules.rest.waitUntil;
  if (state.minutes >= until) return { ok: false, reason: 'already', msgs: [] };
  advanceTime(state, D, until - state.minutes);
  return done(state, D, { ok: true, msgs: [msg('hut.rest')] });
}

// ---------- work ----------

function work(state, D, hungerCost, minutes) {
  const r = spendEnergy(state.hunger, hungerCost, D.rules.hunger);
  if (!r.ok) return false;
  state.hunger = r.hunger;
  advanceTime(state, D, minutes);
  return true;
}

export function gather(state, D, spotId) {
  const g = D.rules.gather[spotId];
  if (!g) return { ok: false, reason: 'unknown', msgs: [] };
  if (!work(state, D, g.hungerCost, g.minutes)) return { ok: false, reason: 'weak', msgs: [msg('hunger.weak')] };
  state.inventory = add(state.inventory, { [g.item]: g.qty });
  bump(state, `gathered_${g.item}`, g.qty);
  if (g.counter) bump(state, g.counter, g.qty);
  return done(state, D, { ok: true, gained: { [g.item]: g.qty }, msgs: [] });
}

export function repairStart(state, D, partId) {
  const def = D.repairs.hut;
  const r = startPart(state.hut, def, partId, state.inventory);
  if (!r.ok) return { ok: false, reason: r.reason, missing: r.missing, msgs: [] };
  state.hut = r.state;
  state.inventory = r.inventory;
  return done(state, D, { ok: true, msgs: [] });
}

/** One labour tap on a hut part. Hunger and time are spread across the part's work units. */
export function repairWork(state, D, partId) {
  const def = D.repairs.hut;
  const part = def.parts[partId];
  if (!state.hut.parts[partId].started) return { ok: false, reason: 'not_started', msgs: [] };
  if (state.hut.parts[partId].done) return { ok: true, partDone: false, msgs: [] };
  if (!work(state, D, part.hungerCost / part.work, part.minutes / part.work)) {
    return { ok: false, reason: 'weak', msgs: [msg('hunger.weak')] };
  }
  const r = addWork(state.hut, def, partId);
  state.hut = r.state;
  const msgs = [];
  if (r.partDone) msgs.push(msg('hut.part.done', { part: part.label.toLowerCase() }));
  if (r.partDone && isComplete(state.hut)) {
    state.flags[def.completeFlag] = true;
    msgs.push(msg('hut.done'));
  }
  return done(state, D, { ok: true, partDone: r.partDone, msgs });
}

// ---------- fishing, cooking, eating ----------

export function canFishNow(state, D) {
  if (!state.flags.fishing_learned) return { ok: false, reason: 'locked', msgs: [msg('fish.locked')] };
  if (!canWork(state.hunger, D.rules.hunger)) return { ok: false, reason: 'weak', msgs: [msg('hunger.weak')] };
  return { ok: true };
}

/** Record one cast. `cast` = { hit, quality } from the fishing bar. */
export function fishCast(state, D, cast, rng = Math.random) {
  const can = canFishNow(state, D);
  if (!can.ok) return can;
  const F = D.fishing;
  work(state, D, F.hungerPerCast, F.minutesPerCast);
  if (!cast.hit) return done(state, D, { ok: true, caught: null, msgs: [msg('fish.miss')] });
  const fish = pickFish(F, phase(state, D), cast.quality, rng);
  state.inventory = add(state.inventory, { [fish]: 1 });
  bump(state, 'fish_caught');
  state.skills.fishing = Math.min(F.maxSkill, state.skills.fishing + F.skillPerCatch / 2);
  return done(state, D, { ok: true, caught: fish, msgs: [msg('fish.catch', { fish: D.items[fish].name.toLowerCase() })] });
}

export function cookRecipe(state, D, recipeId, quality = 1) {
  const recipe = D.recipes.recipes[recipeId];
  if (!recipe || !state.recipesKnown.includes(recipeId)) return { ok: false, reason: 'unknown', msgs: [] };
  const r = cook(recipe, state.inventory, D.items);
  if (!r.ok) return { ok: false, reason: 'missing', missing: r.missing, msgs: [] };
  state.inventory = r.inventory;
  if (r.usedFish) state.ownFishDishes += 1;
  bump(state, 'meals_cooked');
  if (quality >= D.recipes.quality.goodAbove) state.skills.cooking += 1;
  advanceTime(state, D, recipe.minutes);
  const msgs = [msg('cook.done', { dish: recipe.name.toLowerCase() })];
  if (quality <= 0) msgs.push(msg('cook.burnt'));
  return done(state, D, { ok: true, dish: r.dish, msgs });
}

export function eatItem(state, D, itemId) {
  if (!count(state.inventory, itemId)) return { ok: false, reason: 'none', msgs: [] };
  const r = eat(state.hunger, itemId, D.items, D.rules.hunger);
  if (!r.ok) return { ok: false, reason: r.reason, msgs: [] };
  state.hunger = r.hunger;
  state.inventory = remove(state.inventory, { [itemId]: 1 });
  const msgs = [];
  const fishDish = D.recipes.recipes[itemId]?.ingredients.some((i) => i.category === 'fish');
  if (fishDish && state.ownFishDishes > 0) {
    state.ownFishDishes -= 1;
    if (!state.flags.ate_own_fish) msgs.push(msg('eat.own_fish'));
    state.flags.ate_own_fish = true;
  }
  return done(state, D, { ok: true, msgs });
}

// ---------- people ----------

function applyEffects(state, D, effects = {}) {
  if (effects.setFlag) state.flags[effects.setFlag] = true;
  if (effects.give) state.inventory = add(state.inventory, effects.give);
  if (effects.teach && !state.recipesKnown.includes(effects.teach)) state.recipesKnown.push(effects.teach);
  for (const [id, n] of Object.entries(effects.relationship ?? {})) {
    state.relationships[id] = clampPoints(state.relationships[id] + n);
  }
}

/** Effects of a dialogue choice or story beat: flags, gifts, recipes, relationship points. */
export function applyChoice(state, D, effects = {}) {
  applyEffects(state, D, effects);
  return done(state, D, { ok: true, msgs: [] });
}

/** Play a scripted conversation by id (also used by cutscenes). */
export function runConversation(state, D, convId) {
  const conv = D.dialogue.conversations[convId];
  applyEffects(state, D, conv.effects);
  return done(state, D, { ok: true, conversation: convId, lines: conv.lines, msgs: [] });
}

export function talk(state, D, npcId) {
  const e = npcEntry(state, D, npcId);
  const pick = chooseTalk(D.dialogue, npcId, {
    talkedBefore: !!state.talked[npcId],
    activity: e.activity,
    hunger: state.hunger,
    fedToday: state.fedToday,
    dayIndex: state.day + (state.chatDay[npcId] ? 1 : 0),
  });
  const R = D.relationships.talk;
  if (!state.talked[npcId]) state.relationships[npcId] = clampPoints(state.relationships[npcId] + R.firstMeeting);
  else if (state.chatDay[npcId] !== state.day) state.relationships[npcId] = clampPoints(state.relationships[npcId] + R.dailyChat);
  state.talked[npcId] = true;
  state.chatDay[npcId] = state.day;
  if (pick.conversation) {
    if (pick.conversation === D.dialogue.talk[npcId]?.feed) state.fedToday = true;
    return runConversation(state, D, pick.conversation);
  }
  return done(state, D, { ok: true, lines: pick.line ? [pick.line] : [], msgs: [] });
}

export function traderOpen(state, D, traderId) {
  const e = entryAt(D.npcs[traderId].schedule, state.minutes);
  return e.place === D.barter.traders[traderId].stall && !e.hidden;
}

export function tradeContext(state, D, traderId) {
  return {
    items: D.items, barter: D.barter, traderId, traderState: state.traders[traderId], season: state.season,
    relationship: state.relationships[traderId], isOpen: traderOpen(state, D, traderId),
    tradesToday: state.tradesToday[traderId] ?? 0, inventory: state.inventory,
  };
}

const TRADE_LINE = {
  accept: 'accept', generous: 'generous', short: 'short', refuse_item: 'refuse.item',
  refuse_stock: 'refuse.stock', closed: 'refuse.closed', tired: 'refuse.tired',
};

export function trade(state, D, traderId, offer, ask) {
  const r = evaluateTrade({ ...tradeContext(state, D, traderId), offer, ask });
  const line = TRADE_LINE[r.reason] ? `${traderId}.${TRADE_LINE[r.reason]}` : null;
  if (!r.ok) return { ok: false, reason: r.reason, line, msgs: [] };
  const labourUnits = Object.entries(offer).filter(([id]) => D.items[id]?.service).reduce((s, [, n]) => s + n, 0);
  const L = D.barter.labour;
  if (labourUnits && !canWork(state.hunger - L.hungerCost * labourUnits, D.rules.hunger)) {
    return { ok: false, reason: 'weak', line: null, msgs: [msg('hunger.weak')] };
  }
  const applied = applyTrade(state.traders[traderId], state.inventory, offer, ask, D.items);
  state.traders[traderId] = applied.traderState;
  state.inventory = applied.inventory;
  const msgs = [];
  if (labourUnits) {
    state.hunger = Math.max(0, state.hunger - L.hungerCost * labourUnits);
    advanceTime(state, D, L.minutes * labourUnits);
    msgs.push(msg('labour.done', { npc: D.npcs[traderId].name }));
  }
  state.tradesToday[traderId] = (state.tradesToday[traderId] ?? 0) + 1;
  bump(state, 'trades');
  const rel = D.relationships.trade * (r.reason === 'generous' ? 2 : 1);
  state.relationships[traderId] = clampPoints(state.relationships[traderId] + rel);
  return done(state, D, { ok: true, reason: r.reason, line, msgs });
}

export function gift(state, D, npcId, itemId) {
  if (!count(state.inventory, itemId)) return { ok: false, reason: 'none', msgs: [] };
  const npc = D.npcs[npcId];
  const e = npcEntry(state, D, npcId);
  const r = offerGift({
    npc, points: state.relationships[npcId], activity: e.activity, giftsToday: state.giftsToday[npcId] ?? 0,
    itemId, items: D.items, rules: D.relationships,
  });
  state.relationships[npcId] = clampPoints(state.relationships[npcId] + r.delta);
  if (r.accepted) {
    state.inventory = remove(state.inventory, { [itemId]: 1 });
    state.giftsToday[npcId] = (state.giftsToday[npcId] ?? 0) + 1;
  }
  const line = D.dialogue.lines[`${npcId}.gift.${r.reason}`] ? `${npcId}.gift.${r.reason}` : null;
  return done(state, D, { ok: r.accepted, reason: r.reason, line, msgs: [] });
}

// ---------- the moonlight gathering ----------

export function gatheringOpen(state, D) {
  const g = D.festivals.moonlight;
  return state.minutes >= g.from && state.minutes < g.to;
}

export function tonightsGathering(state, D) {
  const cfg = D.festivals.moonlight;
  const present = presentAt(D.npcs, cfg.place, Math.max(state.minutes, cfg.from + 30));
  return planFor(state, D, present);
}

function planFor(state, D, present) {
  const cfg = D.festivals.moonlight;
  return planGathering({
    day: state.day, cfg, present, companionPoints: state.relationships[cfg.companion],
    relStages: D.relationships.stages, skills: D.wrestlingSkill,
  });
}

export function attendGathering(state, D) {
  if (!gatheringOpen(state, D)) return { ok: false, reason: 'not_now', msgs: [msg('square.day')] };
  state.gathering.attendedDay = state.day;
  if (state.quests.status.moonlight === 'active') state.flags.attended_gathering = true;
  bump(state, 'gatherings');
  return done(state, D, { ok: true, plan: tonightsGathering(state, D), msgs: [msg('gathering.arrive')] });
}

/** Something the player did at the fire. kind: tale | watch | wrestle | clap | companion */
export function gatheringActivity(state, D, kind, outcome = {}) {
  const plan = tonightsGathering(state, D);
  const nm = (id) => D.npcs[id]?.name ?? id;
  const first = !state.gathering.did[kind];
  state.gathering.did[kind] = true;
  advanceTime(state, D, 20);
  switch (kind) {
    case 'watch':
      return done(state, D, { ok: true, msgs: [msg('gathering.wrestle.watch', { winner: nm(plan.wrestle.winner), loser: nm(plan.wrestle.loser) })] });
    case 'wrestle': {
      const opp = outcome.opponent ?? D.festivals.moonlight.wrestlers[1];
      if (outcome.won) { state.skills.wrestling += 1; state.relationships[opp] = clampPoints(state.relationships[opp] + 2); }
      return done(state, D, { ok: true, msgs: [msg(outcome.won ? 'gathering.wrestle.win' : 'gathering.wrestle.lose', { opponent: nm(opp) })] });
    }
    case 'clap':
      return done(state, D, { ok: true, msgs: [msg(outcome.good ? 'gathering.clap.good' : 'gathering.clap.bad')] });
    case 'companion': {
      const c = D.festivals.moonlight.companion;
      const mood = plan.companionMood;
      if (mood === 'sit' && first) state.relationships[c] = clampPoints(state.relationships[c] + 3);
      return done(state, D, { ok: true, mood, msgs: [msg(`gathering.${c}.${mood === 'sit' ? 'sit' : mood}`)] });
    }
    case 'tale':
    default:
      return done(state, D, { ok: true, msgs: [] });
  }
}
