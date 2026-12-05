(function (): HolotapeApp {
  // The shell. It stays loaded the whole time, so it's kept small: it loads
  // one scene at a time from the SD card and owns the way out. The menus, the
  // emulator and the error screen are all scenes.

  // Active scene, if one is loaded.
  let sc: AtomicGBScene | undefined;
  // Timeout for the next scene load.
  let tm: number | undefined;
  // Stem and argument of the scene that timeout loads.
  let nx!: string;
  let np: AtomicGBSceneParam;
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
      sc = (
        eval(
          fs.readFileSync('HOLO/ATOMICGB/' + nx + '.JS'),
        ) as AtomicGBSceneFactory
      )(app, np);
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
    if (old) old.remove();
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

  // The object every scene gets. BALANCED and 8 frames a click to start with.
  const app: AtomicGBApp = { go: go, quit: quit, pm: 1, hf: 8, i: 0 };

  go('LIB');

  return {
    id: 'ATOMICGB',
    fullscreen: true,
    notDefault: true,
    remove: remove,
  };
});
