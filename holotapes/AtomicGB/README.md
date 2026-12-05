# Atomic GB

By [@CodyTolene](https://github.com/CodyTolene).

A Game Boy emulator for the Pip-Boy 3000. It runs your own `.gb` files from the
SD card on a native build of
[Peanut-GB](https://github.com/deltabeard/Peanut-GB), with sound, battery saves
and no computer attached.

Copy your `.gb` files to `ROMS/` on the SD card, then pick PLAY GAME. No game
yet? The optional install adds a free one,
[Tobu Tobu Girl](https://tangramgames.dk/tobutobugirl), as `ROMS/TOBU.GB`.

Sound is off until you turn it on in SETTINGS. Saves are kept in
`HOLO/ATOMICGB/SAVES/`. Game Boy Color only games, save states and the MBC3
clock are not supported.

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

In the menus, turn a wheel to move and press the left wheel to select.

### Credits

- The emulator core is [Peanut-GB](https://github.com/deltabeard/Peanut-GB)
  v1.3.0 by Mahyar Koshkouei and contributors (MIT). It includes code from
  [SameBoy](https://github.com/LIJI32/SameBoy/) by Lior Halphon (MIT).
- The way the native code is loaded and called follows
  [PipStream](../PipStream/README.md) by Aidan Lee-Calamera
  ([@AidansLab](https://github.com/AidansLab)).
- The optional test game is
  [Tobu Tobu Girl](https://github.com/SimonLarsen/tobutobugirl) by Tangram
  Games, Copyright (c) 2017 Tangram Games. Its code is MIT licensed and its
  images, text, sound and music are licensed under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The file is the
  unmodified `tobu.gb` from the
  [gbdev Homebrew Hub database](https://github.com/gbdev/database/tree/master/entries/tobutobugirl).
  It is not part of Atomic GB and is not covered by Atomic GB's license.

`NOTICE.TXT` is installed with the holotape and carries the third-party license
texts.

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
