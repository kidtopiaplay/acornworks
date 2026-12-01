// Progress save (design doc §C): a flat `localStorage` object — `acornWorks.progress` v1 —
// holding which levels are done, which parts are unlocked, the fewest-parts best per level
// and the settings. A lost save costs levels, not identity, so the loader is forgiving and
// a corrupt save is preserved as a backup and replaced with a fresh one.

import type { PartKind } from '../sim/types';

export const SAVE_KEY = 'acornWorks.progress';
export const SAVE_VERSION = 1;

export interface ProgressSettings {
  muted: boolean;
  reducedMotion: boolean;
}

export interface Progress {
  version: number;
  completedLevels: number[];
  unlockedParts: PartKind[];
  /** Fewest parts the kid used to clear each level (the quiet star, §7b). */
  bestParts: Record<number, number>;
  settings: ProgressSettings;
}

/** Parts unlock in series (design doc §5): ramp is always available, each later part
 *  unlocks once the level that introduces it is reachable (its previous level is done). */
const PART_UNLOCK_AT: ReadonlyArray<[levelBefore: number, part: PartKind]> = [
  [3, 'spring'],
  [6, 'fan'],
  [9, 'seesaw'],
  [12, 'speed-pad'],
];

export function deriveUnlockedParts(completed: readonly number[]): PartKind[] {
  const max = completed.length === 0 ? 0 : Math.max(...completed);
  const parts: PartKind[] = ['ramp'];
  for (const [at, kind] of PART_UNLOCK_AT) if (max >= at) parts.push(kind);
  return parts;
}

export function defaultProgress(): Progress {
  return {
    version: SAVE_VERSION,
    completedLevels: [],
    unlockedParts: ['ramp'],
    bestParts: {},
    settings: { muted: false, reducedMotion: false },
  };
}

function sanitizeLevels(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((n): n is number => typeof n === 'number' && n >= 1))];
}

function sanitizeBest(value: unknown): Record<number, number> {
  if (value === null || typeof value !== 'object') return {};
  const out: Record<number, number> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === 'number' && v >= 0) out[Number(k)] = v;
  }
  return out;
}

export class SaveStore {
  #storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  #data: Progress;
  /** The raw string we had to throw away, if any — preserved under `.backup` on flush. */
  corrupt: string | null = null;

  constructor(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null) {
    this.#storage = storage;
    this.#data = this.#load();
  }

  get progress(): Progress {
    return this.#data;
  }

  /** Mutate the live save and write it. Cheap to call often; it is a small object. */
  update(mutate: (p: Progress) => void): void {
    mutate(this.#data);
    this.#data.unlockedParts = deriveUnlockedParts(this.#data.completedLevels);
    this.flush();
  }

  /** Complete a level, recording the fewest-parts best. Idempotent. */
  completeLevel(id: number, partsUsed: number): void {
    this.update((p) => {
      if (!p.completedLevels.includes(id)) p.completedLevels.push(id);
      p.completedLevels.sort((a, b) => a - b);
      const prev = p.bestParts[id];
      if (prev === undefined || partsUsed < prev) p.bestParts[id] = partsUsed;
    });
  }

  flush(): void {
    const storage = this.#storage;
    if (!storage) return;
    try {
      storage.setItem(SAVE_KEY, JSON.stringify(this.#data));
    } catch {
      /* storage unavailable; play session-only */
    }
  }

  #load(): Progress {
    let raw: string | null = null;
    try {
      raw = this.#storage?.getItem(SAVE_KEY) ?? null;
    } catch {
      raw = null;
    }
    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw) as Partial<Progress>;
        if (parsed.version === SAVE_VERSION) {
          const data = defaultProgress();
          data.completedLevels = sanitizeLevels(parsed.completedLevels);
          data.unlockedParts = deriveUnlockedParts(data.completedLevels);
          data.bestParts = sanitizeBest(parsed.bestParts);
          data.settings = { ...data.settings, ...(parsed.settings ?? {}) };
          return data;
        }
      } catch {
        /* fall through to fresh, preserving the bad string below */
      }
      this.corrupt = raw;
      try {
        this.#storage?.setItem(`${SAVE_KEY}.backup`, raw);
      } catch {
        /* ignore */
      }
    }
    return defaultProgress();
  }
}
