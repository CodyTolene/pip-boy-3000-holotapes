/** A saved game, stored at HOLO/PIP_TWIST/SAVE.JSON by SAVE GAME. */
interface PipTwistSave {
  /** Caps in the stash. */
  c: number;
  /** How many of each flavor twister are owned. */
  o: number[];
  /** Which upgrades are bought, one bit each (missing in older saves). */
  u: number;
  /** The drink on the bottle, 0 to 5 (missing in older saves). */
  d?: number;
  /** 1.1.0 saves only: caps that were still to be popped. */
  b?: number;
  /** Older saves only: every cap ever earned, which used to open the drinks. */
  e?: number;
}

/** A picture for h.drawImage, 2 bits a pixel. */
interface PipTwistPicture {
  width: number;
  height: number;
  bpp: number;
  palette: Uint16Array;
  buffer: string;
}

/** h.setFontCustom, which the shared types leave out. */
interface PipTwistGraphics extends Graphics {
  setFontCustom(
    bitmap: string,
    firstChar: number,
    width: number,
    height: number,
  ): void;
}

/** A set of drinks: its words and pictures. NUKA.JS and SUNSET.JS each set one. */
interface PipTwistMode {
  ART: string;
  PACK: string;
  PACK_BYTES: number;
  BOTTLE: string;
  CY: number;
  POP: string;
  TWIST: string;
  HELP: string[];
  HELPA: string[];
  BASE: Float32Array;
  ADDS: Float32Array;
  GROW: number;
  PRICE: Float32Array;
  UP: string[];
  UPA: string[];
  UPB: string[];
  UPCOST: Float32Array;
}
