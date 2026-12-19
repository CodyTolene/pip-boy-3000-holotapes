/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
/**
 * Pure encoders for the Espruino commands the uploader sends.
 *
 * Nothing in this file touches a serial port, so every command can be
 * inspected in `--dry-run` and exercised by the self-test.
 *
 * The commands mirror what pip-boy.com sends when it installs a holotape over
 * Web Serial, so a file uploaded here lands on the SD card exactly as a
 * website install would write it.
 *
 * The additions are `crcBlocksExpression`, because the website does not verify
 * what it wrote, and the OS state check and restart that come before a transfer.
 */

/** Raw bytes carried by one base64 chunk. Same as the website. */
export const chunkBytes = 512;

/** Most chunks appended by one command. Same as the website. */
export const maxChunksPerBatch = 8;

/** Bytes hashed per CRC-32 block during verification. */
export const crcBlockBytes = 4096;

/** The JSON object the device prints after the marker for every command. */
export interface DeviceResponse<T> {
  error?: string;
  ok: boolean;
  value?: T;
}

/** A file split into base64 chunks, with the raw length of each chunk. */
export interface EncodedChunks {
  chunks: string[];
  lengths: number[];
}

/** Result of looking for a marker's JSON payload in the receive buffer. */
export interface MarkerScan {
  /** The JSON text, or `null` when it has not fully arrived yet. */
  json: string | null;
  /** The buffer with everything consumed so far removed. */
  rest: string;
}

/** Device paths are sent absolute, without a trailing slash. */
export function normalizeDevicePath(devicePath: string): string {
  if (!devicePath) {
    return '/';
  }

  const normalized = devicePath.startsWith('/') ? devicePath : `/${devicePath}`;

  return normalized.length > 1 && normalized.endsWith('/')
    ? normalized.slice(0, -1)
    : normalized;
}

/** Parent directory of an absolute device path. */
export function deviceDirname(devicePath: string): string {
  const normalized = normalizeDevicePath(devicePath);
  const index = normalized.lastIndexOf('/');

  return index <= 0 ? '/' : normalized.slice(0, index);
}

/** The text the device prints in front of a command's JSON result. */
export function markerFor(markerId: string): string {
  return `<<<PB:${markerId}>>>`;
}

/**
 * Wraps an expression so the device evaluates it and prints the result as
 * JSON behind a unique marker.
 *
 * The marker is assembled on the device from two string pieces, so an echoed
 * copy of the command can never be mistaken for the answer. The expression
 * travels as a JSON string literal handed to `eval`, which keeps the whole
 * command on one line however many lines the expression has.
 */
export function wrapEval(expression: string, markerId: string): string {
  return (
    `(function(){` +
    `try{` +
    `var __m='<<<PB:' + ${JSON.stringify(markerId)} + '>>>';` +
    `var __v=eval(${JSON.stringify(expression)});` +
    `print(__m+JSON.stringify({ok:true,value:__v}));` +
    `}catch(e){` +
    `print(__m+JSON.stringify({ok:false,error:String(e)}));` +
    `}` +
    `})()`
  );
}

/**
 * Finds the JSON object that follows a marker in the receive buffer.
 *
 * Braces are balanced outside string literals, so a payload that arrives in
 * several serial reads is only returned once it is complete.
 */
export function extractJsonAfterMarker(
  buffer: string,
  marker: string,
): MarkerScan {
  let rest = buffer;

  while (true) {
    const markerIndex = rest.indexOf(marker);
    if (markerIndex === -1) {
      return { json: null, rest };
    }

    if (markerIndex > 0) {
      rest = rest.slice(markerIndex);
    }

    let start = marker.length;
    while (start < rest.length && /\s/.test(rest[start])) {
      start += 1;
    }

    if (start >= rest.length) {
      return { json: null, rest };
    }

    if (rest[start] !== '{') {
      rest = rest.slice(marker.length);
      continue;
    }

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < rest.length; i += 1) {
      const ch = rest[i];

      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
        continue;
      }

      if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          return { json: rest.slice(start, i + 1), rest: rest.slice(i + 1) };
        }
      }
    }

    return { json: null, rest };
  }
}

/** Splits a file into base64 chunks of `chunkBytes` raw bytes each. */
export function encodeChunks(bytes: Uint8Array): EncodedChunks {
  const chunks: string[] = [];
  const lengths: number[] = [];

  for (let offset = 0; offset < bytes.length; offset += chunkBytes) {
    const slice = bytes.subarray(offset, offset + chunkBytes);
    chunks.push(Buffer.from(slice).toString('base64'));
    lengths.push(slice.length);
  }

  return { chunks, lengths };
}

/**
 * Creates every missing directory above a file. `fs.mkdir` on the device does
 * not create parents, so each level is probed with `readdirSync` and created
 * when that throws.
 */
export function mkdirParentsExpression(parentPath: string): string {
  return `(function(){
        var fs = require('fs');
        var parts = ${JSON.stringify(parentPath)}.split('/').filter(Boolean);
        var current = '';
        for (var p = 0; p < parts.length; p++) {
          current += '/' + parts[p];
          try {
            fs.readdirSync(current);
          } catch (err) {
            fs.mkdirSync(current);
          }
        }
        return true;
      })()`;
}

/**
 * Truncates the destination to an empty file. This is what overwrites a
 * previous upload, and it makes the following appends valid for a zero-length
 * file too.
 */
export function initFileExpression(fullPath: string): string {
  return `(function(){
        require('fs').writeFileSync(${JSON.stringify(fullPath)}, '');
        return true;
      })()`;
}

/**
 * Appends a batch of base64 chunks to the destination. The device decodes
 * each one with `atob`, whose result is a byte string, so binary data arrives
 * unchanged.
 */
export function appendExpression(
  fullPath: string,
  base64Chunks: readonly string[],
): string {
  return `(function(){
          var chunks = ${JSON.stringify(base64Chunks)};
          var data = '';
          for (var i = 0; i < chunks.length; i++) { data += atob(chunks[i]); }
          require('fs').appendFileSync(${JSON.stringify(fullPath)}, data);
          return true;
        })()`;
}

/**
 * Size of a file on the device, or 0 when it is missing. `fs.statSync`
 * returns `undefined` for a missing path rather than throwing.
 */
export function statSizeExpression(fullPath: string): string {
  return `(function(){var s=require('fs').statSync(${JSON.stringify(fullPath)});return s&&typeof s.size==='number'?s.size:0;})()`;
}

/**
 * CRC-32 of each `crcBlockBytes` block of a file, read back from the SD card
 * on the device. Returns `null` when the firmware lacks `E.openFile` or
 * `E.CRC32`, so the caller can fall back to the size check alone.
 *
 * Hashing in blocks keeps device memory use flat for a file of any size.
 */
export function crcBlocksExpression(
  fullPath: string,
  maxBlocks: number,
): string {
  return (
    `(function(){` +
    `if(typeof E==='undefined'||!E.openFile||!E.CRC32)return null;` +
    `var f=E.openFile(${JSON.stringify(fullPath)},'r');` +
    `if(!f)throw new Error('Unable to open file');` +
    `var out=[],d,n=0;` +
    `while(n++<${maxBlocks}&&(d=f.read(${crcBlockBytes}))&&d.length){out.push(E.CRC32(d));}` +
    `if(f.close)f.close();` +
    `return out;` +
    `})()`
  );
}

/** The board name the firmware reports (`SAPLING` for the Pip-Boy 3000). */
export function boardExpression(): string {
  return `(typeof process !== 'undefined' && process.env) ? process.env.BOARD : undefined`;
}

/**
 * What the Pip-Boy's OS is doing:
 *
 * - `ready`: on its menu or in a holotape, with nothing half loaded.
 * - `starting`: still booting, or in the middle of a menu change.
 * - `stopped`: up, but its screen timer is gone. It is asleep, showing its
 *   error box, left over from an interrupted upload, or shut down by a
 *   holotape that takes the whole device over.
 */
export type OsState = 'ready' | 'starting' | 'stopped';

/** Reports the {@link OsState}. */
export function osStateExpression(): string {
  return (
    `(function(){` +
    `if(typeof Pip==='undefined')return 'starting';` +
    `var flip=Pip.timers&&Pip.timers.flip;` +
    `if(!Pip.remove||(Pip.running&&!flip))return 'stopped';` +
    `return flip&&!Pip.menuChanging?'ready':'starting';` +
    `})()`
  );
}

/**
 * Closes whatever is open, so a game can write its save, then loads the OS
 * again from scratch. The USB connection stays up.
 */
export function restartOsExpression(): string {
  return (
    `(function(){` +
    `try{if(Pip.CURRENT&&Pip.CURRENT.remove)Pip.CURRENT.remove();}catch(e){}` +
    `try{if(Pip.sleeping===true&&Pip.wake)Pip.wake();}catch(e){}` +
    `setTimeout(load,100);` +
    `return true;` +
    `})()`
  );
}

/** What {@link deviceInfoExpression} reports, for the `--log` file. */
export interface DeviceInfo {
  /** Interpreter build, such as `2v29.421`. */
  build?: string;
  /** Free memory blocks, out of `totalMemory`. */
  freeMemory: number;
  menuChanging?: boolean | number;
  /** Pip-OS version, such as `1.2.0`. */
  os?: string | null;
  /** Id of the open menu page or holotape. */
  page?: string;
  running?: boolean;
  sleeping?: boolean | string;
  /** Names of the OS timers that are running. */
  timers?: string | null;
  totalMemory: number;
}

/** Versions, memory, and what the OS is doing. Changes nothing. */
export function deviceInfoExpression(): string {
  return (
    `(function(){` +
    `var p=typeof Pip==='undefined'?{}:Pip,m=process.memory(false);` +
    `return {os:typeof VERSION==='undefined'?null:VERSION,` +
    `build:process.env.VERSION,` +
    `page:p.CURRENT&&p.CURRENT.id,` +
    `running:p.running,menuChanging:p.menuChanging,sleeping:p.sleeping,` +
    `timers:p.timers?Object.keys(p.timers).join(' '):null,` +
    `freeMemory:m.free,totalMemory:m.total};` +
    `})()`
  );
}

/**
 * The end of the log the OS keeps on the SD card. Only the end, because reading
 * the whole file can run the device out of memory.
 */
export function deviceLogExpression(length: number): string {
  return (
    `(function(){` +
    `var p='LOGS/log.txt',s=require('fs').statSync(p);` +
    `if(!s||!s.size)return '';` +
    `var f=E.openFile(p,'r');` +
    `if(s.size>${length})f.seek(s.size-${length});` +
    `var d=f.read(${length});` +
    `f.close();` +
    `return d;` +
    `})()`
  );
}

/**
 * Stops the OS timers, drops the active page, disables the scan effect, and
 * defragments the heap so a transfer has the device's memory and CPU. Every
 * step is feature-detected for older firmware.
 *
 * The page is removed here rather than with `Pip.remove()`, which restarts the
 * device when a page's own cleanup throws. `noReboot` is the firmware's own
 * setting: without it an error box restarts the device 15 seconds later, in
 * the middle of the transfer. It is only changed in memory, never saved.
 */
export function enterFileTransferModeExpression(): string {
  return `
    (() => {
      try {
        if (typeof Pip !== 'undefined') {
          try {
            if (Pip.CURRENT && Pip.CURRENT.remove) Pip.CURRENT.remove();
          } catch (error) {}
          Pip.CURRENT = { remove: function () {} };
          if (Pip.settings && !Pip.settings.noReboot) {
            Pip.settings.noReboot = 'upload';
          }
          if (Pip.removeSubmenu) Pip.removeSubmenu();
          if (Pip.audioStop) Pip.audioStop();
          if (Pip.stopTimers) Pip.stopTimers();
          if (Pip.blitOptions) Pip.blitOptions.noScanEffect = 1;
        }
        if (typeof E !== 'undefined' && E.defrag) E.defrag();
        if (typeof g !== 'undefined') {
          g.clear(1);
          if (g.flip) g.flip();
        }
        return { ok: true };
      } catch (error) {
        return { ok: false, error: String(error) };
      }
    })()
  `;
}

/** Draws a centered status screen while the device is in file transfer mode. */
export function fileTransferStatusExpression(lines: readonly string[]): string {
  return `
    (() => {
      try {
        if (typeof g === 'undefined') return { ok: true };
        var lines = ${JSON.stringify([...lines])};
        var header = lines.length ? lines[0] : '';
        var body = lines.slice(1);
        var headerHeight = 30;
        var bodyLineHeight = 22;
        var totalHeight = headerHeight + body.length * bodyLineHeight;
        var top = g.getHeight() / 2 - totalHeight / 2;
        var centerX = g.getWidth() / 2;
        g.clear(1);
        g.setFontAlign(0, 0);
        g.setFontMonofonto23();
        g.drawString(header, centerX, top + headerHeight / 2);
        g.setFontMonofonto16();
        for (var i = 0; i < body.length; i++) {
          g.drawString(
            body[i],
            centerX,
            top + headerHeight + i * bodyLineHeight + bodyLineHeight / 2,
          );
        }
        if (g.flip) g.flip();
        return { ok: true };
      } catch (error) {
        return { ok: false, error: String(error) };
      }
    })()
  `;
}

/**
 * Restores normal operation without a reboot: scan effect back on, timers
 * restarted, menu reloaded.
 */
export function exitFileTransferModeExpression(): string {
  return `
    (() => {
      try {
        if (typeof Pip !== 'undefined') {
          if (Pip.settings && Pip.settings.noReboot === 'upload') {
            delete Pip.settings.noReboot;
          }
          if (Pip.blitOptions) Pip.blitOptions.noScanEffect = 0;
          if (Pip.startTimers) Pip.startTimers();
          if (Pip.loadMenu) Pip.loadMenu();
        }
        return { ok: true };
      } catch (error) {
        return { ok: false, error: String(error) };
      }
    })()
  `;
}

/**
 * Reboots the device after a short delay, so the answer to this command is
 * sent before the serial link drops.
 */
export function restartDeviceExpression(delayMs: number): string {
  return `(function(){
    try {
      var delayMs = ${delayMs};
      setTimeout(function(){
        E.reboot();
      }, delayMs);

      return {
        ok: true,
        rebooting: true,
        timeoutMs: delayMs,
      };
    } catch (error) {
      return {
        ok: false,
        rebooting: false,
        error: String(error),
      };
    }
  })()`;
}
