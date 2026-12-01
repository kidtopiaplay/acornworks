// English strings. The other half is `strings.es.ts`, and `strings.test.ts` holds
// the two to identical key sets so neither can quietly drift ahead of the other.
//
// The low-text bias is structural (design doc §11): the play screen needs zero words —
// parts are pictograms, ▶ is a triangle, the level map is a row of nests. The only
// strings in the build are the pause menu, the map's "continue" prompt and the title,
// and all of them ship in both languages from the first commit. The game stays fully
// playable with every string blanked out.

export type Strings = Record<string, string>;

export const EN: Strings = {
  title: 'Acorn Works',

  // pause overlay (design doc §8/§11)
  'ui.paused': 'Paused',
  'ui.resume': 'Keep playing',
  'ui.map': 'Level map',
  'ui.sound': 'Sound',
  'ui.motion': 'Calmer motion',

  // level map (design doc §5)
  'ui.continue': 'Keep going',

  // main menu (design doc §17h — a deliberate departure from §3's "no menu")
  'menu.play': 'Play',
  'menu.levels': 'Levels',
  'menu.how': 'How to play',
  'menu.back': 'Back',

  // How to play. Four steps, each one illustrated by the real thing it names — the part
  // tiles, the ▶ orb, the nest and the star are the same textures the game draws, so a kid
  // who reads none of this still recognises every picture when they get to the board.
  'how.title': 'How to play',
  'how.step1': 'Drag a part onto the hill.',
  'how.step2': 'Press play and watch the acorn go.',
  'how.step3': 'Missed? Nothing is lost — move it and try again.',
  'how.step4': 'Get the acorn home. Fewer parts, more stars.',
  'how.keys': 'Keyboard: arrows move · Enter picks up and drops · R turns · X removes',

  // The canvas's accessible name. It is the whole game as far as the accessibility tree is
  // concerned — one focusable element with `role="application"` — so this is the only
  // sentence a screen-reader user hears before the keys start working.
  'a11y.canvas': 'Acorn Works game. Arrow keys move, Enter chooses.',
};
