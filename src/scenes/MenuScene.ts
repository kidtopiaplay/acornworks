import Phaser from 'phaser';
import { drawMeadow, type Meadow } from '../render/background';
import { makeButton, type Button } from '../render/hud';
import { CANVAS_H, CANVAS_W, FONT, INK } from '../render/layout';
import { LEVEL_COUNT } from '../sim/levels';
import { t } from '../i18n';
import type { SaveStore } from '../systems/save';
import { audio } from '../systems/audio';

/**
 * The main menu, and the how-to-play card behind it.
 *
 * This is a deliberate departure from design doc §3, which specifies that the game opens on
 * level 1 already set up, with "no menu, no text" — the argument being that eight seconds in,
 * a kid should already be playing. The owner asked for a menu with instructions on
 * 2026-08-14, so the design is met halfway rather than dropped:
 *
 *   - **Play is one tap to playing**, and it goes straight to the kid's next unsolved level,
 *     not to the level map. A menu that cost two taps to reach the board would be the thing
 *     §3 was actually warning about.
 *   - **How to play is optional and never blocks.** It is a card you can open, not a tutorial
 *     you must dismiss. §3's "level 1 *is* the tutorial" still holds; this is a reference for
 *     the kid who wants one, and for the adult sitting next to them.
 *   - **Play is focused on arrival**, so Enter or Space from a cold start begins the game
 *     without reading anything.
 *
 * The card leans on pictures over words (§11): every step is illustrated with the *real*
 * texture the game uses for that thing, so a kid who reads none of it still recognises the
 * ramp, the ▶ orb, the acorn and the star when they meet them on the board.
 */
export class MenuScene extends Phaser.Scene {
  private store!: SaveStore;
  private meadow!: Meadow;
  private soundBtn!: Button;

  private items: Array<{ pill: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; fn: () => void }> = [];
  private index = 0;

  private card: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('Menu');
  }

  create(): void {
    this.store = this.game.registry.get('save') as SaveStore;
    this.items = [];
    this.index = 0;
    this.card = null;

    this.meadow = drawMeadow(this);

    const cx = CANVAS_W / 2;

    // ---- title ----
    this.add.image(cx - 254 - 24, 54 - 24, 'menu-title').setOrigin(0, 0).setDepth(5);
    this.add
      .text(cx, 54 + 47, t('title'), { fontFamily: FONT, fontSize: '54px', color: INK.deep, fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(6);

    this.hero(cx, 268);

    // ---- buttons ----
    const rows: Array<{ key: string; label: string; fn: () => void }> = [
      { key: 'menu-pill-primary', label: t('menu.play'), fn: () => this.play() },
      { key: 'menu-pill', label: t('menu.levels'), fn: () => this.go('Map') },
      { key: 'menu-pill', label: t('menu.how'), fn: () => this.openCard() },
    ];
    rows.forEach((row, i) => {
      const y = 430 + i * 96;
      const primary = i === 0;
      const pill = this.add.image(cx, y, row.key).setDepth(10);
      const label = this.add
        .text(cx, y, row.label, {
          fontFamily: FONT,
          fontSize: primary ? '38px' : '30px',
          color: primary ? INK.onAccent : INK.body,
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setDepth(11);

      // `setInteractive()` with no shape derives the hit area from the texture frame, which
      // Phaser then origin-normalises correctly. An explicit centred rect here would repeat
      // the 2026-08-14 dock bug (design doc §17g) — do not "tidy" this into one.
      pill.setInteractive({ useHandCursor: true });
      pill.on('pointerover', () => {
        this.index = i;
        this.refresh();
      });
      pill.on('pointerdown', () => pill.setTexture(`${row.key}-down`));
      pill.on('pointerout', () => pill.setTexture(row.key));
      pill.on('pointerup', () => {
        pill.setTexture(row.key);
        row.fn();
      });

      this.items.push({ pill, label, fn: row.fn });
    });

    this.soundBtn = makeButton(this, CANVAS_W - 66, CANVAS_H - 56, audio.muted ? 'muted' : 'sound', () => {
      audio.muted = !audio.muted;
      this.soundBtn.setIcon(audio.muted ? 'muted' : 'sound');
      this.store.update((p) => {
        p.settings.muted = audio.muted;
      });
    });

    this.refresh();
    this.input.keyboard?.on('keydown', this.onKey, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown', this.onKey, this);
    });
    this.cameras.main.fadeIn(320, 200, 240, 245);
  }

  override update(_time: number, delta: number): void {
    this.meadow.step(delta);
  }

  /** A wordless picture of the whole game: an acorn arcing over a ramp into its nest. */
  private hero(cx: number, cy: number): void {
    const reduced = this.game.registry.get('reducedMotion') === true;

    this.add.image(cx + 190, cy + 44, 'nest').setDepth(4).setScale(0.9);
    const ramp = this.add.image(cx - 190, cy + 40, 'part-body-ramp').setDepth(4).setRotation(-0.3);
    const acorn = this.add.image(cx - 210, cy - 20, 'acorn').setDepth(6);

    // The arc the acorn would take, as the same fading dots the board draws for a ghost trail.
    const dots: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i <= 12; i++) {
      const p = i / 12;
      const x = cx - 210 + p * 400;
      const y = cy - 20 - Math.sin(p * Math.PI) * 92 + p * 58;
      dots.push(this.add.image(x, y, 'trail-dot').setDepth(3).setAlpha(0.45 + p * 0.45).setScale(0.8 + p * 0.5));
    }

    if (reduced) return;
    this.tweens.add({ targets: ramp, angle: -14, duration: 2600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 2600,
      repeat: -1,
      repeatDelay: 700,
      onUpdate: (tw) => {
        const p = tw.getValue() ?? 0;
        acorn.setPosition(cx - 210 + p * 400, cy - 20 - Math.sin(p * Math.PI) * 92 + p * 58);
        acorn.setRotation(p * Math.PI * 2.2);
        acorn.setAlpha(p > 0.94 ? (1 - p) / 0.06 : 1);
      },
    });
  }

  // ---------------------------------------------------------------- actions

  /** Straight into the level the kid is actually up to — one tap from a cold start. */
  private play(): void {
    const completed = this.store.progress.completedLevels;
    const next = completed.length === 0 ? 1 : Math.min(LEVEL_COUNT, Math.max(...completed) + 1);
    this.go('Play', { id: next });
  }

  private go(scene: string, data?: object): void {
    this.cameras.main.fadeOut(220, 200, 240, 245);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start(scene, data));
  }

  private refresh(): void {
    this.items.forEach((item, i) => {
      item.pill.setScale(i === this.index ? 1.05 : 1);
      item.label.setScale(i === this.index ? 1.05 : 1);
    });
  }

  // ---------------------------------------------------------------- how to play

  private openCard(): void {
    if (this.card) return;
    const cx = CANVAS_W / 2;
    const cy = CANVAS_H / 2;
    const card = this.add.container(0, 0).setDepth(80);

    card.add(this.add.image(0, 0, 'scrim').setOrigin(0, 0).setInteractive());
    card.add(this.add.image(cx - 460 - 24, cy - 250 - 24, 'how-panel').setOrigin(0, 0));
    card.add(
      this.add
        .text(cx, cy - 190, t('how.title'), { fontFamily: FONT, fontSize: '40px', color: INK.deep, fontStyle: 'bold' })
        .setOrigin(0.5),
    );

    // Each step is illustrated by the actual texture the game uses for that thing.
    const steps: Array<{ icon: string; scale: number; key: string }> = [
      { icon: 'part-ramp', scale: 0.72, key: 'how.step1' },
      { icon: 'btn-play', scale: 0.62, key: 'how.step2' },
      { icon: 'acorn', scale: 1.0, key: 'how.step3' },
      { icon: 'star', scale: 1.0, key: 'how.step4' },
    ];
    steps.forEach((step, i) => {
      const y = cy - 106 + i * 74;
      card.add(this.add.image(cx - 372, y, step.icon).setScale(step.scale));
      card.add(
        this.add
          .text(cx - 306, y, t(step.key), {
            fontFamily: FONT,
            fontSize: '26px',
            color: INK.body,
            wordWrap: { width: 660 },
          })
          .setOrigin(0, 0.5),
      );
    });

    card.add(
      this.add
        .text(cx, cy + 196, t('how.keys'), {
          fontFamily: FONT,
          fontSize: '19px',
          color: INK.muted,
          align: 'center',
          wordWrap: { width: 820 },
        })
        .setOrigin(0.5),
    );

    const back = makeButton(this, cx + 404, cy - 198, 'remove', () => this.closeCard());
    card.add(back.image);

    this.card = card;
  }

  private closeCard(): void {
    this.card?.destroy();
    this.card = null;
  }

  // ---------------------------------------------------------------- keyboard

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (this.card) {
      // Anything that means "done" closes the card — a kid should never be stuck in it.
      if (['Escape', 'Enter', 'Space', 'Backspace'].includes(e.code)) this.closeCard();
      return;
    }
    switch (e.code) {
      case 'ArrowUp':
      case 'ArrowLeft':
        this.index = (this.index + this.items.length - 1) % this.items.length;
        this.refresh();
        break;
      case 'ArrowDown':
      case 'ArrowRight':
        this.index = (this.index + 1) % this.items.length;
        this.refresh();
        break;
      case 'Enter':
      case 'Space':
      case 'KeyZ':
        this.items[this.index]?.fn();
        break;
      case 'KeyH':
        this.openCard();
        break;
      case 'KeyM':
        audio.muted = !audio.muted;
        this.soundBtn.setIcon(audio.muted ? 'muted' : 'sound');
        this.store.update((p) => {
          p.settings.muted = audio.muted;
        });
        break;
    }
  }
}
