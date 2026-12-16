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
  // Once the OS has been shut down: the screen flush interval, my own button
  // watches, the last state of each wheel's B line and the timeout that
  // turns a held left wheel press into a long one.
  let fl: number | undefined;
  let wt: number[] = [];
  let eb: number | undefined;
  let ec: number | undefined;
  let lp: number | undefined;

  // A scene's source. The game scene is the big one and it's loaded for as
  // long as a game runs, so it's kept in internal flash as 'atomicgb.js' and
  // run from there: code that's evaluated out of flash stays in flash and
  // takes next to no variable blocks, where a copy from the SD card takes
  // several hundred. It's only written when the flash copy isn't the file
  // on the card, and only into room that's already free with 4 KiB to
  // spare, which is what the OS wants for its logs when it comes back. It
  // used to want 16 KiB spare, and on a real device that was room the two
  // copies needed: the scene ran from memory and took 700 blocks of ROM
  // cache with it. Anything that goes wrong gives the SD card's copy, as
  // every other scene gets, and app.w says which it was.
  function src(n: string): string {
    let s = fs.readFileSync('HOLO/ATOMICGB/' + n + '.JS');
    let st!: StorageModule;
    // The native core's size on the card and in flash.
    let b: { size: number; dir: boolean } | undefined;
    let c: string | undefined;
    if (n == 'GAME')
      try {
        st = require('Storage');
        app.w = 'F';
        if (st.read('atomicgb.js') !== s) {
          // The native core goes into flash after this, and it matters
          // more: in memory it costs three times the blocks this scene
          // does. If the one in flash isn't the size of the one on the
          // card it's about to be written, and its room is left for it.
          // On a real device this scene took the last of the room first,
          // and the core ran from memory with almost no ROM cache.
          b = fs.statSync('HOLO/ATOMICGB/ATOMICGB.BIN');
          c = st.read('atomicgb.bin');
          if (
            st.getFree() <
            s.length + 4096 + (b && (!c || c.length != b.size) ? b.size : 0)
          ) {
            app.w = 'M1';
            return s;
          }
          c = undefined;
          st.erase('atomicgb.js');
          st.write('atomicgb.js', s);
        }
        if (st.read('atomicgb.js') === s) {
          // The copy from the card goes before the flash one is evaluated.
          s = '';
          s = st.read('atomicgb.js')!;
        } else app.w = 'M2';
      } catch (e) {
        app.w = 'M3';
        s = fs.readFileSync('HOLO/ATOMICGB/' + n + '.JS');
      }
    return s;
  }

  // Loads one scene and starts it. The game scene uses this too, for the
  // Settings screen it opens over a paused game.
  function sub(n: string, p?: AtomicGBSceneParam): AtomicGBScene {
    return (eval(src(n)) as AtomicGBSceneFactory)(app, p);
  }

  // Asking for the current mode page makes the OS close a notDefault app.
  // The scene goes first, and the game scene writes its save in there. Once a
  // game has shut the OS down there's nothing to hand back to, so the firmware
  // is loaded again from scratch, which also puts its own volume back.
  function quit(): void {
    const old = sc;
    sc = undefined;
    try {
      if (old) old.remove();
    } catch (e) {
      print('ATOMIC GB QUIT: ' + e);
    }
    if (fl) load();
    else Pip.emit('mode', Pip.MODE);
  }

  // The left wheel's press, once the watches are mine. A release inside 0.8
  // seconds is a press, and holding it that long is a long press. A game
  // can ask for neither and take the two edges instead.
  function press(e: WatchEvent): void {
    // Still set on a release means the long press hasn't fired.
    const was = lp;
    Pip.emit('held', 2, e.state);
    if (lp) clearTimeout(lp);
    lp = undefined;
    if (e.state)
      lp = setTimeout((): void => {
        lp = undefined;
        Pip.emit('knob1', 0, true);
      }, 800);
    else if (was) Pip.emit('knob1', 0);
  }

  // Where loading a game has got to, under the loading text, flushed on the
  // spot so it shows even if the next step never comes back. 0 to 0.9 are
  // the OS being shut down, and the game scene counts 1 to 5 after that: it
  // has started, the native image, the buffers, the cartridge, the save.
  function step(n: number): void {
    h.clearRect(0, 190, 479, 212)
      .setColor(2)
      .setFontMonofonto16()
      .setFontAlign(0, 0)
      .drawString('STEP ' + n + (app.e ? '  ' + app.e : ''), 240, 200);
    Pip.blitScreen(h, Pip.blitOptions);
  }

  // Shuts the OS down so a game gets its memory and its processor time. It
  // stops every OS timer and button watch, deletes the OS's own JavaScript
  // (everything it put on Pip and in the global scope), and takes over the
  // buttons, the wheels and the screen flush. Nothing puts the OS back but
  // load(), which quit() calls. Returns 1 the first time, 0 after that.
  //
  // What's gone until then: the idle sleep timer, the battery and charging
  // checks, the radio, the alarm, the torch, the tap glitch and the OS's
  // error box. POWER leaves the app.
  function take(): number {
    const P = Pip as never as AtomicGBBag;
    let k!: string[];
    // What an earlier stage left in app.e, kept while the names go past.
    let w = '';
    let i = 0;
    if (fl) return 0;
    // Each stage puts its number on screen before the next one starts, so if
    // the device stops dead in here the last number says which stage did it.
    step(0.1);
    // Every timer there is, the way Piptris does it: the OS has ones it
    // keeps no id for, and each holds on to the code it would have run.
    // Nothing of mine is waiting at this point. The scene before this one
    // has been removed, this runs from the shell's own timeout, which has
    // already fired, and the wheel's long press timeout is dropped with
    // the rest.
    try {
      clearInterval();
      clearTimeout();
    } catch (e) {
      app.e = 'I ' + e;
    }
    lp = undefined;
    // My own screen flush, in place of the OS's.
    fl = setInterval((): void => {
      if (!app.f) Pip.blitScreen(h, Pip.blitOptions);
    }, 50);
    step(0.2);
    // The OS's timers, one at a time by the ids it keeps. Not a bare
    // clearInterval(), which would take the game scene's own timers with
    // it. An entry can be undefined (the idle timer is, on USB power), and
    // clearInterval(undefined) throws on this firmware.
    try {
      k = Object.keys(Pip.timers);
      for (i = 0; i < k.length; i++)
        if (typeof Pip.timers[k[i]] == 'number')
          clearInterval(Pip.timers[k[i]]);
    } catch (e) {
      app.e = 'T ' + e;
    }
    step(0.3);
    try {
      clearWatch();
      step(0.4);
      hold();
    } catch (e) {
      app.e = 'W ' + e;
    }
    step(0.5);
    // What's left is only there to free memory, and none of it is allowed
    // to stop the game starting. What went wrong ends up in app.e, which the
    // loading screen and the pause menu show.
    try {
      E.removeAllListeners('errorFlag');
      process.removeAllListeners('uncaughtException');
      step(0.6);
      // Every listener goes with the '#on...' keys. Scenes put theirs back.
      // Only names the OS's JavaScript could have made are touched: a
      // listener key, or one that starts like an identifier.
      k = Object.keys(P);
      for (i = 0; i < k.length; i++)
        if (
          ['blitOptions', 'settings', 'MODE', 'CURRENT', 'onExclusive'].indexOf(
            k[i],
          ) < 0 &&
          (k[i][0] == '#' || /^[A-Za-z_$]/.test(k[i]))
        )
          delete P[k[i]];
      step(0.7);
      w = app.e;
      // Only what the firmware's own script is known to declare at the top
      // level (sapling 1.1.6). The first version deleted every global with
      // an ordinary name, and something in that set stopped the device dead
      // on real hardware. The name about to go is on screen as it goes, so
      // if one of these is the cause it says which.
      k = [
        'player',
        'icons',
        'Player',
        'DataFile',
        'InvFile',
        'C',
        'BR',
        'EMU',
        'NV',
        'loadJSONWithDefaults',
        'RGBtoHSV',
        'generatePalette',
        'setRGB',
        'debug',
      ];
      for (i = 0; i < k.length; i++) {
        app.e = k[i];
        step(0.75);
        delete global[k[i]];
      }
      // The OS's flush, which is code in flash that's about to be moved.
      delete (h as never as AtomicGBBag).flip;
      app.e = w;
      step(0.8);
    } catch (e) {
      app.e = 'D ' + e;
    }
    k = [];
    process.memory(true);
    step(0.9);
    // Last, so a flush that can't cope with it shows up as its own stage.
    // The moving scan line costs time on every flush.
    Pip.blitOptions.noScanEffect = 1;
    return 1;
  }

  // The shell's own screen flush, wheels and buttons, in place of the OS's.
  function hold(): void {
    // The OS's onExclusive logs through functions that are about to go.
    Pip.onExclusive = ((n: string, f: (...args: never[]) => void): void => {
      Pip.removeAllListeners(n);
      Pip.on(n, f);
    }) as never;
    // The wheels, the way the OS reads them but one step per click.
    pinMode(ENC1_B, 'input');
    pinMode(ENC2_B, 'input');
    wt = [
      setWatch(
        (e: WatchEvent): void => {
          // The B line has to change between steps, which drops a bounce.
          if (eb !== e.data) {
            eb = e.data;
            if (e.state) Pip.emit('knob1', e.data ? -1 : 1);
          }
        },
        ENC1_A,
        { data: ENC1_B, edge: 'both', repeat: true, debounce: 0 },
      ),
      setWatch(
        (e: WatchEvent): void => {
          // Read like the left wheel. The OS takes every rising edge here,
          // so a bounce in a fast spin was a click the wrong way.
          if (ec !== e.data) {
            ec = e.data;
            if (e.state) Pip.emit('knob2', e.data ? -1 : 1);
          }
        },
        ENC2_A,
        { data: ENC2_B, edge: 'both', repeat: true, debounce: 0 },
      ),
      setWatch(press, ENC1_PRESS, { edge: 'both', repeat: true, debounce: 20 }),
      // The three mode buttons only send their edges, with the place each
      // one has in app.bm. What they do is up to the game scene.
      setWatch(
        (e: WatchEvent): void => Pip.emit('held', 6, e.state),
        BTN_STATS,
        {
          edge: 'both',
          repeat: true,
          debounce: 20,
        },
      ),
      setWatch(
        (e: WatchEvent): void => Pip.emit('held', 7, e.state),
        BTN_ITEMS,
        {
          edge: 'both',
          repeat: true,
          debounce: 20,
        },
      ),
      setWatch(
        (e: WatchEvent): void => Pip.emit('held', 8, e.state),
        BTN_DATA,
        {
          edge: 'both',
          repeat: true,
          debounce: 20,
        },
      ),
      setWatch(quit, BTN_POWER, {
        edge: 'rising',
        repeat: false,
        debounce: 20,
      }),
    ];
  }

  // Only used when the error screen itself can't load. A press leaves.
  function onKnob(dir: KnobDirection): void {
    if (!dir) quit();
  }

  // True when a file in internal flash is byte for byte a file on the card.
  function same(st: StorageModule, n: string, p: string): boolean {
    const z = fs.statSync(p);
    const c = st.read(n);
    let f!: EspruinoFile;
    let s: string | Uint8Array | undefined;
    let o = 0;
    if (!z || !c || c.length != z.size) return false;
    f = E.openFile(p, 'r');
    for (; o >= 0 && o < z.size; o += 2048) {
      s = f.read(2048);
      if (
        typeof s != 'string' ||
        s.length != Math.min(2048, z.size - o) ||
        s != st.read(n, o, s.length)
      )
        o = -1e9;
    }
    f.close();
    return o >= 0;
  }

  // Empties internal flash of everything that's been erased, in place.
  // Flash keeps the room of a file that's been replaced until the whole
  // area is erased, and the firmware's own compaction can't do it on this
  // device: it ran on a real one and gave nothing back (the area is one
  // 128 KiB block, and it would have to hold all of it in memory). So the
  // files that are still wanted (the OS's code and its VERSION) are copied
  // to the card and checked there, flash is erased, and they're written
  // back and checked again. My own two copies aren't kept: they're about
  // to be written anyway. Nor are the OS's log pieces, which it starts
  // again.
  //
  // VERSION goes back last. Until it's there the firmware treats flash as
  // not installed and puts the OS back from FW.JS on the card at the next
  // power on, so a power cut in the middle of this costs a reinstall and
  // nothing else. It isn't started without FW.JS on the card.
  function pack(st: StorageModule): void {
    const k = st
      .list()
      .filter(
        (n: string): boolean =>
          n != 'VERSION' &&
          n.indexOf('atomicgb') != 0 &&
          n.charCodeAt(n.length - 1) > 31,
      );
    let f!: EspruinoFile;
    let s: string | Uint8Array | undefined;
    let i = 0;
    let o = 0;
    let z = 0;
    if (
      k.indexOf('.bootcde') < 0 ||
      !st.read('VERSION') ||
      !fs.statSync('FW.JS')
    )
      return;
    k.push('VERSION');
    for (i = 0; z >= 0 && i < k.length; i++) {
      z = st.read(k[i])!.length;
      f = E.openFile('HOLO/ATOMICGB/F' + i, 'w');
      for (o = 0; o < z; o += 2048)
        f.write(st.read(k[i], o, Math.min(2048, z - o))!);
      f.close();
      // A copy that isn't right on the card ends it before anything is
      // erased.
      if (!same(st, k[i], 'HOLO/ATOMICGB/F' + i)) z = -1;
    }
    if (z >= 0) st.eraseAll();
    for (i = 0; z >= 0 && i < k.length; i++) {
      z = fs.statSync('HOLO/ATOMICGB/F' + i)!.size;
      f = E.openFile('HOLO/ATOMICGB/F' + i, 'r');
      for (o = 0; o < z; o += 2048) {
        // The last piece goes before the next one is read.
        s = undefined;
        s = f.read(2048);
        st.write(k[i], s as string, o, z);
      }
      f.close();
      // One that didn't go back right stops it here, with VERSION still
      // to come, and the copies stay on the card.
      if (!same(st, k[i], 'HOLO/ATOMICGB/F' + i))
        throw new Error('FLASH ' + k[i]);
    }
    for (i = 0; i < k.length; i++) fs.unlink('HOLO/ATOMICGB/F' + i);
  }

  // Makes room in internal flash for the two flash copies, if they're about
  // to be written and won't fit. This is safe here and nowhere else: take()
  // has just removed everything of the OS's that runs from flash, this
  // shell runs from memory, and the game scene isn't loaded yet. Leaving
  // the app loads the OS again from wherever it ended up. The Pip-Boy is
  // never restarted for it. If the room can't be made, the copies that
  // don't fit are run from memory.
  function room(): void {
    const st = require('Storage');
    const b = fs.statSync('HOLO/ATOMICGB/ATOMICGB.BIN');
    // Bytes about to be written, and the free bytes before.
    let n = 0;
    let o = 0;
    try {
      // A copy that's out of date is erased here, before the room is
      // measured.
      if (!same(st, 'atomicgb.js', 'HOLO/ATOMICGB/GAME.JS')) {
        n = fs.statSync('HOLO/ATOMICGB/GAME.JS')!.size;
        st.erase('atomicgb.js');
      }
      if (b && !same(st, 'atomicgb.bin', 'HOLO/ATOMICGB/ATOMICGB.BIN')) {
        n += b.size;
        st.erase('atomicgb.bin');
      }
      if (n && st.getFree() < n + 4096) {
        o = st.getFree();
        app.e = 'CLEANING FLASH. KEEP THE POWER ON.';
        step(0.95);
        // The firmware's own way first. It's harmless when it can't.
        try {
          st.compact();
        } catch (x) {
          // It can't, and that's all there is to say: the room is measured
          // again below.
        }
        if (st.getFree() < n + 4096) pack(st);
        // Free bytes before and after, for the loading screen.
        app.e = 'C ' + o + '>' + st.getFree();
      }
    } catch (e) {
      app.e = 'C ' + e;
    }
  }

  function scene(): void {
    tm = undefined;
    // The old scene's code is unreferenced by now. Collect it first.
    process.memory(true);
    h.clear();
    try {
      // A game gets the device to itself, and it's loaded into memory that
      // has just been packed down. The scene's code can't be moved once it's
      // in, so doing this after it loaded left the free memory in pieces,
      // and the ROM cache has to be one piece.
      if (nx == 'GAME') {
        step(0);
        take();
        room();
        E.defrag();
      }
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
    tm = setTimeout(scene, 30);
  }

  function remove(): void {
    if (tm) clearTimeout(tm);
    if (lp) clearTimeout(lp);
    if (fl) {
      clearInterval(fl);
      delete Pip.blitOptions.noScanEffect;
    }
    while (wt.length) clearWatch(wt.pop());
    tm = lp = fl = undefined;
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
    // The Settings screen may have tried a volume out.
    if (app.vo) Pip.setVol(Pip.settings.volume!);
    h.clear();
  }

  // The object every scene gets. The defaults are BALANCED, 8 frames for a
  // wheel click and 6 for a button, and the Pip-Boy's own volume. Every game
  // has its own button map, so the game scene sets that.
  const app: AtomicGBApp = {
    go: go,
    quit: quit,
    sub: sub,
    p: step,
    f: 0,
    e: '',
    w: '',
    pm: 1,
    hf: 8,
    bh: 6,
    sn: 0,
    vo: 0,
    bm: '',
    i: 0,
  };

  // Saved settings. The first three values have to be ones the Settings
  // screen offers, or the file is ignored and the defaults stay. The ones
  // that came later are checked one by one, because an older file doesn't
  // have them.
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
        // Not in a file saved before sound existed, and off then.
        app.sn = st.sn == 1 ? 1 : 0;
        if ([1, 2, 3, 4, 5, 6, 7, 8, 9].indexOf(st.vo) >= 0) app.vo = st.vo;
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
