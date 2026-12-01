import Phaser from 'phaser';
import { CANVAS_W, CANVAS_H } from './render/layout';
import { BootScene } from './scenes/BootScene';
import { MapScene } from './scenes/MapScene';
import { MenuScene } from './scenes/MenuScene';
import { PlayScene } from './scenes/PlayScene';
import { detectLang, i18n } from './i18n';
import { SaveStore } from './systems/save';
import { audio } from './systems/audio';

i18n.setLang(detectLang());
document.documentElement.lang = i18n.lang;

function browserStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const save = new SaveStore(browserStorage());
audio.muted = save.progress.settings.muted;

const prefersReducedMotion =
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  // The canvas is bigger than the board: the chrome lives beside and below the play field
  // rather than on top of it (see render/layout.ts for why).
  width: CANVAS_W,
  height: CANVAS_H,
  backgroundColor: '#1e93d6',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [BootScene, MenuScene, MapScene, PlayScene],
});

game.registry.set('save', save);
game.registry.set('reducedMotion', save.progress.settings.reducedMotion || prefersReducedMotion);

/**
 * Put the canvas in the tab order, and start with it focused.
 *
 * Every scene in this game already reads the keyboard — MenuScene, MapScene and PlayScene
 * each own an `onKey`, and PlayScene can pick up, carry, turn and drop a part without a
 * pointer ever touching it. What was missing was the door. Phaser leaves the canvas at
 * `tabIndex === -1`, and the game ships inside an iframe on `/play/acornworks/`, so a
 * keyboard-only player Tabbing through that page had nothing inside the frame to land on
 * and no way to see that their keystrokes were going anywhere. The 2026-09-03 accessibility
 * audit read that as "cannot be started without a pointer", and from the outside it is.
 *
 * Three attributes, each doing one job:
 *   - `tabindex="0"` puts the canvas in the tab order, so Tab reaches the game.
 *   - `role="application"` tells a screen reader to hand keystrokes straight to the page.
 *     Without it, browse mode swallows the arrow keys the menu is navigated with.
 *   - `aria-label` gives that one element an accessible name; it is the only thing announced,
 *     because everything else here is pixels on a canvas.
 *
 * The initial `focus()` is what makes the game keyboard-startable with no Tab at all, and
 * `preventScroll` keeps it from yanking the embedding page around to do it. It cannot steal
 * focus from another tab — a document that is not focused cannot take focus — so the cost of
 * being wrong about wanting it is zero.
 */
game.events.once(Phaser.Core.Events.READY, () => {
  const canvas = game.canvas;
  canvas.setAttribute('tabindex', '0');
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', i18n.t('a11y.canvas'));
  canvas.focus({ preventScroll: true });
});

if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) {
  (window as unknown as { game: Phaser.Game }).game = game;
}
