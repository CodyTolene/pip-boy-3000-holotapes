/**
 * Hanafuda (Koi-Koi) shared types.
 *
 * Cards are plain numbers 0-47: `id >> 2` is the month (0 = January / Pine)
 * and `id & 3` is the card's slot within that month, matching the order of
 * the art in CARDS.BIN. Every scene file is an uninvoked function expression
 * that APP.JS evaluates from the SD card, so keep every annotation erasable.
 */

/** Scene file names, relative to HOLO/HANAFUDA/. */
interface HanaScenes {
  /** Title screen and match setup. */
  TITLE: string;
  /** The card table: a whole match of Koi-Koi. */
  GAME: string;
  /** How to play and the yaku reference. */
  HELP: string;
}

/** The shared object APP.JS hands to every scene. */
interface HanaApp {
  /** Scene file names. */
  scenes: HanaScenes;
  /** Months (rounds) in a match: 3, 6 or 12. Kept between scenes. */
  months: number;
  /** Queues a scene change for the next event loop turn. */
  go: (file: string) => void;
  /** Reads card `id`'s image string, or undefined if it cannot be read. */
  img: (id: number) => string | undefined;
  /** Draws card `id` face up with its top-left corner at x, y. */
  card: (id: number, x: number, y: number) => void;
  /** Draws a face-down card back of the given size. */
  back: (x: number, y: number, w: number, hh: number) => void;
}

/** The handle a scene returns so APP.JS can tear it down. */
interface HanaScene {
  /** Releases the scene's listeners and timers. */
  remove: () => void;
}

/** A scene file: an uninvoked function expression APP.JS evaluates. */
type HanaSceneFactory = (app: HanaApp) => HanaScene;
