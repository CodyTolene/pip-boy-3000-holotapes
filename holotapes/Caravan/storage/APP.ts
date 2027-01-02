/**
 * Caravan launcher for the Pip-Boy 3000a.
 *
 * Checks the free memory, then runs CORE.JS from HOLO/CARAVAN/ in this scope.
 * The scenes (MENU, GAME, TUT, VOL, APPLY and RES) are read from the card by
 * CORE.JS when they are needed. If there is not enough memory the launcher says
 * so and waits: the left wheel starts the game anyway, the Items button leaves.
 */
(function (): HolotapeApp {
  const fs = require('fs'),
    D = 'HOLO/CARAVAN/',
    MIN = 3600; // free blocks below which the game asks before it starts
  let RM: (() => void) | 0 = 0,
    T0 = 0,
    KH = 0;
  function say(a: string, b?: string, c?: string): void {
    try {
      h.clear()
        .setColor(3)
        .setFont('Monofonto23')
        .setFontAlign(0, 0)
        .drawString('CARAVAN', 240, 110);
      h.setFont('Monofonto16').drawString(a, 240, 160);
      if (b) h.drawString(b, 240, 190);
      if (c) h.drawString(c, 240, 220);
      h.flip();
      Pip.lastFlip = getTime();
    } catch (e) {}
  }
  function run(): void {
    eval(fs.readFileSync(D + 'CORE.JS'));
  }
  function start(): void {
    try {
      run();
    } catch (e) {
      say('Could not start', String(e).slice(0, 44));
    }
  }
  function goOn(d: number): void {
    if (!d) {
      KH = 0;
      Pip.removeListener('knob1', goOn);
      start();
    }
  }
  T0 = setTimeout(function () {
    T0 = 0;
    try {
      say('LOADING...');
      const f = process.memory(true).free;
      if (f >= MIN) return start();
      KH = 1;
      Pip.onExclusive('knob1', goOn);
      say(
        'Low memory: ' + f + ' blocks free',
        'Left wheel: try anyway',
        'Items button: leave',
      );
    } catch (e) {
      say('Could not start', String(e).slice(0, 44));
    }
  }, 10);
  return {
    id: 'CARAVAN',
    notDefault: true,
    fullscreen: true,
    remove: function () {
      if (T0) clearTimeout(T0);
      T0 = 0;
      if (KH) Pip.removeListener('knob1', goOn);
      KH = 0;
      const r = RM;
      RM = 0;
      r && r();
    },
  };
});
