# PIP-CO Startup Systems

Pick a startup to play in place of the stock Pip-Boy boot video. Every startup
is a short video that the Pip-Boy plays itself, with its own sound, so it needs
almost no memory and shows in your Pip-Boy's display colour. Pick **Default
Bootup** to go back to the stock one.

## Categories

Each category only appears if at least one animation from it is installed, and a
startup whose video is not installed is not offered.

- **Special Bootups** — Vault Girl, Deathclaw Girl, Mister Handy, Mister uhhh
  Handy?, Sexy Vault Girl
- **Faction Bootups** — Enclave Phase 2, Brotherhood of Steel, The Minutemen,
  The Institute, NCR, Caesar's Legion, The Railroad, Great Khans, Gunners, The
  Kings, Tunnel Snakes, Mothman, Vault-Tec
- **NPC Bootups** — Classic Mr. House, Classic Mr. House Animated, Classic Mr.
  House Fully Animated, Dogmeat, Mr. House (TV Show), Yes Man
- **Fallout OS** — RobCo Industries, Vault-Tec Industries, West Tek, General
  Atomics International, Hallucigen, Poseidon Energy, Mass Fusion, Red Rocket,
  Chryslus Motors, Nuka-Cola, Abraxodyne, Super-Duper Mart, Pulowski
  Preservation Services
- **Custom Bootups** — your own videos, see below

The Fallout OS startups look like the boot screen of a Fallout company, all in
the same layout: the company's logo (each logo has its own animation), a loading
bar with three sliding blocks, a short caption and a small copyright line, then
the chime. Every one begins with the PIP-CO BIOS screen, a typed list of the
Pip-Boy's own parts, before the company's boot screen starts. Each one runs
about 23 seconds.

## Controls

- **Left wheel, rotate** — move the selection.
- **Left wheel, press** — open a category, or open the screen of the highlighted
  startup.
- **Default Bootup** — restores the original Pip-Boy startup immediately.
- **< Back** — returns to the previous menu; at the top level it exits to Misc.

A startup's own screen has **Preview**, **Select** and **< Back**. Preview plays
the startup now, with its sound; turn or press the wheel to stop it. Select
makes it the startup and goes back to the list. The left side of the menu shows
which bootup is enabled, the length of the one you are on and where you are in
the list.

## Custom Bootups

Convert your own video at <https://www.pip-boy.com/tools/video-converter>, then
put the `.avi` in `HOLO/STARTUP_ANIMATIONS/`. The menu finds every `.avi` that
is not one of the built-in startups each time it opens, sorted by name, named
after its file (underscores become spaces), up to 30. The best size is 480x320;
a smaller video is shown in the middle of the screen. A video that was not
converted there may be listed but will not play: the original bootup plays
instead.

## Runtime and memory design

The Pip-Boy keeps the text of a running app's functions in RAM, so the holotape
is split into small files that are read from the SD card only when needed:

- `APP.JS` — a small starter that reads `APPMAIN.JS` and hands over to it.
- `APPMAIN.JS` — the menu. Its code is given back when you leave the menu.
- `STARTUP_WAKE.JS` — a tiny loader that stays in memory after the menu is left
  and starts the runtime once the Pip-Boy shows its own screens again.
- `STARTUP_RUNTIME.JS` — the hook that replaces `Pip.bootAnimation` and puts the
  stock one back when Default Bootup is picked.
- `STARTUP_PLAYER.JS` — read from the SD card for each boot and dropped when the
  video is done, so it holds no memory in between.

While a video plays, the Pip-Boy's own screen refresh is held back so it cannot
draw the blank screen over the video, and it is let go when the video ends.
Playback is always stopped before the screen goes back to Pip-OS.

The selection is saved in `SELECT.JSON`. A cold JS session resets it to Default;
normal standby and wake within the same session keeps the selected startup.

## Installation

Install through pip-boy.com. The startup videos are optional and large (about 61
MB together), so install only the ones you want. `APP.JS` and `APPMAIN.JS` go
together.

## Firmware tested

Version 1.4.0 was designed for The Wand Company Pip-Boy 3000 firmware 1.1.6.
Version 1.5.0 has so far only been run on a PC copy of the Espruino interpreter;
a test on a real Pip-Boy is still to be done.

## Credits

- Original PIP-CO Startup Systems menu and boot runtime: @LlamaYeYe
- Vault Girl art: @Peargor
- Mister uhhh Handy?: an idea from @Aidan's Lab
- Sexy Vault Girl: an idea from Pip-man
- Yes Man, Mothman, Vault-Tec and Sexy Vault Girl pictures: drawn or redrawn
  with ChatGPT
- The Mr. House (TV Show) video, the Vault Boy thumbs-up it is redrawn from, and
  some of the sounds: from the Pip-Boy 3000 Mk V's own firmware files
