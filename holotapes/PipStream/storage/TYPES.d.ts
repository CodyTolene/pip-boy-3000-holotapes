/**
 * Types for PipStream.
 *
 * The holotape is the receiving end of a PC screen streamer. The companion
 * app (https://github.com/AidansLab/PipStreamApp) captures the screen,
 * dithers it to the Pip-Boy's 4 grey levels and calls the functions on
 * `Pip.CURRENT` over the USB console: `cfg()` once, then `b()` per band of
 * changed rows and `e()` per frame. Every call answers with a 'K' byte so
 * the PC can keep a fixed number of lines in flight.
 */

/**
 * Stream geometry, sent by the PC streamer in `cfg()`. Frames are 2bpp
 * msb-first (the native format of `h`), `W / 4` bytes per row.
 *
 * Full-screen 1x (W 480, S 1) is copied straight into `h.buffer`. A
 * fractional S is drawn into `h` with `h.drawImage` (native but per-pixel,
 * ~0.2s per full frame). Both flip by row band. A whole-number S above 1 is
 * drawn with `Pip.blitImage` straight to the LCD.
 */
interface PipStreamConfig {
  /** Source width in pixels (multiple of 4). */
  W: number;
  /** Source height in pixels. */
  H: number;
  /** Upscale factor on the device (whole or fractional). */
  S: number;
  /** Left edge on screen. */
  X: number;
  /** Top edge on screen. */
  Y: number;
  /**
   * 1 = defer flips until `e()` ends the frame (no tearing), 0 = flip each
   * band as soon as it arrives (lower latency). Ignored for blitImage
   * geometries, which draw straight to the LCD.
   */
  D: 0 | 1;
}

/** The app object, with the entry points the PC streamer calls. */
interface PipStreamApp extends HolotapeApp {
  /** Starts streaming with the given geometry; prints READY. */
  cfg: (c: PipStreamConfig) => void;
  /** Draws a band of rows starting at source row `y`; acks 'K'. */
  b: (y: number, data: string) => void;
  /** Ends a frame (flushes deferred flips); acks 'K'. */
  e: () => void;
  /** Stops streaming and returns to the waiting screen; prints STOPPED. */
  stop: () => void;
}
