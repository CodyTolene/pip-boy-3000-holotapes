/**
 * Types for Atomic GB.
 *
 * This build is the Phase 1 device diagnostic, so the only records are the
 * ones the diagnostic keeps while it measures memory and SD card reads. The
 * native emulator types get added here with the native core.
 */

/** One buffer from the planned emulator memory set. */
interface AtomicGBPlanItem {
  /** Short label printed on the report line. */
  n: string;
  /** Size in bytes that has to be allocated as one flat block. */
  b: number;
}

/** State of the SD read timing test while it runs across timeouts. */
interface AtomicGBSdRun {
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
