// =============================================================================
//  Name: Hanafuda (Koi-Koi)
//  File: TITLE.JS (scene)
//  Description: Streams the full-screen TITLE.BIN backdrop straight into the
//  frame buffer, then draws the menu on top: PLAY, match length, HOW TO PLAY.
// =============================================================================

(function (app: HanaApp): HanaScene {
  let sel = 0; // 0 PLAY, 1 MONTHS, 2 HOW TO PLAY

  /** Draws the three menu rows over the backdrop. */
  function drawMenu(): void {
    let r: number, y: number;
    h.setColor(0).fillRect(150, 176, 330, 290);
    h.setColor(3).drawRect(150, 176, 330, 290);
    for (r = 0; r < 3; r++) {
      y = 194 + r * 34;
      if (r === sel) h.setColor(3).fillRect(156, y - 13, 324, y + 13);
      h.setColor(r === sel ? 0 : 3)
        .setFontMonofonto18()
        .setFontAlign(0, 0)
        .drawString(
          r === 0
            ? 'PLAY'
            : r === 1
              ? '< ' + app.months + ' MONTHS >'
              : 'HOW TO PLAY',
          240,
          y + 1,
        );
    }
    h.flip();
    Pip.lastFlip = getTime();
  }

  /**
   * Steps the match length through 3, 6 and 12 months.
   * @param dir Direction to step.
   */
  function stepMonths(dir: number): void {
    const opts = [3, 6, 12];
    app.months = opts[(opts.indexOf(app.months) + dir + 3) % 3];
  }

  /**
   * Streams TITLE.BIN into the frame buffer. It is a raw 2bpp screen stored
   * in reversed 256-byte chunks (the same format Radroach Races uses).
   */
  function drawBackdrop(): void {
    const buf = new Uint8Array(h.buffer);
    let off = buf.length,
      f: EspruinoFile,
      chunk: string | Uint8Array | undefined;
    if (!fs.statSync('HOLO/HANAFUDA/TITLE.BIN')) return;
    f = E.openFile('HOLO/HANAFUDA/TITLE.BIN', 'r');
    chunk = f.read(256);
    while (chunk) {
      off -= chunk.length;
      buf.set(chunk, off);
      chunk = f.read(256);
    }
    f.close();
  }

  /**
   * Left wheel: rotate moves through the menu, press selects.
   * @param dir Knob direction, 0 for a press.
   */
  function onKnob1(dir: KnobDirection): void {
    if (dir) {
      sel = (sel + dir + 3) % 3;
      Pip.playSound('SCROLL');
    } else if (sel === 0) {
      Pip.playSound('TAB');
      app.go(app.scenes.GAME);
      return;
    } else if (sel === 1) {
      stepMonths(1);
      Pip.playSound('SELECT');
    } else {
      Pip.playSound('TAB');
      app.go(app.scenes.HELP);
      return;
    }
    drawMenu();
  }

  /**
   * Right wheel: rotate changes the match length. It has no press.
   * @param dir Knob direction.
   */
  function onKnob2(dir: KnobDirection): void {
    if (!dir) return;
    sel = 1;
    stepMonths(dir);
    Pip.playSound('SCROLL');
    drawMenu();
  }

  h.clear(0);
  drawBackdrop();
  h.setColor(0).fillRect(110, 26, 370, 118);
  h.setColor(3)
    .drawRect(110, 26, 370, 118)
    .drawRect(113, 29, 367, 115)
    .setFontMonofonto28()
    .setFontAlign(0, 0)
    .drawString('HANAFUDA', 240, 58)
    .setColor(2)
    .setFontMonofonto18()
    .drawString('- KOI-KOI -', 240, 92);
  h.setColor(0).fillRect(0, 292, 479, 319);
  h.setColor(2)
    .setFontMonofonto14()
    .setFontAlign(0, 0)
    .drawString('LEFT WHEEL: MOVE / SELECT   RIGHT WHEEL: MONTHS', 240, 304)
    .setFontAlign(1, 0)
    .setColor(1)
    .drawString('v1.0.0', 446, 282);
  drawMenu();

  Pip.onExclusive('knob1', onKnob1);
  Pip.onExclusive('knob2', onKnob2);

  return {
    remove: function (): void {
      Pip.removeListener('knob1', onKnob1);
      Pip.removeListener('knob2', onKnob2);
    },
  };
});
