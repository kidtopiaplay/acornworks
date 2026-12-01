// The level's own ground, and the wind that blows over it.
//
// Baked per level into one texture rather than stroked live with Phaser `Graphics` (which is
// what drew the old flat `0x9ad29a` slab with a 4 px outline). A level's terrain changes
// only when the level changes — or when the anti-rage-quit valve opens (design doc §6d) —
// so this runs a handful of times per session and buys gradients, grass and shadow that
// Graphics could not draw at all.
//
// The ground is the biggest single surface on screen, so it is the one that decides whether
// the game looks like a meadow or like a green rectangle. Five layers do that work: an earth
// gradient keyed to the level's own height, a lit grass cap hugging the profile, blades and
// scattered flowers on the flats, a wet rim where sky meets ground, and an inner shadow that
// gives the lip thickness.

import Phaser from 'phaser';
import { bake, blurred, css, mix, roundRectPath, type Ctx } from './aero';
import { BOARD_H, BOARD_W, VIEW_W } from './layout';
import { TERRAIN, WIND } from './palette';
import type { Vec, WindZone } from '../sim/types';

export const TERRAIN_KEY = 'terrain-live';

/** Ground height under `x`, from the level polyline. Used for the acorn's contact shadow. */
export function groundYAt(terrain: Vec[], x: number): number {
  for (let i = 0; i < terrain.length - 1; i++) {
    const a = terrain[i]!;
    const b = terrain[i + 1]!;
    if (x >= a.x && x <= b.x) {
      const t = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
      return a.y + (b.y - a.y) * t;
    }
  }
  return BOARD_H;
}

export function bakeTerrain(scene: Phaser.Scene, terrain: Vec[], wind: WindZone[]): void {
  bake(scene, TERRAIN_KEY, VIEW_W, BOARD_H, (ctx) => {
    const crest = Math.min(...terrain.map((p) => p.y));

    const outline = (): void => {
      ctx.beginPath();
      ctx.moveTo(terrain[0]!.x, terrain[0]!.y);
      for (let i = 1; i < terrain.length; i++) ctx.lineTo(terrain[i]!.x, terrain[i]!.y);
      // Carry the last height across the apron (layout.ts VIEW_W) so an edge nest rests on
      // ground rather than hanging over a void.
      ctx.lineTo(VIEW_W, terrain[terrain.length - 1]!.y);
      ctx.lineTo(VIEW_W, BOARD_H);
      ctx.lineTo(0, BOARD_H);
      ctx.closePath();
    };

    // ---- earth ----
    //
    // The ramp runs a FIXED 200 px from the level's crest rather than crest→board bottom.
    // Keyed to the bottom, a level whose ground starts at y=640 (level 1) got its whole
    // gradient squeezed into 80 px and came out one flat bright green — the ground read as a
    // strip of paper rather than as depth. A fixed run means shallow ground darkens at the
    // same rate as deep ground, so every level has the same material.
    outline();
    const body = ctx.createLinearGradient(0, crest, 0, crest + 200);
    body.addColorStop(0, css(mix(TERRAIN.bodyTop, 0xffffff, 0.2), 1));
    body.addColorStop(0.28, css(TERRAIN.bodyTop, 1));
    body.addColorStop(1, css(TERRAIN.bodyBottom, 1));
    ctx.fillStyle = body;
    ctx.fill();

    // Sunlight raking across the ground from the upper right, so the slab has a bright side
    // and a shaded side instead of one flat value.
    ctx.save();
    outline();
    ctx.clip();
    const sun = ctx.createRadialGradient(1020, crest - 20, 30, 1020, crest - 20, 720);
    sun.addColorStop(0, css(0xd7f6c8, 0.34));
    sun.addColorStop(1, css(0xd7f6c8, 0));
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, VIEW_W, BOARD_H);
    ctx.restore();

    // ---- grass cap: a lit band hugging the top edge ----
    ctx.save();
    outline();
    ctx.clip();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 34;
    ctx.strokeStyle = css(TERRAIN.grassDeep, 0.9);
    strokeProfile(ctx, terrain);
    ctx.lineWidth = 22;
    ctx.strokeStyle = css(TERRAIN.grass, 1);
    strokeProfile(ctx, terrain);
    ctx.lineWidth = 9;
    ctx.strokeStyle = css(mix(TERRAIN.grass, 0xffffff, 0.42), 1);
    strokeProfile(ctx, terrain);
    ctx.restore();

    // ---- the wet rim where sky meets ground ----
    //
    // Drawn BEFORE the blades on purpose: over them it was a hard white pinstripe ruled
    // across the whole board, under them the blades break it up and it reads as light
    // catching the edge, which is what it is for.
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = css(mix(TERRAIN.grass, 0xffffff, 0.85), 0.7);
    strokeProfile(ctx, terrain);

    // ---- blades and flowers on the flats ----
    drawGrowth(ctx, terrain);

    // ---- inner shadow under the lip: what gives ground thickness ----
    //
    // Drawn as a blurred stroke offset downward, NOT via ctx.shadow*. A shadowed stroke also
    // paints the stroke itself, and inside the clip that came out as a hard dark hairline
    // running the width of the board along the grass line — the exact artifact this layer is
    // supposed to replace with softness.
    ctx.save();
    outline();
    ctx.clip();
    blurred(ctx, 9, () => {
      ctx.lineWidth = 22;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(10,58,38,0.34)';
      strokeProfile(ctx, terrain, 18);
    });
    ctx.restore();

    // ---- wind: the palest glass in the game, with a current running through it ----
    for (const w of wind) drawWind(ctx, w);
  });
}

function strokeProfile(ctx: Ctx, terrain: Vec[], dy = 0): void {
  ctx.beginPath();
  ctx.moveTo(terrain[0]!.x, terrain[0]!.y + dy);
  for (let i = 1; i < terrain.length; i++) ctx.lineTo(terrain[i]!.x, terrain[i]!.y + dy);
  ctx.lineTo(VIEW_W, terrain[terrain.length - 1]!.y + dy);
  ctx.stroke();
}

/**
 * Blades and the odd flower, on every horizontal run of the profile. Deterministic (the
 * running index seeds the jitter) so the same level looks the same on every visit — the
 * meadow must not reshuffle itself between attempts while a kid is studying it.
 */
function drawGrowth(ctx: Ctx, terrain: Vec[]): void {
  ctx.save();
  ctx.lineCap = 'round';
  let n = 0;
  const last = terrain[terrain.length - 1]!;
  const runs = [...terrain, { x: VIEW_W, y: last.y }];
  for (let i = 0; i < runs.length - 1; i++) {
    const a = runs[i]!;
    const b = runs[i + 1]!;
    if (Math.abs(b.y - a.y) > 2) continue; // a wall does not grow grass
    for (let x = a.x + 4; x < b.x; x += 7) {
      n++;
      const lean = ((n * 37) % 13) / 13 - 0.5;
      const len = 11 + ((n * 53) % 9);
      const shade = ((n * 29) % 5) / 5;

      ctx.strokeStyle = css(mix(TERRAIN.grassDeep, TERRAIN.grass, 0.35 + shade * 0.65), 0.95);
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(x, a.y + 3);
      ctx.quadraticCurveTo(x + lean * 6, a.y - len * 0.55, x + lean * 13, a.y - len);
      ctx.stroke();

      // a highlight on the sunward side of every third blade
      if (n % 3 === 0) {
        ctx.strokeStyle = css(mix(TERRAIN.grass, 0xffffff, 0.7), 0.8);
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x + 0.8, a.y);
        ctx.quadraticCurveTo(x + lean * 6 + 0.8, a.y - len * 0.55, x + lean * 13 + 0.8, a.y - len + 1);
        ctx.stroke();
      }

      // sparse flowers — the meadow blooms as a kid finishes levels (design doc §1), so it
      // should look like somewhere flowers happen
      if (n % 17 === 0) {
        const fy = a.y - len - 3;
        const hue = [0xfff0a0, 0xffc2d8, 0xffffff][n % 3]!;
        for (let p = 0; p < 5; p++) {
          const ang = (p / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.ellipse(x + lean * 13 + Math.cos(ang) * 2.6, fy + Math.sin(ang) * 2.6, 2.2, 2.2, 0, 0, Math.PI * 2);
          ctx.fillStyle = css(hue, 0.95);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.ellipse(x + lean * 13, fy, 1.5, 1.5, 0, 0, Math.PI * 2);
        ctx.fillStyle = css(0xffd54f, 1);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawWind(ctx: Ctx, w: WindZone): void {
  const x = w.x - w.width / 2;
  const y = w.y - w.height / 2;

  roundRectPath(ctx, x, y, w.width, w.height, 22);
  const g = ctx.createLinearGradient(x, 0, x + w.width, 0);
  const lead = w.dir > 0 ? 1 : 0;
  g.addColorStop(0, css(WIND.fill, 0.12 + lead * 0.3));
  g.addColorStop(0.5, css(WIND.fill, 0.36));
  g.addColorStop(1, css(WIND.fill, 0.12 + (1 - lead) * 0.3));
  ctx.fillStyle = g;
  ctx.fill();

  roundRectPath(ctx, x, y, w.width, w.height, 22);
  ctx.lineWidth = 2;
  ctx.strokeStyle = css(WIND.rim, 0.55);
  ctx.stroke();

  // streamlines: long tapered strokes that thin out against the direction of travel
  ctx.save();
  roundRectPath(ctx, x, y, w.width, w.height, 22);
  ctx.clip();
  blurred(ctx, 1.5, () => {
    ctx.lineCap = 'round';
    const rows = Math.max(2, Math.round(w.height / 26));
    for (let r = 0; r < rows; r++) {
      const ly = y + ((r + 0.5) / rows) * w.height;
      const off = (r % 2) * 34;
      for (let sx = x - 40 + off; sx < x + w.width; sx += 88) {
        const len = 46;
        const lg = ctx.createLinearGradient(sx, 0, sx + len * w.dir, 0);
        lg.addColorStop(0, css(WIND.arrow, 0));
        lg.addColorStop(0.6, css(WIND.arrow, 0.5));
        lg.addColorStop(1, css(WIND.arrow, 0));
        ctx.strokeStyle = lg;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx, ly);
        ctx.lineTo(sx + len * w.dir, ly);
        ctx.stroke();
      }
    }
  });
  ctx.restore();

  // chevrons at the leading edge — the direction has to survive a colourblind read
  ctx.save();
  ctx.strokeStyle = css(WIND.arrow, 0.85);
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const tipX = w.dir > 0 ? x + w.width - 20 : x + 20;
  for (let i = 0; i < 2; i++) {
    const cx = tipX - w.dir * i * 13;
    ctx.globalAlpha = 0.9 - i * 0.35;
    ctx.beginPath();
    ctx.moveTo(cx - w.dir * 9, w.y - 11);
    ctx.lineTo(cx, w.y);
    ctx.lineTo(cx - w.dir * 9, w.y + 11);
    ctx.stroke();
  }
  ctx.restore();
}
