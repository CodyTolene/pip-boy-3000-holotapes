(function (): HolotapeApp {
  // The shell. It stays loaded the whole time, so it's kept small: it loads
  // one scene at a time from the SD card, holds the settings and owns the way
  // out. The menus, the emulator and the error screen are all scenes.

  // Active scene, if one is loaded.
  let sc: AtomicGBScene | undefined;
  // Timeout for the next scene load.
  let tm: number | undefined;
  // Stem and argument of the scene that timeout loads.
  let nx!: string;
  let np: AtomicGBSceneParam;
  // What SETTINGS.JSON held, while it's being checked.
  let st!: AtomicGBSettings;

  // Reads one scene file from the SD card and starts it. The game scene uses
  // this too, for the Settings screen it opens over a paused game.
  function sub(n: string, p?: AtomicGBSceneParam): AtomicGBScene {
    return (
      eval(
        fs.readFileSync('HOLO/ATOMICGB/' + n + '.JS'),
      ) as AtomicGBSceneFactory
    )(app, p);
  }

  // Asking for the current mode page makes the OS close a notDefault app.
  // The scene goes first. The game scene writes its save and gives the mode
  // buttons back to the OS in there, and until it has, the emit would only
  // reach the game's own listener.
  function quit(): void {
    const old = sc;
    sc = undefined;
    try {
      if (old) old.remove();
    } catch (e) {
      print('ATOMIC GB QUIT: ' + e);
    }
    Pip.emit('mode', Pip.MODE);
  }

  // Only used when the error screen itself can't load. A press leaves.
  function onKnob(dir: KnobDirection): void {
    if (!dir) quit();
  }

  function load(): void {
    tm = undefined;
    // The old scene's code is unreferenced by now. Collect it first.
    process.memory(true);
    h.clear();
    try {
      sc = sub(nx, np);
      np = undefined;
    } catch (e) {
      if (nx != 'ERR') app.go('ERR', { c: 8, d: nx + '.JS: ' + e });
      else {
        h.setColor(3)
          .setFontMonofonto18()
          .setFontAlign(0, 0)
          .drawString("ATOMIC GB COULDN'T LOAD ERR.JS", 240, 130)
          .drawString('REINSTALL THE HOLOTAPE.', 240, 160)
          .drawString('PRESS THE LEFT WHEEL TO EXIT.', 240, 200);
        Pip.onExclusive('knob1', onKnob);
      }
    }
  }

  function go(n: string, p?: AtomicGBSceneParam): void {
    const old = sc;
    sc = undefined;
    // A scene that can't close cleanly still gets replaced.
    try {
      if (old) old.remove();
    } catch (e) {
      print('ATOMIC GB GO: ' + e);
    }
    nx = n;
    np = p;
    if (tm) clearTimeout(tm);
    tm = setTimeout(load, 30);
  }

  function remove(): void {
    if (tm) clearTimeout(tm);
    tm = undefined;
    np = undefined;
    // The game scene saves, closes its files and drops the native code and
    // its buffers in here. If remove() throws, the OS reloads the whole
    // firmware, so nothing is allowed out.
    try {
      if (sc) sc.remove();
    } catch (e) {
      print('ATOMIC GB REMOVE: ' + e);
    }
    sc = undefined;
    Pip.removeListener('knob1', onKnob);
    h.clear();
  }

  // The object every scene gets. The defaults are BALANCED, 8 frames for a
  // wheel click and 6 for a button.
  const app: AtomicGBApp = {
    go: go,
    quit: quit,
    sub: sub,
    pm: 1,
    hf: 8,
    bh: 6,
    i: 0,
  };

  // Saved settings. All three values have to be ones the Settings screen
  // offers, or the file is ignored and the defaults stay.
  try {
    if (fs.statSync('HOLO/ATOMICGB/SETTINGS.JSON')) {
      st = JSON.parse(
        fs.readFileSync('HOLO/ATOMICGB/SETTINGS.JSON'),
      ) as AtomicGBSettings;
      if (
        [0, 1, 2].indexOf(st.pm) >= 0 &&
        [4, 6, 8, 12, 16].indexOf(st.hf) >= 0 &&
        [3, 4, 6, 8, 12].indexOf(st.bh) >= 0
      ) {
        app.pm = st.pm;
        app.hf = st.hf;
        app.bh = st.bh;
      }
    }
  } catch (e) {
    // A file I can't read or parse is the same as no file.
  }
  st = null as never;

  go('LIB');

  return {
    id: 'ATOMICGB',
    fullscreen: true,
    notDefault: true,
    remove: remove,
  };
});
