# Pip-Twist

An idle game for the Pip-Boy 3000a. Twist the cap off a bottle to earn a cap,
then spend your caps on flavors, upgrades and new drinks. It has two modes,
Nuka-Cola and Sunset Sarsaparilla, each with its own bottle. The bottle is seen
from straight above, and each popped cap flies off and fades away.

## Controls

Only the left knob is used.

| Where           | Turn              | Press         | Hold          |
| --------------- | ----------------- | ------------- | ------------- |
| Bottle          | Twist the cap off | Open the menu |               |
| Menus and lists | Move the bar      | Pick the row  | Back one step |

On the bottle the knob twists either way, and the cap always unscrews to the
left.

## Main menu

The game opens on its main menu, under the Pip-Twist logo:

- **Play** asks for a mode, **Nuka-Cola** or **Sunset Sarsaparilla**, and starts
  with a fresh bottle. A saved game is left alone.
- **Load Game** asks for a mode and goes back to that mode's saved game. A mode
  with nothing saved is dim.
- **Sound** opens the volume screen.
- **Exit Game** goes back to the Pip-Boy's menu.

## Modes

The two modes play the same way and cost the same. Each has its own caps, stash,
upgrades and saved game.

| Drink | Nuka-Cola | Sunset Sarsaparilla |
| ----- | --------- | ------------------- |
| 1     | Classic   | Sunset Sarsaparilla |
| 2     | Victory   | High Noon           |
| 3     | Quartz    | Moonlight           |
| 4     | Orange    | Prickly Pear        |
| 5     | Grape     | Honey Ginger        |
| 6     | Cranberry | Butterscotch        |
| 7     | Cherry    | Peach Cobbler       |
| 8     | Quantum   | Blackberry          |

To change mode, go to the main menu and pick **Play** or **Load Game**.

## Playing

This is a long game. To start with, every cap you pop is worth one cap.

The in-game menu starts with **Fizz Options**:

- **Nuka-Twist Upgrades** (**Sunset-Twist Upgrades** in the other mode) are the
  eight flavors, which twist the cap off for you: turn, stop, turn, stop. Each
  one you buy makes every pop worth more. The first is slow; better flavors are
  clearly faster. A flavor stays **locked** until you buy that drink's cap.
- **Bottle Upgrades** are six one-time boosts.
- **Buy the next drink**: you start with the first one and buy the rest in
  order. Each takes one more turn to open and every cap pays more.

Below them:

- **Sound** opens the volume screen.
- **Save / Load Game** saves, loads or starts a new game.
- **Main Menu** goes back to the title screen.
- **Exit Game** goes back to the Pip-Boy's menu.

The count only changes when a cap pops or when you buy something. The twisters
keep popping while you are in the menus, and the count goes up there on the same
beat, with the caps from the last pop shown beside it.

Twisters only earn while the game is open.

## Volume

| Row         | Press                                             |
| ----------- | ------------------------------------------------- |
| Sound       | On or off                                         |
| Fizz Volume | Then turn the left knob, 0 to 15, and press again |
| UI Volume   | Then turn the left knob, 0 to 15, and press again |
| Preview     | Plays a bottle cap pop; press again to stop it    |

**Fizz Volume** is the cap pop. **UI Volume** is every click from the knob and
button. Changing one leaves the other alone, your Pip-Boy's volume setting is
not changed, and both are kept between visits. A pop that is playing is left to
finish, so when caps come off fast not every cap gets its own pop.

Below 15, a click is the Pip-Boy's own, played with the volume turned down for a
quarter of a second. The Pip-Boy has one volume for all its sound, so while a
cap pop is loud (about a second) a turned-down click is left out. With the radio
on, the clicks play as usual and a pop is the Pip-Boy's own click, so the radio
is left alone.

## Saving

**Only SAVE GAME saves.** **LOAD GAME** takes you back to exactly where you
saved. Anything after that is kept only if you save again. Leaving the game
saves nothing; MAIN MENU and EXIT GAME ask first if something is not saved.
Saving over a game you have not loaded asks first too.

The saved games are `HOLO/PIP_TWIST/SAVE.JSON` (Nuka-Cola) and
`HOLO/PIP_TWIST/SUNSET.JSON`, and the volume setting is
`HOLO/PIP_TWIST/VOLUME.CFG`. All are in the holotape's own folder, so deleting
that folder removes them.

## Color

The bottle caps are drawn in their own colors and everything else stays in your
theme color. If a cap has to stay in one color, the bottom of the main menu says
`NO COLOR:` and the reason.

If the Pip-Boy froze or restarted when the game opened, open it again: it will
say `DELETE COLOR.TRY`. Delete `HOLO/PIP_TWIST/COLOR.TRY` to try color again, or
delete `COLOR.BIN` to keep playing without it.

## Memory

The code is in parts. The bottle screen's code and pictures are only in memory
on the bottle screen, and the menu code only while a menu is open. The compiled
code unpacks the bottle picture straight onto the screen, so only the packed
copy (a quarter of the size) is kept. Everything is let go when you leave.

## Credits

- The way the native code is loaded and called follows
  [PipStream](https://github.com/AidansLab/PipStreamApp) by Aidan Lee-Calamera
  ([@AidansLab](https://github.com/AidansLab)). Writing the picture straight to
  the LCD is his method too (PipStream, PIPDEC.c; Atomic GB and GBC use it as
  well).

## Disclaimer

Pip-Twist is an unofficial, non-commercial fan project. Fallout, Pip-Boy,
Nuka-Cola, Sunset Sarsaparilla and related names are trademarks of Bethesda
Softworks and ZeniMax Media. The Pip-Boy 3000a hardware (the Fallout 3 and New
Vegas Pip-Boy) is made by The Wand Company. This project is not affiliated with,
endorsed by or sponsored by Bethesda, ZeniMax or The Wand Company.
