import Phaser from 'phaser';
import {
  EASE_AFTER_FAILS,
  EASE_MAX,
  LEVEL_COUNT,
  levelFor,
  shelfFor,
  type GeneratedLevel,
} from '../sim/levels';
import {
  ACORN_RADIUS,
  type PlacedPart,
  type PartKind,
  type WindZone,
  partGeometry,
} from '../sim/types';
import {
  isPlacementValid,
  buildWorld,
  stepWorld,
  RUN_CAP,
  type SimWorld,
} from '../sim/physics';
import { createPartSprite, type PartSprite } from '../render/parts';
import { drawMeadow, type Meadow } from '../render/background';
import { bakeTerrain, groundYAt, TERRAIN_KEY } from '../render/terrain';
import {
  BAR,
  BAR_MID,
  DOCK,
  dockHeight,
  makeButton,
  TILE,
  TILE_TEX,
  TILE_GAP,
  TILE_PAD,
  TILE_X,
  type Button,
} from '../render/hud';
import { BOARD_H, BOARD_W, CANVAS_H, CANVAS_W, FONT, INK, VIEW_W } from '../render/layout';
import { PETALS } from '../render/palette';
import { t } from '../i18n';
import type { SaveStore } from '../systems/save';
import { audio } from '../systems/audio';

const DT_MS = 1000 / 60;
const KEYBOARD_STEP = 40;
/** Pointer travel (px) below which a press counts as a tap rather than a drag. */
const TAP_SLOP = 6;

/** Board depths, so the layering is stated once instead of guessed at each `add`. */
const D = {
  terrain: 0,
  nest: 2,
  trail: 4,
  part: 6,
  acornShadow: 7,
  acorn: 8,
  bloom: 15,
  frame: 40,
  handle: 46,
  hud: 55,
  modal: 80,
} as const;

function defaultAngle(kind: PartKind): number {
  switch (kind) {
    case 'ramp':
      return -18;
    case 'speed-pad':
      return -30;
    default:
      return 0;
  }
}

interface PlacedEntry {
  part: PlacedPart;
  sprite: PartSprite;
  userPlaced: boolean;
}

/** One dock slot: a kind and how many of it are still available. */
interface Slot {
  kind: PartKind;
  count: number;
  tile: Phaser.GameObjects.Image;
  icon: Phaser.GameObjects.Image;
  badge: Phaser.GameObjects.Container | null;
}

/**
 * The play scene (design doc §3–§8): place parts from the dock, press ▶, watch the machine
 * run, adjust. The acorn's motion is the real matter.js simulation (sim/physics.ts) stepped
 * live, so what a kid watches is exactly what the validator proved.
 *
 * The chrome lives outside the board (render/layout.ts): ▶, pause, mute and back-to-map sit
 * in the bar below it and the parts in the dock beside it, so nothing a kid needs to see is
 * ever behind something a kid needs to press.
 */
export class PlayScene extends Phaser.Scene {
  private store!: SaveStore;
  private level!: GeneratedLevel;
  private reducedMotion = false;
  private meadow!: Meadow;

  private placed: PlacedEntry[] = [];
  private shelf: PartKind[] = [];
  private slots: Slot[] = [];

  private acorn!: Phaser.GameObjects.Image;
  private acornShadow!: Phaser.GameObjects.Image;
  private acornSpin = 0;
  private squash = 0;
  private terrainImage!: Phaser.GameObjects.Image;
  private nestImage!: Phaser.GameObjects.Image;
  private nestHalo!: Phaser.GameObjects.Image;

  /**
   * Clips everything on the board to the board rectangle. Levels legitimately put things at
   * the very edge — level 11's nest is centred at x≈1235 and the bowl is 140 px wide — and
   * without this its right half hangs in the gutter beside the dock, outside the frame that
   * is supposed to contain the game.
   */
  private boardMask!: Phaser.Display.Masks.GeometryMask;
  private dockPanel: Phaser.GameObjects.Image | null = null;
  private primary!: Button;
  private pauseBtn!: Button;
  private soundBtn!: Button;
  private pips: Phaser.GameObjects.Image[] = [];

  /** The anti-rage-quit valve (design doc §6d/§8): three misses in a row open it a step. */
  private ease = 0;
  private failStreak = 0;

  private mode: 'build' | 'running' | 'done' = 'build';
  private world: SimWorld | null = null;
  private accumulatorMs = 0;
  private simSeconds = 0;
  private stallFrames = 0;
  private trail: Array<{ x: number; y: number }> = [];

  private drag: {
    kind: PartKind;
    slot: number;
    sprite: PartSprite;
    marker: Phaser.GameObjects.Image;
    valid: boolean;
  } | null = null;

  /**
   * Repositioning an already-placed part. A press on a part starts one; whether it turns out
   * to be a *move* or a *tap to select* is decided on release by how far the pointer went,
   * the same way `rotateDrag` already tells a dial-drag from a tap.
   */
  private moveDrag: {
    index: number;
    offX: number;
    offY: number;
    fromX: number;
    fromY: number;
    moved: number;
    marker: Phaser.GameObjects.Image;
    valid: boolean;
  } | null = null;

  private selectedIndex = -1;
  private rotateHandle: Phaser.GameObjects.Image | null = null;
  private removeHandle: Phaser.GameObjects.Image | null = null;
  private rotateDrag: { start: number; angle0: number; moved: number } | null = null;

  private focusIndex = -1;
  private focusables: Array<{ type: 'slot' | 'part'; index: number }> = [];
  private focusRing: Phaser.GameObjects.Graphics | null = null;
  private keyboardGhost: { kind: PartKind; slot: number; x: number; y: number; sprite: PartSprite; marker: Phaser.GameObjects.Image } | null = null;

  private paused = false;
  private pauseMenu: Phaser.GameObjects.Container | null = null;
  private pauseIndex = 0;
  private pauseRows: Array<{
    plate: Phaser.GameObjects.Image;
    label: Phaser.GameObjects.Text;
    knob: Phaser.GameObjects.Image | null;
    refresh: () => void;
    fn: () => void;
  }> = [];

  private userParts = 0;

  constructor() {
    super('Play');
  }

  init(data: { id: number }): void {
    // A level is always entered at full difficulty: "three failures in a row" is a state of
    // this sitting, not a mark on the kid's record (design doc §6d).
    this.ease = 0;
    this.failStreak = 0;
    this.level = levelFor(data.id, this.ease);
  }

  create(): void {
    this.store = this.game.registry.get('save') as SaveStore;
    this.reducedMotion = this.game.registry.get('reducedMotion') as boolean;

    this.placed = [];
    this.slots = [];
    this.pips = [];
    this.focusables = [];
    this.mode = 'build';
    this.world = null;
    this.trail = [];
    this.drag = null;
    this.selectedIndex = -1;
    this.rotateHandle = null;
    this.removeHandle = null;
    this.rotateDrag = null;
    this.moveDrag = null;
    this.keyboardGhost = null;
    this.userParts = 0;
    this.acornSpin = 0;
    this.squash = 0;
    // Phaser reuses the scene instance across `restart`, so anything holding a reference to
    // a display object from the previous level has to be dropped here, not just in create's
    // happy path: a stale `pauseMenu` would make the next level's pause key do nothing.
    this.paused = false;
    this.dockPanel = null;
    this.pauseMenu = null;
    this.pauseRows = [];
    this.pauseIndex = 0;
    this.focusIndex = -1;
    this.focusRing = null;

    this.meadow = drawMeadow(this);
    this.boardMask = this.make.graphics().fillStyle(0xffffff).fillRect(0, 0, VIEW_W, BOARD_H).createGeometryMask();

    this.terrainImage = this.clip(this.add.image(0, 0, TERRAIN_KEY).setOrigin(0, 0).setDepth(D.terrain));
    this.nestHalo = this.clip(
      this.add.image(0, 0, 'nest-halo').setDepth(D.nest - 1).setAlpha(0).setBlendMode(Phaser.BlendModes.SCREEN),
    );
    this.nestImage = this.clip(this.add.image(0, 0, 'nest').setDepth(D.nest));
    this.drawBoard();

    this.acornShadow = this.clip(this.add.image(0, 0, 'acorn-shadow').setDepth(D.acornShadow));
    this.acorn = this.clip(this.add.image(this.level.acornStart.x, this.level.acornStart.y, 'acorn').setDepth(D.acorn));
    this.updateAcornShadow();

    // The board frame sits above the play field and below the chrome, so the field reads as
    // a lit window rather than as sky that happens to have a game in it.
    this.add.image(0, 0, 'board-frame').setOrigin(0, 0).setDepth(D.frame);

    this.placeStarterParts();
    this.buildDock();
    this.createChrome();

    this.input.keyboard?.on('keydown', this.onKey, this);
    this.input.on('pointermove', this.onPointerMove, this);
    // Three listeners, not one, because Phaser has three ways to finish a press and the old
    // build only heard the first of them (see `onPointerUp`): a release over the canvas, a
    // release anywhere else on the page — with Scale.FIT the letterbox margin is outside the
    // canvas element, so this is the common case for a mouse — and the pointer leaving the
    // window entirely.
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
    this.input.on(Phaser.Input.Events.GAME_OUT, this.cancelPointerWork, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown', this.onKey, this);
      this.input.off('pointermove', this.onPointerMove, this);
      this.input.off('pointerup', this.onPointerUp, this);
      this.input.off('pointerupoutside', this.onPointerUp, this);
      this.input.off(Phaser.Input.Events.GAME_OUT, this.cancelPointerWork, this);
      audio.stopMachine();
    });

    this.cameras.main.fadeIn(280, 200, 240, 245);
  }

  // ---------------------------------------------------------------- board

  /** Confine a display object to the board rectangle. */
  private clip<T extends Phaser.GameObjects.GameObject & { setMask(m: Phaser.Display.Masks.GeometryMask): unknown }>(obj: T): T {
    obj.setMask(this.boardMask);
    return obj;
  }

  private windZones(): WindZone[] {
    const w = this.level.wind;
    return w === undefined ? [] : Array.isArray(w) ? w : [w];
  }

  private drawBoard(): void {
    bakeTerrain(this, this.level.terrain, this.windZones());
    this.terrainImage.setTexture(TERRAIN_KEY);
    this.nestImage.setPosition(this.level.nest.x, this.level.nest.y + 2);
    this.nestHalo.setPosition(this.level.nest.x, this.level.nest.y);
  }

  private updateAcornShadow(): void {
    const gy = groundYAt(this.level.terrain, this.acorn.x);
    const drop = Phaser.Math.Clamp(gy - this.acorn.y, 0, 320);
    const near = 1 - drop / 320;
    this.acornShadow.setPosition(this.acorn.x, gy - 2);
    this.acornShadow.setAlpha(0.1 + near * 0.65);
    this.acornShadow.setScale(0.55 + near * 0.5, 0.5 + near * 0.5);
    this.acornShadow.setVisible(gy < BOARD_H);
  }

  private placeStarterParts(): void {
    for (const starter of this.level.starter) {
      this.addPart(starter, false);
    }
  }

  private addPart(part: PlacedPart, userPlaced: boolean): void {
    const sprite = createPartSprite(this, part.kind);
    this.clip(sprite.root);
    sprite.root.setPosition(part.x, part.y);
    sprite.root.setRotation((part.angle * Math.PI) / 180);
    sprite.root.setDepth(D.part);
    const geo = partGeometry(part.kind);
    // The hit area is never smaller than 48 px in either direction (design doc §10) even
    // when the part itself is a 14 px-thin slab.
    const hitW = Math.max(48, geo.width);
    const hitH = Math.max(48, geo.height);
    sprite.root.setInteractive(
      new Phaser.Geom.Rectangle(-hitW / 2, -hitH / 2, hitW, hitH),
      Phaser.Geom.Rectangle.Contains,
    );
    sprite.root.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      this.beginMove(this.placed.findIndex((e) => e.sprite === sprite), p);
    });
    this.placed.push({ part, sprite, userPlaced });
    if (userPlaced) this.userParts++;
    this.rebuildFocusables();
  }

  private removePartAt(index: number): void {
    const entry = this.placed[index];
    if (!entry) return;
    if (entry.userPlaced) this.userParts--;
    this.puff(entry.part.x, entry.part.y);
    entry.sprite.root.destroy();
    this.placed.splice(index, 1);
    audio.remove();
    this.deselect();
    this.buildDock();
    this.rebuildFocusables();
  }

  // ---------------------------------------------------------------- dock

  /**
   * The parts dock (design doc §10). The shelf is a flat list with repeats; the dock groups
   * it by kind and puts a count badge on any slot holding more than one, so five ramps are
   * one tile that says ×5 rather than five tiles a kid has to count.
   */
  private buildDock(): void {
    for (const slot of this.slots) {
      slot.tile.destroy();
      slot.icon.destroy();
      slot.badge?.destroy();
    }
    this.slots = [];

    this.shelf = shelfFor(this.level, this.placed.map((e) => e.part.kind));

    const grouped: Array<{ kind: PartKind; count: number }> = [];
    for (const kind of this.shelf) {
      const found = grouped.find((g) => g.kind === kind);
      if (found) found.count++;
      else grouped.push({ kind, count: 1 });
    }

    // The dock panel is sized to what it actually holds and centred against the board, so a
    // two-part level does not show a full-height column of empty glass down the side.
    const n = Phaser.Math.Clamp(grouped.length, 1, 5);
    const panelKey = `hud-dock-${n}`;
    const dockY = Math.round((BOARD_H - dockHeight(n)) / 2);
    if (this.dockPanel) this.dockPanel.setTexture(panelKey).setPosition(DOCK.x - 20, dockY - 20);
    else this.dockPanel = this.add.image(DOCK.x - 20, dockY - 20, panelKey).setOrigin(0, 0).setDepth(D.hud - 1);
    this.dockPanel.setVisible(grouped.length > 0);

    grouped.forEach((g, i) => {
      const y = dockY + TILE_PAD + i * TILE_GAP + TILE / 2;
      const tile = this.add.image(TILE_X, y, 'hud-tile').setDepth(D.hud);
      const icon = this.add.image(TILE_X, y, `part-${g.kind}`).setDepth(D.hud + 1);
      // The hit rectangle is in TEXTURE space (top-left origin), not centred on the sprite.
      //
      // Phaser's InputManager.pointWithinHitArea shifts the test point by the object's
      // displayOrigin before running the callback, so for a centre-origin Image the point at
      // the sprite's middle arrives as (68, 68) — the middle of the 136 px texture. The
      // old rect here was Rectangle(-62, -62, 124, 124), which that point misses entirely:
      // the live area sat 68 px up and to the LEFT of the tile, almost completely off it,
      // which is why parts could hardly be dragged out of the dock at all.
      //
      // Placed parts (addPart) are Containers, whose displayOrigin is `width * 0.5` with
      // `width` defaulting to 0 — so a centred rect IS right for those. The two are not
      // interchangeable, and that asymmetry is the whole trap.
      const pad = (TILE_TEX - TILE) / 2;
      tile.setInteractive(
        new Phaser.Geom.Rectangle(pad - 6, pad - 6, TILE + 12, TILE + 12),
        Phaser.Geom.Rectangle.Contains,
      );
      tile.on('pointerover', () => {
        if (this.mode === 'build') tile.setTexture('hud-tile-hot');
      });
      tile.on('pointerout', () => tile.setTexture('hud-tile'));
      tile.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
        event.stopPropagation();
        this.beginDrag(g.kind, i, p.x, p.y);
      });

      let badge: Phaser.GameObjects.Container | null = null;
      if (g.count > 1) {
        badge = this.add.container(TILE_X + TILE / 2 - 12, y - TILE / 2 + 12).setDepth(D.hud + 2);
        badge.add(this.add.image(0, 0, 'hud-badge'));
        badge.add(
          this.add
            .text(0, 0, `${g.count}`, { fontFamily: FONT, fontSize: '20px', color: '#ffffff', fontStyle: 'bold' })
            .setOrigin(0.5),
        );
      }

      this.slots.push({ kind: g.kind, count: g.count, tile, icon, badge });
    });

    this.rebuildFocusables();
  }

  private setDockVisible(on: boolean): void {
    this.dockPanel?.setVisible(on && this.slots.length > 0);
    for (const slot of this.slots) {
      slot.tile.setVisible(on);
      slot.icon.setVisible(on);
      slot.badge?.setVisible(on);
    }
  }

  // ---------------------------------------------------------------- chrome

  /** A pointer that is finishing a drag is not clicking a button (see makeButton's guard). */
  private notDragging = (): boolean => !this.drag && !this.moveDrag;

  private createChrome(): void {
    this.add.image(BAR.x - 20, BAR.y - 20, 'hud-bar').setOrigin(0, 0).setDepth(D.hud - 1);

    makeButton(this, 66, BAR_MID, 'map', () => this.leave(), this.notDragging);

    // Progress pips — where you are in the fifteen, with no number to read (design doc §11).
    const completed = this.store.progress.completedLevels;
    const spacing = 17;
    const left = 330 - ((LEVEL_COUNT - 1) * spacing) / 2;
    for (let id = 1; id <= LEVEL_COUNT; id++) {
      const here = id === this.level.id;
      const key = here ? 'pip-here' : completed.includes(id) ? 'pip-done' : 'pip';
      const pip = this.add.image(left + (id - 1) * spacing, BAR_MID, key).setDepth(D.hud);
      if (here && !this.reducedMotion) {
        this.tweens.add({ targets: pip, scale: 1.18, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      }
      this.pips.push(pip);
    }

    this.primary = makeButton(this, 640, BAR_MID, 'play', () => this.onPrimary(), this.notDragging);
    this.soundBtn = makeButton(this, 1102, BAR_MID, audio.muted ? 'muted' : 'sound', () => this.toggleMute(), this.notDragging);
    this.pauseBtn = makeButton(this, 1182, BAR_MID, 'pause', () => this.togglePause(), this.notDragging);
  }

  private onPrimary(): void {
    if (this.mode === 'done') this.goNext();
    else this.run();
  }

  private toggleMute(): void {
    audio.muted = !audio.muted;
    this.soundBtn.setIcon(audio.muted ? 'muted' : 'sound');
    this.store.update((p) => {
      p.settings.muted = audio.muted;
    });
  }

  private leave(): void {
    this.cameras.main.fadeOut(220, 200, 240, 245);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Map'));
  }

  private goNext(): void {
    const next = this.level.id + 1;
    this.cameras.main.fadeOut(220, 200, 240, 245);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      if (next <= LEVEL_COUNT) this.scene.restart({ id: next });
      else this.scene.start('Map');
    });
  }

  // ---------------------------------------------------------------- drag

  private beginDrag(kind: PartKind, slot: number, x: number, y: number): void {
    if (this.mode !== 'build' || this.keyboardGhost || this.drag) return;
    this.deselect();
    const sprite = createPartSprite(this, kind);
    sprite.root.setPosition(x, y);
    sprite.root.setDepth(D.handle);
    sprite.root.setAlpha(0.92);
    sprite.root.setScale(1.12);
    sprite.root.setRotation((defaultAngle(kind) * Math.PI) / 180);
    const marker = this.add.image(x, y, 'drop-no').setDepth(D.handle - 1).setAlpha(0);
    this.drag = { kind, slot, sprite, marker, valid: false };
    this.updateDragFeedback(x, y);
  }

  private updateDragFeedback(x: number, y: number): void {
    const d = this.drag;
    if (!d) return;
    const candidate: PlacedPart = { kind: d.kind, x, y, angle: defaultAngle(d.kind) };
    const onBoard = x >= 0 && x <= BOARD_W && y >= 0 && y <= BOARD_H;
    const valid = onBoard && isPlacementValid(this.level, candidate, this.placed.map((e) => e.part));
    if (valid !== d.valid || d.marker.alpha === 0) {
      d.marker.setTexture(valid ? 'drop-ok' : 'drop-no');
      d.valid = valid;
    }
    // The marker only appears once the part is over the board — dragging across the dock
    // should not shout "no" at a kid who has not aimed yet.
    d.marker.setAlpha(onBoard ? 0.95 : 0);
    d.marker.setPosition(x, y);
    d.sprite.root.setAlpha(valid || !onBoard ? 0.92 : 0.55);
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    if (this.rotateDrag) {
      this.dragRotate(pointer);
      return;
    }
    if (this.moveDrag) {
      this.dragMove(pointer);
      return;
    }
    if (this.drag) {
      this.drag.sprite.root.setPosition(pointer.x, pointer.y);
      this.updateDragFeedback(pointer.x, pointer.y);
    }
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    if (this.rotateDrag) {
      this.endRotateDrag();
      return;
    }
    if (this.moveDrag) {
      this.endMove();
      return;
    }
    if (!this.drag) return;
    const { kind, sprite, marker, valid } = this.drag;
    const candidate: PlacedPart = { kind, x: pointer.x, y: pointer.y, angle: defaultAngle(kind) };
    sprite.root.destroy();
    marker.destroy();
    this.drag = null;
    if (valid) this.placeFromShelf(candidate);
    else audio.pop();
  }

  /**
   * Abandon whatever the pointer was doing, without committing it. Bound to GAME_OUT: a
   * mouse that leaves the window mid-drag never reports a release, and a drag left half-open
   * blocks every later one because `beginDrag` refuses to start while `this.drag` is set.
   */
  private cancelPointerWork(): void {
    this.rotateDrag = null;
    if (this.moveDrag) {
      const entry = this.placed[this.moveDrag.index];
      if (entry) this.positionPart(entry, this.moveDrag.fromX, this.moveDrag.fromY);
      this.moveDrag.marker.destroy();
      this.moveDrag = null;
    }
    if (this.drag) {
      this.drag.sprite.root.destroy();
      this.drag.marker.destroy();
      this.drag = null;
    }
  }

  // ------------------------------------------------------- moving a placed part

  private positionPart(entry: PlacedEntry, x: number, y: number): void {
    entry.part.x = x;
    entry.part.y = y;
    entry.sprite.root.setPosition(x, y);
  }

  private beginMove(index: number, pointer: Phaser.Input.Pointer): void {
    if (this.mode !== 'build' || this.drag || this.keyboardGhost) return;
    const entry = this.placed[index];
    if (!entry) return;
    this.deselect();
    this.moveDrag = {
      index,
      // Grab offset, so the part does not jump its centre to the cursor on the first pixel
      // of movement — it moves with the point the kid actually took hold of.
      offX: entry.part.x - pointer.x,
      offY: entry.part.y - pointer.y,
      fromX: entry.part.x,
      fromY: entry.part.y,
      moved: 0,
      marker: this.add.image(entry.part.x, entry.part.y, 'drop-ok').setDepth(D.handle - 1).setAlpha(0),
      valid: true,
    };
    entry.sprite.root.setDepth(D.handle);
    entry.sprite.halo.setVisible(true);
  }

  private dragMove(pointer: Phaser.Input.Pointer): void {
    const md = this.moveDrag;
    const entry = md && this.placed[md.index];
    if (!md || !entry) return;
    md.moved = Math.max(md.moved, Math.hypot(pointer.x - (md.fromX - md.offX), pointer.y - (md.fromY - md.offY)));

    const x = pointer.x + md.offX;
    const y = pointer.y + md.offY;
    this.positionPart(entry, x, y);

    // Every OTHER part is the obstacle set — a part must not be blocked by where it used to be.
    const others = this.placed.filter((_, i) => i !== md.index).map((e) => e.part);
    const onBoard = x >= 0 && x <= BOARD_W && y >= 0 && y <= BOARD_H;
    md.valid = onBoard && isPlacementValid(this.level, { ...entry.part, x, y }, others);
    md.marker.setTexture(md.valid ? 'drop-ok' : 'drop-no');
    md.marker.setPosition(x, y);
    md.marker.setAlpha(md.moved > TAP_SLOP ? 0.95 : 0);
    entry.sprite.root.setAlpha(md.valid ? 1 : 0.55);
  }

  private endMove(): void {
    const md = this.moveDrag;
    this.moveDrag = null;
    if (!md) return;
    md.marker.destroy();
    const entry = this.placed[md.index];
    if (!entry) return;
    entry.sprite.root.setDepth(D.part);
    entry.sprite.root.setAlpha(1);

    if (md.moved <= TAP_SLOP) {
      // It was a tap, not a drag: put it back exactly and select it.
      this.positionPart(entry, md.fromX, md.fromY);
      this.selectPart(md.index);
      return;
    }
    if (md.valid) {
      audio.place();
      this.settle(entry);
    } else {
      this.positionPart(entry, md.fromX, md.fromY);
      audio.pop();
    }
    this.selectPart(md.index);
  }

  private placeFromShelf(part: PlacedPart): void {
    const idx = this.shelf.indexOf(part.kind);
    if (idx >= 0) this.shelf.splice(idx, 1);
    this.addPart(part, true);
    audio.place();
    this.settle(this.placed[this.placed.length - 1]!);
    this.puff(part.x, part.y);
    this.buildDock();
  }

  /** A dropped part lands rather than appears — a short overshoot that reads as weight. */
  private settle(entry: PlacedEntry): void {
    if (this.reducedMotion) return;
    entry.sprite.root.setScale(1.22);
    this.tweens.add({ targets: entry.sprite.root, scaleX: 1, scaleY: 1, duration: 320, ease: 'Back.Out' });
  }

  private puff(x: number, y: number): void {
    const n = this.reducedMotion ? 3 : 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const s = this.clip(this.add.image(x, y, 'spark')).setDepth(D.bloom).setScale(0.5).setAlpha(0.8);
      this.tweens.add({
        targets: s,
        x: x + Math.cos(a) * 34,
        y: y + Math.sin(a) * 34,
        alpha: 0,
        scale: 0.15,
        duration: 380,
        onComplete: () => s.destroy(),
      });
    }
  }

  // ---------------------------------------------------------------- select / rotate / remove

  private selectPart(index: number): void {
    if (this.mode !== 'build') return;
    this.deselect();
    this.selectedIndex = index;
    const entry = this.placed[index];
    if (entry) entry.sprite.halo.setVisible(true);
    this.repositionHandles();
  }

  private deselect(): void {
    const entry = this.placed[this.selectedIndex];
    if (entry) entry.sprite.halo.setVisible(false);
    this.selectedIndex = -1;
    this.rotateHandle?.destroy();
    this.removeHandle?.destroy();
    this.rotateHandle = null;
    this.removeHandle = null;
    this.rotateDrag = null;
  }

  private repositionHandles(): void {
    this.rotateHandle?.destroy();
    this.removeHandle?.destroy();
    this.rotateHandle = null;
    this.removeHandle = null;
    const entry = this.placed[this.selectedIndex];
    if (!entry) return;
    const geo = partGeometry(entry.part.kind);
    const reach = Math.max(geo.width / 2, 40) + 40;
    // Handles are kept inside the board so a part near the right edge does not put its
    // remove button under the dock.
    const hx = Phaser.Math.Clamp(entry.part.x + reach, 40, VIEW_W - 40);
    const hy = Phaser.Math.Clamp(entry.part.y, 60, BOARD_H - 60);

    this.rotateHandle = this.add.image(hx, hy - 36, 'btn-rotate').setDepth(D.handle);
    this.removeHandle = this.add.image(hx, hy + 36, 'btn-remove').setDepth(D.handle);

    this.rotateHandle.setInteractive({ useHandCursor: true });
    this.rotateHandle.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      this.beginRotateDrag(p);
    });

    this.removeHandle.setInteractive({ useHandCursor: true });
    this.removeHandle.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      this.removePartAt(this.selectedIndex);
    });
  }

  /**
   * Rotation is a dial you drag, not a button you tap 24 times. A tap still steps 15° — the
   * keyboard's R does the same — but dragging around the part sets the angle directly, which
   * is the difference between aiming a ramp and negotiating with it.
   */
  private beginRotateDrag(pointer: Phaser.Input.Pointer): void {
    const entry = this.placed[this.selectedIndex];
    if (!entry) return;
    const a = Math.atan2(pointer.y - entry.part.y, pointer.x - entry.part.x);
    this.rotateDrag = { start: a, angle0: entry.part.angle, moved: 0 };
  }

  private dragRotate(pointer: Phaser.Input.Pointer): void {
    const entry = this.placed[this.selectedIndex];
    const rd = this.rotateDrag;
    if (!entry || !rd) return;
    const a = Math.atan2(pointer.y - entry.part.y, pointer.x - entry.part.x);
    let deltaDeg = ((a - rd.start) * 180) / Math.PI;
    rd.moved = Math.max(rd.moved, Math.abs(deltaDeg));
    deltaDeg = Math.round(deltaDeg / 5) * 5;
    entry.part.angle = rd.angle0 + deltaDeg;
    entry.sprite.root.setRotation((entry.part.angle * Math.PI) / 180);
    this.repositionHandles();
  }

  private endRotateDrag(): void {
    const rd = this.rotateDrag;
    this.rotateDrag = null;
    if (!rd) return;
    if (rd.moved <= TAP_SLOP) this.rotateSelected();
    else audio.rotate();
  }

  private rotateSelected(): void {
    const entry = this.placed[this.selectedIndex];
    if (!entry) return;
    entry.part.angle += 15;
    entry.sprite.root.setRotation((entry.part.angle * Math.PI) / 180);
    audio.rotate();
    this.repositionHandles();
  }

  // ---------------------------------------------------------------- run

  private run(): void {
    if (this.mode !== 'build') return;
    this.deselect();
    this.hideBuildUi();
    this.mode = 'running';
    this.world = buildWorld(this.level, this.placed.map((e) => e.part));
    this.accumulatorMs = 0;
    this.simSeconds = 0;
    this.stallFrames = 0;
    this.squash = 0;
    this.trail = [{ x: this.level.acornStart.x, y: this.level.acornStart.y }];
    this.acorn.setPosition(this.level.acornStart.x, this.level.acornStart.y);
    this.acorn.setScale(1);
    this.acornSpin = 0;
    for (const e of this.placed) {
      if (e.sprite.blades) e.sprite.blades.setTexture(this.reducedMotion ? 'fan-blades' : 'fan-blades-fast');
    }
    audio.unlock();
    audio.setMachine({ running: true, speed: 0, fan: false, wind: false, windForce: 0 });
  }

  /**
   * Backspace — run it again (design doc §10). After a miss the board is already back in
   * build mode and this is just ▶; after a *win* the level is sitting on its next arrow, and
   * a kid who wants to watch their machine work one more time gets to, without leaving and
   * re-entering the level.
   */
  private rerun(): void {
    if (this.mode === 'done') {
      this.primary.setIcon('play');
      this.mode = 'build';
    }
    this.run();
  }

  private hideBuildUi(): void {
    this.primary.image.setVisible(false);
    this.setDockVisible(false);
  }

  private showBuildUi(): void {
    this.primary.image.setVisible(true);
    this.setDockVisible(true);
  }

  private slowMoFactor(): number {
    const a = this.world!.acorn.position;
    const dx = a.x - this.level.nest.x;
    const dy = a.y - this.level.nest.y;
    return Math.hypot(dx, dy) < 220 ? 0.4 : 1;
  }

  private updateRunVisuals(): void {
    if (!this.world) return;
    const a = this.world.acorn.position;
    const v = this.world.acorn.velocity;
    const speed = Math.hypot(v.x, v.y) * 60;
    this.acorn.setPosition(a.x, a.y);
    this.updateAcornShadow();

    if (!this.reducedMotion) {
      this.acornSpin += (v.x * 60 * (16.7 / 1000)) / ACORN_RADIUS;
      this.acorn.setRotation(this.acornSpin);
      // Squash decays back to round; a spring hit sets it (design doc §7a).
      this.squash *= 0.86;
      this.acorn.setScale(1 + this.squash * 0.5, 1 - this.squash * 0.42);
    }

    // The nest lights up as the acorn nears it — the target announcing itself.
    const dist = Math.hypot(a.x - this.level.nest.x, a.y - this.level.nest.y);
    this.nestHalo.setAlpha(Phaser.Math.Clamp(1 - dist / 260, 0, 1) * 0.85);

    let seesawIdx = 0;
    for (const entry of this.placed) {
      if (entry.part.kind === 'fan' && entry.sprite.blades) {
        entry.sprite.blades.rotation += this.reducedMotion ? 0.08 : 0.32;
      }
      if (entry.part.kind === 'seesaw') {
        const plank = this.world.seesaws[seesawIdx++]?.plank;
        if (plank) {
          entry.sprite.root.setPosition(plank.position.x, plank.position.y);
          entry.sprite.root.setRotation(plank.angle);
        }
      }
    }

    const hasFan = this.placed.some((e) => e.part.kind === 'fan');
    const inWind = this.level.wind !== undefined;
    const windForce = this.level.wind ? (Array.isArray(this.level.wind) ? this.level.wind[0]!.force : this.level.wind.force) : 0;
    audio.setMachine({ running: true, speed, fan: hasFan, wind: inWind, windForce });
  }

  private endRun(outcome: NonNullable<ReturnType<typeof stepWorld>['outcome']>): void {
    this.mode = 'done';
    audio.setMachine({ running: false, speed: 0, fan: false, wind: false, windForce: 0 });
    this.showBuildUi();
    this.nestHalo.setAlpha(0);
    for (const e of this.placed) {
      if (e.sprite.blades) e.sprite.blades.setTexture('fan-blades');
    }

    if (outcome === 'success') {
      audio.chime();
      this.failStreak = 0;
      this.acorn.setPosition(this.level.nest.x, this.level.nest.y - 4);
      this.acorn.setRotation(0);
      this.acorn.setScale(1);
      this.updateAcornShadow();
      this.bloom();
      this.store.completeLevel(this.level.id, this.userParts);
      this.primary.setIcon('next');
    } else {
      audio.pop();
      this.showGhostTrail();
      this.acorn.setPosition(this.level.acornStart.x, this.level.acornStart.y);
      this.acorn.setRotation(0);
      this.acorn.setScale(1);
      this.updateAcornShadow();
      this.mode = 'build';
      this.failStreak++;
      if (this.failStreak >= EASE_AFTER_FAILS && this.ease < EASE_MAX) {
        this.failStreak = 0;
        this.openTheValve();
      }
    }
    this.world = null;
  }

  /**
   * The anti-rage-quit valve (design doc §6d/§8): after three misses in a row the same board
   * comes back one step easier — a narrower pit, a shorter wall, a softer wind. It is
   * deliberately quiet: no message, no sound, no "here, let me help". The kid's parts stay
   * exactly where they put them, because the whole point is that their next attempt is the
   * one that works, and a board that reset itself would take that away.
   */
  private openTheValve(): void {
    this.ease++;
    this.level = levelFor(this.level.id, this.ease);
    this.drawBoard();
    this.acorn.setPosition(this.level.acornStart.x, this.level.acornStart.y);
    this.updateAcornShadow();
    // The dock is rebuilt because the level object changed identity, not because its
    // contents can differ — no dial touches `allowedParts`.
    this.buildDock();
  }

  /**
   * The ghost of the failed run (design doc §6c) — the answer key. Drawn as a string of soft
   * dots rather than a hard polyline, so it reads as the path the acorn took, and held for
   * two seconds rather than one, because it is the thing the kid is supposed to study.
   */
  private showGhostTrail(): void {
    const dots: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < this.trail.length; i += 4) {
      const p = this.trail[i]!;
      const t = i / Math.max(1, this.trail.length - 1);
      const dot = this.clip(this.add.image(p.x, p.y, 'trail-dot'))
        .setDepth(D.trail)
        .setScale(0.5 + t * 0.6)
        .setAlpha(0.25 + t * 0.6);
      dots.push(dot);
    }
    this.tweens.add({
      targets: dots,
      alpha: 0,
      duration: 2000,
      delay: 400,
      onComplete: () => dots.forEach((d) => d.destroy()),
    });
  }

  private bloom(): void {
    audio.bloom();
    const cx = this.level.nest.x;
    const cy = this.level.nest.y - 6;

    const halo = this.clip(this.add.image(cx, cy, 'nest-halo')).setDepth(D.bloom - 1).setAlpha(0).setBlendMode(Phaser.BlendModes.SCREEN);
    this.tweens.add({ targets: halo, alpha: 0.9, scale: 1.3, duration: 420, yoyo: true, onComplete: () => halo.destroy() });

    const n = this.reducedMotion ? 6 : 14;
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI * 2) / n - Math.PI / 2;
      const petal = this.clip(this.add.image(cx, cy, `petal-${i % PETALS.length}`))
        .setRotation(a + Math.PI / 2)
        .setDepth(D.bloom);
      const dist = this.reducedMotion ? 34 : 66 + (i % 3) * 18;
      this.tweens.add({
        targets: petal,
        x: cx + Math.cos(a) * dist,
        y: cy + Math.sin(a) * dist,
        rotation: a + Math.PI / 2 + (this.reducedMotion ? 0 : 1.2),
        alpha: 0,
        scale: 1.25,
        duration: this.reducedMotion ? 650 : 1000,
        ease: 'Cubic.Out',
        onComplete: () => petal.destroy(),
      });
    }
    this.showStars();
  }

  private showStars(): void {
    const starterCount = this.level.starter.length;
    const minParts = Math.max(0, this.level.solution.length - starterCount);
    const stars = this.userParts <= minParts ? 3 : this.userParts <= minParts + 1 ? 2 : 1;
    const y = Phaser.Math.Clamp(this.level.nest.y - 86, 50, BOARD_H - 50);
    for (let i = 0; i < 3; i++) {
      const x = this.level.nest.x + (i - 1) * 50;
      const earned = i < stars;
      const star = this.clip(this.add.image(x, y, earned ? 'star' : 'star-empty')).setDepth(D.bloom + 1).setScale(0);
      this.tweens.add({ targets: star, scale: 1.25, ease: 'Back.Out', duration: 380, delay: i * 130 });
    }
  }

  // ---------------------------------------------------------------- keyboard

  private rebuildFocusables(): void {
    const list: Array<{ type: 'slot' | 'part'; index: number }> = [];
    for (let i = 0; i < this.slots.length; i++) list.push({ type: 'slot', index: i });
    for (let i = 0; i < this.placed.length; i++) list.push({ type: 'part', index: i });
    this.focusables = list;
    if (this.focusIndex >= list.length) this.focusIndex = list.length > 0 ? 0 : -1;
  }

  private drawFocusRing(): void {
    this.focusRing?.destroy();
    this.focusRing = null;
    const f = this.focusables[this.focusIndex];
    if (!f) return;
    let x = 0;
    let y = 0;
    let r = 40;
    if (f.type === 'slot') {
      const slot = this.slots[f.index];
      if (!slot) return;
      x = slot.tile.x;
      y = slot.tile.y;
      r = TILE / 2 + 8;
    } else {
      const e = this.placed[f.index];
      if (!e) return;
      x = e.part.x;
      y = e.part.y;
      r = Math.max(partGeometry(e.part.kind).width / 2, 34) + 14;
    }
    const ring = this.add.graphics().setDepth(D.handle - 1);
    ring.lineStyle(4, 0xffffff, 0.95).strokeCircle(x, y, r);
    ring.lineStyle(2, 0xffd54f, 0.9).strokeCircle(x, y, r + 5);
    this.focusRing = ring;
  }

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (this.paused) {
      this.onPauseKey(e);
      return;
    }
    if (this.keyboardGhost) {
      this.onGhostKey(e);
      return;
    }
    switch (e.code) {
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown':
        this.cycleFocus(e.code === 'ArrowRight' || e.code === 'ArrowDown' ? 1 : -1);
        break;
      case 'Enter':
      case 'Space':
        this.activateFocus();
        break;
      case 'KeyR':
        if (this.selectedIndex >= 0) this.rotateSelected();
        break;
      case 'KeyX':
        if (this.selectedIndex >= 0) this.removePartAt(this.selectedIndex);
        break;
      case 'Backspace':
        this.rerun();
        break;
      case 'KeyP':
      case 'Escape':
        this.togglePause();
        break;
      case 'KeyM':
        this.toggleMute();
        break;
    }
  }

  private cycleFocus(dir: number): void {
    if (this.focusables.length === 0) return;
    this.deselect();
    this.focusIndex = (this.focusIndex + dir + this.focusables.length) % this.focusables.length;
    this.drawFocusRing();
  }

  private activateFocus(): void {
    const f = this.focusables[this.focusIndex];
    if (!f) {
      if (this.mode === 'build') this.run();
      else if (this.mode === 'done') this.goNext();
      return;
    }
    if (f.type === 'slot') {
      const slot = this.slots[f.index];
      if (!slot) return;
      this.startKeyboardGhost(slot.kind, f.index);
    } else {
      this.selectPart(f.index);
      this.drawFocusRing();
    }
  }

  private startKeyboardGhost(kind: PartKind, slot: number): void {
    const sprite = createPartSprite(this, kind);
    const gx = Math.max(120, Math.min(BOARD_W - 120, this.level.acornStart.x + 220));
    const gy = Math.max(120, Math.min(BOARD_H - 120, this.level.nest.y - 40));
    sprite.root.setPosition(gx, gy);
    sprite.root.setDepth(D.handle);
    sprite.root.setAlpha(0.92);
    sprite.root.setRotation((defaultAngle(kind) * Math.PI) / 180);
    const marker = this.add.image(gx, gy, 'drop-no').setDepth(D.handle - 1);
    this.keyboardGhost = { kind, slot, x: gx, y: gy, sprite, marker };
    this.focusRing?.destroy();
    this.focusRing = null;
    this.refreshGhostMarker();
  }

  private refreshGhostMarker(): void {
    const g = this.keyboardGhost;
    if (!g) return;
    const candidate: PlacedPart = { kind: g.kind, x: g.x, y: g.y, angle: defaultAngle(g.kind) };
    const valid = isPlacementValid(this.level, candidate, this.placed.map((p) => p.part));
    g.marker.setTexture(valid ? 'drop-ok' : 'drop-no');
    g.marker.setPosition(g.x, g.y);
    g.sprite.root.setAlpha(valid ? 0.92 : 0.55);
  }

  private onGhostKey(e: KeyboardEvent): void {
    const g = this.keyboardGhost!;
    switch (e.code) {
      case 'ArrowLeft':
        g.x = Math.max(20, g.x - KEYBOARD_STEP);
        break;
      case 'ArrowRight':
        g.x = Math.min(BOARD_W - 20, g.x + KEYBOARD_STEP);
        break;
      case 'ArrowUp':
        g.y = Math.max(20, g.y - KEYBOARD_STEP);
        break;
      case 'ArrowDown':
        g.y = Math.min(BOARD_H - 20, g.y + KEYBOARD_STEP);
        break;
      case 'Enter':
      case 'Space': {
        const candidate: PlacedPart = { kind: g.kind, x: g.x, y: g.y, angle: defaultAngle(g.kind) };
        g.sprite.root.destroy();
        g.marker.destroy();
        this.keyboardGhost = null;
        if (isPlacementValid(this.level, candidate, this.placed.map((p) => p.part))) {
          this.placeFromShelf(candidate);
        } else {
          audio.pop();
        }
        return;
      }
      case 'Escape':
        g.sprite.root.destroy();
        g.marker.destroy();
        this.keyboardGhost = null;
        return;
    }
    g.sprite.root.setPosition(g.x, g.y);
    this.refreshGhostMarker();
  }

  // ---------------------------------------------------------------- pause

  private togglePause(): void {
    this.paused = !this.paused;
    if (this.paused) {
      // A frozen simulation must sound frozen: `update` stops stepping the world, but the
      // rolling/fan/wind loops are Web Audio and would keep humming under the menu.
      audio.setMachine({ running: false, speed: 0, fan: false, wind: false, windForce: 0 });
      this.showPause();
    } else {
      this.hidePause();
    }
  }

  private showPause(): void {
    if (this.pauseMenu) return;
    // EVERYTHING goes in the container. Text added straight to the scene (as the title and
    // the four labels were until 2026-08-14) survives `hidePause`, so resuming left the
    // whole menu painted over the board.
    const menu = this.add.container(0, 0).setDepth(D.modal);
    const cx = CANVAS_W / 2;
    const cy = CANVAS_H / 2;

    menu.add(this.add.image(0, 0, 'scrim').setOrigin(0, 0).setInteractive());
    menu.add(this.add.image(cx - 254 - 24, cy - 210 - 24, 'pause-panel').setOrigin(0, 0));
    menu.add(
      this.add
        .text(cx, cy - 150, t('ui.paused'), { fontFamily: FONT, fontSize: '42px', color: INK.deep, fontStyle: 'bold' })
        .setOrigin(0.5),
    );

    const items: Array<{ label: () => string; toggle?: () => boolean; fn: () => void }> = [
      { label: () => t('ui.resume'), fn: () => this.togglePause() },
      { label: () => t('ui.map'), fn: () => this.leave() },
      {
        label: () => t('ui.sound'),
        toggle: () => !audio.muted,
        fn: () => this.toggleMute(),
      },
      {
        label: () => t('ui.motion'),
        toggle: () => this.reducedMotion,
        fn: () => {
          this.reducedMotion = !this.reducedMotion;
          this.game.registry.set('reducedMotion', this.reducedMotion);
          this.store.update((p) => {
            p.settings.reducedMotion = this.reducedMotion;
          });
        },
      },
    ];

    this.pauseRows = [];
    this.pauseIndex = 0;
    items.forEach((item, i) => {
      const y = cy - 62 + i * 68;
      menu.add(this.add.image(cx, y, 'row-idle'));
      const plate = this.add.image(cx, y, 'row-hot').setAlpha(0);
      const label = this.add
        .text(item.toggle ? cx - 168 : cx, y, item.label(), {
          fontFamily: FONT,
          fontSize: '28px',
          color: INK.body,
          fontStyle: 'bold',
        })
        .setOrigin(item.toggle ? 0 : 0.5, 0.5);
      const knob = item.toggle ? this.add.image(cx + 140, y, item.toggle() ? 'switch-on' : 'switch-off') : null;

      const refresh = (): void => {
        label.setText(item.label());
        if (knob && item.toggle) knob.setTexture(item.toggle() ? 'switch-on' : 'switch-off');
      };

      plate.setInteractive({ useHandCursor: true });
      plate.on('pointerover', () => {
        this.pauseIndex = i;
        this.updatePauseSelection();
      });
      plate.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation();
        item.fn();
        if (this.pauseMenu) refresh();
      });

      menu.add(plate);
      menu.add(label);
      if (knob) menu.add(knob);
      this.pauseRows.push({ plate, label, knob, refresh, fn: item.fn });
    });

    this.pauseMenu = menu;
    this.updatePauseSelection();
  }

  private hidePause(): void {
    this.pauseMenu?.destroy();
    this.pauseMenu = null;
    this.pauseRows = [];
  }

  private onPauseKey(e: KeyboardEvent): void {
    switch (e.code) {
      case 'ArrowUp':
      case 'ArrowDown':
        this.pauseIndex = Phaser.Math.Clamp(this.pauseIndex + (e.code === 'ArrowDown' ? 1 : -1), 0, this.pauseRows.length - 1);
        this.updatePauseSelection();
        break;
      case 'Enter':
      case 'Space': {
        const row = this.pauseRows[this.pauseIndex];
        if (row) {
          row.fn();
          if (this.pauseMenu) row.refresh();
        }
        break;
      }
      case 'Escape':
      case 'KeyP':
        this.togglePause();
        break;
    }
  }

  private updatePauseSelection(): void {
    this.pauseRows.forEach((row, i) => {
      const on = i === this.pauseIndex;
      row.plate.setAlpha(on ? 1 : 0);
      row.label.setColor(on ? INK.onAccent : INK.body);
    });
  }

  // ---------------------------------------------------------------- update

  override update(_time: number, delta: number): void {
    this.meadow.step(delta);

    // Belt and braces. Everything above routes a release back here, but a drag that somehow
    // outlives its pointer wedges the level — `beginDrag` and `beginMove` both refuse to
    // start while one is open — and that is too costly a failure to leave resting on getting
    // the event wiring exactly right. If nothing is held down, nothing is being dragged.
    // `manager.pointers` rather than `activePointer`: with touch enabled, a second finger can
    // become the active pointer while the first is still holding the part, and testing only
    // the active one would cancel a drag that is genuinely in progress.
    if (this.drag || this.moveDrag || this.rotateDrag) {
      const held = this.input.manager.pointers.some((p) => p.isDown);
      if (!held) this.cancelPointerWork();
    }

    if (this.paused) return;
    if (this.drag) return;
    if (this.mode === 'running' && this.world) {
      const scale = this.slowMoFactor();
      this.accumulatorMs += delta * scale;
      while (this.accumulatorMs >= DT_MS) {
        this.accumulatorMs -= DT_MS;
        const r = stepWorld(this.world, this.simSeconds, this.stallFrames);
        this.simSeconds = r.seconds;
        this.stallFrames = r.stallFrames;
        this.trail.push({ x: r.acornPos.x, y: r.acornPos.y });
        // The spring's boing, pitched by how hard the acorn hit it (design doc §9). The sim
        // reports the impact; a renderer cannot see one from the outside. The same number
        // drives the squash, so the acorn visibly takes the hit it just made a sound about.
        for (const impact of r.springHits) {
          const force = Math.min(1, impact / 700);
          audio.boing(force);
          this.squash = Math.max(this.squash, force * 0.55);
        }
        if (r.outcome) {
          this.endRun(r.outcome);
          return;
        }
        if (this.simSeconds >= RUN_CAP) {
          this.endRun('timeout');
          return;
        }
      }
      this.updateRunVisuals();
    }
  }
}
