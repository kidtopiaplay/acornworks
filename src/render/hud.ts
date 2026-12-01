// The chrome: the control bar under the board and the parts dock beside it.
//
// New 2026-08-14. Before this the game had no chrome at all — ▶ floated on the terrain at
// (640, 664), the shelf was two 64 px cards in the top-right corner of the sky, and pause,
// mute and back-to-map were keyboard-only, which on a tablet means they did not exist. A
// six-year-old could not leave a level without closing the tab.
//
// Everything here lives OUTSIDE the board rectangle (see layout.ts), so no control ever
// covers a part, the acorn or the nest — design doc §10, honoured literally.
//
// The bar stays wordless (design doc §11): position in the game is a strip of pips, not
// "Level 7", so a kid who reads nothing still knows where they are.

import Phaser from 'phaser';
import { bake, css, ellipsePath, glassRect, glow, innerShadow, mix, roundRectPath, withShadow } from './aero';
import { CANVAS_H, CANVAS_W, HUD_Y, RAIL_X, VIEW_H, VIEW_W } from './layout';
import { ACCENT, GLASS } from './palette';

export const BAR = { x: 16, y: HUD_Y + 4, w: VIEW_W - 32, h: 80, r: 26 } as const;
export const BAR_MID = BAR.y + BAR.h / 2;

export const TILE = 112;
/** The tile texture is drawn with 12 px of bleed on every side for its glow and shadow. */
export const TILE_TEX = TILE + 24;
export const TILE_PAD = 22;
export const TILE_GAP = TILE + 14;
export const DOCK = { x: RAIL_X + 12, y: 18, w: TILE + TILE_PAD * 2, r: 30 } as const;
export const TILE_X = DOCK.x + DOCK.w / 2;
/** Centre of the first tile. */
export const TILE_TOP = DOCK.y + TILE_PAD;

/** The dock is sized to what it holds — an empty column of glass is not a design. */
export function dockHeight(slots: number): number {
  return TILE_PAD * 2 + Math.max(1, slots) * TILE + Math.max(0, slots - 1) * 14;
}

export function bakeHud(scene: Phaser.Scene): void {
  bake(scene, 'hud-bar', BAR.w + 40, BAR.h + 40, (ctx) => {
    withShadow(ctx, { blur: 22, dy: 8, alpha: 0.34 }, () => {
      roundRectPath(ctx, 20, 20, BAR.w, BAR.h, BAR.r);
      ctx.fillStyle = 'rgba(120,190,200,0.9)';
      ctx.fill();
    });
    glassRect(ctx, 20, 20, BAR.w, BAR.h, BAR.r, GLASS.panel);
  });

  // One dock texture per possible slot count (a level offers at most five kinds).
  for (let n = 1; n <= 5; n++) {
    const h = dockHeight(n);
    bake(scene, `hud-dock-${n}`, DOCK.w + 40, h + 40, (ctx) => {
      withShadow(ctx, { blur: 22, dy: 8, alpha: 0.34 }, () => {
        roundRectPath(ctx, 20, 20, DOCK.w, h, DOCK.r);
        ctx.fillStyle = 'rgba(120,190,200,0.9)';
        ctx.fill();
      });
      glassRect(ctx, 20, 20, DOCK.w, h, DOCK.r, GLASS.panel);
    });
  }

  // A dock tile: the well a part sits in. Empty and filled are the same well — the filled
  // one just has a part drawn on top — so a used-up slot still reads as "a thing goes here".
  bake(scene, 'hud-tile', TILE_TEX, TILE_TEX, (ctx) => {
    roundRectPath(ctx, 12, 12, TILE, TILE, 24);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fill();
    roundRectPath(ctx, 12, 12, TILE, TILE, 24);
    innerShadow(ctx, 10, 0.22);
    roundRectPath(ctx, 12, 12, TILE, TILE, 24);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.stroke();
  });

  bake(scene, 'hud-tile-hot', TILE_TEX, TILE_TEX, (ctx) => {
    glow(ctx, TILE_TEX / 2, TILE_TEX / 2, TILE * 0.62, 0xffffff, 0.55);
    glassRect(ctx, 12, 12, TILE, TILE, 24, GLASS.tile);
    roundRectPath(ctx, 12, 12, TILE, TILE, 24);
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.stroke();
  });

  // Count badge for a dock slot holding more than one of a part.
  bake(scene, 'hud-badge', 44, 44, (ctx) => {
    withShadow(ctx, { blur: 8, dy: 3, alpha: 0.35 }, () => {
      ellipsePath(ctx, 22, 22, 16, 16);
      ctx.fillStyle = css(ACCENT, 1);
      ctx.fill();
    });
    ellipsePath(ctx, 22, 22, 16, 16);
    const g = ctx.createLinearGradient(0, 6, 0, 38);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.5, css(ACCENT, 1));
    g.addColorStop(1, css(ACCENT, 1));
    ctx.fillStyle = g;
    ctx.fill();
    ellipsePath(ctx, 22, 22, 15, 15);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.stroke();
  });

  bakePips(scene);
  bakeBoardFrame(scene);
  bakeValidity(scene);
  bakeSwitches(scene);
  bakeRows(scene);
}

/** The pause menu's toggles. A switch says its state by position, not only by colour. */
function bakeSwitches(scene: Phaser.Scene): void {
  const W = 76;
  const H = 40;
  for (const on of [true, false]) {
    bake(scene, on ? 'switch-on' : 'switch-off', W + 16, H + 16, (ctx) => {
      const x = 8;
      const y = 8;
      roundRectPath(ctx, x, y, W, H, H / 2);
      ctx.fillStyle = on ? css(ACCENT, 0.95) : 'rgba(120,150,150,0.42)';
      ctx.fill();
      roundRectPath(ctx, x, y, W, H, H / 2);
      innerShadow(ctx, 8, 0.3);
      roundRectPath(ctx, x, y, W, H, H / 2);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.stroke();

      const kx = on ? x + W - H / 2 : x + H / 2;
      withShadow(ctx, { blur: 7, dy: 3, alpha: 0.35 }, () => {
        ellipsePath(ctx, kx, y + H / 2, H / 2 - 4, H / 2 - 4);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      });
      const g = ctx.createLinearGradient(0, y + 4, 0, y + H - 4);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#dceef2');
      ellipsePath(ctx, kx, y + H / 2, H / 2 - 4, H / 2 - 4);
      ctx.fillStyle = g;
      ctx.fill();
    });
  }
}

export const ROW = { w: 380, h: 56 } as const;

/**
 * Menu rows. Every row carries a resting plate as well as a selected one — a row that is
 * invisible until hovered is not a button on a touchscreen, where there is no hover.
 */
function bakeRows(scene: Phaser.Scene): void {
  const { w: W, h: H } = ROW;
  bake(scene, 'row-idle', W, H, (ctx) => {
    roundRectPath(ctx, 0, 0, W, H, H / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fill();
    roundRectPath(ctx, 0, 0, W, H, H / 2);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = css(ACCENT, 0.28);
    ctx.stroke();
  });
  bake(scene, 'row-hot', W, H, (ctx) => {
    glassRect(ctx, 0, 0, W, H, H / 2, GLASS.accent);
  });
}

/** Progress pips — where you are in the 15, without a number. */
function bakePips(scene: Phaser.Scene): void {
  bake(scene, 'pip', 24, 24, (ctx) => {
    ellipsePath(ctx, 12, 12, 6, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fill();
    ellipsePath(ctx, 12, 12, 6, 6);
    ctx.lineWidth = 2;
    ctx.strokeStyle = css(0x2f6b5c, 0.4);
    ctx.stroke();
  });

  bake(scene, 'pip-done', 24, 24, (ctx) => {
    ellipsePath(ctx, 12, 12, 7, 7);
    const g = ctx.createLinearGradient(0, 5, 0, 19);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, css(mix(ACCENT, 0xffffff, 0.25), 1));
    g.addColorStop(1, css(ACCENT, 1));
    ctx.fillStyle = g;
    ctx.fill();
    ellipsePath(ctx, 12, 12, 7, 7);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.stroke();
  });

  bake(scene, 'pip-here', 34, 34, (ctx) => {
    glow(ctx, 17, 17, 15, 0xffd54f, 0.9);
    ellipsePath(ctx, 17, 17, 10, 10);
    const g = ctx.createLinearGradient(0, 7, 0, 27);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, css(0xf5a623, 1));
    ctx.fillStyle = g;
    ctx.fill();
    ellipsePath(ctx, 17, 17, 10, 10);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.stroke();
  });
}

/**
 * The board reads as a window onto the meadow: a bright rim all round and a soft inner
 * darkening at the edges. Without it the play field and the chrome's backdrop are the same
 * continuous sky and the eye has nothing telling it where the game is.
 */
function bakeBoardFrame(scene: Phaser.Scene): void {
  bake(scene, 'board-frame', VIEW_W, VIEW_H, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(8,60,80,0)');
    g.addColorStop(1, 'rgba(8,60,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // inner edge shading, drawn as four gradients so the middle stays perfectly clear
    const edge = 26;
    const sides: Array<[number, number, number, number, [number, number, number, number]]> = [
      [0, 0, w, edge, [0, 0, 0, edge]],
      [0, h - edge, w, edge, [0, h, 0, h - edge]],
      [0, 0, edge, h, [0, 0, edge, 0]],
      [w - edge, 0, edge, h, [w, 0, w - edge, 0]],
    ];
    for (const [x, y, sw, sh, [gx0, gy0, gx1, gy1]] of sides) {
      const sg = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
      sg.addColorStop(0, 'rgba(6,54,74,0.28)');
      sg.addColorStop(1, 'rgba(6,54,74,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(x, y, sw, sh);
    }

    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.strokeRect(5, 5, w - 10, h - 10);
  });
}

/**
 * The drag feedback ring. The old renderer drew a bare red circle on an invalid drop and
 * nothing at all on a valid one — so "yes" and "no" were signalled by absence and presence
 * of one colour, which is exactly the failure mode design doc §D says to avoid.
 */
function bakeValidity(scene: Phaser.Scene): void {
  for (const [key, colour, ok] of [
    ['drop-ok', 0x36e0a0, true],
    ['drop-no', 0xff5a4a, false],
  ] as const) {
    bake(scene, key, 160, 160, (ctx) => {
      glow(ctx, 80, 80, 70, colour, 0.55);
      ellipsePath(ctx, 80, 80, 52, 52);
      ctx.lineWidth = 5;
      ctx.strokeStyle = css(colour, 0.95);
      ctx.setLineDash(ok ? [] : [12, 9]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.stroke();
      // shape, not just hue: a tick for yes, a bar for no
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      if (ok) {
        ctx.moveTo(60, 82);
        ctx.lineTo(74, 96);
        ctx.lineTo(102, 64);
      } else {
        ctx.moveTo(60, 60);
        ctx.lineTo(100, 100);
        ctx.moveTo(100, 60);
        ctx.lineTo(60, 100);
      }
      ctx.stroke();
    });
  }
}

// ---------------------------------------------------------------- buttons

export interface Button {
  image: Phaser.GameObjects.Image;
  setIcon(name: string): void;
  setEnabled(on: boolean): void;
  destroy(): void;
}

/**
 * A baked glass orb wired for press feedback. The down state is a second baked texture
 * rather than a tint or a scale, so the button visibly sinks — the highlight moves, which is
 * the thing that makes a glass control feel physical.
 */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  name: string,
  onPress: () => void,
  /**
   * Optional veto, checked at press time. Exists because a release that ENDS A DRAG is not a
   * button click: dropping a part on ▶ used to fire it, which called run(), which put the
   * level in 'running' — and beginDrag/selectPart/beginMove all require 'build', so a single
   * clumsy drop killed every later interaction in the level. Phaser dispatches a game
   * object's up handler before the scene-wide one, so the scene's drag state is still open
   * here and the guard can see it.
   */
  guard?: () => boolean,
): Button {
  let icon = name;
  let enabled = true;
  const image = scene.add.image(x, y, `btn-${icon}`).setDepth(60);
  image.setInteractive({ useHandCursor: true });

  const up = (): void => {
    image.setTexture(`btn-${icon}`);
    image.setScale(1);
  };
  image.on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, event: Phaser.Types.Input.EventData) => {
    event?.stopPropagation?.();
    if (!enabled) return;
    image.setTexture(`btn-${icon}-down`);
  });
  // NO stopPropagation on the up event, deliberately.
  //
  // Phaser's InputPlugin.processUpEvents gates the scene-wide POINTER_UP behind
  // `!_eventData.cancelled`, and stopPropagation() is what sets `cancelled`. PlayScene ends a
  // part-drag from that scene-wide event, so a button that cancelled it meant: release a
  // dragged part over ▶ (or pause/mute/map) and the drag never ended — `this.drag` stayed set,
  // and `beginDrag` early-returns while it is, so every later drag in the level was dead too.
  //
  // Down still cancels: nothing else needs the press, and it keeps a press on a button from
  // also reaching the board underneath.
  image.on('pointerup', () => {
    up();
    if (enabled && (guard?.() ?? true)) onPress();
  });
  image.on('pointerout', up);
  image.on('pointerover', () => {
    if (enabled) image.setScale(1.06);
  });

  return {
    image,
    setIcon(next: string): void {
      icon = next;
      up();
    },
    setEnabled(on: boolean): void {
      enabled = on;
      image.setAlpha(on ? 1 : 0.4);
    },
    destroy(): void {
      image.destroy();
    },
  };
}

/**
 * A labelled glass pill, in resting and pressed states (`<key>` and `<key>-down`). The menu's
 * buttons are wide rather than round, so they cannot reuse the orb textures — but they are
 * the same material, cut to a different silhouette.
 *
 * The label is NOT baked in: it is a Text object placed over the pill by the caller, because
 * a baked label would be frozen in one language and this game ships two (design doc §11).
 */
export function bakePill(scene: Phaser.Scene, key: string, w: number, h: number, glass = GLASS.panelSolid): void {
  const pad = 20;
  for (const state of ['', '-down'] as const) {
    const down = state === '-down';
    bake(scene, `${key}${state}`, w + pad * 2, h + pad * 2, (ctx) => {
      if (!down) {
        withShadow(ctx, { blur: 16, dy: 6, alpha: 0.34 }, () => {
          roundRectPath(ctx, pad, pad, w, h, h / 2);
          ctx.fillStyle = css(glass.bottom, 1);
          ctx.fill();
        });
      }
      glassRect(ctx, pad, pad + (down ? 2 : 0), w, h, h / 2, down ? { ...glass, top: mix(glass.top, glass.bottom, 0.45) } : glass);
      if (down) {
        roundRectPath(ctx, pad, pad + 2, w, h, h / 2);
        innerShadow(ctx, 10, 0.35);
      }
    });
  }
}

/** Bake a one-off glass panel texture (pause card, map plaque, …). */
export function bakePanel(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  r = 28,
  glass = GLASS.panelSolid,
): void {
  bake(scene, key, w + 48, h + 48, (ctx) => {
    withShadow(ctx, { blur: 28, dy: 12, alpha: 0.4 }, () => {
      roundRectPath(ctx, 24, 24, w, h, r);
      ctx.fillStyle = 'rgba(90,160,175,0.9)';
      ctx.fill();
    });
    glassRect(ctx, 24, 24, w, h, r, glass);
  });
}

/** A translucent full-canvas scrim for modal states. */
export function bakeScrim(scene: Phaser.Scene): void {
  bake(scene, 'scrim', CANVAS_W, CANVAS_H, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.15, w / 2, h / 2, h);
    g.addColorStop(0, 'rgba(10,52,66,0.34)');
    g.addColorStop(1, 'rgba(6,38,52,0.62)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}
