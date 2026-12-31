# Enclave Defusal

An unofficial Fallout-inspired, fictional logic-puzzle game for the Pip-Boy
3000A. The game runs entirely on-screen and controls no external hardware.

## Controls

- At startup, press either wheel to skip the intro.
- At setup, turn the left wheel to change minutes and the right wheel to change
  seconds. Press either wheel to start the local game countdown.
- Press either wheel on DISENGAGE to enter the puzzle.
- Turn the left wheel to move vertically and the right wheel to move
  horizontally. Press either to rotate the selected tile. Connecting the
  abstract route automatically advances to the next puzzle.
- Hold either wheel to test an incomplete path (one fault and five seconds).
- Complete three boards before the timer expires or three faults accumulate.
- At results, hold either wheel to return to setup.
- Exit via a physical mode button.

The setup screen includes a cosmetic motion status using the optional
accelerometer. The reading never triggers, prevents or affects the game
countdown or the puzzle. If the sensor is unavailable the label says NO MOTION
DATA.

## Implementation

APP.ts owns input, game state, the clock and the draw command buffer. RENDER.c
interprets draw commands and writes RGB565 pixels to the LCD in two-row strips,
reusing the firmware screen buffer as scratch memory when available. The native
source comes with the font and sprite tables. On exit the app removes handlers,
clears timers, stops sound and restores blitting. The boot sequence uses the
same renderer and stock UI sounds.

## Testing and license

Contribution draft. Repository verification and simulated display/gameplay tests
passed. Physical device testing and the contributor's confirmation of MIT
licensing are pending before submission upstream.

Original artwork and AI-assisted source, reviewed for readable TypeScript and C.
Fallout and Enclave are referenced as fictional settings; this is not an
official Bethesda product.
