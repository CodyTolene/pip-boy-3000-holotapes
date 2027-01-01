// What the game keeps in hand all the time: fixed numbers, and how things stand.
const C = {
  // The two modes, Nuka-Cola and Sunset Sarsaparilla: their names, the file of
  // each one's drinks, and each one's saved game. Only SAVE GAME writes a save
  // and only LOAD GAME brings it back: the game opens fresh, and leaving saves
  // nothing. The saves and VOLUME are in the holotape's own folder, so they go
  // when the holotape is deleted.
  NAMES: ['NUKA-COLA', 'SUNSET SARSAPARILLA'],
  MODES: ['HOLO/PIP_TWIST/NUKA.JS', 'HOLO/PIP_TWIST/SUNSET.JS'],
  SAVES: ['HOLO/PIP_TWIST/SAVE.JSON', 'HOLO/PIP_TWIST/SUNSET.JSON'],
  // The sound setting, kept between visits: 1 or 0 for on or off, then the
  // volume, 0 to F.
  VOLUME: 'HOLO/PIP_TWIST/VOLUME.CFG',
  POP_SECS: 1.7,
  // A new fizz pop waits this long for the one before, so it never cuts into
  // more than its faint tail.
  SHARE: 1.2,
  // How long a turned down click has the volume, in milliseconds, and how long
  // a pop is loud for, in seconds.
  CLICK_MS: 250,
  LOUD: 0.9,
  // The code for the bottle screen, and for the menus (its two halves).
  SCENE: 'HOLO/PIP_TWIST/SCENE.JS',
  MENU: 'HOLO/PIP_TWIST/MENU.JS',
  ACTS: 'HOLO/PIP_TWIST/ACTS.JS',
  // The small letters for the dim lines under a menu.
  FONT: 'HOLO/PIP_TWIST/SMALL.BIN',
  // Free memory blocks wanted before a menu is read in beside the bottle
  // screen, and to keep the bottle screen once a menu is in.
  ROOM: 1300,
  SPARE: 600,
  // The bytes each cap takes in a mode's .COL file, and in its .IMG, where the first
  // four of them are a head before the pixels.
  PIC: 5440,
  CARD: 2708,
  LOGO: 'HOLO/PIP_TWIST/LOGO.IMG',
  // True colour: the compiled code, and the file that is on the card only
  // while it is being tried.
  CODE: 'HOLO/PIP_TWIST/COLOR.BIN',
  TRY: 'HOLO/PIP_TWIST/COLOR.TRY',
  // Knob notches it takes to unscrew a cap, how many seconds a popped cap
  // flies before it is gone, and how many can be in the air at once.
  NOTCHES: 4,
  FLY: 1.8,
  FLYERS: 2,
  // The bottle seen from above: its middle, and where its picture goes.
  CX: 312,
  BX: 180,
  BY: 62,
  LX: 100,
  ROW: 24,
  POPS: 4,
};

// The drinks of the mode in play, and which mode that is: 0 or 1.
let MODE!: PipTwistMode;
let kind = 0;
// Each mode has eight drinks and six upgrades.
const owned = new Uint16Array(8);
// Which upgrades are bought: 0 or 1 each.
const up = new Uint8Array(6);
// The last drink's number.
const TOP = 7;
// Popups hold x, y, age, value (age 9 is free); popped caps in the air hold
// age, how far up and how far right they go (age FLY or more is gone).
const air = new Float32Array(C.FLYERS * 3);
const pop = new Float32Array(C.POPS * 4);
// Your cap pictures, one for each drink, 104 x 104. In true colour they are
// the .COL files (16 colours, then 4 bits a pixel); without it the .IMG
// files (four shades). Only the drink on the bottle is held. A color picture
// goes in tin, one block of memory taken when the game opens and used for
// every drink, so changing drink never has to find a new one.
let tin: Uint8Array | undefined;
let capNow: string | Uint8Array = '';
const pal = new Uint16Array([0, 1, 2, 3]);
const art = {
  width: 104,
  height: 104,
  bpp: 2,
  transparent: 0,
  palette: pal,
  buffer: '',
};
// True colour. colour is the compiled code (CAPCOLOR.c) while it is on; it
// sends h to the screen itself, draws the caps over it from this list, and
// unpacks the bottle picture onto h.
let colour: ((op: number, list: number, unused: number) => number) | undefined;
const list = new Int32Array(102);
let sent = 0;
// What the Pip-Boy's own screen setting was before the game took over.
let wasOff: boolean | undefined;
// The glass bottle seen from above, drawn ahead of time. With the compiled
// code only the packed copy is held (a quarter of the size) and unpacked
// onto the screen each time; without it, the whole picture is held.
let packed: Uint8Array | undefined;
let glass: PipTwistPicture | undefined;
let caps = 0;
// Caps a pop is worth when you twist it off, and when the twisters do.
let hand = 1;
let auto = 1;
// In a menu, the last pop's caps are shown beside the count for a moment.
let gain = 0;
let gainT = 0;
// When the pop sound last started, whether sound is on, and how loud the fizz
// pop and the Pip-Boy's interface clicks are, each 0 to 15.
let sounded = -9;
let on = true;
let level = 15;
let clicks = 15;
// Set while a click has the volume turned down: the timer that puts it back.
let lowered: number | undefined;
// The drink whose cap is loaded, and the menus' small letters while a menu is
// in memory.
let capFor = -1;
let face: string | undefined;
// On the volume screen: the knob is setting the volume, and the seconds of
// preview still to play.
let setting = false;
let preview = 0;
// Whether anything changed since the last save or load, and whether the
// saved game is the one being played.
let changed = false;
let ours = false;
// Set while EXIT GAME is on its way out.
let leaving: number | undefined;
// 0 the cap, 1 the menu, 2 auto twisters, 3 upgrades, 4 save and load,
// 5 sound, 6 the main menu, 7 which mode to play, 8 which mode to load; sel is
// the chosen row.
let phase = 0;
let sel = 0;
// No game is on yet: the main menu is up, or a screen it opens.
let front = true;
// Which modes have a saved game to load (1 Nuka-Cola, 2 Sunset, 3 both), and
// why there is no color when there should be.
let kept = 0;
let problem = '';
// The cap on the bottle: its turn angle (shown and wanted), notches turned
// and how far it has lifted. since is the seconds since the last pop, and
// fizz is the time the bubbles run on.
let ang = 0;
let angTo = 0;
let turns = 0;
let lift = 0;
let since = 9;
let fizz = 0;
let hits = 0;
// The drink on the bottle, 0 to TOP: the best one bought.
let drink = 0;
// How many notches of the cap on the bottle you turned yourself.
let mine = 0;
// The auto twisters' rhythm: quarter turns a second, how far through this
// turn-and-stop they are, and how much of the quarter turn is done.
let pace = 0;
let beat = 0;
let done = 0;
let last = 0;
let flash = 0;
let msg = '';
let msg2 = '';
let msgT = 0;
let arm = false;
let noteT = 0;
let noteLvl = 0;
let noteA = '';
let noteB = '';
let shown = '';
let affordable = 0;
let dirty = true;
// The row the bar has left and not been redrawn since, or -1.
let moved = -1;
// When the last frame was done, how long a frame takes and the time from one to
// the next, both in ms. hurried: the knob has brought the next one forward.
let drawn = 0;
let spent = 30;
let period = 50;
let hurried = false;
let tick!: number;
// Whether the cap and bottle pictures are in memory. A menu lets them go.
let pictured = false;

// The bottle screen's functions. SCENE.JS sets them when the bottle is shown,
// and they are let go again in a menu.
let tinted!: (pic: string | Uint8Array) => boolean;
let drawCap!: (
  pic: string | Uint8Array,
  x: number,
  y: number,
  s: number,
  a: number,
  u: number,
) => void;
let drawFlyer!: (i: number) => void;
let drawBottle!: () => void;
let drawMouth!: () => void;
let drawFoam!: () => void;
let drawGlitz!: (r: number) => void;
let drawStage!: () => void;
let drawNote!: () => void;
let tickScene!: (dt: number) => void;
let fill!: (to: Uint8Array, file: string, from?: number) => boolean;
let loadCap!: () => string;
let pictures!: () => void;

// The menu's words and functions. MENU.JS and ACTS.JS set them when a menu is
// opened, and they are let go again on the bottle screen.
let T!: {
  TITLES: string[];
  MENU: string[];
  MENU_ABOUT: string[];
  OPENS: number[];
  FROM: number[];
  SAVEM: string[];
  SAVE_ABOUT: string[];
  SOUND_ABOUT: string[];
};
let openMenu!: () => void;
let tickMenu!: (dt: number) => void;
let menuKnob!: (dir: KnobDirection, long?: boolean) => void;
let calc!: () => void;
let cost!: (i: number) => number;
let bonus!: () => number;
let boost!: () => number;
let rows!: () => number;
let locked!: (i: number) => boolean;
let rowName!: (i: number) => string;
let lvl!: (i: number) => number;
let about!: (i: number, k: number) => string;
let drawMeter!: (y: number, chosen: boolean, v: number) => void;
let drawList!: (from?: number) => void;
let store!: () => boolean;
let read!: (k: number) => PipTwistSave | undefined;
let pick!: (k: number) => void;
let apply!: (s: PipTwistSave) => void;
let keepVolume!: () => void;
let say!: (m: string, secs: number, more?: string) => void;
let buyDrink!: () => void;
let buy!: () => void;
let logo!: () => boolean;
let restart!: (s: PipTwistSave, a: string, b: string) => void;
let title!: () => void;
let quit!: () => void;
let actFront!: () => void;
let ask!: (s: PipTwistSave, what: string) => void;
let actSave!: () => void;
let back!: () => void;
let actSound!: () => void;
let act!: () => void;
