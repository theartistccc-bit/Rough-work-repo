// Saves go to localStorage, always wrapped in try/catch (private mode, full storage, etc.).
export const SAVE_KEY = 'ofion.save.v1';
export const SAVE_VERSION = 1;

const defaultStorage = () => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};

export function saveGame(state, storage = defaultStorage()) {
  try {
    if (!storage) return false;
    storage.setItem(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state }));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(storage = defaultStorage()) {
  try {
    if (!storage) return null;
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.version !== SAVE_VERSION || !parsed.state) return null;
    return parsed.state;
  } catch {
    return null;
  }
}

export function clearSave(storage = defaultStorage()) {
  try { storage?.removeItem(SAVE_KEY); return true; } catch { return false; }
}
