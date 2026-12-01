// Save round-trip, corruption recovery and the part-unlock ladder (design doc §C / §5).

import { describe, expect, it } from 'vitest';
import {
  SAVE_KEY,
  SAVE_VERSION,
  SaveStore,
  defaultProgress,
  deriveUnlockedParts,
  type Progress,
} from './save';

function memStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: () => null,
    get length() {
      return map.size;
    },
  } as Storage;
}

describe('save (design doc §C)', () => {
  it('starts fresh with sane defaults', () => {
    const store = new SaveStore(memStorage());
    expect(store.progress).toEqual(defaultProgress());
    expect(store.corrupt).toBeNull();
  });

  it('round-trips progress', () => {
    const storage = memStorage();
    const a = new SaveStore(storage);
    a.completeLevel(1, 1);
    a.completeLevel(2, 2);
    a.completeLevel(1, 5); // a worse run never raises the best
    expect(a.progress.completedLevels).toEqual([1, 2]);
    expect(a.progress.bestParts[1]).toBe(1);

    const b = new SaveStore(storage);
    expect(b.progress.completedLevels).toEqual([1, 2]);
    expect(b.progress.bestParts[1]).toBe(1);
    expect(b.progress.bestParts[2]).toBe(2);
  });

  it('unlocks parts in series (ramp always, then spring/fan/seesaw/pad)', () => {
    expect(deriveUnlockedParts([])).toEqual(['ramp']);
    expect(deriveUnlockedParts([1, 2, 3])).toEqual(['ramp', 'spring']);
    expect(deriveUnlockedParts([6])).toEqual(['ramp', 'spring', 'fan']);
    expect(deriveUnlockedParts([9])).toEqual(['ramp', 'spring', 'fan', 'seesaw']);
    expect(deriveUnlockedParts([12])).toEqual(['ramp', 'spring', 'fan', 'seesaw', 'speed-pad']);
  });

  it('re-derives unlockedParts from completed levels on load', () => {
    const storage = memStorage();
    const a = new SaveStore(storage);
    a.completeLevel(4, 1);
    // A completed level 4 means level 7's fan is not yet unlocked, but spring is.
    expect(a.progress.unlockedParts).toEqual(['ramp', 'spring']);
  });

  it('preserves a corrupt save as a backup and starts fresh', () => {
    const storage = memStorage();
    storage.setItem(SAVE_KEY, 'not json {');
    const store = new SaveStore(storage);
    expect(store.corrupt).toBe('not json {');
    expect(store.progress).toEqual(defaultProgress());
    expect(storage.getItem(`${SAVE_KEY}.backup`)).toBe('not json {');
  });

  it('resets a future/unknown version rather than guessing its shape', () => {
    const storage = memStorage();
    const future: Progress = { ...defaultProgress(), version: SAVE_VERSION + 1, completedLevels: [1, 2, 3] };
    storage.setItem(SAVE_KEY, JSON.stringify(future));
    const store = new SaveStore(storage);
    expect(store.progress.completedLevels).toEqual([]);
    expect(store.corrupt).not.toBeNull();
  });

  it('sanitizes nonsense fields', () => {
    const storage = memStorage();
    storage.setItem(
      SAVE_KEY,
      JSON.stringify({ version: SAVE_VERSION, completedLevels: [1, 'x', 99, 1], bestParts: 'nope' }),
    );
    const store = new SaveStore(storage);
    expect(store.progress.completedLevels).toEqual([1, 99]);
    expect(store.progress.bestParts).toEqual({});
  });
});
