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
 * A holotape with its own `native/build-native.mjs` is built by that script
 * (it gets the toolchain folder and `--out=<file>`). Any other `.c` source is
 * built with the plain recipe:
 *
 *   clang --target=thumbv7em-none-eabi -mcpu=cortex-m4 -mthumb
 *     -mfloat-abi=soft -Os -ffreestanding -fno-builtin -nostdlib
 *     -fno-exceptions -fno-unwind-tables -fno-asynchronous-unwind-tables
 *     -c FILE.c -o file.o
 *   llvm-objcopy -O binary --only-section=.text file.o FILE.bin
 *
 * The toolchain folder (the one holding `clang` and `llvm-objcopy`) is taken
 * from `PIPBOY_TOOLCHAIN`, then `tmp/toolchain/<any>/bin`, then `PATH`. CI
 * must have one. Without one on a contributor's machine the native sources
 * are skipped with a warning, so work on other holotapes is not blocked.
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

/** Maps a `.c` source path to the `.bin` that ships. Other paths are kept. */
export function toNativeOutput(source: string): string {
  return source.replace(/\.c$/, '.bin');
}

function hasTools(dir: string): boolean {
  return (
    existsSync(path.join(dir, `clang${exe}`)) &&
    existsSync(path.join(dir, `llvm-objcopy${exe}`))
  );
}

/** Finds the toolchain's `bin` folder, or `undefined` when there is none. */
export async function findToolchain(
  rootDir: string,
): Promise<string | undefined> {
  const fromEnv = process.env.PIPBOY_TOOLCHAIN;
  if (fromEnv) {
    if (!hasTools(fromEnv)) {
      throw new Error(
        `PIPBOY_TOOLCHAIN is ${fromEnv}, which has no clang and llvm-objcopy.`,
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

function run(command: string, args: string[], cwd: string): void {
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
}

/** Hash of everything a holotape's native build reads. */
async function inputHash(
  holotapeDir: string,
  cPath: string,
  toolBin: string,
): Promise<string> {
  const hash = createHash('sha256');
  const nativeDir = path.join(holotapeDir, 'native');
  const inputs = [cPath];

  if (existsSync(nativeDir)) {
    inputs.push(
      ...(await collectFiles(nativeDir, () => true)).filter(
        (file) => !normalizePath(file).includes('/tests/'),
      ),
    );
  }

  hash.update(toolBin);
  for (const file of inputs.sort()) {
    hash.update(normalizePath(path.relative(holotapeDir, file)));
    hash.update(await fs.readFile(file));
  }

  return hash.digest('hex');
}

function compile(
  rootDir: string,
  holotapeDir: string,
  cPath: string,
  outPath: string,
  toolBin: string,
): void {
  const builder = path.join(holotapeDir, 'native', 'build-native.mjs');

  if (existsSync(builder)) {
    run(process.execPath, [builder, toolBin, `--out=${outPath}`], rootDir);
    return;
  }

  const workDir = path.join(rootDir, 'tmp', 'native', 'plain');
  const object = path.join(
    workDir,
    `${path.basename(holotapeDir)}-${path.basename(cPath, '.c')}.o`,
  );
  run(
    path.join(toolBin, `clang${exe}`),
    [
      '--target=thumbv7em-none-eabi',
      '-mcpu=cortex-m4',
      '-mthumb',
      '-mfloat-abi=soft',
      '-Os',
      '-ffreestanding',
      '-fno-builtin',
      '-nostdlib',
      '-fno-exceptions',
      '-fno-unwind-tables',
      '-fno-asynchronous-unwind-tables',
      '-c',
      cPath,
      '-o',
      object,
    ],
    workDir,
  );
  run(
    path.join(toolBin, `llvm-objcopy${exe}`),
    ['-O', 'binary', '--only-section=.text', object, outPath],
    workDir,
  );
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
              'the folder holding clang and llvm-objcopy.',
          );
        }
        result.skipped.push(shown);
        continue;
      }

      const cacheDir = path.join(rootDir, 'tmp', 'native', 'cache');
      const cached = path.join(
        cacheDir,
        `${await inputHash(holotapeDir, cPath, toolBin)}.bin`,
      );
      await fs.mkdir(path.dirname(outPath), { recursive: true });
      await fs.mkdir(cacheDir, { recursive: true });
      await fs.mkdir(path.join(rootDir, 'tmp', 'native', 'plain'), {
        recursive: true,
      });

      if (existsSync(cached)) {
        await fs.copyFile(cached, outPath);
      } else {
        compile(rootDir, holotapeDir, cPath, outPath, toolBin);
        await fs.copyFile(outPath, cached);
      }
      result.built++;
    }
  }

  return result;
}
