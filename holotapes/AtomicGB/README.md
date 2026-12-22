# Atomic GB

### Info

**Author:** Cody Tolene

**Website(s):**

- [Personal Site](https://www.CodyTolene.com)
- [GitHub](https://github.com/CodyTolene)
- [Pip-Boy](https://www.Pip-Boy.com)

### Description

A Game Boy emulator for the Pip-Boy 3000. It runs your own `.gb` files from the
SD card on a native build of
[Peanut-GB](https://github.com/deltabeard/Peanut-GB).

Copy your `.gb` files to `ROMS/GB/` on the SD card, then pick PLAY GAME.

No game yet? The optional install offers five free ones, listed under
[Free games](#free-games).

Keep `ROMS/GB/` under about 400 files. The Pip-Boy loads all of their names at
once, and with too many it runs out of memory when you open the game list. Long
names take more room.

Games in `ROMS/` itself are moved to `ROMS/GB/` when you open the game list. If
a game with the same name is already there, the one in `ROMS/` stays where it
is.

Sound is off until you turn it on in SETTINGS. Games run at full speed with it
on or off.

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

These are the defaults. Everything but POWER can be changed, see
[Button mapping](#button-mapping). In the menus the wheels always move and the
left wheel always selects.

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
  down for as long as you hold the wheel in, which is useful for a game where
  holding A jumps higher, like Metroid II. START is on the long press by
  default, so give it to another input, or use PRESS START in the menu.
- One input always has to be MENU. To move it, set another one to MENU first.
- RESET TO DEFAULTS puts the table above back.

Button mappings are saved in `ROMS/SETTINGS/GB/`, under the same name as the
game: `ROMS/GB/My Game.gb` gets `ROMS/SETTINGS/GB/My Game.json`. It's loaded
every time that game starts. If you rename the ROM, rename the `.json` too.
Delete it to go back to the defaults.

### Sound and volume

SOUND in SETTINGS turns the game's sound on or off. VOLUME is the Pip-Boy's own
volume until you pick a level from 1 to 9. It only changes the sound of Atomic
GB, and the Pip-Boy's volume is back when you leave. 9 is as loud as the
Pip-Boy's own setting goes, so start low. With SOUND on, each change plays a
short beep at the new level.

### Saving and loading

Atomic GB keeps a game's "battery save", the same one a real cartridge keeps. It
has no save "states", yet.

- **Save:** save inside the game the way the game does it, for example START
  then SAVE in an RPG. Atomic GB writes that to the SD card within 30 seconds,
  and again when you return to the library or exit. To write it right away,
  press DATA and pick SAVE GAME.
- **Load:** nothing to do. The save is loaded when you start the game, so pick
  CONTINUE (or the game's own load option) on its title screen.

Saves are kept per game in `HOLO/ATOMICGB/SAVES/` as `.SAV` files. Copy that
folder to back them up. A game with no battery in its cartridge has nothing to
save.

### Display timing

While it draws, Atomic GB writes to the display faster than the Pip-Boy's own
timing (71 ns a write, not 107) and puts the Pip-Boy's timing back after every
line. It's been tested on one Pip-Boy, and displays can differ. If you see wrong
pixels or lines in a game, please
[open an issue](https://github.com/CodyTolene/pip-boy-3000-holotapes/issues).

If you build on this code, or an AI does it for you: most holotapes don't need
to draw this way. The normal graphics functions are safer and usually fast
enough.

### Credits

- The emulator core is [Peanut-GB](https://github.com/deltabeard/Peanut-GB)
  v1.3.0 by Mahyar Koshkouei and contributors (MIT). It includes code from
  [SameBoy](https://github.com/LIJI32/SameBoy/) by Lior Halphon (MIT).
- The way the native code is loaded and called, and the way it draws straight to
  the display, follow [PipStream](../PipStream/README.md) by Aidan Lee-Calamera
  ([@AidansLab](https://github.com/AidansLab)).

`NOTICE.TXT` is installed with the holotape and carries the third-party license
texts.

### Free games

These are optional installs. Each one is its author's work, installed
unmodified, and is not part of Atomic GB or covered by Atomic GB's license.

| Game                                                              | By                 | Installs to       | License                           |
| ----------------------------------------------------------------- | ------------------ | ----------------- | --------------------------------- |
| [Tobu Tobu Girl](https://github.com/SimonLarsen/tobutobugirl)     | Tangram Games      | `ROMS/GB/TOBU.GB` | Code MIT, assets CC BY 4.0        |
| [2048 GB](https://github.com/wyattferguson/2048-gb)               | Wyatt Ferguson     | `ROMS/GB/2048.GB` | MIT                               |
| [Snek GB](https://github.com/gb-archive/snek-gbc)                 | zlago              | `ROMS/GB/SNEK.GB` | MIT                               |
| [Game of Life GB](https://github.com/wyattferguson/gameoflife-gb) | Wyatt Ferguson     | `ROMS/GB/LIFE.GB` | MIT                               |
| [Dawn Will Come](https://eishiya.itch.io/dawn-will-come)          | eishiya and others | `ROMS/GB/DAWN.GB` | Code MIT, art and music CC BY 4.0 |

- Tobu Tobu Girl: Copyright (c) 2017 Tangram Games. The file is `tobu.gb` from
  the
  [gbdev Homebrew Hub database](https://github.com/gbdev/database/tree/master/entries/tobutobugirl).
- 2048 GB: Copyright (c) 2025 Wyatt Ferguson. The file is `2048.gb` from release
  v1.1.
- Snek GB: Copyright (c) 2023 zlago. The file is from the
  [gbdev Homebrew Hub database](https://github.com/gbdev/database/tree/master/entries/snek-gbc).
- Game of Life GB: Copyright (c) 2025 Wyatt Ferguson. The file is
  `game-of-life.gb` from release v1.
- Dawn Will Come ([source](https://github.com/eishiya/DawnWillCome)): GBS engine
  code (c) 2020 Chris Maltby, game code (c) 2021 eishiya, artwork (c)
  H0lyhandgrenade and eishiya, music (c) Kezia Salmon. The file is
  `DawnWillCome.gb` from the
  [gbdev Homebrew Hub database](https://github.com/gbdev/database/tree/master/entries/dawn-will-come).

Game Boy is a trademark of its owner. Atomic GB includes no Nintendo code, boot
ROM, game or artwork.

### AI notice

I used AI assistance from Claude to help me integrate the initial emulator
implementation. Please review it carefully before you rely on it or build on it.

The following visuals were generated with AI assistance:

- Main menu game console device.
- Loading menu game cart.

If you're a human artist and want to contribute a better version of these
visuals, please submit your pull-request at the following GitHub repository:
[https://github.com/CodyTolene/pip-boy-3000-holotapes](https://github.com/CodyTolene/pip-boy-3000-holotapes)

#SupportHumanArtists

Thank you for your contribution and for helping to make this project better!

### License

Atomic GB's own code, icon and documentation are licensed under the Creative
Commons Attribution-NonCommercial 4.0 International License. See
[CC-BY-NC-4.0](https://creativecommons.org/licenses/by-nc/4.0/) for more
information. The third-party code and the optional game keep their own licenses,
listed under Credits.

`SPDX-License-Identifiers: CC-BY-NC-4.0, MIT, CC-BY-4.0`
