/**
 * Zion Trail launcher for the Pip-Boy 3000.
 *
 * Checks the free memory, then runs the game from `HOLO/ZIONTRAIL/` (CORE,
 * CORE2 and CORE3, which share one scope). The game's scenes are read from
 * SCENE/. If there is not enough memory the launcher says so and waits: the
 * left wheel starts the game anyway, the Items button leaves.
 *
 * The core files run inside `runCore`, so they see every name declared here;
 * CORE3 sets `RM` to the game's clean-up under that name.
 */
(function (): HolotapeApp {
  /** Runs the three core files in this scope, in order. */
  function runCore(): void {
    eval(readCore('core.js'));
    eval(readCore('core2.js'));
    eval(readCore('core3.js'));
  }
  const fs = require('fs'),
    /** The game's folder on the SD card. */
    D = 'HOLO/ZIONTRAIL/',
    /** Free blocks below which the game asks before it starts. */
    MIN = 3900;
  /**
   * `RM`: the game's own clean-up, which the core sets once it runs. `T0`:
   * the timer that starts the launcher, while it is pending. `KH`: 1 while
   * the launcher's left wheel handler is registered.
   */
  let RM: (() => void) | undefined,
    T0: number | undefined,
    KH: number | undefined;
  /**
   * Shows one of the launcher's messages (SAY.ts): 0 loading, 1 not enough
   * memory (`detail` is the free blocks), 2 error (`detail` is the error).
   */
  const showMsg = (message: number, detail?: number | string): void => {
      try {
        eval(fs.readFileSync(D + 'say.js'))(message, detail, MIN);
      } catch (e) {}
    },
    /** Reads the core file `fileName`, or throws when it is missing. */
    readCore = (fileName: string): string => {
      const source = fs.readFileSync(D + fileName);
      if (!source) throw 'missing ' + fileName;
      return source;
    },
    /** Runs the game; shows the error when it does not start. */
    start = (): void => {
      try {
        runCore();
      } catch (e) {
        showMsg(2, e);
      }
    },
    /**
     * The left wheel while the "not enough memory" message is shown: a press
     * (`direction` 0) starts the game anyway.
     */
    goOn = (direction: number): void => {
      if (!direction) {
        KH = 0;
        Pip.removeListener('knob1', goOn);
        start();
      }
    };
  // The launcher returns its object first; the game starts 10 ms later.
  T0 = setTimeout(() => {
    T0 = undefined;
    try {
      showMsg(0);
      const freeBlocks = process.memory(true).free;
      if (freeBlocks >= MIN) return start();
      KH = 1;
      Pip.onExclusive('knob1', goOn);
      showMsg(1, freeBlocks);
    } catch (e) {
      showMsg(2, e);
    }
  }, 10);
  return {
    id: 'ZIONTRAIL',
    notDefault: true,
    fullscreen: true,
    remove(): void {
      if (T0) clearTimeout(T0);
      T0 = undefined;
      if (KH) Pip.removeListener('knob1', goOn);
      KH = 0;
      const removeGame = RM;
      RM = undefined;
      if (removeGame) removeGame();
    },
  };
});
