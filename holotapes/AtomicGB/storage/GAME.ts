(function (app: AtomicGBApp, p?: AtomicGBSceneParam): AtomicGBScene {
  // One game session: the native core, its buffers, the run loop, input, the
  // pause menu and the save file. Settings opens on top of the pause menu. The numbers passed to nat() and the T[]
  // indexes are ABI 6 of ATOMICGB.c, named in TYPES.d.ts.

  const rom = p as AtomicGBRom;
  // Save path without an extension. .SAV is the save, .TMP is a whole new
  // save on its way in, .BAK is the old save while the new one moves into
  // place, .WRK is the working copy cart RAM banks page through.
  const sv = 'HOLO/ATOMICGB/SAVES/' + rom.s;
  // Frames left on the A, B, SELECT and START pulses, in joypad bit order.
  const bt = new Uint8Array(4);
  // Native entry point, the session's buffers, the table and its address.
  let nat: AtomicGBNative | undefined;
  let S: AtomicGBSession | undefined;
  let T!: Int32Array;
  let ta = 0;
  // ROM file, open for the whole session, and the working save file.
  let rf: EspruinoFile | undefined;
  let wf: EspruinoFile | undefined;
  // 1 while frames run, 1 while the pause menu is up, 1 once the save has
  // loaded (nothing is written to the card before that), and 1 while the
  // working file holds changes the .SAV doesn't.
  let on = 0;
  let pz = 0;
  let rdy = 0;
  let sd = 0;
  // Start timeout (later the one that collects a closed Settings screen),
  // frame interval and save interval.
  let tm: number | undefined;
  let iv: number | undefined;
  let si: number | undefined;
  // The OS's own 'mode' listeners, kept while mine is in their place.
  let om: AtomicGBModeListener[] | undefined;
  // The wheels: up and down in 0 and 1, left and right in 2 and 3. The first
  // of each pair is the frames left on the press, negative for up or left,
  // and the second is the clicks still waiting for their own press.
  const dr = new Int8Array(4);
  // Joypad byte last sent, and 1 when the next frame's input is due.
  let lj = -1;
  let nf = 1;
  // Time the next frame is due, frames drawn, and the one second window the
  // frames per second figure comes from.
  let tn = 0;
  let fc = 0;
  let f0 = 0;
  let ft = 0;
  let fps = 0;
  // Where the time goes, for the pause menu: seconds spent in RUN calls and
  // in ROM page reads during the current one second window with their
  // counts, then that window's RUN calls, milliseconds of RUN a frame and
  // milliseconds per page read.
  let tr = 0;
  let nr = 0;
  let tf = 0;
  let nm = 0;
  let pr = 0;
  let mr = 0;
  let mf = 0;
  // The same for my own screen flushes: seconds, count, milliseconds each.
  // Then the time of the last flush and 1 when a frame has been drawn since.
  let tb = 0;
  let nb = 0;
  let mb = 0;
  let lf = 0;
  let fd = 0;
  // The colours the core writes to the display itself: the four shades for
  // even screen rows, then for odd ones, as RGB565. The firmware's flush
  // isn't used for the picture at all then, and it took 28 ms a time on a
  // real device.
  const pl = new Uint16Array(16);
  // Free blocks when start() began, before any buffer. The pause menu and
  // error 3 show it.
  let fb = 0;
  // How a frame of sound is handed to the firmware: 16-bit samples at
  // 16 kHz. Then the audio queue's free space when it's empty.
  const AO: PipAudioVarOptions = { encoding: 16, sampleRate: 16000 };
  let aq = 0;
  // For the pause menu while sound is being brought up on a real device:
  // frames of sound queued this session, and the queue's free space at the
  // last one.
  let sq = 0;
  let sk = 0;
  // The buffer the core writes the next frame's sound to while sound is
  // on, and the ones it's picked from: one, two and three frames long.
  let ab: Uint8Array | undefined;
  let ar: Uint8Array[] | undefined;
  // Seconds spent queueing sound in the current one second window, and
  // the last window's milliseconds a frame, for the pause menu.
  let ts = 0;
  let mq = 0;
  // 1 when something has run that can make the firmware move a buffer.
  let mv = 1;
  // 1 when the last tick ended with frames still due: the game is behind.
  let lg = 0;
  // Frames the next RUN call is for: 2 when the game is behind, else 1.
  let bn = 1;
  // 1 when sound is on in Settings and its buffers didn't fit.
  let nx = 0;
  // For the pause menu, when the native core didn't fit in flash.
  let cw = '';
  // Pause menu row and its message line.
  let mi = 0;
  let ms = '';
  // The Settings screen, while it's open over the pause menu.
  let ss: AtomicGBScene | undefined;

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

  // Puts the native image in internal flash as 'atomicgb.bin', where it runs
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
        s = st.read('atomicgb.bin');
        o = s && s.length == z ? 0 : -1e9;
        s = undefined;
        f = E.openFile('HOLO/ATOMICGB/ATOMICGB.BIN', 'r');
        for (; o >= 0 && o < z; o += 2048) {
          c = f.read(2048);
          if (typeof c != 'string' || c != st.read('atomicgb.bin', o, c.length))
            o = -1e9;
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
        st.erase('atomicgb.bin');
        f = E.openFile('HOLO/ATOMICGB/ATOMICGB.BIN', 'r');
        for (o = 0; o < z; o += 2048) {
          c = f.read(2048);
          if (typeof c != 'string' || !st.write('atomicgb.bin', c, o, z)) {
            f.close();
            return -2;
          }
        }
        f.close();
        f = undefined;
      }
      // Zero when the flash isn't memory mapped. Thumb code has to sit on a
      // 4 byte boundary for its literal loads to land.
      o = E.getAddressOf(st.read('atomicgb.bin')!, true);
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

  // Every address in the table, as it is now. On a real device the firmware
  // has moved these buffers under a running game: the core found nothing at
  // the old address of its context and answered -9.
  function ref(): void {
    mv = 0;
    ta = E.getAddressOf(T, true);
    if (S && S.r) {
      T[1] = E.getAddressOf(S.s, true);
      T[3] = E.getAddressOf(S.c, true);
      T[5] = E.getAddressOf(S.r, true);
      T[7] = E.getAddressOf(S.g, true);
      T[12] = S.k ? E.getAddressOf(S.k, true) : 0;
      T[48] = E.getAddressOf(S.m, true);
      T[52] = ab ? E.getAddressOf(ab, true) : 0;
      T[56] = E.getAddressOf(pl, true);
    }
  }

  // One call into the core. The addresses are taken again first, except
  // for a RUN with nothing to say they've changed: that's the one call made
  // every frame, and it only checks the table and the context.
  function go(o: AtomicGBOp): number {
    if (
      o != 2 ||
      mv ||
      E.getAddressOf(T, true) != ta ||
      E.getAddressOf(S!.c, true) != T[3]
    )
      ref();
    return nat!(o, ta, 57);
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

  // Ends the session: no more native calls after this. It writes no cart
  // RAM, but a whole working file that's newer than the .SAV becomes the
  // save. Returns 0 when the .SAV was already up to date, 1 when changes
  // were lost and 2 when the working file became the save.
  function stop(): number {
    let k = 0;
    // 1 with changes the .SAV doesn't have, 2 when the working file has all
    // of them (the core's dirty flag is clear). Read before T goes.
    let u = rdy && S && S.b && (sd || T[47]) ? (wf && !T[47] ? 2 : 1) : 0;
    on = pz = rdy = 0;
    if (ab) Pip.audioStop();
    band(0);
    if (tm) clearTimeout(tm);
    if (iv) clearInterval(iv);
    if (si) clearInterval(si);
    tm = iv = si = undefined;
    Pip.removeListener('knob1', k1);
    Pip.removeListener('knob2', k2);
    // The mode buttons go back to the OS, once. EXIT comes through here
    // before it asks the OS to close the app. This comes before anything
    // that can throw, or the buttons would be dead until a reboot.
    if (om) {
      Pip.removeListener('mode', md);
      for (k = 0; k < om.length; k++) Pip.on('mode', om[k]);
      om = undefined;
    }
    // Settings writes its file in here if a value changed. It has its own
    // catch so the core and the files below are closed either way.
    try {
      if (ss) ss.remove();
    } catch (x) {
      print('ATOMIC GB STOP: ' + x);
    }
    ss = undefined;
    // SHUTDOWN and the ROM close each get their own catch. Neither one says
    // anything about the working file, so a throw there doesn't cost the save.
    try {
      // SHUTDOWN, so the core lets go of every buffer.
      if (nat && T && E.getAddressOf(T, true)) go(7);
    } catch (y) {
      print('ATOMIC GB STOP: ' + y);
    }
    try {
      if (rf) rf.close();
    } catch (z) {
      print('ATOMIC GB STOP: ' + z);
    }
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
      print('ATOMIC GB STOP: ' + e);
    }
    rf = wf = undefined;
    nat = undefined;
    S = undefined;
    T = null as never;
    ta = 0;
    return u;
  }

  // Writes cart RAM to the card if it changed. 0 is a failure, 1 is nothing
  // to write, 2 is written. The new save goes to .TMP first and put() swaps
  // it in, so a failed write leaves the old save alone. The core only gets
  // its ACK_SAVE once the new bytes are in the .SAV.
  function flush(): number {
    let o: EspruinoFile | undefined;
    let s: string | Uint8Array | undefined;
    let k = 0;
    if (!rdy || !nat || !S || !S.z) return 1;
    try {
      if (!S.p) {
        if (T[47]) sd = 1;
      } else if (T[47]) {
        // Paged: the resident bank goes back to the working file. ACK_SAVE.
        wf!.seek(T[46] << 13);
        if (wf!.write(S.k!) != 8192) return 0;
        go(8);
        sd = 1;
      }
      if (!sd || !S.b) return 1;
      o = E.openFile(sv + '.TMP', 'w');
      if (S.p)
        for (k = 0; k < S.z; k += 2048) {
          wf!.seek(k);
          // The last piece goes before the next one is read.
          s = undefined;
          s = wf!.read(2048);
          if (!s || s.length != 2048 || o.write(s) != 2048) k = 1e9;
        }
      else if (o.write(S.k!) != S.z) k = 1e9;
      o.close();
      o = undefined;
      if (k > 1e8 || !put()) return 0;
      // ACK_SAVE for the whole buffer.
      if (!S.p) go(8);
      sd = 0;
      return 2;
    } catch (e) {
      try {
        if (o) o.close();
      } catch (x) {
        o = undefined;
      }
      return 0;
    }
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

  // Reads ROM page p into cache slot k. A short read is a failure.
  function page(p: number, k: number): boolean {
    let s: string | Uint8Array | undefined;
    try {
      rf!.seek(p << S!.q);
      s = rf!.read(1 << S!.q);
    } catch (e) {
      return false;
    }
    if (!s || s.length != 1 << S!.q) return false;
    S!.r.set(s, k << S!.q);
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
  // page the core's map says is in a slot is read again before it runs.
  function back(): boolean {
    let p = 0;
    for (; p < (rom.n + (1 << S!.q) - 1) >> S!.q; p++)
      if (S!.m[p] != 255 && !page(p, S!.m[p])) return false;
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
        sd = 1;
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
    // The step numbers in here are for a real device that stopped at 4.
    S!.z = T[34];
    S!.b = T[35] & 1;
    S!.p = T[35] & 16;
    app.p(4.1);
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
      app.p(4.2);
      if (S!.p) {
        o = E.openFile(sv + '.WRK', 'w');
        if (!st)
          for (k = 0; k < S!.z; k += 8192) if (o.write(S!.k!) != 8192) n = -1;
      }
      app.p(4.3);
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
      app.p(4.4);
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

  // 1 while the game owns the screen: only the rows the picture is on get
  // flushed, and only by tick(). 0 hands the whole screen back to the shell.
  function band(g: number): void {
    app.f = g;
    if (g) {
      // The whole screen once, while it's still blank. After this only the
      // picture's rows are flushed, and the rows above and below them would
      // keep whatever was last sent: the pause menu's title and status lines.
      Pip.blitScreen(h, Pip.blitOptions);
      Pip.blitOptions.y1 = 16;
      Pip.blitOptions.y2 = 303;
    } else {
      // What's in the buffer is ROM pages. The shell flushes it again from
      // here on.
      h.clear();
      delete Pip.blitOptions.y1;
      delete Pip.blitOptions.y2;
    }
  }

  // Sound on or off, from the setting. The core writes a frame's samples
  // when the table has a buffer's address, and makes none when it has 0.
  // With sound on the queue is emptied, so its free space is the empty
  // figure.
  function son(): void {
    ab = ar = undefined;
    // The two longer buffers are made at the start for a game that's loaded
    // with sound on. Switched on from the pause menu of one that wasn't,
    // they're made here, out of the blocks that are kept free, as long as
    // about 880 stay free afterwards (4,940 bytes over flat()'s own 500
    // blocks): fewer than that has run a real device out of memory. If
    // they don't fit, sound waits for the next game: without them it broke
    // up on a real device.
    if (app.sn && S!.a && S!.e) {
      if (!S!.y) S!.y = flat(1072, 6548);
      if (S!.y && !S!.x) S!.x = flat(1608, 4940);
    }
    if (app.sn && S!.a && S!.e && S!.y && S!.x) {
      Pip.audioStop();
      aq = Pip.audioGetFree();
      ab = S!.a;
      ar = [ab, S!.y, S!.x];
    }
    nx = app.sn && !ab ? 1 : 0;
    T[52] = ab ? E.getAddressOf(ab, true) : 0;
    T[53] = T[52] ? 536 : 0;
    T[55] = 268;
    bn = 1;
    mv = 1;
  }

  // Queues the frame of sound the core has just made. Each call goes on
  // the end of what's already queued (measured: free space drops by 268 a
  // call). When the queue has run dry, three frames of silence go in ahead,
  // so the frames after this one can be a little late without a gap. With
  // 3,000 samples already waiting, this frame is dropped.
  //
  // A game that runs slower than a real one makes sound slower than the
  // speaker plays it, and the gaps are what made it choppy on a real
  // device. So the fewer samples there are waiting, the longer the buffer
  // the core is given for the next frame, up to three frames' worth: the
  // music slows down with the game, at its own pitch, and doesn't break up.
  //
  // Every buffer handed to the firmware is a whole flat one. Views of part
  // of a longer buffer played nothing on a real device and took about
  // 35 ms a call, and so does anything that isn't flat.
  function snd(): void {
    let k = Pip.audioGetFree();
    if (k > aq) aq = k;
    if (k >= aq) {
      Pip.audioStartVar(S!.e!, AO);
      Pip.audioStartVar(S!.e!, AO);
      Pip.audioStartVar(S!.e!, AO);
    }
    if (k > aq - 3000) {
      Pip.audioStartVar(ab!, AO);
      sq++;
    }
    sk = k;
    // The next call runs two frames, and their sound shares one buffer:
    // two frames' worth with 1,200 samples waiting, three frames' worth
    // (half as long again) with 400. With fewer it's back to a frame a
    // call, stretched to three times. A call costs about 9 ms of JavaScript
    // on a real device whatever it does (a loop step alone takes 87 us),
    // so a game that's on time runs in pairs as well: tick() waits until
    // both frames are due. Three frames a call was tried and was slower:
    // the buffer it needs took four pages from the ROM cache, and Pokemon
    // Red's menu went from no misses to 17 a second.
    k = aq - k;
    bn = k < 400 ? 1 : 2;
    ab = ar![bn < 2 ? 2 : k < 1200 ? 2 : 1];
    T[52] = E.getAddressOf(ab, true);
    T[53] = ab.length;
    T[55] = ab.length >> 1;
  }

  // What sound is doing, for the pause menu's last line: frames queued, the
  // samples waiting at the last one out of the queue's size, the samples
  // asked for in the next frame (268 is a game at full speed), and the
  // milliseconds a frame that queueing took.
  function sst(): string {
    return (
      'SOUND ' +
      sq +
      ' Q ' +
      (aq - sk) +
      '/' +
      aq +
      ' N ' +
      T[55] +
      ' MS ' +
      mq.toFixed(1)
    );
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
          'x' +
          (1 << S!.q) +
          ' ROM MISS ' +
          T[43] +
          ' RAM MISS ' +
          T[50] +
          // Which build of this scene is running (a real device has run an
          // older one than the files I thought were on its card), and where
          // its code is: F is internal flash, M1 is memory because flash had
          // no room, M2 the flash copy didn't read back, M3 it threw.
          ' R21' +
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
          ' RUN ' +
          pr +
          'x' +
          mr.toFixed(0) +
          ' FILL ' +
          mf.toFixed(0) +
          (T[56] ? ' DRAW ' : ' BLIT ') +
          mb.toFixed(0),
        240,
        279,
      )
      .setColor(3)
      .drawString(
        ms ||
          cw ||
          (ab
            ? sst()
            : nx
              ? 'SOUND STARTS WITH THE NEXT GAME YOU LOAD.'
              : app.e.slice(0, 50)),
        240,
        299,
      );
  }

  // DATA. All input is dropped and the core isn't called again until the
  // game resumes.
  function pause(): void {
    on = 0;
    pz = 1;
    if (ab) Pip.audioStop();
    band(0);
    mi = 0;
    dr.fill(0);
    ms = '';
    bt.fill(0);
    menu();
  }

  function resume(): void {
    pz = 0;
    h.clear();
    // tick() reads the performance setting for every frame, and the two
    // hold lengths are read from app when a wheel or button is used, so a
    // change made in Settings is in effect from here.
    son();
    lj = -1;
    nf = 1;
    tn = ft = getTime();
    f0 = fc;
    band(1);
    if (!back()) return fail(4, rom.f);
    on = 1;
  }

  // Collects the Settings screen's code once its last call has returned.
  function gc(): void {
    tm = undefined;
    process.memory(true);
  }

  // BACK in the Settings screen. The game stays paused the whole time.
  function shut(): void {
    const s = ss;
    ss = undefined;
    // The wheels and the pause menu come back even if Settings won't close.
    try {
      if (s) s.remove();
    } catch (e) {
      print('ATOMIC GB SET: ' + e);
    }
    Pip.onExclusive('knob1', k1);
    Pip.onExclusive('knob2', k2);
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
      // it calls shut().
      try {
        ss = app.sub('SET', { x: shut });
      } catch (e) {
        Pip.onExclusive('knob1', k1);
        Pip.onExclusive('knob2', k2);
        ms = "SETTINGS DIDN'T LOAD.";
        menu();
      }
    } else if (mi > 5) {
      if (!flush()) return fail(5, rom.s + '.SAV');
      // Both of these come back through remove().
      if (mi > 6) app.quit();
      else app.go('LIB');
    } else {
      if (mi == 1) {
        // RESET. Page 0 never leaves the cache, but the core can still ask.
        while ((rc = go(3)) == -30) if (!fill()) return fail(4, rom.f);
        if (rc < 0) return fail(rc);
      }
      resume();
      // PRESS START is bit 3, PRESS SELECT is bit 2.
      if (mi > 3) bt[7 - mi] = app.bh;
    }
  }

  // One click of a wheel, a being 0 for up and down and 2 for left and right.
  // Every click is a press of its own, so a game that counts presses sees as
  // many as the wheel gave. A click in a direction that isn't down is pressed
  // from the next frame, and one the other way takes over at once. A click in
  // the direction already down waits: the press it follows is cut to two
  // frames, one frame is left released, and then it gets its turn.
  function turn(a: number, d: number): void {
    if (lj & (a ? (d < 0 ? 32 : 16) : d < 0 ? 64 : 128) && dr[a] * d <= 0) {
      dr[a] = d * app.hf;
      dr[a + 1] = 0;
    } else {
      dr[a + 1] = E.clip(dr[a + 1] + d, -8, 8);
      if (dr[a] * d < 0) dr[a] = 0;
      else if (dr[a] * dr[a] > 4) dr[a] = d * 2;
    }
  }

  // Left wheel: up and down, a press is A, a long press is START.
  function k1(d: KnobDirection, lg?: boolean): void {
    if (pz) {
      if (d) {
        mi = (mi + (d > 0 ? 1 : 7)) % 8;
        ms = '';
        menu();
      } else act();
    } else if (on) {
      if (d) turn(0, d);
      else bt[lg ? 3 : 0] = app.bh;
    }
  }

  // Right wheel: left and right. A press is B on firmware that sends one.
  function k2(d: KnobDirection): void {
    if (pz) {
      if (d) k1(d);
    } else if (on) {
      if (d) turn(2, d);
      else bt[1] = app.bh;
    }
  }

  // The mode buttons, while this scene is loaded. STATS is B, ITEMS is SELECT
  // and DATA opens or closes the pause menu. None of them leave the app, and
  // none of them do anything while Settings is open.
  function md(m: number): void {
    if (ss) return;
    if (m == 2) {
      if (pz) resume();
      else if (on) pause();
    } else if (on) bt[m ? 2 : 1] = app.bh;
  }

  // Runs the frames that are due, for 30 ms at the most, then hands back to
  // the OS. The OS flushes the screen buffer on its own 50 ms timer.
  function tick(): void {
    const t = getTime();
    let rc = 0;
    let j = 0;
    let k = 0;
    if (!on) return;
    // Too far behind to catch up. Carry on from now.
    if (tn < t - 0.1) tn = t;
    while (on && tn + (bn - 1) * 0.0167 <= t && getTime() - t < 0.03) {
      if (nf) {
        // One frame of input. A clear bit is a pressed button.
        nf = 0;
        j = 255;
        // A call for two frames holds a button for both of them.
        for (k = 0; k < 4; k += 2)
          if (dr[k]) {
            j &= k ? (dr[k] < 0 ? 223 : 239) : dr[k] < 0 ? 191 : 127;
            dr[k] =
              dr[k] < 0 ? Math.min(0, dr[k] + bn) : Math.max(0, dr[k] - bn);
          } else if (dr[k + 1]) {
            // The released frame between two presses. The next click is
            // pressed from the frame after, briefly if more are waiting.
            dr[k] =
              dr[k + 1] < 0
                ? dr[k + 1] < -1
                  ? -2
                  : -app.hf
                : dr[k + 1] > 1
                  ? 2
                  : app.hf;
            dr[k + 1] -= dr[k] < 0 ? -1 : 1;
          }
        // B and SELECT stay down for as long as their button is held.
        if (BTN_STATS.read()) bt[1] = bt[1] || bn;
        if (BTN_ITEMS.read()) bt[2] = bt[2] || bn;
        for (k = 0; k < 4; k++)
          if (bt[k]) {
            bt[k] = bt[k] > bn ? bt[k] - bn : 0;
            j &= ~(1 << k);
          }
        // JOYPAD, only when it changed.
        if (j != lj) {
          T[19] = lj = j;
          go(4);
        }
        // Bit 2 tells the core to draw nothing this frame. Drawing is two
        // thirds of a frame's work, and a frame is only worth drawing when
        // the screen is about to be flushed: 20 times a second with the
        // game on time, else 14, 10 or 8 by the performance setting, and
        // less often still with sound on. A drawn frame takes about 30 ms,
        // so it starts that long before the flush is due. With the core
        // writing to the display there's no flush to wait for: every other
        // frame is drawn with the game on time, else 14, 9 or 7 a second.
        // LOW POWER interlaces as well (bit 1). Bits 4 and 5 are more frames in the same
        // call, run first and never drawn: a call costs about 9 ms of
        // JavaScript whatever it does, which is half a frame.
        T[22] =
          ((bn - 1) << 4) |
          (app.pm > 1 ? 2 : 0) |
          (fd ||
          getTime() - lf <
            (T[56]
              ? lg
                ? 0.07 + app.pm * 0.04
                : 0.03
              : lg
                ? 0.04 + app.pm * 0.03 + (ab ? 0.03 : 0)
                : 0.035)
            ? 4
            : 0);
      }
      // RUN. One call is one frame, or two. The cycle limit is four frames' worth
      // and is only there for a game that has the screen off, when no
      // frame ever ends.
      k = getTime();
      rc = go(2);
      tr += getTime() - k;
      nr++;
      // The game's clock moves on a frame for a finished frame, and two
      // for a call that ran out of cycles or stalled in HALT. It used to
      // move on a frame for both, with a limit of one frame's cycles, and
      // the core's cycle count runs ahead of the real one (81,764 a frame
      // over a stretch of Pokemon Red under the ARM emulator). So frames
      // came back as two calls and counted twice: a real device showed 41
      // calls a second for 21 frames, and the game was held to half speed.
      if (rc > 0) tn += rc > 1 ? 0.0335 : 0.016743 * (1 + (T[22] >> 4));
      if (rc > 0) {
        nf = 1;
        if (T[54]) {
          k = getTime();
          snd();
          ts += getTime() - k;
        } else bn = ab ? 1 : 2;
        if (rc == 1) {
          fc += 1 + (T[22] >> 4);
          // A frame the core didn't draw isn't worth a flush.
          if (!(T[22] & 4)) fd = 1;
        }
      } else if (rc == -30) {
        k = getTime();
        if (!fill()) fail(4, 'ROM PAGE ' + T[30]);
        tf += getTime() - k;
        nm++;
      } else if (rc == -34) {
        if (!swap()) fail(5, 'RAM BANK ' + T[45]);
      } else fail(rc || -14, 'PC 0x' + T[40].toString(16));
    }
    // Behind is a frame late with this tick's frames done. In pairs the
    // next frame is always nearly due by now.
    lg = tn + (bn - 1) * 0.0167 <= getTime() ? 1 : 0;
    // My own flush, as soon as the core has drawn a frame. How often that
    // is was decided when the frame started.
    if (on && fd) {
      fd = 0;
      lf = getTime();
      // Nothing to send when the core put the lines on the display itself.
      if (!T[56]) {
        Pip.blitScreen(h, Pip.blitOptions);
        tb += getTime() - lf;
      }
      nb++;
    }
    if (t - ft >= 1) {
      mb = T[56] ? nb : nb ? (tb / nb) * 1000 : 0;
      tb = nb = 0;
      fps = (fc - f0) / (t - ft);
      pr = nr;
      mr = fc > f0 ? (tr / (fc - f0)) * 1000 : 0;
      mq = nr ? (ts / nr) * 1000 : 0;
      ts = 0;
      mf = nm ? (tf / nm) * 1000 : 0;
      tr = nr = tf = nm = 0;
      f0 = fc;
      ft = t;
      // Once a second every address is taken again, whatever the two that
      // RUN checks say.
      mv = 1;
    }
  }

  // Every 30 seconds, outside the frame loop, and only when cart RAM changed.
  function auto(): void {
    if (on && (T[47] || sd) && !flush()) fail(5, rom.s + '.SAV');
    mv = 1;
  }

  // The display colours, by the firmware's own generatePalette() maths on
  // the theme colour (the OS has no getter): grey levels 0, 5, 10 and 15,
  // with odd rows a little darker. No theme means the mode's default, as in
  // the firmware's setRGB(): amber for New Vegas, green for Fallout 3.
  function tint(): void {
    const t =
      (Pip.settings.theme as number) || (Pip.settings.nv ? 16750088 : 1244958);
    const r = ((t >> 16) & 255) / 255;
    const g = ((t >> 8) & 255) / 255;
    const b = (t & 255) / 255;
    const mx = Math.max(r, g, b);
    const d = mx - Math.min(r, g, b);
    const hue = !d
      ? 0
      : mx == r
        ? ((g - b) / d + (g < b ? 6 : 0)) / 6
        : mx == g
          ? ((b - r) / d + 2) / 6
          : ((r - g) / d + 4) / 6;
    let k = 0;
    let s = 0;
    for (k = 0; k < 4; k++) {
      s = (1100 * k) >> 4;
      pl[k] = E.HSBtoRGB(
        hue,
        (mx ? d / mx : 0) * (1 - Math.max(0, (k * 5 - 8) / 50)),
        ((24 + s) / 255) * E.clip(mx, 0.03, 1),
        16,
      );
      pl[k + 4] = E.HSBtoRGB(
        hue,
        (mx ? d / mx : 0) * (1 - Math.max(0, (k * 5 - 8) / 50)),
        ((18 + ((3 * s) >> 2)) / 255) * E.clip(mx, 0.03, 1),
        16,
      );
    }
  }

  // Session setup. Runs once from a timeout so the scene is in place first.
  function start(): void {
    let n = 0;
    // log2 of the ROM page size. 512 byte pages miss far less often than
    // 2 KiB ones in the same memory (a sixth as often over Pokemon Red's
    // first 1500 frames). A bigger ROM gets bigger pages, so the page map
    // stays at 2 KiB or under.
    let q = 9;
    let rc = 0;
    // The native image's address in flash (negative when it isn't there).
    let ia = 0;
    let st: { size: number; dir: boolean } | undefined;
    // The smallest cart RAM buffer that works: one bank of a big save.
    const k = rom.r > 8192 ? 8192 : rom.r;
    tm = undefined;
    try {
      // The shell shut the OS down and packed memory before this scene was
      // loaded. Whatever loading it left lying around is collected here, so
      // the cache is sized from what's really free.
      app.p(1);
      fb = process.memory(true).free;
      if (typeof E.nativeCall != 'function') return fail(9);
      st = fs.statSync('HOLO/ATOMICGB/ATOMICGB.BIN');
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
              fs.readFileSync('HOLO/ATOMICGB/ATOMICGB.BIN'),
            )
      ) as AtomicGBNative;
      app.p(2);
      T = new Int32Array(57);
      if (!E.getAddressOf(T, true)) return fail(3, 'TABLE');
      // QUERY. The buffer sizes come from the core, not from constants.
      rc = go(0);
      if (rc < 0) return fail(rc);
      // An older ATOMICGB.BIN left on the card answers a lower number. One
      // ran on a real device with no sound and nothing to say why.
      if (T[24] != 6 || T[27] != 57) return fail(2, 'ABI ' + T[24]);
      while (rom.n >> q > 2048) q++;
      // ROM cache: the firmware's screen buffer, all 38,400 bytes of it. The
      // core writes the picture to the display itself and the buffer is only
      // drawn in for the menus, so it's 75 pages where the 14 KiB of
      // variable blocks left over used to hold 28. On a real device those 28
      // missed up to 25 times a second in Pokemon Red's intro, at about 7 ms
      // a miss, and the game ran at 46 FPS there. With 75 it's 58. back()
      // has what happens when a menu draws over it.
      n = Math.min(254, h.buffer.byteLength >> q);
      S = {
        s: flat((T[25] + 3) & ~3, 0)!,
        c: flat((T[26] + 3) & ~3, 0)!,
        // 8 bytes a slot.
        g: flat(n * 8, 0)!,
        m: flat(Math.max(64, rom.n >> q), 0)!,
        r: new Uint8Array(h.buffer),
        n: n,
        q: q,
        z: 0,
        b: 0,
        p: 0,
      };
      // One bank of cart RAM first. It's a fixed size, and on a real device
      // a cache that went in ahead of it left 1,149 blocks free with no 8 KiB
      // run among them (error 3, RAM).
      if (k) S.k = flat(k, 0);
      // One frame of sound (268 samples of 16 bits) and one of silence.
      // They're there with sound off too, so it can be switched on from the
      // pause menu.
      S.a = flat(536, 0);
      S.e = flat(536, 0);
      // Two and three frames' worth, for sound stretched over a slow game.
      // Only made with sound on: they'd be cache pages otherwise.
      if (app.sn) {
        S.y = flat(1072, 0);
        S.x = flat(1608, 0);
      }
      // The whole save in place of the one bank, if there's still room.
      if (k < rom.r) S.k = flat(rom.r, 6500) || S.k;
      if (!S.s || !S.c || !S.g || !S.m || (k && !S.k))
        // The first buffer that didn't fit, the free blocks before and now
        // (with the ones that fit still held), the size of a block, and
        // where the native image is.
        return fail(
          // -5 is no room in flash for the native core. It's in memory then,
          // where the buffers were meant to go, and a real device got here.
          ia == -5 ? 11 : 3,
          (!S.s ? 'STATE' : !S.c || !S.g || !S.m ? 'TABLES' : 'RAM') +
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
      app.p(3);
      try {
        rf = E.openFile('ROMS/' + rom.f, 'r');
      } catch (e) {
        rf = undefined;
      }
      if (!rf) return fail(7, rom.f);
      T.set([
        6,
        E.getAddressOf(S.s, true),
        S.s.length,
        E.getAddressOf(S.c, true),
        S.c.length,
        E.getAddressOf(S.r, true),
        n << q,
        E.getAddressOf(S.g, true),
        n * 8,
        rom.n,
        q,
        n,
        S.k ? E.getAddressOf(S.k, true) : 0,
        S.k ? S.k.length : 0,
        E.getAddressOf(h.buffer, true),
        h.buffer.byteLength,
        120,
        80,
        16,
        255,
        0,
        280896,
        // The flags. tick() sets them for every frame.
        0,
      ]);
      T[48] = E.getAddressOf(S.m, true);
      T[49] = S.m.length;
      tint();
      T[56] = E.getAddressOf(pl, true);
      son();
      if (!T[14]) return fail(9, 'SCREEN');
      // A zero address means the buffer isn't one flat block after all.
      if (!T[1] || !T[3] || !T[5] || !T[7] || !T[48] || (S.k && !T[12]))
        return fail(3, 'ADDRESS');
      // CACHE_RESET, then ROM_REQUEST for page 0 until it's in, then INIT.
      rc = go(9);
      if (rc < 0) return fail(rc);
      T[30] = 0;
      while ((rc = go(10)) == -30) if (!fill()) return fail(4, rom.f);
      if (rc >= 0) rc = go(1);
      if (rc < 0) return fail(rc, 'AT 0x' + T[29].toString(16));
      app.p(4);
      if (!restore()) return;
      app.p(5);
      h.clear();
      tn = ft = getTime();
      band(1);
      // Still on the screen if the first frame never comes back.
      app.p(6);
      // The loading screen was drawn over the pages read so far.
      if (!back()) return fail(4, rom.f);
      on = 1;
      iv = setInterval(tick, 16);
      si = setInterval(auto, 30000);
    } catch (e) {
      fail(10, '' + e);
    }
  }

  // The OS has the screen by now, so the console is the only place to say
  // the save didn't make it.
  function remove(): void {
    flush();
    if (stop() == 1) print('ATOMIC GB: SAVE NOT WRITTEN');
  }

  h.clear()
    .setColor(3)
    .setFontMonofonto23()
    .setFontAlign(0, 0)
    .drawString('LOADING ' + rom.t, 240, 160);
  Pip.onExclusive('knob1', k1);
  Pip.onExclusive('knob2', k2);
  // Take the mode buttons from the OS. One listener is kept as a bare
  // function and several as an array, and concat copes with both.
  om = ([] as AtomicGBModeListener[]).concat(Pip['#onmode'] || []);
  Pip.removeAllListeners('mode');
  Pip.on('mode', md);
  tm = setTimeout(start, 60);

  return { remove: remove };
});
