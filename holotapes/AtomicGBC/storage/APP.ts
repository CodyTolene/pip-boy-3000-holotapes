(function (): HolotapeApp {
  // The shell. It stays loaded the whole time, so it's kept small: it loads
  // one scene at a time from the SD card, holds the settings and owns the way
  // out. The menus, the emulator and the error screen are all scenes.

  // Active scene, if one is loaded.
  let sc: AtomicGBCScene | undefined;
  // Timeout for the next scene load.
  let tm: number | undefined;
  // Stem and argument of the scene that timeout loads.
  let nx!: string;
  let np: AtomicGBCSceneParam;
  // What SETTINGS.JSON held, while it's being checked.
  let st!: AtomicGBCSettings;
  // Once the OS has been shut down: the screen flush interval, my own button
  // watches, the last state of each wheel's B line, when its A line last
  // changed, and the timeout that turns a held left wheel press into a long
  // one.
  let fl: number | undefined;
  let wt: number[] = [];
  let eb: number | undefined;
  let ec: number | undefined;
  let tb = 0;
  let tc = 0;
  let lp: number | undefined;
  // How far the loading screen's bar is, in percent, and when its atom was
  // last drawn.
  let pc = 0;
  let at = 0;

  // A scene's source. The game scene is the big one and it's loaded for as
  // long as a game runs, so it's kept in internal flash as 'atomicgbc.js' and
  // run from there: code that's evaluated out of flash stays in flash and
  // takes next to no variable blocks, where a copy from the SD card takes
  // several hundred. It's only written when the flash copy isn't the file
  // on the card, and only into room that's already free with 4 KiB to
  // spare, which is what the OS wants for its logs when it comes back. It
  // used to want 16 KiB spare, and on a real device that was room the two
  // copies needed: the scene ran from memory and took 700 blocks of ROM
  // cache with it. Anything that goes wrong gives the SD card's copy, as
  // every other scene gets, and app.w says which it was.
  //
  // Settings opens over a game, which leaves it few blocks to load in: 765 on
  // a real device with sound on and a 32 KiB save, where it needed 745 to
  // draw itself. Its code takes about 620 from the card and 160 from flash,
  // so once a game has been loaded it comes from the copy room() made there.
  function src(n: string): string {
    let s =
      (n == 'SET' && fl && require('Storage').read('atomicgbc.set')) ||
      fs.readFileSync('HOLO/ATOMICGBC/' + n + '.JS');
    let st!: StorageModule;
    // The native core's size on the card and in flash.
    let b: { size: number; dir: boolean } | undefined;
    let c: string | undefined;
    if (n == 'GAME')
      try {
        st = require('Storage');
        app.w = 'F';
        if (st.read('atomicgbc.js') !== s) {
          // The native core goes into flash after this, and it matters
          // more: in memory it costs three times the blocks this scene
          // does. If the one in flash isn't the size of the one on the
          // card it's about to be written, and its room is left for it.
          // On a real device this scene took the last of the room first,
          // and the core ran from memory with almost no ROM cache.
          b = fs.statSync('HOLO/ATOMICGBC/ATOMICGBC.BIN');
          c = st.read('atomicgbc.bin');
          if (
            st.getFree() <
            s.length + 4096 + (b && (!c || c.length != b.size) ? b.size : 0)
          ) {
            app.w = 'M1';
            return s;
          }
          c = undefined;
          st.erase('atomicgbc.js');
          st.write('atomicgbc.js', s);
        }
        if (st.read('atomicgbc.js') === s) {
          // The copy from the card goes before the flash one is evaluated.
          s = '';
          s = st.read('atomicgbc.js')!;
        } else app.w = 'M2';
      } catch (e) {
        app.w = 'M3';
        s = fs.readFileSync('HOLO/ATOMICGBC/' + n + '.JS');
      }
    return s;
  }

  // Loads one scene and starts it. The game scene uses this too, for the
  // Settings screen it opens over a paused game.
  function sub(n: string, p?: AtomicGBCSceneParam): AtomicGBCScene {
    return (eval(src(n)) as AtomicGBCSceneFactory)(app, p);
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
      print('ATOMIC GBC QUIT: ' + e);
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

  // The atom, as it is right now, on the cartridge of the loading screen and on
  // the console of the main menu. It only draws, over columns 54 to 154 and
  // rows 82 to 182.
  function atom(): void {
    const o = app.o!;
    const t = getTime();
    let i = 0;
    let k = 0;
    h.clearRect(54, 82, 154, 182);
    for (i = 0; i < 3; i++) {
      k = (((t * 24) | 0) + i * 11) & 31;
      h.setColor(2)
        .drawPolyAA(o[i], true)
        // Each electron has a fainter one a step behind it.
        .fillCircle(o[i][((k + 31) & 31) * 2], o[i][((k + 31) & 31) * 2 + 1], 2)
        .setColor(3)
        .fillCircle(o[i][k * 2], o[i][k * 2 + 1], 3);
    }
    h.setFontMonofonto16().setFontAlign(0, 0).drawString('GBC', 105, 134);
  }

  // The loading screen's moving parts. The library drew the rest of it. p is
  // how far the bar goes, and it never goes back. s is the line over it, which
  // stays until the next one. With neither only the atom moves, so a long job
  // calls this as it goes. It's on the display before this returns: if the
  // device stops dead, the percentage says where. Only the rows that changed
  // are sent, because a whole screen takes 30 ms.
  function step(p?: number, s?: string): void {
    const b = Pip.blitOptions;
    const t = getTime();
    let i = 0;
    p = Math.max(pc, p || 0) | 0;
    if (s || p > pc) {
      h.setFontMonofonto18().setColor(3);
      if (s)
        h.clearRect(12, 246, 410, 268)
          .setFontAlign(-1, -1)
          .drawString(s, 12, 248);
      h.clearRect(411, 246, 467, 268)
        .setFontAlign(1, -1)
        .drawString(p + '%', 467, 248);
      for (i = (pc * 0.28) | 0; i < ((p * 0.28) | 0); i++)
        h.setColor(3)
          .fillRect(16 + i * 16, 274, 29 + i * 16, 281)
          .setColor(2)
          .fillRect(16 + i * 16, 282, 29 + i * 16, 285);
      pc = p;
      b.y1 = 246;
      b.y2 = 289;
      Pip.blitScreen(h, b);
    }
    if (app.o && t - at > 0.05) {
      at = t;
      atom();
      b.y1 = 82;
      b.y2 = 182;
      Pip.blitScreen(h, b);
    }
    delete b.y1;
    delete b.y2;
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
    const P = Pip as never as AtomicGBCBag;
    let k!: string[];
    let i = 0;
    if (fl) return 0;
    // Each stage puts its percentage on screen before the next one starts, so
    // if the device stops dead in here the last one says which stage did it.
    step(2, 'SHUTTING DOWN PIP-OS');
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
    step(4);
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
    step(6);
    try {
      clearWatch();
      step(8);
      hold();
    } catch (e) {
      app.e = 'W ' + e;
    }
    step(10);
    // What's left is only there to free memory, and none of it is allowed
    // to stop the game starting. What went wrong ends up in app.e, which the
    // pause menu shows.
    try {
      E.removeAllListeners('errorFlag');
      process.removeAllListeners('uncaughtException');
      step(12);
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
      step(14);
      // Only what the firmware's own script is known to declare at the top
      // level (sapling 1.1.6). The first version deleted every global with
      // an ordinary name, and something in that set stopped the device dead
      // on real hardware. Each one has its own percentage, 15 for the first,
      // so if one of these is the cause it says which.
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
        step(15 + i);
        delete global[k[i]];
      }
      // The OS's flush, which is code in flash that's about to be moved.
      delete (h as never as AtomicGBCBag).flip;
      step(29);
    } catch (e) {
      app.e = 'D ' + e;
    }
    k = [];
    process.memory(true);
    step(30);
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
          // The B line changes between steps, so an edge with the same B is a
          // bounce. It's also what the first click after a change of direction
          // looks like, but that one doesn't come within 20 ms.
          if (eb !== e.data || e.time - tb > 0.02) {
            eb = e.data;
            if (e.state) Pip.emit('knob1', e.data ? -1 : 1);
          }
          tb = e.time;
        },
        ENC1_A,
        { data: ENC1_B, edge: 'both', repeat: true, debounce: 0 },
      ),
      setWatch(
        (e: WatchEvent): void => {
          // Read like the left wheel. The OS takes every rising edge here,
          // so a bounce in a fast spin was a click the wrong way.
          if (ec !== e.data || e.time - tc > 0.02) {
            ec = e.data;
            if (e.state) Pip.emit('knob2', e.data ? -1 : 1);
          }
          tc = e.time;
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
      if (!(o & 8191)) step(Math.min(pc + 5, 60));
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
  // back and checked again. My own copies aren't kept, nor are Atomic
  // GB's: there's no room for both, and each app writes its own again. Nor are the OS's log pieces, which it starts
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
      f = E.openFile('HOLO/ATOMICGBC/F' + i, 'w');
      for (o = 0; o < z; o += 2048) {
        f.write(st.read(k[i], o, Math.min(2048, z - o))!);
        step();
      }
      f.close();
      // A copy that isn't right on the card ends it before anything is
      // erased.
      if (!same(st, k[i], 'HOLO/ATOMICGBC/F' + i)) z = -1;
    }
    if (z >= 0) st.eraseAll();
    for (i = 0; z >= 0 && i < k.length; i++) {
      z = fs.statSync('HOLO/ATOMICGBC/F' + i)!.size;
      f = E.openFile('HOLO/ATOMICGBC/F' + i, 'r');
      for (o = 0; o < z; o += 2048) {
        // The last piece goes before the next one is read.
        s = undefined;
        s = f.read(2048);
        st.write(k[i], s as string, o, z);
        step();
      }
      f.close();
      // One that didn't go back right stops it here, with VERSION still
      // to come, and the copies stay on the card.
      if (!same(st, k[i], 'HOLO/ATOMICGBC/F' + i))
        throw new Error('FLASH ' + k[i]);
    }
    for (i = 0; i < k.length; i++) fs.unlink('HOLO/ATOMICGBC/F' + i);
  }

  // Makes room in internal flash for the flash copies, if they're about to
  // be written and won't fit. This is safe here and nowhere else: take()
  // has just removed everything of the OS's that runs from flash, this
  // shell runs from memory, and the game scene isn't loaded yet. Leaving
  // the app loads the OS again from wherever it ended up. The Pip-Boy is
  // never restarted for it. If the room can't be made, the copies that
  // don't fit are run from memory.
  //
  // The copy of Settings is written here too. It comes last: room is never
  // made for it alone, and it only goes into what the other two leave.
  function room(): void {
    const st = require('Storage');
    const b = fs.statSync('HOLO/ATOMICGBC/ATOMICGBC.BIN');
    // Bytes about to be written, the free bytes before, and the size of
    // Settings when its copy is out of date.
    let n = 0;
    let o = 0;
    let z = 0;
    step(31, 'PREPARING THE MEMORY');
    try {
      // A copy that's out of date is erased here, before the room is
      // measured.
      if (!same(st, 'atomicgbc.js', 'HOLO/ATOMICGBC/GAME.JS')) {
        n = fs.statSync('HOLO/ATOMICGBC/GAME.JS')!.size;
        st.erase('atomicgbc.js');
      }
      if (b && !same(st, 'atomicgbc.bin', 'HOLO/ATOMICGBC/ATOMICGBC.BIN')) {
        n += b.size;
        st.erase('atomicgbc.bin');
      }
      if (!same(st, 'atomicgbc.set', 'HOLO/ATOMICGBC/SET.JS')) {
        z = fs.statSync('HOLO/ATOMICGBC/SET.JS')!.size;
        st.erase('atomicgbc.set');
      }
      if (n && st.getFree() < n + z + 4096) {
        o = st.getFree();
        step(0, 'MAKING ROOM. KEEP THE POWER ON.');
        // The firmware's own way first. It's harmless when it can't.
        try {
          st.compact();
        } catch (x) {
          // It can't, and that's all there is to say: the room is measured
          // again below.
        }
        if (st.getFree() < n + z + 4096) pack(st);
        // Free bytes before and after, for the pause menu.
        app.e = 'C ' + o + '>' + st.getFree();
      }
      // Making room can have erased any of the three.
      if (!st.read('atomicgbc.set')) {
        z = st.getFree() - 4096;
        if (!st.read('atomicgbc.js'))
          z -= fs.statSync('HOLO/ATOMICGBC/GAME.JS')!.size;
        if (b && !st.read('atomicgbc.bin')) z -= b.size;
        if (fs.statSync('HOLO/ATOMICGBC/SET.JS')!.size <= z)
          st.write('atomicgbc.set', fs.readFileSync('HOLO/ATOMICGBC/SET.JS'));
      }
    } catch (e) {
      app.e = 'C ' + e;
    }
  }

  function scene(): void {
    tm = undefined;
    // The old scene's code is unreferenced by now. Collect it first.
    process.memory(true);
    // The library left the loading screen up for a game.
    if (nx != 'GAME') h.clear();
    try {
      // A game gets the device to itself, and it's loaded into memory that
      // has just been packed down. The scene's code can't be moved once it's
      // in, so doing this after it loaded left the free memory in pieces,
      // and the ROM cache has to be one piece.
      if (nx == 'GAME') {
        pc = 0;
        take();
        room();
        step(61, 'STARTING THE EMULATOR');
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
          .drawString("ATOMIC GBC COULDN'T LOAD ERR.JS", 240, 130)
          .drawString('REINSTALL THE HOLOTAPE.', 240, 160)
          .drawString('PRESS THE LEFT WHEEL TO EXIT.', 240, 200);
        Pip.onExclusive('knob1', onKnob);
      }
    }
  }

  function go(n: string, p?: AtomicGBCSceneParam): void {
    const old = sc;
    sc = undefined;
    // A scene that can't close cleanly still gets replaced.
    try {
      if (old) old.remove();
    } catch (e) {
      print('ATOMIC GBC GO: ' + e);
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
      print('ATOMIC GBC REMOVE: ' + e);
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
  const app: AtomicGBCApp = {
    go: go,
    quit: quit,
    sub: sub,
    p: step,
    a: atom,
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
    if (fs.statSync('HOLO/ATOMICGBC/SETTINGS.JSON')) {
      st = JSON.parse(
        fs.readFileSync('HOLO/ATOMICGBC/SETTINGS.JSON'),
      ) as AtomicGBCSettings;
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
    id: 'ATOMICGBC',
    fullscreen: true,
    notDefault: true,
    remove: remove,
  };
});
