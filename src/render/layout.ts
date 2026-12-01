// Screen layout. The board keeps the sim's own coordinate space (0,0)–(1280,720) exactly,
// and the chrome lives OUTSIDE it: the canvas is grown rather than the field shrunk.
//
// Why: design doc §10 asks that "no part of the board is ever covered" by the shelf, and
// the levels make that impossible to honour from inside — terrain reaches y=700, six levels
// put their nest at y=626, and level 11's nest sits at x≈1235. The pre-2026-08-14 UI put ▶
// at (640, 664) and the shelf at (1240, 56), i.e. both squarely on top of playable board.
//
// Growing the canvas costs a little scale on a 16:9 window (1440×816 is aspect 1.765) and
// buys a HUD that can never occlude the acorn. The sim is untouched by this file — BOARD_W
// and BOARD_H are re-exported from sim/types, not redefined.

import { BOARD_W, BOARD_H } from '../sim/types';

export { BOARD_W, BOARD_H };

/**
 * The visible board is a little wider than the sim's board, and levels 10–12 are why: they
 * put the nest at x=1280 — dead on the board's right edge — so the sim's catch zone runs to
 * x=1340 and half the bowl has nowhere to be drawn. The pre-2026-08-14 build simply let it
 * hang off the canvas edge.
 *
 * Rather than move the nest (that is level data the validator has proved solvable), the view
 * carries a short apron past the sim's edge and the terrain is drawn across it, so a nest
 * against the wall sits on ground instead of in a void. Nothing is *placeable* out there —
 * `isPlacementValid` still stops at BOARD_W — it exists only so the goal is fully visible.
 */
export const VIEW_W = 1348;
export const VIEW_H = BOARD_H;

/** The parts dock, right of the board (design doc §10: "right of center"). */
export const RAIL_W = 160;
export const RAIL_X = VIEW_W;

/** The control bar, below the board. ▶ lives here, never on the field. */
export const HUD_H = 96;
export const HUD_Y = VIEW_H;

export const CANVAS_W = VIEW_W + RAIL_W;
export const CANVAS_H = VIEW_H + HUD_H;

/**
 * The type stack. Nunito is the site's face (global.css) but cannot be shipped: the game's
 * own `scripts/check-licenses.mjs` hard-fails on `.woff2`, and an `@import` from Google
 * Fonts is a network call the vendor gate greps for (design doc §12). So Nunito is asked
 * for — a machine that has it locally gets the site's exact face — and the fallbacks are
 * the roundest widely-installed faces there are.
 */
export const FONT = "'Nunito', 'Trebuchet MS', Verdana, system-ui, sans-serif";

/** Ink colours for text on glass, as CSS strings (Phaser text styles take strings). */
export const INK = {
  deep: '#1d4f45',
  body: '#2f6b5c',
  muted: '#4d7d72',
  onAccent: '#ffffff',
} as const;
