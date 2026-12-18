/**
 * Types for Atomic GBC.
 *
 * The app is a small shell (APP.ts) that loads one scene at a time from the SD
 * card: LIB (menu and ROM browser), GAME (the emulator session), SET (settings),
 * ABOUT (credits and controls), ERR (the error screen) and DIAG (the device
 * diagnostic).
 *
 * The native part mirrors ABI 9 of storage/ATOMICGBC.c. The comment block at
 * the top of that file is the source of truth. None of the number lists below
 * exist at runtime: the scenes use the literal numbers with a comment naming
 * the constant, so they cost no memory on the device.
 */

/* ------------------------------------------------------------------ */
/* Native ABI 9                                                       */
/* ------------------------------------------------------------------ */

/** Op numbers, the first argument of the native call. */
interface AtomicGBCOps {
  /** Writes the ABI version, the state and context sizes, 87 and the minimum slot count. */
  QUERY: 0;
  /** Validates the buffers and the ROM header and starts Peanut-GB. Needs CACHE_RESET first.
   * Answers ROM_MISS for each of the first two pages until it has them. */
  INIT: 1;
  /** Runs until a frame completes, a budget runs out or an error. Resumable after a miss. */
  RUN: 2;
  /** Restarts the Game Boy. Keeps cart RAM and the cache and clears an earlier fault. */
  RESET: 3;
  /** Sets the joypad from the low 8 bits of T.JOY, active low. */
  JOYPAD: 4;
  /** Writes the state flags, frame count, PC, cache counters and the last error. */
  STATUS: 5;
  /** Writes the cart RAM size and the save flags. */
  SAVEINFO: 6;
  /** Detaches every pointer so the buffers can be freed. */
  SHUTDOWN: 7;
  /** Clears the dirty flag once cart RAM has been written to the card. */
  ACK_SAVE: 8;
  /** Empties the ROM cache and records its shape. Before INIT and for every new ROM. */
  CACHE_RESET: 9;
  /** Asks for the page in T.WANT_PAGE ahead of time. The app doesn't use it. */
  ROM_REQUEST: 10;
  /** Confirms that the page in T.WANT_PAGE is now in the data buffer at slot T.SLOT. */
  ROM_LOADED: 11;
  /** Paged cart RAM only. Confirms the bank in T.RAM_WANT is in the RAM buffer. */
  RAM_LOADED: 12;
  /**
   * Runs the frames that are due by the core's own clock, draws the ones
   * there's time for and works out the joypad from T.IN_DIR to T.IN_HELD.
   * OK is a call that came early and did nothing. Resumable after a miss.
   */
  PLAY: 13;
}

/** Any valid op number. */
type AtomicGBCOp = AtomicGBCOps[keyof AtomicGBCOps];

/** Return values of zero or more. */
interface AtomicGBCStatus {
  /** Done. */
  OK: 0;
  /** RUN: a frame completed. PLAY: the frames that were due have run. */
  FRAME: 1;
  /** RUN: the instruction or cycle budget ran out first. */
  BUDGET: 2;
  /** RUN: halted with nothing able to wake the CPU, so the halt was released. */
  HALT_STALL: 3;
}

/** Negative return values. */
interface AtomicGBCErrors {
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
  /** ROM cache buffers null, misaligned or too small, or a page size, slot count or ROM length out of range. */
  ROM_BUF: -6;
  /** Cart RAM buffer null or wraps the address space. */
  RAM_BUF: -7;
  /** Screen buffer or window invalid. */
  LCD: -8;
  /** The op needs INIT first. */
  NOT_INIT: -9;
  /** An earlier run hit a real fault. RESET or INIT to continue. */
  POISONED: -10;
  /** RUN with both budgets zero. */
  BUDGET: -11;
  /** Two buffers overlap. */
  OVERLAP: -12;
  /** ROM length, page size, slot count or RAM capacity differs from INIT. */
  CHANGED: -13;
  /** A cross-check against Peanut-GB failed. */
  INTERNAL: -14;
  /** ROM_LOADED or RAM_LOADED with nothing matching to confirm. */
  NO_FILL: -15;
  /** Fewer than 10 cache slots. */
  SLOTS: -16;
  /** RAM_LOADED while the resident bank is dirty. Write it out and ACK_SAVE first. */
  RAM_DIRTY: -17;
  /** The op needs CACHE_RESET first. */
  NO_CACHE: -18;
  /** Fewer than 0x150 bytes, so there's no complete header. */
  ROM_SHORT: -20;
  /** Header checksum (0x14D) is wrong. */
  ROM_CHECKSUM: -21;
  /** Cartridge type not supported. */
  ROM_TYPE: -22;
  /** ROM size code (0x148) not 0 to 8. */
  ROM_SIZE: -23;
  /** ROM length differs from the size the header declares. */
  ROM_LENGTH: -24;
  /** RAM size code (0x149) invalid or unsupported for the type. */
  RAM_CODE: -25;
  /** Cart RAM capacity can't hold the whole save, or one 8 KiB bank of a bigger one. */
  RAM_SMALL: -26;
  /** The ROM page the CPU needed isn't cached. Page in T.WANT_PAGE, slot to fill in T.SLOT. */
  ROM_MISS: -30;
  /** ROM read past the end of the ROM. */
  ROM_RANGE: -31;
  /** Cart RAM access past the RAM the cartridge has. */
  RAM_RANGE: -32;
  /** Peanut-GB reported an error, code in T.ERR_CODE. */
  EMU: -33;
  /** Paged cart RAM: the bank in T.RAM_WANT isn't the resident one. */
  RAM_MISS: -34;
  /** A buffer has moved since its address was looked up. Nothing was done. */
  MOVED: -37;
}

/**
 * Indexes into the shared Int32Array table (87 words). "In" words are set by
 * the app, "out" words by the native code. PLAY sets JOY, MAX_INSNS,
 * MAX_CYCLES, bits 2 to 5 of FLAGS, AUD, AUD_CAP and AUD_WANT itself.
 */
interface AtomicGBCTable {
  /** In: the ABI the caller was written for (9). Every op but QUERY. */
  ABI_IN: 0;
  /** In: address of the struct gb_s buffer, 4-byte aligned. */
  STATE: 1;
  /** In: its capacity in bytes. */
  STATE_CAP: 2;
  /** In: address of the platform context buffer, 4-byte aligned. */
  CTX: 3;
  /** In: its capacity in bytes. */
  CTX_CAP: 4;
  /** In: address of the ROM page cache data buffer. */
  ROM: 5;
  /** In: its capacity, at least 256 times the slots in it (SLOTS0). */
  ROM_CAP: 6;
  /** In: address of the slot table (tags, then use stamps). Native code owns the contents. */
  TAGS: 7;
  /** In: its capacity, at least 8 times the slot count. */
  TAGS_CAP: 8;
  /** In: ROM length in bytes, at most 8 MiB. */
  ROM_LEN: 9;
  /** In: log2 of the page size. 8 is the only one there is. */
  PAGE_SHIFT: 10;
  /** In: slot count, 20 to 254. */
  SLOTS: 11;
  /** In: address of the cart RAM buffer, 0 if the cartridge has none. */
  RAM: 12;
  /** In: its capacity in bytes. */
  RAM_CAP: 13;
  /** In: 0 to draw on the display, or the address of a buffer for the
   * picture as 160 x 144 RGB565 pixels. Only tests use one. */
  LCD: 14;
  /** In: its capacity in bytes. */
  LCD_CAP: 15;
  /** Reserved, 0. */
  LCD_RB: 16;
  /** In: window origin x in pixels (80). */
  LCD_X: 17;
  /** In: window origin y in pixels (16). */
  LCD_Y: 18;
  /** In: joypad, active low. See AtomicGBCJoypad. 0xFF is nothing pressed. */
  JOY: 19;
  /** In: RUN instruction budget, 0 for none. */
  MAX_INSNS: 20;
  /** In: RUN cycle budget in 4.19 MHz clocks, 0 for none. */
  MAX_CYCLES: 21;
  /** In: bit 0 frame skip, bit 1 interlace, bit 2 draw nothing in this RUN,
   * bits 4 and 5 the undrawn frames to run first in the same call. */
  FLAGS: 22;
  /** In: halt loop iterations per instruction, 0 for 4096. */
  HALT_BUDGET: 23;
  /** Out, QUERY: ABI version. */
  ABI_OUT: 24;
  /** Out, QUERY: sizeof(struct gb_s) in this build. */
  STATE_SIZE: 25;
  /** Out, QUERY: size of the platform context in this build. */
  CTX_SIZE: 26;
  /** Out, QUERY: table length in words (87). */
  TABLE_WORDS: 27;
  /** Out: detail of the last error (Peanut-GB's code for EMU, else 0). */
  ERR_CODE: 28;
  /** Out: address of the last error. */
  ERR_ADDR: 29;
  /** Out: the page the CPU needed (ROM_MISS). In for ROM_REQUEST and ROM_LOADED. */
  WANT_PAGE: 30;
  /** Out: frames completed since INIT or RESET. */
  FRAMES: 31;
  /** Out: instructions completed by the last RUN. */
  INSNS: 32;
  /** Out: cycles used by the last RUN. */
  CYCLES: 33;
  /** Out: cart RAM bytes the cartridge needs and saves. */
  SAVE_SIZE: 34;
  /** Out: bit 0 battery, 1 dirty, 2 RTC chip, 3 has cart RAM, 4 paged. */
  SAVE_FLAGS: 35;
  /** Out: cartridge type byte (0x147). */
  CART_TYPE: 36;
  /** Out: cart RAM bytes that must be resident (the save size, or 8192 when paged). */
  RAM_NEEDED: 37;
  /** Out: bit 0 initialised, 1 poisoned, 2 halted, 3 LCD on, 4 IME, 5 dirty. */
  STATE_FLAGS: 38;
  /** Out: runs that ended in HALT_STALL. */
  HALT_STALLS: 39;
  /** Out: program counter. */
  PC: 40;
  /** Out: slot to fill (ROM_MISS) or where the page is (ROM_REQUEST). In for ROM_LOADED. */
  SLOT: 41;
  /** Out: ROM reads served from the cache. */
  HITS: 42;
  /** Out: ROM misses reported. */
  MISSES: 43;
  /** Out: pages thrown out to make room. */
  EVICTIONS: 44;
  /** Out: bank needed (RAM_MISS). In for RAM_LOADED. */
  RAM_WANT: 45;
  /** Out: resident bank when paged, -1 for none or not paged. */
  RAM_RES: 46;
  /** Out: 1 if cart RAM has changes not acknowledged yet. */
  RAM_DIRTY: 47;
  /** In: address of the page table, 1024 bytes. Native code owns the contents. */
  MAP: 48;
  /** In: its capacity in bytes. */
  MAP_CAP: 49;
  /** Out: RAM bank misses reported. */
  RAM_MISSES: 50;
  /** Out, QUERY: the smallest slot count INIT accepts (20). */
  MIN_SLOTS: 51;
  /** In: sound buffer address, 2-byte aligned, or 0 for no sound. */
  AUD: 52;
  /** In: the sound buffer's capacity in bytes. */
  AUD_CAP: 53;
  /** Out, RUN and PLAY: samples written by this call, or 0. For PLAY they
   * are in the buffer that many frames (of 273 samples) long. */
  AUD_N: 54;
  /** In, RUN: samples to write for the call, 273 to 819. */
  AUD_WANT: 55;
  /** Out: 1 for a Game Boy Color game, 3 while it runs at double speed. */
  CGB: 56;
  /** In and out, PLAY, four words: the frames left on the up or down press
   * (negative for up) and the wheel clicks waiting for their own, then the
   * same for left (negative) and right. */
  IN_DIR: 57;
  /** In and out, PLAY, four words: the frames left on A, B, SELECT and START. */
  IN_BTN: 61;
  /** In, PLAY: buttons held down now, as joypad bits (B and SELECT). */
  IN_HELD: 65;
  /** In, PLAY: the frames one wheel click holds a direction for. */
  IN_HOLD: 66;
  /** In, PLAY: bits 0 and 1 the performance setting. Bit 2 starts the clock
   * again (the first frame is due now) and bit 3 says the display has
   * nothing of the game on it. Bit 4 says the sound queue was found empty
   * in the middle of a game. The core clears those three, and sets bits 5
   * and 6 to how many times (0 to 3) it has made the queue longer for it. */
  PLAY: 67;
  /** In, PLAY: the one frame sound buffer (546 bytes), or 0 for no sound. */
  AUD1: 68;
  /** In, PLAY: the two frame sound buffer (1092 bytes). */
  AUD2: 69;
  /** In, PLAY: the three frame sound buffer (1638 bytes). */
  AUD3: 70;
  /** In, PLAY: samples waiting in the firmware's audio queue. */
  AUD_Q: 71;
  /** Out, PLAY: frames drawn since INIT. */
  DRAWN: 72;
  /** In, PLAY: 0, or the address of the 512 bytes of the ROM that the page
   * the last call missed is in, read but not put in the cache. The core
   * copies that page into the slot it asked for, which is ROM_LOADED, the
   * one it shares those bytes with into another, and clears this. */
  FILL: 73;
  /** In: address of the Video RAM, 16 KiB, 4-byte aligned. */
  VRAM: 74;
  /** In, eight words: the addresses of Work RAM banks 0 to 7, 4 KiB each,
   * 4-byte aligned. They needn't follow each other. */
  WRAM: 75;
  /** In: how many of the slots are in the ROM buffer. The rest are in the
   * banks of Work RAM the game hasn't selected yet, from bank 2 up. */
  SLOTS0: 83;
  /** In: a bit for each buffer the firmware can move, and bit 16 when their
   * addresses have just been looked up. A call answers -37 and does nothing
   * if one has moved since. */
  PIN: 84;
  /** The core's own note for that check. */
  PIN_SUM: 85;
  /** Out: how often it has answered -37. */
  MOVES: 86;
}

/** Joypad bits in T.JOY. A clear bit is a pressed button. */
interface AtomicGBCJoypad {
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
 * The native code from ATOMICGBC.BIN, loaded with
 * `E.nativeCall(1, 'int(int,int,int)', ...)`.
 *
 * @param op What to do, see AtomicGBCOps.
 * @param table Address of the Int32Array table.
 * @param words Length of that table in words (87).
 * @returns Zero or more for a status (AtomicGBCStatus), negative for an error
 * (AtomicGBCErrors).
 */
type AtomicGBCNative = (
  op: AtomicGBCOp,
  table: number,
  words: number,
) => number;

/* ------------------------------------------------------------------ */
/* App and scenes                                                     */
/* ------------------------------------------------------------------ */

/** One ROM picked in the browser, already validated against its header. */
interface AtomicGBCRom {
  /** File name inside ROMS/GBC. */
  f: string;
  /** File length in bytes. */
  n: number;
  /** Title from the header, printable characters only. */
  t: string;
  /** Cartridge type byte (0x147). */
  c: number;
  /** Cart RAM bytes the header asks for, 0 for none. */
  r: number;
  /**
   * Save file name without an extension: the title with anything but letters
   * and digits removed, an underscore, then the header's global checksum in
   * hex. Two different ROMs with the same file name get different saves.
   */
  s: string;
}

/** What the error screen is given. */
interface AtomicGBCFault {
  /**
   * Error code. Negative codes are the native ones (AtomicGBCErrors). Positive
   * codes are the app's own: 1 ATOMICGBC.BIN missing, 2 ABI mismatch, 3 not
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
interface AtomicGBCSetParam {
  /**
   * Called for BACK. The game scene takes the wheels back and draws its pause
   * menu again, then the Settings screen removes itself. Without this the
   * screen was opened from the main menu, so BACK loads the library and
   * DIAGNOSTIC is in the list.
   */
  x: () => void;
  /** Path of the game's button map, written when it changed. */
  f: string;
}

/**
 * What an input can be mapped to, one digit of AtomicGBCButtons.buttons. 0 to 7 are
 * the bit numbers of AtomicGBCJoypad.
 */
interface AtomicGBCActions {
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
 * The inputs, by their place in AtomicGBCButtons.buttons. The shell sends the ones
 * with two edges as `Pip.emit('held', input, down)`: PRESS, STATS, ITEMS and
 * DATA.
 */
interface AtomicGBCInputs {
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

/** The saved settings, as they sit in HOLO/ATOMICGBC/SETTINGS.JSON. */
interface AtomicGBCSettings {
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
 * One game's button map, as it sits in ROMS/SETTINGS/GBC, in a .json file with
 * the ROM's name. There's no file until the buttons are changed.
 */
interface AtomicGBCButtons {
  /**
   * One digit (AtomicGBCActions) for each input, in the order of
   * AtomicGBCInputs. At least one is an 8, so the pause menu can be opened.
   */
  buttons: string;
}

/** The optional second argument a scene is started with. */
type AtomicGBCSceneParam =
  AtomicGBCRom | AtomicGBCFault | AtomicGBCSetParam | undefined;

/** The shell's object, shared with every scene. It carries the settings too. */
interface AtomicGBCApp extends AtomicGBCSettings {
  /**
   * Removes the active scene, then loads the scene file with this stem
   * ('LIB', 'GAME', 'SET', 'ABOUT', 'ERR' or 'DIAG') from a timeout, so the
   * old scene's code is gone before the new one is read.
   */
  go: (n: string, p?: AtomicGBCSceneParam) => void;
  /**
   * Loads the scene file with this stem and starts it now, on top of the
   * active scene. The caller keeps the result and removes it. Throws if the
   * file doesn't load.
   */
  sub: (n: string, p?: AtomicGBCSceneParam) => AtomicGBCScene;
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
   * The button map of the game that's loaded, as in AtomicGBCButtons. Nothing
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
type AtomicGBCBag = Record<string, PipValue>;

/** What a scene gives back to the shell. */
interface AtomicGBCScene {
  /**
   * Tears down everything the scene made: listeners, timers, open files and
   * buffers. The game scene writes a dirty save first.
   */
  remove: () => void;
}

/** A scene file: an uninvoked function expression, cast from eval. */
type AtomicGBCSceneFactory = (
  app: AtomicGBCApp,
  p?: AtomicGBCSceneParam,
) => AtomicGBCScene;

/**
 * Everything one game session holds. The native code reads and writes these
 * buffers by address, so they stay referenced until the session ends.
 */
interface AtomicGBCSession {
  /** Peanut-GB's struct gb_s. Size comes from QUERY. */
  s: Uint8Array;
  /** Platform context. Size comes from QUERY. */
  c: Uint8Array;
  /** ROM page cache data: `j` pages of 256 bytes, in the screen buffer. */
  r: Uint8Array;
  /** Slot table for the cache (tags and use stamps). */
  g: Uint8Array;
  /** The cache's page table. */
  m: Uint8Array;
  /** Cart RAM: the whole save, or one 8192 byte bank when paged. */
  k?: Uint8Array;
  /**
   * One frame of sound from the core: 273 signed 16-bit samples, for the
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
   * The Game Boy's memory: its 16 KiB of Video RAM, then Work RAM banks 0 to
   * 7. Each is a buffer, or an address for one that's in the firmware's file
   * buffer or at the end of the screen buffer.
   */
  w: Array<Uint8Array | number>;
  /**
   * Where the ROM cache ends in the screen buffer. What's after it is Game
   * Boy memory that didn't fit anywhere else.
   */
  o: number;
  /** ROM cache slot count, 20 to 246. */
  n: number;
  /** How many of them are in the screen buffer. See AtomicGBCTable.SLOTS0. */
  j: number;
  /** Cart RAM bytes the cartridge saves, from the native core. 0 for none. */
  z: number;
  /** Non-zero when the cartridge has a battery, so cart RAM goes to a file. */
  b: number;
  /** Non-zero when cart RAM is paged through the working file. */
  p: number;
}

/* ------------------------------------------------------------------ */
/* Diagnostic                                                         */
/* ------------------------------------------------------------------ */

/** One of the buffers a game holds, as the diagnostic tries them. */
interface AtomicGBCPlanItem {
  /** Short label printed on the report line. */
  n: string;
  /** Size in bytes that has to be allocated as one flat block. */
  b: number;
}

/** State of the SD read timing test while it runs across timeouts. */
interface AtomicGBCSdRun {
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
