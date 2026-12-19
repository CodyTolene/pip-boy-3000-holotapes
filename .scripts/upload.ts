/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
/**
 * Upload a holotape to a Pip-Boy 3000 over USB serial (`npm run upload`).
 *
 *   1. Lists every holotape that has a `metadata.json` and asks which one.
 *   2. Runs the normal production build (`.scripts/build.ts`).
 *   3. Writes each `storage` file to its `pipboy` path on the SD card,
 *      replacing what is there, and checks it arrived intact.
 *   4. Writes the `APPINFO/<ID>.info` registration file and reboots the
 *      device so the holotape shows under ITEMS > MISC.
 *
 * The serial protocol is the one pip-boy.com uses for its own installs; see
 * `upload/protocol.ts` for the commands.
 *
 * Usage:
 *   npm run upload                         choose from the list
 *   npm run upload -- <Name>               skip the list
 *   npm run upload -- <Name> --port COM5   choose the serial port
 *   npm run upload -- <Name> --dry-run     show the plan, open no port
 *   npm run upload -- <Name> --log         save the details to a file
 *   npm run upload -- --help               every option
 */
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import readline from 'node:readline/promises';
import { parseArgs } from 'node:util';

import { PipBoyDevice } from './upload/device.ts';
import { UploadLog } from './upload/log.ts';
import {
  createUploadPlan,
  listHolotapes,
  readMetadata,
  type UploadFile,
  type UploadPlan,
} from './upload/plan.ts';
import { runSelfTest } from './upload/self-test.ts';
import {
  listPorts,
  openSerialLink,
  type PortCandidate,
} from './upload/serial.ts';
import { sectionName } from './build/paths.ts';

const rootDir = process.cwd();
const artifactRoot = path.join(rootDir, 'dist', 'pip-boy-3000-holotapes');

const helpText = `Upload a holotape to a Pip-Boy 3000 over USB serial.

  npm run upload -- [Name] [options]

  Name            Holotape folder name or metadata id. Omit to pick from a list.
  --port <path>   Serial port (COM5, /dev/ttyACM0). Auto-detected by default.
  --dry-run       Build and print every device path, source file, size, and
                  the .info content. Opens no serial port.
  --optional      Also upload the storageOptional files.
  --no-optional   Skip the storageOptional files without asking.
  --no-build      Use the existing dist/ instead of rebuilding.
  --no-reboot     Leave the device running instead of rebooting it afterwards.
  --log           Save every step, its timing, and the Pip-Boy's answers to a
                  file under tmp/upload/, to send along when an upload fails.
                  The contents of the uploaded files are left out.
  --self-test     Run the offline protocol checks and exit.
  --help          Show this text.
`;

interface Options {
  build: boolean;
  dryRun: boolean;
  help: boolean;
  log: boolean;
  name: string | undefined;
  /** `undefined` means ask (or skip them when there is no terminal). */
  optional: boolean | undefined;
  port: string | undefined;
  reboot: boolean;
  selfTest: boolean;
}

function parseOptions(): Options {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      log: { type: 'boolean', default: false },
      'no-build': { type: 'boolean', default: false },
      'no-optional': { type: 'boolean', default: false },
      'no-reboot': { type: 'boolean', default: false },
      optional: { type: 'boolean', default: false },
      port: { type: 'string' },
      'self-test': { type: 'boolean', default: false },
    },
  });

  if (positionals.length > 1) {
    throw new Error(
      `Expected one holotape name, got: ${positionals.join(' ')}`,
    );
  }
  if (values.optional && values['no-optional']) {
    throw new Error('Use either --optional or --no-optional, not both.');
  }

  return {
    build: !values['no-build'],
    dryRun: values['dry-run'],
    help: values.help,
    log: values.log,
    name: positionals[0],
    optional: values.optional
      ? true
      : values['no-optional']
        ? false
        : undefined,
    port: values.port,
    reboot: !values['no-reboot'],
    selfTest: values['self-test'],
  };
}

/** One readline interface for every question, created on first use. */
let prompt: readline.Interface | undefined;
/** Lines typed (or piped) that no question has consumed yet. */
const answers: string[] = [];
/** Wakes the question that is waiting; `null` means the input ended. */
let answerWaiting: ((line: string | null) => void) | undefined;
let inputEnded = false;

/**
 * Asks one question. Lines are queued as they arrive, so piped answers are
 * not lost between questions, and a question rejects when the input ends
 * before it is answered rather than waiting forever.
 */
async function ask(question: string): Promise<string> {
  if (!prompt) {
    prompt = readline.createInterface({ input: process.stdin });
    prompt.on('line', (line) => {
      const waiting = answerWaiting;
      answerWaiting = undefined;
      if (waiting) {
        waiting(line);
      } else {
        answers.push(line);
      }
    });
    prompt.on('close', () => {
      inputEnded = true;
      answerWaiting?.(null);
    });
  }

  process.stdout.write(question);

  const queued = answers.shift();
  const answer =
    queued ??
    (inputEnded
      ? null
      : await new Promise<string | null>((resolve) => {
          answerWaiting = resolve;
        }));
  answerWaiting = undefined;

  if (answer === null) {
    throw new Error('Input ended before the question was answered.');
  }

  return answer.trim();
}

/** The `--log` file, when there is one. */
let log: UploadLog | undefined;

function print(text = ''): void {
  process.stdout.write(`${text}\n`);
  log?.write(text);
}

/** Starts the `--log` file with what is worth knowing about this computer. */
function startLog(): void {
  log = new UploadLog(path.join(rootDir, 'tmp', 'upload'));
  log.write(
    `Upload log, ${new Date().toISOString()}\n` +
      `${os.type()} ${os.release()} ${os.arch()}, Node ${process.version}\n` +
      `Options: ${process.argv.slice(2).join(' ')}`,
  );
}

/** Adds the Pip-Boy's state to the log, as far as it still answers. */
async function logDevice(
  device: PipBoyDevice,
  when: string,
  withOsLog: boolean,
): Promise<void> {
  if (!log) return;

  try {
    const info = await device.readInfo();
    log.write(`Pip-Boy ${when}: ${JSON.stringify(info)}`);
    if (!withOsLog) return;
    const osLog = await device.readOsLog();
    log.write(`End of its LOGS/log.txt:\n${osLog ?? '(could not be read)'}`);
  } catch (error) {
    log.write(`Could not read the Pip-Boy ${when}: ${String(error)}`);
  }
}

function formatBytes(size: number): string {
  return size < 1024 ? `${size} B` : `${(size / 1024).toFixed(1)} KB`;
}

/** Resolves what the user typed to a folder: a list number, a name, or an id. */
async function resolveHolotape(
  input: string,
  folders: readonly string[],
): Promise<string | undefined> {
  if (/^\d+$/.test(input)) {
    return folders[Number.parseInt(input, 10) - 1];
  }

  const wanted = input.toLowerCase();
  const byFolder = folders.find((folder) => folder.toLowerCase() === wanted);
  if (byFolder) return byFolder;

  for (const folder of folders) {
    try {
      const metadata = await readMetadata(
        path.join(rootDir, sectionName, folder),
      );
      if (metadata.id?.toLowerCase() === wanted) return folder;
    } catch {
      // An unreadable metadata.json cannot match; the build reports it.
    }
  }

  return undefined;
}

async function chooseHolotape(name: string | undefined): Promise<string> {
  const folders = await listHolotapes(rootDir);
  if (folders.length === 0) {
    throw new Error(`No holotape under ${sectionName}/ has a metadata.json.`);
  }

  if (name !== undefined) {
    const folder = await resolveHolotape(name, folders);
    if (!folder) {
      throw new Error(
        `No holotape named "${name}". Run "npm run upload" to see the list.`,
      );
    }
    return folder;
  }

  const width = String(folders.length).length;
  const rows = Math.ceil(folders.length / 3);
  const columnWidth = Math.max(...folders.map((folder) => folder.length)) + 2;
  print('Holotapes:');
  for (let row = 0; row < rows; row += 1) {
    let line = '';
    for (let index = row; index < folders.length; index += rows) {
      line +=
        `  ${String(index + 1).padStart(width)}) ` +
        folders[index].padEnd(columnWidth);
    }
    print(line.trimEnd());
  }

  while (true) {
    const answer = await ask('\nUpload which holotape? (number or name) ');
    const folder = answer ? await resolveHolotape(answer, folders) : undefined;
    if (folder) return folder;
    print(`"${answer}" is not in the list.`);
  }
}

function runBuild(): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['.scripts/build.ts'], {
      cwd: rootDir,
      env: process.env,
      stdio: 'inherit',
    });

    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Build failed with exit code ${code ?? 1}.`));
      }
    });
  });
}

async function decideOptional(
  options: Options,
  optionalCount: number,
): Promise<boolean> {
  if (optionalCount === 0) return false;
  if (options.optional !== undefined) return options.optional;
  if (!process.stdin.isTTY) return false;

  const answer = await ask(
    `Upload the ${optionalCount} optional file${optionalCount === 1 ? '' : 's'} too? [y/N] `,
  );
  return /^y(es)?$/i.test(answer);
}

function printPlan(plan: UploadPlan): void {
  const pathWidth = Math.max(...plan.files.map((f) => f.devicePath.length));
  const total = plan.files.reduce((sum, file) => sum + file.bytes.length, 0);

  print(
    `\n${plan.name} (${plan.id}): ${plan.files.length} files, ${formatBytes(total)}`,
  );
  for (const file of plan.files) {
    print(
      `  ${file.devicePath.padEnd(pathWidth)}  ${formatBytes(file.bytes.length).padStart(9)}  <- ${file.source}`,
    );
  }

  const skipped = plan.optionalAvailable.length;
  if (skipped > 0 && !plan.files.some((file) => file.kind === 'optional')) {
    print(
      `  (${skipped} optional file${skipped === 1 ? '' : 's'} not included)`,
    );
  }
}

function describePort(port: PortCandidate): string {
  return port.description ? `${port.path} (${port.description})` : port.path;
}

/**
 * Picks the port to open: `--port` if given, else the only port with the
 * Pip-Boy's USB vendor id, else ask. With `mayAsk` false (a dry run) nothing
 * is asked and `undefined` means it would have been.
 */
async function choosePort(
  requested: string | undefined,
  mayAsk: boolean,
): Promise<string | undefined> {
  if (requested) return requested;

  const ports = await listPorts();
  const candidates = ports.filter((port) => port.isPipBoy);
  if (candidates.length === 1) return candidates[0].path;

  const choices = candidates.length > 1 ? candidates : ports;
  if (choices.length === 0) {
    throw new Error(
      'No serial port found. Connect the Pip-Boy by USB and wake it, or ' +
        'pass --port.',
    );
  }

  print(
    candidates.length > 1
      ? '\nMore than one Pip-Boy serial port found:'
      : '\nNo port has the Pip-Boy USB vendor id (0483). Serial ports:',
  );
  choices.forEach((port, index) => {
    print(`  ${index + 1}) ${describePort(port)}`);
  });

  if (!mayAsk) return undefined;
  while (true) {
    const answer = await ask('Use which port? (number or path) ');
    const picked = /^\d+$/.test(answer)
      ? choices[Number.parseInt(answer, 10) - 1]
      : choices.find(
          (port) => port.path.toLowerCase() === answer.toLowerCase(),
        );
    if (picked) return picked.path;
    print(`"${answer}" is not in the list.`);
  }
}

async function dryRun(plan: UploadPlan, options: Options): Promise<void> {
  print(`\n${plan.infoPath}:`);
  print(plan.infoJson);

  let port: string | undefined;
  try {
    port = await choosePort(options.port, false);
  } catch (error) {
    print(`\n${error instanceof Error ? error.message : String(error)}`);
  }
  if (port) print(`\nSerial port that would be used: ${port}`);

  print(
    `After the upload the device would ${options.reboot ? 'be rebooted' : 'not be rebooted'}.`,
  );
  print('\nDry run: no serial port was opened and nothing was written.');
}

/** Writes one file, checks it, and rewrites it once if the check fails. */
async function uploadFile(
  device: PipBoyDevice,
  file: UploadFile,
  label: string,
): Promise<void> {
  const size = formatBytes(file.bytes.length);
  const showProgress = process.stdout.isTTY;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    await device.writeFile(file.devicePath, file.bytes, (progress) => {
      if (!showProgress) return;
      const percent =
        progress.totalBytes === 0
          ? 100
          : Math.floor((progress.writtenBytes / progress.totalBytes) * 100);
      process.stdout.write(`\r${label} ${file.devicePath}  ${percent}%   `);
    });

    const verify = await device.verifyFile(file.devicePath, file.bytes);
    if (showProgress) process.stdout.write('\r');

    if (verify.ok) {
      const note =
        verify.crc === 'match'
          ? 'size and CRC-32 verified'
          : `size verified; ${verify.detail}`;
      print(`${label} ${file.devicePath}  ${size}  ${note}`);
      return;
    }

    print(`${label} ${file.devicePath}  FAILED verification: ${verify.detail}`);
    if (attempt === 1) print(`${label} ${file.devicePath}  retrying once`);
  }

  throw new Error(
    `${file.devicePath} did not verify after two attempts. The copy on the ` +
      'device is not trustworthy; upload again before running the holotape.',
  );
}

async function upload(plan: UploadPlan, options: Options): Promise<void> {
  const portPath = await choosePort(options.port, true);
  if (!portPath) throw new Error('No serial port chosen.');

  // Every question has been asked; stdin must not keep the process alive.
  prompt?.close();
  prompt = undefined;

  const activeLog = log;
  if (activeLog) {
    const ports = await listPorts();
    activeLog.write(`Ports: ${ports.map(describePort).join('; ') || 'none'}`);
  }

  print(`\nOpening ${portPath}...`);
  const device = new PipBoyDevice(
    await openSerialLink(portPath),
    {},
    activeLog ? (line): void => activeLog.write(line) : undefined,
  );
  const started = Date.now();
  let transferring = false;

  try {
    const board = await device.connect();
    print(`Connected${board ? ` (board ${board})` : ''}.`);

    // Its own log waits until the OS is ready: a game may have too little
    // memory left to read it.
    await logDevice(device, 'after connecting', false);
    if (!(await device.prepareOs(print))) {
      print('The Pip-Boy still does not look ready. Trying the upload anyway.');
    }

    await logDevice(device, 'before the transfer', true);

    print('Preparing the Pip-Boy for the transfer...');
    transferring = true;
    await device.beginFileTransferMode(['File transfer mode', 'Preparing...']);

    for (const [index, file] of plan.files.entries()) {
      const position = `${index + 1} of ${plan.files.length}`;
      await device.setFileTransferStatus([
        'File transfer mode',
        `Uploading file ${position}`,
      ]);
      await uploadFile(
        device,
        file,
        `[${String(index + 1).padStart(String(plan.files.length).length)}/${plan.files.length}]`,
      );
    }
    transferring = false;

    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    print(`\nUploaded ${plan.files.length} files in ${seconds}s.`);

    if (!options.reboot) {
      await device.endFileTransferMode();
      print(
        `${plan.name} is on the device. It appears under ITEMS > MISC after ` +
          'the next reboot.',
      );
      return;
    }

    await device.setFileTransferStatus(['File transfer mode', 'Rebooting...']);
    if (await device.reboot()) {
      print(`Rebooting the Pip-Boy. ${plan.name} will be under ITEMS > MISC.`);
    } else {
      await device.endFileTransferMode();
      print(
        'The device did not acknowledge the reboot. Restart it by hand to ' +
          `see ${plan.name} under ITEMS > MISC.`,
      );
    }
  } catch (error) {
    await logDevice(device, 'after the error', true);
    if (transferring) {
      // Never leave the device frozen with its timers stopped. When this fails
      // too, the first error is the one worth reporting.
      await device.endFileTransferMode().catch(() => undefined);
    }
    if (log) throw error;

    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${message}\n\nTo save the details to a file, run it again with --log.`,
      { cause: error },
    );
  } finally {
    try {
      await device.close();
    } catch {
      // The port is already gone once the device reboots.
    }
  }
}

async function main(): Promise<void> {
  const options = parseOptions();

  if (options.help) {
    print(helpText);
    return;
  }

  if (options.selfTest) {
    await runSelfTest();
    return;
  }

  if (options.log) startLog();

  const folder = await chooseHolotape(options.name);
  print(`\nSelected ${folder}.`);

  if (options.build) {
    print('Building...');
    await runBuild();
  }

  const sourceMetadata = await readMetadata(
    path.join(rootDir, sectionName, folder),
  );
  const includeOptional = await decideOptional(
    options,
    sourceMetadata.storageOptional?.length ?? 0,
  );

  const plan = await createUploadPlan(
    rootDir,
    artifactRoot,
    folder,
    includeOptional,
  );
  printPlan(plan);

  if (options.dryRun) {
    await dryRun(plan, options);
    return;
  }

  await upload(plan, options);
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`\n${message}\n`);
    log?.write(`ERROR: ${message}`);
    process.exitCode = 1;
  })
  .finally(() => {
    prompt?.close();
    if (log) {
      const shown = path.relative(rootDir, log.filePath).replaceAll('\\', '/');
      process.stdout.write(`\nLog saved to ${shown}\n`);
    }
  });
