// All game content comes from data/*.json. Code never hard-codes names, lines, items or rates.
import items from '../../data/items.json';
import barter from '../../data/barter.json';
import rules from '../../data/rules.json';
import repairs from '../../data/repairs.json';
import recipes from '../../data/recipes.json';
import fishing from '../../data/fishing.json';
import world from '../../data/world.json';
import npcs from '../../data/npcs.json';
import quests from '../../data/quests.json';
import dialogue from '../../data/dialogue.json';
import festivals from '../../data/festivals.json';
import symbols from '../../data/symbols.json';
import hairstyles from '../../data/hairstyles.json';
import relationships from '../../data/relationships.json';
import paintings from '../../data/paintings.json';
import videoScenes from '../../data/scenes.json';
import demo from '../../data/demo.json';

export const DATA = {
  items: items.items,
  startingInventory: items.startingInventory,
  barter, rules, repairs, recipes, fishing, world,
  npcs: npcs.npcs, wrestlingSkill: npcs.wrestling,
  quests, dialogue, festivals, symbols, hairstyles, relationships,
  scenes: paintings.scenes, sceneSize: paintings.size, playerArt: paintings.player, walk: paintings.walk, rigs: paintings.rigs, demo,
  video: videoScenes,
};
