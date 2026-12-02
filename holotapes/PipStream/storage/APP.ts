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
  // Native decoder for the compressed stream, loaded by cfg() when asked
  // for and dropped by stopStream(). Undefined otherwise.
  let dec: PipDecoder | undefined;
  // Decoder parameter table (see PipDecoder) and the 4 screen colours for
  // even rows, then odd rows, as RGB565 (first 8 entries). The decoder
  // reads both by address, so they must be flat; Espruino only allocates
  // typed arrays flat above a small size, hence 64 and 32 bytes.
  const P = new Int32Array(16);
  const pal = new Uint16Array(16);
  // Flat buffer each packet is copied into for the decoder (packets are at
  // most 8191 bytes), and the address of P. Set up by cfg().
  let pk: Uint8Array | undefined;
  let pa = 0;
  // Timeout that runs the next turbo session, while turbo is on.
  let tt: number | undefined;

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

  // Row mode: copies a band of full-width (120-byte) rows into the screen
  // buffer, starting at row y, and flips it (now or at e()).
  function band(y: number, d: string): void {
    hv.set(new Uint8Array(E.toArrayBuffer(d)), y * 120);
    dirty(y, y + d.length / 120 - 1);
    USB.write('K');
  }

  function endFrame(): void {
    if (fy2 >= 0) {
      flipRows(fy1, fy2);
      fy2 = -1;
    }
    USB.write('K');
  }

  // Rebuilds the colours the OS draws grey levels 0-3 with (palette entries
  // 0/5/10/15, even and odd rows, no scan effect), using the firmware's own
  // generatePalette() maths on the theme colour. The OS has no getter.
  function palette(): void {
    const t = (Pip.settings.theme as number) || 1244958;
    const r = ((t >> 16) & 255) / 255;
    const gr = ((t >> 8) & 255) / 255;
    const b = (t & 255) / 255;
    const mx = Math.max(r, gr, b);
    const d = mx - Math.min(r, gr, b);
    const hue = !d
      ? 0
      : mx == r
        ? ((gr - b) / d + (gr < b ? 6 : 0)) / 6
        : mx == gr
          ? ((b - r) / d + 2) / 6
          : ((r - gr) / d + 4) / 6;
    const sat = mx ? d / mx : 0;
    const v = E.clip(mx, 0.03, 1);
    let s!: number;
    let l!: number;
    for (let k = 0; k < 4; k++) {
      s = (220 * k * 5) >> 4;
      l = 1 - Math.max(0, (k * 5 - 8) / 50);
      pal[k] = E.HSBtoRGB(hue, sat * l, ((24 + s) / 255) * v, 16);
      pal[k + 4] = E.HSBtoRGB(
        hue,
        sat * l,
        ((18 + ((3 * s) >> 2)) / 255) * v,
        16,
      );
    }
  }

  // Copying into the fixed buffer allocates nothing, so a stream of
  // packets does not trigger garbage collection or fail on fragmentation.
  function draw(s: string): number {
    if (!dec) return 2;
    if (s.length < 3) return 0;
    if (s.length > 8192) return 1;
    pk!.set(s);
    P[1] = s.length - 2;
    P[10] = s.charCodeAt(0) | (s.charCodeAt(1) << 8);
    dec(0, pa, 0);
    return 0;
  }

  // One turbo session (PipDecoder op 3: the native code receives frames
  // straight from the USB hardware for ~0.3 s), then the next from a
  // timeout so the OS runs in between (buttons, watchdog, USB console).
  // Stops when the PC quits or on an error, and says which on the console;
  // -2 (USB send busy) just retries.
  function turbo(): void {
    tt = undefined;
    if (!dec) return;
    const r = dec(3, pa, 0);
    if (r == -2) tt = setTimeout(turbo, 50);
    else if (r) USB.print(r == 1 ? 'TURBO OFF\r\n' : 'TURBO ERR ' + r + '\r\n');
    else tt = setTimeout(turbo, 0);
  }

  function stopStream(): void {
    if (tt) clearTimeout(tt);
    tt = undefined;
    g = null;
    hv = null as never;
    dec = undefined;
    pk = undefined;
    // Let the OS timer flip normally again.
    Pip.lastFlip = 0;
    status('WAITING FOR PC');
    USB.print('\r\nSTOPPED\r\n');
  }

  function cfg(c: PipStreamConfig): void {
    g = c;
    fy2 = -1;
    hv = new Uint8Array(h.buffer);
    if (tt) clearTimeout(tt);
    tt = undefined;
    dec = undefined;
    pk = undefined;
    // No E.defrag() here: cfg() runs from a console line, and defrag can
    // move the line Espruino is still reading. Turbo needs no packet buffer.
    if (c.C) {
      if (!c.T) pk = new Uint8Array(8192);
      pa = E.getAddressOf(P, true);
    }
    // The decoder reads P, pal and pk by address, so all must be flat.
    if (
      c.C &&
      fs.statSync('HOLO/PIPSTREAM/PIPDEC.BIN') &&
      pa &&
      E.getAddressOf(pal, true) &&
      (c.T || E.getAddressOf(pk!, true))
    ) {
      dec = E.nativeCall(
        1,
        'int(int,int,int)',
        fs.readFileSync('HOLO/PIPSTREAM/PIPDEC.BIN'),
      ) as PipDecoder;
      palette();
      if (pk) P[0] = E.getAddressOf(pk, true) + 2;
      P[2] = E.getAddressOf(pal, true);
      P[3] = c.W / 4;
      P[4] = c.H;
      P[5] = c.X;
      P[6] = c.Y;
      P[11] = 300;
    }
    h.clear();
    calm();
    h.flip();
    Pip.lastFlip = getTime() + 1e6;
    if (!dec) pk = undefined;
    // NODEC says why: no file, or a table that is not flat.
    USB.print(
      c.C && !dec
        ? 'NODEC ' +
            (fs.statSync('HOLO/PIPSTREAM/PIPDEC.BIN') ? 'FLAT' : 'FILE') +
            '\r\n'
        : 'READY\r\n',
    );
    // Give the console time to send READY before USB is taken over.
    if (dec && c.T) tt = setTimeout(turbo, 20);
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
    d: draw,
    tb: true,
    stop: stopStream,
    remove: function (): void {
      if (tt) clearTimeout(tt);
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
