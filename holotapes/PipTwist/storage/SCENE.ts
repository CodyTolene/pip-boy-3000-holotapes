// The bottle screen: its pictures and how they are drawn. It is read in when the
// bottle is shown and let go in a menu, so each thing here is a value that is
// set, not a declaration.
// The bottle screen: the pictures it needs and everything drawn on it.
// Whether this is a color cap picture. The .COL files are far bigger than
// the four shade ones.
tinted = function (pic: string | Uint8Array): boolean {
  return !!colour && pic.length > 4000;
};

// The cap, centred on x, y. u is how far through its flight it is (0 on the
// bottle); it fades from half way. In true colour it is only noted down here
// and drawn when the screen is sent.
drawCap = function (
  pic: string | Uint8Array,
  x: number,
  y: number,
  s: number,
  a: number,
  u: number,
): void {
  const n = list[2];
  let k = 28 + n * 8;
  let at = 0;
  if (u < 0.5) h.setColor(0).fillCircle(x, y, 48 * s);
  if (tinted(pic)) {
    at = E.getAddressOf(pic, true);
    if (!at || n > 3) return;
    list[k++] = Math.round(x);
    list[k++] = Math.round(y);
    list[k++] = Math.round((Math.cos(a) * 65536) / s);
    list[k++] = Math.round((Math.sin(a) * 65536) / s);
    list[k++] = Math.ceil(74 * s);
    list[k++] = u < 0.5 ? 32 : Math.round(64 * (1 - u));
    list[k++] = at + 32;
    list[k] = at;
    list[2] = n + 1;
    return;
  }
  // The screen's color: fade 1, 2 and 3 are dimmer and dimmer.
  k = u < 0.5 ? 0 : u < 0.65 ? 1 : u < 0.78 ? 2 : 3;
  pal[1] = k > 1 ? 0 : 1;
  pal[2] = k > 2 ? 0 : k ? 1 : 2;
  pal[3] = k > 1 ? 1 : k ? 2 : 3;
  art.buffer = pic as string;
  // Never turned by exactly 0 (a cap only turns left, so a is 0 or less):
  // any turn at all makes the Pip-Boy centre it there.
  h.drawImage(art, x, y, { rotate: a - 0.001, scale: s });
};

// A popped cap: it jumps up toward you, sails off the bottle spinning, and
// fades away as it goes.
drawFlyer = function (i: number): void {
  const t = air[i * 3];
  const u = t / C.FLY;
  const e = 1 - (1 - u) * (1 - u);
  const x = C.CX + air[i * 3 + 2] * e;
  const y = MODE.CY - air[i * 3 + 1] * e;
  const s = u < 0.3 ? 1 + 0.67 * u : 1.2 - (u - 0.3);
  const r = Math.ceil(52 * s);
  let j = 0;
  drawCap(capNow, x, y, s, -e * 14, u);
  // The colour code fades it smoothly; in green, dark lines eat the last of it.
  if (tinted(capNow) || u < 0.84) return;
  h.setColor(0);
  for (j = -r; j <= r; j += u < 0.92 ? 3 : 2) {
    h.fillRect(x - r, y + j, x + r, y + j);
  }
};

// The bottle from straight above, with fizz moving in the cola. The picture
// covers the middle, so only the strips round it need clearing.
drawBottle = function (): void {
  let i = 0;
  let a = 0;
  let r = 0;
  h.clearRect(176, 50, 465, C.BY - 1);
  h.clearRect(176, C.BY + 244, 465, 319);
  h.clearRect(176, C.BY, C.BX - 1, C.BY + 243);
  h.clearRect(C.BX + 264, C.BY, 465, C.BY + 243);
  if (colour && packed) {
    // Worked out each time, as tidying memory can move them.
    list[0] = E.getAddressOf(h.buffer, true);
    list[60] = E.getAddressOf(packed, true);
    list[61] = packed.length;
    colour(2, E.getAddressOf(list, true), 0);
  } else if (glass) {
    h.drawImage(glass, C.BX, C.BY);
  } else {
    // No room for the picture: a plain bottle stands in.
    h.clearRect(C.BX, C.BY, C.BX + 263, C.BY + 243);
    h.setColor(1).drawCircle(C.CX, MODE.CY, 110).drawCircle(C.CX, MODE.CY, 64);
  }
  h.setColor(2);
  for (i = 0; i < 9; i++) {
    a = i * 2.4;
    r = 78 + ((i * 3) % 7);
    h.drawCircle(
      C.CX + r * Math.cos(a),
      MODE.CY + r * Math.sin(a),
      1 + ((fizz * 3 + i * 0.7) % 3),
    );
  }
};

// The open top, once the cap is off: lip, threads and the dark inside with
// fizz spreading out.
drawMouth = function (): void {
  let i = 0;
  let r = 0;
  h.setColor(1).fillCircle(C.CX, MODE.CY, 46);
  h.setColor(2).drawCircle(C.CX, MODE.CY, 46).drawCircle(C.CX, MODE.CY, 45);
  h.setColor(0).drawCircle(C.CX, MODE.CY, 40);
  h.setColor(2).drawCircle(C.CX, MODE.CY, 36).drawCircle(C.CX, MODE.CY, 35);
  h.setColor(0).fillCircle(C.CX, MODE.CY, 32);
  h.setColor(2);
  for (i = 0; i < 7; i++) {
    r = (fizz * 50 + i * 9) % 27;
    h.drawCircle(
      C.CX + r * Math.cos(i * 1.9),
      MODE.CY + r * Math.sin(i * 1.9),
      1 + (i & 1),
    );
  }
};

// Foam splashing out all round just after a pop.
drawFoam = function (): void {
  let i = 0;
  let d = 0;
  h.setColor(since < 0.3 ? 3 : 2);
  for (i = 0; i < 14; i++) {
    d = 36 + since * (70 + ((i * 37) % 40));
    h.fillCircle(
      C.CX + Math.cos(i * 0.45) * d,
      MODE.CY + Math.sin(i * 0.45) * d,
      2 + (i & 1),
    );
  }
};

// Glitz and Fizz: a bright ring and four sparkles around the cap.
drawGlitz = function (r: number): void {
  let i = 0;
  let x = 0;
  let y = 0;
  let l = 0;
  h.setColor(3).drawCircle(C.CX, MODE.CY, r);
  for (i = 0; i < 4; i++) {
    x = C.CX + (i & 1 ? 58 : -58);
    y = MODE.CY + (i & 2 ? 58 : -58);
    l = 3 + (Math.floor(fizz * 5 + i) & 1) * 3;
    h.drawLine(x - l, y, x + l, y).drawLine(x, y - l, x, y + l);
  }
};

// The bottle screen, apart from the count and the note on the left. Only
// this side is cleared every frame.
drawStage = function (): void {
  let i = 0;
  let x = 0;
  let y = 0;
  let t = '';
  list[2] = 0;
  drawBottle();
  // The bottle stands open for a moment, then the next cap drops on. Each
  // notch lifts the cap, which from above makes it look a little bigger.
  if (since < 0.35) {
    drawMouth();
  } else {
    y = 1 + (lift * 0.12) / need() + Math.max(0, 0.5 - since);
    drawCap(capNow, C.CX, MODE.CY, y, ang, 0);
    if (up[4]) drawGlitz(57 * y);
  }
  if (since < 0.6) drawFoam();
  for (i = 0; i < C.FLYERS; i++) {
    if (air[i * 3] < C.FLY) drawFlyer(i);
  }
  h.setFontMonofonto16().setFontAlign(0, 0);
  for (i = 0; i < C.POPS; i++) {
    if (pop[i * 4 + 2] >= 9) continue;
    x = pop[i * 4];
    y = pop[i * 4 + 1];
    t = '+' + fmt(pop[i * 4 + 3]);
    h.setColor(0)
      .drawString(t, x - 1, y)
      .drawString(t, x + 1, y)
      .drawString(t, x, y - 1)
      .drawString(t, x, y + 1);
    h.setColor(pop[i * 4 + 2] > 0.55 ? 2 : 3).drawString(t, x, y);
  }
  // Notches turned so far, under the count: narrower when there are many.
  h.clearRect(24, 186, 176, 196);
  const n = need();
  const w = n > 9 ? 13 : 16;
  for (i = 0; i < n; i++) {
    x = C.LX - ((n * w) >> 1) + 3 + i * w;
    if (i + 1 <= turns + 0.001) h.setColor(3).fillRect(x, 186, x + w - 6, 196);
    else h.setColor(2).drawRect(x, 186, x + w - 6, 196);
  }
};

drawNote = function (): void {
  h.clearRect(30, 228, 176, 290);
  if (noteLvl > 0) {
    h.setColor(noteLvl)
      .setFontMonofonto14()
      .setFontAlign(0, 0)
      .drawString(noteA, C.LX, 240)
      .drawString(noteB, C.LX, 258);
  }
};

// Reads a file, from `from` on, into a block of memory that is already there,
// a little at a time, so no big new piece is needed. False if not all of the
// block could be filled.
fill = function (to: Uint8Array, file: string, from?: number): boolean {
  let at = 0;
  try {
    const f = E.openFile(file, 'r');
    if (from) f.skip(from);
    let s = f.read(Math.min(512, to.length));
    while (s && at + s.length <= to.length) {
      to.set(E.toUint8Array(s), at);
      at += s.length;
      s = at < to.length ? f.read(Math.min(512, to.length - at)) : undefined;
    }
    f.close();
  } catch (e) {
    return false;
  }
  return at === to.length;
};

// Loads this drink's cap picture: in its own colours, or in the screen's
// colour if not. A cap is never left blank. Returns why it is not in colour
// when it should have been, or ''.
loadCap = function (): string {
  capFor = drink;
  if (colour && tin && fill(tin, MODE.ART + '.COL', drink * C.PIC)) {
    capNow = tin;
    // Same place in memory, new picture: send the next screen whole.
    sent = -1;
    return '';
  }
  const f = E.openFile(MODE.ART + '.IMG', 'r');
  f.skip(drink * C.CARD + 4);
  capNow = f.read(C.CARD - 4) as string;
  f.close();
  return colour ? 'BAD ' + MODE.ART.slice(15) + '.COL' : '';
};

// Takes the cap and bottle pictures in, ready to draw the bottle screen.
pictures = function (): void {
  pictured = true;
  if (colour) {
    // The bottle's file is read straight into its block, so it is never held
    // twice. Blocks that are still here are used again.
    hold();
    if (packed && !fill(packed, MODE.PACK)) packed = undefined;
  } else if (!glass && process.memory(false).free > 1500) {
    // The whole picture is big: better a plain bottle than running out.
    glass = {
      width: 264,
      height: 244,
      bpp: 2,
      palette: new Uint16Array([0, 1, 2, 3]),
      buffer: fs.readFileSync(MODE.BOTTLE),
    };
  }
  problem = loadCap() || problem;
};

// The bottle screen's share of each frame.
tickScene = function (dt: number): void {
  'ram';
  let i = 0;
  // With no twisters the cap only moves while you turn it, then holds still.
  ang += (angTo - ang) * Math.min(1, 11 * dt);
  if (Math.abs(angTo - ang) < 0.02) ang = angTo;
  lift += (turns - lift) * Math.min(1, 11 * dt);
  if (Math.abs(turns - lift) < 0.05) lift = turns;
  fizz += dt;
  for (i = 0; i < C.FLYERS; i++) {
    if (air[i * 3] < C.FLY) air[i * 3] += dt;
  }

  for (i = 0; i < C.POPS; i++) {
    if (pop[i * 4 + 2] >= 9) continue;
    pop[i * 4 + 2] += dt;
    pop[i * 4 + 1] -= 22 * dt;
    if (pop[i * 4 + 2] > 0.9) pop[i * 4 + 2] = 9;
  }
  drawStage();

  if (noteT > 0) noteT -= dt;
  i = noteT <= 0 ? 0 : noteT > 2 ? 3 : noteT > 1 ? 2 : 1;
  if (i !== noteLvl) {
    noteLvl = i;
    drawNote();
  }
};
