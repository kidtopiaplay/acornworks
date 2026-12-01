// The level table (design doc §15.3): 15 levels generated from templated layouts.
// Each template row is a function of one difficulty dial (`ease`) and returns a level AND
// the canonical solution the template derives from its own params — the validate suite
// replays that solution in the real physics engine to prove every level is solvable at
// every ease step, and rejects a level that isn't (design doc §B: "a bad row fails
// npm test, never a kid's session").
//
// Levels where a new part debuts ship with that part pre-placed (`starter`) — the
// kid sees the new toy work once, then places it themselves from the next level on.
// A starter still costs its slot in `allowedParts`: the shelf offers what the level
// allows minus what is already on the board, so removing a starter puts it back on the
// shelf instead of stranding the kid with nothing (PlayScene.buildShelf).
//
// THE EASE DIAL (design doc §6d/§8, the anti-rage-quit valve): three failed runs in a row
// silently rebuild the same level one step easier. The dial never changes what the level
// teaches — the obstacle stays the same *kind* of obstacle — it only widens the margin for
// error: pits get narrower, walls shorter, wind weaker, nests nearer. Each template's dial
// is bounded on BOTH sides and the bound is proved, not asserted: `validate.levels.test.ts`
// replays every level at every ease step and fails if the canonical solution stops working
// (dial too strong) or if the no-parts run starts succeeding (dial so strong the puzzle
// dissolved). Those two tests are what make it safe to tune the numbers below.
//
// Physics calibration (2026-08-13, verified empirically):
// - Real gravity ≈ 926 px/s²; matter reports velocity in px/frame (×60 = px/s).
// - matter has NO rolling model AND circles on tilted terrain drift uphill
//   (~200 px/s², verified in raw matter). All terrain is therefore AXIS-ALIGNED
//   and the acorn "slides" with friction 0 + frictionAir 0: it keeps its spawn
//   speed forever on flats, loses it only to bounces, ramps and wind.
// - The acorn's restitution is 0.1: a bouncier acorn skips along surfaces and
//   never settles. The spring still pops (pair restitution = max(0.1, 1.15)).
// - Consequence: the acorn only stops when something stops it. Every nest is gated
//   by geometry the no-parts acorn cannot cross: a killing gap (> ~88 px wide for
//   a 230 px/s roll — the fall crosses it but reaches the death line), a wall
//   taller than v²/1852, or a wind lane that pushes it off the board's west end.
// - The parts (what each crosses): spring pops at 1.15 × impact vy (needs a fall,
//   carries the acorn ~290 px east, ~185 px up); pad boosts to 430 (carries ~173 px,
//   rises ~25 px); fan (300 px/s², horizontal) pushes the acorn through a wind lane
//   that would otherwise pin it at the lane's west edge; seesaw catches a drop and
//   delivers it over a low wall; ramp is the weak one — its launch lifts only
//   4–14 px (climbing its own surface eats the speed), so it works as a speed
//   dampener and a redirector, never as a wall/gap crosser (verified 2026-08-13:
//   its 17–28 px total lift can never exceed the flat acorn's v²/1852 climb).
// - Catch (moderate): in the nest zone below 430 px/s. A 500+ flight flies through
//   and bounces off the far wall, then gets caught coming back at ~10% speed.
// - The two dial bounds that are arithmetic rather than taste: a wall must stay taller
//   than the flat acorn's v²/1852 climb (or the roll simply walks over it), and a wind
//   lane must stay strong enough to stop the roll inside its own width — v²/2f < width
//   — or the acorn coasts through and the fan has nothing to do.

import type { LevelDef, PartKind, PlacedPart } from './types';
import { PART_KINDS } from './types';

export interface GeneratedLevel extends LevelDef {
  /** Parts the level ships pre-placed (intro levels only). */
  starter: PlacedPart[];
  /** Which step of the difficulty dial this board was built at (0 = as designed). */
  ease: number;
}

export const LEVEL_COUNT = 15;

/** Steps the anti-rage-quit valve can take. `ease` is clamped to 0..EASE_MAX. */
export const EASE_MAX = 2;

/** Consecutive failed runs before the valve opens one step (design doc §6d). */
export const EASE_AFTER_FAILS = 3;

const ALL: PartKind[] = ['ramp', 'spring', 'fan', 'seesaw', 'speed-pad'];

const RAMP: PlacedPart = { kind: 'ramp', x: 0, y: 0, angle: -18 };
const SPRING: PlacedPart = { kind: 'spring', x: 0, y: 0, angle: 0 };
const PAD30: PlacedPart = { kind: 'speed-pad', x: 0, y: 0, angle: -30 };
const FAN_E: PlacedPart = { kind: 'fan', x: 0, y: 0, angle: 0 };

interface Row {
  template: string;
  build: (ease: number) => Omit<GeneratedLevel, 'template' | 'ease'>;
}

const ROWS: Row[] = [
  // ── 1–3: the ramp — laid flat it bridges a killing gap the roll can't cross ──
  // Dial: the pit narrows. The ramp is 160 wide, so a 140 px pit demands ±10 px of
  // placement accuracy and a 100 px pit forgives ±30 — same puzzle, wider target.
  {
    template: 'gap-bridge',
    build: (ease) => {
      const gapW = 140 - 20 * ease;
      const pitL = 900;
      const pitR = pitL + gapW;
      return {
        id: 1,
        acornVel: { x: 400, y: 0 },
        terrain: [
          { x: 60, y: 640 },
          { x: pitL, y: 640 },
          { x: pitL, y: 700 },
          { x: pitR, y: 700 },
          { x: pitR, y: 640 },
          { x: 1280, y: 640 },
        ],
        acornStart: { x: 80, y: 625 },
        nest: { x: 1150, y: 626 },
        allowedParts: ['ramp'],
        starter: [{ ...RAMP, x: pitL + gapW / 2 - 10, y: 634, angle: 0 }],
        solution: [{ ...RAMP, x: pitL + gapW / 2 - 10, y: 634, angle: 0 }],
      };
    },
  },
  {
    template: 'double-gap',
    build: (ease) => {
      // Two pits, two ramps — so the shelf must offer two (the solution needs both,
      // and `allowedParts` is what the shelf can hand out).
      const gapW = 90 - 12 * ease;
      const aL = 850;
      const bL = 1060;
      return {
        id: 2,
        acornVel: { x: 230, y: 0 },
        terrain: [
          { x: 60, y: 640 },
          { x: aL, y: 640 },
          { x: aL, y: 700 },
          { x: aL + gapW, y: 700 },
          { x: aL + gapW, y: 640 },
          { x: bL, y: 640 },
          { x: bL, y: 700 },
          { x: bL + gapW, y: 700 },
          { x: bL + gapW, y: 640 },
          { x: 1280, y: 640 },
        ],
        acornStart: { x: 80, y: 625 },
        nest: { x: 1225, y: 631 },
        allowedParts: ['ramp', 'ramp'],
        starter: [],
        solution: [
          { ...RAMP, x: aL + 10, y: 634, angle: 0 },
          { ...RAMP, x: bL + 10, y: 634, angle: 0 },
        ],
      };
    },
  },
  {
    template: 'gap-bridge-wide',
    build: (ease) => {
      const gapW = 150 - 25 * ease;
      const pitL = 900;
      return {
        id: 3,
        acornVel: { x: 420, y: 0 },
        terrain: [
          { x: 60, y: 640 },
          { x: pitL, y: 640 },
          { x: pitL, y: 700 },
          { x: pitL + gapW, y: 700 },
          { x: pitL + gapW, y: 640 },
          { x: 1280, y: 640 },
        ],
        acornStart: { x: 80, y: 625 },
        nest: { x: 1200, y: 626 },
        allowedParts: ['ramp'],
        starter: [],
        solution: [{ ...RAMP, x: pitL + gapW / 2, y: 634, angle: 0 }],
      };
    },
  },

  // ── 4–6: the spring — the acorn falls off the plateau ONTO the spring ───────
  // Dial: the wall the spring has to clear gets shorter, and the nest moves nearer the
  // landing. The wall's floor is arithmetic, not taste: a 280 px/s roll climbs
  // 280²/1852 ≈ 42 px on its own, so a wall at 47 px is the shortest one that is still
  // a wall. Level 6 rolls slower (250 → 34 px) and starts far above that bound, which
  // is why its dial can be three times as generous.
  {
    template: 'spring-wall',
    build: (ease) => {
      const wallH = 55 - 4 * ease;
      const stepY = 640 - wallH;
      return {
        id: 4,
        acornVel: { x: 280, y: 0 },
        terrain: [
          { x: 60, y: 500 },
          { x: 680, y: 500 },
          { x: 680, y: 640 },
          { x: 990, y: 640 },
          { x: 990, y: stepY },
          { x: 1280, y: stepY },
        ],
        acornStart: { x: 80, y: 447 },
        nest: { x: 1100 - 15 * ease, y: stepY - 14 },
        allowedParts: ['spring'],
        starter: [{ ...SPRING, x: 796, y: 620 }],
        solution: [{ ...SPRING, x: 796, y: 620 }],
      };
    },
  },
  {
    template: 'spring-ramp',
    build: (ease) => {
      const wallH = 55 - 4 * ease;
      const stepY = 640 - wallH;
      return {
        id: 5,
        acornVel: { x: 280, y: 0 },
        terrain: [
          { x: 60, y: 500 },
          { x: 680, y: 500 },
          { x: 680, y: 640 },
          { x: 990, y: 640 },
          { x: 990, y: stepY },
          { x: 1280, y: stepY },
        ],
        acornStart: { x: 80, y: 447 },
        nest: { x: 1220 - 15 * ease, y: stepY - 14 },
        allowedParts: ['spring', 'ramp'],
        starter: [],
        solution: [
          { ...SPRING, x: 796, y: 620 },
          { ...RAMP, x: 1140, y: stepY },
        ],
      };
    },
  },
  {
    template: 'spring-wall-high',
    build: (ease) => {
      const wallH = 130 - 15 * ease;
      const stepY = 640 - wallH;
      return {
        id: 6,
        acornVel: { x: 250, y: 0 },
        terrain: [
          { x: 60, y: 460 },
          { x: 680, y: 460 },
          { x: 680, y: 640 },
          { x: 990, y: 640 },
          { x: 990, y: stepY },
          { x: 1280, y: stepY },
        ],
        acornStart: { x: 80, y: 407 },
        nest: { x: 1100 - 15 * ease, y: stepY - 14 },
        allowedParts: ['spring'],
        starter: [],
        solution: [{ ...SPRING, x: 796, y: 580 }],
      };
    },
  },

  // ── 7–9: the fan — the wind lane pins the roll; the fan pushes it through ───
  // Dial: the wind eases off. The bound is the pin itself — a 230 px/s roll must still
  // stop inside the lane (230²/2f < width), so force stays above ~106 for a 250 px lane.
  {
    template: 'wind-lane',
    build: (ease) => ({
      id: 7,
      acornVel: { x: 230, y: 0 },
      terrain: [{ x: 60, y: 540 }, { x: 1280, y: 540 }],
      acornStart: { x: 80, y: 527 },
      nest: { x: 1120, y: 526 },
      allowedParts: ['fan'],
      wind: { x: 880, y: 580, width: 250, height: 240, dir: -1, force: 200 - 25 * ease },
      starter: [{ ...FAN_E, x: 500, y: 491 }],
      solution: [{ ...FAN_E, x: 500, y: 491 }],
    }),
  },
  {
    template: 'wind-lanes-two',
    build: (ease) => ({
      id: 8,
      acornVel: { x: 230, y: 0 },
      terrain: [{ x: 60, y: 540 }, { x: 1280, y: 540 }],
      acornStart: { x: 80, y: 527 },
      nest: { x: 1210, y: 526 },
      allowedParts: ['fan', 'fan'],
      wind: [
        { x: 700, y: 580, width: 250, height: 240, dir: -1, force: 130 - 12 * ease },
        { x: 950, y: 580, width: 250, height: 240, dir: -1, force: 130 - 12 * ease },
      ],
      starter: [],
      solution: [{ ...FAN_E, x: 300, y: 491 }],
    }),
  },
  {
    template: 'wind-lane-long',
    build: (ease) => ({
      id: 9,
      acornVel: { x: 230, y: 0 },
      terrain: [{ x: 60, y: 540 }, { x: 1280, y: 540 }],
      acornStart: { x: 80, y: 527 },
      nest: { x: 1150, y: 526 },
      allowedParts: ['fan'],
      wind: { x: 950, y: 580, width: 250, height: 240, dir: -1, force: 200 - 25 * ease },
      starter: [],
      solution: [{ ...FAN_E, x: 500, y: 491 }],
    }),
  },

  // ── 10–12: the seesaw — it catches the drop and delivers over the wall top ───
  // Dial: the killing pit at the foot of the staircase narrows, so a delivery that lands
  // short still clears it. Moving the NEST was the first try and it made these levels
  // harder, not easier (the delivery window shrank 30→22 of 65 placements, measured
  // 2026-08-14) — the acorn arrives on a fixed arc, so walking the target away from where
  // it lands is the opposite of relief. The drop, the plank and the staircase never change.
  {
    template: 'seesaw-drop',
    build: (ease) => ({
      id: 10,
      acornVel: { x: 20, y: 0 },
      terrain: STAIRCASE(ease),
      acornStart: { x: 1095, y: 425 },
      nest: { x: 1280, y: 626 },
      allowedParts: ['seesaw'],
      starter: [{ kind: 'seesaw', x: 1100, y: 486, angle: 0 }],
      solution: [{ kind: 'seesaw', x: 1100, y: 486, angle: 0 }],
    }),
  },
  {
    template: 'seesaw-spring',
    build: (ease) => ({
      id: 11,
      acornVel: { x: 20, y: 0 },
      terrain: STAIRCASE(ease),
      acornStart: { x: 1095, y: 425 },
      nest: { x: 1280, y: 626 },
      allowedParts: ['seesaw', 'spring'],
      starter: [],
      solution: [
        { kind: 'seesaw', x: 1100, y: 486, angle: 0 },
        { ...SPRING, x: 1170, y: 690 },
      ],
    }),
  },
  {
    template: 'seesaw-ramp',
    build: (ease) => ({
      id: 12,
      acornVel: { x: 20, y: 0 },
      terrain: STAIRCASE(ease),
      acornStart: { x: 1095, y: 425 },
      nest: { x: 1280, y: 626 },
      allowedParts: ['seesaw', 'ramp'],
      starter: [],
      solution: [
        { kind: 'seesaw', x: 1100, y: 486, angle: 0 },
        { ...RAMP, x: 1260, y: 600, angle: -15 },
      ],
    }),
  },

  // ── 13–15: the speed pad — 430 px/s crosses what 230 cannot ─────────────────
  // Dial: the nest moves back toward the obstacle, so the boost has less distance to
  // cover. The hill and the wall stay exactly as tall — the roll still cannot pass them.
  {
    template: 'pad-hill',
    build: (ease) => ({
      id: 13,
      acornVel: { x: 230, y: 0 },
      terrain: [
        { x: 60, y: 540 },
        { x: 680, y: 540 },
        { x: 680, y: 640 },
        { x: 900, y: 640 },
        { x: 980, y: 600 },
        { x: 1280, y: 600 },
      ],
      acornStart: { x: 80, y: 527 },
      nest: { x: 1100 - 22 * ease, y: 586 },
      allowedParts: ['speed-pad'],
      starter: [{ ...PAD30, x: 840, y: 631 }],
      solution: [{ ...PAD30, x: 840, y: 631 }],
    }),
  },
  {
    // The nest moves AWAY here, which is backwards until you watch a failed run: the pad
    // throws the acorn long, so most misses sail past the nest rather than stopping short.
    // Measured per-part tolerance 62% → 67% → 69%; a shorter wall (the obvious dial) and a
    // nearer nest both made it worse, 62% → 54% (2026-08-14).
    template: 'pad-spring',
    build: (ease) => ({
      id: 14,
      acornVel: { x: 230, y: 0 },
      terrain: [
        { x: 60, y: 500 },
        { x: 680, y: 500 },
        { x: 680, y: 640 },
        { x: 990, y: 640 },
        { x: 990, y: 585 },
        { x: 1180, y: 585 },
        { x: 1280, y: 585 },
      ],
      acornStart: { x: 80, y: 447 },
      nest: { x: 1220 + 15 * ease, y: 571 },
      allowedParts: ['speed-pad', 'spring'],
      starter: [],
      solution: [
        { ...SPRING, x: 796, y: 620 },
        { ...PAD30, x: 1090, y: 576 },
      ],
    }),
  },
  {
    template: 'all-five',
    build: () => {
      // The finale: every part earns a role — the fan frees the roll from the
      // wind lane's west end, the spring pops it over the wall, the ramp and
      // the seesaw wait above the flight path (a kid can redirect with them).
      // It is the one level that offers all five at once (design doc §15.2), which
      // is why `validateRow` exempts the last level from the three-kinds ceiling.
      return {
        id: 15,
        acornVel: { x: 230, y: 0 },
        terrain: [
          { x: 60, y: 500 },
          { x: 680, y: 500 },
          { x: 680, y: 640 },
          { x: 990, y: 640 },
          { x: 990, y: 585 },
          { x: 1150, y: 585 },
          { x: 1250, y: 585 },
          { x: 1280, y: 585 },
        ],
        acornStart: { x: 80, y: 447 },
        // The finale is the one board the valve cannot ease. Every dial tried — nearer
        // nest, farther nest, weaker wind — left its tolerance at exactly 50% or broke the
        // chain outright (measured 2026-08-14), because its four parts each hand the acorn
        // to the next and the slack is in the handoffs, not in any one placement. It is
        // also the most forgiving of the hard levels, and a kid who reaches it has solved
        // fourteen. `ease` is accepted and ignored rather than faked.
        nest: { x: 1240, y: 606 },
        allowedParts: ALL,
        // The finale's wind is NOT on the dial. Easing it moves where the pinned roll
        // comes to rest, and the whole chain downstream — fan, spring, wall — is aimed at
        // that one spot: at ease 1 the acorn stalls on the lower floor at x≈726 instead of
        // reaching the spring (verified 2026-08-14). The nest distance carries the dial
        // here on its own.
        wind: { x: 450, y: 470, width: 300, height: 120, dir: -1, force: 220 },
        starter: [],
        solution: [
          { ...SPRING, x: 790, y: 630 },
          { ...FAN_E, x: 300, y: 451 },
          { ...RAMP, x: 1050, y: 430 },
          { kind: 'seesaw', x: 1000, y: 540, angle: 0 },
        ],
      };
    },
  },
];

/**
 * The 10–12 staircase: a long plateau, a drop, three steps and a killing pit. The pit is
 * the dial — it narrows with ease so a short delivery still clears it. It never closes:
 * the no-parts drop ends in it at every step, which is what keeps the level a puzzle.
 */
function STAIRCASE(ease: number): LevelDef['terrain'] {
  const pitL = 1180;
  const pitR = pitL + (30 - 8 * ease);
  return [
    { x: 60, y: 460 },
    { x: 1100, y: 460 },
    { x: 1100, y: 585 },
    { x: 1120, y: 585 },
    { x: 1120, y: 640 },
    { x: pitL, y: 640 },
    { x: pitL, y: 700 },
    { x: pitR, y: 700 },
    { x: pitR, y: 640 },
    { x: 1280, y: 640 },
  ];
}

/**
 * What the shelf offers: everything the level allows, minus what is already on the board.
 *
 * Pre-placed starters are on the board, so they are counted by `onBoard` and must NOT be
 * subtracted a second time — doing that emptied the shelf of the five intro levels the
 * moment a kid removed the part the level had handed them, and there is no reset button on
 * the play screen to undo it with. It lives here, in the sim, rather than in PlayScene
 * because it is a rule about levels and it is exactly the kind of arithmetic that deserves
 * a test (see shelf.test.ts).
 */
export function shelfFor(level: GeneratedLevel, onBoard: readonly PartKind[]): PartKind[] {
  const shelf: PartKind[] = [];
  for (const kind of new Set(level.allowedParts)) {
    const allowed = level.allowedParts.filter((k) => k === kind).length;
    const placed = onBoard.filter((k) => k === kind).length;
    for (let i = 0; i < allowed - placed; i++) shelf.push(kind);
  }
  return shelf;
}

export function clampEase(ease: number): number {
  return Math.max(0, Math.min(EASE_MAX, Math.floor(ease)));
}

/** Deterministic per (level id, ease): same board every visit. */
export function levelFor(id: number, ease = 0): GeneratedLevel {
  const row = ROWS[id - 1];
  if (!row) throw new Error(`no level ${id}`);
  const e = clampEase(ease);
  return { ...row.build(e), template: row.template, ease: e };
}

/** All levels at one ease step, in order. The validate suite replays every solution. */
export function allLevels(ease = 0): GeneratedLevel[] {
  return ROWS.map((_, i) => levelFor(i + 1, ease));
}

/**
 * Pure sanity of a level's template — the content test (design doc §B) runs this over
 * every level at every ease step, so a row that offers a part it never lets the kid pick
 * up, or asks for more parts than the shelf can hand out, fails `npm test`.
 *
 * The physics half of the gate (solvable with these parts, unsolvable without them) is
 * `validate.levels.test.ts`; this half is everything provable without stepping the world.
 */
export function validateRow(level: GeneratedLevel): string[] {
  const problems: string[] = [];
  const at = `level ${level.id} (${level.template}, ease ${level.ease})`;
  const count = (parts: readonly { kind: PartKind }[], kind: PartKind) =>
    parts.filter((p) => p.kind === kind).length;

  if (level.terrain.length < 2) problems.push(`${at}: terrain too short`);

  // Never more than three kinds on the shelf at once (design doc §6d) — except the
  // finale, which is the level whose whole point is having all five (§15.2).
  const kinds = new Set(level.allowedParts);
  const maxKinds = level.id === LEVEL_COUNT ? PART_KINDS.length : 3;
  if (kinds.size > maxKinds) {
    problems.push(`${at}: offers ${kinds.size} kinds of part, ceiling is ${maxKinds}`);
  }

  for (const kind of new Set([...level.allowedParts, ...level.solution.map((p) => p.kind)])) {
    const allowed = count(level.allowedParts.map((k) => ({ kind: k })), kind);
    const needed = count(level.solution, kind);
    const preplaced = count(level.starter, kind);
    if (needed > allowed) {
      problems.push(`${at}: solution needs ${needed} × ${kind}, the shelf can offer ${allowed}`);
    }
    if (preplaced > allowed) {
      problems.push(`${at}: ${preplaced} × ${kind} pre-placed but only ${allowed} allowed`);
    }
  }

  for (const s of level.starter) {
    if (!level.solution.some((p) => p.kind === s.kind)) {
      problems.push(`${at}: starter ${s.kind} not in solution`);
    }
  }
  if (level.nest.x < 200 || level.nest.x > 1310) {
    problems.push(`${at}: nest off board`);
  }
  return problems;
}
