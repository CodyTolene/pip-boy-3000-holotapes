/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
/**
 * The real serial port, through the `serialport` package.
 *
 * `serialport` is imported lazily so `--dry-run` and the self-test never load
 * its native binding.
 */
import type { SerialLink } from './device.ts';

/** USB vendor id (STMicroelectronics) the Pip-Boy enumerates as. */
const pipBoyVendorId = '0483';

/** A serial port the operating system reports. */
export interface PortCandidate {
  /** Human-readable description for the port list. */
  description: string;
  /** True when the USB vendor id matches the Pip-Boy's. */
  isPipBoy: boolean;
  /** What to open: `COM5`, `/dev/ttyACM0`, ... */
  path: string;
}

function callback(
  resolve: () => void,
  reject: (error: Error) => void,
): (error?: Error | null) => void {
  return (error) => {
    if (error) {
      reject(error);
    } else {
      resolve();
    }
  };
}

/** Lists serial ports, Pip-Boy candidates first. Opens nothing. */
export async function listPorts(): Promise<PortCandidate[]> {
  const { SerialPort } = await import('serialport');
  const ports = await SerialPort.list();

  return ports
    .map((port) => {
      const details = [
        port.manufacturer,
        port.vendorId && port.productId
          ? `USB ${port.vendorId}:${port.productId}`
          : undefined,
      ].filter(Boolean);

      return {
        description: details.join(', '),
        isPipBoy: port.vendorId?.toLowerCase() === pipBoyVendorId,
        path: port.path,
      };
    })
    .sort(
      (a, b) =>
        Number(b.isPipBoy) - Number(a.isPipBoy) || a.path.localeCompare(b.path),
    );
}

/**
 * Opens a port with the settings pip-boy.com uses: 115200 baud, then DTR and
 * RTS raised. The device is USB CDC, so the baud rate is nominal.
 */
export async function openSerialLink(portPath: string): Promise<SerialLink> {
  const { SerialPort } = await import('serialport');
  const port = new SerialPort({
    autoOpen: false,
    baudRate: 115200,
    path: portPath,
  });

  // Failed writes and closes already reject below. Without a listener the port
  // would also raise them as an uncaught error and end the process.
  port.on('error', () => undefined);

  await new Promise<void>((resolve, reject) => {
    port.open(callback(resolve, reject));
  });

  try {
    await new Promise<void>((resolve, reject) => {
      port.set({ dtr: true, rts: true }, callback(resolve, reject));
    });
  } catch {
    // Some drivers do not support manual signal control.
  }

  return {
    close: () =>
      new Promise<void>((resolve, reject) => {
        if (!port.isOpen) {
          resolve();
          return;
        }
        port.close(callback(resolve, reject));
      }),
    onData: (listener) => {
      port.on('data', (chunk: Buffer) => {
        listener(chunk);
      });
    },
    write: (data) =>
      new Promise<void>((resolve, reject) => {
        // No drain: the device answers every command, and waiting for the
        // driver to flush is one more call that can block for good.
        port.write(Buffer.from(data), callback(resolve, reject));
      }),
  };
}
