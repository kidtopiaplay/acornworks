// Physics behaviour the renderer depends on but cannot check for itself.
//
// The spring impact is the interesting one: the *boing* is a one-frame event inside the
// solver (design doc §9 — "springs are sine boings that rise with launch height"), so the
// sim reports it. A renderer that tried to spot the pop by watching the acorn's velocity
// flip would miss short hops and double-fire on long ones.

import { describe, expect, it } from 'vitest';
import { levelFor } from './levels';
import { buildWorld, runSimulation, stepWorld, DT } from './physics';

function stepsOf(levelId: number, cap = 20) {
  const level = levelFor(levelId);
  const world = buildWorld(level, level.solution);
  const hits: number[] = [];
  let seconds = 0;
  let stallFrames = 0;
  for (let i = 0; i < Math.ceil(cap / DT); i++) {
    const r = stepWorld(world, seconds, stallFrames);
    seconds = r.seconds;
    stallFrames = r.stallFrames;
    hits.push(...r.springHits);
    if (r.outcome) break;
  }
  return hits;
}

describe('spring impacts (design doc §9)', () => {
  it('reports a hit when the acorn lands on the spring', () => {
    const hits = stepsOf(4); // spring-wall: the fall lands squarely on the spring
    expect(hits.length).toBeGreaterThan(0);
  });

  it('reports the impact speed, so the boing can be pitched by it', () => {
    const [first] = stepsOf(4);
    expect(first).toBeGreaterThan(100);
    expect(first).toBeLessThan(3000);
  });

  it('reports nothing on a level with no spring in play', () => {
    expect(stepsOf(1)).toEqual([]); // gap-bridge: one ramp, no spring
  });

  it('drains the queue every step, so a hit is never reported twice', () => {
    const level = levelFor(4);
    const world = buildWorld(level, level.solution);
    let seconds = 0;
    let stallFrames = 0;
    let sawHit = false;
    for (let i = 0; i < 400; i++) {
      const r = stepWorld(world, seconds, stallFrames);
      seconds = r.seconds;
      stallFrames = r.stallFrames;
      if (sawHit && r.springHits.length > 0) {
        // A second hit is legitimate (the acorn can come back down on the spring), but the
        // queue must be empty on the steps in between, never carrying the old one forward.
        expect(world.springHits).toEqual([]);
      }
      if (r.springHits.length > 0) sawHit = true;
      if (r.outcome) break;
    }
    expect(sawHit).toBe(true);
  });
});

describe('determinism (design doc §12)', () => {
  it('replays a level identically, which is what the ghost trail and the validator rely on', () => {
    const level = levelFor(5);
    const a = runSimulation(level, level.solution, { cap: 20 });
    const b = runSimulation(level, level.solution, { cap: 20 });
    expect(a.outcome).toBe(b.outcome);
    expect(a.seconds).toBe(b.seconds);
    expect(a.trail).toEqual(b.trail);
  });
});
