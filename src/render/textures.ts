// Procedural textures (design doc §9): the game ships zero image assets. BootScene calls
// `makeTextures` and every sprite key below is drawn at boot with Canvas2D through the Aero
// toolkit. The parts themselves are drawn live (parts.ts) so they can rotate.
//
// Rewritten 2026-08-14. The old versions were Phaser `Graphics` fills — a flat brown ellipse
// for the acorn, three stacked ellipses for the nest, a white disc with a triangle for ▶.
// Everything here now carries a body gradient, a gloss cap, a rim light and a contact
// shadow, because that is what makes a thing look like it is *in* the scene rather than
// pasted on it.

import Phaser from 'phaser';
import {
  bake,
  blurred,
  css,
  ellipsePath,
  glassCircle,
  glassRect,
  glow,
  innerShadow,
  mix,
  roundRectPath,
  withShadow,
  type Ctx,
  type Glass,
} from './aero';
import { ACORN, GLASS, NEST, PART_MATERIAL, PETALS } from './palette';
import { bakeParts } from './parts';
import type { PartKind } from '../sim/types';

const PART_KINDS: PartKind[] = ['ramp', 'spring', 'fan', 'seesaw', 'speed-pad'];

/** Button sizes. ▶ is the big one (design doc §10 wants ≥64 px); the rest are ≥48 px. */
export const ORB_PRIMARY = 84;
export const ORB_SECONDARY = 56;
export const ORB_HANDLE = 52;

export function makeTextures(scene: Phaser.Scene): void {
  bakeAcorn(scene);
  bakeNest(scene);
  bakePetals(scene);
  bakeStar(scene);
  bakePartIcons(scene);
  bakeParts(scene);
  bakeButtons(scene);
  bakeMisc(scene);
}

// ---------------------------------------------------------------- the acorn

/**
 * The one "real" object in the game (design doc §9), so it is the one thing that is not
 * glass: an opaque nut with a wet shell. Two specular hits — a hard hot-spot up-left from
 * the sun, and a soft blue rim down-right where the sky wraps around it — which together
 * are what make a sphere read as round.
 */
function bakeAcorn(scene: Phaser.Scene): void {
  const W = 44;
  const H = 54;
  bake(scene, 'acorn', W, H, (ctx) => {
    const cx = W / 2;
    const bodyCy = 32;
    const rx = 15;
    const ry = 17;

    // shell
    const body = ctx.createRadialGradient(cx - 6, bodyCy - 8, 2, cx, bodyCy, 22);
    body.addColorStop(0, css(mix(ACORN.top, 0xffffff, 0.25), 1));
    body.addColorStop(0.45, css(ACORN.top, 1));
    body.addColorStop(1, css(ACORN.bottom, 1));
    ellipsePath(ctx, cx, bodyCy, rx, ry);
    ctx.fillStyle = body;
    ctx.fill();

    // sky rim, lower-right
    ctx.save();
    ellipsePath(ctx, cx, bodyCy, rx, ry);
    ctx.clip();
    const rim = ctx.createRadialGradient(cx + 8, bodyCy + 10, 1, cx + 8, bodyCy + 10, 16);
    rim.addColorStop(0, css(0x9fdcf0, 0.5));
    rim.addColorStop(1, css(0x9fdcf0, 0));
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // the little point at the bottom
    ctx.beginPath();
    ctx.moveTo(cx - 3, bodyCy + ry - 3);
    ctx.quadraticCurveTo(cx, bodyCy + ry + 6, cx + 3, bodyCy + ry - 3);
    ctx.closePath();
    ctx.fillStyle = css(ACORN.bottom, 1);
    ctx.fill();

    // cap — a ribbed dome, darker and matte against the glossy shell
    const capTop = 8;
    const capH = 15;
    ctx.beginPath();
    ctx.moveTo(cx - 17, capTop + capH);
    ctx.quadraticCurveTo(cx - 17, capTop, cx, capTop);
    ctx.quadraticCurveTo(cx + 17, capTop, cx + 17, capTop + capH);
    ctx.closePath();
    const cap = ctx.createLinearGradient(0, capTop, 0, capTop + capH);
    cap.addColorStop(0, css(ACORN.capTop, 1));
    cap.addColorStop(1, css(ACORN.cap, 1));
    ctx.fillStyle = cap;
    ctx.fill();

    // cap ribbing
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - 17, capTop + capH);
    ctx.quadraticCurveTo(cx - 17, capTop, cx, capTop);
    ctx.quadraticCurveTo(cx + 17, capTop, cx + 17, capTop + capH);
    ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = css(0x3a2410, 0.35);
    ctx.lineWidth = 1;
    for (let x = -14; x <= 14; x += 4.5) {
      ctx.beginPath();
      ctx.moveTo(cx + x, capTop);
      ctx.lineTo(cx + x * 1.15, capTop + capH);
      ctx.stroke();
    }
    ctx.restore();

    // stalk
    ctx.strokeStyle = css(0x3a2410, 1);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, capTop + 1);
    ctx.lineTo(cx + 1, 3);
    ctx.stroke();

    // the hot-spot, last so it sits over everything
    ctx.save();
    ellipsePath(ctx, cx, bodyCy, rx, ry);
    ctx.clip();
    const spec = ctx.createRadialGradient(cx - 6, bodyCy - 8, 0, cx - 6, bodyCy - 8, 8);
    spec.addColorStop(0, 'rgba(255,255,255,0.95)');
    spec.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = spec;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  });

  // A separate soft shadow, tracked under the acorn by PlayScene. Sold the ground contact
  // that the old renderer had no way to express.
  bake(scene, 'acorn-shadow', 60, 24, (ctx) => {
    blurred(ctx, 5, () => {
      const g = ctx.createRadialGradient(30, 12, 1, 30, 12, 26);
      g.addColorStop(0, 'rgba(16,60,40,0.42)');
      g.addColorStop(1, 'rgba(16,60,40,0)');
      ctx.fillStyle = g;
      ellipsePath(ctx, 30, 12, 26, 10);
      ctx.fill();
    });
  });
}

// ---------------------------------------------------------------- the nest

/** A woven bowl with a real hollow: rim highlight above, cast shadow inside, weave on top. */
function bakeNest(scene: Phaser.Scene): void {
  const W = 140;
  const H = 84;
  bake(scene, 'nest', W, H, (ctx) => {
    const cx = W / 2;
    const cy = 44;

    withShadow(ctx, { blur: 14, dy: 7, alpha: 0.34 }, () => {
      ellipsePath(ctx, cx, cy + 4, 66, 27);
      ctx.fillStyle = css(NEST.bottom, 1);
      ctx.fill();
    });

    // outer bowl
    const body = ctx.createLinearGradient(0, cy - 30, 0, cy + 30);
    body.addColorStop(0, css(mix(NEST.top, 0xffffff, 0.2), 1));
    body.addColorStop(0.5, css(NEST.top, 1));
    body.addColorStop(1, css(NEST.bottom, 1));
    ellipsePath(ctx, cx, cy, 66, 28);
    ctx.fillStyle = body;
    ctx.fill();

    // the hollow
    ellipsePath(ctx, cx, cy - 1, 50, 19);
    const hollow = ctx.createRadialGradient(cx, cy - 6, 3, cx, cy, 50);
    hollow.addColorStop(0, css(NEST.hollow, 0.95));
    hollow.addColorStop(1, css(mix(NEST.hollow, NEST.bottom, 0.6), 0.9));
    ctx.fillStyle = hollow;
    ctx.fill();
    ellipsePath(ctx, cx, cy - 1, 50, 19);
    innerShadow(ctx, 12, 0.55);

    // warm light pooling in the bottom of the bowl — this is what makes it read as a target
    ctx.save();
    ellipsePath(ctx, cx, cy - 1, 50, 19);
    ctx.clip();
    glow(ctx, cx, cy + 6, 44, NEST.glow, 0.5);
    ctx.restore();

    // weave: strands over the rim, brighter where the sun catches them
    ctx.save();
    ellipsePath(ctx, cx, cy, 66, 28);
    ctx.clip();
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const lit = Math.max(0, Math.cos(a - 2.4));
      ctx.strokeStyle = css(mix(NEST.rim, 0xffe9c0, lit * 0.8), 0.55);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 50, cy + Math.sin(a) * 19);
      ctx.lineTo(cx + Math.cos(a) * 68, cy + Math.sin(a) * 30);
      ctx.stroke();
    }
    ctx.restore();

    // rim highlight
    ellipsePath(ctx, cx, cy, 66, 28);
    ctx.lineWidth = 2;
    ctx.strokeStyle = css(NEST.rim, 0.9);
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 64, 26, 0, Math.PI * 1.08, Math.PI * 1.92);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.stroke();
    ctx.restore();
  });

  // The "you are close" halo, faded in by PlayScene as the acorn approaches.
  bake(scene, 'nest-halo', 260, 260, (ctx) => {
    glow(ctx, 130, 130, 128, NEST.glow, 0.75);
  });
}

// ---------------------------------------------------------------- bloom bits

function bakePetals(scene: Phaser.Scene): void {
  PETALS.forEach((hue, i) => {
    bake(scene, `petal-${i}`, 34, 22, (ctx) => {
      const g = ctx.createRadialGradient(12, 8, 1, 17, 11, 16);
      g.addColorStop(0, css(mix(hue, 0xffffff, 0.6), 0.98));
      g.addColorStop(1, css(hue, 0.85));
      ellipsePath(ctx, 17, 11, 15, 9);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = css(0xffffff, 0.75);
      ctx.stroke();
      // a crease down the middle, so it is a petal and not a lozenge
      ctx.beginPath();
      ctx.moveTo(4, 11);
      ctx.quadraticCurveTo(17, 7, 30, 11);
      ctx.strokeStyle = css(0xffffff, 0.5);
      ctx.lineWidth = 1;
      ctx.stroke();
    });
  });
}

function bakeStar(scene: Phaser.Scene): void {
  const S = 44;
  bake(scene, 'star', S, S, (ctx) => {
    const cx = S / 2;
    const cy = S / 2;
    glow(ctx, cx, cy, 20, 0xffd54f, 0.6);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 17 : 7.4;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(0, cy - 17, 0, cy + 17);
    g.addColorStop(0, css(0xfff6c8, 1));
    g.addColorStop(0.5, css(0xffd54f, 1));
    g.addColorStop(1, css(0xe8a413, 1));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = css(0xb87d0c, 0.9);
    ctx.stroke();
    // gloss on the upper points
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ellipsePath(ctx, cx, cy - 9, 11, 6);
    ctx.fill();
    ctx.restore();
  });

  bake(scene, 'star-empty', S, S, (ctx) => {
    const cx = S / 2;
    const cy = S / 2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 17 : 7.4;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.stroke();
  });
}

// ---------------------------------------------------------------- part icons

/**
 * The dock tile glyphs. Bigger than the old 64 px cards (design doc §10 asks for thumb-sized
 * targets and the dock now has the room), and drawn with the part's own material so the tile
 * and the thing it places are recognisably the same object.
 */
function bakePartIcons(scene: Phaser.Scene): void {
  const S = 96;
  for (const kind of PART_KINDS) {
    bake(scene, `part-${kind}`, S, S, (ctx) => {
      const m = PART_MATERIAL[kind];
      const solid: Glass = { ...m, alpha: Math.min(1, m.alpha + 0.22) };
      ctx.save();
      ctx.translate(S / 2, S / 2);
      switch (kind) {
        case 'ramp':
          ctx.rotate(-0.28);
          glassRect(ctx, -34, -8, 68, 16, 8, solid);
          break;
        case 'spring':
          drawSpringGlyph(ctx, solid);
          break;
        case 'fan':
          drawFanGlyph(ctx, solid);
          break;
        case 'seesaw':
          drawSeesawGlyph(ctx, solid);
          break;
        case 'speed-pad':
          drawPadGlyph(ctx, solid);
          break;
      }
      ctx.restore();
    });
  }
}

function drawSpringGlyph(ctx: Ctx, m: Glass): void {
  ctx.strokeStyle = css(m.rim, 1);
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) {
    const x = -22 + (i / 8) * 44;
    const y = i % 2 === 0 ? 14 : -8;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.strokeStyle = css(mix(m.top, 0xffffff, 0.5), 0.9);
  ctx.lineWidth = 2;
  ctx.stroke();
  glassRect(ctx, -26, -26, 52, 13, 6, m);
}

/**
 * The fan tile. The blades have to survive being drawn on top of a disc of the fan's own
 * colour — a white-to-body gradient vanished into it, so they are drawn white with the rim
 * colour outlining every edge, which is also what keeps the shape readable in greyscale
 * (design doc §D).
 */
function drawFanGlyph(ctx: Ctx, m: Glass): void {
  glassCircleShim(ctx, 0, 0, 32, { ...m, alpha: m.alpha * 0.55 });

  ctx.save();
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 3 - 0.5);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(17, -14, 26, -3);
    ctx.quadraticCurveTo(15, 7, 0, 0);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -14, 26, 7);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, css(mix(m.top, 0xffffff, 0.55), 1));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = css(m.rim, 0.95);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
  ctx.fillStyle = css(m.rim, 1);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-1.8, -1.8, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fill();
}

function drawSeesawGlyph(ctx: Ctx, m: Glass): void {
  ctx.save();
  ctx.rotate(-0.16);
  glassRect(ctx, -36, -8, 72, 15, 7, m);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(-11, 30);
  ctx.lineTo(11, 30);
  ctx.lineTo(0, 4);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, 4, 0, 30);
  g.addColorStop(0, css(mix(m.rim, 0xffffff, 0.5), 1));
  g.addColorStop(1, css(m.rim, 1));
  ctx.fillStyle = g;
  ctx.fill();
}

function drawPadGlyph(ctx: Ctx, m: Glass): void {
  glassRect(ctx, -34, -12, 68, 24, 11, m);
  ctx.save();
  roundRectPath(ctx, -34, -12, 68, 24, 11);
  ctx.clip();
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const x = -18 + i * 16;
    ctx.strokeStyle = `rgba(255,255,255,${0.9 - i * 0.18})`;
    ctx.beginPath();
    ctx.moveTo(x - 6, -6);
    ctx.lineTo(x + 4, 0);
    ctx.lineTo(x - 6, 6);
    ctx.stroke();
  }
  ctx.restore();
}

/** `glassCircle` needs absolute coords; the glyphs draw in a translated space. */
function glassCircleShim(ctx: Ctx, cx: number, cy: number, r: number, m: Glass): void {
  glassCircle(ctx, cx, cy, r, m);
}

// ---------------------------------------------------------------- buttons

/** Glyph ink on white glass. `ACCENT_DEEP` as a css string — Canvas2D wants a string. */
const INK_ACCENT = '#0d6f62';

type Glyph = (ctx: Ctx, r: number, ink: string) => void;

const GLYPHS: Record<string, Glyph> = {
  play: (ctx, r, ink) => {
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, -r * 0.42);
    ctx.lineTo(-r * 0.3, r * 0.42);
    ctx.lineTo(r * 0.46, 0);
    ctx.closePath();
    ctx.fillStyle = ink;
    ctx.fill();
  },
  next: (ctx, r, ink) => {
    ctx.fillStyle = ink;
    for (const dx of [-r * 0.44, r * 0.06]) {
      ctx.beginPath();
      ctx.moveTo(dx, -r * 0.4);
      ctx.lineTo(dx, r * 0.4);
      ctx.lineTo(dx + r * 0.42, 0);
      ctx.closePath();
      ctx.fill();
    }
  },
  pause: (ctx, r, ink) => {
    ctx.fillStyle = ink;
    roundRectPath(ctx, -r * 0.32, -r * 0.4, r * 0.22, r * 0.8, r * 0.09);
    ctx.fill();
    roundRectPath(ctx, r * 0.1, -r * 0.4, r * 0.22, r * 0.8, r * 0.09);
    ctx.fill();
  },
  map: (ctx, r, ink) => {
    // three nests in a row — the level map's own icon, so no word is needed
    ctx.fillStyle = ink;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.ellipse(i * r * 0.42, r * 0.06, r * 0.17, r * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = r * 0.08;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, -r * 0.24);
    ctx.quadraticCurveTo(0, -r * 0.5, r * 0.42, -r * 0.24);
    ctx.stroke();
  },
  sound: (ctx, r, ink) => {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, -r * 0.16);
    ctx.lineTo(-r * 0.2, -r * 0.16);
    ctx.lineTo(0, -r * 0.42);
    ctx.lineTo(0, r * 0.42);
    ctx.lineTo(-r * 0.2, r * 0.16);
    ctx.lineTo(-r * 0.42, r * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = r * 0.09;
    ctx.lineCap = 'round';
    for (let i = 1; i <= 2; i++) {
      ctx.beginPath();
      ctx.arc(r * 0.02, 0, r * 0.16 * i + r * 0.08, -0.9, 0.9);
      ctx.stroke();
    }
  },
  muted: (ctx, r, ink) => {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, -r * 0.16);
    ctx.lineTo(-r * 0.2, -r * 0.16);
    ctx.lineTo(0, -r * 0.42);
    ctx.lineTo(0, r * 0.42);
    ctx.lineTo(-r * 0.2, r * 0.16);
    ctx.lineTo(-r * 0.42, r * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = r * 0.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(r * 0.14, -r * 0.2);
    ctx.lineTo(r * 0.46, r * 0.2);
    ctx.moveTo(r * 0.46, -r * 0.2);
    ctx.lineTo(r * 0.14, r * 0.2);
    ctx.stroke();
  },
  rotate: (ctx, r, ink) => {
    ctx.strokeStyle = ink;
    ctx.lineWidth = r * 0.15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.42, -0.6, Math.PI * 1.35);
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.save();
    ctx.translate(r * 0.42 * Math.cos(-0.6), r * 0.42 * Math.sin(-0.6));
    ctx.rotate(-0.6);
    ctx.beginPath();
    ctx.moveTo(-r * 0.16, -r * 0.14);
    ctx.lineTo(r * 0.16, -r * 0.02);
    ctx.lineTo(-r * 0.1, r * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },
  remove: (ctx, r, ink) => {
    ctx.strokeStyle = ink;
    ctx.lineWidth = r * 0.17;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, -r * 0.3);
    ctx.lineTo(r * 0.3, r * 0.3);
    ctx.moveTo(r * 0.3, -r * 0.3);
    ctx.lineTo(-r * 0.3, r * 0.3);
    ctx.stroke();
  },
  home: (ctx, r, ink) => {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.46);
    ctx.lineTo(r * 0.5, r * 0.02);
    ctx.lineTo(-r * 0.5, r * 0.02);
    ctx.closePath();
    ctx.fill();
    roundRectPath(ctx, -r * 0.34, r * 0.02, r * 0.68, r * 0.42, r * 0.08);
    ctx.fill();
  },
  lock: (ctx, r, ink) => {
    ctx.strokeStyle = ink;
    ctx.lineWidth = r * 0.14;
    ctx.beginPath();
    ctx.arc(0, -r * 0.12, r * 0.26, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = ink;
    roundRectPath(ctx, -r * 0.36, -r * 0.12, r * 0.72, r * 0.52, r * 0.12);
    ctx.fill();
  },
};

/** One baked button: `btn-<name>` normal, `btn-<name>-down` pressed. */
function bakeButton(scene: Phaser.Scene, name: string, size: number, m: Glass, ink: string): void {
  const pad = 14;
  const S = size + pad * 2;
  for (const state of ['', '-down'] as const) {
    const down = state === '-down';
    bake(scene, `btn-${name}${state}`, S, S, (ctx) => {
      const cx = S / 2;
      const cy = S / 2;
      const r = size / 2;
      if (!down) {
        withShadow(ctx, { blur: 12, dy: 5, alpha: 0.32 }, () => {
          ellipsePath(ctx, cx, cy, r, r);
          ctx.fillStyle = css(m.bottom, 1);
          ctx.fill();
        });
      }
      glassCircle(ctx, cx, cy, down ? r - 1 : r, down ? { ...m, top: mix(m.top, m.bottom, 0.5) } : m);
      if (down) {
        ellipsePath(ctx, cx, cy, r - 1, r - 1);
        innerShadow(ctx, 9, 0.4);
      }
      ctx.save();
      ctx.translate(cx, cy + (down ? 1 : 0));
      GLYPHS[name]!(ctx, r, ink);
      ctx.restore();
    });
  }
}

function bakeButtons(scene: Phaser.Scene): void {
  bakeButton(scene, 'play', ORB_PRIMARY, GLASS.accent, '#ffffff');
  bakeButton(scene, 'next', ORB_PRIMARY, GLASS.accent, '#ffffff');
  bakeButton(scene, 'pause', ORB_SECONDARY, GLASS.panelSolid, INK_ACCENT);
  bakeButton(scene, 'map', ORB_SECONDARY, GLASS.panelSolid, INK_ACCENT);
  bakeButton(scene, 'sound', ORB_SECONDARY, GLASS.panelSolid, INK_ACCENT);
  bakeButton(scene, 'muted', ORB_SECONDARY, GLASS.panelSolid, INK_ACCENT);
  bakeButton(scene, 'rotate', ORB_HANDLE, GLASS.panelSolid, INK_ACCENT);
  bakeButton(scene, 'remove', ORB_HANDLE, GLASS.danger, '#ffffff');
  bakeButton(scene, 'lock', ORB_SECONDARY, GLASS.panelSolid, '#7fa8a0');
  bakeButton(scene, 'home', ORB_SECONDARY, GLASS.panelSolid, INK_ACCENT);
}

// ---------------------------------------------------------------- misc

function bakeMisc(scene: Phaser.Scene): void {
  // A soft white spark for the success burst and the placement puff.
  bake(scene, 'spark', 40, 40, (ctx) => {
    const g = ctx.createRadialGradient(20, 20, 0, 20, 20, 20);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 40, 40);
  });

  // The trail dot — the ghost of a failed run (design doc §6c), drawn as a string of these
  // rather than a hard polyline so it reads as a path the acorn took, not a drawn line.
  bake(scene, 'trail-dot', 18, 18, (ctx) => {
    const g = ctx.createRadialGradient(9, 9, 0, 9, 9, 9);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.5, 'rgba(210,245,255,0.6)');
    g.addColorStop(1, 'rgba(190,235,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 18, 18);
  });
}
