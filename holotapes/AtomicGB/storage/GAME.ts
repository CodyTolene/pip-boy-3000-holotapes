(function (app: AtomicGBApp, p?: AtomicGBSceneParam): AtomicGBScene {
  // One game session: the native core, its buffers, the run loop, input, the
  // pause menu and the save file. Settings opens on top of the pause menu. The numbers passed to nat() and the T[]
  // indexes are ABI 2 of ATOMICGB.c, named in TYPES.d.ts.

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
  // Frames left on a held direction. Negative is left or up.
  let vx = 0;
  let vy = 0;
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
  // Pause menu row and its message line.
  let mi = 0;
  let ms = '';
  // The Settings screen, while it's open over the pause menu.
  let ss: AtomicGBScene | undefined;

  // Allocates b bytes as one flat block, or nothing. It keeps 500 variable
  // blocks free, plus x more bytes for a buffer that still has to fit.
  function flat(b: number, x: number): Uint8Array | undefined {
    const m = process.memory(false);
    let a: Uint8Array | undefined;
    if (b + x > (m.free - 500) * m.blocksize) return a;
    try {
      a = new Uint8Array(b);
      if (!E.getAddressOf(a, true)) a = undefined;
    } catch (e) {
      a = undefined;
    }
    return a;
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
      if (nat && ta) nat(7, ta, 56);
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
        nat(8, ta, 56);
        sd = 1;
      }
      if (!sd || !S.b) return 1;
      o = E.openFile(sv + '.TMP', 'w');
      if (S.p)
        for (k = 0; k < S.z; k += 2048) {
          wf!.seek(k);
          s = wf!.read(2048);
          if (!s || s.length != 2048 || o.write(s) != 2048) k = 1e9;
        }
      else if (o.write(S.k!) != S.z) k = 1e9;
      o.close();
      o = undefined;
      if (k > 1e8 || !put()) return 0;
      // ACK_SAVE for the whole buffer.
      if (!S.p) nat(8, ta, 56);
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

  // ERR_ROM_MISS: reads the page the core asked for into the slot it picked,
  // then ROM_LOADED. A short read is never confirmed.
  function fill(): boolean {
    let s: string | Uint8Array | undefined;
    try {
      rf!.seek(T[30] << 11);
      s = rf!.read(2048);
    } catch (e) {
      return false;
    }
    if (!s || s.length != 2048) return false;
    S!.r.set(s, T[41] << 11);
    return nat!(11, ta, 56) >= 0;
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
        nat!(8, ta, 56);
        sd = 1;
      }
      wf!.seek(T[45] << 13);
      for (k = 0; k < 8192; k += 2048) {
        s = wf!.read(2048);
        if (!s || s.length != 2048) return false;
        S!.k!.set(s, k);
      }
    } catch (e) {
      return false;
    }
    return nat!(12, ta, 56) >= 0;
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
    S!.z = T[34];
    S!.b = T[35] & 1;
    S!.p = T[35] & 16;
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
      if (S!.p) {
        o = E.openFile(sv + '.WRK', 'w');
        if (!st)
          for (k = 0; k < S!.z; k += 8192) if (o.write(S!.k!) != 8192) n = -1;
      }
      if (st) {
        i = E.openFile(sv + '.SAV', 'r');
        for (k = 0; k < S!.z && n >= 0; k += 2048) {
          n = Math.min(2048, S!.z - k);
          s = i.read(n);
          if (!s || s.length != n || (o && o.write(s) != n)) n = -1;
          else if (!o) S!.k!.set(s, k);
        }
        i.close();
        i = undefined;
      }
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
          ' FPS  CACHE ' +
          S!.n +
          'x2K  ROM MISS ' +
          T[43] +
          '  RAM MISS ' +
          T[50],
        240,
        260,
      )
      .drawString(
        (S!.z ? (S!.p ? 'RAM PAGED' : 'RAM RESIDENT') : 'NO CART RAM') +
          '  ' +
          ['FULL', 'BALANCED', 'LOW POWER'][app.pm] +
          '  FREE ' +
          process.memory(false).free,
        240,
        279,
      )
      .setColor(3)
      .drawString(ms, 240, 299);
  }

  // DATA. All input is dropped and the core isn't called again until the
  // game resumes.
  function pause(): void {
    on = 0;
    pz = 1;
    mi = vx = vy = 0;
    ms = '';
    bt.fill(0);
    menu();
  }

  function resume(): void {
    pz = 0;
    h.clear();
    // The core reads the flags on every call, so a change made in Settings
    // takes effect from the next frame. The two hold lengths are read from
    // app when a wheel or button is used.
    T[22] = app.pm ? app.pm * 2 - 1 : 0;
    lj = -1;
    nf = 1;
    tn = ft = getTime();
    f0 = fc;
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
        while ((rc = nat!(3, ta, 56)) == -30)
          if (!fill()) return fail(4, rom.f);
        if (rc < 0) return fail(rc);
      }
      resume();
      // PRESS START is bit 3, PRESS SELECT is bit 2.
      if (mi > 3) bt[7 - mi] = app.bh;
    }
  }

  // Left wheel: up and down, a press is A, a long press is SELECT.
  function k1(d: KnobDirection, lg?: boolean): void {
    if (pz) {
      if (d) {
        mi = (mi + (d > 0 ? 1 : 7)) % 8;
        ms = '';
        menu();
      } else act();
    } else if (on) {
      // A click the other way cancels the hold, the same way extends it.
      if (d) vy = vy * d < 0 ? 0 : E.clip(vy + d * app.hf, -60, 60);
      else bt[lg ? 2 : 0] = app.bh;
    }
  }

  // Right wheel: left and right. A press is B on firmware that sends one.
  function k2(d: KnobDirection): void {
    if (pz) {
      if (d) k1(d);
    } else if (on) {
      if (d) vx = vx * d < 0 ? 0 : E.clip(vx + d * app.hf, -60, 60);
      else bt[1] = app.bh;
    }
  }

  // The mode buttons, while this scene is loaded. STATS is START, ITEMS is B
  // and DATA opens or closes the pause menu. None of them leave the app, and
  // none of them do anything while Settings is open.
  function md(m: number): void {
    if (ss) return;
    if (m == 2) {
      if (pz) resume();
      else if (on) pause();
    } else if (on) bt[m ? 1 : 3] = app.bh;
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
    while (on && tn <= t && getTime() - t < 0.03) {
      if (nf) {
        // One frame of input. A clear bit is a pressed button.
        nf = 0;
        j = 255;
        if (vy) {
          j &= vy < 0 ? 191 : 127;
          vy -= vy < 0 ? -1 : 1;
        }
        if (vx) {
          j &= vx < 0 ? 223 : 239;
          vx -= vx < 0 ? -1 : 1;
        }
        for (k = 0; k < 4; k++)
          if (bt[k]) {
            bt[k]--;
            j &= ~(1 << k);
          }
        // JOYPAD, only when it changed.
        if (j != lj) {
          T[19] = lj = j;
          nat!(4, ta, 56);
        }
      }
      // RUN. One call is one frame or 70224 cycles, whichever is first.
      rc = nat!(2, ta, 56);
      if (rc > 0) {
        nf = 1;
        tn += 0.016743;
        if (rc == 1) fc++;
      } else if (rc == -30) {
        if (!fill()) fail(4, 'ROM PAGE ' + T[30]);
      } else if (rc == -34) {
        if (!swap()) fail(5, 'RAM BANK ' + T[45]);
      } else fail(rc || -14, 'PC 0x' + T[40].toString(16));
    }
    if (t - ft >= 1) {
      fps = (fc - f0) / (t - ft);
      f0 = fc;
      ft = t;
    }
  }

  // Every 30 seconds, outside the frame loop, and only when cart RAM changed.
  function auto(): void {
    if (on && (T[47] || sd) && !flush()) fail(5, rom.s + '.SAV');
  }

  // Session setup. Runs once from a timeout so the scene is in place first.
  function start(): void {
    let r: Uint8Array | undefined;
    let n = 32;
    let rc = 0;
    // The smallest cart RAM buffer that works: one bank of a big save.
    const k = rom.r > 8192 ? 8192 : rom.r;
    tm = undefined;
    try {
      // Once, before anything is allocated, and never again in a session.
      E.defrag();
      if (typeof E.nativeCall != 'function') return fail(9);
      if (!fs.statSync('HOLO/ATOMICGB/ATOMICGB.BIN')) return fail(1);
      nat = E.nativeCall(
        1,
        'int(int,int,int)',
        fs.readFileSync('HOLO/ATOMICGB/ATOMICGB.BIN'),
      ) as AtomicGBNative;
      T = new Int32Array(56);
      ta = E.getAddressOf(T, true);
      if (!ta) return fail(3, 'TABLE');
      // QUERY. The buffer sizes come from the core, not from constants.
      rc = nat(0, ta, 56);
      if (rc < 0) return fail(rc);
      if (T[24] != 2 || T[27] != 56) return fail(2, 'ABI ' + T[24]);
      S = {
        s: flat((T[25] + 3) & ~3, 0)!,
        c: flat((T[26] + 3) & ~3, 0)!,
        g: flat(128, 0)!,
        m: flat(Math.max(64, rom.n >> 11), 0)!,
        // Filled in once the slot count is known.
        r: r!,
        n: 0,
        z: 0,
        b: 0,
        p: 0,
      };
      // ROM cache: 2 KiB pages in 16 slots, then 8, then 4, whichever fits
      // with room left for the cart RAM.
      while (!r && n > 4) {
        n >>= 1;
        r = flat(n << 11, k);
      }
      // Cart RAM: the whole save if it still fits, otherwise one bank.
      if (k) S.k = (k < rom.r && flat(rom.r, 0)) || flat(k, 0);
      if (!S.s || !S.c || !S.g || !S.m || !r || (k && !S.k))
        return fail(3, 'FREE ' + process.memory(false).free);
      S.r = r;
      S.n = n;
      try {
        rf = E.openFile('HOLO/ATOMICGB/ROMS/' + rom.f, 'r');
      } catch (e) {
        rf = undefined;
      }
      if (!rf) return fail(7, rom.f);
      T.set([
        2,
        E.getAddressOf(S.s, true),
        S.s.length,
        E.getAddressOf(S.c, true),
        S.c.length,
        E.getAddressOf(r, true),
        n << 11,
        E.getAddressOf(S.g, true),
        128,
        rom.n,
        11,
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
        70224,
        // FULL draws every frame, BALANCED skips every other one, LOW POWER
        // also interlaces.
        app.pm ? app.pm * 2 - 1 : 0,
      ]);
      T[48] = E.getAddressOf(S.m, true);
      T[49] = S.m.length;
      if (!T[14]) return fail(9, 'SCREEN');
      // A zero address means the buffer isn't one flat block after all.
      if (!T[1] || !T[3] || !T[5] || !T[7] || !T[48] || (S.k && !T[12]))
        return fail(3, 'ADDRESS');
      // CACHE_RESET, then ROM_REQUEST for page 0 until it's in, then INIT.
      rc = nat(9, ta, 56);
      if (rc < 0) return fail(rc);
      T[30] = 0;
      while ((rc = nat(10, ta, 56)) == -30) if (!fill()) return fail(4, rom.f);
      if (rc >= 0) rc = nat(1, ta, 56);
      if (rc < 0) return fail(rc, 'AT 0x' + T[29].toString(16));
      if (!restore()) return;
      h.clear();
      tn = ft = getTime();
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
