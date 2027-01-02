/**
 * The game core: the screen, text, pictures, menus and the loaders for the
 * scenes. The launcher evals CORE, CORE2 and CORE3 in its own scope, in that
 * order, so they share names. The scenes in scene/ share them too.
 *
 * `Z`, `cur`, `M` and `BN` are set to undefined by `unhook()` in CORE3.
 */
'ram';
declare let ZT_TCPS: number | undefined;

/** Where the game's 400x300 screen starts on the Pip-Boy's screen: x. */
const OX = 40;
/** Where the game's 400x300 screen starts on the Pip-Boy's screen: y. */
const OY = 10;
/**
 * The game's screen: the drawing calls of `h`, moved by (`OX`, `OY`). Each
 * one but `flip` returns the screen, so calls chain.
 */
let G: ZionTrailCanvas = {
  /** Sets the drawing colour (0 to 3). */
  setColor(color: number): ZionTrailCanvas {
    'ram';
    h.setColor(color);
    return G;
  },
  /** Clears the game's screen. */
  clear(): ZionTrailCanvas {
    'ram';
    h.clearRect(OX, OY, OX + 399, OY + 299);
    return G;
  },
  /** Fills a rectangle, from its top left to its bottom right corner. */
  fillRect(x1: number, y1: number, x2: number, y2: number): ZionTrailCanvas {
    'ram';
    h.fillRect(x1 + OX, y1 + OY, x2 + OX, y2 + OY);
    return G;
  },
  /** Draws a rectangle outline, from its top left to its bottom right. */
  drawRect(x1: number, y1: number, x2: number, y2: number): ZionTrailCanvas {
    'ram';
    h.drawRect(x1 + OX, y1 + OY, x2 + OX, y2 + OY);
    return G;
  },
  /** Draws a line between two points. */
  drawLine(x1: number, y1: number, x2: number, y2: number): ZionTrailCanvas {
    'ram';
    h.drawLine(x1 + OX, y1 + OY, x2 + OX, y2 + OY);
    return G;
  },
  /**
   * Draws a picture with its top left corner at (left, top). A picture
   * without `lz` has its pixels in memory. One with `lz` is read from its
   * file and drawn a band of rows at a time.
   */
  drawImage(
    image: ZionTrailSprite,
    left: number,
    top: number,
  ): ZionTrailCanvas {
    'ram';
    if (image.lz === undefined)
      h.drawImage(image as GraphicsImageObject, left + OX, top + OY);
    else
      try {
        // A row is width / 4 bytes (2 bits a pixel). A band has to start on
        // a whole byte, so its height is a multiple of `rowStep`: 1 row when
        // the width divides by 4, 2 when it divides by 2, else 4. A band is
        // about 1600 pixels (400 bytes) at most.
        const width = image.width,
          rowStep = width & 3 ? (width & 1 ? 4 : 2) : 1,
          bandRows = Math.max(
            rowStep,
            ((1600 / width) | 0) - (((1600 / width) | 0) % rowStep),
          );
        const file = lzf(image.fn!);
        for (let row = 0; row < image.height; row += bandRows) {
          const rows = Math.min(bandRows, image.height - row);
          file.seek(image.lz + ((row * width) >> 2));
          const pixels = file.read((width * rows + 3) >> 2);
          if (!pixels || pixels.length < (width * rows + 3) >> 2) break;
          h.drawImage(
            {
              width: width,
              height: rows,
              bpp: 2,
              transparent: image.transparent,
              palette: PIC4,
              buffer: pixels,
            },
            left + OX,
            top + OY + row,
          );
        }
      } catch (error) {}
    return G;
  },
  /** Sends the screen to the LCD and notes the time for the OS. */
  flip(): void {
    'ram';
    h.flip();
    Pip.lastFlip = getTime();
  },
};
/** The file system module. */
// @ts-expect-error the game core declares its own fs, as the launcher does
const fs = require('fs');
/** The game's folder on the SD card. */
const DIR = 'HOLO/ZIONTRAIL/';
/**
 * Size in bytes of the compiled colour code (ZNAT.BIN); 0 when there is none
 * or the colour screen is not used.
 */
let NB: number;
/** The table of numbers the compiled colour code works on. */
let NT: Int32Array;
/** A note on where the colour code runs from (flash or memory), and why. */
let FM = '';
/** A note on what was done to the flash storage for the colour code. */
let FW = '';
try {
  NB = fs.statSync(DIR + 'ZNAT.BIN')!.size;
  if (NB > 100) NT = new Int32Array(833);
  else NB = 0;
} catch (error) {
  NB = 0;
}
/** The name of each character, by character number. */
const NM: Record<number, string> = {
  16: 'Eyebot',
  17: 'Dogmeat',
  18: 'BoS Outcast',
  19: 'Roxie',
  20: 'Calloway',
  21: 'Tilly Torque',
  22: 'Magpie',
};
/** The month names, three letters each. */
const MN = 'JanFebMarAprMayJunJulAugSepOctNovDec';
/** The number of days in each month. */
const MEL = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** The day of the year each start season begins on: the first of March to July. */
const S0 = [59, 90, 120, 151, 181];
/** How fast the cart is pulled by `brahmin` brahmin: 1 is full speed. */
const pull = (brahmin: number): number =>
  brahmin > 1 ? 1 : brahmin ? 0.8 : 0.6;
/** The paces: name, miles a day, health lost a day. */
const PC: Array<[string, number, number]> = [
  ['Steady', 20, 0],
  ['Hustle', 28, 1],
  ['Forced march', 36, 3],
];
/** The rations: name, food a mouth eats a day, health change a day. */
const RT: Array<[string, number, number]> = [
  ['Full', 2.1, 2],
  ['Half', 1.4, 0],
  ['Scraps', 0.7, -2],
];
/** The weather: name, and how much of the day's miles it leaves. */
const WX: Array<[string, number]> = [
  ['Clear', 1],
  ['Dust storm', 0.7],
  ['Rain', 0.8],
  ['Rad storm', 0.8],
];
/** Length of the trail, in miles. */
const LEN = 2e3;
/** The mile at which each of the six legs of the trail ends. */
const LB = [300, 700, 1200, 1600, 1900, 2e3];
/** The mile at which the Capital Wasteland ends; it has its own pictures. */
const CW = 300;
/** The road picture of each leg of the trail (RP_<number>). */
const RB = ['02', '06', '09', '13', '17', '23'];
/**
 * The stops, one a line: miles|name|kind|picture. The kinds are c the start,
 * s a sight, p the Pitt, r a river, w a waystation or town, x a crossroads,
 * f the gate of Zion and z the end.
 */
const STS =
  '0|Capital Wasteland|c|S01\n90|Allegheny Ridge|s|S03\n190|The Pitt|p|S04\n280|Ohio River|r|S05\n470|Midwest Waystation|w|S07\n680|Mississippi River|r|S08\n830|Missouri River|r|S10\n1000|Prairie Trading Post|w|S11\n1080|Crossroads|x|CROSSA\n1150|Dust Basin|s|S12\n1260|Front Range Waystation|w|S14\n1400|High Pass|s|S15\n1540|Continental Divide Camp|s|S16\n1650|Green River|r|S18\n1700|Crossroads|x|CROSSB\n1760|Salt Flats Waystation|w|S19\n1790|Provo Bay|s|S51\n1830|Nephi|w|S52\n1860|New Canaan Ruins|w|S20\n1925|La Verkin Ford|r|S21\n1965|Springdale Gate|f|S22\n2000|Zion Canyon|z|WIN\n';
/** Stop number `stopIndex` of `STS`, or undefined past the last one. */
const ST = (stopIndex: number): ZionTrailStop | undefined => {
  'ram';
  // Skip `stopIndex` lines.
  let lineStart = 0;
  while (stopIndex-- > 0 && lineStart < STS.length)
    lineStart = STS.indexOf('\n', lineStart) + 1;
  if (lineStart >= STS.length) return;
  const fields: Array<string | number> = STS.substring(
    lineStart,
    STS.indexOf('\n', lineStart),
  ).split('|');
  // The miles are a number.
  fields[0] = +fields[0];
  return fields as ZionTrailStop;
};
/** The number of the last stop, Zion Canyon. */
const ZI = 21;
/** The picture of a stop. */
const ap = (stop: ZionTrailStop): string => stop[3];
/** The game state, which is what is saved. */
let Z: ZionTrailState = undefined as never;
/** The screen the game is showing. */
let cur!: ZionTrailScreen;
/**
 * Set before a redraw in which only the menu's rows changed, so a heading
 * with a picture is not drawn again.
 */
let qk: number | undefined;
/** The time the screen was first drawn; a press just after it is ignored. */
let sc0 = 0;
/** 1 while a run is being played. */
let run = 0;
/** The timeout of the next step of the travel or the mini-game. */
let tk: number | undefined;
/** The interval that sends frames to the colour screen. */
let fl: number | undefined;
/** The time of the last left wheel event, to drop the ones too close to it. */
let lk = 0;
/** The time of the last top wheel event, to drop the ones too close to it. */
let lk2 = 0;
/** The timeout that leaves the game. */
let ex: number | undefined;
/** A random whole number from 0 to `count` - 1. */
const rnd = (count: number): number => Math.floor(Math.random() * count);
/** A random whole number from `lowest` to `highest`, both included. */
const rr = (lowest: number, highest: number): number =>
  lowest + rnd(highest - lowest + 1);
/** The names of the talks waiting to be played. */
const ZQ: string[] = [];
/** The variant shown last of each talk, by talk name, so it is not repeated. */
let ZL: Record<string, number> = {};
/** The enemies of the coming fight, for the talk before it; else 0. */
let ZEN = 0;
/**
 * Goes on with `target`: a scene function written as "scene:function", which
 * is loaded first, or a function. `args` are passed to it.
 */
const ZGO = (target: string | ZionTrailCall, args?: ZionTrailArg[]): void =>
  typeof target == 'string'
    ? ld(
        target.slice(0, target.indexOf(':')),
        target.slice(target.indexOf(':') + 1),
        args || [],
      )
    : target.apply(0, args || []);
/** Gives a function that loads scene `scene` and calls `functionName` on it. */
const zp =
  (scene: string, functionName: string, args?: ZionTrailArg[]): (() => void) =>
  (): void =>
    ld(scene, functionName, args);
/** Gives a function that goes on with `target`, as `ZGO` does. */
const zg =
  (target: string | ZionTrailCall, args?: ZionTrailArg[]): (() => void) =>
  (): void =>
    ZGO(target, args);
/**
 * Plays the talk `talkName`, then goes on with `next` (as `ZGO` does) and
 * `args`.
 */
function ZTK(talkName: string, next: string, args?: ZionTrailArg[]): void {
  'ram';
  ld('talk', 'zt', [talkName, next, args || []]);
}
/** `text` cut or filled with spaces to `width` characters (20 at most). */
const pd = (text: string, width: number): string =>
  (text + '                    ').slice(0, width);
/** The party indexes of the members who are alive. */
const live = (): number[] =>
  Z.q.map((character, member) => member).filter((member) => Z.h[member] > 0);
/** The rank of perk number `perk`, 0 when the party does not have it. */
const K = (perk: number): number => 0 | Z.pk[perk];
/** An amount of ammo found, with the bonus of perk 3 (a quarter a rank). */
const am = (amount: number): number => Math.round(amount * (1 + 0.25 * K(3)));
/** A number of caps found, with the bonus of perk 4 (a fifth a rank). */
const cf = (amount: number): number => Math.round(amount * (1 + 0.2 * K(4)));
/** The food `mouthCount` mouths eat in a day on the chosen ration. */
const ration = (mouthCount: number): number =>
  Math.round(mouthCount * RT[Z.rt][1]);
/** The mouths to feed: the Eyebot (16) eats nothing, Dogmeat (17) half. */
const mouths = (): number =>
  live().reduce(
    (total, member) =>
      total + (Z.q[member] == 16 ? 0 : Z.q[member] == 17 ? 0.5 : 1),
    0,
  );
/** The number of days `food` lasts the party. */
const fdays = (food: number): number =>
  Math.floor(food / Math.max(1, ration(mouths())));
/** The leg of the trail the party is on, 0 to 5. */
const leg = (): number => {
  'ram';
  for (let i = 0; i < 6; i++) if (Z.m < LB[i]) return i;
  return 5;
};
/** The date of a start season and day count: month (0 to 11) and day. */
function dt(date: ZionTrailDate): number[] {
  'ram';
  let dayOfYear = (S0[date.s] + date.d) % 365,
    month = 0;
  while (dayOfYear >= MEL[month]) dayOfYear -= MEL[month++];
  return [month, dayOfYear + 1];
}
/** The date of a start season and day count as text, like "Mar 12". */
const dts = (date: ZionTrailDate): string => {
  'ram';
  const monthAndDay = dt(date);
  return MN.substr(3 * monthAndDay[0], 3) + ' ' + monthAndDay[1];
};
/**
 * Draws text on the game's screen at (x, y), centred on y. `fontSize` is a
 * Monofonto size, `color` 0 to 3, and `align` -1 to start at x, 0 to centre
 * on it, 1 to end at it.
 */
function T(
  text: string,
  x: number,
  y: number,
  fontSize: number,
  color: number,
  align: number,
): void {
  'ram';
  h.setFont('Monofonto' + fontSize)
    .setColor(color)
    .setFontAlign(align, 0)
    .drawString(text, x + OX, y + OY);
}
/** The colour of the text of the selected row. */
const HT = 3;
/** Clears the screen and draws a title with a rule under it. */
// @ts-expect-error FlappyRoach's GLOBALS.d.ts also declares a global H
function H(title: string): void {
  'ram';
  G.clear();
  T(title, 200, 26, 23, 3, 0);
  G.setColor(2).drawLine(48, 44, 352, 44);
}
/** `text` as lines that fit the screen (304 pixels) at `fontSize`. */
function wl(text: string, fontSize: number): string[] {
  'ram';
  h.setFont('Monofonto' + fontSize);
  const wrapped: string[] = [];
  text
    .split('\n')
    .forEach((paragraph) =>
      h.wrapString(paragraph, 304).forEach((line) => wrapped.push(line)),
    );
  return wrapped;
}
/** The number of lines `text` takes at size 16. */
function lines(text: string): number {
  return wl(text, 16).length;
}
/**
 * How many characters the typed-out text gains every tenth of a second; 0
 * shows it at once. A global `ZT_TCPS` sets it, else it is 2.
 */
const TYP = typeof ZT_TCPS == 'number' ? ZT_TCPS : 2;
/** The interval that types the text out, while it runs. */
let tmr: number | void;
/**
 * Draws the part of a typed-out text that is shown. With `shownBefore`, the
 * number of characters that were already on the screen, only the lines that
 * gained characters are drawn.
 */
function ty(writer: ZionTrailTypewriter, shownBefore?: number): void {
  'ram';
  // The number of characters in the lines before this one.
  let lineStart = 0;
  writer.e.forEach((line) => {
    'ram';
    const length = line[0].length;
    if (
      writer.s > lineStart &&
      (shownBefore === undefined || shownBefore < lineStart + length)
    )
      T(
        line[0].slice(0, writer.s - lineStart).padEnd(length),
        line[1],
        line[2],
        line[3],
        line[4],
        line[5],
      );
    lineStart += length;
  });
}
/**
 * Draws the prompt line of a screen with typed-out text at row `y`: how to
 * skip while the text is typing, then `prompt` ("Press left wheel" when not
 * given). The row and the prompt are kept for when the typing ends.
 */
function twf(y: number, prompt?: string): void {
  'ram';
  const writer = cur.tw!;
  writer.y = y;
  writer.t = prompt || 'Press left wheel';
  if (writer.s >= writer.n) G.setColor(0).fillRect(0, y - 10, 399, y + 10);
  T(
    writer.s < writer.n ? 'Press left wheel to skip' : writer.t,
    200,
    y,
    16,
    2,
    0,
  );
}
/**
 * Shows the first `shown` characters of the screen's typed-out text. When
 * that is all of it, the typing stops and the prompt line is drawn again.
 * With `flip` the screen is sent to the LCD.
 */
function txs(shown: number, flip?: number): void {
  'ram';
  const writer = cur.tw!,
    shownBefore = writer.s;
  writer.s = Math.min(shown, writer.n);
  ty(writer, shownBefore);
  if (writer.s >= writer.n) {
    if (tmr) tmr = clearInterval(tmr);
    twf(writer.y!, writer.t);
  }
  if (flip) G.flip();
}
/**
 * The number of characters a typed-out text should show by now, at
 * `charsPerTick` characters every `tickMs` milliseconds.
 */
const tyk = (
  writer: ZionTrailTypewriter,
  charsPerTick: number,
  tickMs: number,
): number =>
  charsPerTick * Math.round((1e3 * (getTime() - writer.t0!)) / tickMs);
/**
 * Skips the typing: shows all of the screen's text when it is still typing.
 * Gives 1 when it did.
 */
function sk(): number | undefined {
  'ram';
  const writer = cur.tw;
  if (writer && writer.s < writer.n) {
    txs(writer.n, 1);
    return 1;
  }
}
/**
 * Draws the lines `textLines` as the screen's typed-out text. The first time
 * for the text `key` it starts the typing, or shows all of it with `instant`;
 * after that it draws what is shown so far.
 */
function twl(
  textLines: ZionTrailTextLine[],
  key: string,
  instant?: number,
): void {
  'ram';
  let writer = cur.tw!;
  if (!writer || writer.x !== key) {
    let total = 0;
    textLines.forEach((line) => (total += line[0].length));
    writer = cur.tw = {
      x: key,
      e: textLines,
      n: total,
      s: !instant && TYP > 0 ? 0 : total,
    };
    if (tmr) clearInterval(tmr);
    if (writer.s < total) {
      writer.t0 = getTime();
      tmr = setInterval(() => {
        'ram';
        // Stop when the screen has changed. The colour screen's `W` gives 1
        // when it is not ready for more text yet.
        if (cur && cur.tw === writer) {
          if (
            tyk(writer, TYP, 100) > writer.s &&
            !(
              (global as ZionTrailGlobal).ZN &&
              (global as ZionTrailGlobal).ZN.W &&
              (global as ZionTrailGlobal).ZN.W(writer)
            )
          )
            txs(tyk(writer, TYP, 100));
        } else if (tmr) tmr = clearInterval(tmr);
      }, 100);
    }
  }
  ty(writer);
}
/**
 * Draws `text` as the screen's typed-out text, wrapped, from row `y` down at
 * the left margin. `fontSize` 16 puts the lines 19 apart, any other 22. With
 * `instant` it is shown at once.
 */
function L(
  text: string,
  y: number,
  fontSize: number,
  color: number,
  instant?: number,
): void {
  'ram';
  twl(
    wl(text, fontSize).map((line, index): ZionTrailTextLine => [
      line,
      48,
      y + index * (fontSize == 16 ? 19 : 22),
      fontSize,
      color,
      -1,
    ]),
    text,
    instant,
  );
}
/** The pictures kept in memory while the mini-game runs, by name. */
let SP: Record<string, ZionTrailSprite> = {};
/** The name of the background picture `bk` draws. */
let BN: string = undefined as never;
/** The mini-game state, while the mini-game runs. */
let M: ZionTrailMini | undefined = undefined;
/** The buffers `rd` reads into, by length. */
const RDB: Record<number, Uint8Array> = {
  4: new Uint8Array(4),
  36: new Uint8Array(36),
};
/**
 * Reads `length` bytes (4 or 36) of a file into the buffer of that length
 * in `RDB` and gives the buffer. Bytes past the end of the file are 0.
 */
const rd = (file: ZionTrailFile, length: number): Uint8Array => {
  'ram';
  const text = file.read(length) || '',
    bytes = RDB[length];
  for (let i = 0; i < length; i++) bytes[i] = 0 | text.charCodeAt(i);
  return bytes;
};
/**
 * The names of the player's own pictures (the files in MYART), each between
 * spaces; filled in the first time a picture is opened.
 */
let LS: string | undefined;
/** 1 when the picture `op` opened last is the game's own, 0 the player's. */
let PK = 0;
/** The open files of the pictures drawn straight from the card, by name. */
let LZ: Record<string, ZionTrailFile> = {};
/** Why the colour screen is off, for the main menu; "" when it is on. */
let NW = '';
/**
 * Opens a 2bpp picture by name: the player's own from MYART when there is
 * one, else the game's from ART. `PK` is 1 when it is the game's own, which
 * has the colour data after the pixels. The caller closes the file.
 */
function op(name: string): ZionTrailFile {
  'ram';
  if (!LS) {
    LS = ' ';
    try {
      LS += (fs.readdir(DIR + 'MYART') || []).join(' ') + ' |';
    } catch (error) {}
  }
  PK = LS.indexOf(' ' + name + '.IMG ') < 0 ? 1 : 0;
  const file = E.openFile(
    DIR + (PK ? 'ART/' : 'MYART/') + name + '.IMG',
    'r',
  ) as ZionTrailFile;
  if (!file) throw 0;
  return file;
}
/**
 * The open file of a picture that is drawn straight from the card (`lz`).
 * At most four stay open; `lzc` closes them.
 */
function lzf(name: string): ZionTrailFile {
  'ram';
  if (LZ[name]) return LZ[name];
  if (Object.keys(LZ).length > 3) lzc();
  return (LZ[name] = op(name));
}
/** Closes the files `lzf` opened. */
function lzc(): void {
  'ram';
  for (const name in LZ)
    try {
      LZ[name].close();
    } catch (e) {}
  LZ = {};
}
/**
 * Draws the whole-scene picture `name` with its top left corner at (x, y).
 * The colour screen draws it when it can, and then the result is 1. Else it
 * is read from its file, which holds one or two parts that go side by side,
 * and drawn a band of rows at a time.
 */
function art(name: string, x: number, y: number): number | undefined {
  'ram';
  let file: ZionTrailFile | undefined;
  try {
    if (
      !M &&
      (global as ZionTrailGlobal).ZN &&
      (global as ZionTrailGlobal).ZN.B &&
      (global as ZionTrailGlobal).ZN.B(name, x, y)
    )
      return 1;
    file = op(name);
    const isGameArt = PK;
    let partX = x;
    for (let i = 0; i < 2; i++) {
      // Each part starts with three bytes: width, height and 2 (bits a
      // pixel). A band is about 500 bytes at most.
      const headerText = file.read(3) || '',
        header = [
          headerText.charCodeAt(0),
          headerText.charCodeAt(1),
          headerText.charCodeAt(2),
        ],
        rowBytes = header[0] >> 2,
        bandRows = Math.max(1, (500 / rowBytes) | 0);
      if (header[2] != 2) break;
      for (let row = 0; row < header[1]; row += bandRows) {
        const rows = Math.min(bandRows, header[1] - row),
          pixels = file.read(rowBytes * rows) || '';
        if (pixels.length < rowBytes * rows) break;
        G.drawImage(
          {
            width: header[0],
            height: rows,
            bpp: 2,
            palette: PIC4,
            buffer: pixels,
          },
          partX,
          y + row,
        );
      }
      partX += header[0];
    }
    // The game's own picture has colour data next, for the colour screen.
    if (
      isGameArt &&
      (global as ZionTrailGlobal).ZN &&
      (global as ZionTrailGlobal).ZN.s
    )
      (global as ZionTrailGlobal).ZN.s!(file, x, y);
  } catch (error) {}
  try {
    if (file) file.close();
  } catch (error) {}
}
/** The palette of a 2bpp picture: each pixel value is its own colour. */
const PIC4 = new Uint16Array([0, 1, 2, 3]);
/** An empty picture, given when a picture cannot be read. */
const NS: ZionTrailSprite = {
  width: 1,
  height: 1,
  bpp: 2,
  transparent: 1,
  palette: PIC4,
  buffer: '\0',
};
/** The 2bpp picture `name`, never the colour screen's own version of it. */
const spK = (name: string): ZionTrailSprite => sp(name, 1);
/**
 * Gives the picture `name`. Unless `plain` is set or the mini-game runs, the
 * colour screen's own header of it is given when there is one. Else the
 * picture is read from its file: into memory when it is small, or left in
 * the file to be drawn from there (`lz`) when it is one of the game's own
 * and large, or the mini-game runs. The mini-game keeps its pictures in `SP`.
 * A picture that cannot be read gives the empty picture `NS`.
 */
function sp(name: string, plain?: number): ZionTrailSprite {
  'ram';
  if (SP[name]) return SP[name];
  const colourPicture =
    !plain &&
    !M &&
    (global as ZionTrailGlobal).ZN &&
    (global as ZionTrailGlobal).ZN.S &&
    (global as ZionTrailGlobal).ZN.S(name);
  if (colourPicture) return colourPicture;
  let sprite = NS,
    file: ZionTrailFile | undefined;
  try {
    file = op(name);
    // The file starts with four bytes: width, height, 130 (2 bits a pixel,
    // with a transparent colour) and the transparent colour.
    const isGameArt = PK,
      header = rd(file, 4);
    if (header[2] == 130 && header[3] < 2) {
      const pixelBytes = (header[0] * header[1] + 3) >> 2;
      if ((M || pixelBytes > 700) && isGameArt)
        sprite = {
          width: header[0],
          height: header[1],
          bpp: 2,
          transparent: header[3],
          palette: PIC4,
          lz: 4,
          fn: name,
        };
      else {
        const pixels = file.read(pixelBytes);
        if (pixels && pixels.length >= pixelBytes)
          sprite = {
            width: header[0],
            height: header[1],
            bpp: 2,
            transparent: header[3],
            palette: PIC4,
            buffer: pixels,
          };
      }
      if (
        sprite !== NS &&
        isGameArt &&
        (global as ZionTrailGlobal).ZN &&
        (global as ZionTrailGlobal).ZN.d
      ) {
        // The colour data comes after the pixels: it starts with byte 255,
        // and its third and fourth bytes are its length, low byte first.
        file.seek(4 + pixelBytes);
        const colourHeader = file.read(4);
        if (colourHeader && colourHeader.charCodeAt(0) == 255) {
          file.seek(4 + pixelBytes);
          sprite.z = file.read(
            colourHeader.charCodeAt(2) + 256 * colourHeader.charCodeAt(3),
          );
        }
      }
    }
  } catch (error) {}
  try {
    if (file) file.close();
  } catch (error) {}
  return M ? (SP[name] = sprite) : sprite;
}
/** The start of the picture names of the companions, by character number. */
const PIC: Record<number, string> = {
  16: 'EYE_',
  17: 'DOG_',
  18: 'STL_',
  19: 'ROX_',
};
/** Draws the picture `name` centred on x, with its bottom edge at y. */
function sx(name: string, x: number, y: number): void {
  'ram';
  const sprite = sp(name);
  G.drawImage(sprite, x - (sprite.width >> 1), y - sprite.height);
}
/**
 * The start of the picture names of party member `member`: the leader's
 * (member 0) goes by the background chosen at the start.
 */
const pn = (member: number): string =>
  member ? PIC[Z.q[member]] : ['TRD_', 'MEC_', 'SCV_'][Z.bg];
/**
 * The pose to draw party member `member` in, given the pose asked for: the
 * attack pose "AC" becomes the fist pose "FT" when the member's weapon is
 * broken. Member 1 is never changed.
 */
const pq = (member: number, pose: string): string =>
  pose == 'AC' && member != 1 && Z.wp[member] && !Z.wp[member][2] ? 'FT' : pose;
/** The shadow pictures used so far, by size letter. */
const SHC: Record<string, ZionTrailSprite> = {};
/** Draws the shadow of size `size` (the picture SH_<size>) centred on (x, y - 1). */
function shd(size: string, x: number, y: number): void {
  'ram';
  const shadow = SHC[size] || (SHC[size] = sp('SH_' + size));
  G.drawImage(
    shadow,
    x - (shadow.width >> 1),
    y + (shadow.height >> 1) - 1 - shadow.height,
  );
}
/**
 * Draws a group of people or things. Each entry is the picture name, x, y
 * of its feet, shadow size and, when the shadow is not at its feet, the
 * shadow's y. The shadows go first, then the pictures from back to front.
 * The list is sorted in place.
 */
function grp(group: ZionTrailGroupItem[]): void {
  'ram';
  group.forEach((entry) => shd(entry[3], entry[1], entry[4] || entry[2]));
  group
    .sort((first, second) => first[2] - second[2])
    .forEach((entry) => sx(entry[0], entry[1], entry[2]));
}
/** Draws the background picture `BN`. */
const bk = (): number | undefined => art(BN, 28, 8);
/**
 * Makes the heading of a screen with a picture: the picture, `title` under
 * it and a rule. `picture` is a picture name, or a list of names that are
 * drawn side by side on the raid background.
 */
const ah = (picture: string | string[], title: string): ZionTrailHeading => {
  'ram';
  const heading: ZionTrailHeading = (): void => {
    'ram';
    G.clear();
    if (Array.isArray(picture)) {
      art('RAIDBG', 28, 8);
      // 96 pixels apart, centred on the middle of the screen.
      picture.forEach((name, index) =>
        sx(name, 200 + 96 * (index - (picture.length - 1) / 2), 152),
      );
    } else art(picture, 28, 8);
    T(title, 200, 174, 23, 3, 0);
    G.setColor(2).drawLine(48, 190, 352, 190);
  };
  // Marks the heading as one with a picture.
  heading.s = 1;
  return heading;
};
/**
 * Draws the screen the game is showing and sends it to the LCD. The first
 * time a screen is drawn the time is noted in `sc0`.
 */
function draw(): void {
  'ram';
  try {
    if (G && cur) {
      if (!cur.t0) {
        cur.t0 = 1;
        sc0 = getTime();
      }
      cur.d();
      G.flip();
    }
  } catch (error) {
    oops(error);
  }
}
/** The entries of the menu that is showing. */
const items = (): string[] =>
  typeof cur.it == 'function' ? cur.it() : cur.it!;
/**
 * `text` with `extra` after it when there is some and both fit on a line
 * (under 44 characters); else `text` alone.
 */
const more = (text: string, extra?: string): string =>
  extra && text.length + extra.length < 44 ? text + '   ' + extra : text;
/**
 * Draws the menu that is showing: the heading, the rows around the selected
 * one, a scroll bar when there are more rows than fit, the note and the
 * line at the bottom.
 */
function dMenu(): void {
  'ram';
  // After a turn of a wheel a heading with a picture is kept, and only the
  // part under it is cleared.
  if (qk && cur.hv && cur.hd && cur.hd.s)
    G.setColor(0).fillRect(0, 196, 399, 299);
  else {
    if (cur.hd) cur.hd();
    else (H as never as ZionTrailTitle)(cur.t!);
    cur.hv = 1;
  }
  qk = 0;
  const entries = items(),
    entryCount = entries.length,
    hasPicture = cur.hd && cur.hd.s,
    rowCount = cur.rw || (hasPicture ? 3 : 7),
    firstRowY = cur.y0 || (hasPicture ? 208 : 64),
    // The first entry shown: the selected one is kept on the fourth row at
    // most, while there are entries left to scroll.
    firstShown = E.clip(
      cur.c! - Math.min(3, rowCount - 1),
      0,
      Math.max(0, entryCount - rowCount),
    );
  for (let i = 0; i < rowCount && firstShown + i < entryCount; i++) {
    const rowY = firstRowY + 22 * i,
      isSelected = firstShown + i == cur.c;
    if (isSelected)
      Pip.shadeBox(
        40 + OX,
        rowY - 10 + OY,
        (cur.w || 360) + OX,
        rowY + 10 + OY,
      );
    T(entries[firstShown + i], 48, rowY, cur.fs || 18, isSelected ? HT : 3, -1);
  }
  const hiddenBelow = entryCount - firstShown - rowCount,
    lastRowY = firstRowY + 22 * (rowCount - 1);
  if (entryCount > rowCount) {
    // The scroll bar: a line with a block for the part that is shown.
    const trackHeight = lastRowY - firstRowY - 6,
      thumbY =
        firstRowY + 3 + Math.round((trackHeight * firstShown) / entryCount);
    G.setColor(2).drawLine(384, firstRowY + 3, 384, lastRowY - 3);
    G.setColor(3).fillRect(
      382,
      thumbY,
      386,
      thumbY + Math.max(6, Math.round((trackHeight * rowCount) / entryCount)),
    );
  }
  // An arrow at each end of the scroll bar where there are more entries.
  G.setColor(3);
  for (let step = 0; step < 7; step++) {
    if (firstShown > 0)
      G.fillRect(
        384 - step,
        firstRowY - 6 + step,
        384 + step,
        firstRowY - 6 + step,
      );
    if (hiddenBelow > 0)
      G.fillRect(
        384 - step,
        lastRowY + 6 - step,
        384 + step,
        lastRowY + 6 - step,
      );
  }
  const note = typeof cur.n == 'function' ? cur.n() : cur.n;
  if (note && !hasPicture) {
    h.setFont('Monofonto16');
    let noteY = 236;
    h.wrapString(note, 304).forEach((line) => {
      'ram';
      T(line, 48, noteY, 16, 2, -1);
      noteY += 19;
    });
  }
  // The bottom line: the screen's own, or under a picture the note with the
  // count of hidden entries, or what the wheels do.
  T(
    cur.h ||
      (hasPicture &&
        note &&
        more(
          note,
          entryCount > rowCount
            ? (firstShown > 0
                ? firstShown + ' above' + (hiddenBelow > 0 ? ', ' : '')
                : '') + (hiddenBelow > 0 ? hiddenBelow + ' below' : '')
            : '',
        )) ||
      (entryCount > rowCount
        ? (firstShown > 0
            ? firstShown + ' more above' + (hiddenBelow > 0 ? ', ' : '')
            : '') +
          (hiddenBelow > 0 ? hiddenBelow + ' more below' : '') +
          ': turn a wheel'
        : 'Turn a wheel   Press left wheel to pick'),
    200,
    276,
    16,
    2,
    0,
  );
}
/**
 * The left wheel on a menu: a turn moves the selection, going round at the
 * ends, and a press (0) picks the selected entry.
 */
function mA(direction: number): void {
  'ram';
  if (direction) {
    const entryCount = items().length;
    cur.c = (cur.c! + direction + entryCount) % entryCount;
    qk = 1;
    draw();
  } else cur.f!(cur.c!);
}
/**
 * The top wheel on a menu: the screen's own handler `k2` when it has one,
 * else the same as the left wheel.
 */
function mB(direction: number): void {
  'ram';
  if (cur.k2) {
    cur.k2(direction, cur.c!);
    qk = 1;
    draw();
  } else mA(direction);
}
/**
 * Shows a menu. `entries` is the list or a function that gives it, `onPick`
 * is called with the number of the entry picked, and `options` are more
 * fields for the screen (the note `n`, a heading `hd`, ...).
 */
function menu(
  title: string,
  entries: string[] | (() => string[]),
  onPick: (index: number) => void,
  options?: Partial<ZionTrailScreen>,
): void {
  'ram';
  cur = { t: title, it: entries, f: onPick, c: 0, d: dMenu, a: mA, b: mB };
  if (options)
    for (const field in options)
      (cur as ZionTrailBag)[field] = (options as ZionTrailBag)[field];
  draw();
}
/**
 * Shows a page of typed-out text; a press skips the typing, then calls
 * `onDone`. With `picture` (as for `ah`) and under five lines of text the
 * picture is the heading, else `title` is. `fontSize` 0 picks the size.
 */
function page(
  title: string,
  text: string,
  onDone: () => void,
  fontSize?: number,
  picture?: string | string[],
): void {
  'ram';
  cur = {
    d() {
      'ram';
      if (picture && lines(text) < 5) {
        ah(picture, title)();
        L(text, 203, fontSize || 16, 3);
      } else {
        (H as never as ZionTrailTitle)(title);
        L(text, 64, fontSize || (picture || lines(text) > 7 ? 16 : 18), 3);
      }
      twf(276);
    },
    a(direction) {
      'ram';
      if (!direction && !sk()) onDone();
    },
    b() {
      // no top wheel on this screen
    },
  };
  draw();
}
/**
 * Shows a page, as `page` does, for the story: when the leader is dead the
 * press goes to the end of the run instead of `onDone`.
 */
const pg = (
  title: string,
  text: string,
  onDone: () => void,
  picture?: string | string[],
): void =>
  page(
    title,
    text,
    () => (Z.h[0] <= 0 ? ld('end', 'over') : onDone()),
    0,
    picture,
  );
/** Starts the title music and shows the title picture; a press opens the main menu. */
function logo(): void {
  'ram';
  musicPlay(0);
  cur = {
    d() {
      'ram';
      G.clear();
      art('LOGO', 28, 14);
      T('Press left wheel', 200, 278, 16, 2, 0);
    },
    a(direction) {
      if (!direction) ld('start', 'mainMenu');
    },
    b() {
      // no top wheel on this screen
    },
  };
  draw();
}
