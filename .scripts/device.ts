/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes (https://github.com/CodyTolene/pip-boy-3000-holotapes).
 * Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE in the
 * repository root. Noncommercial use only: commercial use of this tooling is
 * reserved to Cody Tolene and Pip-Boy.com.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 */
/**
 * Stays connected to a Pip-Boy 3000 so a holotape can be driven and watched
 * from the terminal, the way the log on pip-boy.com's create page watches it.
 *
 *   npm run device -- serve [--port COM3]   hold the port, log, take commands
 *   npm run device -- eval "<js>"           run an expression, print its value
 *   npm run device -- send "<js>"           send a line, don't wait for a value
 *   npm run device -- log [--from N]        print the device log from byte N
 *   npm run device -- release               close the port (for an upload)
 *   npm run device -- attach                open it again
 *   npm run device -- stop                  end the serve process
 *
 * `serve` is the only command that touches the serial port. It listens on
 * 127.0.0.1 only, and the other commands are small clients of it, so a test
 * can send many commands without the port being opened and closed (which
 * resets nothing on the device, but loses whatever it printed in between).
 *
 * Everything the device prints goes to tmp/device/log.txt as it arrives.
 * No Ctrl-C is sent on connect or before a command: on Espruino that
 * interrupts whatever is running, which would break the holotape under test.
 */
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import {
  createServer,
  request,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';

import { PipBoyDevice, type SerialLink } from './upload/device.ts';
import { listPorts, openSerialLink } from './upload/serial.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const logDir = path.join(root, 'tmp', 'device');
const logFile = path.join(logDir, 'log.txt');
const httpPort = 7313;

/** What a client asks the serve process to do. */
interface DeviceRequest {
  /** The expression or line, for eval and send. */
  code?: string;
  /** Byte offset to read the log from. */
  from?: number;
  /** How long eval waits for its value, in milliseconds. */
  timeoutMs?: number;
}

/** What the serve process answers. */
interface DeviceReply {
  error?: string;
  /** The log text asked for. */
  log?: string;
  /** The log's length in bytes, to pass as `from` next time. */
  next?: number;
  ok: boolean;
  /** An eval's value, as JSON text. */
  value?: string;
}

function argAfter(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

/** Picks the port: the one named, else the only ST (vendor 0483) device. */
async function choosePort(named: string | undefined): Promise<string> {
  if (named) {
    return named;
  }

  const ports = await listPorts();
  const candidates = ports.filter((port) => port.isPipBoy);

  if (candidates.length !== 1) {
    throw new Error(
      `Expected one Pip-Boy, found ${candidates.length}. Ports: ` +
        `${ports.map((port) => port.path).join(', ') || 'none'}. ` +
        'Name one with --port.',
    );
  }

  return candidates[0].path;
}

function readBody(message: IncomingMessage): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const parts: Buffer[] = [];
    message.on('data', (chunk: Buffer) => parts.push(chunk));
    message.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    message.on('error', reject);
  });
}

async function serve(args: readonly string[]): Promise<void> {
  const portPath = await choosePort(argAfter(args, '--port'));
  let link: SerialLink | undefined;
  let device: PipBoyDevice | undefined;
  let busy: Promise<void> = Promise.resolve();

  mkdirSync(logDir, { recursive: true });
  writeFileSync(logFile, '');

  const attach = async (): Promise<void> => {
    if (link) {
      return;
    }

    const decoder = new StringDecoder('utf8');
    const opened = await openSerialLink(portPath);
    opened.onData((chunk) => {
      appendFileSync(logFile, decoder.write(Buffer.from(chunk)));
    });
    link = opened;
    device = new PipBoyDevice(opened);
  };

  const release = async (): Promise<void> => {
    const open = link;
    link = undefined;
    device = undefined;
    if (open) {
      await open.close();
    }
  };

  const handle = async (
    action: string,
    body: DeviceRequest,
  ): Promise<DeviceReply> => {
    if (action === 'log') {
      const all = readFileSync(logFile);
      return {
        log: all.subarray(body.from ?? 0).toString('utf8'),
        next: all.length,
        ok: true,
      };
    }

    if (action === 'release') {
      await release();
      return { ok: true };
    }

    if (action === 'attach') {
      await attach();
      return { ok: true };
    }

    if (action === 'stop') {
      await release();
      setTimeout(() => process.exit(0), 50);
      return { ok: true };
    }

    if (!link || !device) {
      return { error: 'The port is released. Run attach first.', ok: false };
    }

    if (action === 'send') {
      await link.write(Buffer.from(`${body.code ?? ''}\r\n`, 'utf8'));
      return { ok: true };
    }

    if (action === 'eval') {
      const answer = await device.evalJson<object | string | number | null>(
        body.code ?? '',
        body.timeoutMs ?? 10000,
        { interruptBeforeEval: false },
      );
      return answer.ok
        ? { ok: true, value: JSON.stringify(answer.value) }
        : { error: answer.error ?? 'no response', ok: false };
    }

    return { error: `Unknown action ${action}.`, ok: false };
  };

  await attach();

  const server = createServer(
    (message: IncomingMessage, response: ServerResponse) => {
      // One command at a time: two evals at once would interleave on the wire.
      busy = busy.then(async () => {
        let reply: DeviceReply;
        try {
          const text = await readBody(message);
          reply = await handle(
            (message.url ?? '/').slice(1),
            (text ? JSON.parse(text) : {}) as DeviceRequest,
          );
        } catch (error) {
          reply = { error: String(error), ok: false };
        }
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify(reply));
      });
    },
  );

  server.listen(httpPort, '127.0.0.1', () => {
    console.log(
      `Connected to ${portPath}. Log: ${path.relative(root, logFile)}. ` +
        `Commands on 127.0.0.1:${httpPort}.`,
    );
  });
}

function ask(action: string, body: DeviceRequest): Promise<DeviceReply> {
  return new Promise<DeviceReply>((resolve, reject) => {
    const outgoing = request(
      {
        host: '127.0.0.1',
        method: 'POST',
        path: `/${action}`,
        port: httpPort,
      },
      (incoming) => {
        readBody(incoming).then(
          (text) => resolve(JSON.parse(text) as DeviceReply),
          reject,
        );
      },
    );
    outgoing.on('error', () =>
      reject(new Error('No serve process. Start one: npm run device -- serve')),
    );
    outgoing.end(JSON.stringify(body));
  });
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const action = args[0] ?? 'help';

  if (action === 'serve') {
    await serve(args);
    return;
  }

  if (action === 'help' || action === '--help') {
    console.log(
      'npm run device -- serve|eval "<js>"|send "<js>"|log [--from N]|' +
        'release|attach|stop',
    );
    return;
  }

  const timeout = argAfter(args, '--timeout');
  const from = argAfter(args, '--from');
  const reply = await ask(action, {
    code: args[1],
    from: from ? Number(from) : undefined,
    timeoutMs: timeout ? Number(timeout) : undefined,
  });

  if (!reply.ok) {
    console.error(reply.error ?? 'failed');
    process.exitCode = 1;
    return;
  }

  if (reply.log !== undefined) {
    process.stdout.write(reply.log);
    console.log(`\n[next ${reply.next ?? 0}]`);
  } else {
    console.log(reply.value ?? 'ok');
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
