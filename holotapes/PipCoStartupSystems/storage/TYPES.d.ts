/**
 * Types for PIP-CO Startup Systems.
 *
 * The holotape replaces the Pip-Boy's boot animation with a video the user
 * picked. Four scripts share these names: the menu (`APPMAIN.ts`), the hook
 * that stays in memory (`STARTUP_RUNTIME.ts`), the loader that starts the hook
 * after the Pip-Boy wakes (`STARTUP_WAKE.ts`) and the player that is read from
 * the SD card for each boot (`STARTUP_PLAYER.ts`).
 */

/** The Pip-Boy's own boot animation; it returns a promise when it is async. */
type PipCoBootAnimation = () => Promise<void> | undefined;

/** The saved choice, as read from `SELECT.JSON`. */
interface PipCoSelection {
  /** Index of the chosen startup, `-1` for the Default Bootup. */
  startup: number;
  /** File name of a custom bootup (a startup with an index above the built-in ones). */
  file?: string;
}

/** Where a video is drawn on the 480x320 screen. */
interface PipCoVideoPosition {
  /** Left edge in pixels. */
  x: number;
  /** Top edge in pixels. */
  y: number;
}

/** `[x, y, seconds]` of the video on a startup's own screen. */
type PipCoVideoInfo = [number, number, number];

/** What the menu may call on a runtime that an older release left in memory. */
interface PipCoRuntimeHook {
  /** Puts the Pip-Boy's own boot animation and sound call back. */
  restore: () => void;
}

/** What the menu may call on a wake loader that is still waiting. */
interface PipCoWakeHook {
  /** Stops the loader from starting the runtime. */
  cancel: () => void;
}

/** The state the runtime hook keeps for the player. */
interface PipCoRuntimeState {
  /** The Pip-Boy's own boot animation. */
  b?: PipCoBootAnimation;
  /** The Pip-Boy's own `audioStart`. */
  a?: PipAudioStartFunction;
  /** `1` while the player owns the video. */
  m: number;
  /** `1` to swallow the screen-on sound once. */
  c: number;
}

/** The Pip-Boy's own `audioStart`, as the runtime keeps and calls it. */
type PipAudioStartFunction = PipController['audioStart'];

/** The function the player file evaluates to; it plays the chosen startup. */
type PipCoPlayerFactory = (
  state: PipCoRuntimeState,
  basePath: string,
) => Promise<void> | undefined;
