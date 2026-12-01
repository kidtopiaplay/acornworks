// The Frutiger Aero drawing toolkit.
//
// Everything here is Canvas2D, not Phaser `Graphics`, and that is the whole point. Phaser's
// Graphics API can fill and stroke — it cannot do a multi-stop radial gradient, a gaussian
// blur, or a `screen` composite, and those three are the entire vocabulary of the aesthetic:
// gloss is a gradient, glow is a blur, and light adds rather than covers. The old renderer
// was flat because it was drawn with the wrong instrument, not because it was drawn badly.
//
// Cost is paid once. Every helper here runs at boot into a baked texture (`bake()`), so the
// per-frame work stays what it was: move and rotate sprites. Nothing here is called from
// `update`.
//
// Still zero asset files (design doc §9, enforced by scripts/check-licenses.mjs) — a canvas
// is code, and none of this ships a byte of image data.

import Phaser from 'phaser';

export type Ctx = CanvasRenderingContext2D;

/** Canvas filter support, probed once. Safari < 18 has no `ctx.filter`. */
let filterOk: boolean | null = null;
export function supportsFilter(): boolean {
  if (filterOk === null) {
    try {
      const c = document.createElement('canvas').getContext('2d');
      if (!c) {
        filterOk = false;
      } else {
        c.filter = 'blur(2px)';
        filterOk = c.filter === 'blur(2px)';
      }
    } catch {
      filterOk = false;
    }
  }
  return filterOk;
}

/**
 * Draw into a named Phaser texture. Re-baking the same key redraws in place rather than
 * throwing, which matters because Phaser keeps the texture manager across `scene.restart`
 * and BootScene is not the only thing that bakes.
 */
export function bake(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (ctx: Ctx, w: number, h: number) => void,
): void {
  let tex = scene.textures.get(key) as Phaser.Textures.CanvasTexture | undefined;
  if (!tex || tex.key === '__MISSING') {
    tex = scene.textures.createCanvas(key, w, h) ?? undefined;
  }
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  draw(ctx, w, h);
  ctx.restore();
  tex.refresh();
}

// ---------------------------------------------------------------- colour

/** `0xrrggbb` + alpha → a css `rgba()` string. Canvas2D speaks strings, Phaser speaks ints. */
export function css(hex: number, alpha = 1): string {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Blend two `0xrrggbb` colours. `t=0` → a, `t=1` → b. Used for atmospheric haze. */
export function mix(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

// ---------------------------------------------------------------- paths

export function roundRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

export function ellipsePath(ctx: Ctx, cx: number, cy: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.closePath();
}

// ---------------------------------------------------------------- light

/**
 * A soft radial glow, composited additively so it brightens what is under it instead of
 * whitening it. This is the difference between "a glow" and "a pale circle" — the old sun
 * was the second thing.
 */
export function glow(ctx: Ctx, cx: number, cy: number, r: number, colour: number, alpha = 0.9): void {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, css(colour, alpha));
  g.addColorStop(0.45, css(colour, alpha * 0.35));
  g.addColorStop(1, css(colour, 0));
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
}

/**
 * The gloss streak across the top of a glass body: an elliptical white highlight, hard at
 * the top and fading before it reaches the middle. Clipped by the caller's current path.
 */
export function specular(ctx: Ctx, x: number, y: number, w: number, h: number, strength = 0.75): void {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, `rgba(255,255,255,${strength})`);
  g.addColorStop(0.55, `rgba(255,255,255,${strength * 0.22})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.save();
  ctx.fillStyle = g;
  ellipsePath(ctx, x + w / 2, y + h * 0.55, w / 2, h / 2);
  ctx.fill();
  ctx.restore();
}

/** A rim light along the inside of the current path — the "wet edge" that sells glass. */
export function innerRim(ctx: Ctx, colour: number, width = 2, alpha = 0.8): void {
  ctx.save();
  ctx.clip();
  ctx.lineWidth = width * 2;
  ctx.strokeStyle = css(colour, alpha);
  ctx.stroke();
  ctx.restore();
}

/** A shadow cast *inside* the current path, from the top. Gives a hollow its depth. */
export function innerShadow(ctx: Ctx, depth: number, alpha = 0.35, from: 'top' | 'bottom' = 'top'): void {
  ctx.save();
  ctx.clip();
  ctx.shadowColor = `rgba(0,40,30,${alpha})`;
  ctx.shadowBlur = depth;
  ctx.shadowOffsetY = from === 'top' ? depth * 0.7 : -depth * 0.7;
  ctx.lineWidth = depth;
  ctx.strokeStyle = 'rgba(0,0,0,1)';
  ctx.stroke();
  ctx.restore();
}

/** Run `draw` with a soft drop shadow under it. */
export function withShadow(
  ctx: Ctx,
  opts: { blur: number; dy?: number; alpha?: number; colour?: string },
  draw: () => void,
): void {
  ctx.save();
  ctx.shadowColor = opts.colour ?? `rgba(12,50,42,${opts.alpha ?? 0.3})`;
  ctx.shadowBlur = opts.blur;
  ctx.shadowOffsetY = opts.dy ?? opts.blur * 0.4;
  draw();
  ctx.restore();
}

/** Run `draw` blurred. Degrades to an unblurred draw where `ctx.filter` is missing. */
export function blurred(ctx: Ctx, px: number, draw: () => void): void {
  ctx.save();
  if (supportsFilter()) ctx.filter = `blur(${px}px)`;
  draw();
  ctx.restore();
}

// ---------------------------------------------------------------- materials

export interface Glass {
  /** Top of the body gradient. */
  top: number;
  /** Bottom of the body gradient — usually the saturated end. */
  bottom: number;
  /** The outline / rim. */
  rim: number;
  /** Bounce light picked up along the lower edge. */
  bounce: number;
  /** Body opacity. Aero glass is translucent, never solid. */
  alpha: number;
}

/**
 * The canonical glass slab: translucent gradient body, a bright rim, a bounce light along
 * the bottom edge, and a specular streak across the top third. Every part, tile, bar and
 * button in the game is this function with different numbers, which is what makes them read
 * as one material.
 */
export function glassRect(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  m: Glass,
): void {
  const body = ctx.createLinearGradient(0, y, 0, y + h);
  body.addColorStop(0, css(m.top, m.alpha));
  body.addColorStop(0.5, css(mix(m.top, m.bottom, 0.55), m.alpha * 0.92));
  body.addColorStop(1, css(m.bottom, m.alpha));

  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = body;
  ctx.fill();

  // bounce light along the lower inside edge
  ctx.save();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.clip();
  const bounce = ctx.createLinearGradient(0, y + h * 0.55, 0, y + h);
  bounce.addColorStop(0, css(m.bounce, 0));
  bounce.addColorStop(1, css(m.bounce, 0.55));
  ctx.fillStyle = bounce;
  ctx.fillRect(x, y + h * 0.55, w, h * 0.45);
  ctx.restore();

  // Gloss. The highlight is CAPPED rather than scaled to the surface: at `h * 0.5` a large
  // panel grew a 270 px white ellipse that washed out everything written on it, while the
  // same formula is exactly right on a 78 px pill. Small glass stays glossy, big glass just
  // catches the light along its top edge.
  ctx.save();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.clip();
  specular(ctx, x + w * 0.04, y + 1, w * 0.92, Math.min(h * 0.5, 80), 0.7);
  ctx.restore();

  // rim: a bright outer stroke plus a hairline of white at the very top
  roundRectPath(ctx, x, y, w, h, r);
  ctx.lineWidth = 2;
  ctx.strokeStyle = css(m.rim, 0.95);
  ctx.stroke();

  ctx.save();
  roundRectPath(ctx, x + 1.5, y + 1.5, w - 3, h - 3, Math.max(0, r - 1.5));
  ctx.clip();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.stroke();
  ctx.restore();
}

/**
 * The round sibling of `glassRect` — every button in the game is one of these. Same four
 * ingredients (body gradient, bounce, gloss cap, rim) so a button and a part are visibly the
 * same substance; only the silhouette differs.
 */
export function glassCircle(ctx: Ctx, cx: number, cy: number, r: number, m: Glass): void {
  const body = ctx.createLinearGradient(0, cy - r, 0, cy + r);
  body.addColorStop(0, css(m.top, m.alpha));
  body.addColorStop(0.52, css(mix(m.top, m.bottom, 0.6), m.alpha * 0.94));
  body.addColorStop(1, css(m.bottom, m.alpha));

  ellipsePath(ctx, cx, cy, r, r);
  ctx.fillStyle = body;
  ctx.fill();

  // bounce light off the surface the button sits on
  ctx.save();
  ellipsePath(ctx, cx, cy, r, r);
  ctx.clip();
  const b = ctx.createRadialGradient(cx, cy + r * 0.75, 0, cx, cy + r * 0.75, r * 0.9);
  b.addColorStop(0, css(m.bounce, 0.6));
  b.addColorStop(1, css(m.bounce, 0));
  ctx.fillStyle = b;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();

  // the gloss cap: the top half, brightest at the very top, cut off hard in the middle
  ctx.save();
  ellipsePath(ctx, cx, cy, r, r);
  ctx.clip();
  const cap = ctx.createLinearGradient(0, cy - r, 0, cy + r * 0.05);
  cap.addColorStop(0, 'rgba(255,255,255,0.9)');
  cap.addColorStop(1, 'rgba(255,255,255,0.06)');
  ctx.fillStyle = cap;
  ellipsePath(ctx, cx, cy - r * 0.24, r * 0.86, r * 0.68);
  ctx.fill();
  ctx.restore();

  // rim: bright outside, white hairline inside
  ellipsePath(ctx, cx, cy, r - 1, r - 1);
  ctx.lineWidth = 2;
  ctx.strokeStyle = css(m.rim, 0.9);
  ctx.stroke();
  ellipsePath(ctx, cx, cy, r - 2.6, r - 2.6);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.stroke();
}

/**
 * An Aero bubble: the sphere that made the era. Refractive body, a bright specular cap
 * top-left, a thin bright rim all round with a hot spot bottom-right where light wraps, and
 * a faint horizon line through the middle where the sky refracts.
 */
export function bubble(ctx: Ctx, cx: number, cy: number, r: number, tint = 0xdff6ff, alpha = 0.5): void {
  ctx.save();

  const body = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.05, cx, cy, r);
  body.addColorStop(0, css(0xffffff, alpha * 0.75));
  body.addColorStop(0.55, css(tint, alpha * 0.22));
  body.addColorStop(0.88, css(tint, alpha * 0.42));
  body.addColorStop(1, css(0xffffff, alpha * 0.1));
  ellipsePath(ctx, cx, cy, r, r);
  ctx.fillStyle = body;
  ctx.fill();

  // rim
  ellipsePath(ctx, cx, cy, r - 0.8, r - 0.8);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = css(0xffffff, alpha * 0.85);
  ctx.stroke();

  // light wrapping the far side
  ctx.save();
  ellipsePath(ctx, cx, cy, r, r);
  ctx.clip();
  const wrap = ctx.createRadialGradient(cx + r * 0.45, cy + r * 0.5, 0, cx + r * 0.45, cy + r * 0.5, r * 0.7);
  wrap.addColorStop(0, css(0xffffff, alpha * 0.55));
  wrap.addColorStop(1, css(0xffffff, 0));
  ctx.fillStyle = wrap;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();

  // specular cap
  ctx.save();
  ellipsePath(ctx, cx, cy, r, r);
  ctx.clip();
  const cap = ctx.createRadialGradient(cx - r * 0.34, cy - r * 0.4, 0, cx - r * 0.34, cy - r * 0.4, r * 0.5);
  cap.addColorStop(0, `rgba(255,255,255,${alpha * 1.6})`);
  cap.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = cap;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();

  ctx.restore();
}
