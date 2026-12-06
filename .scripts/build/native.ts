/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
/**
 * Native (C) holotape sources.
 *
 * A `storage` or `storageOptional` entry whose `source` ends in `.c` is
 * compiled for the Pip-Boy's Cortex-M4 and shipped as a `.bin` of the same
 * name, the way a `.ts` source is shipped as a `.MIN.JS`. The compiled file is
 * written to the production artifact only and is never committed.
 *
 * Every source is built the same way:
 *
 *   clang --target=thumbv7em-none-eabi -mcpu=cortex-m4 -mthumb
 *     -mfloat-abi=soft -Os -ffreestanding -fno-builtin -nostdlib -nostdlibinc
 *     -fno-exceptions -fno-unwind-tables -fno-asynchronous-unwind-tables
 *     [the source's own flags] -c FILE.c -o file.o
 *   ld.lld -T native.ld --defsym=__image_base=<base> -e 0 -nostdlib file.o
 *   llvm-objcopy -O binary --only-section=.text file.elf FILE.bin
 *
 * `native.ld` (next to this file) makes one `.text` holding the code and the
 * read-only data, with a function placed in a section named `.text.entry` or
 * `.text.<name>_entry` first, and refuses `.data` and `.bss`.
 *
 * The image is linked at two addresses and both results have to be the same
 * bytes, which is what makes it safe to load wherever the firmware puts it.
 * The object may not have undefined symbols.
 *
 * A source can ask for more in a comment, anywhere in its first 100 lines:
 *
 *   pipboy-build: -O2 -fropi -ffunction-sections     extra clang flags
 *   pipboy-build-max-bytes: 28672                    largest image allowed
 *
 * Headers a source includes sit next to it (`#include "NAME.h"`). There is no
 * C library: of the `<...>` headers only clang's freestanding ones (stddef.h,
 * stdint.h, stdbool.h, ...) are found.
 *
 * The toolchain folder (the one holding `clang`, `ld.lld`, `llvm-objcopy` and
 * `llvm-nm`) is taken from `PIPBOY_TOOLCHAIN`, then `tmp/toolchain/<any>/bin`,
 * then `PATH`. CI must have one. Without one on a contributor's machine the
 * native sources are skipped with a warning, so work on other holotapes is
 * not blocked.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import type { RawMetadata } from '../types.ts';
import { collectFiles, normalizePath } from './paths.ts';

/** Name of the list of skipped outputs, written next to the artifact. */
export const nativeSkippedFile = 'native-skipped.json';

/** What the native step did. */
export interface NativeResult {
  /** Compiled files written (or taken from the cache). */
  built: number;
  /** Artifact-relative outputs that could not be built: no toolchain. */
  skipped: string[];
}

const exe = process.platform === 'win32' ? '.exe' : '';
const tools = ['clang', 'ld.lld', 'llvm-objcopy', 'llvm-nm'];
const linkerScript = path.join(import.meta.dirname, 'native.ld');
/** The two addresses an image is linked at to prove it can be moved. */
const linkBases = ['0x0', '0x20004000'];
const baseFlags = [
  '--target=thumbv7em-none-eabi',
  '-mcpu=cortex-m4',
  '-mthumb',
  '-mfloat-abi=soft',
  '-Os',
  '-ffreestanding',
  '-fno-builtin',
  '-nostdlib',
  // Only clang's own headers (stddef.h, stdint.h, ...). CI unpacks the
  // toolchain without its C library, so a libc header found here would build
  // locally and fail there.
  '-nostdlibinc',
  '-fno-exceptions',
  '-fno-unwind-tables',
  '-fno-asynchronous-unwind-tables',
];

/** Maps a `.c` source path to the `.bin` that ships. Other paths are kept. */
export function toNativeOutput(source: string): string {
  return source.replace(/\.c$/, '.bin');
}

function hasTools(dir: string): boolean {
  return tools.every((name) => existsSync(path.join(dir, `${name}${exe}`)));
}

/** Finds the toolchain's `bin` folder, or `undefined` when there is none. */
export async function findToolchain(
  rootDir: string,
): Promise<string | undefined> {
  const fromEnv = process.env.PIPBOY_TOOLCHAIN;
  if (fromEnv) {
    if (!hasTools(fromEnv)) {
      throw new Error(
        `PIPBOY_TOOLCHAIN is ${fromEnv}, which does not have ` +
          `${tools.join(', ')}.`,
      );
    }
    return path.resolve(fromEnv);
  }

  const local = path.join(rootDir, 'tmp', 'toolchain');
  const entries = await fs
    .readdir(local, { withFileTypes: true })
    .catch(() => []);
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const bin = path.join(local, entry.name, 'bin');
    if (entry.isDirectory() && hasTools(bin)) return bin;
  }

  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (dir && hasTools(dir)) return dir;
  }

  return undefined;
}

function run(command: string, args: string[], cwd: string): string {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) {
    throw new Error(`Could not run ${command}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(
      `${path.basename(command)} exited ${String(result.status)}\n` +
        `${result.stdout}${result.stderr}`,
    );
  }
  return `${result.stdout}${result.stderr}`;
}

/** What a source asks for in its `pipboy-build` comments. */
interface SourceOptions {
  /** Extra clang flags, after the common ones. */
  flags: string[];
  /** Largest image allowed, in bytes, when the source sets one. */
  maxBytes: number | undefined;
}

function readOptions(source: string): SourceOptions {
  const head = source.split('\n').slice(0, 100).join('\n');
  const flags = [...head.matchAll(/pipboy-build:[ \t]*([^\r\n]*)/g)].flatMap(
    (match) =>
      match[1]
        .replace(/\*\/\s*$/, '')
        .trim()
        .split(/\s+/)
        .filter((flag) => flag.length > 0),
  );
  const max = /pipboy-build-max-bytes:[ \t]*(\d+)/.exec(head);

  for (const flag of flags) {
    // Flags only: nothing here may name another input, output or program.
    if (
      !/^-[A-Za-z][A-Za-z0-9=_+.,-]*$/.test(flag) ||
      /^-(o|c|x|include|I.*)$/.test(flag)
    ) {
      throw new Error(`pipboy-build: ${flag} is not a flag this build takes.`);
    }
  }

  return { flags, maxBytes: max ? Number(max[1]) : undefined };
}

/** Hash of everything one native build reads. */
async function inputHash(cPath: string, toolBin: string): Promise<string> {
  const hash = createHash('sha256');
  const dir = path.dirname(cPath);
  const inputs = [
    cPath,
    linkerScript,
    import.meta.filename,
    ...(await collectFiles(dir, (name) => name.endsWith('.h'))),
  ];

  hash.update(toolBin);
  for (const file of inputs.sort()) {
    hash.update(path.basename(file));
    hash.update(await fs.readFile(file));
  }

  return hash.digest('hex');
}

async function compile(
  workDir: string,
  cPath: string,
  outPath: string,
  toolBin: string,
): Promise<void> {
  const tool = (name: string): string => path.join(toolBin, `${name}${exe}`);
  const shown = path.basename(cPath);
  const options = readOptions(await fs.readFile(cPath, 'utf8'));
  const object = path.join(workDir, 'image.o');

  await fs.rm(workDir, { recursive: true, force: true });
  await fs.mkdir(workDir, { recursive: true });
  run(
    tool('clang'),
    [...baseFlags, ...options.flags, '-c', cPath, '-o', object],
    workDir,
  );

  const undefinedSymbols = run(tool('llvm-nm'), ['-u', object], workDir).trim();
  if (undefinedSymbols) {
    throw new Error(
      `${shown} needs symbols nothing provides:\n${undefinedSymbols}`,
    );
  }

  const images: Buffer[] = [];
  for (const base of linkBases) {
    const elf = path.join(workDir, `image-${base}.elf`);
    const bin = path.join(workDir, `image-${base}.bin`);
    run(
      tool('ld.lld'),
      [
        '-T',
        linkerScript,
        `--defsym=__image_base=${base}`,
        '-e',
        '0',
        '--gc-sections',
        '-nostdlib',
        '-o',
        elf,
        object,
      ],
      workDir,
    );
    run(
      tool('llvm-objcopy'),
      ['-O', 'binary', '--only-section=.text', elf, bin],
      workDir,
    );
    images.push(await fs.readFile(bin));
  }

  const image = images[0];
  if (image.length === 0) {
    throw new Error(`${shown} compiled to an empty image.`);
  }
  if (images.some((other) => !other.equals(image))) {
    throw new Error(
      `${shown} is not position independent: linked at ` +
        `${linkBases.join(' and ')} it gives different bytes.`,
    );
  }
  if (options.maxBytes !== undefined && image.length > options.maxBytes) {
    throw new Error(
      `${shown} compiled to ${image.length} bytes, over its ` +
        `pipboy-build-max-bytes of ${options.maxBytes}.`,
    );
  }

  await fs.writeFile(outPath, image);
}

/**
 * Compiles every `.c` source the metadata files list.
 *
 * @param rootDir Repository root.
 * @param sectionDir `holotapes/` in the repository.
 * @param artifactSectionDir `holotapes/` in the production artifact.
 */
export async function buildNative(
  rootDir: string,
  sectionDir: string,
  artifactSectionDir: string,
): Promise<NativeResult> {
  const result: NativeResult = { built: 0, skipped: [] };
  const metadataFiles = (
    await collectFiles(sectionDir, (name) => name === 'metadata.json')
  ).sort();
  let toolBin: string | undefined;
  let looked = false;

  for (const metadataPath of metadataFiles) {
    const holotapeDir = path.dirname(metadataPath);
    const metadata = JSON.parse(
      await fs.readFile(metadataPath, 'utf8'),
    ) as RawMetadata;
    const sources = [
      ...(metadata.storage ?? []),
      ...(metadata.storageOptional ?? []),
    ]
      .map((entry) => entry?.source)
      .filter(
        (source): source is string =>
          typeof source === 'string' && source.endsWith('.c'),
      );

    for (const source of sources) {
      const cPath = path.join(holotapeDir, source);
      const outPath = path.join(
        artifactSectionDir,
        path.relative(sectionDir, holotapeDir),
        toNativeOutput(source),
      );
      const shown = normalizePath(path.relative(artifactSectionDir, outPath));

      // A locally built copy may have been carried over with the sources. It
      // is never trusted: the file that ships is built from the source here.
      await fs.rm(outPath, { force: true });

      if (!looked) {
        toolBin = await findToolchain(rootDir);
        looked = true;
      }
      if (!toolBin) {
        if (process.env.CI) {
          throw new Error(
            `No ARM toolchain to compile ${shown}. Set PIPBOY_TOOLCHAIN to ` +
              `the folder holding ${tools.join(', ')}.`,
          );
        }
        result.skipped.push(shown);
        continue;
      }

      const nativeDir = path.join(rootDir, 'tmp', 'native');
      const cached = path.join(
        nativeDir,
        'cache',
        `${await inputHash(cPath, toolBin)}.bin`,
      );
      await fs.mkdir(path.dirname(outPath), { recursive: true });
      await fs.mkdir(path.dirname(cached), { recursive: true });

      if (existsSync(cached)) {
        await fs.copyFile(cached, outPath);
      } else {
        await compile(
          path.join(nativeDir, 'build', shown.replaceAll('/', '-')),
          cPath,
          outPath,
          toolBin,
        );
        await fs.copyFile(outPath, cached);
      }
      result.built++;
    }
  }

  return result;
}
