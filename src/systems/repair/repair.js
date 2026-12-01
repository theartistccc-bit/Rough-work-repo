// Repairs: each part needs materials (paid once when started) and some labour.
import { has, remove } from '../inventory/inventory.js';

export function createRepairState(def) {
  const parts = {};
  for (const id of Object.keys(def.parts)) parts[id] = { started: false, work: 0, done: false };
  return { parts };
}

export function missingMaterials(def, partId, inventory) {
  const out = {};
  for (const [id, n] of Object.entries(def.parts[partId].needs)) {
    const short = n - (inventory[id] ?? 0);
    if (short > 0) out[id] = short;
  }
  return out;
}

const withPart = (state, partId, patch) => ({
  ...state,
  parts: { ...state.parts, [partId]: { ...state.parts[partId], ...patch } },
});

export function startPart(state, def, partId, inventory) {
  const p = state.parts[partId];
  if (p.started || p.done) return { ok: true, state, inventory };
  const needs = def.parts[partId].needs;
  if (!has(inventory, needs)) {
    return { ok: false, reason: 'materials', missing: missingMaterials(def, partId, inventory), state, inventory };
  }
  return { ok: true, state: withPart(state, partId, { started: true }), inventory: remove(inventory, needs) };
}

export function addWork(state, def, partId, amount = 1) {
  const p = state.parts[partId];
  if (!p.started) return { ok: false, reason: 'not_started', state, partDone: false };
  if (p.done) return { ok: true, state, partDone: false };
  const need = def.parts[partId].work;
  const work = Math.min(need, p.work + amount);
  const done = work >= need;
  return { ok: true, state: withPart(state, partId, { work, done }), partDone: done };
}

export function partStatus(state, partId) {
  const p = state.parts[partId];
  return p.done ? 'done' : p.started ? 'in_progress' : 'broken';
}

export function isComplete(state) {
  return Object.values(state.parts).every((p) => p.done);
}

export function repairProgress(state, def) {
  let done = 0, need = 0;
  for (const [id, part] of Object.entries(def.parts)) {
    need += part.work;
    done += state.parts[id].work;
  }
  return need ? done / need : 1;
}
