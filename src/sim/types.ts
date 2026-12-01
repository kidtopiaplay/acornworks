// The sim's shared types. Everything under src/sim/ is pure data and pure functions
// (design doc §12): no DOM, no audio, no Phaser — unit-testable under Vitest and
// usable headlessly by scripts/validate-levels.mjs.

/** Board size, fixed. Rendering letterboxes with Scale.FIT (design doc §10). */
export const BOARD_W = 1280;
export const BOARD_H = 720;

export const ACORN_RADIUS = 15;

/** A point on the board, in board pixels (y grows downward, like the canvas). */
export interface Vec {
  x: number;
  y: number;
}

/** The five parts (design doc §15.2). One instance of each allowed part per level. */
export type PartKind = 'ramp' | 'spring' | 'fan' | 'seesaw' | 'speed-pad';

export const PART_KINDS: readonly PartKind[] = [
  'ramp',
  'spring',
  'fan',
  'seesaw',
  'speed-pad',
];

/** A part as the kid placed it. `angle` in degrees, 0 = facing right. */
export interface PlacedPart {
  kind: PartKind;
  x: number;
  y: number;
  angle: number;
}

/** An environmental wind zone, present in levels from 7 on (design doc §6d). */
export interface WindZone {
  x: number;
  y: number;
  width: number;
  height: number;
  /** +1 pushes right, −1 pushes left. */
  dir: 1 | -1;
  /** Force in board-pixel units per second squared. */
  force: number;
}

/**
 * A generated level (design doc §15.3): terrain + acorn + nest + allowed parts,
 * produced by a template row in sim/levels.ts. The `solution` is the canonical
 * placement the template derives from its own params — it is what
 * scripts/validate-levels.mjs replays in the real physics engine to prove the level
 * is solvable. The kid never sees it; they place parts freely.
 */
export interface LevelDef {
  id: number;
  /** Template name, for diagnostics and tuning. */
  template: string;
  /** Terrain as a left-to-right polyline. */
  terrain: Vec[];
  acornStart: Vec;
  /**
   * Initial acorn velocity, real px/s. The "already rolling" fiction — matter
   * circles don't self-start on slopes (no rolling model), so levels launch the
   * acorn instead of letting it gather speed.
   */
  acornVel?: Vec;
  /** Nest bowl center. */
  nest: Vec;
  /** The parts the shelf offers this level, one instance each. */
  allowedParts: PartKind[];
  /** Wind zones (one or several), present from level 7 on (design doc §6d). */
  wind?: WindZone | WindZone[];
  /** Canonical solution placements (validator only). */
  solution: PlacedPart[];
}

/** Part geometry, shared by the sim and the renderer. */
export interface PartGeometry {
  width: number;
  height: number;
  /** Fan: the side the blast comes out of (+1 right, −1 left). */
  dir: 1 | -1;
}

export function partGeometry(kind: PartKind): PartGeometry {
  switch (kind) {
    case 'ramp':
      return { width: 160, height: 14, dir: 1 };
    case 'spring':
      return { width: 64, height: 20, dir: 1 };
    case 'fan':
      return { width: 72, height: 72, dir: 1 };
    case 'seesaw':
      return { width: 220, height: 26, dir: 1 };
    case 'speed-pad':
      return { width: 96, height: 18, dir: 1 };
  }
}

/** How a run ended. */
export type RunOutcome = 'success' | 'fell' | 'stalled' | 'timeout';

export interface RunResult {
  outcome: RunOutcome;
  /** Total simulated seconds. */
  seconds: number;
  /** Acorn center position at the end (or at the moment of failure). */
  acornPos: Vec;
  /** Acorn speed at the end, board units per second. */
  acornSpeed: number;
  /** Per-frame acorn positions, for the ghost trail (design doc §6c). */
  trail: Vec[];
}