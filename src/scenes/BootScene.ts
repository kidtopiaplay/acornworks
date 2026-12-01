import Phaser from 'phaser';
import { makeTextures } from '../render/textures';
import { bakeBackground } from '../render/background';
import { bakeHud, bakePanel, bakePill, bakeScrim } from '../render/hud';
import { GLASS } from '../render/palette';
import { bakeStationRing } from './MapScene';

/**
 * Bakes every texture in the game — objects, chrome and backdrop — then hands off to the
 * level map. Nothing is drawn procedurally per frame (design doc §9 ships zero asset files,
 * and the Aero look is expensive to draw but free to reuse), so this scene is where the
 * whole cost of the art lives.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    bakeBackground(this);
    makeTextures(this);
    bakeHud(this);
    bakeScrim(this);
    bakePanel(this, 'pause-panel', 508, 420);
    bakePanel(this, 'map-plaque', 420, 78, 39);
    bakePanel(this, 'menu-title', 508, 94, 47);
    bakePanel(this, 'how-panel', 920, 500, 34);
    bakePill(this, 'menu-pill-primary', 380, 78, GLASS.accent);
    bakePill(this, 'menu-pill', 320, 68);
    bakeStationRing(this);
    this.scene.start('Menu');
  }
}
