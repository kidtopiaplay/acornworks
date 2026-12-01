// The palette (design doc §9): sunlit glass on a meadow, pushed to full Frutiger Aero.
//
// Rewritten 2026-08-14 from flat `fill / edge / light` triples to *materials*. A flat colour
// cannot describe glass: the look needs at minimum a body gradient, a rim, and a bounce
// light, because that is what a translucent object actually does to light. Every surface in
// the game is now one `Glass` record fed to `aero.glassRect` (or its round sibling), which
// is why they read as the same substance.
//
// Parts stay distinguished by SHAPE before hue (design doc §D): the ramp is a long slab, the
// spring a coil, the fan a caged rotor, the seesaw a plank on a pivot, the pad a grooved
// tile. Colour is confirmation, never the message.

import type { Glass } from './aero';
import type { PartKind } from '../sim/types';

/** Sky gradient stops, top → horizon. Deep aero cyan resolving to a warm meadow haze. */
export const SKY: Array<[number, number]> = [
  [0.0, 0x1e93d6],
  [0.28, 0x52b8e6],
  [0.55, 0x8fd9ef],
  [0.78, 0xc4eef0],
  [1.0, 0xeafaf0],
];

export const SUN = {
  x: 1076,
  y: 104,
  core: 0xfffdf2,
  halo: 0xffeeae,
  glow: 0xffd873,
} as const;

/** Lens-flare ghost tints, walked along the sun→centre axis. */
export const FLARE = [0x8fe6d0, 0xc9a8f0, 0xffd0a0, 0x9fd0ff] as const;

export const CLOUD = { body: 0xffffff, shade: 0xd6ecf6 } as const;

/** Parallax hill bands, far → near. `haze` is how much sky is mixed in (aerial perspective). */
export const HILLS = [
  { fill: 0x9fd9c8, haze: 0.3 },
  { fill: 0x86ceac, haze: 0.15 },
  { fill: 0x6ec48c, haze: 0.04 },
] as const;

/** The playable ground. Its top edge is lit grass; its body is earth under glass. */
export const TERRAIN = {
  grass: 0x8fe09b,
  grassDeep: 0x479c5f,
  bodyTop: 0x63bf7c,
  bodyBottom: 0x2f7d52,
  rim: 0x276845,
} as const;

export const NEST = {
  top: 0xf2cf96,
  bottom: 0xc08a48,
  rim: 0x96682f,
  hollow: 0x8d5d28,
  glow: 0xffe9b8,
} as const;

export const ACORN = {
  top: 0xc48c4a,
  bottom: 0x74441c,
  rim: 0x5a3517,
  cap: 0x5a3517,
  capTop: 0x8a5a2e,
} as const;

/** The bloom's petals — several hues so a burst is a bouquet, not a stamp. */
export const PETALS = [0xff8fb3, 0xffc2d8, 0xffd9f0, 0xff9ed6] as const;

/** UI chrome: the glass the HUD, dock, buttons and panels are all cut from. */
export const GLASS = {
  panel: { top: 0xffffff, bottom: 0xd4eef5, rim: 0xffffff, bounce: 0xbfe8f2, alpha: 0.5 } as Glass,
  panelSolid: { top: 0xffffff, bottom: 0xe4f5f8, rim: 0xffffff, bounce: 0xcfeef6, alpha: 0.88 } as Glass,
  tile: { top: 0xffffff, bottom: 0xc9e9f2, rim: 0xffffff, bounce: 0xb6e2ee, alpha: 0.42 } as Glass,
  accent: { top: 0x8fe8d8, bottom: 0x18a693, rim: 0x0d7f70, bounce: 0xd4fbf3, alpha: 0.95 } as Glass,
  danger: { top: 0xffc0ac, bottom: 0xf05a34, rim: 0xc23a18, bounce: 0xffe0d4, alpha: 0.95 } as Glass,
} as const;

export const ACCENT = 0x18a693;
export const ACCENT_DEEP = 0x0d6f62;
export const DANGER = 0xf05a34;

export const PART_MATERIAL: Record<PartKind, Glass> = {
  ramp: { top: 0xffd9a0, bottom: 0xff9f2e, rim: 0xd77c1a, bounce: 0xfff0cc, alpha: 0.74 },
  spring: { top: 0xbdf3fb, bottom: 0x21b6cf, rim: 0x1189a3, bounce: 0xe4fbff, alpha: 0.74 },
  fan: { top: 0xffc0ac, bottom: 0xff6a45, rim: 0xd6431f, bounce: 0xffe0d4, alpha: 0.68 },
  seesaw: { top: 0xd9c4f8, bottom: 0x8a53d6, rim: 0x5f2fa8, bounce: 0xeee2ff, alpha: 0.74 },
  'speed-pad': { top: 0xfff0b0, bottom: 0xffc21f, rim: 0xd19a10, bounce: 0xfff8d8, alpha: 0.74 },
};

/** Wind zones — moving air, drawn as the palest glass in the game. */
export const WIND = { fill: 0xcdf1fb, rim: 0x7cc4d4, arrow: 0x58aec4 } as const;
