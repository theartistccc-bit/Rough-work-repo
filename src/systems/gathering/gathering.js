// The moonlight gathering. It happens every night whether or not the player comes.
import { makeRng, weightedPick } from '../rng.js';
import { stageOf } from '../relationships/relationships.js';

export const seedFor = (day, salt = 0) => day * 7919 + salt * 104729 + 17;

/** Plan tonight: featured activity, small scenes, whether the companion comes and how they greet you. */
export function planGathering({ day, cfg, present, companionPoints, relStages, skills = null }) {
  const rng = makeRng(seedFor(day, 1));
  const featured = weightedPick(cfg.featured, rng);
  const eligible = cfg.vignettes.filter((v) => v.needs.every((n) => present.includes(n)));
  const vignettes = [];
  const pool = [...eligible];
  while (vignettes.length < cfg.vignettesPerNight && pool.length) {
    vignettes.push(pool.splice(Math.floor(rng() * pool.length), 1)[0].en);
  }
  const companionPresent = present.includes(cfg.companion) && rng() < cfg.iniJoinsChance;
  const stage = stageOf(companionPoints, relStages).id;
  const companionMood = !companionPresent ? 'absent'
    : companionPoints < cfg.iniSitsWithFriendsBelow && stage === 'strangers' ? 'friends' : 'sit';
  const wrestle = resolveWrestle(cfg.wrestlers[0], cfg.wrestlers[1], skills, makeRng(seedFor(day, 2)));
  return { day, featured: featured.id, featuredLabel: featured.label, featuredDesc: featured.desc, vignettes, companionPresent, companionMood, wrestle };
}

/** NPC bout: higher skill wins more often, but anyone can win. */
export function resolveWrestle(a, b, skills, rng) {
  const s = skills ?? { [a]: 1, [b]: 1 };
  const pa = s[a] / (s[a] + s[b]);
  const aWins = rng() < pa;
  return { winner: aWins ? a : b, loser: aWins ? b : a };
}

/** Button-mash contest: you push, the opponent pushes back. 0 = you lose, 100 = you win. */
export function wrestleStep(state, presses, dt, cfg, opponentSkill) {
  if (state.done) return state;
  const me = state.me + presses * cfg.push - (cfg.decay + opponentSkill * cfg.opponentPushPerSkill) * dt;
  if (me >= 100) return { me: 100, done: true, won: true };
  if (me <= 0) return { me: 0, done: true, won: false };
  return { me, done: false, won: false };
}
