/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
/**
 * Offline checks for the uploader (`npm run upload -- --self-test`).
 *
 * No serial port is involved. A fake device stands in for the Pip-Boy: it
 * receives the exact bytes the uploader would send, runs each command line in
 * a sandbox that provides the few Espruino APIs the commands use (`fs`,
 * `atob`, `print`, `E.openFile`, `E.CRC32`), and answers over the same link.
 *
 * Two independent things are proved for every file:
 *
 *   1. Executing the commands leaves a file on the fake SD card that is
 *      byte-identical to the input.
 *   2. Decoding the recorded command text by hand (without executing it)
 *      reproduces the input bytes, so the encoding itself is lossless.
 *
 * The recovery paths (a lost acknowledgement, a batch the device rejects, an OS
 * that is not running, a device that stops reading) and the verification
 * failures (truncated file, flipped byte) are exercised too.
 *
 * This cannot prove the real firmware behaves like the sandbox. A device test
 * is still required.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import vm from 'node:vm';
import { crc32 } from 'node:zlib';

import { PipBoyDevice, type SerialLink } from './device.ts';
import { describePrinted, tidyForLog } from './log.ts';
import { infoFileList } from './plan.ts';
import {
  chunkBytes,
  encodeChunks,
  extractJsonAfterMarker,
  markerFor,
} from './protocol.ts';

/** How the fake device misbehaves on `appendFileSync`. */
type AppendFault =
  | 'none'
  /** Applies the first append, then throws: the write landed, the ack did not. */
  | 'lost-ack'
  /** Throws without writing whenever a batch holds more than one chunk. */
  | 'reject-batches';

interface FakeOptions {
  /** Ignores this many commands before answering, like half-typed input does. */
  ignoreCommands?: number;
  /** Never takes a single byte, so a write never finishes. */
  neverReads?: boolean;
  /** Starts with the OS's screen timer gone, as after an error box. */
  osStopped?: boolean;
  appendFault?: AppendFault;
  /** Sends every command back, as the device does with echo on. */
  echoes?: boolean;
  /** Leave `E.CRC32` out, as on firmware that lacks it. */
  noCrc?: boolean;
  /** Report CRCs as signed 32-bit numbers. */
  signedCrc?: boolean;
}

/** The handle `E.openFile` returns in the sandbox. */
interface FakeFile {
  close(): void;
  read(length: number): string | undefined;
}

/** The parts of the firmware's `Pip` object the uploader touches. */
interface FakePip {
  CURRENT: { remove: () => void };
  menuChanging: boolean;
  remove: () => void;
  running: boolean;
  settings: { noReboot?: string };
  timers: { flip?: number };
}

class FakeDevice implements SerialLink {
  public constructor(options: FakeOptions = {}) {
    this.options = options;
    this.context = vm.createContext({
      atob,
      btoa,
      echo: (): void => undefined,
      load: (): void => {
        this.loads += 1;
        this.context.Pip = this.fakePip(true);
      },
      Pip: this.fakePip(!options.osStopped),
      E: {
        defrag: (): void => undefined,
        openFile: (filePath: string): FakeFile | undefined =>
          this.openFile(filePath),
        reboot: (): void => {
          this.rebooted = true;
        },
        ...(options.noCrc
          ? {}
          : { CRC32: (data: string): number => this.crc(data) }),
      },
      print: (text: string): void => {
        this.emit(`${text}\r\n`);
      },
      process: {
        env: { BOARD: 'SAPLING', VERSION: '2v29.421' },
        memory: (): { free: number; total: number } => ({
          free: 4500,
          total: 6300,
        }),
      },
      require: (name: string): object => {
        if (name !== 'fs') throw new Error(`Module ${name} not found`);
        return this.fs;
      },
      setTimeout: (handler: () => void): void => {
        handler();
      },
    });
  }

  /** Directories on the fake SD card, as absolute paths. */
  public readonly dirs = new Set<string>();
  /** Files on the fake SD card: absolute path to a one-byte-per-char string. */
  public readonly files = new Map<string, string>();
  /** Every command line received, without its line ending. */
  public readonly lines: string[] = [];
  /** How many times the OS was loaded again. */
  public loads = 0;
  /** How many times the open page was removed. */
  public pagesRemoved = 0;
  public rebooted = false;

  private appendCalls = 0;
  private ignored = 0;
  private readonly options: FakeOptions;
  private pending = '';
  private readonly context: vm.Context;
  private readonly fs = {
    appendFileSync: (filePath: string, data: string): void => {
      this.appendCalls += 1;
      const fault = this.options.appendFault ?? 'none';
      if (fault === 'reject-batches' && data.length > chunkBytes) {
        throw new Error('Out of memory');
      }
      this.files.set(filePath, (this.files.get(filePath) ?? '') + data);
      if (fault === 'lost-ack' && this.appendCalls === 1) {
        throw new Error('simulated lost acknowledgement');
      }
    },
    mkdirSync: (dirPath: string): void => {
      this.dirs.add(dirPath);
    },
    readdirSync: (dirPath: string): string[] => {
      if (!this.dirs.has(dirPath)) throw new Error('Unable to list files');
      return [];
    },
    statSync: (filePath: string): { size: number } | undefined => {
      const content = this.files.get(filePath);
      return content === undefined ? undefined : { size: content.length };
    },
    writeFileSync: (filePath: string, data: string): void => {
      const parent = filePath.slice(0, filePath.lastIndexOf('/'));
      if (parent && !this.dirs.has(parent)) {
        throw new Error(`No such directory ${parent}`);
      }
      this.files.set(filePath, data);
    },
  };
  private listener: (chunk: Uint8Array) => void = () => undefined;

  public async close(): Promise<void> {
    await Promise.resolve();
  }

  public onData(listener: (chunk: Uint8Array) => void): void {
    this.listener = listener;
  }

  public async write(data: Uint8Array): Promise<void> {
    if (this.options.neverReads) {
      await new Promise<void>(() => undefined);
    }

    this.pending += Buffer.from(data).toString('utf8');

    let end = this.pending.indexOf('\r\n');
    while (end !== -1) {
      const line = this.pending.slice(0, end);
      this.pending = this.pending.slice(end + 2);
      this.lines.push(line);
      if (this.options.echoes) this.emit(`${line}\r\n`);

      if (line !== '\x03') {
        if (this.ignored < (this.options.ignoreCommands ?? 0)) {
          this.ignored += 1;
          end = this.pending.indexOf('\r\n');
          continue;
        }
        try {
          vm.runInContext(line, this.context);
        } catch (error) {
          // A real REPL prints the error and carries on.
          this.emit(`Uncaught ${String(error)}\r\n`);
        }
      }

      end = this.pending.indexOf('\r\n');
    }

    await Promise.resolve();
  }

  private crc(data: string): number {
    const value = crc32(Buffer.from(data, 'latin1'));
    return this.options.signedCrc && value > 2147483647
      ? value - 4294967296
      : value;
  }

  /** Answers arrive later and in small pieces, as they do over serial. */
  private emit(text: string): void {
    const bytes = Buffer.from(text, 'utf8');
    for (let offset = 0; offset < bytes.length; offset += 7) {
      const piece = bytes.subarray(offset, offset + 7);
      setImmediate(() => {
        this.listener(piece);
      });
    }
  }

  /** The parts of the OS the uploader looks at, running normally or not. */
  private fakePip(running: boolean): FakePip {
    return {
      CURRENT: {
        remove: (): void => {
          this.pagesRemoved += 1;
          throw new Error('a page that fails to clean up');
        },
      },
      menuChanging: false,
      remove: (): void => {
        throw new Error('Pip.remove() would restart the device');
      },
      running: true,
      settings: {},
      timers: running ? { flip: 1 } : {},
    };
  }

  private openFile(filePath: string): FakeFile | undefined {
    const content = this.files.get(filePath);
    if (content === undefined) return undefined;
    let position = 0;

    return {
      close: (): void => undefined,
      read: (length: number): string | undefined => {
        if (position >= content.length) return undefined;
        const data = content.slice(position, position + length);
        position += length;
        return data;
      },
    };
  }
}

/**
 * Rebuilds every file from the recorded command text alone: unwrap the
 * `eval("...")` argument, then read the destination path and the base64
 * chunk list out of each append. Nothing is executed.
 */
function decodeRecordedFiles(lines: readonly string[]): Map<string, Buffer> {
  const parts = new Map<string, Buffer[]>();

  for (const line of lines) {
    if (line === '\x03') continue;

    assert.ok(!/[\r\n]/.test(line), 'a command spans more than one line');
    assert.ok(
      [...line].every((ch) => ch >= ' ' && ch <= '~'),
      'a command contains a byte outside printable ASCII',
    );

    const wrapped =
      /^.*?var __v=eval\((".*")\);print\(__m\+JSON\.stringify\(\{ok:true,value:__v\}\)\);\}catch/.exec(
        line,
      );
    if (!wrapped) continue;

    const expression = JSON.parse(wrapped[1]) as string;
    const init = /writeFileSync\(("(?:[^"\\]|\\.)*"), ''\)/.exec(expression);
    if (init) {
      parts.set(JSON.parse(init[1]) as string, []);
      continue;
    }

    const append = /appendFileSync\(("(?:[^"\\]|\\.)*"), data\)/.exec(
      expression,
    );
    const chunkList = /var chunks = (\[[^\]]*\]);/.exec(expression);
    if (!append || !chunkList) continue;

    const filePath = JSON.parse(append[1]) as string;
    const chunks = JSON.parse(chunkList[1]) as string[];
    const target = parts.get(filePath);
    assert.ok(target, `append to ${filePath} before it was created`);
    for (const chunk of chunks) {
      target.push(Buffer.from(chunk, 'base64'));
    }
  }

  return new Map(
    [...parts].map(([filePath, buffers]) => [filePath, Buffer.concat(buffers)]),
  );
}

function storedBytes(fake: FakeDevice, filePath: string): Buffer {
  return Buffer.from(fake.files.get(filePath) ?? '', 'latin1');
}

function log(message: string): void {
  process.stdout.write(`  ok  ${message}\n`);
}

/** Every byte value, in every position modulo a chunk, then random data. */
function binarySample(length: number): Buffer {
  const bytes = randomBytes(length);
  for (let i = 0; i < Math.min(length, 1024); i += 1) {
    bytes[i] = i % 256;
  }
  return bytes;
}

async function testRoundTrip(): Promise<void> {
  const fake = new FakeDevice();
  const device = new PipBoyDevice(fake);
  assert.equal(await device.connect(), 'SAPLING');
  await device.beginFileTransferMode(['File transfer mode', 'Preparing...']);

  const samples = new Map<string, Buffer>();
  for (const length of [0, 1, 511, 512, 513, 4096, 4097, 26123]) {
    samples.set(`HOLO/SELFTEST/B${length}.BIN`, binarySample(length));
  }
  samples.set(
    'APPINFO/SELFTEST.info',
    Buffer.from(
      JSON.stringify({ id: 'selftest', name: 'Self "Test" \\ é' }, null, 2),
    ),
  );

  for (const [devicePath, bytes] of samples) {
    let lastProgress = -1;
    await device.writeFile(devicePath, bytes, (progress) => {
      assert.ok(progress.writtenBytes >= lastProgress);
      lastProgress = progress.writtenBytes;
    });
    assert.equal(lastProgress, bytes.length);

    assert.ok(
      storedBytes(fake, `/${devicePath}`).equals(bytes),
      `${devicePath}: bytes on the fake SD card differ`,
    );

    const verify = await device.verifyFile(devicePath, bytes);
    assert.deepEqual(
      { crc: verify.crc, ok: verify.ok, size: verify.deviceSize },
      { crc: 'match', ok: true, size: bytes.length },
    );
  }
  log(`${samples.size} files written and read back byte-exact (0 to 26123 B)`);

  const decoded = decodeRecordedFiles(fake.lines);
  for (const [devicePath, bytes] of samples) {
    assert.ok(
      decoded.get(`/${devicePath}`)?.equals(bytes),
      `${devicePath}: decoding the recorded commands does not give the input`,
    );
  }
  log('decoding the recorded commands reproduces every file exactly');

  assert.ok(fake.dirs.has('/HOLO') && fake.dirs.has('/HOLO/SELFTEST'));
  assert.ok(fake.dirs.has('/APPINFO'));
  log('parent directories created one level at a time');

  // A shorter second upload must replace the file, not append to it.
  const replacement = binarySample(700);
  await device.writeFile('HOLO/SELFTEST/B26123.BIN', replacement);
  assert.ok(storedBytes(fake, '/HOLO/SELFTEST/B26123.BIN').equals(replacement));
  log('an existing file is overwritten');

  assert.equal(await device.reboot(), true);
  assert.equal(fake.rebooted, true);
  log('restart command acknowledged');
}

async function testRecovery(): Promise<void> {
  const bytes = binarySample(9000);

  for (const appendFault of ['lost-ack', 'reject-batches'] as const) {
    const fake = new FakeDevice({ appendFault });
    const device = new PipBoyDevice(fake);
    await device.connect();
    await device.writeFile('HOLO/SELFTEST/R.BIN', bytes);
    assert.ok(
      storedBytes(fake, '/HOLO/SELFTEST/R.BIN').equals(bytes),
      `${appendFault}: file differs after recovery`,
    );
    assert.equal(
      (await device.verifyFile('HOLO/SELFTEST/R.BIN', bytes)).ok,
      true,
    );
  }
  log('lost acknowledgement and rejected batches recover without corruption');
}

async function testVerification(): Promise<void> {
  const bytes = binarySample(9000);
  const filePath = '/HOLO/SELFTEST/V.BIN';

  const fake = new FakeDevice({ signedCrc: true });
  const device = new PipBoyDevice(fake);
  await device.connect();
  await device.writeFile(filePath, bytes);
  assert.equal((await device.verifyFile(filePath, bytes)).crc, 'match');

  const good = fake.files.get(filePath) ?? '';
  fake.files.set(filePath, good.slice(0, -1));
  const truncated = await device.verifyFile(filePath, bytes);
  assert.equal(truncated.ok, false);
  assert.match(truncated.detail, /size is 8999/);

  fake.files.set(filePath, `${good.slice(0, 5000)}!${good.slice(5001)}`);
  const flipped = await device.verifyFile(filePath, bytes);
  assert.deepEqual(
    { crc: flipped.crc, ok: flipped.ok },
    { crc: 'mismatch', ok: false },
  );
  assert.match(flipped.detail, /byte 4096/);
  log('truncated and corrupted files are reported');

  const oldFake = new FakeDevice({ noCrc: true });
  const oldDevice = new PipBoyDevice(oldFake);
  await oldDevice.connect();
  await oldDevice.writeFile(filePath, bytes);
  const sizeOnly = await oldDevice.verifyFile(filePath, bytes);
  assert.deepEqual(
    { crc: sizeOnly.crc, ok: sizeOnly.ok },
    { crc: 'skipped', ok: true },
  );
  log('firmware without E.CRC32 falls back to the size check');
}

async function testConnection(): Promise<void> {
  const fast = { firstAnswerMs: 100, osStartMs: 500, pollMs: 1, writeMs: 50 };
  const messages: string[] = [];
  const note = (message: string): void => {
    messages.push(message);
  };

  const ready = new FakeDevice();
  const device = new PipBoyDevice(ready, fast);
  assert.equal(await device.connect(), 'SAPLING');
  assert.equal(await device.prepareOs(note), true);
  await device.beginFileTransferMode(['File transfer mode']);
  await device.writeFile('HOLO/SELFTEST/C.BIN', binarySample(5000));
  assert.deepEqual([ready.loads, ready.pagesRemoved, messages], [0, 1, []]);
  assert.ok(!ready.lines.includes('\x03'));
  log('no Ctrl-C and no restart when every command is answered');

  const stopped = new FakeDevice({ osStopped: true });
  const stoppedDevice = new PipBoyDevice(stopped, fast);
  await stoppedDevice.connect();
  assert.equal(await stoppedDevice.prepareOs(note), true);
  assert.deepEqual([stopped.loads, stopped.pagesRemoved], [1, 1]);
  assert.equal(messages.length, 1);
  log('an OS that is not running is restarted first');

  const silent = new FakeDevice({ ignoreCommands: 1 });
  assert.equal(await new PipBoyDevice(silent, fast).connect(), 'SAPLING');
  assert.equal(silent.lines.filter((line) => line === '\x03').length, 1);
  log('an unanswered command is followed by one Ctrl-C');

  const stuck = new PipBoyDevice(new FakeDevice({ neverReads: true }), fast);
  await assert.rejects(stuck.connect(), /stopped accepting data/);
  await assert.rejects(stuck.fileSize('A'), /stopped accepting data/);
  log('a device that stops reading is an error, not a wait without end');
}

async function testLog(): Promise<void> {
  const traced: string[] = [];
  const fake = new FakeDevice({ appendFault: 'lost-ack', echoes: true });
  const device = new PipBoyDevice(fake, { pollMs: 1 }, (line) => {
    traced.push(line);
  });
  const bytes = binarySample(9000);
  await device.connect();
  assert.deepEqual(await device.readInfo(), {
    build: '2v29.421',
    freeMemory: 4500,
    menuChanging: false,
    os: null,
    running: true,
    timers: 'flip',
    totalMemory: 6300,
  });
  await device.writeFile('HOLO/SELFTEST/L.BIN', bytes);

  const text = traced.join('\n');
  assert.match(text, /^> append 4096 B at 0 of 9000$/m);
  assert.match(text, /^< \d+ ms {2}FAILED: .*simulated lost ack/m);
  assert.match(
    text,
    /^ {2}Pip-Boy: \[sent a command of \d+ characters back\]$/m,
  );
  log('the log has every command, its result, and echoed commands');

  const sent = fake.lines.join('\n');
  const { chunks } = encodeChunks(bytes);
  for (const chunk of chunks) {
    for (let offset = 0; offset + 24 <= chunk.length; offset += 24) {
      const piece = chunk.slice(offset, offset + 24);
      assert.ok(sent.includes(piece) && !text.includes(piece));
    }
  }
  assert.equal(tidyForLog(`at ${chunks[0].slice(0, 80)} end`), 'at [data] end');
  assert.equal(describePrinted('\x1b>'), null);
  assert.equal(describePrinted('Error: CALLBACK\r'), 'Error: CALLBACK');
  log('the log leaves the contents of the files out');
}

function testInfoFileList(): void {
  // Files in a subfolder of the holotape's folder are listed as the folder,
  // once; files beside APP.JS and files outside HOLO/ are listed as they are.
  assert.deepEqual(
    infoFileList([
      'HOLO/MYAPP/APP.JS',
      'HOLO/MYAPP/ART/S07.IMG',
      'HOLO/MYAPP/ART/S08.IMG',
      'HOLO/MYAPP/ART/DEEP/S09.IMG',
      'HOLO/MYAPP/SFX/WIN.WAV',
      'HOLO/MYAPP/DATA.JSON',
      'APPINFO/MYAPP.IMG',
    ]),
    [
      'HOLO/MYAPP/APP.JS',
      'HOLO/MYAPP/ART/',
      'HOLO/MYAPP/SFX/',
      'HOLO/MYAPP/DATA.JSON',
      'APPINFO/MYAPP.IMG',
    ],
  );
}

function testMarkerParsing(): void {
  const marker = markerFor('abc');
  const payload = '{"ok":true,"value":{"a":"}{\\"","b":[1,2]}}';

  assert.deepEqual(
    extractJsonAfterMarker(`noise${marker}${payload}\r\n>`, marker),
    {
      json: payload,
      rest: '\r\n>',
    },
  );
  assert.equal(
    extractJsonAfterMarker(`${marker}${payload.slice(0, 20)}`, marker).json,
    null,
  );
  assert.equal(
    extractJsonAfterMarker(`${markerFor('other')}${payload}`, marker).json,
    null,
  );
  log('response marker parsing handles noise, partial data, and stale markers');
}

export async function runSelfTest(): Promise<void> {
  process.stdout.write('Upload self-test (no serial port is opened)\n');
  testMarkerParsing();
  testInfoFileList();
  await testConnection();
  await testLog();
  await testRoundTrip();
  await testRecovery();
  await testVerification();
  process.stdout.write('Self-test passed.\n');
}
