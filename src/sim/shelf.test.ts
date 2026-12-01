// What the shelf offers, and the bug it exists to prevent: on every level that hands the
// kid a part pre-placed, removing that part used to leave the shelf empty forever, because
// the starter was subtracted twice — once as a starter and once as a part on the board.
// The five intro levels are exactly the levels a beginner is on, and there is no reset
// button on the play screen, so the only way out was to leave the level.

import { describe, expect, it } from 'vitest';
import { allLevels, EASE_MAX, levelFor, shelfFor } from './levels';
import type { PartKind } from './types';

describe('the shelf (design doc §4)', () => {
  it('is empty while a starter part is on the board', () => {
    const level = levelFor(1);
    const onBoard = level.starter.map((s) => s.kind);
    expect(shelfFor(level, onBoard)).toEqual([]);
  });

  it('offers the starter back the moment it is removed', () => {
    const level = levelFor(1);
    expect(shelfFor(level, [])).toEqual(['ramp']);
  });

  it('every intro level can be rebuilt after its starter is removed', () => {
    for (const level of allLevels()) {
      if (level.starter.length === 0) continue;
      const shelf = shelfFor(level, []);
      for (const needed of level.solution) {
        expect(
          shelf,
          `level ${level.id}: removing the starter strands the kid — shelf is [${shelf}]`,
        ).toContain(needed.kind);
      }
    }
  });

  it('offers both ramps on the double-gap level, which needs two', () => {
    const level = levelFor(2);
    expect(shelfFor(level, [])).toEqual(['ramp', 'ramp']);
    expect(shelfFor(level, ['ramp'])).toEqual(['ramp']);
    expect(shelfFor(level, ['ramp', 'ramp'])).toEqual([]);
  });

  it('can always hand out every part the canonical solution needs, at every ease step', () => {
    for (let ease = 0; ease <= EASE_MAX; ease++) {
      for (const level of allLevels(ease)) {
        const shelf = shelfFor(level, level.starter.map((s) => s.kind));
        const available: PartKind[] = [...shelf, ...level.starter.map((s) => s.kind)];
        for (const needed of level.solution) {
          const i = available.indexOf(needed.kind);
          expect(i, `level ${level.id} ease ${ease}: cannot supply ${needed.kind}`).toBeGreaterThanOrEqual(0);
          available.splice(i, 1);
        }
      }
    }
  });

  it('never goes negative when more parts are on the board than allowed', () => {
    const level = levelFor(1);
    expect(shelfFor(level, ['ramp', 'ramp', 'ramp'])).toEqual([]);
  });
});
