/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
/**
 * Validate every `holotapes/<name>/metadata.json` against
 * `.scripts/metadata.schema.json` (JSON Schema draft-07) with Ajv.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { Ajv } from 'ajv';

const SCHEMA_PATH = '.scripts/metadata.schema.json';
const HOLOTAPES_DIR = 'holotapes';

function readJson(file: string): object {
  return JSON.parse(readFileSync(file, 'utf8')) as object;
}

export function runValidateMetadata(): Promise<void> {
  process.stdout.write('\n==> validate-metadata\n');

  const ajv = new Ajv({ allErrors: true });
  const validate = ajv.compile(readJson(SCHEMA_PATH));

  const files = readdirSync(HOLOTAPES_DIR)
    .map((name) => path.posix.join(HOLOTAPES_DIR, name, 'metadata.json'))
    .filter((file) => statSync(file, { throwIfNoEntry: false })?.isFile())
    .sort();

  if (files.length === 0) {
    return Promise.reject(
      new Error(`validate-metadata found no ${HOLOTAPES_DIR}/*/metadata.json`),
    );
  }

  let failed = 0;
  for (const file of files) {
    if (validate(readJson(file))) {
      process.stdout.write(`${file} valid\n`);
      continue;
    }
    failed++;
    process.stderr.write(`${file} invalid\n`);
    for (const error of validate.errors ?? []) {
      const where = error.instancePath || '(root)';
      process.stderr.write(`  ${where} ${error.message ?? 'is invalid'}\n`);
    }
  }

  if (failed > 0) {
    return Promise.reject(
      new Error(`validate-metadata failed for ${failed} file(s)`),
    );
  }
  return Promise.resolve();
}
