/**
 * Type definitions for Caravan (`holotapes/Caravan/storage/*.ts`).
 *
 * This file is a module and it is never built or installed. CORE.ts shares its
 * names with the scene files (MENU, GAME, RES, TUT, VOL and APPLY) because the
 * launcher evals CORE.JS in its own scope and CORE.JS evals each scene inside
 * its own scope. Each scene file therefore imports the types from here and
 * `declare`s the shared names it uses. Because the declarations live inside the
 * module, none of those names reach the global scope that every holotape in the
 * repository shares. The one exception is the `poke8` overload at the end.
 */

/** The wheels and the scene loader call this on the scene that is on screen. */
export interface CaravanScene {
  /**
   * A wheel moved. `d` is 0 for a press, 1 or -1 for a turn. `w` is 1 for the
   * left wheel and 2 for the right wheel.
   */
  k: (d: number, w?: number) => void;
  /** Takes the scene down: its timers, its sounds and its files. */
  rm: () => void;
}

/** Who won a match. */
export type CaravanOutcome = 'PLAYER' | 'CPU' | 'DRAW';

/** The argument of MENU.JS: which screen and which row to come back to. */
export interface CaravanMenuArg {
  /** The screen: 0 main menu, 1 bet, 2 deck, 4 rules, 5 reset. */
  s?: number;
  /** The highlighted row. */
  e?: number;
}

/** The argument of RES.JS: how the match ended. */
export interface CaravanResultArg {
  /** Who won. */
  o: CaravanOutcome;
  /** The bottle caps the player won, or lost when negative. */
  d: number;
}

/** What `ld()` hands to the next scene. */
export type CaravanSceneArg = CaravanMenuArg | CaravanResultArg;

/** A scene file: a function that builds the scene when it is called. */
export type CaravanSceneFactory = (arg?: CaravanSceneArg) => CaravanScene;

/** The native screen routine (CNAT.BIN) as `E.nativeCall` returns it. */
export type CaravanNative = (
  op: number,
  table: number,
  unused: number,
) => number;

/**
 * The names CORE.JS shares with the scenes. A scene `declare`s the ones it
 * uses with these types.
 */
export interface CaravanCore {
  /** The bet in bottle caps. */
  ante: number;
  /** The bottle caps of the player. */
  funds: number;
  /** The bottle caps of the opponent. */
  oppFunds: number;
  /** The name of the opponent. */
  opp: string;
  /** Why the colour screen is off, or '' when it is on. */
  NW: string;
  /** The names of the cards: index is the rank (1 ace, 11 jack, ... 14 joker). */
  RT: string[];
  /** Small 11x11 suit pictures (spade, heart, diamond, club) and the joker star. */
  GS: string[];
  /**
   * Draws text. `f` is the Monofonto size (16 or 23), `c` the shade (2 orange
   * on black, 0 black on a fill), `a` the alignment (-1 left, 0 centre, 1
   * right), `y` the middle of the line and `b` the shade behind the text.
   */
  tx: (
    s: string | number,
    x: number,
    y: number,
    f: number,
    c: number,
    a: number,
    b?: number,
  ) => void;
  /** A frame two pixels wide. */
  bx: (x1: number, y1: number, x2: number, y2: number, c: number) => void;
  /** A filled box. */
  fb: (x1: number, y1: number, x2: number, y2: number, c: number) => void;
  /** A thin frame in the text colour: the mark of the selected row. */
  hx: (x1: number, y1: number, x2: number, y2: number) => void;
  /** A line two pixels high across the screen. */
  rl: (x1: number, x2: number, y: number, c: number) => void;
  /** A screen title with a note on the right and a rule under it. */
  hd: (title: string, note?: string) => void;
  /** A menu row: the row on the cursor gets a thin frame and an arrow. */
  mr: (
    t: string,
    y: number,
    sel: number | boolean,
    x?: number,
    r?: number,
  ) => void;
  /** A card of the hand, drawn solid when `inv` is set. */
  card: (c: number, x: number, y: number, inv: number | boolean) => void;
  /** Sends the picture to the screen. */
  fl: () => void;
  /** Picks an opponent that is not `not`. */
  pick: (not?: string) => string;
  /** Reads the saved sound settings (11 values). */
  cfgGet: () => number[];
  /** Saves the sound settings. */
  cfgSet: (a: number[]) => void;
  /** Takes the scene on screen down and loads another one. */
  ld: (file: string, arg?: CaravanSceneArg) => void;
  /** Leaves the game. */
  bye: () => void;
}

/** One side of a match: the player or the CPU. */
export interface CaravanSide {
  /** The three caravans: arrays of cards. */
  c: number[][];
  /** The direction of each caravan: 1 up, -1 down, 0 free. */
  d: Int8Array;
  /** The hand. */
  h: number[];
  /** The shuffled deck. */
  k: Uint8Array;
  /** How many cards were drawn from the deck. */
  n: number;
  /** 1 once the opening is over. */
  o: number;
}

declare global {
  /**
   * Writes a binary string directly to RAM. The device accepts a string here,
   * but the shared declaration only lists numbers and arrays. The previous
   * Caravan declared this overload globally and ZionTrail's HYB.ts calls
   * `poke8` with a string too, so it stays declared here.
   */
  function poke8(address: number, value: string): void;
}
