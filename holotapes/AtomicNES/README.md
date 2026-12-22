# Atomic NES

### Info

**Author:** Cody Tolene

**Website(s):**

- [Personal Site](https://www.CodyTolene.com)
- [GitHub](https://github.com/CodyTolene)
- [Pip-Boy](https://www.Pip-Boy.com)

### Description

An NES emulator for the Pip-Boy 3000. It runs your own `.nes` files from the SD
card, in full color, on a native core made from
[NESizm](https://github.com/tswilliamson/nesizm).

Copy your `.nes` files to `ROMS/NES/` on the SD card, then pick PLAY GAME. No
game yet? The optional install offers a free one, listed under
[Free game](#free-game).

Keep `ROMS/NES/` under about 400 files. The Pip-Boy loads all of their names at
once, and with too many it runs out of memory when you open the game list. Long
names take more room.

Sound is off until you turn it on in SETTINGS.

### What it runs

- NES games for NTSC consoles (North America and Japan), in their own colors.
  The menus stay in your Pip-Boy's color.
- These cartridge boards, by mapper number: 0 (NROM), 1 (MMC1), 2 (UNROM), 3
  (CNROM), 4 (MMC3), 7 (AOROM), 9 (MMC2), 10 (MMC4), 11 (Color Dreams), 34
  (BNROM), 66 (GNROM), 69 (FME-7), 71 (Camerica), 79 (NINA-03), 87, 94, 118,
  119, 180 and 206. That's most of the games that were sold.
- Up to 1 MB of program, 512 KB of graphics and 8 KB of cartridge RAM.

The game list tells you when a file can't run, and why. Games for PAL consoles
only, arcade boards and files with a trainer don't run. There's one joypad, and
no light gun, second player or disk system. The extra sound chips in a few
Japanese cartridges are silent.

### Controls

| Input                   | Action                 |
| ----------------------- | ---------------------- |
| Left wheel (rotate)     | Up / Down              |
| Right wheel (rotate)    | Left / Right           |
| Left wheel (press)      | A                      |
| Left wheel (long press) | Start                  |
| STATS (press or hold)   | B                      |
| ITEMS (press or hold)   | Select                 |
| DATA                    | Open or close the menu |
| POWER                   | Exit                   |

These are the defaults, the same as in Atomic GB and Atomic GBC. Everything but
POWER can be changed, see [Button mapping](#button-mapping). In the menus the
wheels always move and the left wheel always selects.

Most games wait for START on their title screen and ignore everything else. The
first time you press A in a game, it presses START too, so the left wheel gets
you in. If the game was showing its demo, press it twice.

### Button mapping

Every game has its own buttons and starts with the defaults above. To change
them, press DATA in the game, then pick SETTINGS and BUTTON MAPPING. The row is
off in the main menu's SETTINGS, because no game is loaded there. Select an
input with the left wheel and change it with the right one:

- Each input can be A, B, SELECT, START, RIGHT, LEFT, UP, DOWN, MENU (opens the
  menu) or OFF (does nothing in a game). More than one can do the same thing.
- STATS, ITEMS and DATA stay down for as long as you hold them, directions
  included. Every click of a wheel is one press. Spin the right wheel fast and
  its direction stays down until just after you stop.
- LEFT WHEEL HOLD is the long press. Set it to OFF and LEFT WHEEL PRESS stays
  down for as long as you hold the wheel in. START is on the long press by
  default, so give it to another input, or use PRESS START in the menu.
- For a game where you hold a direction, a run and a jump button all at once,
  try STATS as LEFT, ITEMS as RIGHT, DATA as A, LEFT WHEEL PRESS as B, LEFT
  WHEEL HOLD as OFF, RIGHT WHEEL LEFT as MENU and RIGHT WHEEL RIGHT as START.
- One input always has to be MENU. To move it, set another one to MENU first.
- RESET TO DEFAULTS puts the table above back.

Button mappings are saved in `ROMS/SETTINGS/NES/`, under the same name as the
game: `ROMS/NES/My Game.nes` gets `ROMS/SETTINGS/NES/My Game.json`. It's loaded
every time that game starts. If you rename the ROM, rename the `.json` too.
Delete it to go back to the defaults.

### Sound and volume

SOUND in SETTINGS turns the game's sound on or off. VOLUME is the Pip-Boy's own
volume until you pick a level from 1 to 9. It only changes the sound of Atomic
NES, and the Pip-Boy's volume is back when you leave. 9 is as loud as the
Pip-Boy's own setting goes, so start low. With SOUND on, each change plays a
short beep at the new level.

### Saving and loading

Atomic NES keeps a game's "battery save", the same one a real cartridge keeps.
It has no save "states", yet.

- **Save:** save inside the game the way the game does it. Atomic NES writes
  that to the SD card within 30 seconds, and again when you return to the
  library or exit. To write it right away, open the menu and pick SAVE GAME.
- **Load:** nothing to do. The save is loaded when you start the game.

Saves are kept in `HOLO/ATOMICNES/SAVES/` as `.SAV` files with the name of the
game: `ROMS/NES/My Game.nes` gets `My Game.SAV`. If you rename the ROM, rename
the `.SAV` too. Copy that folder to back them up. A game with no battery in its
cartridge has nothing to save, and that's most of them.

### Display timing

While it draws, Atomic NES writes to the display faster than the Pip-Boy's own
timing (71 ns a write, not 107) and puts the Pip-Boy's timing back after every
four rows. It's been tested on one Pip-Boy, and displays can differ. If you see
wrong pixels or lines in a game, please
[open an issue](https://github.com/CodyTolene/pip-boy-3000-holotapes/issues) and
say which game and where.

If you build on this code, or an AI does it for you: most holotapes don't need
to draw this way. The normal graphics functions are safer and usually fast
enough.

### Credits

- The emulator core is made from
  [NESizm](https://github.com/tswilliamson/nesizm) by tswilliamson (MIT), an NES
  emulator for Casio calculators. It's a rewrite in C for this chip, and
  `NOTICE.TXT` says what changed.
- The way the native code is loaded and called, and the way it draws straight to
  the display, follow [PipStream](../PipStream/README.md) by Aidan Lee-Calamera
  ([@AidansLab](https://github.com/AidansLab)).

`NOTICE.TXT` is installed with the holotape and carries the third-party license
texts.

### Free game

This is an optional install. It's its author's work, installed unmodified, and
is not part of Atomic NES or covered by Atomic NES's license.

| Game                                             | By           | Installs to            | License |
| ------------------------------------------------ | ------------ | ---------------------- | ------- |
| [Falling](https://github.com/xram64/falling-nes) | tragicmuffin | `ROMS/NES/FALLING.NES` | MIT     |

- Falling: Copyright (c) 2018 tragicmuffin. Steer past the ledges on the way
  down and pick up coins. The file is `falling.nes`, version 1.1, from the
  author's repository.

The game in the preview pictures is Falling.

NES is a trademark of its owner. Atomic NES includes no Nintendo code, game or
artwork.

### AI notice

I used AI assistance from Claude to help me integrate the initial emulator
implementation. Please review it carefully before you rely on it or build on it.

The following visuals were generated with AI assistance:

- Main menu TV and game console.
- Loading menu game cart.

If you're a human artist and want to contribute a better version of these
visuals, please submit your pull-request at the following GitHub repository:
[https://github.com/CodyTolene/pip-boy-3000-holotapes](https://github.com/CodyTolene/pip-boy-3000-holotapes)

#SupportHumanArtists

Thank you for your contribution and for helping to make this project better!

### License

Atomic NES's own code, icon and documentation are licensed under the Creative
Commons Attribution-NonCommercial 4.0 International License. See
[CC-BY-NC-4.0](https://creativecommons.org/licenses/by-nc/4.0/) for more
information. The third-party code and the optional game keep their own licenses,
listed under Credits and Free game.

`SPDX-License-Identifiers: CC-BY-NC-4.0, MIT`
