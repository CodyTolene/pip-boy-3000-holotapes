(function (): PipStreamApp {
  // Scan-effect settings as they were when the app opened; the effect is
  // turned off for the whole session and these are restored in remove().
  const sc = Pip.blitOptions.noScanEffect;
  const sf = Pip.blitOptions.idleFilter;
  // Active stream geometry, or null while not streaming.
  let g: PipStreamConfig | null = null;
  // View of the screen buffer, for full-screen 1x streaming.
  let hv!: Uint8Array;
  // Pending deferred flip range (screen rows), fy2 < 0 when none.
  let fy1 = 0;
  let fy2 = -1;

  function status(msg: string): void {
    h.clear()
      .setColor(3)
      .setFontMonofonto23()
      .setFontAlign(0, 0)
      .drawString('PIPSTREAM', 240, 130)
      .setFontMonofonto16()
      .drawString(msg, 240, 170);
  }

  // Drops any queued CRT glitch animation (the OS queues one in
  // blitOptions.anim when the device is tapped). Each h.flip() applies one
  // step, changing `filter` (colours) and `y`, and with one flip per stream
  // frame a glitch would tint the picture for seconds. Resets y/ydiff the
  // way the firmware does when an animation ends.
  function calm(): void {
    if (Pip.blitOptions.anim && Pip.blitOptions.anim.length) {
      Pip.blitOptions.anim = [];
      Pip.blitOptions.y = Pip.settings.vShift as number;
      Pip.blitOptions.ydiff = 1;
    }
  }

  // Blits screen rows a..b only, then pushes Pip.lastFlip into the future
  // so the OS's 50ms timer does not redraw the whole screen on top.
  function flipRows(a: number, b: number): void {
    calm();
    Pip.blitOptions.y1 = a;
    Pip.blitOptions.y2 = b;
    h.flip();
    delete Pip.blitOptions.y1;
    delete Pip.blitOptions.y2;
    Pip.lastFlip = getTime() + 1e6;
  }

  // Marks screen rows a..b (inclusive) for flipping: now, or at e() when
  // deferring. The firmware's own y2 is inclusive too (y1 + 15 for a
  // 16px line).
  function dirty(a: number, b: number): void {
    if (b > 319) b = 319;
    if (!g!.D) flipRows(a, b);
    else {
      if (fy2 < 0 || a < fy1) fy1 = a;
      if (b > fy2) fy2 = b;
    }
  }

  function band(y: number, d: string): void {
    const k = (d.length * 4) / g!.W;
    const a = Math.round(g!.Y + y * g!.S);
    if (g!.W === 480 && g!.S === 1) {
      hv.set(new Uint8Array(E.toArrayBuffer(d)), a * 120);
      dirty(a, a + k - 1);
    } else if (g!.S % 1) {
      // Fractional scale: native but per-pixel h.drawImage into the
      // screen buffer. The PC starts bands on rows where y * S is a whole
      // number, so neighbouring bands meet without gaps.
      h.drawImage(
        { width: g!.W, height: k, bpp: 2, buffer: E.toArrayBuffer(d) },
        g!.X,
        a,
        { scale: g!.S },
      );
      dirty(a, Math.ceil(g!.Y + (y + k) * g!.S) - 1);
    } else
      Pip.blitImage(
        { width: g!.W, height: k, bpp: 2, buffer: E.toArrayBuffer(d) },
        g!.X,
        a,
        { scale: g!.S, noScanEffect: true },
      );
    USB.write('K');
  }

  function endFrame(): void {
    if (fy2 >= 0) {
      flipRows(fy1, fy2);
      fy2 = -1;
    }
    USB.write('K');
  }

  function stopStream(): void {
    g = null;
    hv = null as never;
    // Let the OS timer flip normally again.
    Pip.lastFlip = 0;
    status('WAITING FOR PC');
    USB.print('\r\nSTOPPED\r\n');
  }

  function cfg(c: PipStreamConfig): void {
    g = c;
    fy2 = -1;
    hv = new Uint8Array(h.buffer);
    h.clear();
    calm();
    h.flip();
    Pip.lastFlip = getTime() + 1e6;
    USB.print('READY\r\n');
  }

  // Claims both wheels so the OS does not react while streaming.
  function onKnob(): void {}

  Pip.blitOptions.noScanEffect = 1;
  Pip.blitOptions.idleFilter = [0];
  Pip.onExclusive('knob1', onKnob);
  Pip.onExclusive('knob2', onKnob);
  status('WAITING FOR PC');

  return {
    id: 'pipstream',
    notDefault: true,
    fullscreen: true,
    cfg: cfg,
    b: band,
    e: endFrame,
    stop: stopStream,
    remove: function (): void {
      if (g) Pip.lastFlip = 0;
      Pip.removeListener('knob1', onKnob);
      Pip.removeListener('knob2', onKnob);
      if (sc === void 0) delete Pip.blitOptions.noScanEffect;
      else Pip.blitOptions.noScanEffect = sc;
      if (sf === void 0) delete Pip.blitOptions.idleFilter;
      else Pip.blitOptions.idleFilter = sf;
      h.clear();
    },
  };
});
