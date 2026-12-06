(function (app: AtomicGBApp): AtomicGBScene {
  // Device diagnostic. No emulation runs in here. It measures the memory and
  // SD card numbers the emulator's buffers get sized from, and it's the same
  // run the first build of this holotape did, moved into its own scene.

  // Report lines, shown 13 to a page and saved to DIAG.TXT at the end.
  const L: string[] = [];
  // The buffers the emulator plans to hold at the same time.
  const PLAN: AtomicGBPlanItem[] = [
    { n: 'STATE', b: 16908 },
    { n: 'NATIVE', b: 12288 },
    { n: 'ROM CACHE', b: 8192 },
    { n: 'CART RAM', b: 8192 },
    { n: 'SD STAGING', b: 1024 },
  ];
  // Read sizes for the SD timing test.
  const SZ = [512, 1024, 2048, 4096, 16384];
  // Page on screen.
  let pg = 0;
  // Current step, 8 when the run is finished.
  let st = 0;
  // Timeout for the next step.
  let tm: number | undefined;
  // Size of the next single allocation probe.
  let n = 49152;
  // Index and failure count for the planned set, then the extra page count.
  let k = 0;
  let bad = 0;
  // Buffers held during the planned set test.
  let held: Uint8Array[] = [];
  // Open test file and timing state for the SD test.
  let f: EspruinoFile | undefined;
  let sd!: AtomicGBSdRun;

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
      .drawString(st > 7 ? 'DONE' : 'STEP ' + (st + 1) + '/8', 468, 298);
  }

  function draw(): void {
    let r = 0;
    h.clear()
      .setColor(3)
      .setFontMonofonto23()
      .setFontAlign(0, -1)
      .drawString('ATOMIC GB', 240, 8)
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

  // Allocates b bytes and returns the array only if it's one flat block.
  // It never asks for a chained array. On a real device one of those used
  // up the last free blocks, and the firmware answers that with LOW_MEMORY
  // and a reload.
  function flat(b: number): Uint8Array | undefined {
    const m = process.memory(false);
    let a: Uint8Array | undefined;
    let s: string | undefined;
    // Don't bother when it can't fit with 300 blocks to spare.
    if (b > (m.free - 300) * m.blocksize) return a;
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
        st = 1;
      } else if (st == 1) {
        // 2. Screen buffer.
        a = E.getAddressOf(h.buffer, true);
        add(
          'SCREEN ' +
            h.buffer.byteLength +
            ' B ' +
            (a ? '@ 0x' + a.toString(16) : 'NOT FLAT'),
        );
        E.defrag();
        // Internal flash, where the game scene keeps the native image so it
        // takes no variable blocks. The address is 0 when flash isn't memory
        // mapped, and NONE until a game has been started once.
        p = require('Storage').read('atomicgb.bin') || '';
        // 0x1FFF7A22 is the STM32F4's flash size register, in KiB. There
        // are 512 and 1024 KiB Pip-Boys.
        add(
          'FLASH ' +
            peek16(0x1fff7a22) +
            ' K FREE ' +
            require('Storage').getFree() +
            ' IMAGE ' +
            (p
              ? p.length + ' @ 0x' + E.getAddressOf(p, true).toString(16)
              : 'NONE'),
        );
        // How the storage area is used, and what's in it. TRASH is space
        // held by old copies of the native image and the game scene, which
        // a write can't use until the area is compacted or erased.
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
        // The audio queue, for game sound later. Lots of 268 samples of
        // silence (one Game Boy frame at 16 kHz) go in: four plain, then one
        // with overlap. The free space after each says whether a lot is
        // added after the one before, replaces it or is mixed over it, and
        // the time says what a frame of sound would cost. The first run of
        // this sent two plain lots and read 13568>13568>13300, which fits
        // both adding and replacing, because the first lot of all doesn't
        // take queue space. Four settle it. It has its own catch so the
        // steps after it still run.
        try {
          b = new Uint8Array(536);
          p = 'AUDIO ' + Pip.audioGetFree();
          for (i = 0; i < 4; i++) {
            t = getTime();
            Pip.audioStartVar(b, { encoding: 16, sampleRate: 16000 });
            t = (getTime() - t) * 1000;
            p += '>' + Pip.audioGetFree();
          }
          Pip.audioStartVar(b, {
            encoding: 16,
            sampleRate: 16000,
            overlap: true,
          });
          add(p + ' OV ' + Pip.audioGetFree() + ' IN ' + t.toFixed(1));
          Pip.audioStop();
        } catch (e) {
          add('AUDIO FAILED: ' + e);
        }
        // What playing sound costs everything else. The same empty loop is
        // timed with the speaker idle, then with 16 kHz sound playing, then
        // with 8 kHz. A game's core took 5 ms a frame with sound off and
        // 24 ms with it on, on a screen where making the sound is a tenth
        // of that under the ARM emulator, so I think the firmware's own
        // playback is taking the time.
        try {
          b = flat(536);
          p = 'CPU';
          for (n = 0; b && n < 3; n++) {
            for (i = 0; n && i < 40; i++)
              Pip.audioStartVar(b, {
                encoding: 16,
                sampleRate: 24000 - n * 8000,
              });
            t = getTime();
            for (i = 0; i < 6000; i++);
            p += ' ' + ((getTime() - t) * 1000).toFixed(0);
            Pip.audioStop();
          }
          add(p + ' MS IDLE/16K/8K');
        } catch (e) {
          add('CPU FAILED: ' + e);
        }
        n = 49152;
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
        // 4a. The planned set, held together.
        b = flat(PLAN[k].b);
        add(
          PLAN[k].n +
            ' ' +
            PLAN[k].b +
            ' B ' +
            (b ? 'OK @ 0x' + E.getAddressOf(b, true).toString(16) : 'FAILED'),
        );
        if (b) held.push(b);
        else bad++;
        k++;
        if (k == 5) {
          add(
            (bad
              ? 'PLANNED SET: ' + bad + ' OF 5 FAILED'
              : 'PLANNED SET FITS') +
              ', FREE ' +
              process.memory(false).free,
          );
          k = 0;
          st = 4;
        }
      } else if (st == 4) {
        // 4b. Extra 2048 byte ROM cache pages while 300 blocks stay free.
        m = process.memory(false);
        a = m.free - Math.ceil(2048 / m.blocksize) - 1;
        b = a >= 300 ? flat(2048) : undefined;
        if (b) {
          held.push(b);
          k++;
        } else {
          add(
            'EXTRA 2048 B PAGES: ' +
              k +
              (a >= 300 ? ' (NEXT NOT FLAT)' : ' (300 BLOCK FLOOR)'),
          );
          held = [];
          add('RELEASED, FREE ' + process.memory(true).free);
          st = 5;
        }
      } else if (st == 5) {
        // 5a. Pick the SD test file: the first .gb ROM, or this app.
        p = 'HOLO/ATOMICGB/APP.JS';
        s = fs.statSync('ROMS');
        if (s && s.dir) {
          d = fs.readdir('ROMS');
          for (i = 0; i < d.length; i++)
            if (d[i].slice(d[i].length - 3).toLowerCase() == '.gb') {
              p = 'ROMS/' + d[i];
              break;
            }
        }
        s = fs.statSync(p);
        if (!s) {
          add('SD: NOT FOUND ' + p);
          st = 7;
        } else {
          f = E.openFile(p, 'r');
          if (!f) {
            add('SD: COULD NOT OPEN ' + p);
            st = 7;
          } else {
            add('SD ' + p);
            add('SD FILE SIZE ' + s.size + ' B');
            sd = { s: s.size, k: 0, i: 0, bad: 0, t: [] };
            st = 6;
          }
        }
      } else if (st == 6) {
        // 5b. One timed seek and read per timeout, 16 per size.
        a = SZ[sd.k];
        if (sd.s < a) {
          add('SD ' + a + ' B: SKIPPED, FILE TOO SMALL');
          sd.k++;
        } else {
          o = Math.randInt(sd.s - a + 1);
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
        if (sd.k == 5) {
          f!.close();
          f = undefined;
          st = 7;
        }
      } else {
        // Save the report. fs.mkdir doesn't make parents, so I walk the path.
        if (!fs.statSync('HOLO')) fs.mkdir('HOLO');
        if (!fs.statSync('HOLO/ATOMICGB')) fs.mkdir('HOLO/ATOMICGB');
        st = 8;
        add(
          fs.writeFileSync('HOLO/ATOMICGB/DIAG.TXT', L.join('\n') + '\n')
            ? 'SAVED HOLO/ATOMICGB/DIAG.TXT'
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
      st = st == 5 ? 7 : st + 1;
      add('STEP ' + (was + 1) + ' FAILED: ' + e);
    }
    if (st != was) foot();
    if (st < 8) tm = setTimeout(run, 20);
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
    tm = undefined;
    st = 8;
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
