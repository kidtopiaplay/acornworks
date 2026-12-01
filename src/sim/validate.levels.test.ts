// The solvability gate (design doc §15.3 / §B): every level's canonical solution
// must actually land the acorn in the nest in the real physics engine, and the
// level must NOT be solvable with no parts at all (otherwise the puzzle is fake).
// `npm run validate` and `npm test` both run this; a template row that breaks
// physics tuning fails here, never in a kid's session.
//
// Every level is checked at EVERY ease step (design doc §6d — the anti-rage-quit valve
// rebuilds the board one step easier after three failed runs). Both gates matter in both
// directions: an ease step that breaks the canonical solution would strand a kid who was
// already struggling, and one that lets the no-parts run through would dissolve the puzzle
// into a cutscene. The dial numbers in levels.ts are tuned against these two tests.

import { describe, expect, it } from 'vitest';
import { allLevels, EASE_MAX, LEVEL_COUNT, levelFor, validateRow } from './levels';
import { runSimulation } from './physics';
import type { PlacedPart } from './types';

const EASE_STEPS = Array.from({ length: EASE_MAX + 1 }, (_, i) => i);

describe('level table shape (design doc §B)', () => {
  it(`ships ${LEVEL_COUNT} levels`, () => {
    expect(allLevels().length).toBe(LEVEL_COUNT);
  });

  for (const ease of EASE_STEPS) {
    it(`every row is well-formed at ease ${ease}`, () => {
      const problems = allLevels(ease).flatMap(validateRow);
      expect(problems).toEqual([]);
    });
  }
});

// Proof that the valve does something. Each row is a sloppy placement — the canonical
// solution with one part nudged — that misses at ease 0 and lands once the valve has
// opened. Without this the ease dial could quietly become decoration: the solvability
// tests above would still pass if every dial were a no-op.
//
// Levels 3–12 and 15 have no witness and are absent on purpose. Their dials never make a
// board harder (checked by sweeping placements, 2026-08-14) but they do not widen the
// landing window either — those levels are hard to *think through*, not hard to place, and
// the valve cannot help with that. See levels.ts for what each dial does move.
const RESCUED: Array<{ level: number; part: number; dx: number; dy: number }> = [
  { level: 1, part: 0, dx: -50, dy: 0 },
  { level: 2, part: 0, dx: -50, dy: 0 },
  { level: 13, part: 0, dx: 20, dy: 10 },
  { level: 14, part: 1, dx: -30, dy: 10 },
];

describe('the anti-rage-quit valve actually eases the board (design doc §6d/§8)', () => {
  const nudge = (solution: readonly PlacedPart[], part: number, dx: number, dy: number) =>
    solution.map((p, i) => (i === part ? { ...p, x: p.x + dx, y: p.y + dy } : { ...p }));

  for (const { level, part, dx, dy } of RESCUED) {
    it(`level ${level}: a placement ${dx}/${dy} off misses at ease 0 and lands by ease ${EASE_MAX}`, () => {
      const outcomes = EASE_STEPS.map((ease) => {
        const board = levelFor(level, ease);
        return runSimulation(board, nudge(board.solution, part, dx, dy), { cap: 20 }).outcome;
      });
      expect(outcomes[0], 'this placement is supposed to miss on the level as designed').not.toBe('success');
      expect(outcomes[EASE_MAX], `outcomes by ease step: ${outcomes.join(', ')}`).toBe('success');
    }, 30000);
  }
});

describe.each(EASE_STEPS)('level solvability at ease %i (design doc §B)', (ease) => {
  for (const level of allLevels(ease)) {
    it(`level ${level.id} (${level.template}): canonical solution succeeds`, () => {
      const result = runSimulation(level, level.solution, { cap: 20 });
      expect(
        result.outcome,
        `expected success, got ${result.outcome} after ${result.seconds.toFixed(1)}s ` +
          `at (${result.acornPos.x.toFixed(0)}, ${result.acornPos.y.toFixed(0)})`,
      ).toBe('success');
    }, 30000);

    it(`level ${level.id}: not solvable with no parts`, () => {
      const result = runSimulation(level, [], { cap: 20 });
      expect(
        result.outcome,
        `no-parts run unexpectedly succeeded after ${result.seconds.toFixed(1)}s`,
      ).not.toBe('success');
    }, 30000);
  }
});
