# PipStream

### Info

**Author:** Aidan Lee-Calamera (NightmareGoggles on the discord server)

**Website(s):**

- [Personal Site](http://AidansLab.com/)
- [GitHub](https://github.com/AidansLab)

### Description

Streams your computer's screen, or a single window, to the Pip-Boy over USB. A
companion app on the computer captures the picture, dithers it down to the
Pip-Boy's four shades and sends it over the USB cable. Only the rows that
changed since the last frame are sent, so mostly-still content such as menus,
documents and desktops updates much faster than full-motion video.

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

| Resolution | How the Pip-Boy draws it  | Data per frame | Speed    |
| ---------- | ------------------------- | -------------- | -------- |
| 480x320    | Copied straight to screen | 37.5 KB        | Sharpest |
| 400x266    | Scaled x1.2               | 26 KB          |          |
| 360x240    | Scaled x1.33              | 21 KB          |          |
| 320x213    | Scaled x1.5               | 16.6 KB        |          |
| 240x160    | Doubled                   | 9.4 KB         |          |
| 160x106    | Tripled                   | 4.1 KB         | Fastest  |

**Fit** chooses how the source is shaped to the screen: letterbox (black bars),
crop to fill, or stretch.

**Image**

- **Dither**: Bayer 4x4, 8x8 or 2x2, Floyd-Steinberg, or none. Bayer keeps still
  areas identical from frame to frame, so fewer rows need sending.
  Floyd-Steinberg looks smoother on a still image but shimmers in motion, which
  makes nearly every row change.
- **Brightness**, **contrast**, **gamma** and **invert**, with a reset button.

**Debug**

- **Send only changed rows**: skip rows that match the previous frame.
- **Flip once per frame**: show each frame all at once (no tearing) instead of
  band by band. Has no effect at 240x160 and 160x106.
- **Merge row gaps up to**: join nearby changed rows into one band.
- **Full refresh every**: resend the whole frame every few seconds.
- **Lines in flight**, **max fps** and **max bytes per line**: tune the USB
  link.

### Performance

The USB link carries roughly 60 to 75 KB of picture data per second. When most
of the picture changes every frame, expect about 1.5 to 2 frames per second at
480x320 and around 6 at 240x160. When only part of the picture changes, it is
much faster, because only the changed rows are sent.

### Notes

- The Pip-Boy screen effect (scan lines) is turned off while PipStream is open
  and restored when you exit.
- If the companion app is closed or the cable is pulled mid-stream, the Pip-Boy
  keeps showing the last frame until you exit the holotape.
- The companion app is Windows only for now.

### Credits

All work is my own.
