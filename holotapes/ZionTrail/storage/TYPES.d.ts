/**
 * Type definitions for Zion Trail (`holotapes/ZionTrail/storage/*.ts`).
 *
 * A global declaration file: it is never built or installed. Every name starts
 * with `ZionTrail`.
 */

/** The heading drawer of a menu screen; `s` is set when it has a picture. */
interface ZionTrailHeading {
  /** Clears the screen and draws the heading. */
  (): void;
  /** 1 when the heading has a picture; the menu then has three rows under it. */
  s?: number;
}

/**
 * One entry of a group of people or things drawn on a scene (`grp`): the
 * picture name, x and y of its feet, the shadow size (the picture
 * SH_<size>) and the shadow's y when it is not at the feet.
 */
type ZionTrailGroupItem = [string, number, number, string, number?];

/** The screen the game is showing: what the wheels and the redraw call. */
interface ZionTrailScreen {
  /** Draws the screen. */
  d: () => void;
  /** Left wheel: 0 for a press, 1 and -1 for a turn. */
  a: (direction: number) => void;
  /** Top wheel: 1 and -1 for a turn. */
  b: (direction: number) => void;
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
  /** Menu: top wheel handler, given the turn and the chosen entry. */
  k2?: (direction: number, index: number) => void;
  /** Menu: 1 once the heading has been drawn. */
  hv?: number;
  /** Menu: rows shown; 7 when not set, 3 under a heading with a picture. */
  rw?: number;
  /** Menu: y of the first row; 64 when not set, 208 under a picture. */
  y0?: number;
  /** Menu: x of the right edge of the highlight; 360 when not set. */
  w?: number;
  /** Menu: font size of the rows; 18 when not set. */
  fs?: number;
  /** 1 once the screen has been drawn. */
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
  /** Reads up to `length` bytes; undefined at the end of the file. */
  read(length: number): string | undefined;
  /** Colour loader: the picture name the file was opened for. */
  n: string;
  /** Colour loader: where the file is now. */
  q: number;
  /** Colour loader: when the file was last used (a higher number is later). */
  u: number;
}

/** What the picture code needs from a file: only `read`. */
interface ZionTrailReader {
  /** Reads up to `length` bytes. */
  read: (length: number) => string | Uint8Array | number | undefined;
}

/** Reports a line of colour-start information; 0 when logging is off. */
type ZionTrailLogger = (line: string) => void;

/** The header of a true-colour picture (a file in ART_COLOR/). */
interface ZionTrailPicture {
  /** Width in pixels. */
  width: number;
  /** Height in pixels. */
  height: number;
  /**
   * The number the colour code knows the picture by: the number at the start
   * of its file, plus its place in the file when it is not the first one.
   */
  p: number;
  /** The number at the start of the picture's file. */
  b: number;
  /** The 8 header bytes. */
  s: string;
  /** The name of the picture's file, without the _C.IMG ending. */
  n?: string;
}

/** A picture handed to `drawImage`: a plain image or a colour header. */
type ZionTrailImage = GraphicsImageObject & Partial<ZionTrailPicture>;

/** The text of a screen that types itself out (`cur.tw`). */
interface ZionTrailTypewriter {
  /** The text it was made for; a screen drawn again with it keeps typing. */
  x: string;
  /** The lines, with their positions, sizes and colours. */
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
  /** 1 once the true-colour loader is on. */
  F: number;
  /** The pictures laid out in the picture memory. */
  L: number[][];
  /** The picture file name of each of those pictures. */
  FL: string[];
  /** The picture files that are open now. */
  FO: ZionTrailFile[];
  /** Counts the uses of the open files. */
  fu: number;
  /** The open file of the picture `name`, opened when needed. */
  G(name: string): ZionTrailFile | undefined;
  /** Closes every open picture file; `G` opens them again when needed. */
  FX(): void;
  /** Layers of the picture being drawn. */
  q: number;
  /** 1 while the screen is sent in true colour. */
  tm: number;
  /** 1 when the layers changed since the last step of `T`. */
  dr: number;
  /** Layer count the read slots were last laid out for. */
  lq: number;
  /** Not used by the loaders. */
  fp: number;
  /** 1 when a layer was added and the read slots need laying out. */
  lay: number;
  /** End of the used picture memory in the rows above the picture. */
  u: number;
  /** End of the used picture memory in the rows below the picture. */
  v: number;
  /** Time a head was last drawn. */
  hd: number;
  /** Time until which `T` rests. */
  g: number;
  /** The file names in MYART, once listed. */
  LS?: string;
  /** The logger, or 0. */
  bl: ZionTrailLogger | 0;
  /** Loads a sprite the plain way (2bpp). */
  K?: (name: string) => ZionTrailImage;
  /** Reads the colour data that follows a picture in `file`. */
  s?: (file: ZionTrailReader, x: number, y: number) => void;
  /** Non-zero when sprites carry colour data. */
  d?: number;
  /** The header of a colour picture, or of one further into its file. */
  R: (name: string, offset?: number) => ZionTrailPicture | 0;
  /** Closes the files of the pictures from `first` on. */
  Z: (first: number, keep?: string) => void;
  /** Group picture `id`: the picture, its x and its y; or 0. */
  Q: (id: number) => [ZionTrailPicture, number, number] | 0;
  /** The address of a place in the picture memory. */
  Y: (offset: number) => number;
  /** The places of the read slots of the first `count` layers, or 0. */
  C: (count: number, sizes?: number[]) => number[] | 0;
  /** Adds a picture as the next layer; the layer number, or -1. */
  A: (picture: ZionTrailPicture, x: number, y: number) => number;
  /** Starts a new picture with no layers. */
  X: () => void;
  /** Lays out the read slots for the layers. */
  N: (table: number) => void;
  /** Sends the picture to the LCD, for at most 0.12 s a call. */
  T: (table: number, time?: number, end?: number) => void;
  /** 1 when the picture may be drawn in colour (no MYART picture). */
  O: (name: string) => number;
  /** Draws a whole-scene picture in colour; 1 when it did. */
  B: (name: string, x: number, y: number) => number;
  /** The colour header of a sprite, or 0. */
  S: (name: string) => ZionTrailPicture | 0;
  /** Forgets the sprites and starts a new picture. */
  r: () => void;
  /** 1 while the typewriter should wait for the picture. */
  W: (writer: ZionTrailTypewriter, time?: number) => number;
  /** Draws a head in colour: its record (picture, two spare numbers, mouth frame, eye frame), or 0. */
  H: (name: string) => Array<ZionTrailPicture | number> | 0;
  /** Sets a mouth (part 1) or eye (part 0) frame of a head and draws it again. */
  J: (
    head: Array<ZionTrailPicture | number>,
    parts: number[],
    part: number,
    frame: number,
  ) => void;
}

/** A picture the game draws: a plain image, or one streamed from the card. */
type ZionTrailSprite = Omit<GraphicsImageObject, 'buffer'> & {
  /** Pixel data; missing when the picture is streamed from its file. */
  buffer?: ArrayBuffer | Uint8Array | string;
  /** Position of the pixel data in the file, when it is streamed. */
  lz?: number;
  /** Name of the picture (ART/<name>.IMG), when it is streamed. */
  fn?: string;
  /** The colour data that follows the pixels in the file, for the colour code. */
  z?: string;
};

/** A value passed to a game scene function. */
type ZionTrailArg = string | number | ZionTrailArg[];

/** A function of a loaded scene (`MD.x`). */
type ZionTrailCall = (...args: ZionTrailArg[]) => void;

/** The scene that is loaded: its name and functions. */
interface ZionTrailScene {
  /** Name of the loaded scene, or "". */
  n: string;
  /** The scene's functions. */
  x: Record<string, ZionTrailCall>;
  /** Name of the scene being loaded. */
  t: string;
}

/** A scene file (SCENE/<name>.JS): a function that gives its functions. */
type ZionTrailSceneFactory = () => Record<string, ZionTrailCall>;

/** The mini-game state; only the open file is read by the core. */
interface ZionTrailMini {
  /** The open file of the strip picture. */
  f?: ZionTrailFile;
  /** Time played, in steps of a fifth of a second. */
  t: number;
  /** Progress down the Narrows, 0 to 100. */
  p: number;
  /** Time at which the flash flood arrives. */
  ft: number;
  /** Lane the raft is in, 0 to 2. */
  l: number;
  /** The obstacles on the river. */
  ob: ZionTrailNarrowsObstacle[];
  /** Number of obstacles hit. */
  hi: number;
  /** Food lost to the hits, in lb. */
  lf: number;
  /** Number of hits that also hurt someone. */
  hv: number;
  /** Message shown instead of the hit count. */
  msg: string;
  /** Time the message stays, 0 when there is none. */
  mm: number;
  /** Time since an obstacle was last considered. */
  sp: number;
  /** Clock time of the last step. */
  tm: number;
  /** 1 once the screen has been drawn in full. */
  f0: number;
  /** 1 once the run is over. */
  dn?: number;
  /** 1 for a moment after the run ends, while a press is ignored. */
  hw?: number;
  /** How the run ended: 0 made it, 1 flood, 2 raft broke apart. */
  b?: number;
  /** Position of the strip picture's pixels in its file. */
  of?: number;
  /** The message line as last drawn. */
  sh?: string;
  /** The prompt line as last drawn. */
  sf?: string;
}

/**
 * One line of typed-out text: text, x, y, font size, colour and alignment
 * (-1 starts at x, 0 is centred on it, 1 ends at it), as `T` takes them.
 */
type ZionTrailTextLine = [string, number, number, number, number, number];

/**
 * A stop on the trail: miles, name, kind and picture. The kinds are c the
 * start, s a sight, p the Pitt, r a river, w a waystation or town, x a
 * crossroads, f the gate of Zion and z the end.
 */
type ZionTrailStop = [number, string, string, string];

/** Anything with a start season and a day count. */
interface ZionTrailDate {
  /** Start season, an index into `S0`. */
  s: number;
  /** Days since the start. */
  d: number;
}

/**
 * The game state, as the core files read it. Only the fields the core files
 * use come first, then the ones only the scenes use.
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
  /** Brahmin; with one or more there is no carry limit. */
  b: number;
  /** Food. */
  f: number;
  /** Pure water. */
  w: number;
  /** Dirty water. */
  y: number;
  /** Ammo. */
  a: number;
  /** Packs; each one a living member can carry raises the carry limit. */
  g: number;
  /** Dusters; one per living member other than the Eyebot protects from rad storms and the cold. */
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
  /** The job the party has taken, or 0. */
  ql: ZionTrailQuest | 0;
  /** Caps. */
  c: number;
  /** Spare parts. */
  p: number;
  /** Stimpaks. */
  i: number;
  /** RadAway. */
  r: number;
  /** Scrap metal and electronics. */
  e: number;
  /** Non-zero while the party is at a stop. */
  at: number;
  /** Non-zero once Joshua has been met on the trail. */
  jg?: number;
  /** Miles at which the next quest may be offered. */
  qn: number;
  /** Numbers of the last three trail events, so they are not repeated. */
  ev: number[];
  /** Set when the next wild fight was picked by the travel scene. */
  dc: number;
  /** Eyebot's upgrade level; above 1 it adds to the party's firepower. */
  eb: number;
  /** Repair kits. */
  k: number;
  /** Repair kits found after fights, which makes the next one rarer. */
  kf: number;
  /** Chance in 100 that the Mysterious Stranger ends a fight. */
  sg: number;
  /** Spare weapons in the pack, four at most. */
  pw: ZionTrailGearWeapon[];
  /** The weapons for sale at the last trading post visited. */
  ws?: ZionTrailLootShop;
  /** A random number chosen once a run, sent with the score. */
  nc?: number;
  /** The radio's warning: the crossroads stop and the road to keep off. */
  rq: number[] | 0;
  /** Jobs done. */
  qd: number;
  /** The town's job: the stop it belongs to, its state and the job itself. */
  jb?: [number, number, ZionTrailQuest?];
  /** Depth of the river, in feet. */
  rd: number;
  /** Days left before another random encounter may happen. */
  qt: number;
  /** First crossroads: the bad road, 0 left or 1 right. */
  xa: number;
  /** Second crossroads: the bad road, 0 left or 1 right. */
  xb: number;
  /** First crossroads: the road known to be bad, 1 left or 2 right; else 0. */
  ka: number;
  /** Second crossroads: the road known to be bad, 1 left or 2 right; else 0. */
  kb: number;
  /** 1 once the party has been to the gate of the Pitt's steel mill. */
  pt: number;
  /**
   * The swaps on offer: the stop they were made at ("J" for Joshua's), and
   * the three swaps, each 0 once it is done. Unset until the first offer.
   */
  tr?: [string | number, Array<ZionTrailTradeSwap | 0>];
}

/** What the game parks on `global`: the colour screen's interface. */
interface ZionTrailGlobal {
  /** The colour screen's interface; not set while the colour screen is off. */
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
  /** Draws a picture with its top left corner at (left, top). */
  drawImage(image: ZionTrailSprite, left: number, top: number): ZionTrailCanvas;
  /** Sends the screen to the LCD. */
  flip(): void;
  /** Colour screen only: marks a rectangle the colour code must not paint. */
  ui?: (x1: number, y1: number, x2: number, y2: number) => void;
}

/**
 * Draws a screen's title and rule (the game's `H`). Another holotape's
 * GLOBALS.d.ts declares a global `H` as a number, so the game's calls go
 * through this type.
 */
type ZionTrailTitle = (title: string) => void;
