/**
 * The talking-head loader. The colour code evals this file after HYB.ts and
 * calls the function it returns with the same four arguments (the colour
 * interface, the game folder, a logger or 0, the game's screen); it returns
 * "on", or "off: the reason".
 *
 * A head's colour file (ART_COLOR/HD_<letter>_C.IMG) holds the head and, after it, a
 * 36 byte table and the mouth and eye frames, each a picture of its own.
 *
 * The number 3300 added to the address of the compiled code's table is the
 * place of its LCD state; the top bit (2147483648) is set while the display
 * is switched off for a big new scene (see ZNAT.c).
 */
(function (
  native: ZionTrailNative,
  folder: string,
  logger: ZionTrailLogger | 0,
  screen: Graphics,
): string {
  if (!native.A || !native.R || !native.O || !native.X || !native.T)
    return 'off: no hybrid';
  /**
   * Draws the head `name` in colour. It returns the head's record (the
   * picture, two unused numbers, the mouth frame and the eye frame, 0 for
   * none), or 0 when the head has to be drawn the old way.
   */
  native.H = function (name: string): Array<ZionTrailPicture | number> | 0 {
    let reason = 'no colour picture',
      freeBlocks = 0;
    try {
      const picture = native.O(name) && native.R(name);
      if (picture) {
        native.X();
        screen.setColor(0).fillRect(27, 55, 114, 148);
        freeBlocks = process.memory().free;
        reason = 'no room in the picture memory';
        if (native.A(picture, 27, 0) >= 0) {
          // No colour sets or cells follow this picture: a file that reads
          // nothing tells the colour code so.
          try {
            if (native.s)
              native.s(
                {
                  read: function () {
                    return 0;
                  },
                },
                27,
                55,
              );
          } catch (e) {}
          native.hd = getTime();
          if (logger)
            logger('head ' + name + ' true colour, free ' + freeBlocks);
          return [picture, 0, 0, 0, 0];
        }
      }
    } catch (e) {
      reason = 'error ' + e;
    }
    if (logger)
      logger('head ' + name + ' old way: ' + reason + ', free ' + freeBlocks);
    return 0;
  };
  /**
   * Sets a frame of the head and draws the head again with its frames over
   * it. `head` is the record from `native.H`. `parts` is where the frames go
   * on the head: the mouth's x, y, width and height, then the same four for
   * the eyes. `part` is 1 for the mouth and 0 for the eyes, `frame` the frame
   * to show (from 1; 0 for none).
   */
  native.J = function (
    head: Array<ZionTrailPicture | number>,
    parts: number[],
    part: number,
    frame: number,
  ): void {
    try {
      const picture = head[0] as ZionTrailPicture,
        // The 8 header bytes and the colours, which every frame has too.
        headerBytes =
          8 + 2 * (picture.s.charCodeAt(6) | (picture.s.charCodeAt(7) << 8)),
        // The bytes of one mouth frame (0 when the head has no mouth) and of
        // one eye frame.
        mouthBytes =
          parts[2] * parts[3] ? headerBytes + parts[2] * parts[3] : 0,
        eyeBytes = headerBytes + parts[6] * parts[7],
        // Where the frames start: after the head and the 36 byte table.
        framesStart = headerBytes + picture.width * picture.height + 36;
      let partIndex = 0,
        framePicture;
      native.hd = getTime();
      head[4 - part] = frame;
      native.X();
      native.A(picture, 27, 0);
      // First the mouth (`head[3]`), then the eyes (`head[4]`), whose frames
      // come after the two mouth frames. `frame` is used again here for the
      // frame of the part being drawn.
      for (; partIndex < 2; partIndex++)
        if (
          (frame = head[3 + partIndex] as number) &&
          (partIndex || mouthBytes) &&
          (framePicture = native.R(
            picture.n!,
            partIndex
              ? framesStart + 2 * mouthBytes + (frame - 1) * eyeBytes
              : framesStart + (frame - 1) * mouthBytes,
          ))
        )
          native.A(
            framePicture,
            27 + parts[4 * partIndex],
            55 + parts[4 * partIndex + 1],
          );
    } catch (e) {}
  };
  /**
   * 1 when the text `writer` should not start typing yet: the picture under
   * it is still being sent to the LCD. It waits at most 4 seconds. `now` is
   * not passed; it only holds the time.
   */
  native.W = function (writer: ZionTrailTypewriter, now?: number): number {
    now = getTime();
    writer.c = writer.c || now;
    if (
      native.tm &&
      !writer.s &&
      now - writer.c < 4 &&
      (native.dr || peek32(E.getAddressOf(native.P, true) + 3300) & 2147483648)
    ) {
      writer.t0 = now;
      return 1;
    }
    return 0;
  };
  /** The loader's own `T` (HYB.ts). */
  const sendPicture = native.T;
  /**
   * Sends the picture to the LCD as before, but rests for a tenth of a second
   * (`native.g` is the time until then) after a step that took more than 0.05
   * s within a second of a head being drawn and the display is on. `now` and
   * `end` are not passed; they only hold times.
   */
  native.T = function (table: number, now?: number, end?: number): void {
    now = getTime();
    if (now < native.g) return;
    sendPicture(table);
    end = getTime();
    native.g =
      end - now > 0.05 &&
      end - native.hd < 1 &&
      !(peek32(E.getAddressOf(native.P, true) + 3300) & 2147483648)
        ? end + 0.1
        : 0;
  };
  return 'on';
});
