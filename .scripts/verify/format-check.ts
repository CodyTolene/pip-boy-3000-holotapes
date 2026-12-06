/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
import process from 'node:process';

import { runBin } from './run-command.ts';

export async function runFormatCheck(): Promise<void> {
  try {
    await runBin('format:check', 'prettier', ['--check', '.']);
  } catch (error: unknown) {
    process.stderr.write(
      '\nFormatting check failed. Run `npm run format` to fix it, then commit again.\n',
    );
    throw error;
  }
}
