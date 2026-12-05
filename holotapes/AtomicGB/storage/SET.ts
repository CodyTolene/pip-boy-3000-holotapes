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
  const was = app.pm * 10000 + app.hf * 100 + app.bh;
  // Row count and the selected row. BACK is always the last row.
  const n = o ? 4 : 5;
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
                'DIAGNOSTIC',
              ][i]) +
          '  ',
        240,
        64 + i * 36,
      );
    h.setColor(2)
      .setFontMonofonto16()
      .drawString(
        [
          'FULL DRAWS EVERY FRAME. LOW POWER DRAWS THE FEWEST.',
          'HOW LONG ONE WHEEL CLICK HOLDS A DIRECTION.',
          'HOW LONG A, B, START AND SELECT STAY DOWN.',
          'MEMORY AND SD CARD REPORT FOR THIS PIP-BOY.',
          '',
        ][sel < n - 1 ? sel : 4],
        240,
        256,
      )
      .drawString(
        'LEFT WHEEL MOVES. RIGHT WHEEL OR A PRESS CHANGES.',
        240,
        298,
      );
  }

  // Steps the selected setting one choice up or down, wrapping at the ends.
  function turn(d: number): void {
    if (!sel) app.pm = (app.pm + 3 + d) % 3;
    else if (sel == 1) app.hf = HF[(HF.indexOf(app.hf) + 5 + d) % 5];
    else app.bh = BH[(BH.indexOf(app.bh) + 5 + d) % 5];
    draw();
  }

  // Left wheel: moves, and a press changes the setting or opens the row.
  function k1(d: KnobDirection): void {
    if (d) {
      sel = (sel + n + d) % n;
      draw();
    } else if (sel < 3) turn(1);
    else if (sel < n - 1) app.go('DIAG');
    else if (o) o.x();
    else app.go('LIB');
  }

  // Right wheel: changes the selected setting.
  function k2(d: KnobDirection): void {
    if (d && sel < 3) turn(d);
  }

  function remove(): void {
    Pip.removeListener('knob1', k1);
    Pip.removeListener('knob2', k2);
    // Only written when something is different from how it started.
    if (was != app.pm * 10000 + app.hf * 100 + app.bh)
      try {
        fs.writeFileSync(
          'HOLO/ATOMICGB/SETTINGS.JSON',
          JSON.stringify({ pm: app.pm, hf: app.hf, bh: app.bh }),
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
