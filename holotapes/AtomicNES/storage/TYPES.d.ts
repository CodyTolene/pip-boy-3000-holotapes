/**
 * Types for Atomic NES.
 *
 * The app is a small shell (APP.ts) that loads one scene at a time from the SD
 * card: LIB (menu and ROM browser), GAME (the emulator session), SET (settings),
 * ABOUT (credits and controls), ERR (the error screen) and DIAG (the device
 * diagnostic).
 *
 * The native part mirrors ABI 1 of storage/ATOMICNES.c. The comment block at
 * the top of that file is the source of truth. None of the number lists below
 * exist at runtime: the scenes use the literal numbers with a comment naming
 * the constant, so they cost no memory on the device.
 */

/* ------------------------------------------------------------------ */
/* Native ABI 1                                                       */
/* ------------------------------------------------------------------ */

/** Op numbers, the first argument of the native call. */
interface AtomicNESOps {
  /** Writes the ABI version, the state, context and work sizes, 88 and the minimum slot count. */
  QUERY: 0;
  /** Checks the buffers and the header and starts the console. Needs CACHE_RESET first. May miss. */
  INIT: 1;
  /** Runs until a frame's picture is done or an error. Resumable after a miss. */
  RUN: 2;
  /** Power off and on. Keeps the save and the cache and clears an earlier fault. May miss. */
  RESET: 3;
  /** Sets the joypad from the low 8 bits of T.JOY, active low. */
  JOYPAD: 4;
  /** Writes the state flags, frame count, PC, cache counters and the last error. */
  STATUS: 5;
  /** Writes the save size and the save flags. */
  SAVEINFO: 6;
  /** Wipes the context so the buffers can be freed. */
  SHUTDOWN: 7;
  /** Clears the dirty flag once the save has been written to the card. */
  ACK_SAVE: 8;
  /** Empties the ROM cache and records its shape. Before INIT. */
  CACHE_RESET: 9;
  /** Asks for the page in T.WANT_PAGE ahead of time. */
  ROM_REQUEST: 10;
  /** The page in T.WANT_PAGE is in slot T.SLOT, or at T.FILL with its neighbor, and both are copied. */
  ROM_LOADED: 11;
  /** The screen buffer has been drawn in, so the pages that were in it are missing again. */
  FORGET: 12;
  /**
   * Runs the frames that are due by the core's own clock, draws the ones
   * there's time for and works out the joypad from T.IN_DIR to T.IN_HELD.
   * OK is a call that came early and did nothing. Resumable after a miss.
   */
  PLAY: 13;
}

/** Any valid op number. */
type AtomicNESOp = AtomicNESOps[keyof AtomicNESOps];

/** Return values of zero or more. */
interface AtomicNESStatus {
  /** Done. */
  OK: 0;
  /** RUN: a frame completed. PLAY: the frames that were due have run. */
  FRAME: 1;
}

/** Negative return values. */
interface AtomicNESErrors {
  /** Unknown op. */
  OP: -1;
  /** Table null, not 4-byte aligned or too short. */
  TABLE: -2;
  /** T.ABI_IN isn't the core's ABI number. */
  ABI: -3;
  /** State buffer null, misaligned or too small. */
  STATE: -4;
  /** Context buffer null, misaligned or too small. */
  CTX: -5;
  /** ROM cache buffers null, misaligned or too small, or a ROM length out of range. */
  ROM_BUF: -6;
  /** Cartridge RAM buffer too small. */
  RAM_BUF: -7;
  /** Picture origin, work area or test buffer invalid. */
  LCD: -8;
  /** The op needs INIT first. */
  NOT_INIT: -9;
  /** An earlier run hit a real fault. RESET or INIT to continue. */
  POISONED: -10;
  /** Two buffers overlap. */
  OVERLAP: -12;
  /** ROM length or slot count differs from CACHE_RESET. */
  CHANGED: -13;
  /** ROM_LOADED with nothing matching to confirm. */
  NO_FILL: -15;
  /** Too few cache slots. */
  SLOTS: -16;
  /** The op needs CACHE_RESET first. */
  NO_CACHE: -18;
  /** A game for PAL consoles only. */
  PAL: -21;
  /** Cartridge board (T.CART_TYPE) not supported. */
  ROM_TYPE: -22;
  /** The file has a trainer. */
  TRAINER: -23;
  /** The file is shorter than its header says, or more than 1 MiB of program or 512 KiB of pictures. */
  ROM_LENGTH: -24;
  /** For an arcade machine or another console. */
  KIND: -25;
  /** No RAM buffer for a cartridge that saves. */
  RAM_SMALL: -26;
  /** A ROM page isn't cached. Page in T.WANT_PAGE, slot to fill in T.SLOT. */
  ROM_MISS: -30;
  /** ROM_REQUEST past the end of the game. */
  ROM_RANGE: -31;
  /** The game ran an opcode that stops the CPU. It's in T.ERR_CODE and where it is in T.ERR_ADDR. */
  EMU: -33;
  /** A buffer has moved since its address was looked up. Nothing was done. */
  MOVED: -37;
}

/**
 * Indexes into the shared Int32Array table (88 words). "In" words are set by
 * the app, "out" words by the native code. PLAY sets JOY, FLAGS, AUD, AUD_CAP
 * and AUD_WANT itself. Numbers that aren't here aren't used.
 */
interface AtomicNESTable {
  /** In: the ABI the caller was written for (1). Every op but QUERY. */
  ABI_IN: 0;
  /** In: address of the console's state, 4-byte aligned. */
  STATE: 1;
  /** In: its capacity in bytes. */
  STATE_CAP: 2;
  /** In: address of the platform context buffer, 4-byte aligned. */
  CTX: 3;
  /** In: its capacity in bytes. */
  CTX_CAP: 4;
  /** In: address of the first part of the ROM cache, T.SLOTS0 pages of 1 KiB. */
  ROM: 5;
  /** In: its capacity in bytes. */
  ROM_CAP: 6;
  /** In: address of the slot table: a word for the page in each slot (-1 for none, -2 for RAM, -3 for one of T.OFF), then one for when it was last used. Native code owns the contents. */
  TAGS: 7;
  /** In: its capacity, at least 8 times the slot count. */
  TAGS_CAP: 8;
  /** In: length of the game in bytes, without the file's 16 byte header. */
  ROM_LEN: 9;
  /** In: how many slots at the start of T.ROM are out of use, because the sound queue they're in is needed. CACHE_RESET and FORGET look at it. */
  OFF: 10;
  /** In: slot count of all the parts together, 28 to 254. */
  SLOTS: 11;
  /** In: address of the cartridge RAM buffer, 0 if the game doesn't save. */
  RAM: 12;
  /** In: its capacity in bytes. */
  RAM_CAP: 13;
  /** In: 0 to draw on the display, or the address of a buffer for the
   * picture as 256 x 240 RGB565 pixels. Only tests use one. */
  LCD: 14;
  /** In: its capacity in bytes. */
  LCD_CAP: 15;
  /** In: bytes 4 to 7 of the file. */
  HDR0: 16;
  /** In: the picture's left edge in pixels (48). */
  LCD_X: 17;
  /** In: the picture's top edge in pixels (10). */
  LCD_Y: 18;
  /** In: joypad, active low. See AtomicNESJoypad. 0xFF is nothing pressed. */
  JOY: 19;
  /** Out, QUERY: bytes T.WORK needs. */
  WORK_SIZE: 20;
  /** In, RUN: bit 2 draw nothing, bits 4 and 5 the undrawn frames to run first in the same call. */
  FLAGS: 22;
  /** In: bytes 8 to 11 of the file. */
  HDR1: 23;
  /** Out, QUERY: ABI version. */
  ABI_OUT: 24;
  /** Out, QUERY: size of the console's state in this build. */
  STATE_SIZE: 25;
  /** Out, QUERY: size of the platform context in this build. */
  CTX_SIZE: 26;
  /** Out, QUERY: table length in words (88). */
  TABLE_WORDS: 27;
  /** Out: detail of the last error. */
  ERR_CODE: 28;
  /** Out: address of the last error. */
  ERR_ADDR: 29;
  /** Out: the page that's missing (ROM_MISS). In for ROM_REQUEST and ROM_LOADED. */
  WANT_PAGE: 30;
  /** Out: frames completed since INIT or RESET. */
  FRAMES: 31;
  /** Out: bytes the cartridge saves, 8192 or 0. */
  SAVE_SIZE: 34;
  /** Out: bit 0 battery, 1 dirty. */
  SAVE_FLAGS: 35;
  /** Out: mapper number. */
  CART_TYPE: 36;
  /** Out: as SAVE_SIZE. */
  RAM_NEEDED: 37;
  /** Out: bit 0 initialised, 1 poisoned, 5 dirty. */
  STATE_FLAGS: 38;
  /** Out: program counter. */
  PC: 40;
  /** Out: slot to fill (ROM_MISS). In for ROM_LOADED. */
  SLOT: 41;
  /** Out: pages looked up that were in the cache. */
  HITS: 42;
  /** Out: ROM misses reported. */
  MISSES: 43;
  /** Out: pages thrown out to make room. */
  EVICTIONS: 44;
  /** Out: 1 if the save has changes not acknowledged yet. */
  RAM_DIRTY: 47;
  /** In: address of the page to slot byte map, one byte per ROM page. Native code owns the contents. */
  MAP: 48;
  /** In: its capacity in bytes. */
  MAP_CAP: 49;
  /** Out, QUERY: the smallest slot count INIT accepts (28). */
  MIN_SLOTS: 51;
  /** In: sound buffer address, 2-byte aligned, or 0 for no sound. */
  AUD: 52;
  /** In: the sound buffer's capacity in bytes. */
  AUD_CAP: 53;
  /** Out, RUN and PLAY: samples written by this call, or 0. For PLAY they
   * are in the buffer that many frames (of 271 samples) long. */
  AUD_N: 54;
  /** In, RUN: samples to write for the call, 271 to 813. */
  AUD_WANT: 55;
  /** In: bytes 12 to 15 of the file. */
  HDR2: 56;
  /** In and out, PLAY, four words: the frames left on the up or down press
   * (negative for up) and the wheel clicks waiting for their own, then the
   * same for left (negative) and right. */
  IN_DIR: 57;
  /** In and out, PLAY, four words: the frames left on A, B, SELECT and START. */
  IN_BTN: 61;
  /** In, PLAY: A, B, SELECT and START held down now, as joypad bits. */
  IN_HELD: 65;
  /** In, PLAY: the frames one wheel click holds a direction for. */
  IN_HOLD: 66;
  /** In, PLAY: bits 0 and 1 the performance setting. Bit 2 starts the clock
   * again (the first frame is due now) and bit 3 says the display has
   * nothing of the game on it. Bit 4 says the sound queue was found empty
   * in the middle of a game. The core clears those three, and sets bits 5
   * and 6 to how many times (0 to 3) it has made the queue longer for it. */
  PLAY: 67;
  /** In, PLAY: the one frame sound buffer (542 bytes), or 0 for no sound. */
  AUD1: 68;
  /** In, PLAY: the two frame sound buffer (1084 bytes). */
  AUD2: 69;
  /** In, PLAY: the three frame sound buffer (1626 bytes). */
  AUD3: 70;
  /** In, PLAY: samples waiting in the firmware's audio queue. */
  AUD_Q: 71;
  /** Out, PLAY: frames drawn since INIT. */
  DRAWN: 72;
  /** In: 0, or the address of the page that was missing and its neighbor, read
   * from the card, the even one first. ROM_LOADED copies them into the cache,
   * and so does PLAY. Both clear this. */
  FILL: 73;
  /** In: address of the core's work area, 4-byte aligned. */
  WORK: 74;
  /** In: address of the second part of the ROM cache, T.SLOTS1 pages, or 0. */
  ROM1: 75;
  /** In, seven words: the rest of the ROM cache in pieces of 4 KiB, or 0. */
  PIECE: 76;
  /** In: how many of the slots are in T.ROM. */
  SLOTS0: 83;
  /** In: a bit for each buffer the firmware can move, and bit 16 when their
   * addresses have just been looked up. A call answers -37 and does nothing
   * if one has moved since. */
  PIN: 84;
  /** The core's own note for that check. */
  PIN_SUM: 85;
  /** Out: how often it has answered -37. */
  MOVES: 86;
  /** In: how many of the slots are in T.ROM1. */
  SLOTS1: 87;
}

/** Joypad bits in T.JOY. A clear bit is a pressed button. */
interface AtomicNESJoypad {
  /** A button. */
  A: 0x01;
  /** B button. */
  B: 0x02;
  /** Select. */
  SELECT: 0x04;
  /** Start. */
  START: 0x08;
  /** D-pad right. */
  RIGHT: 0x10;
  /** D-pad left. */
  LEFT: 0x20;
  /** D-pad up. */
  UP: 0x40;
  /** D-pad down. */
  DOWN: 0x80;
}

/**
 * The native code from ATOMICNES.BIN, loaded with
 * `E.nativeCall(1, 'int(int,int,int)', ...)`.
 *
 * @param op What to do, see AtomicNESOps.
 * @param table Address of the Int32Array table.
 * @param words Length of that table in words (88).
 * @returns Zero or more for a status (AtomicNESStatus), negative for an error
 * (AtomicNESErrors).
 */
type AtomicNESNative = (
  op: AtomicNESOp,
  table: number,
  words: number,
) => number;

/* ------------------------------------------------------------------ */
/* App and scenes                                                     */
/* ------------------------------------------------------------------ */

/** One ROM picked in the browser, already checked against its header. */
interface AtomicNESRom {
  /** File name inside ROMS/NES. The save and the button map have its name. */
  f: string;
  /** Length of the game in bytes as the header says it, without the header. */
  n: number;
  /** Mapper number. */
  c: number;
  /** Bytes the cartridge saves: 8192 with a battery, 0 without. */
  r: number;
  /**
   * Bytes 4 to 15 of the file as three words, low byte first. The first is the
   * program's size in pieces of 16 KiB, the pictures' in pieces of 8 KiB and
   * two bytes of flags.
   */
  h: number[];
}

/** What the error screen is given. */
interface AtomicNESFault {
  /**
   * Error code. Negative codes are the native ones (AtomicNESErrors). Positive
   * codes are the app's own: 1 ATOMICNES.BIN missing, 2 ABI mismatch, 3 not
   * enough flat memory, 4 SD read failed, 5 save write failed, 6 save file is
   * the wrong size, 7 couldn't open the ROM, 8 a scene file didn't load,
   * 9 firmware can't run native code or share the screen buffer, 10 session
   * setup threw (the detail line has the message).
   */
  c: number;
  /** Extra detail for the bottom line, such as a file name or an address. */
  d?: string;
}

/** What the Settings screen is given when it's opened over a paused game. */
interface AtomicNESSetParam {
  /**
   * Called for BACK. The game scene removes the Settings screen in here and
   * draws its pause menu again. Without this the screen was opened from the
   * main menu, so BACK loads the library and DIAGNOSTIC is in the list.
   */
  x: () => void;
  /** Path of the game's button map, written when it changed. */
  f: string;
}

/**
 * What an input can be mapped to, one digit of AtomicNESButtons.buttons. 0 to 7 are
 * the bit numbers of AtomicNESJoypad.
 */
interface AtomicNESActions {
  /** A button. */
  A: 0;
  /** B button. */
  B: 1;
  /** Select. */
  SELECT: 2;
  /** Start. */
  START: 3;
  /** D-pad right. */
  RIGHT: 4;
  /** D-pad left. */
  LEFT: 5;
  /** D-pad up. */
  UP: 6;
  /** D-pad down. */
  DOWN: 7;
  /** Opens the pause menu. */
  MENU: 8;
  /** The input does nothing in a game. */
  OFF: 9;
}

/**
 * The inputs, by their place in AtomicNESButtons.buttons. The shell sends the ones
 * with two edges as `Pip.emit('held', input, down)`: PRESS, STATS, ITEMS and
 * DATA.
 */
interface AtomicNESInputs {
  /** Left wheel, one click up. */
  WHEEL1_UP: 0;
  /** Left wheel, one click down. */
  WHEEL1_DOWN: 1;
  /** Left wheel, pressed in. */
  PRESS: 2;
  /** Left wheel, held in for 0.8 seconds. */
  LONG_PRESS: 3;
  /** Right wheel, one click left. */
  WHEEL2_LEFT: 4;
  /** Right wheel, one click right. */
  WHEEL2_RIGHT: 5;
  /** STATS button. */
  STATS: 6;
  /** ITEMS button. */
  ITEMS: 7;
  /** DATA button. */
  DATA: 8;
}

/** The saved settings, as they sit in HOLO/ATOMICNES/SETTINGS.JSON. */
interface AtomicNESSettings {
  /** Performance mode: 0 FULL, 1 BALANCED, 2 LOW POWER. */
  pm: number;
  /** Frames one wheel click holds a direction for: 4, 6, 8, 12 or 16. */
  hf: number;
  /** Frames a button press lasts: 3, 4, 6, 8 or 12. */
  bh: number;
  /** Sound: 0 off (the default), 1 on. */
  sn: number;
  /**
   * Volume: 0 for the Pip-Boy's own (the default), or 1 to 9, which is a third
   * of what Pip.setVol() is given.
   */
  vo: number;
}

/**
 * One game's button map, as it sits in ROMS/SETTINGS/NES, in a .json file with
 * the ROM's name. There's no file until the buttons are changed.
 */
interface AtomicNESButtons {
  /**
   * One digit (AtomicNESActions) for each input, in the order of
   * AtomicNESInputs. At least one is an 8, so the pause menu can be opened.
   */
  buttons: string;
}

/** The optional second argument a scene is started with. */
type AtomicNESSceneParam =
  AtomicNESRom | AtomicNESFault | AtomicNESSetParam | undefined;

/** The shell's object, shared with every scene. It carries the settings too. */
interface AtomicNESApp extends AtomicNESSettings {
  /**
   * Removes the active scene, then loads the scene file with this stem
   * ('LIB', 'GAME', 'SET', 'ABOUT', 'ERR' or 'DIAG') from a timeout, so the
   * old scene's code is gone before the new one is read.
   */
  go: (n: string, p?: AtomicNESSceneParam) => void;
  /**
   * Loads the scene file with this stem and starts it now, on top of the
   * active scene. The caller keeps the result and removes it. Throws if the
   * file doesn't load.
   */
  sub: (n: string, p?: AtomicNESSceneParam) => AtomicNESScene;
  /**
   * Leaves the holotape. Removes the active scene first, then asks the OS to
   * close the app, which calls the shell's remove().
   */
  quit: () => void;
  /**
   * Moves the loading screen on and sends it to the display straight away: the
   * bar to p percent (never back) and s as the line over it. Without either
   * only the atom moves. The shell goes up to 61, the game scene does the rest.
   */
  p: (p?: number, s?: string) => void;
  /** Draws the atom as it is right now. The main menu calls it every frame. */
  a: () => void;
  /**
   * The atom's three orbits, 32 x and y pairs each. The library makes them, and
   * the game scene drops them once it's loaded.
   */
  o?: Uint8Array[];
  /**
   * 1 while a running game flushes its own frames to the screen, so the
   * shell's flush interval leaves the screen alone.
   */
  f: number;
  /**
   * What went wrong while the OS was being shut down, or ''. 'T' is the
   * timers, 'W' the button watches, 'D' deleting the OS's JavaScript. The game still starts.
   */
  e: string;
  /**
   * Where the game scene's code was last loaded from, for the pause menu:
   * 'F' is internal flash, 'M1' is memory because flash had no room, 'M2'
   * the flash copy didn't read back the same, 'M3' reading or writing threw.
   */
  w: string;
  /**
   * The button map of the game that's loaded, as in AtomicNESButtons. Nothing
   * reads it without a game.
   */
  bm: string;
  /** Row the ROM browser was on, so it comes back to the same game. */
  i: number;
}

/**
 * Pip or the global scope as a plain bag of named values, for deleting what
 * the OS put there once a game has taken the device over.
 */
type AtomicNESBag = Record<string, PipValue>;

/** What a scene gives back to the shell. */
interface AtomicNESScene {
  /**
   * Tears down everything the scene made: listeners, timers, open files and
   * buffers. The game scene writes a dirty save first.
   */
  remove: () => void;
}

/** A scene file: an uninvoked function expression, cast from eval. */
type AtomicNESSceneFactory = (
  app: AtomicNESApp,
  p?: AtomicNESSceneParam,
) => AtomicNESScene;

/**
 * Everything one game session holds. The native code reads and writes these
 * buffers by address, so they stay referenced until the session ends.
 */
interface AtomicNESSession {
  /** The console's state. Size comes from QUERY. */
  s: Uint8Array;
  /** Platform context. Size comes from QUERY. */
  c: Uint8Array;
  /** Slot table for the cache. See AtomicNESTable.TAGS. */
  g: Uint8Array;
  /** Page to slot map, one byte per ROM page. */
  m: Uint8Array;
  /** The cartridge's RAM, 8192 bytes. Only for a game that saves. */
  k?: Uint8Array;
  /**
   * One frame of sound from the core: 271 signed 16-bit samples, for the
   * 16,304 Hz the firmware plays its 16 kHz at.
   * Missing when it didn't fit, and then there's no sound.
   */
  a?: Uint8Array;
  /** One frame of silence, queued ahead when the audio queue has run dry. */
  e?: Uint8Array;
  /** Two frames of sound, for a game that's running slow. Only with sound on. */
  y?: Uint8Array;
  /** Three frames of sound, the same. */
  x?: Uint8Array;
  /**
   * The part of the ROM cache that's in ordinary memory: up to seven pieces of
   * 4 pages. The rest is the screen buffer, the firmware's file buffer and,
   * with sound off, its sound queue.
   */
  w: Uint8Array[];
  /** Pages of the ROM cache in the sound queue: 26, or 0 if it isn't where it's
   * expected. */
  q: number;
}

/* ------------------------------------------------------------------ */
/* Diagnostic                                                         */
/* ------------------------------------------------------------------ */

/** One of the buffers a game holds, as the diagnostic tries them. */
interface AtomicNESPlanItem {
  /** Short label printed on the report line. */
  n: string;
  /** Size in bytes that has to be allocated as one flat block. */
  b: number;
}

/** State of the SD read timing test while it runs across timeouts. */
interface AtomicNESSdRun {
  /** Size of the test file in bytes. */
  s: number;
  /** Index into the list of read sizes being timed. */
  k: number;
  /** Number of reads attempted so far at the current size (0 to 16). */
  i: number;
  /** Reads at the current size that came back short or empty. */
  bad: number;
  /** Milliseconds for each good seek and read at the current size. */
  t: number[];
}
