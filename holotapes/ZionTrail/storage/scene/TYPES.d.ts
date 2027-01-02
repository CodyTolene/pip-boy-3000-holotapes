/**
 * Type definitions for the Zion Trail scenes (`storage/scene/*.ts`), grouped by
 * scene. The types the core shares with them are in `storage/TYPES.d.ts`.
 *
 * A global declaration file: it is never built or installed.
 */

// ---- CAMP

/**
 * The camp scene's functions, as the core calls them through `ld`. Each takes
 * the function that goes back to where the player came from.
 */
interface ZionTrailCampScene {
  /** Shows the supplies. */
  sup: (back: () => void) => void;
  /** Shows the party and its health. */
  pty: (back: () => void) => void;
  /** Opens the medicine menu. */
  med: (back: () => void) => void;
  /** Rests a day. */
  rest: (back: () => void) => void;
  /** Turns dirty water into pure water with a spare part. */
  pur: (back: () => void) => void;
}

/** The fields of the game state the supplies screen shows. */
type ZionTrailCampKey =
  'f' | 'w' | 'y' | 'a' | 'c' | 'b' | 'p' | 'i' | 'r' | 'u' | 'e' | 'g';

/** One supply on the supplies screen: icon, label and state field. */
type ZionTrailCampSupply = [string, string, ZionTrailCampKey];

/** Where a party member stands on the party screen: x, y, shadow size, shadow y. */
type ZionTrailCampSpot = [number, number, string, number?];

/**
 * A party member on the party screen: a group item (picture, x, y, shadow
 * size, shadow y) plus the party index and the pose (1 sitting, 2 standing),
 * which are always there.
 */
type ZionTrailCampMember = [
  string,
  number,
  number,
  string,
  number?,
  number?,
  number?,
];

/** Where a character rests by the fire: pose, x and y. */
type ZionTrailCampRest = [string, number, number];

/** A group picture to try: its number, what it shows, an x shift. */
type ZionTrailCampPick<T> = [number, T[], number?];

// ---- END

/** A line of the Hall of Zion: score, who led the party, and the background. */
type ZionTrailHallEntry = [number, number, number];

/** A centred line of an ending screen: text, y, font size and colour. */
type ZionTrailEndLine = [string, number, number, number];

/** The score of a finished run, as it is sent to the scoreboard. */
interface ZionTrailScore {
  /** Points before the multiplier. */
  s: number;
  /** The multiplier of the party's background. */
  m: number;
  /** 1 when the low radiation bonus was earned. */
  b: number;
  /** How many of the party arrived alive. */
  v: number;
}

/** The functions of the ending scene. */
interface ZionTrailEndScene {
  /** The run is lost: shows the grave. The talk comes first unless `told`. */
  over: (told?: number) => void;
  /** Shows the Hall of Zion. */
  hall: () => void;
  /** The party reached Zion: works out and shows the score. */
  win: (told?: number) => void;
}

// ---- EVENTS

/**
 * One thing that can happen on the trail: the first and last leg it can
 * happen on, what it does, its picture, and a leg it never happens on.
 */
type ZionTrailEventsRow = [
  /** First leg of the trail the event can happen on. */
  number,
  /** Last leg of the trail the event can happen on. */
  number,
  /** Does the event; gives the text to show, or 0 when it opened a scene. */
  () => string | 0,
  /** Name of the picture shown with the text. */
  string?,
  /** A leg the event never happens on. */
  number?,
];

/** The functions of the scene `scene/EVENTS.ts`. */
interface ZionTrailEventsScene {
  /** Picks and plays one trail event, or opens a quest or trade offer. */
  event: () => void;
}

// ---- FIGHT

/** A party member as the fight scene draws it. */
type ZionTrailFightMember = [
  /** Picture name. */
  string,
  /** x of the feet. */
  number,
  /** y of the feet. */
  number,
  /** Shadow size letter. */
  string,
  /** y of the shadow, when it is not under the feet. */
  number | undefined,
  /** Place in the party, 0 to 4. */
  number,
];

/** The attackers on screen; `ci` is the number of their group picture. */
type ZionTrailFightEnemies = ZionTrailGroupItem[] & {
  /** Number of the group picture that shows these attackers, or 0. */
  ci?: number;
};

/** A group of people and the number of the picture that shows them. */
type ZionTrailFightGroup = [
  /** Number of the group picture; none when 0 or missing. */
  number | undefined,
  /** The people it replaces. */
  ZionTrailFightMember[] | ZionTrailGroupItem[],
  /** Added to the picture's x, when given. */
  number?,
];

/** One kind of attacker: a 208-byte record of FTD.TXT. */
type ZionTrailFightRecord = [
  /** Title of the fight. */
  string,
  /** First leg of the trail it is met on. */
  number,
  /** Last leg of the trail it is met on. */
  number,
  /** The attackers that may be drawn. */
  ZionTrailGroupItem[],
  /** Cause of death it gives. */
  string,
  /** Least damage of a hit. */
  number,
  /** Most damage of a hit. */
  number,
  /** Chance in 100, used by the fight result. */
  number,
  /** Second chance in 100, used by the fight result. */
  number,
  /** The spoils: kind, least, most, and the line that tells of them. */
  [number, number, number, string],
];

/** The functions of the fight scene. */
interface ZionTrailFightScene {
  /** Picks a wild attacker for this part of the trail and starts the fight. */
  wild: () => void;
  /** Starts fight `kind`; `enemies` is given once the talk before it is over. */
  raid: (kind: number, enemies?: ZionTrailFightEnemies) => void;
  /** For each kind of attacker: 0, then the first and last leg it is met on. */
  FT: number[][];
}

// ---- FRES

/** The fight result scene's functions, as the core calls them through `ld`. */
interface ZionTrailFresScene {
  /**
   * Settles a fight: the foe's number, the choice (0 fight, 1 flee, 2 pay),
   * the foe's record and the foes that are on screen.
   */
  res: (
    foeNumber: number,
    choice: number,
    foe: ZionTrailFresFoe,
    foesOnScreen?: ZionTrailFresGroup,
  ) => void;
}

/** What a won fight gives: kind (0 caps, 1 food, 2 scrap), least, most, text. */
type ZionTrailFresLoot = [number, number, number, string];

/**
 * A foe's record from FTD.TXT: title, first and last stretch of the trail it
 * roams, its pictures, cause of death, least and most ammo a fight takes,
 * chance to win, damage when the fight is lost, and the loot.
 */
type ZionTrailFresFoe = [
  string,
  number,
  number,
  ZionTrailGroupItem[],
  string,
  number,
  number,
  number,
  number,
  ZionTrailFresLoot,
];

/** The foes on screen, with the number of their colour group picture. */
interface ZionTrailFresGroup extends Array<ZionTrailGroupItem> {
  /** Number of the colour group picture that shows these foes, or 0. */
  ci?: number;
}

/** Where a party member stands in a fight: party index, x, y, shadow size, shadow y. */
type ZionTrailFresSpot = [number, number, number, string, number?];

/**
 * Something drawn in a fight: a group item (picture, x, y, shadow size,
 * shadow y), plus the party index when it is a party member.
 */
type ZionTrailFresItem = [string, number, number, string, number?, number?];

/** A group picture to try: its number, the items it shows, an x shift. */
type ZionTrailFresPick = [number | undefined, ZionTrailFresItem[], number?];

// ---- GEAR

/** A weapon: its name, its power, and its condition from 0 to 100. */
type ZionTrailGearWeapon = [
  /** Name. */
  string,
  /** Power. */
  number,
  /** Condition, 0 (broken) to 100. */
  number,
];

/** A perk as the perk list shows it: its name and what it does. */
type ZionTrailGearPerk = [
  /** Name. */
  string,
  /** What a rank of it does. */
  string,
];

/** A party member who carries a weapon: place in the party, short name. */
type ZionTrailGearCarrier = [
  /** Place in the party. */
  number,
  /** Short name shown in the weapons list. */
  string,
];

/** One entry of a party member's weapon menu. */
type ZionTrailGearRow = [
  /** Text of the entry. */
  string,
  /** Called when the entry is picked. */
  () => void,
  /** The spare weapon the entry swaps in, when it is one. */
  ZionTrailGearWeapon?,
];

/** The functions of the scene `scene/GEAR.ts`. */
interface ZionTrailGearScene {
  /** Opens the inventory menu; `back` is called when the player leaves it. */
  gear: (back: () => void) => void;
}

// ---- LOOT

/** A perk as the text names it: its name and what it does. */
type ZionTrailLootPerk = [
  /** Name. */
  string,
  /** What a rank of it does. */
  string,
];

/** The weapons a trading post has for sale. */
type ZionTrailLootShop = [
  /** Number of the stop the weapons were made for. */
  number,
  /** The three weapons; 0 once one is sold. */
  Array<ZionTrailGearWeapon | 0>,
];

/** The functions of the scene `scene/LOOT.ts`. */
interface ZionTrailLootScene {
  /**
   * Gives a perk rank, or caps when every perk is full, and shows it:
   * title, start of the text, what to do next, picture.
   */
  pkup: (
    title: string,
    text: string,
    next: () => void,
    picture?: string,
  ) => void;
  /**
   * Gives a found weapon, or a circuit board for the Eyebot, and shows it:
   * title, start of the text, end of the text, what to do next, picture,
   * and 1 for a better find with no circuit board.
   */
  wfind: (
    title: string,
    text: string,
    tail: string | 0 | undefined,
    next: () => void,
    picture?: string | 0,
    better?: number,
  ) => void;
  /** Opens the weapon shop of a stop; `back` is called to leave it. */
  wbuy: (back: () => void) => void;
}

// ---- NARROWS

/** A rock or a log coming down the Narrows. */
interface ZionTrailNarrowsObstacle {
  /** Lane, 0 to 2. */
  l: number;
  /** Position of its left edge along the river. */
  x: number;
  /** 1 for a log, 0 for a rock. */
  r: number;
  /** 1 once the raft has hit it. */
  h: number;
}

/** The strip picture's file as the scene clears it: 0 when it cannot be read. */
interface ZionTrailNarrowsFile {
  /** The open strip picture, or 0. */
  f?: ZionTrailFile | 0;
}

/** The functions of the Narrows scene. */
interface ZionTrailNarrowsScene {
  /** Shows the briefing, then starts the raft run. */
  narrows: () => void;
}

// ---- NAT

/** The compiled colour code (ZNAT.BIN): operation, table address, argument. */
type ZionTrailNatCode = (op: number, address: number, arg: number) => number;

/**
 * The colour interface as this scene builds it (`global.ZN`): a function that
 * sends one frame to the LCD, with the members the scene sets on it. The
 * loaders HYB.JS and HD.JS add the rest (see `ZionTrailNative`).
 */
interface ZionTrailNatNative {
  /** Sends a frame to the LCD; the first call answers below 0 on failure. */
  (frame?: number): number;
  /** The compiled colour code. */
  f: ZionTrailNatCode;
  /** The table the compiled code works on, or its address. */
  P: Int32Array | number;
  /** Takes the colour data that follows a picture's pixels in its file. */
  s: (file: ZionTrailReader, x: number, y: number) => void;
  /** The game screen's own `drawImage`, kept to be called by the new one. */
  d: ZionTrailCanvas['drawImage'];
  /** The game screen's own `clear`, kept to be called by the new one. */
  c: ZionTrailCanvas['clear'];
  /** Forgets the sprites noted for colouring. */
  r: () => void;
  /** Loads a sprite the plain way, without asking the colour code. */
  K: (name: string) => ZionTrailSprite;
  /** Draws a true-colour frame; wrapped to ease off while audio runs short. */
  T: (table: number, time?: number, end?: number) => void;
  /** The loader's own `T`, called by the wrapped one. */
  T1: (table: number, time?: number, end?: number) => void;
}

/**
 * A loader file (HYB.JS, HD.JS) once evaluated: called with the colour
 * interface, the game folder, a logger (0 for none) and the game's screen. It
 * answers "on", or "off: the reason".
 */
type ZionTrailNatLoader = (
  go: ZionTrailNatNative,
  D: string,
  B: 0,
  G: ZionTrailCanvas,
) => string;

/** The game's screen with what the colour code adds to it. */
interface ZionTrailNatCanvas extends ZionTrailCanvas {
  /** Marks a rectangle of the screen as interface, drawn in the UI colours. */
  ui: (x1: number, y1: number, x2: number, y2: number) => void;
}

/** `global` as this scene writes it. */
interface ZionTrailNatGlobal {
  /** The colour interface. */
  ZN: ZionTrailNatNative;
}

/** The functions of the colour start scene. */
interface ZionTrailNatScene {
  /** Starts the colour code when it can, then shows the title picture. */
  natInit: (startArg?: ZionTrailArg) => void;
}

// ---- NET

/** The functions of the scene `scene/NET.ts`. */
interface ZionTrailNetScene {
  /**
   * Opens the online scoreboard menu: the score to upload, passed on to the
   * upload screens as it is, and the entry the menu starts on.
   */
  uMenu: (score: ZionTrailArg, row: number) => void;
}

// ---- NETQ

/** The functions of the score code scene. */
interface ZionTrailNetqScene {
  /**
   * Shows a square code for `link`, under the title `title`. With `upload`
   * set the score is added to the link.
   */
  qr: (
    title: string,
    link: string,
    score: ZionTrailScore,
    upload?: number,
  ) => void;
  /** Shows the score as a code to type in on the page at `link`. */
  code: (score: ZionTrailScore, link: string) => void;
}

// ---- OOPS

/** The scene call that failed: scene name, function name and arguments. */
type ZionTrailOopsLast = [string, string, (ZionTrailArg[] | IArguments)?];

/** The functions of the Low memory scene. */
interface ZionTrailOopsScene {
  /** Shows the Low memory menu for the error `t`; `r` is the call to retry. */
  s: (reason: ZionTrailArg, lastScene?: ZionTrailOopsLast) => void;
}

// ---- PLACE

/**
 * A place beside the trail: picture, name, first and last leg it turns up on,
 * and the two things to do there.
 */
type ZionTrailPlaceKind = [string, string, number, number, string, string];

/** The functions of the place scene. */
interface ZionTrailPlaceScene {
  /** Takes the next place off the route and has its talk shown first. */
  place: () => void;
  /** Shows the menu of place `kind`; a random building when it is left out. */
  cabin: (kind?: number) => void;
}

// ---- QUEST

/** A job the party has been offered or has taken. */
interface ZionTrailQuest {
  /** Kind: 0 carry a package, 1 bring meat, 2 drive off attackers. */
  t: number;
  /** Fights won so far, for a job of kind 2. */
  h: number;
  /** For a job of kind 2: 1 for packs of creatures, 0 for a White Legs raid. */
  k: number;
  /** How much is wanted: fights to win, or pounds of meat. */
  n: number;
  /** Number of the stop the job ends at, for kinds 0 and 1. */
  s?: number;
  /** The reward: what it is (0 caps to 4 repair kits, 5 a weapon) and how many. */
  r: number[];
  /** 1 when the job pays caps only, with no perk. */
  c?: number;
}

/** The game state with the job as this scene keeps it in `ql`. */
interface ZionTrailQuestState extends Omit<ZionTrailState, 'ql'> {
  /** The job the party has taken, or 0. */
  ql: ZionTrailQuest | 0;
}

/** The functions of the quest scene. */
interface ZionTrailQuestScene {
  /** Shows the job the party has, with a way to give it up. */
  qmenu: (back: () => void) => void;
  /** Offers a job: a stranger's, or the town's when `town` is set. */
  qoffer: (back: () => void, town?: number) => void;
  /** Offers the job of the town the party is in. */
  work: (back: () => void) => void;
  /** Settles a delivery job when the party reaches its stop. */
  qstop: (back: () => void) => void;
  /** Counts a fight towards the job, then goes on to `next`. */
  qfight: (
    kind: number,
    next: string | ZionTrailCall,
    args?: ZionTrailArg[],
  ) => void;
}

// ---- SHOP

/** The game-state count a shop item adds to. */
type ZionTrailShopKey =
  'b' | 'f' | 'y' | 'w' | 'a' | 'i' | 'r' | 'p' | 'u' | 'k' | 'e' | 'g';

/** Something the shop sells. */
type ZionTrailShopItem = [
  /** Name. */
  string,
  /** Price of one, before the shop's price factor. */
  number,
  /** The game-state count it adds to. */
  ZionTrailShopKey,
];

/** The functions of the shop scene. */
interface ZionTrailShopScene {
  /**
   * Opens a shop. `price` multiplies every price; `first` is set for the
   * outfitter at the start, which insists on 200 lb of food; `done` is called
   * on leaving instead of going back to the stop; `list` gives the numbers of
   * the items on sale (all but brahmin when missing); `title` replaces the
   * heading.
   */
  shop: (
    price: number,
    first?: number,
    done?: () => void,
    list?: number[],
    title?: string,
  ) => void;
}

// ---- SITE

/** The functions of the cave scene. */
interface ZionTrailSiteScene {
  /** The cave: its talk first, then (with `seen` set) the menu outside it. */
  cave: (seen?: number) => void;
}

// ---- START

/** A party member as the start scene draws it. */
type ZionTrailStartMember = [
  /** Picture name. */
  string,
  /** x of the feet. */
  number,
  /** y of the feet. */
  number,
  /** Shadow size letter. */
  string,
  /** y of the shadow, when it is not under the feet. */
  number | undefined,
  /** Place in the party, 0 to 4. */
  number,
  /** Width code of the pose, added to the group picture number. */
  number,
];

/** A group of party members and the number of the picture that shows them. */
type ZionTrailStartGroup = [
  /** Number of the group picture. */
  number,
  /** The members it replaces. */
  ZionTrailStartMember[],
  /** Added to the picture's x, when given. */
  number?,
];

/** The weapon each party member holds, by place in the party. */
type ZionTrailStartWeapons = Record<number, [string, number, number]>;

/** The functions of the start scene. */
interface ZionTrailStartScene {
  /** Shows the main menu. */
  mainMenu: () => void;
  /** Shows the leaving picture after the outfitter, then starts the trail. */
  ready: () => void;
}

// ---- STOPS

/** The functions of the stops scene. */
interface ZionTrailStopsScene {
  /** Shows the menu of the stop the party is at. */
  stop: () => void;
  /** Arrives at the next stop; `text` is added to the arrival page. */
  arrive: (text?: string) => void;
  /** Buys 40 dirty water for 2 caps, then calls `back`. */
  fillUp: (back: () => void) => void;
}

/**
 * The game state read by a name made at run time: `XK()` and `XX()` give the
 * names of the crossroads fields (`ka`, `kb`, `xa`, `xb`).
 */
type ZionTrailRoadState = ZionTrailState & Record<string, number>;

// ---- STOPS2

/** The functions of the second stops scene. */
interface ZionTrailStops2Scene {
  /** Shows the river menu of stop `stop`. */
  river: (stop: number) => void;
  /** The Pitt: its talk first, then (with `seen` set) the open gate. */
  pitt: (seen?: number) => void;
  /** Takes a road at crossroads `stop`: 0 the left one, 1 the right one. */
  road: (stop: number, side: number) => void;
  /**
   * Walks down the bad road of crossroads `stop`. `step` is 0, 1 or 2 for how
   * far along, "a" to ask whether to press on and "g" to ask at the gate.
   */
  bad: (stop: number, step: number | string) => void;
}

// ---- TALK

/** A talk found in TALKS.TXT: its title and its text. */
type ZionTrailTalkFound = [string, string];

/** One speaker's part of a talk as written: who (a letter code), the words. */
type ZionTrailTalkPart = [string, string];

/** One line of a talk as shown: the speaker's number, the words. */
type ZionTrailTalkLine = [number, string];

/** An enemy of the coming fight (`ZEN`); the talk reads only its kind. */
interface ZionTrailTalkFoe {
  /** The kind of enemy, such as WL_KNIFE. */
  0: string;
}

/** What a name of the scene is cast to when it is set to 0 to free it. */
type ZionTrailTalkFreed = object | number;

/** The line being shown; empty until the first line of a talk. */
interface ZionTrailTalkState {
  /** All lines of the talk. */
  LN?: ZionTrailTalkLine[];
  /** Number of the line being shown. */
  i?: number;
  /** Called after the last line. */
  nx?: () => void;
  /** Title of the talk. */
  ttl?: string;
  /** The line being shown. */
  s?: ZionTrailTalkLine;
  /** Letter of the speaker's head picture (ART/HD_<letter>.IMG). */
  k?: string;
  /** Set when Dogmeat speaks: his mouth follows the barks. */
  dog?: boolean;
  /** The open head picture, or 0. Closed by `stopV` and before a redraw. */
  f?: ZionTrailFile | 0;
  /** 1 when the head is the game's own picture, with colour data after it. */
  o?: number;
  /** The mouth frame on screen. */
  mo?: number;
  /** The head's 36 byte table: eye and mouth boxes and the mouth frames. */
  m?: Uint8Array | 0;
  /** Timer of the blink. */
  bt?: number | void;
  /** Place in the mouth frame list. */
  si?: number;
  /** Time of the next mouth frame, in milliseconds. */
  nm?: number;
  /** Step of the blink. */
  st?: number;
  /** The screen the line was drawn for. */
  me?: ZionTrailScreen;
}

/** The functions of the talk scene. */
interface ZionTrailTalkScene {
  /** Shows talk `e`, then goes on to `n` with the arguments `c`. */
  zt: (
    talkName: string,
    next: string | ZionTrailCall,
    nextArgs?: ZionTrailArg[],
  ) => void;
  /** Stops the talk's timers and closes the head picture. */
  stopV: (keepHead?: number) => void;
}

// ---- TRADE

/** The functions of the trade scene. */
interface ZionTrailTradeScene {
  /** Meets Joshua Graham for the first time. */
  joshua: () => void;
  /**
   * Shows the swaps on offer. `back` is called to leave; `screen` is given
   * for Joshua's swaps and holds the extra fields of his menu.
   */
  tswap: (back: () => void, screen?: Partial<ZionTrailScreen>) => void;
  /** Shows the menu in Joshua's cave. */
  jvisit: () => void;
  /** Shows Joshua's swaps. */
  jtrade: () => void;
  /** Shows the things Joshua can be asked about. */
  jtalk: () => void;
}

/**
 * A good that can be swapped, by the name of its field in the game state:
 * parts, kits, ammo, dusters, pure water, stimpaks, RadAway.
 */
type ZionTrailTradeGood = 'p' | 'k' | 'a' | 'u' | 'w' | 'i' | 'r';

/** A swap on offer: the good and amount to get, the good and amount to give. */
type ZionTrailTradeSwap = [
  ZionTrailTradeGood,
  number,
  ZionTrailTradeGood,
  number,
];

// ---- TRAVEL

/** The travel scene's functions, as the core calls them through `ld`. */
interface ZionTrailTravelScene {
  /** Opens the trail menu. */
  tmenu: () => void;
  /** Shows the trail screen and starts the day timer. */
  trail: () => void;
  /** Leaves the current stop and goes back on the trail. */
  leave: () => void;
  /** Low-food warning; with an argument it opens the hunt-or-go-on menu. */
  lowf: (talkDone?: number) => void;
}

/** The trail screen: the walking party, the status lines and a notice box. */
interface ZionTrailTravelScreen extends ZionTrailScreen {
  /** Marks the screen as the trail screen. */
  tr: number;
  /** Title of the notice box that holds the trail, or 0 when there is none. */
  hold?: string | 0;
  /** What a press does once the notice box may be left. */
  nx?: () => void;
  /** Non-zero for a moment after the notice box appears, to ignore a press. */
  hw?: number;
  /** Key of the picture that is on screen, to skip redrawing it. */
  pv?: string;
}

/** Where a party member walks: party index, x, y, shadow size, shadow y. */
type ZionTrailTravelSpot = [number, number, number, string, number?];

/**
 * A party member on the trail: a group item (picture, x, y, shadow size,
 * shadow y) plus the party index, which is always there.
 */
type ZionTrailTravelMember = [string, number, number, string, number?, number?];

/** A group picture to try: its number, the members it shows, an x shift. */
type ZionTrailTravelGroup = [number, ZionTrailTravelMember[], number?];

// ---- VOL

/** The functions of the volume scene. */
interface ZionTrailVolScene {
  /** Shows the volume menu, with entry `row` chosen. */
  volMenu: (row?: number) => void;
  /** Stops a sound preview; starts the menu music again when `music` is set. */
  stopV: (music?: number) => void;
}

// ---- WRECK

/**
 * One thing a search can turn up, a record of WRD.TXT: its chance in 100,
 * its kind, two numbers for the kind (mostly the least and the most found),
 * the text shown, and a second text or a cause of death.
 *
 * The kinds: "c" caps, "a" ammo, "h" someone is hurt, "x" radiation, "k" a
 * repair kit or a spare part, "w" a weapon, "n" nothing; any other kind is
 * the name of the game-state count the find is added to.
 */
type ZionTrailWreckFind = [number, string, number, number, string, string?];

/** The place being searched: its picture and its title. */
type ZionTrailWreckPlace = [string | string[], string];

/** The game state read by the name of one of its counts. */
type ZionTrailWreckCounts = ZionTrailState & Record<string, number>;

/** The functions of the wreck search scene. */
interface ZionTrailWreckScene {
  /** Searches place `n` with table `a`, `o` picking the first or second list. */
  srch: (
    place: ZionTrailWreckPlace,
    tableNumber: number,
    listNumber: number,
  ) => void;
}
