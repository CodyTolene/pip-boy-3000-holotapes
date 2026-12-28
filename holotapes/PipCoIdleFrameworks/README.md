# PIP-CO Idle Frameworks v1.3.0

Adds a 2-minute Pip-Boy idle screensaver with a choice of the built-in PIP-BOY
3000 animation, the 3D PIP-PIPES or 3D PIP-BALL PIPES screensavers, an installed
Mesmetron item, or Pipquarium.

## Options

- **PIP-BOY 3000** — built-in logo/bomb screensaver with its own audio bed.
- **3D PIP-PIPES** — the classic 3D pipes screensaver in the Pip-Boy's green.
  Pipes grow across the screen, turn at rounded bends, and the picture is wiped
  to start again.
- **3D PIP-BALL PIPES** — the same pipes, with shiny ball joints.
- **Mesmetron** — installed Mesmetron entries are discovered from
  `HOLO/MESMETRON/TITLE.JS`. Mesmetron is not bundled.
- **Pipquarium** — appears automatically when `HOLO/PIPQUARIUM/APP.JS` exists.
  Pipquarium is not bundled.
- **Disable Screensaver** — one press switches every screensaver off.

Only one idle provider can be active at a time. The one that is on is named on
the left of the menu.

## Menu

The menu has the same look as PIP-CO Startup Systems: the logo on the left with
**Screensaver Enabled:** (which one is on, or NONE), **Wait Time** and where you
are in the list, and the list on the right with a scroll bar. Every screensaver
has its own screen with **Idle: ENABLED / DISABLED**, **Preview Screensaver**
and **< Back**. All text is the Pip-Boy's own Monofonto16.

**Disable Screensaver** sits right above **< Back**. When you leave the app with
everything disabled nothing waits in memory, so a game that wants a lot of free
memory gets it.

## Controls

- **Left wheel, rotate** — move the selection.
- **Left wheel, press** — open a screensaver, toggle Idle, Preview, Disable
  Screensaver, or Back.
- **Either wheel while a preview/screensaver is active** — exit the idle
  renderer.

## Runtime and memory design

The settings UI is not kept resident. On exit it stores the selection and arms a
lightweight wake watcher. The wake watcher waits for two minutes of inactivity,
then loads `IDLE.JS`, which loads the service and only the selected renderer.

TypeScript sources live under `storage/` and are listed in `metadata.json` as
`source` entries. The build emits the compact `.JS` runtime that installs to the
device. Large components are lazy-loaded only when needed, and whole-module
`ram` directives are avoided so normal Pip-Boy use keeps a smaller resident
footprint.

Changes in this version:

- `APP.JS` is a small starter that reads `APPMAIN.JS` (the menu) from the SD
  card, evaluates it and lets the text go, so the text of the menu is not kept
  in memory while the app runs. Both files are installed together; if
  `APPMAIN.JS` is missing the app shows "APPMAIN.JS MISSING" instead of opening.
- The wake watcher is made with `new Function` instead of `eval`, so it holds
  only itself while it waits and not the whole menu.
- The 3D pipes are one renderer file, `PIPESRUN.JS`, loaded by the service like
  `BOMBRUN.JS`. It copies only the rows of the screen that were painted.
- The saved enabled value 2 is 3D PIP-PIPES and 3 is 3D PIP-BALL PIPES; an older
  saved 4 or 5 (test builds) reads as PIP-BOY 3000.
- The maze, flower box, Mystify and RANDOM screensavers of the test builds are
  not part of this version.

Memory numbers measured on a PC copy of the Espruino with the built files, not
on a Pip-Boy: with a screensaver left on, about 140 memory blocks stay in use
after the app is left (the wake watcher); the whole idle start (watcher,
`IDLE.JS`, service and 3D PIP-PIPES) peaks at about 1500 blocks.

## Installation

Install through pip-boy.com.

## Firmware tested

Designed for The Wand Company Pip-Boy 3000 firmware 1.1.6. An earlier build of
the 3D PIP-PIPES screensaver was seen running as the screensaver on a real
Pip-Boy 3000a; the menu and the rest of this version were tested on a PC copy of
the Espruino with the built files. Real-device idle/wake/menu behavior remains
the final source of truth.

## Credits

@LlamaYeYe

New logo refined with ChatGPT. Mesmetron and Pipquarium are separate apps by
their own authors and are not included.
