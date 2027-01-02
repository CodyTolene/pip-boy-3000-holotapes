# `.scripts`

Build and verification tooling for this repo.

| Entry       | Role                                                         |
| ----------- | ------------------------------------------------------------ |
| `build.ts`  | Production build into `dist/` (includes registry generation) |
| `build/`    | Build helpers (minify, tokenize, native, paths, registry)    |
| `verify.ts` | Full verification used by `npm run verify`, husky, and CI    |
| `verify/`   | Individual verify steps (layout, lint, typecheck, ...)       |
| `upload.ts` | `npm run upload`: build, then write a holotape to a Pip-Boy  |
| `upload/`   | Upload helpers (plan, serial protocol, device, self-test)    |

## Native (C) sources

A `storage` or `storageOptional` entry whose `source` ends in `.c` is compiled
for the Pip-Boy's Cortex-M4 by `npm run build` and shipped as a `.bin` of the
same name. The compiled file is written to `dist/` only; it is not committed
(the holotape's own `.gitignore` keeps a local copy out of git).

The build needs `clang`, `ld.lld`, `llvm-objcopy` and `llvm-nm` from an LLVM
that targets `thumbv7em-none-eabi`. The
[Arm LLVM Embedded Toolchain 19.1.5](https://github.com/ARM-software/LLVM-embedded-toolchain-for-Arm/releases/tag/release-19.1.5)
is what CI uses. Unpack it under `tmp/toolchain/`, or set `PIPBOY_TOOLCHAIN` to
its `bin` folder. Without a toolchain the build warns and skips the native
files, so you can still work on other holotapes; CI always builds them.

Every `.c` source is built the same way (`build/native.ts`, `build/native.ld`):

```sh
clang --target=thumbv7em-none-eabi -mcpu=cortex-m4 -mthumb -mfloat-abi=soft \
  -Os -ffreestanding -fno-builtin -nostdlib \
  -fno-exceptions -fno-unwind-tables -fno-asynchronous-unwind-tables \
  [the source's own flags] -c FILE.c -o file.o
ld.lld -T native.ld --defsym=__image_base=<base> -e 0 --gc-sections -nostdlib \
  -o file.elf file.o
llvm-objcopy -O binary --only-section=.text file.elf FILE.bin
```

Rules for a native source:

- One `.c` file per image, with any headers next to it in the same folder
  (`#include "NAME.h"`). No libc, no globals: `.data` and `.bss` must be empty.
- The image starts with the first function in the file, or with the function
  placed in a section named `.text.entry` (or `.text.<name>_entry`).
- The image is linked at two addresses and both results must be the same bytes,
  so it has to be position independent. Undefined symbols fail the build.
- A source can ask for more in a comment within its first 100 lines:

  ```c
  /* pipboy-build: -O2 -fropi -ffunction-sections   extra clang flags
   * pipboy-build-max-bytes: 28672                  largest image allowed */
  ```

- List the `.c` file as the metadata `source`, and add the compiled `.bin` to a
  `.gitignore` in the holotape's folder.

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
   `.MIN.JS` build to the `.JS` name in `pipboy`, a `.c` source is sent as the
   `.bin` compiled from it, and other files are sent as they are.
2. Opens the port at 115200 baud. Without `--port` it uses the only port with
   the Pip-Boy's USB vendor id (`0483`) and asks if there are several or none.
3. Waits until the Pip-Boy has finished starting. If it is asleep, showing an
   error, left over from an interrupted upload, or in a game that shut the OS
   down, the script closes what is open and restarts it first.
4. Puts the device in file transfer mode, then for each file: creates the parent
   directories, truncates the file, and appends it in batches of up to eight
   512-byte base64 chunks, each acknowledged by the device.
5. Reads back each file's size and a CRC-32 of every 4096-byte block. A mismatch
   is retried once, then fails the upload. Firmware without `E.CRC32` gets the
   size check only, and the output says so.
6. Writes `APPINFO/<ID>.info` (`id`, `name`, `version`, `files`, `src`, `icon`)
   last, then reboots the device so the holotape registers under ITEMS > MISC.
   In `files`, a file in a subfolder of the holotape's folder is listed as that
   subfolder (`HOLO/MYAPP/ART/`), once, in place of every file in it. The OS
   reads every `.info` file to build that page, and one naming hundreds of files
   runs it out of memory.

The commands are the ones pip-boy.com sends for its own installs. Files a
previous upload wrote that the holotape no longer lists are left on the SD card.

If an upload is interrupted, the Pip-Boy may be left on the blank file transfer
screen with its timers stopped. The next upload restarts it, or reboot it by
hand.

Ctrl-C is only sent after a command that got no answer. It stops whatever the
Pip-Boy is running, and during startup that leaves the OS half loaded. Every
write has a time limit, so a Pip-Boy that stops reading ends the upload with an
error instead of freezing it.

Every upload writes a log to `tmp/upload/` (a dry run doesn't). When one fails
on someone else's computer or Pip-Boy, ask them for the file it names. It has
every command with its timing and answer, what the Pip-Boy printed, its OS
version, memory and state, and the end of its `LOGS/log.txt`. The contents of
the uploaded files are left out. The file is written as the upload goes, so it
is still there after the script is stopped by hand.

# AI-Assisted Changes

Some files in this directory were written with AI assistance so please review
them carefully before you use or change them.

| Date       | Description                                                                                                            | Notes                                                                                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 08/29/2026 | Built out `types/` directory with initial type definitions generated from code.                                        | Fully reviewed and tested, but could use more notes from official API documenation I'm sure.                                                                      |
| 09/05/2026 | Worked with AI to convert the JavaScript files to TypeScript.                                                          | This needs FULL testing by the developers.                                                                                                                        |
| 09/13/2026 | Continued with work on converting Holotape JS files to TS.                                                             | Reviewed and tested.                                                                                                                                              |
| 09/19/2026 | Used AI to help me write the build and verification scripts in `.scripts/`.                                            | Reviewed and tested.                                                                                                                                              |
| 09/19/2026 | Had AI help me update the `README.md` and `agents.md` files with all of my own personal notes and new project updates. | Reviewed and tested.                                                                                                                                              |
| 12/06/2026 | Added `upload.ts`, `device.ts` and `upload/` (`npm run upload`, `npm run device`).                                     | Not created by AI: the install and serial code was copied over from Pip-Boy.com and reused here, with AI helping adapt it to this repo. Tested on a Pip-Boy 3000. |
| 12/06/2026 | Added `build/native.ts` and `build/native.ld`, which compile a holotape's `.c` source to a `.bin` during the build.    | Written with AI assistance. Tested locally; CI step not yet run.                                                                                                  |
| 12/18/2026 | Fixed `npm run upload` freezing after it connects and added a log of every upload (`upload.ts`, `upload/`).            | Written with AI assistance. Tested on a Pip-Boy 3000 (OS 1.2.0).                                                                                                  |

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

An upload needs the port: `release`, run `npm run upload`, then `attach`. It
closes a holotape that has taken the device over and restarts the OS by itself.
