// The physics core (design doc §12): a matter.js world built fresh per run, stepped
// in fixed timesteps, with the acorn, the nest's moderate catch (design doc §15.4),
// and the five parts' behaviors. Pure sim: no DOM, no Phaser — the renderer draws
// whatever `runSimulation` reports. Deterministic for identical inputs, which is what
// lets scripts/validate-levels.mjs prove the canonical solutions.

import Matter from 'matter-js';
import {
  ACORN_RADIUS,
  BOARD_H,
  BOARD_W,
  type LevelDef,
  type PlacedPart,
  type RunOutcome,
  type RunResult,
  type Vec,
  type WindZone,
  partGeometry,
} from './types';

const { Engine, Bodies, Body, Constraint, Composite, Events } = Matter;

/**
 * Matter reports velocities in px/frame at the fixed 60 fps step — real px/s is
 * reported × 60 (verified empirically 2026-08-13: the ratio converges to 60 in
 * steady state; it lags up to ~15% during fast acceleration, which the slack in
 * the catch/stall thresholds absorbs). All gameplay constants below are REAL
 * px/s or px/s², converted at the point of use.
 */
export const V_REAL = 60;
const toMatter = (real: number) => real / V_REAL;

const GRAVITY_Y = 1.1; // → ≈ 926 px/s² real displacement acceleration

// Part behaviors (design doc §15.2). These are the tuning values the design calls
// "dial" — they live here so scripts/validate-levels.mjs can exercise them headlessly.
export const SPRING_RESTITUTION = 1.15;
export const FAN_BLAST_LEN = 270;
export const FAN_BLAST_HALF = 80;
export const FAN_FORCE = 250;
export const SPEED_PAD_V = 430;
export const SEE_SAW_DENSITY = 0.0015;

/**
 * The acorn's own restitution. Low on purpose: a 0.35 acorn skips along slopes
 * like a flat stone, losing ~20 px/s per bounce and never settling (verified
 * 2026-08-13). At 0.1 it settles in two bounces and rides slopes cleanly. The
 * spring still pops (pair restitution = max(0.1, 1.15) = 1.15) and a 500+ pass
 * through the nest zone slows at the far wall enough for the moderate catch.
 */
export const ACORN_RESTITUTION = 0.1;
/**
 * matter.js has no rolling model — a circle on a slope with any real friction sits
 * frozen (verified 2026-08-13). The acorn therefore "slides" with near-zero
 * friction, which reads as rolling once the renderer spins it by its velocity.
 * Momentum carries it across flats; bounces lose energy via restitution.
 */
export const ACORN_FRICTION = 0;
export const ACORN_DENSITY = 0.002;

/** Fixed sim timestep, seconds (design doc §12: fixed steps → determinism). */
export const DT = 1 / 60;

/** Sim time cap — a fan could otherwise push the acorn forever. */
export const RUN_CAP = 12;

/** Real px/s below which the acorn counts as stalled. */
export const STALL_ALPHA = 20;
export const STALL_SECONDS = 2;

/** Fall past this line is a miss (design doc §8: the soft *pop*). */
export const KILL_Y = BOARD_H + 40;
export const KILL_MARGIN_X = 40;

/**
 * Nest catch (design doc §15.4 — moderate): enter the bowl below this real speed
 * and it's a catch. 430 px/s ≈ a pad-boosted roll; a launched flight (500+) flies
 * through and out the far side — the "violent bounce" that is honestly ejected.
 */
export const CATCH_FAST = 430;

const TERRAIN_THICKNESS = 26;
const NEST_HALF_W = 60;
const NEST_WALL_H = 30;
const NEST_WALL_H_WEST = 4; // the west wall stays low so pop-flights can land in the bowl
const NEST_WALL_T = 12;
const NEST_FLOOR_Y = 22; // below nest center

export interface SimWorld {
  engine: Matter.Engine;
  acorn: Matter.Body;
  nest: Vec;
  winds: WindZone[];
  fanZones: { cx: number; cy: number; dir: Vec }[];
  speedPads: { body: Matter.Body; dir: Vec }[];
  /** The seesaw planks are dynamic bodies; the renderer reads them live so the
   *  plank visibly tips as the acorn lands. Static parts (ramp/spring/fan/pad)
   *  never move, so the renderer draws them straight from the PlacedPart. */
  seesaws: { plank: Matter.Body }[];
  /**
   * Impact speeds (real px/s) of acorn-on-spring collisions since the last step, drained
   * by `stepWorld`. The sim owns this rather than the renderer because a collision is not
   * something you can see from outside: the pop happens inside one 1/60 s step, and a
   * renderer watching the acorn's velocity flip would miss it or fire twice. Deterministic
   * like everything else here, so the boing lands on the same frame every replay.
   */
  springHits: number[];
}

/** Build the matter world for a level with the given placements. Fresh every run. */
export function buildWorld(level: LevelDef, parts: PlacedPart[]): SimWorld {
  const engine = Engine.create({ gravity: { x: 0, y: GRAVITY_Y, scale: 0.001 } });
  const world = engine.world;

  for (let i = 0; i < level.terrain.length - 1; i++) {
    const a = level.terrain[i]!;
    const b = level.terrain[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    // A vertical wall segment must NOT extend above its top endpoint: the
    // 13px overshoot would leave a flat strip at the floor's surface, and an
    // acorn rolling on that floor bridges across pits on the wall tops. The
    // wall's top ends exactly at the higher floor's surface instead, so a
    // floor-level acorn rolls off the edge and falls (verified 2026-08-14).
    const wall = Math.abs(dy) > Math.abs(dx) * 2;
    const topY = Math.min(a.y, b.y);
    const body = Bodies.rectangle(
      (a.x + b.x) / 2,
      wall ? topY + (len + TERRAIN_THICKNESS) / 2 : (a.y + b.y) / 2,
      len + TERRAIN_THICKNESS,
      TERRAIN_THICKNESS,
      { isStatic: true, angle },
    );
    Composite.add(world, body);
  }

  const nx = level.nest.x;
  const ny = level.nest.y;
  const floor = Bodies.rectangle(nx, ny + NEST_FLOOR_Y, NEST_HALF_W * 2, NEST_WALL_T, {
    isStatic: true,
    friction: 0.5,
  });
  const wallL = Bodies.rectangle(nx - NEST_HALF_W + NEST_WALL_T / 2, ny - NEST_WALL_H_WEST / 2, NEST_WALL_T, NEST_WALL_H_WEST, {
    isStatic: true,
  });
  const wallR = Bodies.rectangle(nx + NEST_HALF_W - NEST_WALL_T / 2, ny - NEST_WALL_H / 2, NEST_WALL_T, NEST_WALL_H, {
    isStatic: true,
  });
  Composite.add(world, [floor, wallL, wallR]);

  const acorn = Bodies.circle(level.acornStart.x, level.acornStart.y, ACORN_RADIUS, {
    restitution: ACORN_RESTITUTION,
    friction: ACORN_FRICTION,
    frictionAir: 0,
    density: ACORN_DENSITY,
  });
  if (level.acornVel) {
    Body.setVelocity(acorn, { x: toMatter(level.acornVel.x), y: toMatter(level.acornVel.y) });
  }
  Composite.add(world, acorn);

  const fanZones: SimWorld['fanZones'] = [];
  const speedPads: SimWorld['speedPads'] = [];
  const seesaws: SimWorld['seesaws'] = [];
  const springHits: number[] = [];
  const springIds = new Set<number>();

  for (const part of parts) {
    const geo = partGeometry(part.kind);
    const rad = (part.angle * Math.PI) / 180;
    const dir: Vec = { x: Math.cos(rad) * geo.dir, y: Math.sin(rad) * geo.dir };

    switch (part.kind) {
      case 'ramp': {
        const body = Bodies.rectangle(part.x, part.y, geo.width, geo.height, {
          isStatic: true,
          angle: rad,
          restitution: 0.2,
          friction: 0.5,
        });
        Body.set(body, 'restitution', 0.2);
        Composite.add(world, body);
        break;
      }
      case 'spring': {
        const body = Bodies.rectangle(part.x, part.y, geo.width, geo.height, {
          isStatic: true,
          restitution: SPRING_RESTITUTION,
          friction: 0.05,
          density: 0.0001,
        });
        Body.set(body, 'restitution', SPRING_RESTITUTION);
        Composite.add(world, body);
        springIds.add(body.id);
        break;
      }
      case 'fan': {
        const body = Bodies.rectangle(part.x, part.y, geo.width, geo.height, {
          isStatic: true,
          angle: rad,
          isSensor: true,
        });
        Composite.add(world, body);
        fanZones.push({
          cx: part.x + dir.x * (FAN_BLAST_LEN / 2 + geo.width / 2),
          cy: part.y + dir.y * (FAN_BLAST_LEN / 2 + geo.width / 2),
          dir,
        });
        break;
      }
      case 'seesaw': {
        const plank = Bodies.rectangle(part.x, part.y, geo.width, geo.height, {
          angle: rad,
          density: SEE_SAW_DENSITY,
          restitution: 0.1,
          friction: 0.6,
          frictionStatic: 0.9,
        });
        const pivot = Bodies.rectangle(part.x, part.y - 26, 14, 26, {
          isStatic: true,
          isSensor: true,
        });
        const constraint = Constraint.create({
          bodyA: pivot,
          bodyB: plank,
          pointA: { x: 0, y: 26 },
          pointB: { x: 0, y: 0 },
          length: 0,
          stiffness: 1,
          damping: 0.15,
        });
        // A hard stop under the west end: without it the plank swings on its
        // constraint like a pendulum (resting at ~+24°) and a falling acorn
        // slips past it instead of landing on it (verified 2026-08-14).
        // The stop's top must sit exactly at the plank's bottom (part.y + 13):
        // a build-time overlap gives the plank an initial shove, and since the
        // centre of mass sits at the pivot the plank then spins freely — a
        // rotating, tilted surface is what let the acorn tunnel through.
        const stop = Bodies.rectangle(part.x - geo.width / 2 - 10, part.y + 21, 44, 16, {
          isStatic: true,
        });
        Composite.add(world, [plank, pivot, constraint, stop]);
        seesaws.push({ plank });
        break;
      }
      case 'speed-pad': {
        const body = Bodies.rectangle(part.x, part.y, geo.width, geo.height, {
          isStatic: true,
          angle: rad,
          friction: 0.9,
        });
        Composite.add(world, body);
        speedPads.push({ body, dir });
        break;
      }
    }
  }

  if (springIds.size > 0) {
    // The impact speed is read at collisionStart, before the solver turns the fall into a
    // launch — that is the number the *boing* is pitched from (design doc §9: "springs are
    // sine boings that rise with launch height").
    Events.on(engine, 'collisionStart', (event) => {
      for (const pair of event.pairs) {
        const hitSpring =
          (pair.bodyA === acorn && springIds.has(pair.bodyB.id)) ||
          (pair.bodyB === acorn && springIds.has(pair.bodyA.id));
        if (hitSpring) {
          springHits.push(Math.hypot(acorn.velocity.x, acorn.velocity.y) * V_REAL);
        }
      }
    });
  }

  return {
    engine,
    acorn,
    nest: level.nest,
    winds: level.wind === undefined ? [] : Array.isArray(level.wind) ? level.wind : [level.wind],
    fanZones,
    speedPads,
    seesaws,
    springHits,
  };
}

/** One fixed step's outcome. `outcome` is null while the run is still live. */
export interface StepResult {
  outcome: RunOutcome | null;
  seconds: number;
  acornPos: Vec;
  acornSpeed: number;
  stallFrames: number;
  /** Spring impacts during this step, real px/s each — the renderer's cue to *boing*. */
  springHits: number[];
}

/**
 * Advance a built world one fixed timestep (design doc §12), applying wind, fan
 * and speed-pad forces and testing the nest catch / fall / stall ends. The renderer
 * calls this once per physics tick for the live ▶ playback; `runSimulation` loops it
 * for the headless validator. Deterministic for identical inputs.
 */
export function stepWorld(world: SimWorld, seconds: number, stallFrames: number): StepResult {
  Engine.update(world.engine, DT * 1000);
  const t = seconds + DT;
  const a = world.acorn.position;
  const v = world.acorn.velocity;
  // Drained every step, whatever the outcome — a queue that survives a step would fire the
  // boing late, on some later run's frame.
  const springHits = world.springHits.splice(0);

  // Wind zones and fan blast: direct velocity contributions, deterministic.
  for (const wind of world.winds) {
    if (insideZone(a, wind.x, wind.y, wind.width, wind.height)) {
      Body.setVelocity(world.acorn, {
        x: v.x + toMatter(wind.dir * wind.force * DT),
        y: v.y,
      });
    }
  }
  for (const fan of world.fanZones) {
    const fx = Math.abs(a.x - fan.cx);
    const fy = Math.abs(a.y - fan.cy);
    if (fx < FAN_BLAST_LEN / 2 && fy < FAN_BLAST_HALF) {
      const v2 = world.acorn.velocity;
      Body.setVelocity(world.acorn, {
        x: v2.x + toMatter(fan.dir.x * FAN_FORCE * DT),
        y: v2.y + toMatter(fan.dir.y * FAN_FORCE * DT),
      });
    }
  }
  for (const pad of world.speedPads) {
    if (rectTouches(a, ACORN_RADIUS, pad.body.bounds)) {
      const v3 = world.acorn.velocity;
      const along = v3.x * pad.dir.x + v3.y * pad.dir.y;
      if (along < toMatter(SPEED_PAD_V)) {
        Body.setVelocity(world.acorn, {
          x: v3.x + pad.dir.x * (toMatter(SPEED_PAD_V) - along),
          y: v3.y + pad.dir.y * (toMatter(SPEED_PAD_V) - along),
        });
      }
    }
  }

  const speed = Math.hypot(v.x, v.y) * V_REAL;

  // Nest catch — moderate (design doc §15.4).
  const inZone = Math.abs(a.x - world.nest.x) < NEST_HALF_W - 5 && a.y > world.nest.y - 56 && a.y < world.nest.y + 30;
  if (inZone && speed < CATCH_FAST) {
    Body.setVelocity(world.acorn, { x: 0, y: 0 });
    return { outcome: 'success', seconds: t, acornPos: { x: a.x, y: a.y }, acornSpeed: 0, stallFrames, springHits };
  }

  // Falls: off the bottom or off either side.
  if (a.y > KILL_Y || a.x < -KILL_MARGIN_X || a.x > BOARD_W + KILL_MARGIN_X) {
    return { outcome: 'fell', seconds: t, acornPos: { x: a.x, y: a.y }, acornSpeed: speed, stallFrames, springHits };
  }

  // Stall: stopped dead away from the nest (the *pop*, design doc §8).
  if (speed < STALL_ALPHA) {
    const frames = stallFrames + 1;
    if (frames >= STALL_SECONDS / DT) {
      return { outcome: 'stalled', seconds: t, acornPos: { x: a.x, y: a.y }, acornSpeed: speed, stallFrames: frames, springHits };
    }
    return { outcome: null, seconds: t, acornPos: { x: a.x, y: a.y }, acornSpeed: speed, stallFrames: frames, springHits };
  }

  return { outcome: null, seconds: t, acornPos: { x: a.x, y: a.y }, acornSpeed: speed, stallFrames: 0, springHits };
}

/**
 * Run a level to completion. Fixed timesteps, no rendering — returns the outcome
 * and the trail. Deterministic for identical (level, parts).
 */
export function runSimulation(level: LevelDef, parts: PlacedPart[], opts: { cap?: number } = {}): RunResult {
  const world = buildWorld(level, parts);
  const cap = opts.cap ?? RUN_CAP;
  const trail: Vec[] = [];
  let seconds = 0;
  let stallFrames = 0;

  const stepCount = Math.ceil(cap / DT);
  for (let i = 0; i < stepCount; i++) {
    const r = stepWorld(world, seconds, stallFrames);
    seconds = r.seconds;
    stallFrames = r.stallFrames;
    if (i % 3 === 0) trail.push({ x: r.acornPos.x, y: r.acornPos.y });
    if (r.outcome) {
      return { outcome: r.outcome, seconds: r.seconds, acornPos: r.acornPos, acornSpeed: r.acornSpeed, trail };
    }
  }

  const end = world.acorn.position;
  return {
    outcome: 'timeout',
    seconds,
    acornPos: { x: end.x, y: end.y },
    acornSpeed: Math.hypot(world.acorn.velocity.x, world.acorn.velocity.y) * V_REAL,
    trail,
  };
}

/** Placement legality (design doc §10): on board, clear of the acorn and nest. */
export function isPlacementValid(
  level: LevelDef,
  part: PlacedPart,
  allPlaced: PlacedPart[],
): boolean {
  const geo = partGeometry(part.kind);
  const rad = (part.angle * Math.PI) / 180;
  const halfW = geo.width / 2 + 8;
  const halfH = geo.height / 2 + 8;
  const corners = [
    { x: part.x - halfW, y: part.y - halfH },
    { x: part.x + halfW, y: part.y - halfH },
    { x: part.x - halfW, y: part.y + halfH },
    { x: part.x + halfW, y: part.y + halfH },
  ];
  for (const c of corners) {
    if (c.x < 30 || c.x > BOARD_W - 30 || c.y < 40 || c.y > BOARD_H - 30) return false;
  }
  const dx = part.x - level.acornStart.x;
  const dy = part.y - level.acornStart.y;
  if (Math.hypot(dx, dy) < ACORN_RADIUS + 34) return false;
  if (
    Math.abs(part.x - level.nest.x) < halfW + NEST_HALF_W - 6 &&
    part.y > level.nest.y - 46 &&
    part.y < level.nest.y + 30
  ) {
    return false;
  }
  for (const other of allPlaced) {
    if (other === part) continue;
    const og = partGeometry(other.kind);
    if (
      Math.abs(part.x - other.x) < (geo.width + og.width) / 2 + 4 &&
      Math.abs(part.y - other.y) < (geo.height + og.height) / 2 + 4
    ) {
      return false;
    }
  }
  return true;
}

function insideZone(p: Vec, zx: number, zy: number, zw: number, zh: number): boolean {
  return Math.abs(p.x - zx) < zw / 2 && Math.abs(p.y - zy) < zh / 2;
}

function rectTouches(p: Vec, r: number, bounds: Matter.Bounds): boolean {
  // Inflate the body's world bounds by the acorn radius — good enough for a pad.
  return (
    p.x + r > bounds.min.x &&
    p.x - r < bounds.max.x &&
    p.y + r > bounds.min.y &&
    p.y - r < bounds.max.y
  );
}