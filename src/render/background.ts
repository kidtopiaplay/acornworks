// The meadow backdrop (design doc §9), rebuilt 2026-08-14 as a full Frutiger Aero sky.
//
// What was here before: a two-stop gradient, a flat sun disc with a paler disc behind it,
// and two arcs. What is here now, from back to front —
//
//   sky        five-stop vertical gradient, deep aero cyan resolving to a warm horizon
//   god rays   additive blurred wedges fanning from the sun
//   flare      ghost discs walked along the sun→centre axis + an anamorphic streak
//   hills      three ridge bands, each hazed toward the sky by its distance
//   clouds     blurred cumulus, drifting
//   bubbles    the Aero sphere, rising and swaying
//   vignette   a corner falloff so the bright middle reads as lit rather than blown out
//
// The first four bake into ONE static texture at boot, so the backdrop costs a single draw.
// Only clouds, bubbles and the sun's breath move, and all three stop dead under reduced
// motion (design doc §D).

import Phaser from 'phaser';
import { bake, blurred, bubble, css, glow, mix, roundRectPath } from './aero';
import { CANVAS_H, CANVAS_W } from './layout';
import { CLOUD, FLARE, HILLS, SKY, SUN, TERRAIN } from './palette';

const SKY_KEY = 'bg-sky';
const SUN_PULSE_KEY = 'bg-sun-pulse';
const VIGNETTE_KEY = 'bg-vignette';
const CLOUD_KEYS = ['bg-cloud-0', 'bg-cloud-1', 'bg-cloud-2'] as const;
const BUBBLE_KEYS = ['bg-bubble-0', 'bg-bubble-1', 'bg-bubble-2'] as const;

/** A tiny deterministic LCG — the backdrop must look the same every boot. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** The ridge line of one hill band: a sum of two sines, so it undulates without repeating. */
function ridgeY(x: number, base: number, a1: number, f1: number, p1: number, a2: number, f2: number, p2: number): number {
  return base - a1 * Math.sin(x * f1 + p1) - a2 * Math.sin(x * f2 + p2);
}

// ---------------------------------------------------------------- baking

export function bakeBackground(scene: Phaser.Scene): void {
  bakeSky(scene);
  bakeSunPulse(scene);
  bakeVignette(scene);
  CLOUD_KEYS.forEach((key, i) => bakeCloud(scene, key, i));
  BUBBLE_KEYS.forEach((key, i) => bakeBubble(scene, key, 34 + i * 20));
}

function bakeSky(scene: Phaser.Scene): void {
  bake(scene, SKY_KEY, CANVAS_W, CANVAS_H, (ctx, w, h) => {
    // ---- gradient ----
    const g = ctx.createLinearGradient(0, 0, 0, h);
    for (const [stop, colour] of SKY) g.addColorStop(stop, css(colour, 1));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // ---- god rays: wedges from the sun, additive and soft ----
    blurred(ctx, 26, () => {
      ctx.globalCompositeOperation = 'screen';
      const rand = lcg(0xa20c);
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (0.52 + rand() * 0.62); // fanning down-left
        const spread = 0.014 + rand() * 0.03;
        const len = 900 + rand() * 520;
        ctx.beginPath();
        ctx.moveTo(SUN.x, SUN.y);
        ctx.lineTo(SUN.x + Math.cos(a - spread) * len, SUN.y + Math.sin(a - spread) * len);
        ctx.lineTo(SUN.x + Math.cos(a + spread) * len, SUN.y + Math.sin(a + spread) * len);
        ctx.closePath();
        ctx.fillStyle = css(SUN.halo, 0.05 + rand() * 0.055);
        ctx.fill();
      }
    });

    // ---- lens flare: ghosts along sun → screen centre ----
    const cx = w / 2;
    const cy = h / 2;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    FLARE.forEach((tint, i) => {
      const t = 0.55 + i * 0.42;
      const gx = SUN.x + (cx - SUN.x) * t;
      const gy = SUN.y + (cy - SUN.y) * t;
      const r = 16 + i * 13;
      const gg = ctx.createRadialGradient(gx, gy, r * 0.2, gx, gy, r);
      gg.addColorStop(0, css(tint, 0.16));
      gg.addColorStop(0.7, css(tint, 0.07));
      gg.addColorStop(1, css(tint, 0));
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(gx, gy, r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

    // ---- anamorphic streak through the sun ----
    blurred(ctx, 8, () => {
      ctx.globalCompositeOperation = 'screen';
      const s = ctx.createLinearGradient(SUN.x - 420, 0, SUN.x + 420, 0);
      s.addColorStop(0, css(SUN.halo, 0));
      s.addColorStop(0.5, css(SUN.core, 0.4));
      s.addColorStop(1, css(SUN.halo, 0));
      ctx.fillStyle = s;
      ctx.fillRect(SUN.x - 420, SUN.y - 5, 840, 10);
    });

    // ---- the sun itself ----
    glow(ctx, SUN.x, SUN.y, 230, SUN.glow, 0.55);
    glow(ctx, SUN.x, SUN.y, 118, SUN.halo, 0.9);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const core = ctx.createRadialGradient(SUN.x, SUN.y, 0, SUN.x, SUN.y, 52);
    core.addColorStop(0, css(SUN.core, 1));
    core.addColorStop(0.72, css(SUN.halo, 0.95));
    core.addColorStop(1, css(SUN.halo, 0));
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(SUN.x, SUN.y, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // ---- hills: far → near, each hazed toward the sky behind it ----
    const skyAtHorizon = SKY[SKY.length - 1]![1];
    const bands = [
      { base: 428, a1: 46, f1: 0.0037, p1: 0.6, a2: 17, f2: 0.0104, p2: 2.1 },
      { base: 486, a1: 38, f1: 0.0029, p1: 2.4, a2: 14, f2: 0.0089, p2: 0.4 },
      { base: 548, a1: 30, f1: 0.0024, p1: 4.1, a2: 11, f2: 0.0071, p2: 3.3 },
    ];
    HILLS.forEach((band, i) => {
      const b = bands[i]!;
      const fill = mix(band.fill, skyAtHorizon, band.haze);
      const lit = mix(fill, 0xffffff, 0.42);

      ctx.beginPath();
      ctx.moveTo(0, ridgeY(0, b.base, b.a1, b.f1, b.p1, b.a2, b.f2, b.p2));
      for (let x = 4; x <= w; x += 4) {
        ctx.lineTo(x, ridgeY(x, b.base, b.a1, b.f1, b.p1, b.a2, b.f2, b.p2));
      }
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();

      const body = ctx.createLinearGradient(0, b.base - 70, 0, h);
      body.addColorStop(0, css(lit, 1));
      body.addColorStop(0.35, css(fill, 1));
      body.addColorStop(1, css(mix(fill, 0x1d5c46, 0.3), 1));
      ctx.fillStyle = body;
      ctx.fill();

      // rim light on the crest — the sun is up-right, so the crest catches it
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, ridgeY(0, b.base, b.a1, b.f1, b.p1, b.a2, b.f2, b.p2));
      for (let x = 4; x <= w; x += 4) {
        ctx.lineTo(x, ridgeY(x, b.base, b.a1, b.f1, b.p1, b.a2, b.f2, b.p2));
      }
      ctx.lineWidth = 3;
      ctx.strokeStyle = css(mix(lit, 0xffffff, 0.5), 0.55 - i * 0.12);
      ctx.stroke();
      ctx.restore();
    });

    // ---- a wash of warm light across the meadow floor, so the bottom is not flat ----
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const floor = ctx.createRadialGradient(SUN.x - 180, 470, 60, SUN.x - 180, 470, 720);
    floor.addColorStop(0, css(TERRAIN.grass, 0.3));
    floor.addColorStop(1, css(TERRAIN.grass, 0));
    ctx.fillStyle = floor;
    ctx.fillRect(0, 380, w, h - 380);
    ctx.restore();
  });
}

function bakeSunPulse(scene: Phaser.Scene): void {
  const r = 200;
  bake(scene, SUN_PULSE_KEY, r * 2, r * 2, (ctx) => {
    glow(ctx, r, r, r, SUN.halo, 0.42);
  });
}

function bakeVignette(scene: Phaser.Scene): void {
  bake(scene, VIGNETTE_KEY, CANVAS_W, CANVAS_H, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.46, h * 0.32, w * 0.5, h * 0.46, h * 0.95);
    g.addColorStop(0, 'rgba(10,60,80,0)');
    g.addColorStop(0.72, 'rgba(10,60,80,0.07)');
    g.addColorStop(1, 'rgba(8,48,66,0.24)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function bakeCloud(scene: Phaser.Scene, key: string, index: number): void {
  const w = 460;
  const h = 200;
  bake(scene, key, w, h, (ctx) => {
    const rand = lcg(0x51a3 + index * 977);
    blurred(ctx, 14, () => {
      // A cumulus is a pile of lobes: bigger and higher toward the middle.
      const lobes = 7 + Math.floor(rand() * 3);
      for (let i = 0; i < lobes; i++) {
        const t = i / (lobes - 1);
        const x = 70 + t * (w - 140) + (rand() - 0.5) * 40;
        const lift = Math.sin(t * Math.PI);
        const r = 30 + lift * 46 + rand() * 14;
        const y = 128 - lift * 34;
        const g = ctx.createRadialGradient(x, y - r * 0.35, r * 0.15, x, y, r);
        g.addColorStop(0, css(CLOUD.body, 0.96));
        g.addColorStop(0.7, css(CLOUD.body, 0.72));
        g.addColorStop(1, css(CLOUD.shade, 0.24));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // a flatter, shaded underside so it has a base rather than floating lobes
      ctx.fillStyle = css(CLOUD.shade, 0.4);
      roundRectPath(ctx, 60, 118, w - 120, 28, 14);
      ctx.fill();
    });
  });
}

function bakeBubble(scene: Phaser.Scene, key: string, r: number): void {
  bake(scene, key, r * 2 + 4, r * 2 + 4, (ctx) => {
    bubble(ctx, r + 2, r + 2, r, 0xd8f4ff, 0.55);
  });
}

// ---------------------------------------------------------------- the live backdrop

export interface Meadow {
  /** Called from the scene's `update`. No-op under reduced motion. */
  step(deltaMs: number): void;
  destroy(): void;
}

interface Drifter {
  obj: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  sway: number;
  phase: number;
  baseX: number;
}

/**
 * Build the backdrop into `scene`. Everything sits at negative depth, so scene content added
 * afterwards draws above it without needing to set a depth of its own.
 */
export function drawMeadow(scene: Phaser.Scene): Meadow {
  const reducedMotion = scene.game.registry.get('reducedMotion') === true;

  scene.add.image(0, 0, SKY_KEY).setOrigin(0, 0).setDepth(-100).setScrollFactor(0);

  const pulse = scene.add
    .image(SUN.x, SUN.y, SUN_PULSE_KEY)
    .setDepth(-96)
    .setBlendMode(Phaser.BlendModes.SCREEN)
    .setAlpha(reducedMotion ? 0.5 : 0.42);
  if (!reducedMotion) {
    scene.tweens.add({
      targets: pulse,
      scale: 1.12,
      alpha: 0.62,
      duration: 4200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
  }

  const drifters: Drifter[] = [];
  const rand = lcg(0x7fd3);

  // clouds — high, slow, and slightly transparent so the sky reads through them
  for (let i = 0; i < 5; i++) {
    const key = CLOUD_KEYS[i % CLOUD_KEYS.length]!;
    const scale = 0.55 + rand() * 0.75;
    const y = 70 + rand() * 230;
    const img = scene.add
      .image(rand() * (CANVAS_W + 400) - 200, y, key)
      .setDepth(-94)
      .setScale(scale)
      .setAlpha(0.55 + rand() * 0.3);
    drifters.push({ obj: img, vx: (5 + rand() * 9) * scale, vy: 0, sway: 0, phase: 0, baseX: 0 });
  }

  // bubbles — the Aero sphere, rising through the frame and swaying as it goes
  for (let i = 0; i < 13; i++) {
    const key = BUBBLE_KEYS[i % BUBBLE_KEYS.length]!;
    const scale = 0.24 + rand() * 0.75;
    const img = scene.add
      .image(rand() * CANVAS_W, rand() * CANVAS_H, key)
      .setDepth(-90)
      .setScale(scale)
      .setAlpha(0.3 + rand() * 0.45);
    drifters.push({
      obj: img,
      vx: 0,
      vy: -(7 + rand() * 20) * scale,
      sway: 10 + rand() * 26,
      phase: rand() * Math.PI * 2,
      baseX: img.x,
    });
  }

  scene.add.image(0, 0, VIGNETTE_KEY).setOrigin(0, 0).setDepth(-80).setScrollFactor(0);

  let elapsed = 0;
  return {
    step(deltaMs: number): void {
      if (reducedMotion) return;
      elapsed += deltaMs / 1000;
      const dt = deltaMs / 1000;
      for (const d of drifters) {
        if (d.vx !== 0) {
          d.obj.x += d.vx * dt;
          if (d.obj.x > CANVAS_W + 260) d.obj.x = -260;
        }
        if (d.vy !== 0) {
          d.obj.y += d.vy * dt;
          if (d.obj.y < -80) {
            d.obj.y = CANVAS_H + 80;
            d.baseX = rand() * CANVAS_W;
          }
          d.obj.x = d.baseX + Math.sin(elapsed * 0.55 + d.phase) * d.sway;
        }
      }
    },
    destroy(): void {
      for (const d of drifters) d.obj.destroy();
    },
  };
}
