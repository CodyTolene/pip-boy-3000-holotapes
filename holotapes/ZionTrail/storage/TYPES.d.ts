/**
 * Type definitions for Zion Trail (`holotapes/ZionTrail/storage/*.ts`).
 *
 * A global declaration file: it is never built or installed. Every name starts
 * with `ZionTrail`.
 */

/** The heading drawer of a menu screen; `s` is set when it has a picture. */
interface ZionTrailHeading {
  (): void;
  s?: number;
}

/** One entry of a group of people or things drawn on a scene. */
type ZionTrailGroupItem = [string, number, number, string, number?];

/** The screen the game is showing: what the wheels and the redraw call. */
interface ZionTrailScreen {
  /** Draws the screen. */
  d: () => void;
  /** Left wheel: 0 for a press, 1 and -1 for a turn. */
  a: (dir: number) => void;
  /** Top wheel: 1 and -1 for a turn. */
  b: (dir: number) => void;
  /** Non-zero on screens that keep the OS menu click sound. */
  o?: number | boolean;
  /** Menu title. */
  t?: string;
  /** Menu entries, or a function that gives them. */
  it?: string[] | (() => string[]);
  /** Menu: called with the chosen entry on a press. */
  f?: (index: number) => void;
  /** Menu: the chosen entry. */
  c?: number;
  /** Menu: the note under the entries. */
  n?: string | (() => string);
  /** Menu: the line at the bottom. */
  h?: string;
  /** Menu: draws a heading instead of the title. */
  hd?: ZionTrailHeading;
  /** Menu: top wheel handler. */
  k2?: (dir: number, index: number) => void;
  /** Menu: the heading has been drawn. */
  hv?: number;
  /** Menu: rows shown. */
  rw?: number;
  /** Menu: y of the first row. */
  y0?: number;
  /** Menu: width of the highlight. */
  w?: number;
  /** Menu: font size. */
  fs?: number;
  /** Set when the screen has been drawn once. */
  t0?: number;
  /** The text that types itself out. */
  tw?: ZionTrailTypewriter;
}

/** The value of any one field of a screen. */
type ZionTrailField = ZionTrailScreen[keyof ZionTrailScreen];

/** A screen read and written by field name, to copy its fields in a loop. */
type ZionTrailBag = ZionTrailScreen & Record<string, ZionTrailField>;

/** A file opened for streaming, where `read` gives a string of bytes. */
interface ZionTrailFile extends EspruinoFile {
  read(length: number): string | undefined;
}

/** What the picture code needs from a file: only `read`. */
interface ZionTrailReader {
  read: (length: number) => string | Uint8Array | number | undefined;
}

/** Finds a picture or code entry in a pack index: its text, or 0. */
type ZionTrailIndexFn = (
  file: ZionTrailFile,
  name: string,
  limit: number,
  base?: number,
  start?: number,
) => string | 0;

/** Reports a line of colour-start information; 0 when logging is off. */
type ZionTrailLogger = (line: string) => void;

/** The header of a true-colour picture in ZTC.pak. */
interface ZionTrailPicture {
  width: number;
  height: number;
  /** Position of the picture in ZTC.pak. */
  p: number;
  /** The 8 header bytes. */
  s: string;
  /** The name it was looked up by. */
  n?: string;
}

/** A picture handed to `drawImage`: a plain image or a ZTC.pak header. */
type ZionTrailImage = GraphicsImageObject & Partial<ZionTrailPicture>;

/** The text of a screen that types itself out (`cur.tw`). */
interface ZionTrailTypewriter {
  /** The text it was made for. */
  x: string;
  /** The lines, with their positions. */
  e: ZionTrailTextLine[];
  /** Characters shown so far. */
  s: number;
  /** All characters. */
  n: number;
  /** Row of the prompt line, once it has been drawn. */
  y?: number;
  /** Text of the prompt line. */
  t?: string;
  /** Time the typing started. */
  t0?: number;
  /** Time the screen was first seen by the colour code. */
  c?: number;
}

/**
 * The colour screen's interface (`global.ZN`): the compiled colour code
 * (`ZNAT.bin`) plus the loaders HYB.ts and HD.ts add to it. Only the members
 * the game files use are listed.
 */
interface ZionTrailNative {
  /** Calls the compiled code: operation, table address, argument. */
  f: (op: number, address: number, arg: number) => number;
  /** The table the compiled code works on. */
  P: Int32Array;
  /** ZTC.pak, open. */
  F: ZionTrailFile;
  /** The pictures laid out in the picture memory. */
  L: number[][];
  q: number;
  tm: number;
  dr: number;
  lq: number;
  fp: number;
  lay: number;
  u: number;
  v: number;
  hd: number;
  g: number;
  LS?: string;
  bl: ZionTrailLogger | 0;
  K?: (name: string) => ZionTrailImage;
  s?: (file: ZionTrailReader, x: number, y: number) => void;
  d?: number;
  R: (position: number) => ZionTrailPicture | 0;
  Y: (offset: number) => number;
  C: (count: number, sizes?: number[]) => number[] | 0;
  A: (picture: ZionTrailPicture, x: number, y: number) => number;
  X: () => void;
  N: (table: number) => void;
  T: (table: number, time?: number, end?: number) => void;
  O: (name: string, file: ZionTrailFile, index: ZionTrailIndexFn) => number;
  B: (
    name: string,
    x: number,
    y: number,
    file: ZionTrailFile,
    index: ZionTrailIndexFn,
  ) => number;
  S: (
    name: string,
    file: ZionTrailFile,
    index: ZionTrailIndexFn,
  ) => ZionTrailPicture | 0;
  r: () => void;
  W: (writer: ZionTrailTypewriter, time?: number) => number;
  H: (
    name: string,
    file: ZionTrailFile,
    index: ZionTrailIndexFn,
  ) => Array<ZionTrailPicture | number> | 0;
  J: (
    head: Array<ZionTrailPicture | number>,
    mouth: number[],
    frame: number,
    value: number,
  ) => void;
}

/** A picture the game draws: a plain image, or one streamed from ART.pak. */
type ZionTrailSprite = Omit<GraphicsImageObject, 'buffer'> & {
  /** Pixel data; missing when the picture is streamed from ART.pak. */
  buffer?: ArrayBuffer | Uint8Array | string;
  /** Position of the pixel data in ART.pak, when it is streamed. */
  lz?: number;
  /** Extra data for the colour code. */
  z?: string;
};

/** A value passed to a game scene function. */
type ZionTrailArg = string | number | ZionTrailArg[];

/** A function of a loaded scene (`MD.x`). */
type ZionTrailCall = (...args: ZionTrailArg[]) => void;

/** The scene that is loaded: its name, functions and code position. */
interface ZionTrailScene {
  /** Name of the loaded scene, or "". */
  n: string;
  /** The scene's functions. */
  x: Record<string, ZionTrailCall>;
  /** Name of the scene being loaded. */
  t: string;
  /** Part number being loaded. */
  p: number;
  /** Where to continue searching the code table. */
  q?: number;
}

/** The mini-game state; only the open file is read by the core. */
interface ZionTrailMini {
  f?: ZionTrailFile;
}

/** One line of typed-out text: text, x, y, font size, colour, alignment. */
type ZionTrailTextLine = [string, number, number, number, number, number];

/** A stop on the trail: miles, name, kind, scene. */
type ZionTrailStop = [number, string, string, string];

/** Anything with a start season and a day count. */
interface ZionTrailDate {
  s: number;
  d: number;
}

/**
 * The game state, as the core files read it. Only the fields the core files
 * use are listed; the scene code in ART.pak keeps more.
 */
interface ZionTrailState extends ZionTrailDate {
  /** Character number of each party member (16 is the Eyebot). */
  q: number[];
  /** Health of each party member, 0 to 100. */
  h: number[];
  /** Radiation of each party member, 0 to 100. */
  x: number[];
  /** Perk levels, read by `K`. */
  pk: number[];
  /** Index into the ration table `RT`. */
  rt: number;
  /** Index into the pace table `PC`. */
  pc: number;
  /** Index into the weather table `WX`. */
  wx: number;
  /** Miles travelled. */
  m: number;
  /** Number of the stop the party is at or heading for. */
  n: number;
  /** Days travelled. */
  d: number;
  /** Start season, an index into `S0`. */
  s: number;
  /** Pull factor input for `pull`; above 0 it also skips the carry limit. */
  b: number;
  /** Food. */
  f: number;
  /** Water, first of the two water counts. */
  w: number;
  /** Water, second of the two water counts. */
  y: number;
  /** Ammo. */
  a: number;
  /** Number of people the carry limit is worked out for. */
  g: number;
  /** Count compared with the living party in a radiation storm. */
  u: number;
  /** Last cause of death. */
  ca: string;
  /** Limits on the route; the first entry holds the next limit in miles. */
  sp: number[][];
  /** Weapons. */
  wp: number[][];
  /** Non-zero when the clean water is drunk first. */
  dk: number;
  /** Which background set to use for the scenery. */
  bg: number;
  /** Number of quests. */
  ql: number;
}

/** What the game parks on `global`: the colour screen's interface. */
interface ZionTrailGlobal {
  ZN: ZionTrailNative;
}

/**
 * The game's 400x300 screen inside the Pip-Boy's 480x320 one. Every call is
 * moved by the screen's offset, and each one returns the screen so calls chain.
 */
interface ZionTrailCanvas {
  /** Sets the drawing colour (0 to 3). */
  setColor(color: number): ZionTrailCanvas;
  /** Clears the game's screen. */
  clear(): ZionTrailCanvas;
  /** Fills a rectangle, from its top left to its bottom right corner. */
  fillRect(x1: number, y1: number, x2: number, y2: number): ZionTrailCanvas;
  /** Draws a rectangle outline, from its top left to its bottom right. */
  drawRect(x1: number, y1: number, x2: number, y2: number): ZionTrailCanvas;
  /** Draws a line between two points. */
  drawLine(x1: number, y1: number, x2: number, y2: number): ZionTrailCanvas;
  /** Draws a picture with its top left corner at (x, y). */
  drawImage(image: ZionTrailSprite, x: number, y: number): ZionTrailCanvas;
  /** Sends the screen to the LCD. */
  flip(): void;
}

/**
 * Draws a screen's title and rule (the game's `H`). Another holotape's
 * GLOBALS.d.ts declares a global `H` as a number, so the game's calls go
 * through this type.
 */
type ZionTrailTitle = (title: string) => void;
