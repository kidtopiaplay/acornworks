// Cadenas en español. Escritas junto al inglés, no traducidas después: `strings.test.ts`
// obliga a que las dos tablas tengan exactamente las mismas claves, así que una entrada
// nueva en un idioma rompe la suite hasta que existe en el otro.
//
// Tono: tuteo, frases cortas. El sesgo de poco texto es estructural (diseño §11): la
// pantalla de juego no necesita ni una palabra — las piezas son pictogramas, el ▶ es un
// triángulo y el mapa es una fila de nidos. Solo hay unas pocas cadenas, y todas se
// entregan en ambos idiomas desde el primer commit.

import type { Strings } from './strings.en';

export const ES: Strings = {
  title: 'Acorn Works',

  'ui.paused': 'Pausa',
  'ui.resume': 'Seguir jugando',
  'ui.map': 'Mapa de niveles',
  'ui.sound': 'Sonido',
  'ui.motion': 'Movimiento suave',

  'ui.continue': 'Continuar',

  'menu.play': 'Jugar',
  'menu.levels': 'Niveles',
  'menu.how': 'Cómo se juega',
  'menu.back': 'Volver',

  'how.title': 'Cómo se juega',
  'how.step1': 'Arrastra una pieza a la colina.',
  'how.step2': 'Pulsa play y mira cómo rueda la bellota.',
  'how.step3': '¿Falló? No pierdes nada: muévela y prueba otra vez.',
  'how.step4': 'Lleva la bellota a su nido. Menos piezas, más estrellas.',
  'how.keys': 'Teclado: flechas para mover · Enter para coger y soltar · R para girar · X para quitar',

  'a11y.canvas': 'Juego Acorn Works. Las flechas mueven, Enter elige.',
};
