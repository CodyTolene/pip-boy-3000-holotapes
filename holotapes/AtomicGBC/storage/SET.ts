(function (app: AtomicGBCApp, p?: AtomicGBCSceneParam): AtomicGBCScene {
  // The Settings screen and its BUTTON MAPPING page. It opens from the main
  // menu, and from the pause menu on top of a paused game. The values live on
  // the shell's app object, so the game scene reads them from there. When this
  // screen closes they go to SETTINGS.JSON, and the button map to the game's
  // own file.

  // Set when a paused game opened this. BACK goes to its pause menu and
  // DIAGNOSTIC is left out of the list, because it needs the memory the game
  // is holding. Without a game there's no button map to change, so that row
  // does nothing.
  const o = p as AtomicGBCSetParam | undefined;
  // Choices for DIRECTION HOLD and BUTTON HOLD, in frames.
  const HF = [4, 6, 8, 12, 16];
  const BH = [3, 4, 6, 8, 12];
  // Row count and the selected row. BACK is always the last row.
  const n = o ? 7 : 8;
  let sel = 0;
  // 1 while the BUTTON MAPPING page is up, which has 11 rows: the nine inputs,
  // RESET TO DEFAULTS and BACK. Then 1 when a change was turned down
  // because nothing would open the menu any more.
  let bp = 0;
  let lk = 0;

  // Every value that isn't the game's, as it goes to the card.
  function all(): string {
    return JSON.stringify({
      pm: app.pm,
      hf: app.hf,
      bh: app.bh,
      sn: app.sn,
      vo: app.vo,
    });
  }

  function draw(): void {
    let i = 0;
    // The names of the rows on the BUTTON MAPPING page, and of what a button
    // can be.
    let w!: string[];
    let a!: string[];
    h.clear()
      .setColor(3)
      .setFontMonofonto28()
      .setFontAlign(0, -1)
      .drawString(bp ? 'BUTTON MAPPING' : 'SETTINGS', 240, bp ? 4 : 14);
    if (bp) {
      w = [
        'LEFT WHEEL UP',
        'LEFT WHEEL DOWN',
        'LEFT WHEEL PRESS',
        'LEFT WHEEL HOLD',
        'RIGHT WHEEL LEFT',
        'RIGHT WHEEL RIGHT',
        'STATS',
        'ITEMS',
        'DATA',
        'RESET TO DEFAULTS',
        'BACK',
      ];
      a = [
        'A',
        'B',
        'SELECT',
        'START',
        'RIGHT',
        'LEFT',
        'UP',
        'DOWN',
        'MENU',
        'OFF',
      ];
      h.setFontMonofonto18();
      for (i = 0; i < 11; i++) {
        h.setColor(i == sel ? 3 : 2)
          .setFontAlign(-1, -1)
          .drawString((i == sel ? '> ' : '  ') + w[i], 90, 37 + i * 21);
        if (i < 9)
          h.setFontAlign(1, -1).drawString(a[+app.bm[i]], 390, 37 + i * 21);
      }
    } else {
      h.setFontMonofonto23();
      for (i = 0; i < n; i++)
        h.setColor((i == sel ? 3 : 2) - (i == 5 && !o ? 1 : 0)).drawString(
          (i == sel ? '> ' : '  ') +
            (i == n - 1
              ? 'BACK'
              : [
                  'PERFORMANCE: ' + ['FULL', 'BALANCED', 'LOW POWER'][app.pm],
                  'DIRECTION HOLD: ' + app.hf + ' FRAMES',
                  'BUTTON HOLD: ' + app.bh + ' FRAMES',
                  'SOUND: ' + (app.sn ? 'ON' : 'OFF'),
                  'VOLUME: ' + (app.vo ? app.vo + ' OF 9' : "PIP-BOY'S"),
                  'BUTTON MAPPING' + (o ? '' : ' (IN-GAME ONLY)'),
                  'DIAGNOSTIC',
                ][i]) +
            '  ',
          240,
          50 + i * 27,
        );
    }
    h.setColor(lk ? 3 : 2)
      .setFontMonofonto16()
      .setFontAlign(0, -1)
      .drawString(
        bp
          ? lk
            ? 'SET ANOTHER BUTTON TO MENU BEFORE YOU CHANGE THIS ONE.'
            : sel > 8
              ? ''
              : sel > 5
                ? 'STAYS DOWN FOR AS LONG AS YOU HOLD IT.'
                : sel == 3
                  ? 'HOLDING THE WHEEL IN FOR 0.8 SECONDS.'
                  : sel != 2
                    ? 'EVERY CLICK OF THE WHEEL IS ONE PRESS.'
                    : app.bm[3] == '9' || app.bm[3] == app.bm[2]
                      ? 'STAYS DOWN FOR AS LONG AS YOU HOLD THE WHEEL IN.'
                      : 'A SHORT PRESS. WITH HOLD OFF, YOU CAN KEEP IT DOWN.'
          : [
              'FULL DRAWS THE MOST FRAMES. LOW POWER RUNS FASTEST.',
              'HOW LONG ONE WHEEL CLICK HOLDS A DIRECTION.',
              'HOW LONG A, B, START AND SELECT STAY DOWN.',
              'GAME SOUND FROM THE SPEAKER.',
              "GAME SOUND ONLY. THE PIP-BOY'S OWN ISN'T CHANGED.",
              o
                ? 'CHOOSE WHAT THE WHEELS AND BUTTONS DO IN THIS GAME.'
                : 'START A GAME, PRESS DATA AND PICK SETTINGS.',
              'MEMORY AND SD CARD REPORT FOR THIS PIP-BOY.',
              '',
            ][sel < n - 1 ? sel : 7],
        240,
        bp ? 274 : 272,
      )
      .setColor(2)
      .drawString(
        'LEFT WHEEL MOVES. RIGHT WHEEL OR A PRESS CHANGES.',
        240,
        298,
      );
  }

  // A quarter of a second of 440 Hz at the chosen volume, when SOUND goes on
  // or VOLUME changes, sent the way the game sends its sound: a buffer of 16
  // bit samples at 16 kHz, one lot after another. If this is heard and a game
  // isn't, the speaker and the queue are fine and the fault is on the game's
  // side.
  function beep(): void {
    const b = new Uint8Array(536);
    let i = 0;
    try {
      // What's left of the last one goes first, or a quick turn of the
      // wheel would queue them up.
      Pip.audioStop();
      Pip.setVol(app.vo ? app.vo * 3 : Pip.settings.volume!);
      // 36 samples a cycle is 444 Hz, and 0x1000 is an eighth of full scale.
      for (i = 1; i < 536; i += 2) b[i] = (i >> 1) % 36 < 18 ? 16 : 240;
      for (i = 0; i < 15; i++)
        Pip.audioStartVar(b, { encoding: 16, sampleRate: 16000 });
    } catch (e) {
      print('ATOMIC GBC BEEP: ' + e);
    }
  }

  // Steps the selected setting one choice up or down, wrapping at the ends.
  // VOLUME stops at its ends, so one click never goes from quiet to loud.
  function turn(d: number): void {
    if (bp) {
      // The last input that opens the menu has to keep doing it.
      lk =
        app.bm[sel] == '8' && app.bm.indexOf('8') == app.bm.lastIndexOf('8')
          ? 1
          : 0;
      if (!lk)
        app.bm =
          app.bm.slice(0, sel) +
          ((+app.bm[sel] + 10 + d) % 10) +
          app.bm.slice(sel + 1);
    } else if (!sel) app.pm = (app.pm + 3 + d) % 3;
    else if (sel == 1) app.hf = HF[(HF.indexOf(app.hf) + 5 + d) % 5];
    else if (sel == 2) app.bh = BH[(BH.indexOf(app.bh) + 5 + d) % 5];
    else {
      // PERFORMANCE used to follow SOUND (LOW POWER with sound). The frame
      // loop keeps full speed with sound in every mode now, so it's left
      // as it is.
      if (sel == 3) app.sn = app.sn ? 0 : 1;
      else app.vo = E.clip(app.vo + d, 0, 9);
      if (app.sn) beep();
    }
    draw();
  }

  // Left wheel: moves, and a press changes the setting or opens the row.
  function k1(d: KnobDirection): void {
    const m = bp ? 11 : n;
    if (d) {
      sel = (sel + m + d) % m;
      lk = 0;
      draw();
    } else if (sel < (bp ? 9 : 5))
      // A press has only one way to go, so it takes VOLUME from 9 to 0.
      turn(!bp && sel == 4 && app.vo > 8 ? -9 : 1);
    else if (bp) {
      if (sel == 9) app.bm = '670354128';
      else {
        bp = 0;
        sel = 5;
      }
      draw();
    } else if (sel == 5) {
      if (o) {
        bp = 1;
        sel = 0;
        draw();
      }
    } else if (sel == n - 1) {
      // The game has its wheels back before anything goes to the card, so
      // running out of memory in there can't leave nothing to press.
      if (o) {
        o.x();
        remove();
      } else app.go('LIB');
    } else app.go('DIAG');
  }

  // Right wheel: changes the selected setting.
  function k2(d: KnobDirection): void {
    if (d && sel < (bp ? 9 : 5)) turn(d);
  }

  function remove(): void {
    Pip.removeListener('knob1', k1);
    Pip.removeListener('knob2', k2);
    // Only written when something is different from how it started.
    if (was != all())
      try {
        fs.writeFileSync('HOLO/ATOMICGBC/SETTINGS.JSON', all());
      } catch (e) {
        print('ATOMIC GBC SETTINGS: ' + e);
      }
    if (o && wb != app.bm)
      try {
        fs.writeFileSync(o.f, JSON.stringify({ buttons: app.bm }));
      } catch (x) {
        print('ATOMIC GBC BUTTONS: ' + x);
      }
  }

  // The values as they were when the screen opened.
  const was = all();
  const wb = app.bm;
  Pip.onExclusive('knob1', k1);
  Pip.onExclusive('knob2', k2);
  draw();

  return { remove: remove };
});
