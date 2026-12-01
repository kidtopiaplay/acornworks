![Acorn Works](banner.webp)

# Acorn Works

Build a little machine of ramps, springs, fans, seesaws and speed pads that carries a scattered
acorn home to its nest. Made for KidtopiaPlay, this physics puzzle has fifteen levels
and supports English and Spanish.

[Play Acorn Works in your browser](https://kidtopiaplay.com/play/acornworks/).

**Learning track, primary. Ages 6–10.** The skill is predicting where the acorn will go —
reading a hillside and a set of parts and anticipating a trajectory under gravity, bounce and
wind. Every level is a `predict → place → run → watch → adjust` loop, so the prediction is not
bolted onto the game, it *is* the game.

## What makes it different

**matter.js does not roll, and that reshaped every level.** A circle on a slope with real
friction sits frozen, and one with low friction drifts *uphill* at about 200 px/s². So there are
no slopes: all terrain is axis-aligned, the acorn slides at friction 0 and keeps the speed it was
launched with, and a level's job is to throw it rather than to let gravity gather it. What a kid
sees still reads as rolling, because `PlayScene` spins the sprite by its own velocity. The
knock-on is that a plain slide must never reach the nest unaided, so every nest is gated by
geometry — a killing gap, a wall taller than v²/1852, or a wind lane that pins the acorn (design
doc §16a). The ramp turned out to be a bridge rather than a gap-crosser for the same reason:
climbing its own surface eats the speed, so it lifts the acorn 4–14 px and can never out-throw
it (§16b).

**Levels are table rows, and the generator solves its own output.** A level is a row — terrain
profile, parts allowed, gap and height, difficulty dials — and `validate.levels.test.ts` replays
all fifteen of them at all three ease steps in both directions: the canonical solution still has
to land, and the same board with no parts still has to fail. Adding a level means adding a row,
and a bad row fails `npm test` rather than a kid's session (§B).

**The game gets easier without saying so.** Three misses in a row silently open the level one
step, leaving the kid's parts exactly where they put them — the failure that makes a child quit
is a level that feels impossible, and that is the one thing the dials exist to prevent. Which
direction counts as easier had to be measured rather than guessed: on the seesaw levels the acorn
arrives on a fixed arc, so moving the nest *nearer* shrank the landing window from 30 of 65
placements to 22, and on level 14 the nest moves *away*, because the speed pad throws long and a
farther nest widened tolerance from 62% to 69%. Level 15 has no dial at all and says so in code
(§6d, §16c).

**Every pixel is drawn into a canvas at boot.** Gloss is a multi-stop gradient, glow is a
gaussian blur, and light adds rather than covers — Phaser's `Graphics` API can express none of
the three, which is why the first build looked flat. `src/render/aero.ts` is the toolkit
(`glassRect`, `glassCircle`, `bubble`, `glow`, `specular`, `innerShadow`, `blurred`); every call
runs once at boot into a baked texture, so the run loop still only moves and rotates sprites
(§17a).

**Zero words on the play screen.** Parts are pictograms, ▶ is a triangle, the level map is a
trail of nests, and progress is a strip of pips rather than a number. The game is playable with
every string blanked out — the only text anywhere is the menu, the how-to card and the pause
overlay (§11).

**Zero asset files.** No images, no audio, no fonts — not one. Every texture is drawn with
Canvas2D at boot and every sound is synthesized with Web Audio, so there is nothing to license
and nothing to load. `scripts/check-licenses.mjs` is two gates in one: it fails the build if an
asset file appears under `src/`, `public/` or `dist/`, and equally if an installed dependency
carries a licence outside the free/open-source list. It runs as the last step of `npm run build`.
The one casualty is the site's Nunito — a `.woff2` fails that gate and a Google Fonts `@import`
is a network call the vendor gate greps for — so the stack asks for Nunito and falls back to
Trebuchet MS (§17f).

## Controls

| | |
|---|---|
| drag | pull a part off the dock onto the hillside |
| tap a placed part | select it — a rotate dial and a remove `×` appear beside it |
| drag a placed part | move it; tap versus drag is decided by how far the pointer travelled |
| `▶` | run the machine — and from the menu, one tap on Play lands on your next unsolved level |
| arrows · `Enter` `Space` | move the focus across dock and board · grab, drop, or run with nothing selected |
| `R` · `X` · `Backspace` | rotate the selection · remove it · run it again after a pop |
| `P` · `ESC` · `M` · `H` | pause · pause and back · mute · how to play, from the menu |

Keyboard alone is complete, which is the school-Chromebook case (design doc §10). English and
Spanish, following `localStorage['kidtopia:lang']` if the site set it — the game reads that key
and never writes it, because a game changing the whole site's language would be a surprise.
Progress is one flat object at `localStorage['acornWorks.progress']`; losing it costs levels and
nothing else.

## Development

```bash
npm ci
npm run dev            # http://localhost:5177
npm test               # vitest — 120 tests
npm run validate       # just the level table: 15 levels × 3 ease steps, solvable with parts and not without
npm run typecheck      # tsc --noEmit
npm run build          # tsc, then vite, then the licence and zero-asset gate
npm run smoke:input    # real mouse events over CDP — the input ship gate
```

Set `BROWSER=/path/to/chrome` if the input smoke test cannot find Chrome or Chromium.

`make help` lists the same targets. `base: './'` in `vite.config.ts` is load-bearing: the same
`dist/` has to run at the root under `npm run preview` and under `/g/acornworks/` once the site
vendors it.

`scripts/smoke.input.mjs` is the ship gate, and it exists because a whole class of bug here is
invisible to everything else. It spawns its own dev server, boots headless Chrome, and drives
**real mouse events over CDP** in a window whose aspect deliberately does not match the canvas,
so the letterbox margin is real. It asserts that a drag out of the dock places a part; that a
release over a HUD button leaves no drag open — `makeButton`'s `stopPropagation()` used to eat
the `POINTER_UP` that ends a drag, and `beginDrag` refuses to start while one is open, so a
single clumsy drop wedged the level permanently; that a release outside the canvas, which arrives
as `POINTER_UP_OUTSIDE`, closes the drag too; that tap and drag on a placed part stay apart; and
that one tap on Play reaches the board. None of that is visible to `npm test`, because it is all
event wiring and `src/sim/` is pure — and none of it is visible to a screenshot either, which
shows a correct-looking tile whose hit area is somewhere else entirely (§17g).

## Layout

```
src/core/      the seeded RNG — the validator and the game agree because the numbers do
src/sim/       the pure half: the matter.js world, the level table, the types — imports no Phaser
src/render/    Canvas2D baked at boot: aero, background, hud, layout, palette, parts, terrain, textures
src/scenes/    Boot, Menu, Map, Play — the only place Phaser and the sim meet
src/systems/   synthesized audio, and the localStorage save
src/i18n/      the string tables (English is the type; Spanish must cover it)
```

Twenty-seven TypeScript files, 6675 lines. `src/sim/` imports nothing from Phaser and touches no
DOM, so the interesting half runs in Node — which is where nearly all 120 tests live, and why
fifteen levels can be proved solvable without a display. The board keeps the sim's exact
(0,0)–(1280,720) space and the chrome lives *outside* it: the canvas is grown by a control bar
below and a parts dock beside rather than the field shrunk, because §10 asks that no part of the
board is ever covered and six of the fifteen levels put their nest at y=626 or lower (§17b).

## Credits

First-party game for KidtopiaPlay, © the site owner. Nothing third-party ships inside it — there
are no asset files at all, and the two runtime dependencies, Phaser 3 and matter.js, are MIT,
as verified by `npm run check:licenses`. The banner is original generated artwork for Acorn Works.
