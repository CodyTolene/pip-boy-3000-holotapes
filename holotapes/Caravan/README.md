# Caravan v1.0.1

Play **Caravan**, the card game from _Fallout: New Vegas_, on the Pip-Boy 3000a.
Build three caravans worth 21 to 26, beat one of fourteen Mojave opponents and
take their bottle caps. Unofficial fan project.

The whole game was rebuilt from scratch: a crisp two-colour **orange and green**
screen, new card art, and a small memory footprint so it runs match after match
without running out of room.

> **v1.0.1.** Tested on one Pip-Boy 3000a (Espruino 2v29.421). It has not been
> tried on other Pip-Boys. If it crashes, please open an issue and attach the
> Pip-Boy's console log. The Pip-Boy 3000 Mk V has its own version:
> [Caravan for the Mk V](https://github.com/LlamaYeYe/Caravan-Mk.-V).

The colours follow the mode of your Pip-Boy. In **Fallout: New Vegas mode** all
text and all cards are orange and everything else (frames, panels, bars, lines
and the selection) is green. In **Fallout 3 mode** it is the other way round:
text and cards are green and everything else is orange.

## Description

- Player-vs-CPU Caravan with randomized 54-card decks
- Number cards, Aces, Jacks, Queens, Kings and Jokers
- Three caravans per player, ascending and descending, with same-suit overrides
- 21-26 selling range, proper tie handling, two-of-three win detection
- Disband Caravan, and the opening discard / redraw
- 14 Fallout: New Vegas Caravan opponents, picked at random
- Rematch, or Challenge New Opponent
- Built-in Tutorial and a Rules / Controls screen
- Bottle caps: you and your opponent each start with 500, the ante can never be
  more than either side owns, and when a side runs out Caravan offers a reset
  that puts both sides back to 500
- Animated win / loss Results screen
- Sound effects, background music and a Game Over Win sound, with separate
  volumes and a preview for every sound, kept between sessions

## Controls

| Input                   | Action                                                               |
| ----------------------- | -------------------------------------------------------------------- |
| Left wheel (turn)       | Scrolls menus, cards, caravans and targets.                          |
| Left wheel (press)      | Opens or confirms an action.                                         |
| Right wheel (turn)      | Scrolls as well. On the Bet screen it changes the ante by 10.        |
| Items button, mode keys | Leave the game. The game lets go of the screen and the wheels first. |

In a match, scroll LEFT past your first card to move onto your caravans
(tracks). Press on a card for **Play Card / Discard Card / Cancel**, press on a
caravan for **Disband Caravan / Cancel**. Face cards ask for a board (yours or
the opponent's) and then for a target card.

## How to play

- **Jack** removes a targeted numbered card and its attached face cards.
- **Queen** reverses caravan direction and changes its effective suit.
- **King** doubles the value of the targeted numbered card.
- **Joker** removes matching ranks or suits depending on the targeted card.

A caravan must total **21-26** and beat the opposing caravan to count as
**SOLD**. Equal totals remain tied. The game ends when one side controls two of
the three caravans, when both players run out of cards, or when the turn limit
is reached. The **Tutorial** in the main menu walks through all of it.

## Opponents

Cliff Briscoe, Dale Barton, Ambassador Dennis Crocker, Isaac, Private Jake
Erwin, Johnson Nash, Jules, Keith, Lacey, Little Buster, Quartermaster Mayes,
No-bark Noonan, Ringo and Jed Masterson.

**Rematch** keeps the current opponent. **Challenge New Opponent** picks a
different one.

## Colour screen

The Pip-Boy's own screen shows one colour. Caravan shows orange and green by
sending its picture to the LCD with a very small piece of compiled C code,
`CNAT.BIN` (564 bytes, built from `storage/CNAT.c`). The first start copies it
into the Pip-Boy's flash Storage (about 570 bytes); if that does not work,
Caravan runs it from memory instead.

The screen has four shades: the dark background, a dim orange, orange and green.
The dim orange is only the soft edge of the letters (the Pip-Boy's Monofonto
fonts are smooth) and the track of the score bars. The selected row of a menu,
the choice in a pop-up and a button get a thin outline in the text colour, and
the text keeps its normal colour. The selected card in your hand is a solid fill
with black text. All text keeps about 32 pixels away from the left and right
edge, because the bezel hides the outer pixels.

If the colour screen cannot start, the game plays exactly the same on the
Pip-Boy's own screen, and the main menu says why in a short line ("Color is off:
...").

| Message                               | Meaning                                                                                                                                                   |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `no CNAT.BIN`                         | The file `HOLO/CARAVAN/CNAT.BIN` is missing.                                                                                                              |
| `CNAT.TRY found (delete it)`          | The first colour start did not finish (for example the Pip-Boy was switched off during it). Delete `HOLO/CARAVAN/CNAT.TRY` from the SD card to try again. |
| `the screen is not 480x320 at 2 bits` | This Pip-Boy has a different screen set-up.                                                                                                               |

To change the colours, put a text file named `CUI.TXT` into `HOLO/CARAVAN/` with
four lines of six hex digits: the background, the dim colour of the text, the
colour of the text and cards, and the colour of the frames and the selection
(for example `FF9410` for orange). It replaces the colours of both modes.

## Notes

- The Pip-Boy has very little memory, so Caravan keeps only what is on screen in
  memory. A small core (screen, colours, wheels, settings) stays loaded; the
  menu, match, results, tutorial, volume and music-volume screens are separate
  files that are read from the card when they open and thrown away when they
  close. The card pictures are tiny built-in bitmaps, so no picture bank has to
  be loaded during a match.
- Caravan needs about 3,300 free memory blocks to start and run a match. If the
  Pip-Boy has fewer than 3,600 free when Caravan starts, it shows how much is
  free: press the left wheel to try anyway, or the Items button to leave.
- Files erased from the Pip-Boy's flash Storage keep taking room until the
  Storage is compacted. Caravan compacts it when you leave the game (a short
  "Cleaning up memory..." line) if anything erased is waiting. Nothing is
  compacted when the game starts.
- Caravan writes no log files. The only files it creates on the SD card are
  `VOLUME_SOUND.CFG` (your sound settings), `CNAT.TRY` (a tiny marker that
  exists for a moment while the colour screen starts, and is removed right
  after) and `CARAVAN_SFX_PLAY.WAV` (a short sound used by the preview in the
  Volume Adjustment screen).
- Settings are kept in `HOLO/CARAVAN/VOLUME_SOUND.CFG`. When the music volume is
  changed, Caravan re-writes the music file's volume once before the next match
  (about 5 seconds, with a "RE-ADJUSTING VOLUME" screen).

## Audio credits

- **Background music:** "Lazy Day - Tired" by Geoff Harvey, from Pixabay.
- **Playing Card and Discard sounds:** Alex, from Pixabay.
- **Bottle Cap result audio:** The Wand Company Pip-Boy 3000.
- **Game Over Win audio:** distributed with the Wand Company Mk V (TV series)
  Pip-Boy.

## Credits

- The way the native screen routine is loaded and writes to the screen follows
  **PipStream** by Aidan Lee-Calamera (@AidansLab):
  https://github.com/AidansLab/PipStreamApp
- Holotape artwork by **Goji!** He put work into the Caravan cover artwork and
  it turned out awesome.
