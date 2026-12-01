// Cooking: recipes from data/recipes.json. Ingredients are an item id or a category ("any fish").
import { count, add, remove, idsInCategory } from '../inventory/inventory.js';

/** Turn a recipe into concrete item costs from this inventory, or report what is missing. */
export function resolveIngredients(recipe, inventory, items) {
  const cost = {};
  const missing = [];
  for (const ing of recipe.ingredients) {
    if (ing.item) {
      if (count(inventory, ing.item) - (cost[ing.item] ?? 0) >= ing.qty) cost[ing.item] = (cost[ing.item] ?? 0) + ing.qty;
      else missing.push(ing);
    } else {
      // cheapest matching items first
      const ids = idsInCategory(inventory, items, ing.category).sort((a, b) => items[a].base - items[b].base);
      let need = ing.qty;
      for (const id of ids) {
        const take = Math.min(need, count(inventory, id) - (cost[id] ?? 0));
        if (take > 0) { cost[id] = (cost[id] ?? 0) + take; need -= take; }
        if (!need) break;
      }
      if (need) missing.push({ ...ing, qty: need });
    }
  }
  if (recipe.tool && !count(inventory, recipe.tool)) missing.push({ item: recipe.tool, qty: 1, tool: true });
  return { ok: missing.length === 0, cost, missing };
}

export function cook(recipe, inventory, items) {
  const r = resolveIngredients(recipe, inventory, items);
  if (!r.ok) return { ok: false, missing: r.missing, inventory };
  const usedFish = Object.keys(r.cost).some((id) => items[id]?.category === 'fish');
  return { ok: true, inventory: add(remove(inventory, r.cost), { [recipe.makes]: 1 }), dish: recipe.makes, usedFish };
}

/**
 * Fire-tending step. Hold to fan the fire (heat rises), let go and it cools.
 * Keep heat inside the zone for `needSeconds` before `timeLimit`.
 */
export function fireStep(s, holding, dt, cfg) {
  if (s.done) return s;
  const heat = Math.max(0, Math.min(100, s.heat + (holding ? cfg.riseRate : -cfg.fallRate) * dt));
  const inZone = heat >= cfg.zoneLow && heat <= cfg.zoneHigh;
  const good = s.good + (inZone ? dt : 0);
  const elapsed = s.elapsed + dt;
  const burnt = s.burnt + (heat > cfg.zoneHigh + 15 ? dt : 0);
  const success = good >= cfg.needSeconds;
  const done = success || elapsed >= cfg.timeLimit;
  return { heat, inZone, good, elapsed, burnt, done, success };
}

export const newFire = () => ({ heat: 20, inZone: false, good: 0, elapsed: 0, burnt: 0, done: false, success: false });

/** 0..1, lower when it took long or got scorched. */
export function fireQuality(s, cfg) {
  if (!s.success) return 0;
  return Math.max(0, Math.min(1, 1 - s.elapsed / cfg.timeLimit * 0.5 - s.burnt * 0.2));
}
