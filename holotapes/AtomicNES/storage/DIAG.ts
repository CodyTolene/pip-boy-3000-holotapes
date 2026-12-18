(function (app: AtomicNESApp): AtomicNESScene {
  // Device diagnostic. No emulation runs in here. It measures what a game
  // needs from this Pip-Boy: the memory its buffers go in, the two copies in
  // internal flash, the audio queue and SD card reads. The sizes and limits
  // are the ones GAME.ts uses, so a change there has to be made here too.

  // Report lines, shown 13 to a page and saved to DIAG.TXT at the end.
  const L: string[] = [];
  // The buffers a game holds at the same time, in the order it makes them.
  // The first two are what the core's QUERY answers. The page map is the one
  // for a 1.5 MiB ROM, the longest there is, and SOUND X2 and X3 are only made
  // with sound on. The last seven are the part of the ROM cache that's in
  // ordinary memory: one that fails makes it 4 pages smaller. The rest of the
  // cache is in the screen buffer and the firmware's file buffer (if step 2
  // found it), and the native core runs from flash, so none of those are in
  // here.
  const PLAN: AtomicNESPlanItem[] = [
    { n: 'STATE', b: 5536 },
    { n: 'CONTEXT', b: 3716 },
    { n: 'SLOT TABLE', b: 648 },
    { n: 'PAGE MAP', b: 1536 },
    { n: 'SAVE', b: 8192 },
    { n: 'SOUND', b: 542 },
    { n: 'SILENCE', b: 542 },
    { n: 'SOUND X2', b: 1084 },
    { n: 'SOUND X3', b: 1626 },
    { n: 'ROM CACHE 1', b: 4096 },
    { n: 'ROM CACHE 2', b: 4096 },
    { n: 'ROM CACHE 3', b: 4096 },
    { n: 'ROM CACHE 4', b: 4096 },
    { n: 'ROM CACHE 5', b: 4096 },
    { n: 'ROM CACHE 6', b: 4096 },
    { n: 'ROM CACHE 7', b: 4096 },
  ];
  // Read sizes for the SD timing test: a piece of a save, a ROM page with the
  // 16 bytes in front of it, as a game reads it, and a longer one.
  const SZ = [512, 1040, 2048];
  // Page on screen.
  let pg = 0;
  // Current step, 7 when the run is finished.
  let st = 0;
  // Timeout for the next step.
  let tm: number | undefined;
  // Timeout that packs memory down.
  let df: number | undefined;
  // Size of the next single allocation probe.
  let n = 49152;
  // Index and failure count for the game's buffers.
  let k = 0;
  let bad = 0;
  // Buffers held while the game's set is tested.
  let held: Uint8Array[] = [];
  // Open test file and timing state for the SD test.
  let f: EspruinoFile | undefined;
  let sd!: AtomicNESSdRun;

  function foot(): void {
    h.clearRect(0, 296, 479, 319)
      .setColor(2)
      .setFontMonofonto16()
      .setFontAlign(-1, -1)
      .drawString(
        'PAGE ' + (pg + 1) + '/' + (((((L.length || 1) - 1) / 13) | 0) + 1),
        12,
        298,
      )
      .setFontAlign(1, -1)
      .drawString(st > 6 ? 'DONE' : 'STEP ' + (st + 1) + '/7', 468, 298);
  }

  function draw(): void {
    let r = 0;
    h.clear()
      .setColor(3)
      .setFontMonofonto23()
      .setFontAlign(0, -1)
      .drawString('ATOMIC NES', 240, 8)
      .setFontMonofonto16()
      .setFontAlign(-1, -1);
    for (r = pg * 13; r < L.length && r < pg * 13 + 13; r++)
      h.drawString(L[r], 12, 44 + (r - pg * 13) * 19);
    foot();
  }

  // Adds a report line. A line that starts a new page turns to that page,
  // otherwise only the new line is drawn.
  function add(s: string): void {
    const r = L.push(s) - 1;
    if (r % 13 == 0) {
      pg = r / 13;
      draw();
    } else if (pg == ((r / 13) | 0))
      h.setColor(3)
        .setFontMonofonto16()
        .setFontAlign(-1, -1)
        .drawString(s, 12, 44 + (r % 13) * 19);
  }

  // Allocates b bytes and returns the array only if it's one flat block. The
  // game's own rule: 500 blocks stay free. It never asks for a chained array. On a real device one of those used
  // up the last free blocks, and the firmware answers that with LOW_MEMORY
  // and a reload.
  function flat(b: number): Uint8Array | undefined {
    const m = process.memory(false);
    let a: Uint8Array | undefined;
    let s: string | undefined;
    if (b > (m.free - 500) * m.blocksize) return a;
    try {
      // Nothing comes back when there's no single run of blocks long enough.
      s = E.toFlatString({ data: 0, count: b } as never);
      if (s && s.length == b) a = new Uint8Array(E.toArrayBuffer(s));
      if (a && !E.getAddressOf(a, true)) a = undefined;
    } catch (e) {
      a = undefined;
    }
    return a;
  }

  // The firmware's 20 KiB file buffer, if this is the place in its code with
  // its pointers to it. at() and buf() in GAME.ts say how it's found.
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

  // One small piece of work per timeout so the firmware keeps running.
  function run(): void {
    const was = st;
    let m!: MemoryInfo;
    let a!: number;
    let b: Uint8Array | undefined;
    let p!: string;
    let s: { size: number; dir: boolean } | undefined;
    let d!: string[];
    let x: string | Uint8Array | undefined;
    let t!: number;
    let o!: number;
    // Declared up here, not in the loop. Espruino doesn't block scope let, and
    // the minifier is free to give a loop variable the name of another local.
    let i = 0;
    let gs!: StorageStats;
    tm = undefined;
    try {
      if (st == 0) {
        // 1. Variable memory.
        m = process.memory(true);
        add('FIRMWARE ' + process.env.VERSION);
        add('MEM TOTAL ' + m.total + ' USED ' + m.usage + ' FREE ' + m.free);
        add('BLOCK ' + m.blocksize + ' B, FREE ' + m.free * m.blocksize + ' B');
        // Packs memory down before the buffers are tried. The timer calls it
        // with none of this code running: called from in here it moved the
        // code it was called from on a real device, and the rest of the step
        // was a syntax error.
        df = setTimeout(E.defrag, 1);
        st = 1;
      } else if (st == 1) {
        // It has fired by now.
        df = undefined;
        // 2. Screen buffer, which is the ROM cache while a game runs.
        a = E.getAddressOf(h.buffer, true);
        add(
          'SCREEN ' +
            h.buffer.byteLength +
            ' B ' +
            (a ? '@ 0x' + a.toString(16) : 'NOT FLAT') +
            ', ' +
            ((h.buffer.byteLength - 4416) >> 10) +
            ' ROM PAGES, ' +
            // The sound queue in front of it, for a game with sound off.
            (a - 0x10000000 == 27136 ? 26 : 'NO') +
            ' MORE',
        );
        // Where a game has 20 KiB of its ROM cache. Without it the game's own
        // RAM has to be in ordinary memory, and it may not start.
        t = getTime();
        o = 0x08028000;
        a =
          at(0x08022a68) || at(0x08023280) || at(0x08022340) || at(0x08022134);
        while (!a && o > 0x0801e000) {
          o -= 4;
          if (peek32(o + 20) - peek32(o + 8) == 16) a = at(o);
        }
        add(
          'FILE BUFFER ' +
            (a ? '@ 0x' + a.toString(16) : 'NOT FOUND') +
            ', ' +
            ((getTime() - t) * 1000).toFixed(0) +
            ' MS',
        );
        // 0x1FFF7A22 is the STM32F4's flash size register, in KiB. There
        // are 512 and 1024 KiB Pip-Boys.
        add(
          'FLASH ' +
            peek16(0x1fff7a22) +
            ' K FREE ' +
            require('Storage').getFree(),
        );
        // The native core and the game scene run from internal flash, so
        // they take no variable blocks. The sizes are the same once this
        // version has started a game. NONE is before the first one, and a
        // core with no address can't run from there.
        for (i = 0; i < 2; i++) {
          p =
            require('Storage').read(i ? 'atomicgbnes.js' : 'atomicgbnes.bin') ||
            '';
          s = fs.statSync(
            'HOLO/ATOMICNES/' + (i ? 'GAME.JS' : 'ATOMICNES.BIN'),
          );
          a = p ? E.getAddressOf(p, true) : 0;
          add(
            (i ? 'GAME SCENE' : 'CORE') +
              ': CARD ' +
              (s ? s.size : 'MISSING') +
              ' FLASH ' +
              (p
                ? p.length + (a ? ' @ 0x' + a.toString(16) : ' NO ADDRESS')
                : 'NONE'),
          );
        }
        // How the storage area is used, and what's in it. TRASH is space
        // held by old copies of those two, which a write can't use. When
        // they don't fit, the next game to start clears it.
        try {
          gs = require('Storage').getStats();
          add(
            'STORAGE ' +
              gs.totalBytes +
              ' FILES ' +
              gs.fileBytes +
              ' TRASH ' +
              gs.trashBytes,
          );
          add(('IN IT: ' + require('Storage').list().join(' ')).slice(0, 56));
        } catch (e) {
          add('STORAGE STATS: ' + e);
        }
        // The audio queue, filled the way a game does when it has run dry:
        // five frames of silence (271 samples each), then one of sound,
        // which is silent here. Each goes on the end, so the free space
        // drops by up to 1626. It has its own catch so the steps after it
        // still run.
        try {
          b = flat(542);
          a = Pip.audioGetFree();
          t = getTime();
          for (i = 0; b && i < 6; i++)
            Pip.audioStartVar(b, { encoding: 16, sampleRate: 16000 });
          t = (getTime() - t) * 1000;
          add(
            b
              ? 'AUDIO QUEUE ' +
                  a +
                  ' AFTER 6 FRAMES ' +
                  Pip.audioGetFree() +
                  ', ' +
                  (t / 6).toFixed(1) +
                  ' MS EACH'
              : 'AUDIO SKIPPED, NO MEMORY',
          );
          Pip.audioStop();
          // What the firmware's playback takes from everything else: the
          // same empty loop with the speaker idle, then with sound playing.
          p = 'CPU';
          for (k = 0; b && k < 2; k++) {
            for (i = 0; k && i < 40; i++)
              Pip.audioStartVar(b, { encoding: 16, sampleRate: 16000 });
            t = getTime();
            for (i = 0; i < 6000; i++);
            p += ' ' + ((getTime() - t) * 1000).toFixed(0);
          }
          Pip.audioStop();
          if (b) add(p + ' MS IDLE/SOUND');
        } catch (e) {
          add('AUDIO FAILED: ' + e);
        }
        k = 0;
        b = undefined;
        p = '';
        st = 2;
      } else if (st == 2) {
        // 3. Largest single flat array, one size per timeout. The probe is
        // dropped before the next one.
        b = flat(n);
        if (b) {
          add(
            'LARGEST FLAT ' +
              n +
              ' B @ 0x' +
              E.getAddressOf(b, true).toString(16),
          );
          st = 3;
        } else {
          n -= 2048;
          if (n < 2048) {
            add('LARGEST FLAT: NONE, 2048 B FAILED');
            st = 3;
          }
        }
        b = undefined;
      } else if (st == 3) {
        // 4. A game's buffers, held together.
        b = flat(PLAN[k].b);
        add(
          PLAN[k].n +
            ' ' +
            PLAN[k].b +
            ' B ' +
            (b
              ? 'OK @ 0x' + E.getAddressOf(b, true).toString(16)
              : k < PLAN.length - 7
                ? 'FAILED'
                : 'LEFT OUT'),
        );
        // A game runs without the last seven, so that isn't a failure.
        if (b) held.push(b);
        else if (k < PLAN.length - 7) bad++;
        k++;
        if (k == PLAN.length) {
          add(
            (bad
              ? 'GAME BUFFERS: ' + bad + ' OF ' + k + ' FAILED'
              : 'GAME BUFFERS FIT') +
              ', FREE ' +
              process.memory(false).free,
          );
          // The OS is still loaded in here, so this is the worst case.
          add('A GAME UNLOADS THE OS FIRST AND HAS MORE FREE.');
          k = 0;
          held = [];
          b = undefined;
          add('RELEASED, FREE ' + process.memory(true).free);
          st = 4;
        }
      } else if (st == 4) {
        // 5a. Pick the SD test file: the first .nes ROM, or this app.
        p = 'HOLO/ATOMICNES/APP.JS';
        s = fs.statSync('ROMS/NES');
        if (s && s.dir) {
          d = fs.readdir('ROMS/NES');
          for (i = 0; i < d.length; i++)
            if (d[i].slice(d[i].lastIndexOf('.')).toLowerCase() == '.nes') {
              p = 'ROMS/NES/' + d[i];
              break;
            }
        }
        s = fs.statSync(p);
        if (!s) {
          add('SD: NOT FOUND ' + p);
          st = 6;
        } else {
          f = E.openFile(p, 'r');
          if (!f) {
            add('SD: COULD NOT OPEN ' + p);
            st = 6;
          } else {
            add('SD ' + p);
            add('SD FILE SIZE ' + s.size + ' B');
            sd = { s: s.size, k: 0, i: 0, bad: 0, t: [] };
            st = 5;
          }
        }
      } else if (st == 5) {
        // 5b. One timed seek and read per timeout, 16 per size.
        a = SZ[sd.k];
        if (sd.s < a) {
          add('SD ' + a + ' B: SKIPPED, FILE TOO SMALL');
          sd.k++;
        } else {
          // On a 1 KiB boundary, where a game's reads always are.
          o = Math.randInt(((sd.s - a) >> 10) + 1) << 10;
          t = getTime();
          f!.seek(o);
          x = f!.read(a);
          t = (getTime() - t) * 1000;
          if (x && x.length == a) sd.t.push(t);
          else sd.bad++;
          x = undefined;
          sd.i++;
          if (sd.i == 16) {
            sd.t.sort((u: number, v: number): number => u - v);
            add(
              'SD ' +
                a +
                ' B: ' +
                (sd.t.length
                  ? 'MED ' +
                    (
                      (sd.t[sd.t.length >> 1] + sd.t[(sd.t.length - 1) >> 1]) /
                      2
                    ).toFixed(1) +
                    ' WORST ' +
                    sd.t[sd.t.length - 1].toFixed(1) +
                    ' MS'
                  : 'ALL READS FAILED') +
                (sd.bad && sd.t.length ? ', ' + sd.bad + ' FAILED' : ''),
            );
            sd.t = [];
            sd.i = 0;
            sd.bad = 0;
            sd.k++;
          }
        }
        if (sd.k == SZ.length) {
          f!.close();
          f = undefined;
          st = 6;
        }
      } else {
        // Save the report. fs.mkdir doesn't make parents, so I walk the path.
        if (!fs.statSync('HOLO')) fs.mkdir('HOLO');
        if (!fs.statSync('HOLO/ATOMICNES')) fs.mkdir('HOLO/ATOMICNES');
        st = 7;
        add(
          fs.writeFileSync('HOLO/ATOMICNES/DIAG.TXT', L.join('\n') + '\n')
            ? 'SAVED HOLO/ATOMICNES/DIAG.TXT'
            : 'COULD NOT SAVE DIAG.TXT',
        );
      }
    } catch (e) {
      // A failed step gets a line and the run moves on to the next one.
      held = [];
      k = 0;
      if (f) {
        f.close();
        f = undefined;
      }
      st = st == 4 ? 6 : st + 1;
      add('STEP ' + (was + 1) + ' FAILED: ' + e);
    }
    if (st != was) foot();
    if (st < 7) tm = setTimeout(run, 20);
  }

  // Either wheel turns the page. A press goes back to Settings.
  function onKnob(dir: KnobDirection): void {
    const p = E.clip(pg + dir, 0, (((L.length || 1) - 1) / 13) | 0);
    if (!dir) app.go('SET');
    else if (p != pg) {
      pg = p;
      draw();
    }
  }

  function remove(): void {
    if (tm) clearTimeout(tm);
    if (df) clearTimeout(df);
    tm = df = undefined;
    st = 7;
    if (f) f.close();
    f = undefined;
    held = [];
    Pip.removeListener('knob1', onKnob);
    Pip.removeListener('knob2', onKnob);
    h.clear();
  }

  Pip.onExclusive('knob1', onKnob);
  Pip.onExclusive('knob2', onKnob);
  draw();
  tm = setTimeout(run, 20);

  return { remove: remove };
});
