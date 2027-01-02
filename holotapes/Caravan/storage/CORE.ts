import type {
  CaravanNative,
  CaravanScene,
  CaravanSceneArg,
  CaravanSceneFactory,
} from './TYPES';

/*
 * CARAVAN core. APP.JS runs this file in its own scope, so the names below are
 * shared with the scenes (MENU, GAME, TUT, VOL, APPLY and RES). It owns the
 * screen (colour or the Pip-Boy's own), the wheels, the scene loader and the
 * saved settings. Everything else is a scene that is read from the card only
 * while it is on screen.
 *
 * The picture is 480 x 320 with 4 shades: 0 background, 1 dim green, 2 bright
 * green, 3 orange. Text and cards are 3 (orange); frames, panels and bars are
 * 1 and 2 (green). CNAT.BIN writes those 4 shades to the LCD as true colours.
 * Without it the Pip-Boy's own screen shows the same picture in the Pip-Boy's
 * one colour and the game plays exactly the same.
 */
// the launcher's names (APP.JS runs this file in its scope)
declare const D: string;
declare let RM: (() => void) | 0;
// shared state
let S: CaravanScene | 0 = 0, // the scene on screen: { k(direction, wheel), rm() }
  LT = 0, // the scene-load timer
  X: CaravanSceneFactory | 0 = 0, // the scene's function while it is being started
  FN: CaravanNative | 0 = 0, // the native screen function, or 0
  NP: Int32Array = 0 as never, // its parameter block
  NW = '', // why the colour is off ('' when it is on)
  HOLD = 0, // the timer that keeps the OS from drawing over the colour screen
  IDLE = -1, // the Pip-Boy idle timeout that was set before the game
  GONE = 0, // 1 after unhook()
  ante = 50, // the bet
  funds = 500, // your bottle caps
  oppFunds = 500, // the opponent's
  opp = '', // the opponent's name
  lastWin = 0; // 1 when the last match was won (for the menu)
// suit and star pictures: S spade, H heart, D diamond, C club, K star; small 11x11 (GS) and large 21x21 (GL)
const GS: string[] = [
    '\x0b\x0b\x81\x00\x04\x01\xc0\x7c\x1f\xc7\xfd\xff\xff\xff\xff\x7f\xc1\xc0\x7c\x00',
    '\x0b\x0b\x81\x00\x7b\xdf\xff\xff\xff\xff\xfe\xff\x8f\xe0\xf8\x1f\x01\xc0\x10\x00',
    '\x0b\x0b\x81\x00\x04\x01\xc0\x7c\x1f\xc7\xfd\xff\xdf\xf1\xfc\x1f\x01\xc0\x10\x00',
    '\x0b\x0b\x81\x00\x0e\x03\xe0\x7c\x0f\x87\xfd\xff\xff\xff\xff\x7f\xc1\xc0\x38\x00',
    '\x0b\x0b\x81\x00\x00\x00\x80\x10\x07\x0f\xfe\x7f\x07\xc0\xf8\x1f\x06\x30\x82\x00',
  ],
  GL: string[] = [
    '\x15\x15\x81\x00\x00\x20\x00\x03\x80\x00\x3e\x00\x03\xf8\x00\x3f\xe0\x03\xff\x80\x3f\xfe\x03\xff\xf8\x3f\xff\xe3\xff\xff\xbf\xff\xff\xff\xff\xff\xff\xff\xff\xff\xfd\xff\xff\xcf\xff\xfe\x1f\xff\xc0\x07\xc0\x00\x7f\x00\x03\xf8\x00\x3f\xe0\x00',
    '\x15\x15\x81\x00\x1f\x07\xc1\xfe\xff\x1f\xff\xfd\xff\xff\xff\xff\xff\xff\xff\xff\xff\xff\xff\xff\xff\xff\xff\xfb\xff\xff\x8f\xff\xf8\x3f\xff\x80\xff\xf8\x03\xff\x80\x1f\xfc\x00\x7f\xc0\x01\xfc\x00\x07\xc0\x00\x1c\x00\x00\xe0\x00\x02\x00\x00',
    '\x15\x15\x81\x00\x00\x20\x00\x03\x80\x00\x3e\x00\x03\xf8\x00\x3f\xe0\x03\xff\x80\x3f\xfe\x03\xff\xf8\x3f\xff\xe3\xff\xff\xbf\xff\xfe\xff\xff\xe3\xff\xfe\x0f\xff\xe0\x3f\xfe\x00\xff\xe0\x03\xfe\x00\x0f\xe0\x00\x3e\x00\x00\xe0\x00\x02\x00\x00',
    '\x15\x15\x81\x00\x00\xf8\x00\x0f\xe0\x00\xff\x80\x07\xfc\x00\x7f\xf0\x03\xff\x80\x0f\xf8\x01\xff\xf0\x3f\xff\xe3\xff\xff\xbf\xff\xff\xff\xff\xff\xff\xff\xff\xff\xff\xff\xff\xef\xff\xfe\x3f\xff\xe0\x67\xcc\x00\x3e\x00\x01\xf0\x00\x1f\xc0\x00',
    '\x15\x15\x81\x00\x00\x00\x00\x01\x00\x00\x08\x00\x00\xe0\x00\x07\x00\x00\x7c\x00\x03\xe0\x00\x3f\x80\x7f\xff\xf1\xff\xff\x07\xff\xf0\x1f\xff\x00\x7f\xf0\x01\xff\x00\x0f\xf8\x00\xff\xe0\x07\xff\x00\x3c\x78\x01\xc1\xc0\x18\x03\x00\x80\x08\x00',
  ];
const RT = [
    '',
    'A',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    '10',
    'J',
    'Q',
    'K',
    'JK',
  ],
  NAMES =
    'Cliff Briscoe|Dale Barton|Amb. Dennis Crocker|Isaac|Private Jake Erwin|Johnson Nash|Jules|Keith|Lacey|Little Buster|Quartermaster Mayes|No-bark Noonan|Ringo|Jed Masterson'.split(
      '|',
    );

// ---------------------------------------------------------------- drawing
// text: f is the Monofonto size (16 or 23), c the shade (2 orange on black, 0 black on a green or orange fill), a the alignment (-1 left, 0 centre, 1 right);
// y is the middle of the line, b the shade behind the text (0 black, 2 on an orange fill, 3 on a green fill).
// The fonts are smooth: the soft edge of every letter is blended between c and b (orange on black: shade 1, a dim orange).
// The font drawing blends with the background colour of the graphics and not with what is already on the screen, so it is set here
// (and back to black afterwards, because clear() fills with it).
// Black on green would get an orange edge (the blend runs through shades 2 and 1), so that text is made crisp afterwards: sharp()
function tx(
  s: string | number,
  x: number,
  y: number,
  f: number,
  c: number,
  a: number,
  b?: number,
): void {
  s = '' + s;
  if (!s) return;
  h.setFont('Monofonto' + f)
    .setColor(c)
    .setBgColor(b || 0)
    .setFontAlign(a, 0)
    .drawString(s, x, y);
  h.setBgColor(0);
  if (b === 3) {
    const w = s.length * (f === 16 ? 8 : 12),
      r = f === 16 ? 10 : 14,
      l = a < 0 ? x : a ? x - w : x - (w >> 1);
    sharp(l, y - r, l + w, y + r);
  }
}
// makes the soft edge of black text on a green fill crisp: in the rectangle shades 0 and 1 become black, 2 and 3 green (the screen routine does it)
function sharp(x1: number, y1: number, x2: number, y2: number): void {
  if (FN && !GONE) {
    const a = E.getAddressOf(NP, true),
      b = E.getAddressOf(h.buffer, true);
    if (a && b) {
      NP[0] = b;
      NP[11] = x1;
      NP[12] = y1;
      NP[13] = x2;
      NP[14] = y2;
      NP[15] = 0xf0;
      FN(2, a, 0);
    }
  }
}
// a 2 pixel frame
function bx(x1: number, y1: number, x2: number, y2: number, c: number): void {
  h.setColor(c)
    .drawRect(x1, y1, x2, y2)
    .drawRect(x1 + 1, y1 + 1, x2 - 1, y2 - 1);
}
// a filled box
function fb(x1: number, y1: number, x2: number, y2: number, c: number): void {
  h.setColor(c).fillRect(x1, y1, x2, y2);
}
// a thin frame in the text colour (the mark of the selected row; no fill, so the text keeps its normal colour)
function hx(x1: number, y1: number, x2: number, y2: number): void {
  h.setColor(2).drawRect(x1, y1, x2, y2);
}
// a 2 pixel line across (the same on the even and the odd rows of the LCD)
function rl(x1: number, x2: number, y: number, c: number): void {
  fb(x1, y, x2, y + 1, c);
}
// a screen title: Caravan's name on the left, a note on the right, a green rule under it
function hd(title: string, note?: string): void {
  h.clear();
  tx(title, 40, 24, 23, 2, -1);
  if (note) tx(note, 440, 24, 16, 2, 1);
  rl(40, 440, 40, 3);
}

// a menu row: orange text on black; the row on the cursor gets a thin frame and an arrow in the text colour
// y is the middle of the row, x the start of the text (default 60), r the right end of the bar (default 440)
function mr(
  t: string,
  y: number,
  sel: number | boolean,
  x?: number,
  r?: number,
): void {
  r = r || 440;
  if (sel) {
    hx(40, y - 13, r, y + 12);
    for (let i = 0; i < 6; i++) fb(48 + i, y - 6 + i, 48 + i, y + 5 - i, 2);
  }
  tx(t, x || 60, y, 16, 2, -1);
}

// a card of the hand, 70 x 74, with an orange edge; inv: the card on the cursor (a solid green face, black text and picture)
function card(c: number, x: number, y: number, inv: number | boolean): void {
  const r = c & 15,
    f = inv ? 0 : 2,
    b = inv ? 3 : 0;
  fb(x, y, x + 69, y + 73, b);
  if (r === 14) {
    tx('JOKER', x + 35, y + 14, 16, f, 0, b);
  } else {
    tx(RT[r], x + 9, y + 15, 23, f, -1, b);
    tx(RT[r], x + 62, y + 63, 16, f, 1, b);
  }
  bx(x, y, x + 69, y + 73, 2); // the edge goes on last: the crisp-edge step above would turn an orange edge green
  h.setColor(f).drawImage(r === 14 ? GL[4] : GL[(c >> 4) & 3], x + 25, y + 36);
}
// sends the picture to the screen
function fl(): void {
  if (FN && !GONE) {
    const a = E.getAddressOf(NP, true),
      b = E.getAddressOf(h.buffer, true);
    if (a && b) {
      NP[0] = b;
      NP[7] = a + 64;
      FN(1, a, 0);
      return;
    }
  }
  h.flip();
  Pip.lastFlip = getTime();
}
function pick(not?: string): string {
  let i = (Date.now() >>> 0) % NAMES.length;
  if (NAMES[i] === not) i = (i + 1) % NAMES.length;
  return NAMES[i];
}
opp = pick();

// ---------------------------------------------------------------- settings (VOLUME_SOUND.CFG, 11 characters)
// 0 card on, 1 card level, 2 discard on, 3 discard level, 4 caps on, 5 caps level, 6 music on, 7 music level,
// 8 music level written into the WAV, 9 win sound on, 10 win sound level
function cfgGet(): number[] {
  const a = [1, 15, 1, 15, 1, 15, 1, 15, 15, 1, 15];
  let s = '',
    v: number;
  try {
    s = fs.readFileSync(D + 'VOLUME_SOUND.CFG') || '';
  } catch (e) {}
  for (let i = 0; i < 11 && i < s.length; i++) {
    v = parseInt(s[i], 16);
    if (v === v)
      a[i] =
        i === 0 || i === 2 || i === 4 || i === 6 || i === 9 ? (v ? 1 : 0) : v;
  }
  if (a[8] < 1) a[8] = 15;
  return a;
}
function cfgSet(a: number[]): void {
  let s = '';
  for (let i = 0; i < 11; i++) s += '0123456789ABCDEF'[a[i] & 15];
  try {
    fs.writeFileSync(D + 'VOLUME_SOUND.CFG', s);
  } catch (e) {}
}

// ---------------------------------------------------------------- the colour screen
// copies a file of the card into the flash Storage when it is not there yet (or is not the same) and returns the flash copy
function stor(name: string, file: string, size: number): string {
  const st = require('Storage'),
    f = E.openFile(D + file, 'r');
  try {
    let ok: number | boolean | string | undefined = 0,
      r: number,
      t: string | undefined;
    for (let i = 0; i < 2 && !ok; i++) {
      t = st.read(name);
      ok = t && t.length === size;
      f.seek(0);
      for (r = 0; ok && r < size; r += 240)
        if (st.read(name, r, 240) !== f.read(240)) ok = 0;
      if (!ok) {
        if (i) throw 'the write to Storage failed';
        // no compacting here: that moves the files of other apps. The colour routine then runs from memory (see natInit)
        if (st.getFree() <= size + 256)
          throw 'no room in Storage: ' + st.getFree() + ' bytes free';
        f.seek(0);
        ok = 1;
        for (r = 0; ok && r < size; r += 240)
          ok = st.write(name, f.read(240) as string, r, size);
        if (!ok) {
          st.erase(name);
          throw 'the write to Storage failed';
        }
      }
    }
  } finally {
    f.close();
  }
  return st.read(name) as string;
}
// the colour table: 4 shades, each for the even rows and (a little darker, like the Pip-Boy's own screen) the odd rows
// 0 the dark background, 1 the dim colour of the text (the soft edge of the letters and quiet fills), 2 text and cards, 3 frames, lines, bars and the highlight.
// The Pip-Boy's mode decides who gets which colour: in Fallout: New Vegas mode the text and cards are orange and the rest of the screen is green,
// in Fallout 3 mode the text and cards are green and the rest of the screen is orange.
// The green is the Pip-Boy's own: the brightest shade of its green theme (#2EE637, the firmware's palette maths) a little dimmer (x 0.85)
function cols(): void {
  let nv = 0;
  try {
    nv = Pip.settings.nv;
  } catch (e) {}
  const z = nv
    ? [0x020c05, 0x7f4b0c, 0xff9410, 0x27c42f]
    : [0x020c05, 0x146218, 0x27c42f, 0xff9410];
  try {
    const t = String(fs.readFileSync(D + 'CUI.TXT'))
      .split(/\s+/)
      .map(function (e) {
        return e.replace('#', '');
      })
      .filter(function (e) {
        return e.length === 6 && /^[0-9a-fA-F]+$/.test(e);
      });
    if (t.length > 3) for (let i = 0; i < 4; i++) z[i] = parseInt(t[i], 16);
  } catch (e) {}
  for (let e = 0; e < 2; e++) {
    for (let r = 0; r < 4; r++) {
      const o = 4 * e + r,
        n = z[r],
        f = e ? 25 : 32;
      NP[16 + (o >> 1)] |=
        ((((((n >> 16) & 255) * f) >> 8) << 11) |
          (((((n >> 8) & 255) * f) >> 7) << 5) |
          (((n & 255) * f) >> 8)) <<
        (16 * (o & 1));
    }
  }
}
// starts it; returns '' or the reason why the colour is off
function natInit(): string {
  let why = '',
    tr: string | undefined,
    sz = 0;
  try {
    try {
      tr = fs.readFileSync(D + 'CNAT.TRY');
    } catch (e) {}
    try {
      sz = (fs.statSync(D + 'CNAT.BIN') as { size: number }).size;
    } catch (e) {}
    const b = h.buffer,
      a = b && E.getAddressOf(b, true);
    if (tr) return 'CNAT.TRY found (delete it)';
    if (sz < 100) return 'no CNAT.BIN';
    if (h.getBPP() !== 2 || h.getWidth() !== 480 || h.getHeight() !== 320 || !a)
      return 'the screen is not 480x320 at 2 bits';
    h.setPixel(0, 0, 1);
    const lsb = new Uint8Array(b)[0] === 1 ? 1 : 0;
    h.setPixel(0, 0, 0);
    NP = new Int32Array(20);
    NP.set([0, 480, 320, 0, 0, 120, 2, 0, 320, lsb, 3]);
    cols();
    let fn: CaravanNative = 0 as never,
      how = '';
    try {
      const c = stor('carnat', 'CNAT.BIN', sz),
        ad = E.getAddressOf(c, true);
      if (!ad || ad & 3) throw 'no address';
      fn = E.nativeCall(ad + 1, 'int(int,int,int)');
      how = 'flash';
    } catch (e) {
      how = 'memory (' + e + ')';
      fn = E.nativeCall(1, 'int(int,int,int)', fs.readFileSync(D + 'CNAT.BIN'));
    }
    const pa = E.getAddressOf(NP, true);
    if (fn(0, pa, 0) !== 0x5a4e4154) throw 'CNAT.BIN did not answer';
    fs.writeFileSync(D + 'CNAT.TRY', '1');
    NP[0] = E.getAddressOf(h.buffer, true);
    NP[7] = pa + 64;
    h.clear();
    if (fn(1, pa, 0) < 0) throw 'wrong CNAT.BIN';
    fs.unlink(D + 'CNAT.TRY');
    FN = fn;
    HOLD = setInterval(function () {
      Pip.lastFlip = getTime() + 1e6;
    }, 50);
    Pip.lastFlip = getTime() + 1e6;
    why = '';
  } catch (e) {
    why = String(e);
    FN = 0;
    try {
      fs.unlink(D + 'CNAT.TRY');
    } catch (x) {}
  }
  return why;
}

// ---------------------------------------------------------------- wheels
function k1(d: number): void {
  if (S && S.k) S.k(d, 1);
}
function k2(d: number): void {
  if (d && S && S.k) S.k(d, 2);
}
function hook(): void {
  Pip.onExclusive('knob1', k1);
  Pip.onExclusive('knob2', k2);
}
function unhook(): void {
  Pip.removeListener('knob1', k1);
  Pip.removeListener('knob2', k2);
}

// ---------------------------------------------------------------- scenes
// ld('MENU.JS', argument): the old scene is removed and collected, then the new one is read from the card and started
// loads a scene: the old one is removed first, then the new one's file is read and built in run(), which is a top-level function
// so that what the new scene remembers is only the names of CORE.JS (the old scene and the file text are not kept alive)
function ld(file: string, arg?: CaravanSceneArg): void {
  if (LT) clearTimeout(LT);
  const o = S;
  S = 0;
  LT = setTimeout(function () {
    try {
      o && o.rm && o.rm();
    } catch (e) {}
    process.memory(true);
    LT = setTimeout(go, 8, file, arg);
  }, 1);
}
function go(file: string, arg?: CaravanSceneArg): void {
  LT = 0;
  if (GONE) return;
  try {
    S = run(file, arg);
  } catch (e) {
    bad(file, e);
  }
}
function run(file: string, arg?: CaravanSceneArg): CaravanScene {
  X = eval(fs.readFileSync(D + file)); // the text is only a temporary: it is gone when eval returns
  if (typeof X !== 'function') throw 'not a scene file';
  process.memory(true);
  try {
    return X(arg);
  } finally {
    X = 0;
  }
}
function bad(file: string, e: string): void {
  S = {
    k: function (d) {
      if (!d) bye();
    },
    rm: function () {},
  };
  hd('CARAVAN', 'ERROR');
  tx(file, 40, 70, 16, 2, -1);
  const m = h.wrapString(String(e), 420);
  for (let i = 0; i < m.length && i < 6; i++)
    tx(m[i], 40, 100 + i * 22, 16, 2, -1);
  tx('Press the left wheel to leave', 240, 290, 16, 2, 0);
  fl();
}
// leaves the game (the launcher's remove() then runs unhook())
function bye(): void {
  setTimeout(
    new Function('Pip.changeMenu&&Pip.changeMenu()') as () => void,
    30,
  );
}

// ---------------------------------------------------------------- the game's end: the launcher calls this
function stop(): void {
  if (GONE) return;
  GONE = 1;
  if (LT) clearTimeout(LT);
  LT = 0;
  if (HOLD) clearInterval(HOLD);
  HOLD = 0;
  try {
    S && S.rm && S.rm();
  } catch (e) {}
  S = 0;
  unhook();
  try {
    Pip.audioStop();
  } catch (e) {}
  if (IDLE >= 0 && Pip.settings) {
    Pip.settings.idleTimeout = IDLE;
    if (!Pip.sleeping && Pip.kickIdleTimer)
      try {
        Pip.kickIdleTimer();
      } catch (e) {}
  }
  FN = 0;
  h.setClipRect(0, 0, 479, 319);
  // erased files keep taking room in the flash Storage until it is compacted: do it now, while the game's memory is free again
  try {
    const st = require('Storage'),
      t = st.getStats && st.getStats();
    if (t && t.trashBytes > 0) {
      process.memory(true);
      h.clear();
      h.setColor(2)
        .setFont('Monofonto16')
        .setFontAlign(0, 0)
        .drawString('Cleaning up memory...', 240, 160);
      Pip.lastFlip = 0;
      h.flip();
      st.compact();
    }
  } catch (e) {}
  h.clear();
  Pip.lastFlip = 0;
  h.flip();
}
RM = stop;

// ---------------------------------------------------------------- start
(function () {
  // the Pip-Boy must not go to sleep while a static screen is open
  if (Pip.settings) {
    IDLE = Pip.settings.idleTimeout || 0;
    Pip.settings.idleTimeout = 0;
    if (Pip.timers && Pip.timers.idle) {
      clearTimeout(Pip.timers.idle);
      delete Pip.timers.idle;
    }
  }
  NW = natInit();
  hook();
  ld('MENU.JS');
})();
