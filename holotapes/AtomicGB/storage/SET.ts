(function (app: AtomicGBApp, p?: AtomicGBSceneParam): AtomicGBScene {
  // The Settings screen. It opens from the main menu, and from the pause menu
  // on top of a paused game. The values live on the shell's app object, so the
  // game scene reads them from there, and they go to SETTINGS.JSON when this
  // screen closes.

  // Set when a paused game opened this. BACK goes to its pause menu and
  // DIAGNOSTIC is left out of the list, because it needs the memory the game
  // is holding.
  const o = p as AtomicGBSetParam | undefined;
  // Choices for DIRECTION HOLD and BUTTON HOLD, in frames.
  const HF = [4, 6, 8, 12, 16];
  const BH = [3, 4, 6, 8, 12];
  // The values as they were when the screen opened.
  const was = app.sn * 1000000 + app.pm * 10000 + app.hf * 100 + app.bh;
  // Row count and the selected row. BACK is always the last row.
  const n = o ? 5 : 6;
  let sel = 0;

  function draw(): void {
    let i = 0;
    h.clear()
      .setColor(3)
      .setFontMonofonto28()
      .setFontAlign(0, -1)
      .drawString('SETTINGS', 240, 14)
      .setFontMonofonto23();
    for (i = 0; i < n; i++)
      h.setColor(i == sel ? 3 : 2).drawString(
        (i == sel ? '> ' : '  ') +
          (i == n - 1
            ? 'BACK'
            : [
                'PERFORMANCE: ' + ['FULL', 'BALANCED', 'LOW POWER'][app.pm],
                'DIRECTION HOLD: ' + app.hf + ' FRAMES',
                'BUTTON HOLD: ' + app.bh + ' FRAMES',
                'SOUND: ' + (app.sn ? 'ON' : 'OFF'),
                'DIAGNOSTIC',
              ][i]) +
          '  ',
        240,
        58 + i * 32,
      );
    h.setColor(2)
      .setFontMonofonto16()
      .drawString(
        [
          'FULL DRAWS THE MOST FRAMES. LOW POWER RUNS FASTEST.',
          'HOW LONG ONE WHEEL CLICK HOLDS A DIRECTION.',
          'HOW LONG A, B, START AND SELECT STAY DOWN.',
          'GAME SOUND. ON ALSO SETS PERFORMANCE TO LOW POWER.',
          'MEMORY AND SD CARD REPORT FOR THIS PIP-BOY.',
          '',
        ][sel < n - 1 ? sel : 5],
        240,
        256,
      )
      .drawString(
        'LEFT WHEEL MOVES. RIGHT WHEEL OR A PRESS CHANGES.',
        240,
        298,
      );
  }

  // A quarter of a second of 440 Hz when SOUND goes on, sent the way the
  // game sends its sound: 268 samples of 16 bits at 16 kHz, one lot after
  // another. If this is heard and a game isn't, the speaker and the queue
  // are fine and the fault is on the game's side.
  function beep(): void {
    const b = new Uint8Array(536);
    let i = 0;
    try {
      // 36 samples a cycle is 444 Hz, and 0x1000 is an eighth of full scale.
      for (i = 1; i < 536; i += 2) b[i] = (i >> 1) % 36 < 18 ? 16 : 240;
      for (i = 0; i < 15; i++)
        Pip.audioStartVar(b, { encoding: 16, sampleRate: 16000 });
    } catch (e) {
      print('ATOMIC GB BEEP: ' + e);
    }
  }

  // Steps the selected setting one choice up or down, wrapping at the ends.
  function turn(d: number): void {
    if (!sel) app.pm = (app.pm + 3 + d) % 3;
    else if (sel == 1) app.hf = HF[(HF.indexOf(app.hf) + 5 + d) % 5];
    else if (sel == 2) app.bh = BH[(BH.indexOf(app.bh) + 5 + d) % 5];
    else {
      app.sn = app.sn ? 0 : 1;
      // Sound needs the game at full speed more than it needs the picture,
      // so PERFORMANCE follows it: LOW POWER with sound, BALANCED without.
      // It can still be changed on its own row afterwards.
      app.pm = app.sn ? 2 : 1;
      if (app.sn) beep();
    }
    draw();
  }

  // Left wheel: moves, and a press changes the setting or opens the row.
  function k1(d: KnobDirection): void {
    if (d) {
      sel = (sel + n + d) % n;
      draw();
    } else if (sel < 4) turn(1);
    else if (sel == n - 1) {
      if (o) o.x();
      else app.go('LIB');
    } else app.go('DIAG');
  }

  // Right wheel: changes the selected setting.
  function k2(d: KnobDirection): void {
    if (d && sel < 4) turn(d);
  }

  function remove(): void {
    Pip.removeListener('knob1', k1);
    Pip.removeListener('knob2', k2);
    // Only written when something is different from how it started.
    if (was != app.sn * 1000000 + app.pm * 10000 + app.hf * 100 + app.bh)
      try {
        fs.writeFileSync(
          'HOLO/ATOMICGB/SETTINGS.JSON',
          JSON.stringify({
            pm: app.pm,
            hf: app.hf,
            bh: app.bh,
            sn: app.sn,
          }),
        );
      } catch (e) {
        print('ATOMIC GB SETTINGS: ' + e);
      }
  }

  Pip.onExclusive('knob1', k1);
  Pip.onExclusive('knob2', k2);
  draw();

  return { remove: remove };
});
