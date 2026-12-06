# `.scripts`

Build and verification tooling for this repo.

| Entry       | Role                                                         |
| ----------- | ------------------------------------------------------------ |
| `build.ts`  | Production build into `dist/` (includes registry generation) |
| `build/`    | Build helpers (minify, tokenize, paths, registry)            |
| `verify.ts` | Full verification used by `npm run verify`, husky, and CI    |
| `verify/`   | Individual verify steps (layout, lint, typecheck, ...)       |
| `upload.ts` | `npm run upload`: build, then write a holotape to a Pip-Boy  |
| `upload/`   | Upload helpers (plan, serial protocol, device, self-test)    |

## Upload to a device

`npm run upload` (there is no `npm upload`; npm only runs custom scripts through
`run`) installs one holotape on a Pip-Boy 3000 connected by USB.

```sh
npm run upload                          # numbered list, pick by number or name
npm run upload -- AtomicGB              # skip the list (folder name or id)
npm run upload -- AtomicGB --port COM5  # choose the serial port
npm run upload -- AtomicGB --dry-run    # print the plan, open no port
npm run upload -- --self-test           # offline protocol checks
```

Other flags: `--optional` / `--no-optional` (the `storageOptional` files; asked
when neither is given), `--no-build` (reuse `dist/`), `--no-reboot`.

What it does:

1. Runs the normal build and reads the chosen holotape from
   `dist/pip-boy-3000-holotapes/holotapes/<Name>/`. Scripts are sent from their
   `.MIN.JS` build to the `.JS` name in `pipboy`; other files are sent as they
   are.
2. Opens the port at 115200 baud. Without `--port` it uses the only port with
   the Pip-Boy's USB vendor id (`0483`) and asks if there are several or none.
3. Puts the device in file transfer mode, then for each file: creates the parent
   directories, truncates the file, and appends it in batches of up to eight
   512-byte base64 chunks, each acknowledged by the device.
4. Reads back each file's size and a CRC-32 of every 4096-byte block. A mismatch
   is retried once, then fails the upload. Firmware without `E.CRC32` gets the
   size check only, and the output says so.
5. Writes `APPINFO/<ID>.info` (`id`, `name`, `version`, `files`, `src`, `icon`)
   last, then reboots the device so the holotape registers under ITEMS > MISC.

The commands are the ones pip-boy.com sends for its own installs;
`upload/protocol.ts` names the source of each. Files a previous upload wrote
that the holotape no longer lists are left on the SD card.

If an upload is interrupted, the Pip-Boy may be left on the blank file transfer
screen with its timers stopped. Reboot it to recover.

# AI-Assisted Changes

Some files in this directory were written with AI assistance so please review
them carefully before you use or change them.

| Date       | Description                                                                                                            | Notes                                                                                        |
| ---------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 08/29/2026 | Built out `types/` directory with initial type definitions generated from code.                                        | Fully reviewed and tested, but could use more notes from official API documenation I'm sure. |
| 09/05/2026 | Worked with AI to convert the JavaScript files to TypeScript.                                                          | This needs FULL testing by the developers.                                                   |
| 09/13/2026 | Continued with work on converting Holotape JS files to TS.                                                             | Reviewed and tested.                                                                         |
| 09/19/2026 | Used AI to help me write the build and verification scripts in `.scripts/`.                                            | Reviewed and tested.                                                                         |
| 09/19/2026 | Had AI help me update the `README.md` and `agents.md` files with all of my own personal notes and new project updates. | Reviewed and tested.                                                                         |

Personally reviewed and tested all AI-assisted changes, which were mostly
converting JS to TS files, and building scripts that test the code thoroughly.
Cody Tolene - 9/19/2026

## Stay connected to a device

`npm run device -- serve` holds the serial port open, writes everything the
Pip-Boy prints to `tmp/device/log.txt`, and takes commands on 127.0.0.1:7313.
The other subcommands are clients of it:

```text
npm run device -- eval "process.memory(false).free"   run an expression, print its value
npm run device -- send "h.dump()"                     send a line, no value
npm run device -- log --from 0                        print the device log
npm run device -- release                             close the port (for an upload)
npm run device -- attach                              open it again
npm run device -- stop                                end the serve process
```

No Ctrl-C is sent, so a running holotape is not interrupted. Useful expressions:
`Pip.loadHolotape('HOLO/<ID>/APP.JS')` starts a holotape, `Pip.emit('knob1', 1)`
/ `-1` / `0` turns or presses the left wheel (`knob2` is the right one), and
`Pip.emit('mode', 0)` / `1` / `2` is STATS, ITEMS or DATA for an app that
listens for `mode`. `h.dump()` prints the screen buffer as a BMP data URL.

An upload needs the port and the OS: reboot a holotape that has taken the device
over (`E.reboot()`), `release`, run `npm run upload`, then `attach`.
