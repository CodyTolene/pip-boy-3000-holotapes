# PipStream

### Info

**Author:** Aidan Lee-Calamera (NightmareGoggles on the discord server)

**Website(s):**

- [Personal Site](http://AidansLab.com/)
- [GitHub](https://github.com/AidansLab)

### Description

Streams your computer's screen, or a single window, to the Pip-Boy over USB, in
the Pip-Boy's own four shades of green or in full colour. A companion app on the
computer captures the picture, converts it and sends it over the USB cable. Only
what changed since the last frame is sent, so mostly-still content such as
menus, documents and desktops updates much faster than full-motion video.

The picture fills the whole 480x320 screen and travels as a compressed stream
that small native code on the Pip-Boy (`PIPDEC.BIN`) draws straight to the
screen. With **Turbo USB** it also receives the stream straight from the USB
hardware, several times faster than Espruino's own USB handling. In full colour
with **VQ + escape**, games and video run at around 30 frames per second.

### Requirements

- A Windows, macOS or Linux computer.
- The PipStream companion app for your system, from the
  [PipStreamApp releases](https://github.com/AidansLab/PipStreamApp/releases).
  Python isn't needed. (It can also be run from source; see
  [AidansLab/PipStreamApp](https://github.com/AidansLab/PipStreamApp).)
- **macOS**: allow **Screen Recording** for PipStream when asked. The app isn't
  signed, so the first time, right-click it and choose **Open**.
- **Linux**: your user needs access to serial ports, and Wayland desktops need
  GStreamer's PipeWire plugin. The app tells you if either is missing.

The [PipStreamApp README](https://github.com/AidansLab/PipStreamApp#readme) has
the full macOS and Linux setup steps.

### Setup

1. Install the holotape on the Pip-Boy and plug the Pip-Boy into the computer
   with a USB cable, ideally straight into the computer (see Tips).
2. Close any Pip-Boy.com, Espruino Web IDE, or TWC upgrade page tabs connected
   to the Pip-Boy. Only one program can use the USB connection at a time.
3. Open PipStream on the Pip-Boy. It shows `WAITING FOR PC`.
4. Run PipStream on the computer.
5. Pick the Pip-Boy's port under **Device** and click **Connect**.
6. Pick a screen or window under **Source** and click **Start streaming**. On
   Linux with Wayland, the desktop then asks which one to share.

### Controls

The holotape has no controls of its own. Both wheels are claimed and ignored
while it runs, and everything is set from the companion app. Press **STATS**,
**ITEMS** or **DATA** to exit.

### Companion app

The left side of the window previews exactly what the Pip-Boy shows, with live
statistics underneath: frames per second, data rate, how much of each frame was
sent, and how long capture, processing and sending took.

**Device**

Shows the connection and, once enough has been streamed with Turbo USB, how fast
the USB port is. If the port is slow, the app says so and suggests what to try.

**Source**

- The whole desktop, a single display, or any open window. On Linux with
  Wayland, pick **Screen** or **Window** here and choose which one in the
  desktop's own dialog.
- Windows are captured as a region of the screen, so keep them visible. Tick
  **Capture window directly** (Windows and macOS) to capture a window even when
  it is covered; some apps (often GPU-accelerated ones) come out blank this way.
  Wayland always captures the window itself.
- **Fast capture** (Windows only, on by default) grabs the screen through
  Windows Desktop Duplication in about a millisecond instead of about 25, and
  only when something changed. It works with Windows HDR on. If the picture ever
  looks wrong, untick it to use the older, slower capture.

**Output**

The output is always the full 480x320 screen. **Compressed stream** (on by
default) sends only what changed. Turn it off to use the 1.0 row-based method
("row mode"). **Turbo USB** (on by default) receives the compressed stream with
native code; turn it off to send it as Espruino packets instead. Colour needs
both.

**Fit** chooses how the source is shaped to the screen: letterbox (black bars),
crop to fill, or stretch.

**Colours**:

- **Green (4 shades)** (default): the Pip-Boy's own look, in your theme colour.
- **Full colour (RGB565)**: every pixel exactly. With **Compress RGB565** (on by
  default) changed pixels are sent as small colour differences, about a third
  less data. Best for still or slow content.
- **Full colour, VQ + escape**: the fastest colour mode. The picture is sent in
  2x2 pixel blocks picked from a 255-block palette that the app rebuilds every
  frame; blocks the palette can't match closely, such as sharp text, are sent
  exactly. Slightly grainy in smooth areas, but around 30 frames per second for
  games and video.

**Image**

- **Dither** (green only): Bayer 2x2 (default), 4x4 or 8x8, Floyd-Steinberg, or
  none. Bayer keeps still areas identical from frame to frame, so less needs
  sending. Floyd-Steinberg looks smoother on a still image but shimmers in
  motion.
- **Brightness**, **contrast**, **gamma** and **invert**, with a reset button.
- **Colour tolerance** (colour modes, default 0): pixels already this close to
  their new colour aren't resent. Raising it to around 16 sends noticeably less
  for video and camera footage, at a small cost in accuracy.

**Debug**

Each setting has a short explanation under it in the app.

- **Send only changes**: skip what matches the previous frame.
- **Flip once per frame** (row mode): show each frame all at once (no tearing)
  instead of band by band.
- **Merge row gaps up to** (row mode): join nearby changed rows into one band.
- **Full refresh every**: resend the whole frame every few seconds.
- **Lines in flight** and **max bytes per line**: tune the non-turbo USB link.
- **Max capture fps** (default 0, no limit): the next frame is captured as soon
  as the last one is taken. Set a limit to save PC CPU, for example while gaming
  on a laptop.

**Record log**, next to **Start streaming**, records timing for every frame sent
and saves a summary and a CSV in a `logs` folder next to the app
(`~/Library/Logs/PipStream` for the macOS app). The summary is copied to the
clipboard, ready to paste into a bug report.

### Performance

With Turbo USB the stream moves around 850 to 950 KB per second on a good USB
port. The frame rates below are for that speed.

- **Green**: about 25 to 30 frames per second for games and video.
- **Full colour, VQ + escape**: about 30 frames per second for games and video.
- **Full colour (RGB565)**, compressed: about 5 to 13 frames per second when
  most of the picture changes; still or slow content is much faster.

Without Turbo USB the stream moves about 200 KB per second. Row mode carries
roughly 60 to 75 KB of picture data per second. Mostly-still content is much
faster with any method.

### Tips

- **Plug straight into the computer, and try another port or cable if it's
  slow.** On a desktop PC, use a port on the back. Front-panel ports, monitor
  ports, docks and hubs can cut the speed by 10% or more, and some ports and
  cables are several times slower. The speed is shown under **Device**: 800 KB
  per second or more is normal.
- On Windows, fast capture works with Windows HDR on; there's no need to turn
  HDR off.
- For video or camera footage in colour, a colour tolerance of about 16 often
  gives a noticeably faster stream with little visible difference.

### Notes

- The Pip-Boy screen effect (scan lines) is turned off while PipStream is open
  and restored when you exit.
- While the companion app is open, the computer will not go to sleep or turn its
  screen off.
- If the companion app is closed or the cable is pulled mid-stream, the Pip-Boy
  keeps showing the last frame until you exit the holotape.
- If streaming stops with `TURBO ERR -6`, update the companion app. Older
  versions could cause it in full colour.
- Green mode draws with the colours of your Pip-Boy's theme, worked out the same
  way the Pip-Boy OS does.
- `PIPDEC.BIN` is compiled from C; its source is `storage/PIPDEC.c` in this
  folder, with the build steps in its header.
- While streaming, PipStream keeps a copy of `PIPDEC.BIN` in the Pip-Boy's
  internal flash (the Storage file `pipstream.dec`) and runs it from there,
  which draws faster than running it from RAM. If you streamed anything, closing
  PipStream removes the copy and gives the space back, which takes a moment:
  keep the power on while it says PLEASE WAIT. The Pip-Boy's own software shares
  that block of flash and is rewritten with it. If the power goes in the middle,
  the Pip-Boy should reinstall its software from `FW.JS` on the SD card at the
  next start; without that file on the card, PipStream leaves the block alone
  and the space is not given back.
- While Turbo USB is streaming, the Pip-Boy's USB console is busy; the companion
  app hands it back when you stop streaming.

### Credits

All work is my own.
