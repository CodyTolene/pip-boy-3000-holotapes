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

import {
  boardExpression,
  crcBlockBytes,
  crcBlocksExpression,
  deviceDirname,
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
  restartDeviceExpression,
  statSizeExpression,
  wrapEval,
  appendExpression,
  type DeviceResponse,
} from './protocol.ts';

/** The byte transport under the uploader: a real port or the test fake. */
export interface SerialLink {
  /** Closes the link. */
  close(): Promise<void>;
  /** Registers the listener that receives every chunk the device sends. */
  onData(listener: (chunk: Uint8Array) => void): void;
  /** Sends bytes and resolves once they have been handed to the device. */
  write(data: Uint8Array): Promise<void>;
}

/** Options for one evaluated command. */
export interface EvalOptions {
  /** Send Ctrl-C first to clear the REPL input line. Defaults to true. */
  interruptBeforeEval?: boolean;
  /** Wait after that Ctrl-C, in milliseconds. Defaults to 40. */
  settleMs?: number;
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
  public constructor(link: SerialLink) {
    this.link = link;
    this.link.onData((chunk) => {
      this.rxBuffer += this.decoder.write(Buffer.from(chunk));
    });
  }

  private readonly decoder = new StringDecoder('utf8');
  private readonly link: SerialLink;
  private rxBuffer = '';

  /**
   * Clears the REPL, turns echo off, and confirms a Pip-Boy 3000 is answering.
   * Returns the board name the device reported, or `null` when it gave none.
   */
  public async connect(): Promise<string | null> {
    await this.writeLine('\x03');
    await sleep(80);
    this.rxBuffer = '';
    await this.writeLine('echo(0)');
    await sleep(50);
    this.rxBuffer = '';

    let response: DeviceResponse<string | null> = { ok: false };
    for (let attempt = 0; attempt < 5 && !response.ok; attempt += 1) {
      response = await this.evalJson<string | null>(boardExpression(), 3000);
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
   * Evaluates an expression on the device and returns its JSON result.
   *
   * A device-side exception or a timeout comes back as `ok: false` rather
   * than a rejection, so callers can decide whether it is fatal.
   */
  public async evalJson<T>(
    expression: string,
    timeoutMs = 10000,
    options: EvalOptions = {},
  ): Promise<DeviceResponse<T>> {
    const markerId = randomBytes(6).toString('hex');
    const marker = markerFor(markerId);

    if (options.interruptBeforeEval ?? true) {
      await this.writeLine('\x03');
      await sleep(options.settleMs ?? 40);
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

      try {
        return JSON.parse(scan.json) as DeviceResponse<T>;
      } catch (error) {
        return { ok: false, error: `Failed to parse JSON: ${String(error)}` };
      }
    }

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
    );
    if (!mkdirResponse.ok) {
      throw new Error(
        mkdirResponse.error ?? `Failed to create directory ${parentPath}.`,
      );
    }

    const initResponse = await this.evalJson<boolean>(
      initFileExpression(fullPath),
      10000,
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
        { interruptBeforeEval: false },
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
    await this.evalJson<object>(enterFileTransferModeExpression(), 15000);
    await this.setFileTransferStatus(statusLines);
  }

  /** Best effort: updates the status screen shown during the transfer. */
  public async setFileTransferStatus(
    statusLines: readonly string[],
  ): Promise<void> {
    await this.evalJson<object>(
      fileTransferStatusExpression(statusLines),
      5000,
    );
  }

  /** Best effort: restores normal operation without rebooting. */
  public async endFileTransferMode(): Promise<void> {
    await this.evalJson<object>(exitFileTransferModeExpression(), 8000);
  }

  /** Asks the device to reboot. Resolves to whether it agreed to. */
  public async reboot(): Promise<boolean> {
    const response = await this.evalJson<RestartResult>(
      restartDeviceExpression(150),
      1500,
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

  private async writeLine(line: string): Promise<void> {
    await this.link.write(Buffer.from(`${line}\r\n`, 'utf8'));
  }
}
