/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';

import type { HolotapeCheck, RawMetadata } from '../types.ts';

const rootDir = path.join(process.cwd(), 'dist', 'pip-boy-3000-holotapes');
const sectionName = 'holotapes';
const metadataFileName = 'metadata.json';
// Compiled files the build could not make on this machine (no ARM toolchain).
// The build fails in CI instead of writing this list.
const skippedNativeFile = path.join(rootDir, '..', 'native-skipped.json');

function referencedPaths(metadata: RawMetadata): string[] {
  const paths = [metadata.icon, metadata.readme, ...(metadata.previews ?? [])];

  for (const entry of metadata.storage ?? []) {
    paths.push(entry.source, entry.previewMp3, entry.previewMp4);
  }
  for (const entry of metadata.storageOptional ?? []) {
    paths.push(entry.source, entry.previewMp3, entry.previewMp4);
  }
  return paths.filter((value) => typeof value === 'string');
}

// Check the filepath exists
async function exists(filePath: string): Promise<boolean> {
  return fs
    .access(filePath)
    .then(() => true)
    .catch(() => false);
}

// Check for case-sensitivity and that the filepath exists
async function existsExact(
  baseDir: string,
  relativePath: string,
): Promise<boolean> {
  const segments = relativePath.split(/[/\\]/).filter((s) => s.length > 0);

  if (segments.length === 0) {
    return false;
  }

  let currentDir = baseDir;

  for (const segment of segments) {
    const entries = await fs.readdir(currentDir).catch(() => undefined);

    if (!entries?.includes(segment)) {
      return false;
    }

    currentDir = path.join(currentDir, segment);
  }

  return true;
}

async function checkHolotape(metadataFile: string): Promise<HolotapeCheck> {
  const raw = await fs.readFile(metadataFile, 'utf8');
  const metadata: RawMetadata = JSON.parse(raw);
  const holotapeDir = path.dirname(metadataFile);
  const source = path.relative(rootDir, metadataFile);

  const missing = await Promise.all(
    referencedPaths(metadata).map(async (relativePath) =>
      (await existsExact(holotapeDir, relativePath))
        ? []
        : [`${source}: ${relativePath}`],
    ),
  );

  return { id: metadata.id, missing: missing.flat(), source };
}

// Check for duplicate ids
function duplicateIds(results: HolotapeCheck[]): string[] {
  const sourcesById = new Map<string, string[]>();

  for (const { id, source } of results) {
    if (id === undefined) {
      continue;
    }

    const sources = sourcesById.get(id);

    if (sources) {
      sources.push(source);
    } else {
      sourcesById.set(id, [source]);
    }
  }

  return [...sourcesById.entries()]
    .filter(([, sources]) => sources.length > 1)
    .map(([id, sources]) => `${id} (${sources.sort().join(', ')})`)
    .sort();
}

async function main(): Promise<void> {
  const sectionDir = path.join(rootDir, sectionName);
  const entries = await fs.readdir(sectionDir, { withFileTypes: true });
  const candidates = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(sectionDir, entry.name, metadataFileName));

  const metadataFiles: string[] = [];

  for (const candidate of candidates) {
    if (await exists(candidate)) {
      metadataFiles.push(candidate);
    }
  }

  const skippedNative = new Set(
    (
      JSON.parse(
        await fs.readFile(skippedNativeFile, 'utf8').catch(() => '[]'),
      ) as string[]
    ).map((entry) => entry.replaceAll('\\', '/')),
  );
  const results = await Promise.all(metadataFiles.map(checkHolotape));
  const missing = results
    .flatMap((result) => result.missing)
    .filter((entry) => {
      // "<Name>/metadata.json: storage/FILE.bin" against "<Name>/storage/FILE.bin"
      const [metadataFile, relativePath] = entry.split(': ');
      const key = path.posix.join(
        path.dirname(metadataFile.replaceAll('\\', '/')).split('/').pop() ?? '',
        relativePath ?? '',
      );
      return !skippedNative.has(key);
    });
  const duplicates = duplicateIds(results);
  const generatedScripts = (
    await fs.readdir(rootDir, { recursive: true, withFileTypes: true })
  ).filter(
    (entry) =>
      entry.isFile() &&
      entry.name.endsWith('.JS') &&
      !entry.name.endsWith('.MIN.JS'),
  );
  const invalidScripts: string[] = [];

  for (const entry of generatedScripts) {
    const filePath = path.join(entry.parentPath, entry.name);
    const source = await fs.readFile(filePath, 'utf8');
    const trimmed = source.trim();
    const hasFunctionWrapper = trimmed.includes('(function');
    if (
      source.charCodeAt(0) === 0xfeff ||
      (entry.name === 'APP.JS' &&
        (!hasFunctionWrapper || !trimmed.endsWith('});')))
    ) {
      invalidScripts.push(path.relative(rootDir, filePath));
    }
  }

  for (const entry of missing.sort()) {
    process.stderr.write(`Missing file: ${entry}\n`);
  }

  for (const entry of duplicates) {
    process.stderr.write(`Duplicate id: ${entry}\n`);
  }

  for (const entry of invalidScripts) {
    process.stderr.write(
      `Invalid generated script wrapper or UTF-8 BOM: ${entry}\n`,
    );
  }

  process.stdout.write(
    `Checked ${metadataFiles.length} holotape` +
      `${metadataFiles.length === 1 ? '' : 's'}, ` +
      `${missing.length} missing file${missing.length === 1 ? '' : 's'}, ` +
      `${duplicates.length} duplicate id${duplicates.length === 1 ? '' : 's'}, ` +
      `${invalidScripts.length} invalid script wrapper${invalidScripts.length === 1 ? '' : 's'}.\n`,
  );

  if (
    missing.length > 0 ||
    duplicates.length > 0 ||
    invalidScripts.length > 0
  ) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
