(function (app: AtomicGBCApp, p?: AtomicGBCSceneParam): AtomicGBCScene {
  // One game session: the native core, its buffers, the run loop, input, the
  // pause menu and the save file. Settings opens on top of the pause menu. The numbers passed to nat() and the T[]
  // indexes are ABI 8 of ATOMICGBC.c, named in TYPES.d.ts.

  const rom = p as AtomicGBCRom;
  // Save path without an extension. .SAV is the save, .TMP is a whole new
  // save on its way in, .BAK is the old save while the new one moves into
  // place, .WRK is the working copy cart RAM banks page through.
  const sv = 'HOLO/ATOMICGBC/SAVES/' + rom.s;
  // This game's button map, under the same name as the ROM.
  const bf =
    'ROMS/SETTINGS/GBC/' + rom.f.slice(0, rom.f.lastIndexOf('.')) + '.json';
  // Native entry point, the session's buffers, the table and its address.
  let nat: AtomicGBCNative | undefined;
  let S: AtomicGBCSession | undefined;
  let T!: Int32Array;
  let ta = 0;
  // ROM file, open for the whole session, and the working save file. Then
  // the page last read for a miss, kept until the core has copied it.
  let rf: EspruinoFile | undefined;
  let wf: EspruinoFile | undefined;
  let pg: string | Uint8Array | undefined;
  // 1 while frames run, 1 while the pause menu is up (2 from when Settings is
  // asked for until the menu is back), 1 once the save has loaded (nothing is
  // written to the card before that), and 1 while the working file holds
  // changes the .SAV doesn't (2 when it got some of them after the save that's
  // being written was started).
  let on = 0;
  let pz = 0;
  let rdy = 0;
  let sd = 0;
  // A save that's being written: its .TMP, how much of it is there, and
  // the interval that writes an autosave a piece at a time.
  let so: EspruinoFile | undefined;
  let sk = 0;
  let sj: number | undefined;
  // Start timeout (later the one that collects a closed Settings screen),
  // frame interval and the once a second one.
  let tm: number | undefined;
  let iv: number | undefined;
  let si: number | undefined;
  // Buttons that are down, a bit each by their place in app.bm, and the
  // joypad bits they hold. Then 1 when the left wheel's press can be held
  // down, which is when its long press has nothing else to do.
  let dn = 0;
  let hj = 0;
  let di = 0;
  // Presses of A, B, SELECT and START waiting for the one before them to be
  // over, and the interval that hands them out.
  let wq = [0, 0, 0, 0];
  let wi: number | undefined;
  // Fast clicks of the right wheel in a row, and when it last clicked.
  let sn = 0;
  let sl = 0;
  // The table's frame count and drawn frame count at the last one second
  // mark, its time, and that second's frames and drawn frames a second, for
  // the pause menu. Then the seconds since the save was last looked at.
  let f0 = 0;
  let d0 = 0;
  let ft = 0;
  let fps = 0;
  let mb = 0;
  let sc = 0;
  // Free blocks when start() began, before any buffer. The pause menu and
  // error 3 show it.
  let fb = 0;
  // How a frame of sound is handed to the firmware: 16-bit samples at what
  // it calls 16 kHz and plays at 16,304 Hz, which makes a Game Boy frame
  // 273 samples. Then the audio queue's free space when it's empty.
  const AO: PipAudioVarOptions = { encoding: 16, sampleRate: 16000 };
  let aq = 0;
  // The one frame sound buffer while sound is on, and the three the core
  // picks from for a call's sound: one, two and three frames long.
  let ab: Uint8Array | undefined;
  let ar: Uint8Array[] | undefined;
  // 1 when something has run that can make the firmware move a buffer.
  let mv = 1;
  // 1 when sound is on in Settings and its buffers didn't fit.
  let nx = 0;
  // For the pause menu, when the native core didn't fit in flash.
  let cw = '';
  // Pause menu row and its message line.
  let mi = 0;
  let ms = '';
  // The Settings screen, while it's open over the pause menu.
  let ss: AtomicGBCScene | undefined;

  // Allocates b zeroed bytes as one flat block, or nothing. It keeps 500
  // variable blocks free, plus x more bytes for a buffer that still has to
  // fit. The firmware reboots on an allocation that runs out of blocks, so
  // nothing in here is allowed to try one.
  function flat(b: number, x: number): Uint8Array | undefined {
    const m = process.memory(false);
    let a: Uint8Array | undefined;
    let s: string | undefined;
    if (b + x > (m.free - 500) * m.blocksize) return a;
    try {
      // toFlatString gives nothing back when there's no single run of blocks
      // long enough. new Uint8Array would fall back to a chained array, which
      // takes more blocks than the flat one and can use up the last of them.
      s = E.toFlatString({ data: 0, count: b } as never);
      if (s === undefined) return a;
      if (s.length == b) a = new Uint8Array(E.toArrayBuffer(s));
    } catch (e) {
      a = undefined;
    }
    s = undefined;
    // Only reached on firmware whose toFlatString won't take a count.
    try {
      if (!a) a = new Uint8Array(b);
      if (!E.getAddressOf(a, true)) a = undefined;
    } catch (e) {
      a = undefined;
    }
    return a;
  }

  // Puts the native image in internal flash as 'atomicgbc.bin', where it runs
  // in place and takes no variable blocks, and returns its address. It's only
  // written when the flash copy isn't byte for byte the one on the SD card.
  // A negative number says where it gave up (-5 is not enough free flash),
  // and the image is loaded into memory instead.
  function img(z: number): number {
    const st = require('Storage');
    let f: EspruinoFile | undefined;
    let c: string | Uint8Array | undefined;
    let s: string | undefined;
    let o = 0;
    let w = 0;
    try {
      for (w = 0; w < 2; w++) {
        s = st.read('atomicgbc.bin');
        o = s && s.length == z ? 0 : -1e9;
        s = undefined;
        f = E.openFile('HOLO/ATOMICGBC/ATOMICGBC.BIN', 'r');
        for (; o >= 0 && o < z; o += 2048) {
          c = f.read(2048);
          if (
            typeof c != 'string' ||
            c != st.read('atomicgbc.bin', o, c.length)
          )
            o = -1e9;
          if (!(o & 8191)) app.p(67 + (o * 13) / z);
        }
        f.close();
        f = undefined;
        if (o >= 0) break;
        // Written and read back, and it's still not the same.
        if (w) return -3;
        // Only into room that's already free, with 4 KiB left over. A
        // write that doesn't fit makes the firmware compact its flash,
        // which rewrites the OS's own files, and the OS wants 4 KiB free
        // for its logs. The 512 KiB Pip-Boy may have less room than this.
        if (st.getFree() < z + 4096) return -5;
        st.erase('atomicgbc.bin');
        f = E.openFile('HOLO/ATOMICGBC/ATOMICGBC.BIN', 'r');
        for (o = 0; o < z; o += 2048) {
          c = f.read(2048);
          if (typeof c != 'string' || !st.write('atomicgbc.bin', c, o, z)) {
            f.close();
            return -2;
          }
          app.p();
        }
        f.close();
        f = undefined;
      }
      // Zero when the flash isn't memory mapped. Thumb code has to sit on a
      // 4 byte boundary for its literal loads to land.
      o = E.getAddressOf(st.read('atomicgbc.bin')!, true);
      return o && !(o & 3) ? o : -4;
    } catch (e) {
      try {
        if (f) f.close();
      } catch (x) {
        f = undefined;
      }
      return -1;
    }
  }

  // The 20 KiB buffer the firmware reads videos and sound files into, if
  // this is the place in the firmware's code with its pointers to it. After
  // the buffer come the 88 bytes of a sound file's header and the 548 of an
  // open file, in that order until firmware 1.2.0 swapped them. The pointers
  // are different in every firmware, but those distances aren't. 0 when this
  // isn't the place.
  function at(a: number): number {
    const v = peek32(a);
    const w = peek32(a + 8) - v;
    return (w == 20484 || w == 21032) &&
      peek32(a + 20) - v == w + 16 &&
      peek32(a - 12) - v == (w == 20484 ? 20572 : 20484) &&
      v > 0x20000000 &&
      v < 0x2001ad80 &&
      !(v & 3)
      ? v + 4
      : 0;
  }

  // The address of that buffer, or 0. It used to be looked for in one place,
  // which is only right for firmware 2v29.402. Every other Pip-Boy had 20
  // KiB less for a game, and one couldn't start any (error -16). These are
  // the places in 2v29.421 (1.2.0), 2v29.402, 2v29.361 (1.1.6) and 2v29.350
  // (1.1.5). Any other firmware is searched, and all four of those have just
  // the one match.
  function buf(): number {
    let a = 0x08028000;
    let v =
      at(0x08022a68) || at(0x08023280) || at(0x08022340) || at(0x08022134);
    // Searching takes up to 4 seconds. The watchdog restarts the Pip-Boy when
    // one piece of code runs for about 11, and the rest of start() is in the
    // same piece.
    if (!v) E.kickWatchdog();
    while (!v && a > 0x0801e000) {
      a -= 4;
      if (peek32(a + 20) - peek32(a + 8) == 16) v = at(a);
    }
    return v;
  }

  // Every address in the table, as it is now. On a real device the firmware
  // has moved these buffers under a running game: the core found nothing at
  // the old address of its context and answered -9.
  function ref(): void {
    let w!: Uint8Array | number;
    let k = 0;
    // The buffers the firmware can move, for the core to keep an eye on: a
    // bit each, and bit 16 for addresses that are new.
    let p = 94223;
    mv = 0;
    ta = E.getAddressOf(T, true);
    if (S && S.r) {
      T[1] = E.getAddressOf(S.s, true);
      T[3] = E.getAddressOf(S.c, true);
      T[5] = E.getAddressOf(S.r, true);
      T[7] = E.getAddressOf(S.g, true);
      T[12] = S.k ? E.getAddressOf(S.k, true) : 0;
      T[48] = E.getAddressOf(S.m, true);
      for (k = 0; k < 9; k++) {
        w = S.w[k];
        T[74 + k] = typeof w == 'number' ? w : E.getAddressOf(w, true);
        if (k && typeof w != 'number') p |= 8 << k;
      }
      T[68] = ab ? E.getAddressOf(ab, true) : 0;
      T[69] = ab ? E.getAddressOf(S.y!, true) : 0;
      T[70] = ab ? E.getAddressOf(S.x!, true) : 0;
      T[84] = p;
    }
  }

  // One call into the core. Every address is taken again first when
  // something has run that can move a buffer, or when the table or the
  // context isn't where it was. The core answers -37 when one of the others
  // isn't. tick() does the same for PLAY.
  function go(o: AtomicGBCOp): number {
    let rc = 0;
    if (
      mv ||
      E.getAddressOf(T, true) != ta ||
      (S && E.getAddressOf(S.c, true) != T[3])
    )
      ref();
    while ((rc = nat!(o, ta, 87)) == -37) ref();
    return rc;
  }

  // Makes a whole .TMP the save. The old save waits in .BAK and is only
  // deleted once the new .SAV is in place and the right size. If it isn't,
  // put() tries to move the old one back. False means the swap isn't confirmed.
  function put(): boolean {
    let st = fs.statSync(sv + '.TMP');
    let b = 0;
    if (!st || st.size != S!.z) return false;
    if (fs.statSync(sv + '.SAV')) {
      // A .BAK next to a .SAV is left over from an older replace.
      if (fs.statSync(sv + '.BAK') && !fs.unlink(sv + '.BAK')) return false;
      if (!fs.rename(sv + '.SAV', sv + '.BAK')) return false;
      b = 1;
    }
    if (fs.rename(sv + '.TMP', sv + '.SAV')) {
      st = fs.statSync(sv + '.SAV');
      if (st && st.size == S!.z) {
        if (fs.statSync(sv + '.BAK')) fs.unlink(sv + '.BAK');
        return true;
      }
      // It doesn't check out, so it goes back to .TMP. If it won't move it's
      // deleted, but only when there's a .BAK to put back in its place.
      if (!fs.rename(sv + '.SAV', sv + '.TMP') && b) fs.unlink(sv + '.SAV');
    }
    if (b) fs.rename(sv + '.BAK', sv + '.SAV');
    return false;
  }

  // The Game Boy memory that's at the end of the screen buffer, if any is: 0
  // puts it on the card before a menu is drawn over it, 1 gets it back and 2
  // clears it, for a game that's starting.
  function tail(m: number): boolean {
    let f: EspruinoFile | undefined;
    let s: string | Uint8Array | undefined;
    let b!: Uint8Array;
    let k = S!.o;
    if (k == h.buffer.byteLength) return true;
    if (m > 1) {
      S!.r.fill(0, k);
      return true;
    }
    mv = 1;
    try {
      if (!m) b = new Uint8Array(2048);
      f = E.openFile(sv + '.MEM', m ? 'r' : 'w');
      for (; k < h.buffer.byteLength; k += 2048)
        if (m) {
          s = undefined;
          s = f.read(2048);
          if (!s || s.length != 2048) break;
          S!.r.set(s, k);
        } else {
          // By way of ordinary memory: the card can't be sent anything
          // straight from the screen buffer's.
          b.set(new Uint8Array(h.buffer, k, 2048));
          if (f.write(b) != 2048) break;
        }
      f.close();
    } catch (e) {
      k = 0;
    }
    return k == h.buffer.byteLength;
  }

  // Ends the session: no more native calls after this. It writes no cart
  // RAM, but a whole working file that's newer than the .SAV becomes the
  // save. Returns 0 when the .SAV was already up to date, 1 when changes
  // were lost and 2 when the working file became the save.
  function stop(): number {
    // 1 with changes the .SAV doesn't have, 2 when the working file has all
    // of them (the core's dirty flag is clear). Read before T goes.
    let u = rdy && S && S.b && (sd || T[47]) ? (wf && !T[47] ? 2 : 1) : 0;
    on = pz = rdy = 0;
    if (ab) Pip.audioStop();
    band(0);
    if (tm) clearTimeout(tm);
    if (iv) clearInterval(iv);
    if (si) clearInterval(si);
    if (sj) clearInterval(sj);
    if (wi) clearInterval(wi);
    tm = iv = si = sj = wi = undefined;
    Pip.removeListener('knob1', k1);
    Pip.removeListener('knob2', k2);
    Pip.removeListener('held', hd);
    // Settings writes its file in here if a value changed. It has its own
    // catch so the core and the files below are closed either way.
    try {
      if (ss) ss.remove();
    } catch (x) {
      print('ATOMIC GBC STOP: ' + x);
    }
    ss = undefined;
    // SHUTDOWN and the ROM close each get their own catch. Neither one says
    // anything about the working file, so a throw there doesn't cost the save.
    try {
      // SHUTDOWN, so the core lets go of every buffer.
      if (nat && T && E.getAddressOf(T, true)) go(7);
    } catch (y) {
      print('ATOMIC GBC STOP: ' + y);
    }
    try {
      if (rf) rf.close();
    } catch (z) {
      print('ATOMIC GBC STOP: ' + z);
    }
    // An autosave that was cut off: its .TMP is short and is never used.
    try {
      if (so) so.close();
    } catch (w) {
      print('ATOMIC GBC STOP: ' + w);
    }
    so = undefined;
    try {
      if (wf) {
        wf.close();
        if (u > 1) {
          // Two renames and no write. If put() can't finish, the whole
          // file stays behind as .TMP.
          if (fs.statSync(sv + '.TMP')) fs.unlink(sv + '.TMP');
          if (!fs.rename(sv + '.WRK', sv + '.TMP') || !put()) u = 1;
        } else fs.unlink(sv + '.WRK');
      }
    } catch (e) {
      if (u) u = 1;
      print('ATOMIC GBC STOP: ' + e);
    }
    try {
      if (S && S.o && S.o < h.buffer.byteLength && fs.statSync(sv + '.MEM'))
        fs.unlink(sv + '.MEM');
    } catch (v) {
      print('ATOMIC GBC STOP: ' + v);
    }
    rf = wf = pg = undefined;
    nat = undefined;
    S = undefined;
    T = null as never;
    ta = 0;
    return u;
  }

  // One step of writing cart RAM to the card if it changed. 0 is a failure,
  // 1 is nothing to write, 2 is written and 3 is more to do. The new save
  // goes to .TMP first and put() swaps it in, so a failed write leaves the
  // old save alone. The first step puts the resident bank in the working
  // file (ACK_SAVE) and opens the .TMP, each one after it copies 2 KiB of
  // the working file there (or writes a whole buffer that isn't paged,
  // ACK_SAVE), and the last is put(). The core gets its ACK_SAVE when its
  // bytes are taken, and sd stays set until they are in the .SAV.
  function step(): number {
    let s: string | Uint8Array | undefined;
    let rc = 0;
    if (!rdy || !nat || !S || !S.z) return 1;
    try {
      if (!so) {
        if (!S.p) {
          if (T[47]) sd = 1;
        } else if (T[47]) {
          wf!.seek(T[46] << 13);
          if (wf!.write(S.k!) != 8192) return 0;
          go(8);
          sd = 1;
        }
        if (!sd || !S.b) return 1;
        // Opening a file can make the firmware pack its memory, and that
        // moves buffers.
        mv = 1;
        so = E.openFile(sv + '.TMP', 'w');
        sk = 0;
        sd = 1;
        return 3;
      }
      if (sk < S.z) {
        if (S.p) {
          wf!.seek(sk);
          s = wf!.read(2048);
          if (s && s.length == 2048 && so.write(s) == 2048) rc = 3;
          sk += 2048;
        } else if (so.write(S.k!) == S.z) {
          go(8);
          sk = S.z;
          rc = 3;
        }
      } else {
        so.close();
        so = undefined;
        if (put()) {
          // Anything the working file got since the first step isn't all
          // in this save.
          sd = sd > 1 ? 1 : 0;
          rc = 2;
        }
      }
    } catch (e) {
      rc = 0;
    }
    if (!rc && so) {
      try {
        so.close();
      } catch (x) {
        rc = 0;
      }
      so = undefined;
    }
    return rc;
  }

  // Writes cart RAM to the card if it changed, all of it before it returns:
  // 0 is a failure, 1 is nothing to write, 2 is written. An autosave that's
  // part written is started again, with what has changed since.
  function flush(): number {
    let rc = 3;
    if (sj) clearInterval(sj);
    sj = undefined;
    if (so) {
      try {
        so.close();
      } catch (e) {
        rc = 3;
      }
      so = undefined;
    }
    while (rc > 2) rc = step();
    return rc;
  }

  // Every failure ends up on the error screen. A dirty save is written first,
  // unless writing the save is what failed. The detail line says so when the
  // save didn't make it, or when the working file made it after all.
  function fail(c: number, d?: string): void {
    let k = 0;
    if (c != 5) flush();
    k = stop();
    if (c == 5) {
      if (k > 1) d = 'SAVED FROM THE WORKING COPY';
    } else if (k == 1) d = 'SAVE NOT WRITTEN' + (d ? '  ' + d : '');
    app.go('ERR', { c: c, d: d });
  }

  // Reads ROM page p (256 bytes) into cache slot k. A short read is a
  // failure. With k under 0 it is the page PLAY missed: the core is given the
  // address its 512 byte sector was read to (T[73]) and puts both halves in
  // the cache itself when it's next called, which is ROM_LOADED as well.
  // Copying a page in here took 1.3 ms on a real device, more than reading it
  // did.
  function page(p: number, k: number): boolean {
    const n = k < 0 ? 512 : 256;
    pg = undefined;
    try {
      rf!.seek(k < 0 ? (p >> 1) * 512 : p * 256);
      pg = rf!.read(n);
    } catch (e) {
      return false;
    }
    if (!pg || pg.length != n) return false;
    if (k < 0) {
      T[73] = E.getAddressOf(pg, true);
      // 0 is not one flat block: the long way.
      return T[73] > 0 || (page(p, T[41]) && go(11) >= 0);
    }
    if (k < S!.j) S!.r.set(pg, k << 8);
    else {
      // A slot in Work RAM that isn't in use.
      k = (k - S!.j) << 8;
      ref();
      poke8(T[77 + (k >> 12)] + (k & 4095), E.toUint8Array(pg));
    }
    return true;
  }

  // ERR_ROM_MISS: reads the page the core asked for into the slot it picked,
  // then ROM_LOADED.
  function fill(): boolean {
    return page(T[30], T[41]) && go(11) >= 0;
  }

  // The ROM cache is the screen buffer, which nothing draws in while the
  // core puts the picture on the display itself. Anything drawn there (the
  // loading screen, the pause menu, Settings) went over the pages, so every
  // page the core's slot table says is in there is read again before it runs.
  // A slot with none has -1 or -2, which peek32 gives as a huge number.
  function back(): boolean {
    let k = 0;
    let p = 0;
    for (; k < S!.j; k++) {
      p = peek32(E.getAddressOf(S!.g, true) + k * 4);
      if (p < rom.n >> 8 && !page(p, k)) return false;
    }
    return true;
  }

  // ERR_RAM_MISS: writes the resident bank back if it's dirty (ACK_SAVE),
  // loads the bank the core asked for, then RAM_LOADED.
  function swap(): boolean {
    let s: string | Uint8Array | undefined;
    let k = 0;
    try {
      if (T[47]) {
        wf!.seek(T[46] << 13);
        if (wf!.write(S!.k!) != 8192) return false;
        go(8);
        sd = so ? 2 : 1;
      }
      wf!.seek(T[45] << 13);
      for (k = 0; k < 8192; k += 2048) {
        // The last piece goes before the next one is read.
        s = undefined;
        s = wf!.read(2048);
        if (!s || s.length != 2048) return false;
        S!.k!.set(s, k);
      }
    } catch (e) {
      return false;
    }
    return go(12) >= 0;
  }

  // Loads the save after INIT, which is when the core knows the save size.
  // A .SAV of any other length is left alone and the game doesn't start.
  // Returns false once it has shown the error screen.
  function restore(): boolean {
    let st: { size: number; dir: boolean } | undefined;
    let i: EspruinoFile | undefined;
    let o: EspruinoFile | undefined;
    let s: string | Uint8Array | undefined;
    let k = 0;
    let n = 0;
    // The percentages in here are for a real device that stopped at INIT.
    S!.z = T[34];
    S!.b = T[35] & 1;
    S!.p = T[35] & 16;
    app.p(88);
    if (!S!.z) {
      rdy = 1;
      return true;
    }
    if (S!.z != rom.r) {
      fail(-14);
      return false;
    }
    try {
      if (S!.b) {
        st = fs.statSync(sv + '.SAV');
        // No .SAV means a replace was cut off. A whole .TMP is the newest
        // save, then a whole .BAK. A short one is never used.
        // A short .BAK was a save once, so the game doesn't start over it.
        if (!st) {
          s = '.TMP';
          st = fs.statSync(sv + s);
          if (!st || st.size != S!.z) {
            s = '.BAK';
            st = fs.statSync(sv + s);
            if (st && st.size != S!.z) {
              fail(6, rom.s + '.BAK');
              return false;
            }
          }
          if (!st || st.size != S!.z) st = undefined;
          else if (!fs.rename(sv + s, sv + '.SAV')) throw new Error(s);
        }
        if (st && st.size != S!.z) {
          fail(6, rom.s + '.SAV');
          return false;
        }
      }
      // A new save starts as 0xFF, like an empty cartridge.
      if (!st) S!.k!.fill(255);
      app.p(90);
      if (S!.p) {
        o = E.openFile(sv + '.WRK', 'w');
        if (!st)
          for (k = 0; k < S!.z; k += 8192) if (o.write(S!.k!) != 8192) n = -1;
      }
      app.p(92, st ? 'LOADING YOUR SAVE' : undefined);
      if (st) {
        i = E.openFile(sv + '.SAV', 'r');
        for (k = 0; k < S!.z && n >= 0; k += 2048) {
          n = Math.min(2048, S!.z - k);
          // The last piece goes before the next one is read.
          s = undefined;
          s = i.read(n);
          if (!s || s.length != n || (o && o.write(s) != n)) n = -1;
          else if (!o) S!.k!.set(s, k);
        }
        i.close();
        i = undefined;
      }
      app.p(96);
      if (o) {
        o.close();
        o = undefined;
        if (n >= 0) wf = E.openFile(sv + '.WRK', 'r+');
      }
    } catch (e) {
      n = -1;
      try {
        if (i) i.close();
      } catch (x) {
        i = undefined;
      }
      // Its own catch, so the working file is closed either way.
      try {
        if (o) o.close();
      } catch (y) {
        o = undefined;
      }
    }
    if (n < 0) {
      fail(4, rom.s + '.SAV');
      return false;
    }
    rdy = 1;
    return true;
  }

  // A filled rectangle with round corners, for the border.
  function slab(
    x: number,
    y: number,
    u: number,
    v: number,
    r: number,
    c: number,
  ): void {
    h.setColor(c)
      .fillRect(x + r, y, u - r, v)
      .fillRect(x, y + r, u, v - r)
      .fillCircle(x + r, y + r, r)
      .fillCircle(u - r, y + r, r)
      .fillCircle(x + r, v - r, r)
      .fillCircle(u - r, v - r, r);
  }

  // 1 while the game owns the screen: the core writes the picture to the
  // display itself, over columns 80 to 399 and rows 16 to 303, and nothing
  // else is flushed. 0 hands the screen back to the shell.
  function band(g: number): void {
    app.f = g;
    delete Pip.blitOptions.y1;
    delete Pip.blitOptions.y2;
    h.clear();
    if (g) {
      // The border: a raised frame lit from the top left, with the picture
      // set into it behind a thin black gap. The firmware softens the screen
      // as it sends it and a line of one pixel fades, so the lit edges are two.
      slab(65, 1, 412, 316, 13, 3);
      slab(67, 3, 414, 318, 13, 1);
      slab(67, 3, 412, 316, 12, 2);
      slab(72, 8, 409, 313, 8, 1);
      slab(76, 12, 405, 309, 5, 3);
      slab(76, 12, 403, 307, 4, 0);
      // All of it once. The core only ever draws the picture, so what's
      // around it stays as it is here until the game is paused, and a row
      // that isn't sent keeps the last screen's text.
      Pip.blitScreen(h, Pip.blitOptions);
    }
  }

  // What PLAY reads from Settings, which can have changed while the game
  // was paused, and its clock: the first frame is due now and the display
  // has nothing of the game on it. LOW POWER interlaces. Then sound on or
  // off: the core makes a call's samples when the table has the buffers'
  // addresses, and none when it has 0. With sound on the queue is emptied,
  // so its free space is the empty figure.
  function son(): void {
    ab = ar = undefined;
    T[22] = app.pm > 1 ? 2 : 0;
    T[66] = app.hf;
    T[67] = app.pm | 12;
    T[71] = 0;
    // The two longer buffers are made at the start for a game that's loaded
    // with sound on. Switched on from the pause menu of one that wasn't,
    // they're made here, out of the blocks that are kept free, as long as
    // about 880 stay free afterwards (4,940 bytes over flat()'s own 500
    // blocks): fewer than that has run a real device out of memory. If
    // they don't fit, sound waits for the next game: without them it broke
    // up on a real device.
    if (app.sn && S!.a && S!.e) {
      if (!S!.y) S!.y = flat(1092, 6578);
      if (S!.y && !S!.x) S!.x = flat(1638, 4940);
    }
    // The long press is OFF, or the same thing as the press.
    di = app.bm[3] == '9' || app.bm[3] == app.bm[2] ? 1 : 0;
    if (app.sn && S!.a && S!.e && S!.y && S!.x) {
      Pip.audioStop();
      // 0 is the Pip-Boy's own volume.
      Pip.setVol(app.vo ? app.vo * 3 : Pip.settings.volume!);
      // The queue can still be emptying: the biggest figure seen is kept.
      aq = Math.max(aq, Pip.audioGetFree());
      ab = S!.a;
      ar = [ab, S!.y, S!.x];
    }
    nx = app.sn && !ab ? 1 : 0;
    mv = 1;
  }

  function menu(): void {
    let i = 0;
    h.clear()
      .setColor(3)
      .setFontMonofonto28()
      .setFontAlign(0, -1)
      .drawString('PAUSED', 240, 6)
      .setFontMonofonto23();
    for (i = 0; i < 8; i++)
      h.setColor(i == mi ? 3 : 2).drawString(
        (i == mi ? '> ' : '  ') +
          [
            'RESUME',
            'RESET GAME',
            'SAVE GAME',
            'SETTINGS',
            'PRESS START',
            'PRESS SELECT',
            'RETURN TO LIBRARY',
            'EXIT',
          ][i] +
          '  ',
        240,
        40 + i * 27,
      );
    // The numbers I need back from a real device.
    h.setColor(2)
      .setFontMonofonto16()
      .drawString(
        fps.toFixed(1) +
          ' FPS CACHE ' +
          S!.n +
          'x256 ROM MISS ' +
          T[43] +
          ' RAM MISS ' +
          T[50] +
          // Which build of this scene is running (a real device has run an
          // older one than the files I thought were on its card), and where
          // its code is: F is internal flash, M1 is memory because flash had
          // no room, M2 the flash copy didn't read back, M3 it threw.
          ' R4' +
          app.w,
        240,
        260,
      )
      .drawString(
        // Short words and single spaces: the long form ran off both edges
        // of the glass on a real device. Cart RAM, performance, free blocks.
        (S!.z ? (S!.p ? 'PAGED' : 'RESIDENT') : 'NO RAM') +
          ' ' +
          ['FULL', 'BAL', 'LOW'][app.pm] +
          ' FREE ' +
          fb +
          '>' +
          process.memory(false).free +
          // Frames the core drew in the last second it ran.
          ' DRAW ' +
          mb.toFixed(0),
        240,
        279,
      )
      .setColor(3)
      .drawString(
        ms ||
          cw ||
          (ab
            ? // Samples waiting at the last call, out of the queue's size.
              'SOUND Q ' + T[71] + '/' + aq
            : nx
              ? 'SOUND STARTS WITH THE NEXT GAME YOU LOAD.'
              : app.e.slice(0, 50)),
        240,
        299,
      );
  }

  // MENU. All input is dropped and the core isn't called again until the
  // game resumes.
  function pause(): void {
    on = 0;
    pz = 1;
    if (ab) Pip.audioStop();
    if (!tail(0)) return fail(5, 'GAME MEMORY');
    band(0);
    mi = 0;
    ms = '';
    // The wheels, the button pulses, what's held and what's waiting.
    T.fill(0, 57, 66);
    dn = hj = 0;
    wq = [0, 0, 0, 0];
    if (wi) clearInterval(wi);
    wi = undefined;
    menu();
  }

  function resume(): void {
    pz = 0;
    // tick() reads the performance setting for every frame, and the two
    // hold lengths are read from app when a wheel or button is used, so a
    // change made in Settings is in effect from here.
    son();
    ft = getTime();
    f0 = T[31];
    d0 = T[72];
    band(1);
    if (!back() || !tail(1)) return fail(4, rom.f);
    on = 1;
  }

  // Collects the Settings screen's code once its last call has returned.
  function gc(): void {
    tm = undefined;
    process.memory(true);
  }

  // BACK in the Settings screen, which writes what changed and closes itself
  // after this, or a Settings screen that didn't open. The game stays paused
  // the whole time, and it can't be resumed before both wheels are back here.
  function shut(): void {
    ss = undefined;
    Pip.onExclusive('knob1', k1);
    Pip.onExclusive('knob2', k2);
    pz = 1;
    menu();
    if (!tm) tm = setTimeout(gc, 0);
  }

  // A press in the pause menu.
  function act(): void {
    let rc = 0;
    if (mi == 2) {
      rc = flush();
      if (!rc) return fail(5, rom.s + '.SAV');
      ms =
        !S!.z || !S!.b
          ? "THIS CARTRIDGE DOESN'T KEEP SAVES."
          : rc > 1
            ? 'SAVED TO THE SD CARD.'
            : 'NOTHING NEW TO SAVE.';
      menu();
    } else if (mi == 3) {
      // Settings loads on top of the paused game and takes both wheels until
      // it calls shut(). When memory runs out in there the firmware drops
      // everything that's running, this included: no error is thrown and ss
      // is never set. The screen can be up and working by then, so pz says
      // it's open from before it loads. It went by ss once, and DATA resumed
      // the game under an open Settings screen on a real device: the next
      // click drew Settings over the ROM cache and the game ran into it.
      pz = 2;
      try {
        ss = app.sub('SET', { x: shut, f: bf });
      } catch (e) {
        ms = "SETTINGS DIDN'T LOAD.";
        shut();
      }
    } else if (mi > 5) {
      if (!flush()) return fail(5, rom.s + '.SAV');
      // Both of these come back through remove().
      if (mi > 6) app.quit();
      else app.go('LIB');
    } else {
      if (mi == 1) {
        // RESET. Page 0 never leaves the cache, but the core can still ask.
        // The core clears the Game Boy's memory, so what's on the card of it
        // has to be in its place first and go back after.
        if (!tail(1)) return fail(4, rom.f);
        while ((rc = go(3)) == -30) if (!fill()) return fail(4, rom.f);
        if (rc < 0) return fail(rc);
        if (!tail(0)) return fail(5, 'GAME MEMORY');
      }
      resume();
      // PRESS START is bit 3, PRESS SELECT is bit 2.
      if (mi > 3) T[68 - mi] = app.bh;
    }
  }

  // One click of a wheel, a being 0 for up and down and 2 for left and right.
  // Every click is a press of its own, so a game that counts presses sees as
  // many as the wheel gave. A click in a direction that isn't down is pressed
  // from the next frame, and one the other way takes over at once. A click in
  // the direction already down waits: the press it follows is cut to two
  // frames, one frame is left released, and then it gets its turn. The core
  // counts the frames down (T[57] and T[59]) and takes the waiting clicks
  // (T[58] and T[60]), and T[19] is the joypad it last gave the game.
  // The right wheel (r) can be flicked: 5 to 10 clicks, 7 to 35 ms apart. From
  // the fourth fast one on the direction is held, until 20 frames after the
  // last click. Presses of their own would stutter and run on for longer.
  function turn(a: number, d: number, r?: boolean): void {
    const v = T[57 + a];
    if (r) {
      const t = getTime();
      sn = v * d < 0 ? 0 : t - sl < 0.05 ? sn + 1 : v && sn > 2 ? sn : 0;
      sl = t;
    }
    if (r && sn > 2) {
      T[57 + a] = d * 20;
      T[58 + a] = 0;
    } else if (
      T[19] & (a ? (d < 0 ? 32 : 16) : d < 0 ? 64 : 128) &&
      v * d <= 0
    ) {
      T[57 + a] = d * app.hf;
      T[58 + a] = 0;
    } else {
      T[58 + a] = E.clip(T[58 + a] + d, -8, 8);
      if (v * d < 0) T[57 + a] = 0;
      else if (v * v > 4) T[57 + a] = d * 2;
    }
  }

  // Hands out the waiting presses. T[61] to T[64] are the frames left on A, B,
  // SELECT and START. The next press goes in once the game has been given the
  // button released, which T[19] says, and it's a short one if more wait.
  function next(): void {
    let k = 0;
    let n = 0;
    for (; k < 4; k++)
      if (wq[k]) {
        n = 1;
        if (!T[61 + k] && T[19] & (1 << k)) T[61 + k] = --wq[k] ? 2 : app.bh;
      }
    if (!n) {
      clearInterval(wi!);
      wi = undefined;
    }
  }

  // One press of whatever an input is mapped to: a is its digit in app.bm.
  // 0 to 7 are the joypad bits, 8 is the pause menu and 9 is OFF. It does
  // nothing to a button, or a direction's wheel axis, that a button holds.
  function tap(a: number, r?: boolean): void {
    if (a == 8) pause();
    else if (a > 3) {
      if (a < 8 && !(hj & (a < 6 ? 48 : 192)))
        turn(a < 6 ? 2 : 0, a == 4 || a == 7 ? 1 : -1, r);
    } else if (!((hj >> a) & 1)) {
      if (T[61 + a] || !(T[19] & (1 << a))) {
        // Still down. That press is cut to two frames and this one waits.
        wq[a] = Math.min(8, wq[a] + 1);
        if (T[61 + a] > 2) T[61 + a] = 2;
        if (!wi) wi = setInterval(next, 25);
      } else T[61 + a] = app.bh;
    }
  }

  // Works out what the buttons that are down hold, from dn and the button
  // map. A, B, SELECT and START have their own word for it (T[65]). A held
  // direction is a wheel press that's too long to run out, and it's cut to
  // two frames when it's let go, so a quick tap is still seen.
  function held(): void {
    let j = 0;
    let k = 2;
    let m = 0;
    for (; k < 9; k++)
      if ((dn >> k) & 1 && +app.bm[k] < 8) j |= 1 << +app.bm[k];
    T[65] = j & 15;
    for (k = 0; k < 4; k += 2) {
      m = k ? 48 : 192;
      if (j & m) {
        T[57 + k] = j & (k ? 32 : 64) ? -1e6 : 1e6;
        T[58 + k] = 0;
      } else if (hj & m) T[57 + k] = E.clip(T[57 + k], -2, 2);
    }
    hj = j;
  }

  // Left wheel. In the pause menu a press picks the row.
  function k1(d: KnobDirection, lg?: boolean): void {
    if (pz > 1) {
      // Settings is open and this wheel is still mine, so it never got as
      // far as taking it.
      ms = "SETTINGS DIDN'T LOAD.";
      shut();
    } else if (pz) {
      if (d) {
        mi = (mi + (d > 0 ? 1 : 7)) % 8;
        ms = '';
        menu();
      } else act();
    } else if (on) {
      if (d) tap(+app.bm[d < 0 ? 0 : 1]);
      else if (lg) tap(+app.bm[3]);
      // hd() has already pressed it when it can be held. The menu waits
      // for the release, which would pick its first row otherwise.
      else if (!di || app.bm[2] == '8') tap(+app.bm[2]);
    }
  }

  // Right wheel. The Pip-Boy's has no press.
  function k2(d: KnobDirection): void {
    if (d) {
      if (pz) k1(d);
      else if (on) tap(+app.bm[d < 0 ? 4 : 5], true);
    }
  }

  // A button went down or came up, from the shell: i is its place in app.bm,
  // 2 for the left wheel's press, then 6, 7 and 8 for STATS, ITEMS and DATA.
  // In the pause menu DATA closes it, and so does the button that opens it.
  // None of them do anything while Settings is open.
  function hd(i: number, s: boolean): void {
    const a = +app.bm[i];
    if (pz) {
      if (s && pz < 2 && i > 2 && (i > 7 || a == 8)) resume();
    } else if (on && (i > 2 || di)) {
      if (s) {
        if (a < 4) T[61 + a] = app.bh;
        dn |= 1 << i;
      } else dn &= ~(1 << i);
      held();
      if (s && i > 2 && a == 8) pause();
    }
  }

  // PLAY: the core runs the frames that are due by its own clock, draws the
  // ones there's time for and works out the joypad, and comes back with
  // nothing done when the next frame is more than 5 ms off. All of that was
  // done here until a real device showed where the time went: about 9 ms of
  // JavaScript a call (a step of this interpreter is 0.1 ms) against 3.5 ms
  // for a frame, which left time to draw 11 frames a second. What's left
  // here is the sound queue and the two kinds of miss.
  //
  // Sound: a call's samples go on the end of what's already queued. The
  // firmware takes them out 1,024 at a time, so the queue has to hold that
  // many whenever it comes for them: when it has run dry, five frames of
  // silence go in ahead, and the calls after this one can be a little late
  // without a gap. Dry in the middle of a game (T[71] isn't 0) means the
  // game was held up for longer than the queue lasts, by reading ROM off
  // the card: the core is told (bit 4 of T[67]) and keeps two frames more
  // waiting each time, up to three times (bits 5 and 6), and as many more
  // frames of silence go in here. The core makes exactly as much sound as is played while
  // the game keeps up, so the queue stays that full. It's told how much is
  // waiting (T[71]) and stretches the next call's sound over a longer
  // buffer when that's nearly nothing, so music slows down with a game
  // that can't keep up and doesn't break up. Every buffer handed to the
  // firmware is a whole flat one. Views of part of a longer buffer played
  // nothing on a real device and took about 35 ms a call.
  function tick(): void {
    let rc = 0,
      i = 0;
    if (!on) return;
    if (
      mv ||
      E.getAddressOf(T, true) != ta ||
      E.getAddressOf(S!.c, true) != T[3]
    )
      ref();
    // A miss is served and the call made again at once. The page is read
    // here: going through page() for it took 2.3 ms a miss on a real
    // device and this takes 1.4, and a game that keeps more of itself in
    // use than the cache holds misses fifty times a second. It's the whole
    // sector the page is in, because half of one takes the card as long.
    // page() is still the way when the read didn't come back whole and flat.
    for (;;) {
      rc = nat!(13, ta, 87);
      if (rc == -30) {
        try {
          rf!.seek((T[30] >> 1) * 512);
          pg = rf!.read(512);
        } catch (e) {
          pg = undefined;
        }
        if (
          (!pg || pg.length != 512 || !(T[73] = E.getAddressOf(pg, true))) &&
          !page(T[30], -1)
        )
          return fail(4, 'ROM PAGE ' + T[30]);
      } else if (rc == -34) {
        if (!swap()) return fail(5, 'RAM BANK ' + T[45]);
      } else if (rc == -37) {
        // A buffer has moved. The page that's waiting may have as well.
        ref();
        if (T[73]) T[73] = E.getAddressOf(pg!, true);
      } else break;
    }
    if (rc > 0) {
      if (T[54]) {
        rc = Pip.audioGetFree();
        if (rc >= aq) {
          aq = rc;
          i = (T[67] >> 5) & 3;
          if (T[71]) {
            T[67] |= 16;
            if (i < 3) i++;
          }
          i = 5 + i * 2;
          rc -= i * 273;
          while (i--) Pip.audioStartVar(S!.e!, AO);
        }
        Pip.audioStartVar(ar![T[54] / 273 - 1], AO);
        T[71] = aq - rc;
      }
    } else if (rc) fail(rc, 'PC 0x' + T[40].toString(16));
  }

  // One piece of an autosave. All of a 32 KiB save at once held the game
  // up for a sixth of a second on a real device, and the sound with it. A
  // piece is 4 to 8 ms, the first and the last a few times that.
  function part(): void {
    const rc = step();
    if (rc < 3) {
      if (sj) clearInterval(sj);
      sj = undefined;
      if (!rc) fail(5, rom.s + '.SAV');
    }
  }

  // Once a second, outside the frame loop: the pause menu's numbers, the
  // held buttons from the pins themselves in case an edge was missed, and
  // every address taken again whatever the two that tick() checks say.
  // Every 30 seconds an autosave is started if cart RAM changed.
  function sec(): void {
    const t = getTime();
    let n = 0;
    if (on) {
      fps = (T[31] - f0) / (t - ft);
      mb = (T[72] - d0) / (t - ft);
      f0 = T[31];
      d0 = T[72];
      ft = t;
      n =
        (di && ENC1_PRESS.read() ? 4 : 0) |
        (BTN_STATS.read() ? 64 : 0) |
        (BTN_ITEMS.read() ? 128 : 0) |
        (BTN_DATA.read() ? 256 : 0);
      if (n != dn) {
        dn = n;
        held();
      }
      if (++sc > 29) {
        sc = 0;
        if ((T[47] || sd) && !sj) sj = setInterval(part, 50);
      }
    }
    mv = 1;
  }

  // Session setup. Runs once from a timeout so the scene is in place first.
  function start(): void {
    let n = 0;
    let rc = 0;
    // The native image's address in flash (negative when it isn't there).
    let ia = 0;
    let st: { size: number; dir: boolean } | undefined;
    // For the Game Boy's memory: the firmware's file buffer (0 when it wasn't
    // found), and a piece of the memory.
    let x = 0;
    let w: Uint8Array | undefined;
    // The smallest cart RAM buffer that works: one bank of a big save.
    const k = rom.r > 8192 ? 8192 : rom.r;
    tm = undefined;
    try {
      // The shell shut the OS down and packed memory before this scene was
      // loaded. Whatever loading it left lying around is collected here, so
      // the cache is sized from what's really free.
      app.p(66);
      fb = process.memory(true).free;
      if (typeof E.nativeCall != 'function') return fail(9);
      st = fs.statSync('HOLO/ATOMICGBC/ATOMICGBC.BIN');
      if (!st) return fail(1);
      ia = img(st.size);
      // In memory the core takes about 1,800 blocks that would have been
      // ROM cache, and a real device ran at a crawl like that.
      if (ia < 0) cw = 'CORE IN RAM (' + ia + '). INTERNAL FLASH IS FULL.';
      // From flash it's called at its own address. In memory it's an offset
      // into a copy the function keeps, and that copy is 15 KiB of blocks.
      nat = (
        ia > 0
          ? E.nativeCall(ia + 1, 'int(int,int,int)')
          : E.nativeCall(
              1,
              'int(int,int,int)',
              fs.readFileSync('HOLO/ATOMICGBC/ATOMICGBC.BIN'),
            )
      ) as AtomicGBCNative;
      app.p(81);
      T = new Int32Array(87);
      if (!E.getAddressOf(T, true)) return fail(3, 'TABLE');
      // QUERY. The buffer sizes come from the core, not from constants.
      rc = go(0);
      if (rc < 0) return fail(rc);
      // An older ATOMICGBC.BIN left on the card answers a lower number. One
      // ran on a real device with no sound and nothing to say why.
      if (T[24] != 10 || T[27] != 87) return fail(2, 'ABI ' + T[24]);
      // ROM cache: the firmware's screen buffer, all 38,400 bytes of it. The
      // core writes the picture to the display itself and the buffer is only
      // drawn in for the menus, so it's 150 pages of 256 bytes where the
      // 14 KiB of variable blocks left over used to hold 56. On a real device
      // those missed up to 25 times a second in Pokemon Red's intro, at about
      // 7 ms a miss, and the game ran at 46 FPS there. With the whole buffer
      // it's 58. back() has what happens when a menu draws over it.
      //
      // The pages were 512 bytes, and 1 KiB for a game over 2 MiB. One of
      // those missed 260 times a second in play on a real device and ran at
      // 13 to 19 FPS: it reads a little from each of far more pages than
      // there was room for. See "ROM cache" in ATOMICGBC.c.
      S = {
        s: flat((T[25] + 3) & ~3, 0)!,
        c: flat((T[26] + 3) & ~3, 0)!,
        // 8 bytes a slot: the buffer's 150 and the 96 in Work RAM.
        g: flat(1968, 0)!,
        m: flat(1024, 0)!,
        r: new Uint8Array(h.buffer),
        w: [],
        o: h.buffer.byteLength,
        n: 0,
        j: 0,
        z: 0,
        b: 0,
        p: 0,
      };
      // One bank of cart RAM first. It's a fixed size, and on a real device
      // a cache that went in ahead of it left 1,149 blocks free with no 8 KiB
      // run among them (error 3, RAM).
      if (k) S.k = flat(k, 0);
      // One frame of sound (273 samples of 16 bits) and one of silence.
      // They're there with sound off too, so it can be switched on from the
      // pause menu.
      S.a = flat(546, 0);
      S.e = flat(546, 0);
      // Two and three frames' worth, for sound stretched over a slow game.
      // Only made with sound on: they'd be cache pages otherwise.
      if (app.sn) {
        S.y = flat(1092, 0);
        S.x = flat(1638, 0);
      }
      // The Game Boy's own memory: 16 KiB of Video RAM and eight banks of
      // 4 KiB of Work RAM. The first 20 KiB of it go in the buffer the
      // firmware reads videos and sound files into, which nothing uses while
      // a game runs: I filled it with a pattern on a real device, and reading
      // and writing the card and playing a game's sound left it alone.
      x = buf();
      for (rc = 0; rc < 9; rc++) {
        w = undefined;
        if (x && rc < 2) S.w.push(x + rc * 16384);
        else {
          // Then variable blocks, as long as about 880 stay free, and what's
          // left goes at the end of the ROM cache. The core won't start with
          // less than T[51] pages of that, so once it's down to them the
          // blocks are used for as long as flat() allows it.
          if (rc) w = flat(4096, 4940);
          if (rc && !w && (S.o - 4096) >> 8 < T[51]) w = flat(4096, 0);
          if (!w) S.o -= rc ? 4096 : 16384;
          S.w.push(w || E.getAddressOf(h.buffer, true) + S.o);
        }
      }
      w = undefined;
      // The banks of Work RAM a game hasn't used yet are ROM cache as well:
      // the last six of them. The core takes one back when it's needed.
      S.j = S.o >> 8;
      S.n = n = S.j + 96;
      // The whole save in place of the one bank, if there's still room.
      if (k < rom.r) S.k = flat(rom.r, 6500) || S.k;
      if (!S.s || !S.c || !S.g || !S.m || (k && !S.k) || S.j < T[51])
        // The first buffer that didn't fit, the free blocks before and now
        // (with the ones that fit still held), the size of a block, and
        // where the native image is.
        return fail(
          // -5 is no room in flash for the native core. It's in memory then,
          // where the buffers were meant to go, and a real device got here.
          ia == -5 ? 11 : 3,
          (!S.s
            ? 'STATE'
            : !S.c || !S.g || !S.m
              ? 'TABLES'
              : k && !S.k
                ? 'RAM'
                : 'WORK RAM') +
            '  FREE ' +
            fb +
            '>' +
            process.memory(false).free +
            '  BLOCK ' +
            process.memory(false).blocksize +
            (ia > 0 ? '  FLASH' : '  IMG ' + ia),
        );
      // A flat allocation that doesn't fit first time can make the firmware
      // rearrange memory. The table's address from before QUERY was stale
      // by here on a real device, and the core answered -3. go() takes
      // every address again before the calls below.
      if (!E.getAddressOf(T, true)) return fail(3, 'TABLE');
      app.p(84, 'READING THE CARTRIDGE');
      try {
        rf = E.openFile('ROMS/GBC/' + rom.f, 'r');
      } catch (e) {
        rf = undefined;
      }
      if (!rf) return fail(7, rom.f);
      T.set([
        10,
        E.getAddressOf(S.s, true),
        S.s.length,
        E.getAddressOf(S.c, true),
        S.c.length,
        E.getAddressOf(S.r, true),
        S.j << 8,
        E.getAddressOf(S.g, true),
        n * 8,
        rom.n,
        8,
        n,
        S.k ? E.getAddressOf(S.k, true) : 0,
        S.k ? S.k.length : 0,
        // The picture goes to the display and not to a buffer.
        0,
        0,
        0,
        80,
        16,
        255,
      ]);
      T[48] = E.getAddressOf(S.m, true);
      T[49] = S.m.length;
      T[83] = S.j;
      son();
      // A zero address means the buffer isn't one flat block after all.
      if (!T[1] || !T[3] || !T[5] || !T[7] || !T[48] || (S.k && !T[12]))
        return fail(3, 'ADDRESS');
      // CACHE_RESET, then INIT until it has the two pages it needs.
      rc = go(9);
      if (rc < 0) return fail(rc);
      while ((rc = go(1)) == -30) if (!fill()) return fail(4, rom.f);
      if (rc < 0) return fail(rc, 'AT 0x' + T[29].toString(16));
      app.p(86);
      if (!restore()) return;
      app.p(100, 'READY');
      app.o = undefined;
      // The loading screen closes like a shutter, from the top and the bottom.
      // A flush of a few rows leaves one of them out, so each is sent with the
      // row next to it, and band() sends the whole screen after this.
      for (n = 0; n < 160; n += 8) {
        h.clearRect(0, n, 479, n + 7).clearRect(0, 312 - n, 479, 319 - n);
        Pip.blitOptions.y1 = n;
        Pip.blitOptions.y2 = n + 8;
        Pip.blitScreen(h, Pip.blitOptions);
        Pip.blitOptions.y1 = 311 - n;
        Pip.blitOptions.y2 = 319 - n;
        Pip.blitScreen(h, Pip.blitOptions);
      }
      ft = getTime();
      band(1);
      // The loading screen was drawn over the pages read so far, and over
      // any of the Game Boy's memory that's in there.
      if (!back() || !tail(2)) return fail(4, rom.f);
      on = 1;
      // Often enough that a frame is never started much later than it's due:
      // a call that's early costs half a millisecond.
      iv = setInterval(tick, 4);
      si = setInterval(sec, 1000);
    } catch (e) {
      fail(10, '' + e);
    }
  }

  // The OS has the screen by now, so the console is the only place to say
  // the save didn't make it.
  function remove(): void {
    flush();
    if (stop() == 1) print('ATOMIC GBC: SAVE NOT WRITTEN');
  }

  Pip.onExclusive('knob1', k1);
  Pip.onExclusive('knob2', k2);
  Pip.on('held', hd);
  tm = setTimeout(start, 60);

  return { remove: remove };
});
