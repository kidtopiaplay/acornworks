// The strings tables must agree (design doc §11 / §12): a key added to one language breaks
// the suite until it exists in the other, so a half-translated string can never ship.

import { describe, expect, it } from 'vitest';
import { EN } from './strings.en';
import { ES } from './strings.es';
import { detectLang, isLang } from './index';

describe('strings tables (design doc §11)', () => {
  it('have identical key sets', () => {
    const enKeys = Object.keys(EN).sort();
    const esKeys = Object.keys(ES).sort();
    expect(esKeys).toEqual(enKeys);
  });

  it('have no empty values', () => {
    for (const [key, value] of Object.entries(EN)) {
      expect(value.trim(), `EN['${key}'] is empty`).not.toBe('');
    }
    for (const [key, value] of Object.entries(ES)) {
      expect(value.trim(), `ES['${key}'] is empty`).not.toBe('');
    }
  });

  it('detectLang falls through a blocked store and unknown tags to English', () => {
    expect(detectLang(null, [])).toBe('en');
    expect(detectLang({ getItem: () => null }, ['fr-FR'])).toBe('en');
    expect(detectLang({ getItem: () => 'es' }, [])).toBe('es');
    expect(detectLang({ getItem: () => 'en' }, ['es-MX'])).toBe('en');
    expect(detectLang(null, ['es-MX', 'de'])).toBe('es');
  });

  it('isLang accepts only the shipped languages', () => {
    expect(isLang('en')).toBe(true);
    expect(isLang('es')).toBe(true);
    expect(isLang('de')).toBe(false);
    expect(isLang(undefined)).toBe(false);
  });
});
