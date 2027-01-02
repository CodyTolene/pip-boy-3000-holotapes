/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
/**
 * The file every `npm run upload` writes, for someone to send along when an
 * upload fails on a computer or a Pip-Boy that isn't at hand.
 *
 * It holds what the script did and what came back, never what is in the
 * uploaded files.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Longest piece of one answer or printed line that is kept. */
const maxLineLength = 300;

/** Shortens text for the log, and leaves file contents out of it. */
export function tidyForLog(text: string): string {
  // Files travel as base64, so a long run of its characters is file content.
  const safe = text.replace(/[A-Za-z0-9+/=]{60,}/g, '[data]');
  return safe.length > maxLineLength
    ? `${safe.slice(0, maxLineLength)}... (${text.length} characters)`
    : safe;
}

/**
 * What to log for a line the Pip-Boy printed by itself, or `null` for one that
 * says nothing new: an empty prompt or result, or an answer that is logged with
 * its command.
 */
export function describePrinted(line: string): string | null {
  const text = [...line]
    .filter((ch) => ch >= ' ')
    .join('')
    .trim();

  if (text.includes('var __m=')) {
    return `[sent a command of ${text.length} characters back]`;
  }
  if (['', '>', '=undefined'].includes(text) || text.includes('<<<PB:')) {
    return null;
  }
  return tidyForLog(text);
}

/** A log file that is complete up to the last line, even if the script dies. */
export class UploadLog {
  public constructor(directory: string) {
    const started = new Date();
    const stamp = started.toISOString().slice(0, 19).replaceAll(':', '-');
    mkdirSync(directory, { recursive: true });
    this.filePath = path.join(directory, `upload-${stamp}.txt`);
    this.started = started.getTime();
    writeFileSync(this.filePath, '');
  }

  public readonly filePath: string;
  private readonly started: number;

  /**
   * Adds text, each line with the seconds since the log was started. A line
   * that can't be written is dropped: a full disk is no reason to stop an
   * upload halfway.
   */
  public write(text: string): void {
    const seconds = ((Date.now() - this.started) / 1000).toFixed(3).padStart(8);
    const lines = text
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => `${seconds}  ${line}\n`);
    try {
      appendFileSync(this.filePath, lines.join(''));
    } catch {
      // Nothing useful to do about it here.
    }
  }
}
