/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
/**
 * Talks to a Pip-Boy 3000 over a serial link, the same way pip-boy.com does.
 *
 * The link is an interface rather than a real port, so the self-test can run
 * the whole upload against an in-memory fake device.
 */
import { randomBytes } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';
import { crc32 } from 'node:zlib';

import { describePrinted, tidyForLog } from './log.ts';
import {
  boardExpression,
  crcBlockBytes,
  crcBlocksExpression,
  deviceDirname,
  deviceInfoExpression,
  deviceLogExpression,
  encodeChunks,
  enterFileTransferModeExpression,
  exitFileTransferModeExpression,
  extractJsonAfterMarker,
  fileTransferStatusExpression,
  initFileExpression,
  markerFor,
  maxChunksPerBatch,
  mkdirParentsExpression,
  normalizeDevicePath,
  osStateExpression,
  restartDeviceExpression,
  restartOsExpression,
  statSizeExpression,
  wrapEval,
  appendExpression,
  type DeviceInfo,
  type DeviceResponse,
  type OsState,
} from './protocol.ts';

/** The byte transport under the uploader: a real port or the test fake. */
export interface SerialLink {
  /** Closes the link. */
  close(): Promise<void>;
  /** Registers the listener that receives every chunk the device sends. */
  onData(listener: (chunk: Uint8Array) => void): void;
  /**
   * Sends bytes and resolves once they have been handed over. This can take
   * as long as the device is busy, because it stops accepting bytes when its
   * input buffer is full.
   */
  write(data: Uint8Array): Promise<void>;
}

/** Options for one evaluated command. */
export interface EvalOptions {
  /**
   * Send Ctrl-C first when the command before this one was never answered, to
   * clear whatever the REPL was left holding. Defaults to true.
   */
  interruptIfStuck?: boolean;
  /** What the command is for, in the log. */
  label?: string;
}

/** Waiting times that the self-test shortens. */
export interface DeviceTimings {
  /** How long the first command waits, which covers a device still booting. */
  firstAnswerMs?: number;
  /** How long the OS gets to finish starting. */
  osStartMs?: number;
  /** Time between two looks at the OS state. */
  pollMs?: number;
  /**
   * How long one write may take. The device's watchdog restarts it after about
   * 11 seconds without a break, so a longer wait than that is never a device
   * that is only busy.
   */
  writeMs?: number;
}

/** Upload progress for one file. */
export interface WriteProgress {
  totalBytes: number;
  writtenBytes: number;
}

/** Outcome of reading a file back from the device after writing it. */
export interface VerifyResult {
  /** How the CRC comparison went; `skipped` means only the size was checked. */
  crc: 'match' | 'mismatch' | 'skipped';
  /** Why the file failed, or why the CRC was skipped. */
  detail: string;
  /** Size the device reports for the file. */
  deviceSize: number;
  /** True when the size matches and the CRC did not mismatch. */
  ok: boolean;
}

/** The answer to the restart command. */
interface RestartResult {
  ok?: boolean;
  rebooting?: boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** CRC-32 values are compared unsigned whichever way the device reports them. */
function unsigned32(value: number): number {
  return value < 0 ? value + 4294967296 : value;
}

export class PipBoyDevice {
  /** `trace` receives a line of text for everything sent and received. */
  public constructor(
    link: SerialLink,
    timings: DeviceTimings = {},
    trace?: (line: string) => void,
  ) {
    this.link = link;
    this.trace = trace;
    this.timings = {
      firstAnswerMs: 10000,
      osStartMs: 15000,
      pollMs: 250,
      writeMs: 15000,
      ...timings,
    };
    this.link.onData((chunk) => {
      const text = this.decoder.write(Buffer.from(chunk));
      this.rxBuffer += text;
      this.tracePrinted(text);
    });
  }

  private readonly decoder = new StringDecoder('utf8');
  private readonly link: SerialLink;
  private readonly timings: Required<DeviceTimings>;
  private readonly trace: ((line: string) => void) | undefined;
  /** The line the device is in the middle of printing, for the log. */
  private printedLine = '';
  private rxBuffer = '';
  /** True after a command that got no answer, until one does. */
  private unanswered = false;
  /** True while a write that ran out of time is still waiting in the link. */
  private writeStuck = false;

  /**
   * Confirms a Pip-Boy 3000 is answering. Returns the board name the device
   * reported, or `null` when it gave none.
   *
   * No Ctrl-C is sent unless the first question goes unanswered. A device that
   * is still booting answers once it is done, while a Ctrl-C would stop the
   * boot halfway and leave the OS broken until the next restart.
   */
  public async connect(): Promise<string | null> {
    let response: DeviceResponse<string | null> = { ok: false };
    for (let attempt = 0; attempt < 4 && !response.ok; attempt += 1) {
      response = await this.evalJson<string | null>(
        boardExpression(),
        attempt === 0 ? this.timings.firstAnswerMs : 3000,
        { label: 'ask for the board name' },
      );
    }

    if (!response.ok) {
      throw new Error(
        `The device did not answer (${response.error ?? 'no response'}). ` +
          'Check that it is a Pip-Boy 3000, that it is awake, and that no ' +
          'other program (pip-boy.com, the Espruino IDE) has the port open.',
      );
    }

    const board =
      typeof response.value === 'string' ? response.value.trim() : '';
    if (board.toUpperCase() === 'PIPBOY') {
      throw new Error(
        'Connected device is a Pip-Boy 3000 Mk V, but these holotapes are ' +
          'for the Pip-Boy 3000.',
      );
    }

    return board.length > 0 ? board : null;
  }

  /**
   * Waits for the OS to finish starting, restarts it when it is not running
   * normally, and turns echo off so the device does not send every command
   * back. Returns false when the OS still does not look ready, which an upload
   * can try to work with.
   */
  public async prepareOs(
    onStatus: (message: string) => void,
  ): Promise<boolean> {
    let state = await this.waitForOs();

    if (state !== 'ready') {
      onStatus('The Pip-Boy is not on its normal screen. Restarting it...');
      await this.evalJson<boolean>(restartOsExpression(), 10000, {
        label: 'restart the OS',
      });
      await sleep(this.timings.pollMs * 2);
      state = await this.waitForOs();
    }

    await this.evalJson<null>('echo(0)', 5000, { label: 'turn echo off' });
    return state === 'ready';
  }

  /** Versions, memory, and what the OS is doing, or `null` if it can't say. */
  public async readInfo(): Promise<DeviceInfo | null> {
    const response = await this.evalJson<DeviceInfo>(
      deviceInfoExpression(),
      5000,
      { label: 'read the OS state' },
    );
    return response.value ?? null;
  }

  /** The end of the OS's own log file, or `null` when it can't be read. */
  public async readOsLog(): Promise<string | null> {
    const response = await this.evalJson<string>(
      deviceLogExpression(2000),
      5000,
      { label: 'read the end of LOGS/log.txt' },
    );
    return response.value ?? null;
  }

  /**
   * Evaluates an expression on the device and returns its JSON result.
   *
   * A device-side exception or a missing answer comes back as `ok: false`
   * rather than a rejection, so callers can decide whether it is fatal. It
   * does reject when the device stops accepting the command itself.
   */
  public async evalJson<T>(
    expression: string,
    timeoutMs = 10000,
    options: EvalOptions = {},
  ): Promise<DeviceResponse<T>> {
    if (!this.trace) return this.evaluate<T>(expression, timeoutMs, options);

    const started = Date.now();
    const elapsed = (): string => `${Date.now() - started} ms`;
    this.trace(`> ${options.label ?? 'command'}`);

    try {
      const response = await this.evaluate<T>(expression, timeoutMs, options);
      const answer = tidyForLog(JSON.stringify(response.value) ?? '');
      this.trace(
        response.ok
          ? `< ${elapsed()}  ${answer}`
          : `< ${elapsed()}  FAILED: ${tidyForLog(response.error ?? 'no reason given')}`,
      );
      return response;
    } catch (error) {
      this.trace(`< ${elapsed()}  STOPPED: ${String(error)}`);
      throw error;
    }
  }

  private async evaluate<T>(
    expression: string,
    timeoutMs: number,
    options: EvalOptions,
  ): Promise<DeviceResponse<T>> {
    const markerId = randomBytes(6).toString('hex');
    const marker = markerFor(markerId);

    if (this.unanswered && (options.interruptIfStuck ?? true)) {
      this.trace?.('  Ctrl-C first, because the last command got no answer');
      await this.writeLine('\x03');
      await sleep(this.timings.pollMs);
    }

    const staleMarker = this.rxBuffer.lastIndexOf('<<<PB:');
    if (staleMarker !== -1) {
      this.rxBuffer = this.rxBuffer.slice(staleMarker);
    }

    await this.writeLine(wrapEval(expression, markerId));

    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const scan = extractJsonAfterMarker(this.rxBuffer, marker);
      this.rxBuffer = scan.rest;
      if (scan.json === null) {
        await sleep(5);
        continue;
      }

      this.unanswered = false;
      try {
        return JSON.parse(scan.json) as DeviceResponse<T>;
      } catch (error) {
        return { ok: false, error: `Failed to parse JSON: ${String(error)}` };
      }
    }

    this.unanswered = true;
    // Whatever it was in the middle of printing may say why.
    this.tracePrinted('\n');
    return { ok: false, error: 'Timed out waiting for device response' };
  }

  /** Size of a file on the device; 0 when it does not exist. */
  public async fileSize(
    devicePath: string,
    timeoutMs = 10000,
  ): Promise<number> {
    const fullPath = normalizeDevicePath(devicePath);
    const response = await this.evalJson<number>(
      statSizeExpression(fullPath),
      timeoutMs,
      { label: `size of ${fullPath}` },
    );

    if (!response.ok) {
      throw new Error(response.error ?? `Failed to stat ${fullPath}.`);
    }

    const size = response.value ?? 0;
    if (!Number.isInteger(size) || size < 0) {
      throw new Error(`Device returned an invalid size for ${fullPath}.`);
    }

    return size;
  }

  /**
   * Writes a file to the SD card, replacing any file already at that path.
   *
   * Parent directories are created, the file is truncated, then the content
   * is appended in batches of base64 chunks. When a batch is not acknowledged
   * the device is asked for the file size: if the batch did land the upload
   * carries on, if nothing landed the batch is halved and resent, and anything
   * else is an error because the file is in an unknown state.
   */
  public async writeFile(
    devicePath: string,
    bytes: Uint8Array,
    onProgress?: (progress: WriteProgress) => void,
  ): Promise<void> {
    const fullPath = normalizeDevicePath(devicePath);
    const parentPath = deviceDirname(fullPath);

    const mkdirResponse = await this.evalJson<boolean>(
      mkdirParentsExpression(parentPath),
      10000,
      { label: `make sure ${parentPath} exists` },
    );
    if (!mkdirResponse.ok) {
      throw new Error(
        mkdirResponse.error ?? `Failed to create directory ${parentPath}.`,
      );
    }

    const initResponse = await this.evalJson<boolean>(
      initFileExpression(fullPath),
      10000,
      { label: `create ${fullPath}` },
    );
    if (!initResponse.ok) {
      throw new Error(
        initResponse.error ?? `Failed to initialize ${fullPath}.`,
      );
    }

    const { chunks, lengths } = encodeChunks(bytes);
    const totalBytes = bytes.length;
    let writtenBytes = 0;
    let chunksPerBatch = Math.min(maxChunksPerBatch, chunks.length);
    let chunkIndex = 0;

    onProgress?.({ totalBytes, writtenBytes });

    while (chunkIndex < chunks.length) {
      const batchChunkCount = Math.min(
        chunksPerBatch,
        chunks.length - chunkIndex,
      );
      const batchByteLength = lengths
        .slice(chunkIndex, chunkIndex + batchChunkCount)
        .reduce((total, length) => total + length, 0);

      const response = await this.evalJson<boolean>(
        appendExpression(
          fullPath,
          chunks.slice(chunkIndex, chunkIndex + batchChunkCount),
        ),
        20000,
        {
          label: `append ${batchByteLength} B at ${writtenBytes} of ${totalBytes}`,
        },
      );

      if (!response.ok) {
        const deviceSize = await this.fileSize(fullPath, 8000);

        if (deviceSize === writtenBytes + batchByteLength) {
          // The batch landed and only its acknowledgement was lost.
        } else if (deviceSize === writtenBytes && batchChunkCount > 1) {
          chunksPerBatch = Math.max(1, Math.floor(batchChunkCount / 2));
          continue;
        } else {
          throw new Error(
            response.error ?? `Failed to write chunk to ${fullPath}.`,
          );
        }
      }

      writtenBytes += batchByteLength;
      chunkIndex += batchChunkCount;
      onProgress?.({ totalBytes, writtenBytes });
    }
  }

  /**
   * Reads a file's size and per-block CRC-32 back from the device and
   * compares them with the bytes that were sent.
   *
   * A size mismatch or a CRC mismatch fails the file. If the firmware cannot
   * compute the CRC, or that command fails, the size check stands alone and
   * the result says so.
   */
  public async verifyFile(
    devicePath: string,
    bytes: Uint8Array,
  ): Promise<VerifyResult> {
    const fullPath = normalizeDevicePath(devicePath);
    const deviceSize = await this.fileSize(fullPath);

    if (deviceSize !== bytes.length) {
      return {
        crc: 'skipped',
        detail: `size is ${deviceSize} bytes on the device, expected ${bytes.length}`,
        deviceSize,
        ok: false,
      };
    }

    const expected: number[] = [];
    for (let offset = 0; offset < bytes.length; offset += crcBlockBytes) {
      expected.push(crc32(bytes.subarray(offset, offset + crcBlockBytes)));
    }

    const response = await this.evalJson<number[] | null>(
      crcBlocksExpression(fullPath, expected.length + 1),
      30000 + expected.length * 250,
      { label: `CRC-32 of ${fullPath}` },
    );

    if (!response.ok) {
      return {
        crc: 'skipped',
        detail: `CRC not checked (${response.error ?? 'no response'})`,
        deviceSize,
        ok: true,
      };
    }

    if (!Array.isArray(response.value)) {
      return {
        crc: 'skipped',
        detail: 'CRC not checked (firmware has no E.CRC32 or E.openFile)',
        deviceSize,
        ok: true,
      };
    }

    const actual = response.value.map(unsigned32);
    if (actual.length !== expected.length) {
      return {
        crc: 'mismatch',
        detail: `device hashed ${actual.length} blocks, expected ${expected.length}`,
        deviceSize,
        ok: false,
      };
    }

    const badBlock = expected.findIndex(
      (value, index) => value !== actual[index],
    );
    if (badBlock !== -1) {
      return {
        crc: 'mismatch',
        detail: `CRC-32 differs in the block at byte ${badBlock * crcBlockBytes}`,
        deviceSize,
        ok: false,
      };
    }

    return { crc: 'match', detail: '', deviceSize, ok: true };
  }

  /**
   * Best effort: frees the device's memory and CPU for the transfer and shows
   * a status screen. An upload still proceeds if the device cannot do this.
   */
  public async beginFileTransferMode(
    statusLines: readonly string[],
  ): Promise<void> {
    await this.evalJson<object>(enterFileTransferModeExpression(), 15000, {
      label: 'enter file transfer mode',
    });
    await this.setFileTransferStatus(statusLines);
  }

  /** Best effort: updates the status screen shown during the transfer. */
  public async setFileTransferStatus(
    statusLines: readonly string[],
  ): Promise<void> {
    await this.evalJson<object>(
      fileTransferStatusExpression(statusLines),
      5000,
      { label: `show "${statusLines.slice(1).join(' ')}"` },
    );
  }

  /** Best effort: restores normal operation without rebooting. */
  public async endFileTransferMode(): Promise<void> {
    await this.evalJson<object>(exitFileTransferModeExpression(), 8000, {
      label: 'leave file transfer mode',
    });
  }

  /** Asks the device to reboot. Resolves to whether it agreed to. */
  public async reboot(): Promise<boolean> {
    const response = await this.evalJson<RestartResult>(
      restartDeviceExpression(150),
      1500,
      { label: 'reboot' },
    );

    return (
      response.ok &&
      response.value?.ok === true &&
      response.value.rebooting === true
    );
  }

  public async close(): Promise<void> {
    await this.link.close();
  }

  /**
   * Polls the OS state until it has been the same twice in a row and is not
   * `starting`. Two, because the OS goes back to loading a page right after its
   * first one when the mode switch is not on STATS.
   */
  private async waitForOs(): Promise<OsState> {
    const deadline = Date.now() + this.timings.osStartMs;
    let last: OsState = 'starting';

    while (Date.now() < deadline) {
      const response = await this.evalJson<OsState>(
        osStateExpression(),
        Math.max(1, deadline - Date.now()),
        { interruptIfStuck: false, label: 'is the OS ready?' },
      );
      const state = response.ok && response.value ? response.value : 'starting';
      if (state === last && state !== 'starting') return state;
      last = state;
      await sleep(this.timings.pollMs * 2);
    }

    return 'starting';
  }

  /** Logs each line the device prints that isn't an answer. */
  private tracePrinted(text: string): void {
    if (!this.trace) return;

    const lines = (this.printedLine + text).split('\n');
    this.printedLine = lines.pop() ?? '';
    for (const line of lines) {
      const described = describePrinted(line);
      if (described) this.trace(`  Pip-Boy: ${described}`);
    }
  }

  /**
   * Sends one line. The link has no time limit of its own, so a device that
   * stops reading would otherwise hold the upload forever without a word.
   */
  private async writeLine(line: string): Promise<void> {
    const message =
      'The Pip-Boy stopped accepting data. Restart it, wait for its menu, ' +
      'then upload again.';
    if (this.writeStuck) throw new Error(message);

    const write = this.link.write(Buffer.from(`${line}\r\n`, 'utf8'));
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        this.writeStuck = true;
        // It may still get through, once the device reads again.
        write.then(
          () => {
            this.writeStuck = false;
          },
          () => undefined,
        );
        reject(new Error(message));
      }, this.timings.writeMs);
    });

    try {
      await Promise.race([write, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
