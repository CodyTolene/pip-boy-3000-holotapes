/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
/**
 * Small path helpers shared by the build scripts.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';

/** Directory under the repository root that holds every holotape. */
export const sectionName = 'holotapes';

/** Converts Windows separators to forward slashes. */
export function normalizePath(value: string): string {
  return value.replaceAll('\\', '/');
}

/**
 * Walks a directory tree, returning every file whose name passes the filter.
 */
export async function collectFiles(
  dir: string,
  matches: (name: string) => boolean,
): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const found: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      found.push(...(await collectFiles(fullPath, matches)));
    } else if (entry.isFile() && matches(entry.name)) {
      found.push(fullPath);
    }
  }

  return found;
}
