# Zion Trail v1.0.0

An _Oregon Trail_-style survival game for the Pip-Boy 3000a, set in the Fallout
world. Unofficial fan project.

Lead your party 2,000 miles from the Capital Wasteland to Zion, the canyon from
the _Honest Hearts_ DLC, and try to get everyone there alive.

> **v1.0.0.** Tested on one Pip-Boy 3000a (Espruino 2v29.421, OS 1.2.0). It has
> not been tried on other Pip-Boys. On the first start it needs about 10 KB of
> free Storage (see Notes). If it crashes, please open an issue and attach the
> Pip-Boy's console log.

## Description

- Pick a leader (Trader, Mechanic or Scavenger) and travel with four companions:
  an Eyebot, a BoS Outcast, Dogmeat and Roxie.
- Keep the party fed, watered and healthy. Dirty water is cheap but irradiated,
  purified water costs more and is safe. Use Stimpaks and RadAway on your
  travellers, and fix the Eyebot with Scrap Metal + Electronics.
- Hunt for food, fight creatures such as giant mantises, yao guai, cazadores and
  Rad Scorpions, and survive White Legs raids.
- Trade with townsfolk, take quests from strangers who flag you down on the
  trail, and repair your weapons along the way.

## Controls

| Input                   | Action                                                                                                                                                      |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Left wheel (turn)       | Moves the cursor up and down. In the Narrows it steers the raft between the three lanes.                                                                    |
| Left wheel (press)      | Picks the highlighted item. On the trail it stops the cart and opens the trail menu. While the text of a page is still typing out, it shows the rest first. |
| Right wheel (turn)      | Scrolls lists, turns pages and changes values (shop amounts).                                                                                               |
| Items button, mode keys | Leave the game. The game lets go of the screen and controls first.                                                                                          |

The main menu has **Game Mechanics and Control Functions**, 16 short pages that
explain the controls and how the game works.

## Notes

- The leader sets your caps and your score: Calloway the Trader (1,200 caps),
  Tilly Torque the Mechanic (800 caps, score x2) or Magpie the Scavenger (500
  caps, score x3). Less money is harder and scores more.
- The trail has 22 stops across 6 legs, 5 river crossings and a fork at
  Springdale Gate: the Narrows raft run or the safe Rim Road. Twice the road
  splits in two and one way is a death trap: scout ahead, listen to a roadside
  radio, or turn back in time.
- Along the road there are places to stop and search: a gas station, a diner, a
  chapel, a vault door, a radio station, a barn, a pile of wrecked cars, an
  abandoned caravan, a crashed vertibird and a row of graves. A game has only a
  few of them (3 to 6, never the same kind twice), at random miles at least 100
  miles apart, drawn again for every new game.
- Weapons wear out and break in fights, and repair kits mend them. Eyebot never
  falls ill; only a fight can hurt it, and it heals only by resting or with
  scrap metal and electronics.
- Music and sound effects play, and the Volume Adjustment entry on the main menu
  sets each one.
- A trail cannot be saved: leaving ends the run. The top 10 scores are kept in
  the Hall of Zion, and after a run you can send your score to the online
  scoreboard with your phone (a QR code).
- The picture is 400 x 300, centred on the 480 x 320 screen. A screen that has
  to be read from the card says Loading... at the top for a moment the first
  time you reach it.
- The game needs about 3,900 free blocks of memory to start. With less, it says
  so on the screen: the left wheel tries anyway (it may crash), the Items button
  leaves. If a file is missing or damaged, the screen says so. The game writes
  no log files.
- On the first start the game also copies three small files (about 9 KB in all:
  `zionnat`, `zionhyb` and `zionhd`) into the Pip-Boy's own Storage, so that
  code can run from flash instead of memory. It does this only when Storage has
  room, it never touches the Pip-Boy's own files and it never runs a Storage
  clean-up. If there is no room, the colour code runs from memory when there is
  enough of it; if not, the game keeps the Pip-Boy's own screen, says why in the
  note under the menu rows, and still plays. Those three files stay in Storage
  until Storage is cleared.
- Pip-Boy 3000 Mk V: it has its own version,
  [Zion Trail for the Mk V](https://github.com/LlamaYeYe/Zion-Trail-Mk.-V).

## Colour screen

The game draws its pictures in full colour, from the author's own colour art:
every scene has its own colours, and so do the characters, animals and supply
icons. The Pip-Boy's normal screen has four shades of one colour, so the game
sends its picture to the LCD itself with a small piece of compiled C code,
`ZNAT.BIN` (its source is `storage/ZNAT.c`). It writes the LCD directly and
never touches the LCD timing register. The text, frames and menus are green; to
change those four colours, put four colours of 6 hex digits, one a line, in a
file `ZUI.TXT` next to `ZNAT.BIN` (the first one is the background).

- **If the colour screen cannot start** (not enough memory, `ZNAT.BIN` missing
  and so on), the game uses the Pip-Boy's own screen and still plays. The note
  under the menu rows says why.
- **If the Pip-Boy froze or restarted** while the game was starting, `ZNAT.TRY`
  stays on the card and the game keeps the Pip-Boy's own screen until you delete
  `ZNAT.TRY`.
- **To turn the colour off for good,** delete `ZNAT.BIN`.
- **Memory:** the colour screen needs about 1,530 free blocks of memory at the
  start of the game.

## Files

Everything the game installs goes in `HOLO/ZIONTRAIL/` on the card. In this
repository the sources are in `storage/`:

| Folder or file                    | What it holds                                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `APP.ts`, `CORE*.ts`, `SAY.ts`    | The launcher and the game core, always loaded.                                                                |
| `scene/*.ts`                      | One file per scene (shop, camp, fights and so on). A scene is read from the card only while it is on screen.  |
| `art/<NAME>.img`                  | The pictures in the Pip-Boy's own four shades (2bpp), one file each.                                          |
| `art_color/<NAME>_C.img`          | The same pictures in colour, one file each. `G<number>_C.img` are the group pictures, listed in `GROUPS.dat`. |
| `HYB.ts`, `HD.ts`, `ZNAT.c`       | The colour screen: the picture loaders and the compiled code.                                                 |
| `TALKS.txt`, `FTD.txt`, `WRD.txt` | Text tables: the dialogue, the fights and the wrecks.                                                         |
| `HELP.txt`                        | The Game Mechanics and Control Functions pages.                                                               |
| `sfx/*.wav`                       | The music and the sound effects.                                                                              |

To use a picture of your own, put a file with the same name and in the same
format as the one in `art/` in `HOLO/ZIONTRAIL/MYART/` (for example
`MYART/TITLE.IMG`). The game then draws yours instead of its own, without the
colour.

## Sound Effects

The Stimpak, RadAway, weapon repair and caps sound effects were generated with
AI, created from scratch for this project to fit the Fallout / Pip-Boy feel.
They contain no audio taken from the Fallout games or the Pip-Boy firmware.
Files ending in `-AI-SFX` are AI-generated.

| File                      | Used for                                  |
| ------------------------- | ----------------------------------------- |
| `STIMPAK-AI-SFX.wav`      | Using a Stimpak                           |
| `RADAWAY-AI-SFX.wav`      | Using RadAway                             |
| `REPAIRWEAPON-AI-SFX.wav` | Repairing a weapon, and fixing the Eyebot |
| `BOTTLE_CAPS-AI-SFX.wav`  | Receiving caps                            |

### Other audio

These are not AI-generated:

- **Music:** "Lazy Morning Coffee" (menus), "Prairie Dogs" (trail) and "Hot
  Pursuit" (fights) by Geoff Harvey, from
  [Pixabay](https://pixabay.com/users/geoffharvey-9096471/).
- **`MYSTERIOUS_STRANGER.wav`:** "Western stand-off", a sound effect by
  [ejah_music](https://pixabay.com/users/ejah_music-32986949/), from Pixabay.
- **`GAME_OVER.wav`:** a sound effect by
  [freesound_community](https://pixabay.com/users/freesound_community-46691455/),
  from Pixabay.
- **`WIN.wav`:** the Reached Zion fanfare, made for this game.

## License

The `-AI-SFX` sound effects are dedicated to the public domain under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Use them however
you like, no credit needed.

The music and the Pixabay sound effects listed under Other audio are not covered
by CC0. They stay with their authors.

## Credits

- All pictures are the author's own pixel art. Music and sounds are credited
  above.
- The way the native code is loaded and called follows
  [PipStream](https://github.com/AidansLab/PipStreamApp) by Aidan Lee-Calamera
  ([@AidansLab](https://github.com/AidansLab)). Writing the picture straight to
  the LCD is his method too (PipStream, PIPDEC.c; Atomic GB and GBC use it as
  well).

## Disclaimer

Zion Trail is an unofficial, non-commercial fan project. Fallout, Pip-Boy,
Stimpak, RadAway and related names are trademarks of Bethesda Softworks and
ZeniMax Media. The Pip-Boy 3000a hardware (the Fallout 3 and New Vegas Pip-Boy)
is made by The Wand Company. This project is not affiliated with, endorsed by or
sponsored by Bethesda, ZeniMax, The Wand Company or the owners of _The Oregon
Trail_.
