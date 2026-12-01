// Input smoke test: boot the built game in headless Chrome and drive it with REAL mouse
// events over CDP, because the 2026-08-14 drag bugs were invisible to every other gate.
//
//   node scripts/smoke.input.mjs
//
// What it pins down, and why each one is here:
//
//   1. A part drags out of the dock onto the board.
//   2. A drag RELEASED OVER A HUD BUTTON does not wedge the level. Phaser's
//      InputPlugin.processUpEvents gates the scene-wide POINTER_UP behind
//      `!_eventData.cancelled`, and `makeButton` used to call stopPropagation() on its up
//      event — so releasing a dragged part over ▶ ate the only event that ends a drag.
//      `beginDrag` refuses to start while one is open, so EVERY later drag died too.
//   3. A drag released OUTSIDE THE CANVAS does not wedge it either. Scale.FIT letterboxes,
//      so the margin is outside the canvas element and Phaser sends POINTER_UP_OUTSIDE
//      instead of POINTER_UP — a second, independent way to lose the release, and the easy
//      one to hit with a mouse.
//   4. Tapping a placed part selects it; dragging one moves it. These share a handler and
//      the difference is pointer travel, so a regression in one silently breaks the other.
//   5. The main menu: Play reaches the board in ONE tap and lands on the kid's next unsolved
//      level, How to play opens and closes, and the keyboard alone can do both. The one-tap
//      property is the whole justification for having a menu at all (design doc §17h), so it
//      is worth a test rather than a promise.
//   6. The keyboard door: the canvas is focusable, named, focused on arrival, and a REAL
//      dispatched ArrowDown/Enter starts a level. Added after the 2026-09-03 accessibility
//      audit filed this game as pointer-required — which it was, from outside: all three
//      scenes read the keyboard, but Phaser leaves the canvas at tabIndex -1, so a player
//      Tabbing through the /play page had nothing inside the iframe to land on. Note that
//      check 5 calls `onKey` directly and so could never have caught it; only a key event
//      the browser itself dispatches proves the delivery path.
//
// The unit suite cannot see any of this: it is all event wiring, and sim/ is pure.
// Serves dist/ itself, so it works from a fresh clone.

import { writeFile } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const CHROME = process.env.BROWSER ?? findChrome();

function findChrome() {
  const candidates = [
    ...(() => {
      const cache = join(process.env.HOME ?? '', '.cache/puppeteer/chrome');
      try {
        return readdirSync(cache)
          .sort()
          .reverse()
          .map((v) => join(cache, v, 'chrome-linux64/chrome'));
      } catch {
        return [];
      }
    })(),
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    console.error('no Chrome found — set BROWSER=/path/to/chrome');
    process.exit(1);
  }
  return found;
}

const PORT = 5179;
const CDP_PORT = 9225;
const PROFILE = join(tmpdir(), `acorn-input-${process.pid}`);

// Driven against a DEV server, not dist/, and that is deliberate. Every assertion below
// reads live scene state through `window.game`, which main.ts exposes only under
// `import.meta.env.DEV` — and a debug handle on the shipped bundle is not worth buying a
// slightly more faithful test with. The input wiring under test is the same source either
// way; what differs between dev and prod here is minification, which cannot move a hit box.
// Clear a dev server left behind by an interrupted run before claiming the port. With
// --strictPort vite refuses to start rather than drift to another port, so a single killed
// run would otherwise break every run after it until someone found the stray process.
try {
  execSync(`pkill -f "vite --port ${PORT}"`);
  execSync('sleep 1');
} catch {
  /* nothing to clear */
}

const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
let viteOut = '';
vite.stdout.on('data', (d) => (viteOut += d));
vite.stderr.on('data', (d) => (viteOut += d));
const server = { close: () => vite.kill() };

// The dev server and Chrome are children of this process; an early exit or a throw would
// otherwise leave both running and the port held, which breaks the NEXT run rather than this
// one — the worst kind of test flake to debug.
let cleanedUp = false;
const cleanup = () => {
  if (cleanedUp) return;
  cleanedUp = true;
  try { vite.kill('SIGKILL'); } catch { /* already gone */ }
  try { chromeProc?.kill('SIGKILL'); } catch { /* not started */ }
};
process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM', 'uncaughtException', 'unhandledRejection']) {
  process.on(sig, (err) => {
    if (err instanceof Error) console.error(err.stack ?? String(err));
    cleanup();
    process.exit(1);
  });
}
let chromeProc = null;

for (let i = 0; i < 60; i++) {
  try {
    const res = await fetch(`http://localhost:${PORT}/`);
    if (res.ok) break;
  } catch {
    /* not up yet */
  }
  await new Promise((r) => setTimeout(r, 200));
}
if (!viteOut.includes('ready in') && !viteOut.includes('Local:')) {
  console.error(`vite dev server never came up on :${PORT}`);
  console.error(viteOut.slice(0, 800));
  vite.kill();
  process.exit(1);
}

try {
  execSync(`pkill -f "remote-debugging-port=${CDP_PORT}"`);
} catch {
  /* none running */
}

const chrome = (chromeProc = spawn(CHROME, [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu',
  // Deliberately NOT the canvas aspect (1508x816 ≈ 1.85): a letterboxed window is what puts
  // dead margin outside the canvas element, which is the ground truth for check 3.
  '--window-size=1200,900',
  `--user-data-dir=${PROFILE}`,
  `--remote-debugging-port=${CDP_PORT}`,
  `http://localhost:${PORT}/`,
]));
let chromeOut = '';
chrome.stdout.on('data', (d) => (chromeOut += d));
chrome.stderr.on('data', (d) => (chromeOut += d));

let targets;
for (let i = 0; i < 50; i++) {
  try {
    targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
    if (targets.some((t) => t.type === 'page')) break;
  } catch {
    /* not up yet */
  }
  await new Promise((r) => setTimeout(r, 200));
}
const page = targets?.find((t) => t.type === 'page');
if (!page) {
  console.error('chrome never exposed a CDP page target');
  console.error(chromeOut.slice(0, 1500));
  chrome.kill();
  server.close();
  process.exit(1);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = () => reject(new Error('websocket failed'));
});

let msgId = 0;
const pending = new Map();
const problems = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    problems.push(`console.${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    problems.push(`exception: ${msg.params.exceptionDetails.text}`);
  }
};
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++msgId;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (res.result?.exceptionDetails) {
    problems.push(`evaluate error: ${res.result.exceptionDetails.text}`);
    return undefined;
  }
  return res.result?.result?.value;
};

await send('Runtime.enable');
await send('Page.enable');

// ---- canvas ⇄ page coordinates ---------------------------------------------
//
// Every assertion below is written in the game's own 1508x816 space and converted here.
// Doing it the other way round would bake this window size into the test.

const readRect = () =>
  evaluate(`(() => {
    const c = document.querySelector('canvas');
    if (!c || !window.game) return null;
    const r = c.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, cw: c.width, ch: c.height };
  })()`);

/** Wait for Phaser to have booted and painted a canvas. */
const waitForCanvas = async () => {
  for (let i = 0; i < 60; i++) {
    const r = await readRect();
    if (r && r.w > 0) return r;
    await new Promise((res) => setTimeout(res, 200));
  }
  return null;
};

let rect = await waitForCanvas();
if (!rect) {
  console.error('the game never produced a canvas');
  console.error(problems.slice(0, 5).join('\n'));
  chrome.kill();
  server.close();
  process.exit(1);
}
const toPage = (gx, gy) => ({
  x: Math.round(rect.x + (gx / rect.cw) * rect.w),
  y: Math.round(rect.y + (gy / rect.ch) * rect.h),
});

const mouse = async (type, gx, gy, opts = {}) => {
  const p = opts.raw ? { x: gx, y: gy } : toPage(gx, gy);
  await send('Input.dispatchMouseEvent', {
    type,
    x: p.x,
    y: p.y,
    button: 'left',
    buttons: opts.buttons ?? (type === 'mouseReleased' ? 0 : 1),
    clickCount: 1,
  });
};

/** Drag with intermediate moves — one jump would not exercise pointermove at all. */
const drag = async (from, to, opts = {}) => {
  await mouse('mouseMoved', from[0], from[1], { buttons: 0 });
  await mouse('mousePressed', from[0], from[1]);
  for (let i = 1; i <= 6; i++) {
    await mouse('mouseMoved', from[0] + ((to[0] - from[0]) * i) / 6, from[1] + ((to[1] - from[1]) * i) / 6);
    await tick(2);
  }
  if (opts.releaseRaw) await mouse('mouseReleased', opts.releaseRaw[0], opts.releaseRaw[1], { raw: true });
  else await mouse('mouseReleased', to[0], to[1]);
  await tick(4);
};

/**
 * A REAL key press, dispatched by the browser rather than handed to `onKey` by hand.
 *
 * The difference is the whole point of check 6. Calling `scene.onKey({ code })` proves the
 * switch statement is right and nothing else; it cannot tell you whether Phaser is delivering
 * keystrokes to that handler at all, which is the half that a keyboard-only player depends on.
 */
const key = async (code, keyCode, k = code) => {
  for (const type of ['rawKeyDown', 'keyUp']) {
    await send('Input.dispatchKeyEvent', {
      type,
      code,
      key: k,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    });
  }
  await tick(6);
};

/** Advance the game loop by hand: RAF is throttled in a headless/background tab. */
const tick = (frames = 8) =>
  evaluate(`(() => { const g = window.game; for (let i = 0; i < ${frames}; i++) g.loop.step(performance.now() + i * 16.7); return true; })()`);

const play = () => evaluate(`(() => {
  const s = window.game.scene.getScene('Play');
  if (!s || !s.scene.isActive()) return null;
  return {
    placed: s.placed.length,
    userParts: s.userParts,
    slots: s.slots.length,
    dragOpen: !!s.drag,
    moveOpen: !!s.moveDrag,
    selected: s.selectedIndex,
    parts: s.placed.map(e => ({ kind: e.part.kind, x: Math.round(e.part.x), y: Math.round(e.part.y) })),
  };
})()`);

/** Live centre of a dock tile, in game coordinates. The dock is re-laid-out and re-centred
 *  every time a slot is consumed, so a coordinate captured earlier is worthless. */
const tileAt = async (i = 0) => {
  const p = await evaluate(`(() => { const s = window.game.scene.getScene('Play');
    const t = s.slots[${i}]; return t ? { x: t.tile.x, y: t.tile.y } : null; })()`);
  return p ? [p.x, p.y] : null;
};

/** Re-enter the level so the dock is full again. Level 14 only carries two parts, and each
 *  phase below spends some. */
const resetLevel = async () => {
  await evaluate(`window.game.scene.getScene('Play').scene.restart({ id: 14 })`);
  await tick(60);
};

const fails = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail && !ok ? ` — ${detail}` : ''}`);
  if (!ok) fails.push(name);
};

// ---- 5. the main menu (design doc §17h) -------------------------------------

await evaluate(`localStorage.setItem('acornWorks.progress', JSON.stringify({
  version: 1, completedLevels: [1,2,3], unlockedParts: [], bestParts: {},
  settings: { muted: true, reducedMotion: false }
}))`);
await evaluate('location.reload()');
await new Promise((r) => setTimeout(r, 600));
rect = (await waitForCanvas()) ?? rect;
await tick(60);

const scene = () => evaluate(`window.game.scene.getScenes(true).map(s => s.scene.key).join(',')`);
check('the game boots into the menu', (await scene()) === 'Menu', await scene());

const menu = () => evaluate(`(() => { const m = window.game.scene.getScene('Menu');
  return JSON.stringify({ items: m.items.length, index: m.index, card: !!m.card }); })()`);
const m0 = JSON.parse((await menu()) ?? '{}');
check('Play is focused on arrival', m0.index === 0, `index=${m0.index}`);

// ---- 6. the keyboard door (accessibility audit, 2026-09-03) -----------------
//
// Phaser leaves its canvas at tabIndex -1, and the game ships inside an iframe on
// /play/acornworks/. A keyboard-only player Tabbing that page therefore found nothing
// inside the frame to land on, and the audit recorded the game as pointer-required even
// though all three scenes read the keyboard. src/main.ts now puts the canvas in the tab
// order and focuses it; these two checks are what keep it there.
const canvasA11y = JSON.parse(
  (await evaluate(`(() => { const c = window.game.canvas; return JSON.stringify({
    tabIndex: c.tabIndex,
    role: c.getAttribute('role'),
    label: c.getAttribute('aria-label') || '',
    focused: document.activeElement === c,
  }); })()`)) ?? '{}',
);
check('the canvas is in the tab order', canvasA11y.tabIndex === 0, `tabIndex=${canvasA11y.tabIndex}`);
check('it is an application with a name', canvasA11y.role === 'application' && canvasA11y.label.length > 0,
  `role=${canvasA11y.role} label="${canvasA11y.label}"`);
check('and it holds focus from a cold load', canvasA11y.focused === true);

await key('ArrowDown', 40);
check('a real ArrowDown moves the menu', JSON.parse(await menu()).index === 1, `index=${JSON.parse(await menu()).index}`);
await key('ArrowUp', 38);
check('and a real ArrowUp moves it back', JSON.parse(await menu()).index === 0);
await key('Enter', 13);
await tick(90);
check('a real Enter starts the game with no pointer at all',
  (await evaluate(`window.game.scene.getScene('Play').scene.isActive()`)) === true,
  `active scene: ${await scene()}`);
await evaluate(`window.game.scene.getScene('Play').scene.start('Menu')`);
await tick(60);

// How to play, by keyboard alone
await evaluate(`window.game.scene.getScene('Menu').onKey({ code: 'KeyH', repeat: false })`);
await tick(6);
check('H opens the how-to-play card', JSON.parse(await menu()).card === true);
await evaluate(`window.game.scene.getScene('Menu').onKey({ code: 'Escape', repeat: false })`);
await tick(6);
check('Escape closes it', JSON.parse(await menu()).card === false);

// How to play, by pointer — the third pill
const pill = await evaluate(`(() => { const m = window.game.scene.getScene('Menu');
  const p = m.items[2].pill; return JSON.stringify({ x: p.x, y: p.y }); })()`);
const pillPos = JSON.parse(pill);
await mouse('mouseMoved', pillPos.x, pillPos.y, { buttons: 0 });
await mouse('mousePressed', pillPos.x, pillPos.y);
await tick(3);
await mouse('mouseReleased', pillPos.x, pillPos.y);
await tick(8);
check('clicking "How to play" opens the card', JSON.parse(await menu()).card === true);
await evaluate(`window.game.scene.getScene('Menu').closeCard()`);
await tick(4);

// Play — one tap, straight onto the board, at the next unsolved level
const playPos = JSON.parse(
  (await evaluate(`(() => { const p = window.game.scene.getScene('Menu').items[0].pill;
    return JSON.stringify({ x: p.x, y: p.y }); })()`)) ?? '{}',
);
await mouse('mouseMoved', playPos.x, playPos.y, { buttons: 0 });
await mouse('mousePressed', playPos.x, playPos.y);
await tick(3);
await mouse('mouseReleased', playPos.x, playPos.y);
await tick(90);
const landed = await evaluate(`(() => { const s = window.game.scene.getScene('Play');
  return s.scene.isActive() ? s.level.id : null; })()`);
check('one tap on Play reaches the board', landed !== null, `active scene: ${await scene()}`);
check('and lands on the next unsolved level', landed === 4, `level ${landed}, wanted 4`);

// ---- boot straight into a level with a roomy dock ---------------------------

await evaluate(`localStorage.setItem('acornWorks.progress', JSON.stringify({
  version: 1, completedLevels: [1,2,3,4,5,6,7,8,9,10,11,12,13],
  unlockedParts: [], bestParts: {},
  settings: { muted: true, reducedMotion: false }
}))`);
await evaluate('location.reload()');
await new Promise((r) => setTimeout(r, 500));
rect = (await waitForCanvas()) ?? rect;
await tick(40);
await evaluate(`window.game.scene.getScene('Map').scene.start('Play', { id: 14 })`);
await tick(60);

const start = await play();
if (!start) {
  console.error('Play scene never started');
  chrome.kill();
  server.close();
  process.exit(1);
}
console.log(`\nlevel 14: ${start.slots} dock slot(s), ${start.placed} part(s) on the board\n`);

// Dock tile 1 and a clear patch of board, in game coordinates.
const BOARD_SPOT = [520, 300];
const BOARD_SPOT_2 = [700, 260];
const PLAY_BUTTON = [640, 764];

// ---- 1. a part drags out of the dock ---------------------------------------

await drag(await tileAt(0), BOARD_SPOT);
const afterFirst = await play();
check('drag from dock places a part', afterFirst.userParts === 1, `userParts=${afterFirst.userParts}`);
check('drag state is closed after release', !afterFirst.dragOpen);

// ---- 2. release over a HUD button must not wedge the level ------------------

const before = (await play()).userParts;
await drag(await tileAt(0), PLAY_BUTTON);
const afterOnButton = await play();
check('drag released on ▶ leaves no open drag', !afterOnButton.dragOpen);

await drag(await tileAt(0), BOARD_SPOT_2);
const afterRecover = await play();
check(
  'a later drag still works after releasing on ▶',
  afterRecover.userParts === before + 1,
  `userParts ${before} -> ${afterRecover.userParts}`,
);

// ---- 3. release outside the canvas must not wedge it either -----------------

await resetLevel();
await drag(await tileAt(0), [200, 300], { releaseRaw: [4, 4] });
const afterOutside = await play();
check('drag released outside the canvas leaves no open drag', !afterOutside.dragOpen);

const beforeLast = (await play()).userParts;
await drag(await tileAt(0), [420, 200]);
const afterOutsideRecover = await play();
check(
  'a later drag still works after releasing outside',
  afterOutsideRecover.userParts === beforeLast + 1,
  `userParts ${beforeLast} -> ${afterOutsideRecover.userParts}`,
);

// ---- 4. tap selects a placed part, drag moves it ----------------------------

await resetLevel();
await drag(await tileAt(0), BOARD_SPOT);
const dropped = (await play()).parts;
// CDP dispatches whole CSS pixels, which map back to fractional game coordinates.
const dropTolerance = Math.ceil(Math.max(rect.cw / rect.w, rect.ch / rect.h));
const target = dropped.findIndex((part) => (
  Math.abs(part.x - BOARD_SPOT[0]) <= dropTolerance && Math.abs(part.y - BOARD_SPOT[1]) <= dropTolerance
));
if (target < 0) {
  check('a placed part is where it was dropped', false, 'no part at the drop point');
} else {
  await evaluate(`window.game.scene.getScene('Play').deselect()`);
  await tick(4);
  await mouse('mouseMoved', ...BOARD_SPOT);
  await mouse('mousePressed', ...BOARD_SPOT);
  await tick(2);
  await mouse('mouseReleased', ...BOARD_SPOT);
  await tick(6);
  const tapped = await play();
  check('tapping a placed part selects it', tapped.selected === target, `selectedIndex=${tapped.selected}`);
  check(
    'a tap does not move the part',
    tapped.parts[target].x === dropped[target].x && tapped.parts[target].y === dropped[target].y,
    `x=${tapped.parts[target].x}, y=${tapped.parts[target].y}`,
  );

  await drag(BOARD_SPOT, [BOARD_SPOT[0] - 180, BOARD_SPOT[1] + 60]);
  const moved = await play();
  check(
    'dragging a placed part repositions it',
    Math.abs(moved.parts[target].x - (BOARD_SPOT[0] - 180)) < 3,
    `x=${moved.parts[target].x}, wanted ${BOARD_SPOT[0] - 180}`,
  );
  check('the move consumed no extra part', moved.userParts === tapped.userParts);
  check('move state is closed after release', !moved.moveOpen);
}

// ---- report -----------------------------------------------------------------

const shot = await send('Page.captureScreenshot', { format: 'png' });
await writeFile('scripts/smoke-input.png', Buffer.from(shot.result?.data ?? '', 'base64'));

if (problems.length) {
  console.log(`\n${problems.length} console problem(s):`);
  for (const p of problems.slice(0, 10)) console.log(`  ${p}`);
}

chrome.kill();
server.close();

console.log('');
if (fails.length || problems.length) {
  console.error(`FAILED: ${fails.length} check(s), ${problems.length} console problem(s)`);
  process.exit(1);
}
console.log('input smoke: all checks passed');
