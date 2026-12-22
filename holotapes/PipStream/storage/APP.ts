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
  // Decoder parameter table (see PipDecoder) and the palette as RGB565:
  // green, the 4 screen colours for even rows then odd rows (first 8 of 16
  // entries); for VQ the codebook; otherwise unused. The decoder reads
  // both by address, so they must be flat; Espruino only allocates typed
  // arrays flat above a small size, hence 64 bytes and 16 entries at least.
  const P = new Int32Array(16);
  let pal = new Uint16Array(16);
  // Flat buffer each packet is copied into for the decoder (packets are at
  // most 8191 bytes), and the address of P. Set up by cfg().
  let pk: Uint8Array | undefined;
  let pa = 0;
  // Timeout that runs the next turbo session, while turbo is on.
  let tt: number | undefined;
  // When the last turbo session ended (getTime()), 0 = none yet.
  let te = 0;
  // Address + 1 (Thumb) of the decoder in internal flash; 0 = not tried
  // yet, -1 = not possible this session (no room, or unusable). E.nativeCall copies code given as data into RAM; called with an
  // address it runs in place, and from flash (ART cache, no bus contention
  // with the decoder's own data) it decodes and draws ~25% faster. Written
  // by the first cfg() to the Storage file pipstream.dec, taken out again in
  // remove().
  let fl = 0;
  // Storage has to be required: it is not a global on the Pip-Boy.
  const St = require('Storage');
  // Timeout that makes room in Storage at launch, see room().
  let to: number | undefined;

  // Whether n bytes of Storage match their copy in the 64KB below.
  function eq(n: number): boolean {
    let o = 0;
    while (
      o < n &&
      E.memoryArea(0x08060000 + o, Math.min(1024, n - o)) ==
        E.memoryArea(0x10000000 + o, Math.min(1024, n - o))
    )
      o += 1024;
    return o >= n;
  }

  // Gives back the room of erased files after the last live one. An erased
  // file keeps its room until the flash sector is erased, and Storage is one
  // 128KB sector with the OS's code in it. St.compact() needs a single piece
  // of free RAM as big as every live file (55KB), which there never is with
  // the OS loaded, so it silently does nothing.
  //
  // The live part is copied instead to the 64KB that starts with the
  // firmware's sound queue and ends with the screen buffer, both unused at
  // this point. The sector is erased and the same bytes go back to the same
  // addresses, so the OS carries on running from them. Raw flash calls are
  // used because St.eraseAll() would clear the OS's pointers to its code.
  //
  // Nothing may be running from the erased part: this code is in RAM, and
  // the decoder only runs inside turbo() and draw().
  //
  // If the power goes in the middle, the firmware puts the OS back from
  // FW.JS at the next start, as long as VERSION is missing. It is written
  // after the OS's code for that reason. Anything unexpected ends this
  // before the erase.
  function tidy(): void {
    const F = require('Flash');
    const L = St.list();
    const w = F.getPage(0x08060000);
    let d: string | undefined;
    let a = 0;
    let b = 0;
    let v = 0;
    let n = 0;
    let k = 0;
    let o = 0;
    for (k = 0; k < L.length; k++) {
      d = St.read(L[k]);
      a = d ? E.getAddressOf(d, true) : 0;
      if (!d || a < 0x08060000) return;
      if (L[k] == '.bootcde') b = a;
      if (L[k] == 'VERSION') v = a;
      n = Math.max(n, ((a + d.length + 3) & ~3) - 0x08060000);
    }
    if (
      !St.getStats().trashBytes ||
      !b ||
      v < b ||
      n > 65536 ||
      n < St.getStats().fileBytes ||
      !w ||
      w.addr != 0x08060000 ||
      w.length != 131072 ||
      E.getAddressOf(h.buffer, true) != 0x10006a00 ||
      !fs.statSync('FW.JS')
    )
      return;
    h.clear()
      .setColor(3)
      .setFontMonofonto18()
      .setFontAlign(0, 0)
      .drawString('PLEASE WAIT\nKEEP THE POWER ON', 240, 160)
      .flip();
    Pip.audioStop();
    process.memory(true);
    // The sound queue has to be empty: 13,568 samples free.
    a = getTime() + 0.5;
    while (Pip.audioGetFree() != 13568) if (getTime() > a) return;
    new Uint8Array(E.toArrayBuffer(E.memoryArea(0x10000000, n))).set(
      new Uint8Array(E.toArrayBuffer(E.memoryArea(0x08060000, n))),
    );
    if (!eq(n)) return;
    for (k = 0; k < 3; k++) {
      try {
        E.kickWatchdog();
        F.erasePage(0x08060000);
        E.kickWatchdog();
        for (o = 0; o < n; o += 1024)
          F.write(
            E.memoryArea(0x10000000 + o, Math.min(1024, n - o)),
            0x08060000 + o,
          );
        if (eq(n)) return;
      } catch {
        // Tried again from the start.
      }
    }
    // Three tries failed, so the OS's code is damaged and can't be returned
    // to. An empty sector makes the firmware reinstall it from FW.JS.
    F.erasePage(0x08060000);
    E.reboot();
  }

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
  // generatePalette() maths on the theme colour. The OS has no getter. No
  // theme means the mode's default, as in the firmware's setRGB(): amber for
  // New Vegas, green for Fallout 3.
  function palette(): void {
    const t =
      (Pip.settings.theme as number) || (Pip.settings.nv ? 16750088 : 1244958);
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
    // Sessions back to back for up to 1.5 s, then one timeout. Espruino's
    // event loop takes 8-60 ms to come back to a timeout (its own 50 ms,
    // 100 ms and 1 s timers run first, all at once after a session), so it
    // only gets the Pip-Boy this often; between sessions the decoder still
    // hands USB back to it (~1 ms), so USB stays serviced.
    const t0 = getTime();
    let r = 0;
    do {
      // Time since the last session (0.1 ms units, 0 for the first): the
      // decoder reports it to the PC with its own timings.
      P[9] = te ? Math.round((getTime() - te) * 1e4) : 0;
      r = dec(3, pa, 0);
      te = getTime();
    } while (!r && te - t0 < 1.5);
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
    pal = new Uint16Array(16);
    pk = undefined;
    // Let the OS timer flip normally again.
    Pip.lastFlip = 0;
    status('WAITING FOR PC');
    USB.print('\r\nSTOPPED\r\n');
  }

  function cfg(c: PipStreamConfig): void {
    // Declared here, not in the block that uses them: Espruino doesn't scope
    // to blocks, and the minifier would give them the name of c.
    let bin!: string;
    let a = 0;
    g = c;
    fy2 = -1;
    hv = new Uint8Array(h.buffer);
    if (tt) clearTimeout(tt);
    tt = undefined;
    dec = undefined;
    pk = undefined;
    // For VQ the codebook (255 x 4 pixels, 1024 entries) and a row buffer
    // (W/2 = 240 pixels, 480 entries); else 16 (the smallest flat size).
    pal = new Uint16Array(c.VQ ? 1504 : 16);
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
      if (!fl) {
        bin = fs.readFileSync('HOLO/PIPSTREAM/PIPDEC.BIN');
        // Needs room in flash and a 4-byte aligned copy (the code's
        // constants are placed for that); otherwise run from RAM. Room is
        // made at launch (see room()), not here: that takes a second or
        // more, and the PC only waits 5 s for READY.
        fl = -1;
        if (St.getFree() > bin.length + 256 && St.write('pipstream.dec', bin)) {
          a = E.getAddressOf(St.read('pipstream.dec')!, true);
          if (a && !(a & 3)) fl = a + 1;
        }
        // Not held in RAM while streaming.
        bin = '';
      }
      dec = (
        fl > 0
          ? E.nativeCall(fl, 'int(int,int,int)')
          : E.nativeCall(
              1,
              'int(int,int,int)',
              fs.readFileSync('HOLO/PIPSTREAM/PIPDEC.BIN'),
            )
      ) as PipDecoder;
      // Colour starts black until the PC sends its palette.
      if (!c.B || c.B == 2) palette();
      if (pk) P[0] = E.getAddressOf(pk, true) + 2;
      P[2] = E.getAddressOf(pal, true);
      // Units per row: bytes, or RGB565 pixels for full colour.
      P[3] = c.B == 16 ? c.W : c.W / 4;
      P[4] = c.H;
      P[5] = c.X;
      P[6] = c.Y;
      // Turbo session length (ms): longer loses less time between sessions.
      P[11] = c.L ? E.clip(c.L, 100, 900) : 300;
      // Pause timing (see turbo()): nothing measured yet.
      P[7] = P[8] = 0;
      te = 0;
      P[13] = c.B || 2;
    }
    h.clear();
    calm();
    h.flip();
    Pip.lastFlip = getTime() + 1e6;
    if (!dec) pk = undefined;
    // Where the decoder runs (the PC logs it), then NODEC saying why (no
    // file, or a table that is not flat) or READY.
    if (dec) USB.print(fl > 0 ? 'DEC FLASH\r\n' : 'DEC RAM\r\n');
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

  // At launch, before the PC connects: if erased files have left Storage too
  // full for the decoder, gives their room back.
  function room(): void {
    const b = fs.statSync('HOLO/PIPSTREAM/PIPDEC.BIN');
    to = undefined;
    try {
      if (b && St.getFree() <= b.size + 256) tidy();
    } catch (e) {
      console.log('PipStream: Storage not tidied: ' + e);
    }
    // tidy() leaves its copy in the screen buffer.
    status('WAITING FOR PC');
  }

  // Claims both wheels so the OS does not react while streaming.
  function onKnob(): void {}

  Pip.blitOptions.noScanEffect = 1;
  Pip.blitOptions.idleFilter = [0];
  Pip.onExclusive('knob1', onKnob);
  Pip.onExclusive('knob2', onKnob);
  status('WAITING FOR PC');
  to = setTimeout(room, 0);

  return {
    id: 'pipstream',
    notDefault: true,
    fullscreen: true,
    cfg: cfg,
    b: band,
    e: endFrame,
    d: draw,
    tb: true,
    co: true,
    rq: true,
    vq: true,
    stop: stopStream,
    remove: function (): void {
      if (tt) clearTimeout(tt);
      if (to) clearTimeout(to);
      dec = undefined;
      if (g) Pip.lastFlip = 0;
      Pip.removeListener('knob1', onKnob);
      Pip.removeListener('knob2', onKnob);
      if (sc === void 0) delete Pip.blitOptions.noScanEffect;
      else Pip.blitOptions.noScanEffect = sc;
      if (sf === void 0) delete Pip.blitOptions.idleFilter;
      else Pip.blitOptions.idleFilter = sf;
      // Takes the decoder's copy out of internal flash and gives its room
      // back. Nothing is erased if there is no copy (nothing was streamed).
      // An error here would make the OS restart, so none gets out.
      try {
        if (St.read('pipstream.dec')) {
          St.erase('pipstream.dec');
          tidy();
        }
      } catch (e) {
        console.log('PipStream: Storage not tidied: ' + e);
      }
      // Last, as tidy() leaves its copy in the screen buffer.
      h.clear();
    },
  };
});
