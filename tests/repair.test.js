import { describe, it, expect } from 'vitest';
import repairs from '../data/repairs.json';
import { createRepairState, missingMaterials, startPart, addWork, isComplete, repairProgress, partStatus } from '../src/systems/repair/repair.js';

const def = repairs.hut;

describe('hut repairs', () => {
  it('starts with every part broken', () => {
    const s = createRepairState(def);
    expect(Object.keys(s.parts)).toEqual(Object.keys(def.parts));
    expect(isComplete(s)).toBe(false);
    expect(repairProgress(s, def)).toBe(0);
    expect(partStatus(s, 'roof')).toBe('broken');
  });

  it('lists missing materials', () => {
    expect(missingMaterials(def, 'roof', { palm_frond: 1 })).toEqual({ palm_frond: 3 });
    expect(missingMaterials(def, 'roof', { palm_frond: 9 })).toEqual({});
  });

  it('cannot start a part without materials', () => {
    const r = startPart(createRepairState(def), def, 'walls', { clay: 1 });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('materials');
    expect(r.missing).toEqual({ clay: 2 });
  });

  it('starting a part uses up its materials once', () => {
    const r = startPart(createRepairState(def), def, 'walls', { clay: 5, wood: 1 });
    expect(r.ok).toBe(true);
    expect(r.inventory).toEqual({ clay: 2, wood: 1 });
    expect(partStatus(r.state, 'walls')).toBe('in_progress');
    // starting again does not charge twice
    const again = startPart(r.state, def, 'walls', r.inventory);
    expect(again.ok).toBe(true);
    expect(again.inventory).toEqual({ clay: 2, wood: 1 });
  });

  it('work finishes a part after enough labour, and progress is kept between visits', () => {
    let { state } = startPart(createRepairState(def), def, 'door', { wood: 2 });
    for (let i = 0; i < def.parts.door.work - 1; i++) state = addWork(state, def, 'door').state;
    expect(partStatus(state, 'door')).toBe('in_progress');
    const last = addWork(state, def, 'door');
    expect(last.partDone).toBe(true);
    expect(partStatus(last.state, 'door')).toBe('done');
  });

  it('cannot work on a part that has not been started', () => {
    const r = addWork(createRepairState(def), def, 'roof');
    expect(r.ok).toBe(false);
    expect(r.state.parts.roof.work).toBe(0);
  });

  it('the hut is complete only when every part is done', () => {
    let state = createRepairState(def);
    const inv = { palm_frond: 4, clay: 3, wood: 2 };
    let inventory = inv;
    for (const part of Object.keys(def.parts)) {
      const s = startPart(state, def, part, inventory);
      state = s.state; inventory = s.inventory;
      expect(isComplete(state)).toBe(false);
      for (let i = 0; i < def.parts[part].work; i++) state = addWork(state, def, part).state;
    }
    expect(isComplete(state)).toBe(true);
    expect(repairProgress(state, def)).toBe(1);
    expect(inventory).toEqual({});
  });

  it('extra work on a finished part changes nothing', () => {
    let { state } = startPart(createRepairState(def), def, 'door', { wood: 2 });
    for (let i = 0; i < 20; i++) state = addWork(state, def, 'door').state;
    expect(state.parts.door.work).toBe(def.parts.door.work);
  });
});
