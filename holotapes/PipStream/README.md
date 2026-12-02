# PipStream

### Info

**Author:** Aidan Lee-Calamera (NightmareGoggles on the discord server)

**Website(s):**

- [Personal Site](http://AidansLab.com/)
- [GitHub](https://github.com/AidansLab)

### Description

Streams your computer's screen, or a single window, to the Pip-Boy over USB. A
companion app on the computer captures the picture, dithers it down to the
Pip-Boy's four shades and sends it over the USB cable. Only what changed since
the last frame is sent, so mostly-still content such as menus, documents and
desktops updates much faster than full-motion video.

The picture fills the whole 480x320 screen and travels as a compressed stream
that small native code on the Pip-Boy (`PIPDEC.BIN`) draws straight to the
screen. With **Turbo USB** it also receives the stream straight from the USB
hardware, several times faster than Espruino's own USB handling.

### Requirements

- A Windows PC with [Python 3](https://www.python.org/downloads/).
- The PipStream companion app from
  [AidansLab/PipStreamApp](https://github.com/AidansLab/PipStreamApp). Download
  or clone it, then install the Python packages it uses from inside its folder:

  ```sh
  pip install -r requirements.txt
  ```

### Setup

1. Install the holotape on the Pip-Boy and plug the Pip-Boy into the computer
   with a USB cable.
2. Close any Pip-Boy.com, Espruino Web IDE, or TWC upgrade page tabs connected
   to the Pip-Boy. Only one program can use the USB connection at a time.
3. Open PipStream on the Pip-Boy. It shows `WAITING FOR PC`.
4. In the PipStreamApp folder, run `python pipstream.py`.
5. Pick the Pip-Boy's port under **Device** and click **Connect**.
6. Pick a screen or window under **Source** and click **Start streaming**.

### Controls

The holotape has no controls of its own. Both wheels are claimed and ignored
while it runs, and everything is set from the companion app. Press **STATS**,
**ITEMS** or **DATA** to exit.

### Companion app

The left side of the window previews exactly what the Pip-Boy shows, with live
statistics underneath: frames per second, data rate, how much of each frame was
sent, and how long capture, processing and sending took.

**Source**

- The whole desktop, a single display, or any open window.
- Windows are captured as a region of the screen, so keep them visible. Tick
  **Capture window directly** to capture a window even when it is covered; some
  apps (often GPU-accelerated ones) come out blank this way.

**Output**

The output is always the full 480x320 screen. **Compressed stream** (on by
default) sends only the bytes that changed, run-length encoded. Turn it off to
use the 1.0 row-based method ("row mode"). **Turbo USB** (on by default)
receives the compressed stream with native code; turn it off to send it as
Espruino packets instead.

**Fit** chooses how the source is shaped to the screen: letterbox (black bars),
crop to fill, or stretch.

**Image**

- **Dither**: Bayer 2x2 (default), 4x4 or 8x8, Floyd-Steinberg, or none. Bayer
  keeps still areas identical from frame to frame, so fewer rows need sending.
  Floyd-Steinberg looks smoother on a still image but shimmers in motion, which
  makes nearly every row change.
- **Brightness**, **contrast**, **gamma** and **invert**, with a reset button.

**Debug**

Each setting has a short explanation under it in the app.

- **Send only changes**: skip what matches the previous frame.
- **Flip once per frame** (row mode): show each frame all at once (no tearing)
  instead of band by band.
- **Merge row gaps up to** (row mode): join nearby changed rows into one band.
- **Full refresh every**: resend the whole frame every few seconds.
- **Lines in flight**, **max capture fps** and **max bytes per line**: tune the
  USB link and the PC's capture rate.

### Performance

With Turbo USB the compressed stream can move around 900 KB per second, so
drawing on the Pip-Boy becomes the limit: expect around 25 to 30 frames per
second for games and video. Without Turbo USB it moves about 200 KB per second.
Row mode carries roughly 60 to 75 KB of picture data per second, about 1.5 to 2
frames per second when most of the picture changes. Mostly-still content is much
faster with any method.

### Notes

- The Pip-Boy screen effect (scan lines) is turned off while PipStream is open
  and restored when you exit.
- If the companion app is closed or the cable is pulled mid-stream, the Pip-Boy
  keeps showing the last frame until you exit the holotape.
- The companion app is Windows only for now.
- The compressed stream draws with the colours of your Pip-Boy's theme, worked
  out the same way the Pip-Boy OS does.
- `PIPDEC.BIN` is compiled from C; its source is `storage/PIPDEC.c` in this
  folder, with the build steps in its header.
- While Turbo USB is streaming, the Pip-Boy's USB console is busy; the companion
  app hands it back when you stop streaming.

### Credits

All work is my own.
