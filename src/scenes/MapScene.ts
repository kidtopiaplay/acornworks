import Phaser from 'phaser';
import { bake, css, ellipsePath, mix, withShadow } from '../render/aero';
import { drawMeadow, type Meadow } from '../render/background';
import { makeButton, type Button } from '../render/hud';
import { CANVAS_H, CANVAS_W, FONT, INK } from '../render/layout';
import { ACCENT, PETALS } from '../render/palette';
import { t } from '../i18n';
import { levelFor, LEVEL_COUNT } from '../sim/levels';
import type { SaveStore } from '../systems/save';
import { audio } from '../systems/audio';

const PATH_KEY = 'map-path';

/**
 * The level map (design doc §5), rebuilt 2026-08-14 as a trail through the meadow.
 *
 * It used to be fifteen identical bowls in a straight line at y=560 with the title floating
 * above them — technically the "single row of nests" the design asked for, and readable as
 * nothing in particular. A row cannot show that you have come from somewhere and are going
 * somewhere; a path can, and it costs no words to do it (design doc §11 — the map still has
 * exactly one string on it).
 *
 * The nests themselves keep their meaning: dim and locked ahead of you, blooming behind you,
 * ringed where you are.
 */
export class MapScene extends Phaser.Scene {
  private selected = 0;
  private maxOpen = 1;
  private stations: Array<{ x: number; y: number }> = [];
  private rings: Phaser.GameObjects.Image[] = [];
  private store!: SaveStore;
  private meadow!: Meadow;
  private soundBtn!: Button;

  constructor() {
    super('Map');
  }

  /** The trail: a snake across the meadow, sampled at the fifteen level positions. */
  private stationAt(id: number): { x: number; y: number } {
    const t01 = (id - 1) / (LEVEL_COUNT - 1);
    return {
      x: 112 + t01 * (CANVAS_W - 270),
      y: 474 + Math.sin(t01 * Math.PI * 2.55 + 0.5) * 172,
    };
  }

  /**
   * The trail as a dense polyline. The baked path curves *through* the stations with
   * quadratics; the progress overlay has to walk the same curve or the glow cuts the corners
   * and reads as a second, wrong path drawn over the first.
   */
  private curve(upTo: number): Array<{ x: number; y: number }> {
    const pts = this.stations;
    const out: Array<{ x: number; y: number }> = [{ ...pts[0]! }];
    const at = (p0: { x: number; y: number }, c: { x: number; y: number }, p1: { x: number; y: number }, t: number) => ({
      x: (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * c.x + t * t * p1.x,
      y: (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * c.y + t * t * p1.y,
    });
    let from = { ...pts[0]! };
    for (let i = 1; i < pts.length - 1; i++) {
      const c = pts[i]!;
      const nxt = pts[i + 1]!;
      const end = { x: (c.x + nxt.x) / 2, y: (c.y + nxt.y) / 2 };
      for (let k = 1; k <= 10; k++) out.push(at(from, c, end, k / 10));
      from = end;
      // Stop at the midpoint *after* the last walked station, so the glow ends on the nest.
      if (i >= upTo - 1) return out.slice(0, out.length - 5);
    }
    out.push({ ...pts[pts.length - 1]! });
    return out;
  }

  create(): void {
    this.store = this.game.registry.get('save') as SaveStore;
    this.stations = [];
    this.rings = [];

    this.meadow = drawMeadow(this);

    for (let id = 1; id <= LEVEL_COUNT; id++) this.stations.push(this.stationAt(id));

    const completed = this.store.progress.completedLevels;
    const next = completed.length === 0 ? 1 : Math.min(LEVEL_COUNT, Math.max(...completed) + 1);
    this.maxOpen = next;

    this.bakePath();
    this.add.image(0, 0, PATH_KEY).setOrigin(0, 0).setDepth(1);
    this.drawProgress(next);

    // title plaque
    this.add.image(CANVAS_W / 2 - 234, 18, 'map-plaque').setOrigin(0, 0).setDepth(20);
    this.add
      .text(CANVAS_W / 2, 81, t('title'), { fontFamily: FONT, fontSize: '42px', color: INK.deep, fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(21);

    for (let id = 1; id <= LEVEL_COUNT; id++) this.makeStation(id, completed, next);

    // Back to the menu. Without it the map is a dead end: the only ways out were a level or
    // the browser's back button, and the menu is now where How to play lives.
    makeButton(this, 66, CANVAS_H - 56, 'home', () => this.toMenu());

    // Toggling mute used to `scene.restart()`, which re-baked the whole trail and threw away
    // where the selection ring was sitting. Swapping the icon is the entire change.
    this.soundBtn = makeButton(this, CANVAS_W - 66, CANVAS_H - 56, audio.muted ? 'muted' : 'sound', () =>
      this.toggleMute(),
    );

    this.selected = next - 1;
    this.updateSelection();
    this.input.keyboard?.on('keydown', this.onKey, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown', this.onKey, this);
    });
    this.cameras.main.fadeIn(280, 200, 240, 245);
  }

  override update(_time: number, delta: number): void {
    this.meadow.step(delta);
  }

  // ---------------------------------------------------------------- the trail

  private bakePath(): void {
    const pts = this.stations;
    bake(this, PATH_KEY, CANVAS_W, CANVAS_H, (ctx) => {
      const trace = (): void => {
        ctx.beginPath();
        ctx.moveTo(pts[0]!.x, pts[0]!.y);
        // Catmull-ish smoothing: aim each segment at the midpoint of the next, so the trail
        // curves through the stations instead of turning a corner at each one.
        for (let i = 1; i < pts.length - 1; i++) {
          const a = pts[i]!;
          const b = pts[i + 1]!;
          ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
        }
        ctx.lineTo(pts[pts.length - 1]!.x, pts[pts.length - 1]!.y);
      };

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      withShadow(ctx, { blur: 16, dy: 7, alpha: 0.3 }, () => {
        trace();
        ctx.lineWidth = 40;
        ctx.strokeStyle = 'rgba(150,120,80,0.55)';
        ctx.stroke();
      });

      // sandy body
      trace();
      const body = ctx.createLinearGradient(0, 240, 0, 660);
      body.addColorStop(0, css(0xf0dcb0, 0.95));
      body.addColorStop(1, css(0xd6b57e, 0.95));
      ctx.lineWidth = 36;
      ctx.strokeStyle = body;
      ctx.stroke();

      // lit top edge
      trace();
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.stroke();

      // stepping stones down the middle
      trace();
      ctx.setLineDash([10, 22]);
      ctx.lineWidth = 12;
      ctx.strokeStyle = 'rgba(255,255,255,0.34)';
      ctx.stroke();
      ctx.setLineDash([]);
    });
  }

  /** The glowing part: how far you have come. Redrawn, never baked — it moves with progress. */
  private drawProgress(next: number): void {
    const upTo = Math.min(next, LEVEL_COUNT);
    if (upTo < 2) return;
    const gr = this.add.graphics().setDepth(2);
    const pts = this.curve(upTo);
    gr.lineStyle(22, 0x8ff0dc, 0.35);
    this.strokeThrough(gr, pts);
    gr.lineStyle(10, 0xffffff, 0.8);
    this.strokeThrough(gr, pts);

    if (this.game.registry.get('reducedMotion') !== true) {
      // motes travelling the walked path, so "you came from there" animates
      for (let i = 0; i < 5; i++) {
        const mote = this.add.image(pts[0]!.x, pts[0]!.y, 'spark').setDepth(3).setScale(0.5).setAlpha(0.7);
        this.tweens.addCounter({
          from: 0,
          to: 1,
          duration: 4200,
          repeat: -1,
          delay: i * 840,
          onUpdate: (tw) => {
            const v = tw.getValue() ?? 0;
            const at = v * (pts.length - 1);
            const i0 = Math.min(pts.length - 2, Math.floor(at));
            const f = at - i0;
            mote.setPosition(
              Phaser.Math.Linear(pts[i0]!.x, pts[i0 + 1]!.x, f),
              Phaser.Math.Linear(pts[i0]!.y, pts[i0 + 1]!.y, f),
            );
            mote.setAlpha(0.75 * Math.sin(v * Math.PI));
          },
        });
      }
    }
  }

  private strokeThrough(gr: Phaser.GameObjects.Graphics, pts: Array<{ x: number; y: number }>): void {
    gr.beginPath();
    gr.moveTo(pts[0]!.x, pts[0]!.y);
    for (let i = 1; i < pts.length; i++) gr.lineTo(pts[i]!.x, pts[i]!.y);
    gr.strokePath();
  }

  // ---------------------------------------------------------------- stations

  private makeStation(id: number, completed: number[], next: number): void {
    const { x, y } = this.stations[id - 1]!;
    const done = completed.includes(id);
    const locked = id > next;

    const ring = this.add.image(x, y, 'station-ring').setDepth(9).setVisible(false);
    this.rings.push(ring);

    const nest = this.add.image(x, y, 'nest').setScale(0.62).setDepth(10);

    if (done) {
      nest.setScale(0.66);
      for (let p = 0; p < 5; p++) {
        const a = (p * Math.PI * 2) / 5 - Math.PI / 2;
        this.add
          .image(x + Math.cos(a) * 30, y + Math.sin(a) * 17 - 6, `petal-${p % PETALS.length}`)
          .setRotation(a + Math.PI / 2)
          .setScale(0.72)
          .setDepth(11);
      }
      // the level's own star count, earned not bought (design doc, optional section A)
      const best = this.store.progress.bestParts[id];
      if (best !== undefined) {
        const level = levelFor(id, 0);
        const minParts = Math.max(0, level.solution.length - level.starter.length);
        const stars = best <= minParts ? 3 : best <= minParts + 1 ? 2 : 1;
        for (let s = 0; s < 3; s++) {
          this.add
            .image(x + (s - 1) * 17, y + 34, s < stars ? 'star' : 'star-empty')
            .setScale(0.42)
            .setDepth(12);
        }
      }
    } else if (locked) {
      nest.setAlpha(0.4);
      this.add.image(x, y - 4, 'btn-lock').setScale(0.62).setDepth(12).setAlpha(0.9);
    } else {
      nest.setAlpha(0.82);
    }

    // The tap target is a full 72 px disc regardless of how big the bowl is drawn
    // (design doc §10: no target smaller than 48 px).
    const hit = this.add
      .zone(x, y, 88, 88)
      .setDepth(13)
      .setInteractive({ useHandCursor: !locked });
    hit.on('pointerover', () => {
      this.selected = id - 1;
      this.updateSelection();
    });
    hit.on('pointerdown', () => this.enterLevel(id));

    if (id === next) {
      this.add
        .text(x, y + 80, t('ui.continue'), { fontFamily: FONT, fontSize: '22px', color: '#ffffff', fontStyle: 'bold' })
        .setOrigin(0.5)
        .setDepth(14)
        .setShadow(0, 2, 'rgba(12,60,50,0.7)', 4);
    }
  }

  // ---------------------------------------------------------------- input

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    switch (e.code) {
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown': {
        const dir = e.code === 'ArrowRight' || e.code === 'ArrowDown' ? 1 : -1;
        this.selected = Phaser.Math.Clamp(this.selected + dir, 0, LEVEL_COUNT - 1);
        this.updateSelection();
        break;
      }
      case 'Enter':
      case 'Space':
      case 'KeyZ':
        this.enterLevel(this.selected + 1);
        break;
      case 'KeyM':
        this.toggleMute();
        break;
      case 'Escape':
      case 'Backspace':
        this.toMenu();
        break;
    }
  }

  private toMenu(): void {
    this.cameras.main.fadeOut(220, 200, 240, 245);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Menu'));
  }

  private toggleMute(): void {
    audio.muted = !audio.muted;
    this.soundBtn.setIcon(audio.muted ? 'muted' : 'sound');
    this.store.update((p) => {
      p.settings.muted = audio.muted;
    });
  }

  private updateSelection(): void {
    this.rings.forEach((ring, i) => {
      if (i === this.selected) {
        ring.setVisible(true);
        this.tweens.killTweensOf(ring);
        if (this.game.registry.get('reducedMotion') !== true) {
          ring.setScale(1);
          this.tweens.add({ targets: ring, scale: 1.12, alpha: 0.55, yoyo: true, repeat: -1, duration: 780, ease: 'Sine.InOut' });
        }
      } else {
        this.tweens.killTweensOf(ring);
        ring.setVisible(false);
        ring.setAlpha(1);
        ring.setScale(1);
      }
    });
  }

  private enterLevel(id: number): void {
    if (id > this.maxOpen) {
      audio.pop();
      return;
    }
    this.cameras.main.fadeOut(220, 200, 240, 245);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Play', { id }));
  }
}

/** The selection ring — baked here because only this scene has one. */
export function bakeStationRing(scene: Phaser.Scene): void {
  const S = 132;
  bake(scene, 'station-ring', S, S, (ctx) => {
    const c = S / 2;
    ellipsePath(ctx, c, c, 52, 52);
    ctx.lineWidth = 5;
    ctx.strokeStyle = css(mix(ACCENT, 0xffffff, 0.5), 0.95);
    ctx.stroke();
    ellipsePath(ctx, c, c, 57, 57);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.stroke();
  });
}
