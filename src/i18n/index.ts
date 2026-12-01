// Translation lookup. `t(key)` is the only way a user-visible string reaches the screen
// (design doc §11) — nothing is hardcoded anywhere, from the first commit.
//
// Language comes from **the same `localStorage` key the site uses** (`kidtopia:lang`), so
// a kid who set the site to Spanish gets a Spanish game without setting it twice. The game
// never writes that key — a game changing the whole site's language would be a surprise.

import { EN, type Strings } from './strings.en';
import { ES } from './strings.es';

export type Lang = 'en' | 'es';

/** The site's own preference key. Read-only from here. */
export const SITE_LANG_KEY = 'kidtopia:lang';

const TABLES: Record<Lang, Strings> = { en: EN, es: ES };

export function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'es';
}

/**
 * Pick a language before any preference is known. Order: the site's stored choice, then
 * the browser's list, then English. A blocked or throwing `localStorage` just falls
 * through to the browser — not an error worth surfacing.
 */
export function detectLang(
  storage: Pick<Storage, 'getItem'> | null = safeStorage(),
  languages: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages ?? [],
): Lang {
  try {
    const stored = storage?.getItem(SITE_LANG_KEY);
    if (isLang(stored)) return stored;
  } catch {
    /* blocked storage: fall through */
  }
  for (const tag of languages) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLang(base)) return base;
  }
  return 'en';
}

function safeStorage(): Pick<Storage, 'getItem'> | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export class I18n {
  #lang: Lang;

  constructor(lang: Lang = 'en') {
    this.#lang = lang;
  }

  get lang(): Lang {
    return this.#lang;
  }

  setLang(lang: Lang): void {
    this.#lang = lang;
  }

  /**
   * Look up a key, filling `{placeholders}` from `params`. A missing key returns the key
   * itself rather than an empty string — the key is ugly on purpose, and `strings.test.ts`
   * makes sure it never ships.
   */
  t(key: string, params?: Record<string, string | number>): string {
    const table = TABLES[this.#lang];
    const raw = table[key] ?? EN[key] ?? key;
    if (!params) return raw;
    return raw.replace(/\{(\w+)\}/g, (whole, name: string) =>
      name in params ? String(params[name]) : whole,
    );
  }
}

/** The instance the UI uses. `main.ts` sets its language before any scene runs. */
export const i18n = new I18n();

export const t = (key: string, params?: Record<string, string | number>): string =>
  i18n.t(key, params);
