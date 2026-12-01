// The five parts (design doc §9/§D), rebuilt 2026-08-14 as real glass.
//
// Each part is baked once into a texture and shown as an Image inside a Container, rather
// than redrawn from Phaser `Graphics` primitives on every placement. Two reasons: the gloss
// needs Canvas2D gradients that Graphics cannot express, and a placed part is a static
// object that only ever moves and rotates — there is nothing to redraw.
//
// Shape carries the meaning, colour only confirms it (design doc §D): a long slab, a coil, a
// caged rotor, a plank on a pivot, a grooved tile. Each also states its DIRECTION visually —
// the pad's chevrons, the fan's blast arrows — because a kid predicting a trajectory needs
// to read what the part will do before pressing ▶, not after.

import Phaser from 'phaser';
import {
  bake,
  blurred,
  css,
  ellipsePath,
  glassCircle,
  glassRect,
  glow,
  mix,
  roundRectPath,
  withShadow,
  type Ctx,
  type Glass,
} from './aero';
import { PART_MATERIAL } from './palette';
import { partGeometry, type PartKind } from '../sim/types';

const KINDS: PartKind[] = ['ramp', 'spring', 'fan', 'seesaw', 'speed-pad'];

/** Bake canvas size per kind — geometry plus room for the shadow and glow to bleed. */
const PAD = 46;

function canvasSize(kind: PartKind): { w: number; h: number } {
  const g = partGeometry(kind);
  return { w: g.width + PAD * 2, h: Math.max(g.height, 40) + PAD * 2 };
}

export function bakeParts(scene: Phaser.Scene): void {
  for (const kind of KINDS) {
    const { w, h } = canvasSize(kind);
    bake(scene, `part-body-${kind}`, w, h, (ctx) => {
      ctx.translate(w / 2, h / 2);
      drawBody(ctx, kind);
    });
    // The selection halo. Two passes — a wide soft glow and a crisp inner outline — because
    // a blur alone washed out against the bright meadow and a kid could not tell which part
    // they had picked.
    bake(scene, `part-halo-${kind}`, w, h, (ctx) => {
      const g = partGeometry(kind);
      const hw = g.width + 20;
      const hh = Math.max(g.height, 40) + 20;
      const rr = kind === 'fan' ? hh / 2 : 18;
      ctx.translate(w / 2, h / 2);
      blurred(ctx, 12, () => {
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 12;
        roundRectPath(ctx, -hw / 2, -hh / 2, hw, hh, rr);
        ctx.stroke();
      });
      roundRectPath(ctx, -hw / 2, -hh / 2, hw, hh, rr);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.stroke();
      roundRectPath(ctx, -hw / 2, -hh / 2, hw, hh, rr);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = css(0xffd54f, 0.95);
      ctx.stroke();
    });
  }
  bakeFanBlades(scene);
}

// ---------------------------------------------------------------- bodies

function drawBody(ctx: Ctx, kind: PartKind): void {
  const m = PART_MATERIAL[kind];
  switch (kind) {
    case 'ramp':
      drawRamp(ctx, m);
      break;
    case 'spring':
      drawSpring(ctx, m);
      break;
    case 'fan':
      drawFan(ctx, m);
      break;
    case 'seesaw':
      drawSeesaw(ctx, m);
      break;
    case 'speed-pad':
      drawPad(ctx, m);
      break;
  }
}

/** A long glass slab. The acorn slides along its top, so the top edge is the lit one. */
function drawRamp(ctx: Ctx, m: Glass): void {
  const w = 160;
  const h = 18;
  withShadow(ctx, { blur: 12, dy: 8, alpha: 0.3 }, () => {
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 9);
    ctx.fillStyle = css(m.bottom, 1);
    ctx.fill();
  });
  glassRect(ctx, -w / 2, -h / 2, w, h, 9, m);
  // the running surface: a hard bright line the eye follows
  ctx.save();
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 9);
  ctx.clip();
  const run = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  run.addColorStop(0, 'rgba(255,255,255,0)');
  run.addColorStop(0.15, 'rgba(255,255,255,0.9)');
  run.addColorStop(0.85, 'rgba(255,255,255,0.9)');
  run.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = run;
  ctx.fillRect(-w / 2, -h / 2 + 2, w, 2.4);
  ctx.restore();
}

/** A chrome coil under a launch plate. Compression reads in the coil, launch in the plate. */
function drawSpring(ctx: Ctx, m: Glass): void {
  const w = 64;
  const top = -10;
  const base = 10;

  withShadow(ctx, { blur: 10, dy: 7, alpha: 0.28 }, () => {
    roundRectPath(ctx, -w / 2, base - 6, w, 8, 4);
    ctx.fillStyle = css(m.bottom, 1);
    ctx.fill();
  });

  // coil — a zigzag drawn twice: dark body, then a chrome hairline offset upward
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const zig = (): void => {
    ctx.beginPath();
    for (let i = 0; i <= 6; i++) {
      const x = -w / 2 + 5 + (i / 6) * (w - 10);
      const y = i % 2 === 0 ? base - 4 : top + 5;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  };
  zig();
  ctx.strokeStyle = css(m.rim, 1);
  ctx.lineWidth = 7;
  ctx.stroke();
  zig();
  ctx.strokeStyle = css(mix(m.top, 0xffffff, 0.55), 0.95);
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // base and launch plate
  glassRect(ctx, -w / 2, base - 6, w, 8, 4, { ...m, alpha: 0.9 });
  glassRect(ctx, -w / 2, top - 4, w, 10, 5, { ...m, alpha: 0.92 });

  // two arrows on the plate saying "up"
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const dx of [-13, 13]) {
    ctx.beginPath();
    ctx.moveTo(dx - 5, top + 3);
    ctx.lineTo(dx, top - 2);
    ctx.lineTo(dx + 5, top + 3);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * A caged rotor. The cage interior is deliberately FROSTED rather than tinted the fan's own
 * colour: white blades on a saturated coral disc disappeared into it, and the blades are the
 * part of this shape that says which way the air goes.
 */
function drawFan(ctx: Ctx, m: Glass): void {
  const r = 36;
  withShadow(ctx, { blur: 14, dy: 8, alpha: 0.3 }, () => {
    ellipsePath(ctx, 0, 0, r, r);
    ctx.fillStyle = css(m.bottom, 1);
    ctx.fill();
  });

  // frosted interior
  ellipsePath(ctx, 0, 0, r, r);
  const inner = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  inner.addColorStop(0, 'rgba(255,255,255,0.85)');
  inner.addColorStop(0.65, css(mix(m.top, 0xffffff, 0.55), 0.6));
  inner.addColorStop(1, css(m.top, 0.55));
  ctx.fillStyle = inner;
  ctx.fill();

  // cage bars
  ctx.save();
  ellipsePath(ctx, 0, 0, r - 2, r - 2);
  ctx.clip();
  ctx.strokeStyle = css(m.rim, 0.28);
  ctx.lineWidth = 2;
  for (let i = 1; i <= 3; i++) {
    ellipsePath(ctx, 0, 0, (r - 3) * (i / 3.4), (r - 3) * (i / 3.4));
    ctx.stroke();
  }
  ctx.restore();

  // the housing ring: thick, saturated, and the thing that says "fan" at a glance
  ellipsePath(ctx, 0, 0, r - 3, r - 3);
  ctx.lineWidth = 6;
  const ring = ctx.createLinearGradient(0, -r, 0, r);
  ring.addColorStop(0, css(mix(m.top, 0xffffff, 0.5), 1));
  ring.addColorStop(0.5, css(m.bottom, 1));
  ring.addColorStop(1, css(m.rim, 1));
  ctx.strokeStyle = ring;
  ctx.stroke();
  ellipsePath(ctx, 0, 0, r - 6.5, r - 6.5);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.stroke();

  // blast arrows on the output side (+x)
  ctx.save();
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 2; i++) {
    const x = r + 7 + i * 12;
    ctx.globalAlpha = 0.9 - i * 0.35;
    ctx.beginPath();
    ctx.moveTo(x - 6, -9);
    ctx.lineTo(x, 0);
    ctx.lineTo(x - 6, 9);
    ctx.strokeStyle = css(m.rim, 1);
    ctx.stroke();
  }
  ctx.restore();

  // hub
  ellipsePath(ctx, 0, 0, 7, 7);
  ctx.fillStyle = css(m.rim, 1);
  ctx.fill();
}

function bakeFanBlades(scene: Phaser.Scene): void {
  const S = 64;
  const m = PART_MATERIAL.fan;
  bake(scene, 'fan-blades', S, S, (ctx) => {
    ctx.translate(S / 2, S / 2);
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(18, -13, 27, -2);
      ctx.quadraticCurveTo(16, 7, 0, 0);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, -13, 27, 7);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(1, css(mix(m.top, 0xffffff, 0.4), 1));
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = css(m.rim, 0.95);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  });

  // The blur the blades wear once they are up to speed.
  bake(scene, 'fan-blades-fast', S, S, (ctx) => {
    ctx.translate(S / 2, S / 2);
    blurred(ctx, 3, () => {
      for (let i = 0; i < 9; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI * 2) / 9);
        ctx.globalAlpha = 0.3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(18, -13, 27, -2);
        ctx.quadraticCurveTo(16, 7, 0, 0);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fill();
        ctx.restore();
      }
    });
  });
}

/** A glass plank on a chrome pivot. The pivot is drawn below so rotation reads around it. */
function drawSeesaw(ctx: Ctx, m: Glass): void {
  const w = 220;
  const h = 26;
  withShadow(ctx, { blur: 14, dy: 9, alpha: 0.3 }, () => {
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 12);
    ctx.fillStyle = css(m.bottom, 1);
    ctx.fill();
  });
  glassRect(ctx, -w / 2, -h / 2, w, h, 12, m);

  // grip ribs near each end, so which way it is tipping is visible at a glance
  ctx.save();
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 12);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = side * (w / 2 - 18 - i * 12);
      ctx.beginPath();
      ctx.moveTo(x, -h / 2 + 6);
      ctx.lineTo(x, h / 2 - 6);
      ctx.stroke();
    }
  }
  ctx.restore();

  // pivot
  ctx.beginPath();
  ctx.moveTo(-13, h / 2 + 20);
  ctx.lineTo(13, h / 2 + 20);
  ctx.lineTo(0, h / 2 - 4);
  ctx.closePath();
  const p = ctx.createLinearGradient(-13, h / 2 - 4, 13, h / 2 + 20);
  p.addColorStop(0, css(mix(m.rim, 0xffffff, 0.55), 1));
  p.addColorStop(0.5, css(m.rim, 1));
  p.addColorStop(1, css(mix(m.rim, 0x000000, 0.25), 1));
  ctx.fillStyle = p;
  ctx.fill();
  ellipsePath(ctx, 0, h / 2 - 2, 6, 6);
  ctx.fillStyle = css(mix(m.rim, 0xffffff, 0.7), 1);
  ctx.fill();
}

/** A grooved tile with chevrons pointing the way it throws. */
function drawPad(ctx: Ctx, m: Glass): void {
  const w = 96;
  const h = 18;
  withShadow(ctx, { blur: 12, dy: 8, alpha: 0.3 }, () => {
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 9);
    ctx.fillStyle = css(m.bottom, 1);
    ctx.fill();
  });
  glassRect(ctx, -w / 2, -h / 2, w, h, 9, m);

  ctx.save();
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 9);
  ctx.clip();
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 4; i++) {
    const x = -32 + i * 20;
    ctx.strokeStyle = `rgba(255,255,255,${0.95 - i * 0.16})`;
    ctx.beginPath();
    ctx.moveTo(x - 5, -5);
    ctx.lineTo(x + 4, 0);
    ctx.lineTo(x - 5, 5);
    ctx.stroke();
  }
  ctx.restore();

  // a hot glow along the pad, so "this speeds you up" reads before it is used
  ctx.save();
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 9);
  ctx.clip();
  glow(ctx, 0, h / 2, w * 0.6, 0xfff3b0, 0.5);
  ctx.restore();
}

// ---------------------------------------------------------------- sprites

export interface PartSprite {
  root: Phaser.GameObjects.Container;
  /** The fan's rotating blades — spun during the run. Null for other parts. */
  blades: Phaser.GameObjects.Image | null;
  /** The selection halo, hidden until the part is selected or focused. */
  halo: Phaser.GameObjects.Image;
}

/**
 * Build a part's visual at the origin (0,0), unrotated. The caller positions and rotates the
 * root container (Phaser rotation = the sim's `angle` in radians).
 */
export function createPartSprite(scene: Phaser.Scene, kind: PartKind): PartSprite {
  const root = scene.add.container(0, 0);

  const halo = scene.add.image(0, 0, `part-halo-${kind}`).setVisible(false);
  root.add(halo);
  root.add(scene.add.image(0, 0, `part-body-${kind}`));

  let blades: Phaser.GameObjects.Image | null = null;
  if (kind === 'fan') {
    blades = scene.add.image(0, 0, 'fan-blades');
    root.add(blades);
  }

  return { root, blades, halo };
}
