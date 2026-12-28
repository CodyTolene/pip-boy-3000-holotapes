/**
 * PipCo Idle Frameworks shared types.
 *
 * Scene files are uninvoked function expressions. Keep annotations erasable.
 */

/** CONFIG.JSON shape used by the settings UI (APP.ts). */
interface PipCoIdleAppConfig {
  enabled: number;
  mesEnabled: number;
  mesFile: string;
}

/** CONFIG.JSON shape as read by the background SERVICE. */
interface PipCoIdleServiceConfig {
  enabled: number;
  providerEnabled: number;
  providerFile: string;
}

/** Packed 2bpp image object drawn with h.drawImage. */
interface PipCoIdleImage {
  width: number;
  height: number;
  bpp: number;
  transparent: number;
  buffer: string;
}

/** Active screensaver / provider renderer handle. */
interface PipCoIdleRenderer {
  stop?: () => void;
}

/** Ignore/log helper passed into renderer factories. */
type PipCoIdleIgnoreError = (message: string) => void;

/**
 * Eval'd scene factory. Many loaders zero the variable after call for GC,
 * so call sites often use `| 0`.
 */
interface PipCoIdleFactory {
  (...args: PipValue[]): PipValue;
  apply(thisArg: undefined, argsArray: PipValue[]): PipValue;
}

/** Background idle service installed on `global.__PipCoIdleService`. */
interface PipCoIdleService {
  version: string;
  enabled: number;
  providerEnabled: number;
  providerFile: string;
  last: number;
  active: number;
  preview: number;
  runner: number;
  run: PipCoIdleRenderer | 0 | undefined;
  claimInputs?: (() => void) | undefined;
  stop: (returnToMenu: number) => void;
  play: (preview?: number | boolean, variant?: number) => void;
  playProvider: (preview?: number | boolean, fileName?: string) => void;
  destroy: () => void;
}

/** Wake watcher installed on `global.__PipCoIdleWake`. */
interface PipCoIdleWake {
  destroy: () => void;
}

/** Mesmetron module surface used by MESIDLE. */
interface PipCoIdleMesmetronModule {
  init: (mode: number) => void;
  draw: (g: Graphics) => void;
  remove?: () => void;
}

/** One pipe of the PIP-PIPES and PIP-BALL PIPES screensavers (PIPESRUN.ts). */
interface PipCoIdlePipesPipe {
  /** Grid point where its current straight run started. */
  i: number;
  j: number;
  k: number;
  /** Direction of the run (0-5: +x -x +y -y +z -z), -1 = none. */
  d: number;
  /** Length of the run in grid steps. */
  L: number;
  /** How far along the run it has grown, in grid steps. */
  u: number;
  /** Runs left before the pipe ends. */
  n: number;
  /** How far the run starts and ends short of its grid points (room for a ball joint). */
  a: number;
  b: number;
  /** Joint at the start and at the end of the run (1 = ball, 2 = elbow). */
  ka: number;
  kb: number;
  /** Paint (0-3). */
  c: number;
  /** Number of this run and of the run before. */
  r: number;
  pr: number;
  /** Grid step of the run it is growing in, and its kept piece (-1 = none). */
  cu: number;
  s: number;
  /** Which way the run points on the screen (a unit vector; 9 = straight at us). */
  ax: number;
  ay: number;
}
