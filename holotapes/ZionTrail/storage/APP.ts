/**
 * Zion Trail launcher for the Pip-Boy 3000.
 *
 * Checks the free memory, then runs the game from `HOLO/ZIONTRAIL/` (CORE,
 * CORE2 and CORE3, which share one scope). The game's scenes are read from
 * ART.pak. If there is not enough memory the launcher says so and waits: the
 * left wheel starts the game anyway, the Items button leaves.
 */
(function (): HolotapeApp {
  /** Runs the three core files in this scope, in order. */
  function runCore(): void {
    (eval(readCore('core.js')),
      eval(readCore('core2.js')),
      eval(readCore('core3.js')));
  }
  const fs = require('fs'),
    D = 'HOLO/ZIONTRAIL/',
    /** Free blocks below which the game asks before it starts. */
    MIN = 3900;
  let RM: (() => void) | undefined,
    T0: number | undefined,
    KH: number | undefined;
  /** Shows one of the launcher's messages (SAY.ts): 0 loading, 1 low, 2 error. */
  const showMsg = (k: number, f?: number | string): void => {
      try {
        eval(fs.readFileSync(D + 'say.js'))(k, f, MIN);
      } catch (e) {}
    },
    /** Reads a core file, or throws when it is missing. */
    readCore = (e: string): string => {
      const r = fs.readFileSync(D + e);
      if (!r) throw 'missing ' + e;
      return r;
    },
    start = (): void => {
      try {
        runCore();
      } catch (e) {
        showMsg(2, e);
      }
    },
    goOn = (e: number): void => {
      e || ((KH = 0), Pip.removeListener('knob1', goOn), start());
    };
  return (
    (T0 = setTimeout(() => {
      T0 = void 0;
      try {
        showMsg(0);
        const e = process.memory(!0).free;
        if (e >= MIN) return start();
        ((KH = 1), Pip.onExclusive('knob1', goOn), showMsg(1, e));
      } catch (e) {
        showMsg(2, e);
      }
    }, 10)),
    {
      id: 'ZIONTRAIL',
      notDefault: !0,
      fullscreen: !0,
      remove(): void {
        (T0 && clearTimeout(T0),
          (T0 = void 0),
          KH && Pip.removeListener('knob1', goOn),
          (KH = 0));
        const e = RM;
        ((RM = void 0), e && e());
      },
    }
  );
});
