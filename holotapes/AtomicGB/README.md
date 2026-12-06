# Atomic GB

By [@CodyTolene](https://github.com/CodyTolene).

A Game Boy emulator for the Pip-Boy 3000. It runs your own `.gb` files from the
SD card on a native build of
[Peanut-GB](https://github.com/deltabeard/Peanut-GB), with sound, battery saves
and no computer attached.

Copy your `.gb` files to `ROMS/` on the SD card, then pick PLAY GAME. No game
yet? The optional install offers five free ones, listed under
[Free games](#free-games).

Sound is off until you turn it on in SETTINGS. Game Boy Color only games, save
states and the MBC3 clock are not supported.

### Controls

| Input                   | Action                 |
| ----------------------- | ---------------------- |
| Left wheel (rotate)     | Up / Down              |
| Right wheel (rotate)    | Left / Right           |
| Left wheel (press)      | A                      |
| Left wheel (long press) | Select                 |
| STATS                   | B                      |
| ITEMS                   | Start                  |
| DATA                    | Open or close the menu |
| POWER                   | Exit                   |

Each click of a wheel is one press of that direction. STATS and ITEMS stay down
for as long as you hold them. In the menus, turn a wheel to move and press the
left wheel to select.

### Saving and loading

Atomic GB keeps a game's battery save, the same one a real cartridge keeps. It
has no save states.

- **Save:** save inside the game the way the game does it, for example START
  then SAVE in an RPG. Atomic GB writes that to the SD card within 30 seconds,
  and again when you return to the library or exit. To write it right away,
  press DATA and pick SAVE GAME.
- **Load:** nothing to do. The save is loaded when you start the game, so pick
  CONTINUE (or the game's own load option) on its title screen.

Saves are kept per game in `HOLO/ATOMICGB/SAVES/` as `.SAV` files. Copy that
folder to back them up. A game with no battery in its cartridge has nothing to
save.

### Credits

- The emulator core is [Peanut-GB](https://github.com/deltabeard/Peanut-GB)
  v1.3.0 by Mahyar Koshkouei and contributors (MIT). It includes code from
  [SameBoy](https://github.com/LIJI32/SameBoy/) by Lior Halphon (MIT).
- The way the native code is loaded and called follows
  [PipStream](../PipStream/README.md) by Aidan Lee-Calamera
  ([@AidansLab](https://github.com/AidansLab)).

`NOTICE.TXT` is installed with the holotape and carries the third-party license
texts.

### Free games

These are optional installs. Each one is its author's work, installed
unmodified, and is not part of Atomic GB or covered by Atomic GB's license.

| Game                                                              | By                 | Installs to    | License                           |
| ----------------------------------------------------------------- | ------------------ | -------------- | --------------------------------- |
| [Tobu Tobu Girl](https://github.com/SimonLarsen/tobutobugirl)     | Tangram Games      | `ROMS/TOBU.GB` | Code MIT, assets CC BY 4.0        |
| [2048 GB](https://github.com/wyattferguson/2048-gb)               | Wyatt Ferguson     | `ROMS/2048.GB` | MIT                               |
| [Snek GB](https://github.com/gb-archive/snek-gbc)                 | zlago              | `ROMS/SNEK.GB` | MIT                               |
| [Game of Life GB](https://github.com/wyattferguson/gameoflife-gb) | Wyatt Ferguson     | `ROMS/LIFE.GB` | MIT                               |
| [Dawn Will Come](https://eishiya.itch.io/dawn-will-come)          | eishiya and others | `ROMS/DAWN.GB` | Code MIT, art and music CC BY 4.0 |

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

### License

Atomic GB's own code, icon and documentation are licensed under the Creative
Commons Attribution-NonCommercial 4.0 International License. See
[CC-BY-NC-4.0](https://creativecommons.org/licenses/by-nc/4.0/) for more
information. The third-party code and the optional game keep their own licenses,
listed under Credits.

`SPDX-License-Identifiers: CC-BY-NC-4.0, MIT, CC-BY-4.0`
