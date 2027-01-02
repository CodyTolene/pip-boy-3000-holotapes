/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
/**
 * Works out what an upload will write: every device path, the built file that
 * supplies it, and the `.info` registration file.
 *
 * Everything is read from the production artifact under `dist/`, so the bytes
 * sent are the bytes a pip-boy.com install would fetch. In that artifact a
 * script's `source` already points at its `.MIN.JS` build, while `pipboy`
 * keeps the on-device `.JS` name.
 *
 * The `.info` file is written the way a pip-boy.com install writes it.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';

import { sectionName } from '../build/paths.ts';
import type { RawMetadata, StorageEntry } from '../types.ts';

/** Icon every holotape without its own IMG icon points at. Never uploaded. */
const sharedIconPath = 'APPINFO/HOLO.IMG';

/** One file to write to the device. */
export interface UploadFile {
  /** The content to send. */
  bytes: Buffer;
  /** Destination on the SD card, without a leading slash. */
  devicePath: string;
  /** Which part of the metadata asked for it. */
  kind: 'storage' | 'optional' | 'icon' | 'info';
  /**
   * Built file the bytes came from, relative to the repository root. For a
   * compiled file it is the C source in the artifact, marked `(compiled)`.
   */
  source: string;
}

/**
 * The `files` list of the `.info` file. A file in a subfolder of the
 * holotape's folder (`HOLO/MYAPP/ART/S07.IMG`) is listed as that subfolder
 * with a trailing slash (`HOLO/MYAPP/ART/`), once, in place of every file in
 * it. The OS reads every `.info` file into memory to build the ITEMS > MISC
 * list, and one that names hundreds of files runs it out of memory.
 */
export function infoFileList(devicePaths: string[]): string[] {
  const listed: string[] = [];
  for (const devicePath of devicePaths) {
    const parts = devicePath.split('/');
    const entry =
      parts[0] === 'HOLO' && parts.length > 3
        ? `${parts.slice(0, 3).join('/')}/`
        : devicePath;
    if (!listed.includes(entry)) listed.push(entry);
  }
  return listed;
}

/** Everything one upload writes, in order. The `.info` file is last. */
export interface UploadPlan {
  /** Every file including the `.info` file. */
  files: UploadFile[];
  /** Folder name under `holotapes/`. */
  folder: string;
  /** Metadata `id`. */
  id: string;
  /** The `.info` file's JSON text. */
  infoJson: string;
  /** The `.info` file's device path. */
  infoPath: string;
  /** Metadata `name`. */
  name: string;
  /** Optional entries the metadata lists, whether or not they are included. */
  optionalAvailable: StorageEntry[];
}

function stripLeadingSlash(value: string): string {
  return value.replace(/^\/+/, '');
}

/** Folder names under `holotapes/` that have a `metadata.json`. */
export async function listHolotapes(rootDir: string): Promise<string[]> {
  const sectionDir = path.join(rootDir, sectionName);
  const entries = await fs.readdir(sectionDir, { withFileTypes: true });
  const names: string[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      await fs.access(path.join(sectionDir, entry.name, 'metadata.json'));
      names.push(entry.name);
    } catch {
      // No metadata.json: the holotape is not registered yet.
    }
  }

  return names.sort((a, b) => a.localeCompare(b));
}

/** Reads a holotape's `metadata.json` from the given tree. */
export async function readMetadata(holotapeDir: string): Promise<RawMetadata> {
  const metadataPath = path.join(holotapeDir, 'metadata.json');
  const parsed: unknown = JSON.parse(await fs.readFile(metadataPath, 'utf8'));

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${metadataPath} is not a JSON object.`);
  }

  return parsed as RawMetadata;
}

function entriesOf(
  list: StorageEntry[] | undefined,
  label: string,
  metadataPath: string,
): StorageEntry[] {
  for (const entry of list ?? []) {
    if (typeof entry?.pipboy !== 'string' || !entry.pipboy) {
      throw new Error(`${metadataPath}: a ${label} entry has no "pipboy".`);
    }
    if (typeof entry.source !== 'string' || !entry.source) {
      throw new Error(
        `${metadataPath}: ${label} entry ${entry.pipboy} has no "source".`,
      );
    }
  }

  return list ?? [];
}

/**
 * Builds the upload plan for one holotape from the production artifact.
 *
 * @param rootDir Repository root.
 * @param artifactRoot `dist/pip-boy-3000-holotapes`.
 * @param folder Holotape folder name.
 * @param includeOptional Whether `storageOptional` files are uploaded too.
 */
export async function createUploadPlan(
  rootDir: string,
  artifactRoot: string,
  folder: string,
  includeOptional: boolean,
): Promise<UploadPlan> {
  const holotapeDir = path.join(artifactRoot, sectionName, folder);
  const metadataPath = path.join(holotapeDir, 'metadata.json');
  const metadata = await readMetadata(holotapeDir);

  if (typeof metadata.id !== 'string' || !metadata.id) {
    throw new Error(`${metadataPath} has no "id".`);
  }

  const id = metadata.id;
  const name = metadata.name ?? id;
  const storage = entriesOf(metadata.storage, 'storage', metadataPath);
  const optionalAvailable = entriesOf(
    metadata.storageOptional,
    'storageOptional',
    metadataPath,
  );
  const files: UploadFile[] = [];
  // The repository's own metadata still names the C source of a compiled file.
  const repoMetadata = await readMetadata(
    path.join(rootDir, sectionName, folder),
  ).catch((): RawMetadata => ({}));
  const compiledFrom = new Map<string, string>();
  for (const entry of [
    ...(repoMetadata.storage ?? []),
    ...(repoMetadata.storageOptional ?? []),
  ]) {
    if (typeof entry?.source === 'string' && entry.source.endsWith('.c')) {
      compiledFrom.set(entry.pipboy, entry.source);
    }
  }

  const add = async (
    devicePath: string,
    source: string,
    kind: UploadFile['kind'],
  ): Promise<void> => {
    const sourcePath = path.join(holotapeDir, source);
    let bytes: Buffer;
    try {
      bytes = await fs.readFile(sourcePath);
    } catch {
      throw new Error(
        `${path.relative(rootDir, sourcePath)} is missing from the build, ` +
          `but ${folder}/metadata.json lists it for ${devicePath}.`,
      );
    }

    const cSource = compiledFrom.get(devicePath);
    files.push({
      bytes,
      devicePath: stripLeadingSlash(devicePath),
      kind,
      source: cSource
        ? `${path
            .relative(rootDir, path.join(holotapeDir, cSource))
            .replaceAll('\\', '/')} (compiled)`
        : path.relative(rootDir, sourcePath).replaceAll('\\', '/'),
    });
  };

  for (const entry of storage) {
    await add(entry.pipboy, entry.source, 'storage');
  }

  if (includeOptional) {
    for (const entry of optionalAvailable) {
      await add(entry.pipboy, entry.source, 'optional');
    }
  }

  // Only a Pip-Boy native IMG icon is installed; a PNG is website artwork and
  // leaves the holotape on the shared icon.
  let iconPath = sharedIconPath;
  if (typeof metadata.icon === 'string') {
    const iconName = path.posix.basename(metadata.icon).toUpperCase();
    if (iconName.endsWith('.IMG')) {
      iconPath = `APPINFO/${iconName}`;
      await add(iconPath, metadata.icon, 'icon');
    }
  }

  const appEntry = storage.find((entry) => /\/APP\.JS$/i.test(entry.pipboy));
  const infoPath = `APPINFO/${id.toUpperCase()}.info`;
  const infoJson = JSON.stringify(
    {
      id,
      name,
      version: metadata.version ?? '0.0.0',
      files: infoFileList(files.map((file) => file.devicePath)).join(','),
      src: stripLeadingSlash(
        appEntry?.pipboy ?? `HOLO/${id.toUpperCase()}/APP.JS`,
      ),
      icon: iconPath,
    },
    null,
    2,
  );

  files.push({
    bytes: Buffer.from(infoJson, 'utf8'),
    devicePath: infoPath,
    kind: 'info',
    source: '(generated)',
  });

  return { files, folder, id, infoJson, infoPath, name, optionalAvailable };
}
