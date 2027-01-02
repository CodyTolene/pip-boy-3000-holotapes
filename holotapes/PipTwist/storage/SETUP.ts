// Done once, as the game opens. Nothing here is kept: each part runs and is gone.
land();
pop.fill(9);
// The sound setting from last time.
(function (): void {
  try {
    if (!fs.statSync(C.VOLUME)) return;
    const s = fs.readFileSync(C.VOLUME) as string;
    const n = parseInt(s.charAt(1), 16);
    const u = parseInt(s.charAt(2), 16);
    on = s.charAt(0) !== '0';
    if (n >= 0) level = n;
    if (u >= 0) clicks = u;
  } catch (e) {
    // Unreadable: keep the setting as it is.
  }
})();
h.setClipRect(0, 0, 479, 319);
// Turns true colour on if this Pip-Boy can do it, or says why not ('' if it
// is on, or COLOR.BIN was taken off the card to play in green). COLOR.TRY is
// on the card only while the code is being tried, so if it is still there the
// last try stopped the Pip-Boy.
scene();
problem = (function (): string {
  const tint: number =
    (Pip.settings && Pip.settings.theme) ||
    (Pip.settings && Pip.settings.nv ? 0xff9608 : 0x12ff1e);
  // The background and three shades, then the same a little darker for every
  // other row.
  const K = [24, 77, 159, 255, 18, 60, 124, 199];
  let i = 0;
  try {
    if (!fs.statSync(C.CODE)) return '';
    if (fs.statSync(C.TRY)) return 'DELETE COLOR.TRY';
    if (h.getBPP() !== 2 || h.getWidth() !== 480 || h.getHeight() !== 320) {
      return 'OTHER SCREEN';
    }
    if (!E.getAddressOf(h.buffer, true) || !E.getAddressOf(list, true)) {
      return 'LOW MEMORY';
    }
    if (!fs.statSync(MODE.ART + '.COL')) return 'MISSING CAPS.COL';
    // Which end of a byte holds the first pixel.
    h.setPixel(0, 0, 1);
    list[1] = new Uint8Array(h.buffer)[0] === 1 ? 1 : 0;
    h.setPixel(0, 0, 0);
    for (i = 0; i < 8; i++) {
      list[4 + (i >> 1)] |=
        ((((((tint >> 16) & 255) * K[i]) >> 11) << 11) |
          (((((tint >> 8) & 255) * K[i]) >> 10) << 5) |
          (((tint & 255) * K[i]) >> 11)) <<
        (16 * (i & 1));
    }
    if (!fs.statSync(MODE.PACK)) return 'MISSING BOTTLE.BIN';
    // The cap's block, the biggest piece, is taken first.
    tin = block(C.PIC);
    packed = block(MODE.PACK_BYTES);
    if (!tin || !packed) return 'LOW MEMORY';
    if (!fill(packed, MODE.PACK)) return 'BAD BOTTLE.BIN';
    fs.writeFileSync(C.TRY, '1');
    const f = E.nativeCall(
      1,
      'int(int,int,int)',
      E.toString(fs.readFileSync(C.CODE)),
    );
    if (f(0, 0, 0) === 0x43415053) {
      colour = f;
      return '';
    }
    fs.unlink(C.TRY);
  } catch (e) {
    try {
      fs.unlink(C.TRY);
    } catch (e2) {}
  }
  return 'CODE DID NOT RUN';
})();
if (colour) {
  Pip.lastFlip = getTime() + 1e6;
  // Unpack the bottle and read a cap once while COLOR.TRY still guards the code.
  drawBottle();
  problem = loadCap() || problem;
}
// The main menu shows no bottle. With room to spare, the bottle screen is made
// ready now all the same, so the first game starts at once.
if (colour && roomy()) pictures();
else dropScene();
last = getTime();
menu();
title();
if (colour) {
  // The first screen has gone out: the code is good on this Pip-Boy.
  wasOff = Pip.blitOptions && Pip.blitOptions.disable;
  show(true);
  fs.unlink(C.TRY);
}
