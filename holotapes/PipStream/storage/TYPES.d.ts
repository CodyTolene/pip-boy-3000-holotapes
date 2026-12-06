/**
 * Types for PipStream.
 *
 * The holotape is the receiving end of a PC screen streamer. The companion
 * app (https://github.com/AidansLab/PipStreamApp) captures the screen,
 * dithers it to the Pip-Boy's 4 grey levels (or sends full RGB565 colour)
 * and calls the functions on
 * `Pip.CURRENT` over USB: `cfg()` once, then either turbo sessions (the
 * native code receives the compressed stream straight from the USB
 * hardware), `d()` per packet of the compressed stream, or `b()` per band of
 * changed rows and `e()` per frame.
 */

/**
 * Stream geometry, sent by the PC streamer in `cfg()`: always the full
 * 480x320 screen (W 480, H 320, S 1, X 0, Y 0). Frames are 2bpp msb-first
 * (the native format of `h`), 120 bytes per row, unless `B` asks for
 * colour.
 *
 * With `C` set frames arrive as a compressed stream that the native decoder
 * (PIPDEC.BIN) draws straight to the LCD. Otherwise (row mode) bands of
 * rows are copied into `h.buffer` and flipped.
 */
interface PipStreamConfig {
  /** Source width in pixels (multiple of 4). */
  W: number;
  /** Source height in pixels. */
  H: number;
  /** Upscale factor on the device (always 1 since 1.1). */
  S: number;
  /** Left edge on screen. */
  X: number;
  /** Top edge on screen. */
  Y: number;
  /**
   * 1 = defer flips until `e()` ends the frame (no tearing), 0 = flip each
   * band as soon as it arrives (lower latency). Ignored for the compressed
   * stream, which draws straight to the LCD.
   */
  D: 0 | 1;
  /** 1 = compressed stream (needs PIPDEC.BIN). */
  C?: 0 | 1;
  /**
   * With `C`: 1 = receive it in turbo sessions instead of `d()` packets.
   * The holotape runs PipDecoder op 3 back to back from timeouts until the
   * PC quits, then prints TURBO OFF (or TURBO ERR n on an error).
   */
  T?: 0 | 1;
  /**
   * Bits per pixel: 2 (default) = the theme's 4 shades; 16 = full RGB565
   * colour (plain, compressed 'R' or 2x2 VQ 'V' frames). Colour needs `C`
   * and `T`.
   */
  B?: 2 | 16;
  /** With `T`: turbo session length in ms (100-900, default 300). */
  L?: number;
  /**
   * With `B` 16 and `T`: 1 = frames come as 2x2 VQ ('V' frames: a codebook
   * of 2x2 blocks and an index per changed block), so the palette buffer
   * holds the codebook plus a row buffer.
   */
  VQ?: 0 | 1;
}

/**
 * The native code from PIPDEC.BIN, called as `dec(op, table, 0)` where
 * `table` is the address of an Int32Array laid out as:
 * [0] stream address, [1] stream length, [2] palette address (RGB565; 2bpp:
 * 4 for even screen rows, then 4 for odd; VQ: the codebook), [3]
 * units per row (bytes; RGB565 pixels at 16bpp), [4] rows, [5] screen x, [6] screen y, [10] frame byte
 * offset the stream starts at, [11] turbo session length in ms, [12] out:
 * frames drawn in the session, [7]/[8]/[9] pause timing (op 3: last
 * session's USB hand-back and start in us, JS time between sessions in
 * 0.1 ms; sent to the PC as a "PS" line), [13] bits per pixel (2 or 16).
 * Op 0 draws the stream at [0] to the LCD. Op 3 runs a turbo session: it
 * takes the USB data endpoint from Espruino, receives and draws frames, and
 * hands USB back; returns 0 (time up), 1 (PC quit) or a negative error
 * (-2 USB send busy: retry). The protocol is described in the source.
 * Source: storage/PIPDEC.c (build steps in its header).
 */
type PipDecoder = (op: number, table: number, unused: number) => number;

/** The app object, with the entry points the PC streamer calls. */
interface PipStreamApp extends HolotapeApp {
  /**
   * Starts streaming with the given geometry; prints READY, or NODEC when
   * a compressed stream was asked for and the decoder could not load.
   */
  cfg: (c: PipStreamConfig) => void;
  /** Draws a band of rows starting at source row `y`; acks 'K'. */
  b: (y: number, data: string) => void;
  /** Ends a frame (flushes deferred flips); acks 'K'. */
  e: () => void;
  /**
   * Draws one packet of the compressed stream: a 2-byte little-endian frame
   * offset, then stream ops. Returns 0 when drawn, 1 if out of memory, 2 if
   * no decoder is loaded. Sent as Espruino EVAL packets, which ack on their
   * own, so this writes nothing.
   */
  d: (s: string) => number;
  /** Present (true) when the holotape supports turbo sessions. */
  tb: boolean;
  /** Present (true) when the holotape supports full colour (`B` 16). */
  co: boolean;
  /**
   * Present (true) when the decoder takes compressed RGB565 ('R' turbo
   * frames: pixels as small colour differences, repeats or raw values).
   */
  rq: boolean;
  /** Present (true) when the decoder takes 2x2 VQ ('V' turbo frames). */
  vq: boolean;
  /** Stops streaming and returns to the waiting screen; prints STOPPED. */
  stop: () => void;
}
