/**
 * The true-colour picture loader (the pictures in ART_COLOR/). The colour code evals
 * this file and calls the function it returns with the colour interface
 * (`global.ZN`), the game folder, a logger (0 when off) and the game's screen.
 * It returns "on", or "off: the reason".
 *
 * A colour picture is one file, ART_COLOR/<NAME>_C.IMG: 4 bytes with the picture's
 * number (little endian), then an 8 byte header (width and height as 16 bit
 * numbers, see-through colour + 1, black colour + 1, the number of colours as
 * a 16 bit number), the colours (RGB565) and the pixels, a byte each. The
 * compiled code tells pictures apart by that number plus the place inside the
 * file, so every number is unique and no two files overlap.
 *
 * Pictures are drawn as layers, the first at the bottom. The compiled code
 * (ZNAT.c) keeps its side of them in the table `native.P`; the numbers added
 * to the table's address below are places in that table:
 *
 *   2776  the layer records, 32 bytes each (at +28: the rows its slot holds)
 *   3260  the place in the file of the pixels the compiled code asks for
 *   3268  where the game puts the address of the pixels it read
 *   3300  the bands of the LCD that show pictures; the top bit is set while
 *         the display is switched off for a big new scene
 *   3304  the record a new layer is made from: x and y, the address of the
 *         colours, the place of the pixels
 *   3320  the 8 header bytes of that new layer
 *
 * The picture memory is the part of `h`'s buffer the game does not draw in:
 * the 10 rows above its picture and the 10 rows below it, 1200 bytes each.
 * A place in it is a number from 0 to 2399; from 1200 on it is in the lower
 * rows. Each layer keeps its colours there, and a slot its pixels are read
 * into, a few rows at a time.
 *
 * A layer's entry in `native.L` is nine numbers:
 *   0  the picture's number
 *   1  the place of its colours in the picture memory
 *   2  the bytes of its slot
 *   3  the end of its colours in the picture memory
 *   4  its width
 *   5  its height
 *   6  the rows its slot was given room for (0: the compiled code decides)
 *   7  the address of its slot
 *   8  what to add to a picture position to get the place in its file
 */
declare function poke16(address: number, value: number): void;
declare function poke32(address: number, value: number | number[]): void;

(function (
  native: ZionTrailNative,
  folder: string,
  logger: ZionTrailLogger | 0,
  screen: Graphics,
): string {
  // Operation 5 gives the version of the compiled code.
  if (native.f(5, E.getAddressOf(native.P, true), 0) != 0x5a544303)
    return 'off: ZNAT.BIN is not the hybrid one';
  if (!E.getAddressOf(h.buffer, true))
    return 'off: h is not in one block of memory';
  if (!require('fs').statSync(folder + 'ART_COLOR/GROUPS.DAT'))
    return 'off: no colour pictures (ART_COLOR)';
  /** The screen's own `drawImage`, `clear` and the interface's own `r`. */
  const drawImageBefore = screen.drawImage,
    clearBefore = screen.clear,
    forgetSpritesBefore = native.r;
  /** 1 once this loader is on. */
  native.F = 1;
  /** The layers, nine numbers each (see the top of the file). */
  native.L = [];
  /** The picture file name of each layer. */
  native.FL = [];
  /**
   * The picture files that are open now. An open file costs about 50 memory
   * blocks, so only a few are kept (see `native.G`).
   */
  native.FO = [];
  /** Counts the uses of the open files; the highest was used last. */
  native.fu = 0;
  /**
   * `q`: the layers of the picture being drawn. `tm`: 1 while the screen is
   * sent in true colour. `dr`: 1 when the layers changed since the last step
   * of `T`. `lq`: the layers the slots were last laid out for.
   */
  native.q = native.tm = native.dr = native.lq = 0;
  /** The logger, or 0. */
  native.bl = logger;
  /**
   * The open file of the picture `name`, opened when it is not open yet. Two
   * files are always allowed; more (up to 8) only while there is memory to
   * spare. Past that the file used longest ago is closed first, and is opened
   * again when a layer next reads from it.
   */
  native.G = function (name: string): ZionTrailFile | undefined {
    let file: ZionTrailFile | undefined,
      oldest = 0;
    for (let fileIndex = 0; fileIndex < native.FO.length; fileIndex++) {
      if (native.FO[fileIndex].n == name) file = native.FO[fileIndex];
      if (native.FO[fileIndex].u < native.FO[oldest].u) oldest = fileIndex;
    }
    if (!file) {
      if (
        native.FO.length > 1 &&
        (native.FO.length > 7 ||
          // A low count gets a second look after a garbage collection.
          (process.memory(false).free < 400 && process.memory().free < 400))
      ) {
        try {
          native.FO[oldest].close();
        } catch (e) {}
        native.FO.splice(oldest, 1);
      }
      try {
        file = E.openFile(
          folder + 'ART_COLOR/' + name + '_C.IMG',
          'r',
        ) as ZionTrailFile;
      } catch (e) {}
      if (!file) return;
      file.n = name;
      file.q = 0;
      native.FO.push(file);
    }
    file.u = ++native.fu;
    return file;
  };
  /**
   * Forgets the layers from `first` on and closes the open files that no
   * layer uses any more (but not the file of the picture `keep`, which is
   * about to become a layer).
   */
  native.Z = function (first: number, keep?: string): void {
    native.FL.splice(first);
    native.L.splice(first);
    for (let fileIndex = native.FO.length - 1; fileIndex >= 0; fileIndex--)
      if (
        native.FO[fileIndex].n != keep &&
        native.FL.indexOf(native.FO[fileIndex].n) < 0
      ) {
        try {
          native.FO[fileIndex].close();
        } catch (e) {}
        native.FO.splice(fileIndex, 1);
      }
  };
  /**
   * Closes every open picture file, to give its memory back. The layers stay;
   * `G` opens a file again when a layer next reads from it.
   */
  native.FX = function (): void {
    while (native.FO.length)
      try {
        native.FO.pop()!.close();
      } catch (e) {}
  };
  /**
   * The header of the picture `name`, or of the one `offset` bytes into its
   * file; 0 when it cannot be read. The file stays open for the layer that
   * usually follows.
   */
  native.R = function (name: string, offset?: number): ZionTrailPicture | 0 {
    const file = native.G(name);
    let numberBytes: string | undefined, header: string | undefined;
    try {
      if (file) {
        if (file.q) file.seek(0);
        numberBytes = file.read(4);
        if (offset) file.seek(4 + offset);
        header = file.read(8);
        file.q = 12 + (offset || 0);
      }
    } catch (e) {}
    if (!numberBytes || numberBytes.length < 4 || !header || header.length < 8)
      return 0;
    const fileNumber =
      numberBytes.charCodeAt(0) |
      (numberBytes.charCodeAt(1) << 8) |
      (numberBytes.charCodeAt(2) << 16) |
      (numberBytes.charCodeAt(3) << 24);
    return {
      width: header.charCodeAt(0) | (header.charCodeAt(1) << 8),
      height: header.charCodeAt(2) | (header.charCodeAt(3) << 8),
      p: fileNumber + (offset || 0),
      b: fileNumber,
      s: header,
      n: name,
    };
  };
  /**
   * The address of the place `place` of the picture memory: the first 1200
   * bytes of `h`'s buffer, then its last 1200 (36000 more).
   */
  native.Y = function (place: number): number {
    return (
      E.getAddressOf(h.buffer, true) + (place < 1200 ? place : 36000 + place)
    );
  };
  /**
   * Finds room for the slots of the first `count` layers, after the colours
   * that are already in the picture memory. `sizes` gives the bytes of each
   * slot; without it each layer's own size is used. It returns the place of
   * each slot, or 0 when they do not all fit, and leaves the end of what is
   * used in the upper rows in `native.u` and in the lower rows in `native.v`.
   */
  native.C = function (count: number, sizes?: number[]): number[] | 0 {
    // `current` is a layer in the first loop and a slot's size in the second.
    let layerIndex = 0,
      upperEnd = 0,
      lowerEnd = 1200,
      current,
      places = [];
    for (; layerIndex < count; layerIndex++) {
      current = native.L[layerIndex];
      if (current[1] < 1200) upperEnd = current[3];
      else lowerEnd = current[3];
    }
    for (layerIndex = 0; layerIndex < count; layerIndex++) {
      current = sizes ? sizes[layerIndex] : native.L[layerIndex][2];
      if (1200 - upperEnd >= current) {
        places[layerIndex] = upperEnd;
        upperEnd += current;
      } else if (2400 - lowerEnd >= current) {
        places[layerIndex] = lowerEnd;
        lowerEnd += current;
      } else return 0;
    }
    native.u = upperEnd;
    native.v = lowerEnd;
    return places;
  };
  /**
   * Adds `picture` as the next layer, with its top left corner at (x, y). A
   * layer that is the same picture as the last time keeps its colours and its
   * open file. It returns the layer's number, or -1 when there is no room (the
   * caller then draws the picture the old way).
   */
  native.A = function (
    picture: ZionTrailPicture,
    x: number,
    y: number,
  ): number {
    const table = E.getAddressOf(native.P, true),
      layerIndex = native.q,
      header = picture.s,
      // Two bytes a colour; the room they take is a multiple of 4.
      colourBytes = 2 * (header.charCodeAt(6) | (header.charCodeAt(7) << 8)),
      colourRoom = (colourBytes + 3) & -4;
    let layer = native.L[layerIndex],
      coloursPlace,
      file: ZionTrailFile | undefined;
    native.dr = 1;
    if (!layer || layer[0] != picture.p) {
      native.Z(layerIndex, picture.n);
      if (process.memory().free < 250 || !native.Y(0)) return -1;
      // The colours go after those of the layer before, in the lower rows
      // when they do not fit in what is left of the upper ones.
      coloursPlace = layerIndex ? native.L[layerIndex - 1][3] : 0;
      if (coloursPlace < 1200 && coloursPlace + colourRoom > 1200)
        coloursPlace = 1200;
      if (coloursPlace + colourRoom > 2400) return -1;
      // The slot holds as many rows as fit in 192 bytes (1 to 16). The last
      // number is what to add to a picture position to get the place in the
      // file.
      native.L[layerIndex] = layer = [
        picture.p,
        coloursPlace,
        (Math.min(16, Math.max(1, (192 / picture.width) | 0)) * picture.width +
          3) &
          -4,
        coloursPlace + colourRoom,
        picture.width,
        picture.height,
        0,
        0,
        4 - picture.b,
      ];
      if (!native.C(layerIndex + 1)) {
        native.L.splice(layerIndex);
        return -1;
      }
      file = native.G(picture.n!);
      try {
        if (file) {
          // The colours follow the 8 header bytes.
          file.seek(picture.p + 8 + layer[8]);
          poke8(native.Y(coloursPlace), file.read(colourBytes)!);
          file.q = picture.p + 8 + layer[8] + colourBytes;
        }
      } catch (readError) {
        file = undefined;
      }
      if (!file) {
        native.L.splice(layerIndex);
        return -1;
      }
      native.FL[layerIndex] = picture.n!;
      native.lay = 1;
    }
    // The record of the new layer, then operation 7 makes the layer from it.
    poke8(table + 3320, header);
    poke32(table + 3304, [
      (x & 65535) | (y << 16),
      native.Y(layer[1]),
      picture.p + 8 + colourBytes,
    ]);
    const layerNumber = native.f(7, table, 0);
    if (layerNumber >= 0) {
      native.q = layerIndex + 1;
      native.tm = 1;
    }
    return layerNumber;
  };
  /** Starts a new picture: no layers yet (operation 9). */
  native.X = function (): void {
    native.q = 0;
    native.dr = 1;
    native.f(9, E.getAddressOf(native.P, true), 0);
  };
  /**
   * Lays out the slots of the picture's layers again and tells the compiled
   * code, whose table is at `table`. The biggest layer gets the room that is
   * left over, so that more of its rows are read at once.
   */
  native.N = function (table: number): void {
    const layerCount = native.q,
      sizes = [];
    // `attempt` is first the bytes there are for the biggest layer's slot,
    // then the places of the slots with that slot made bigger (or 0).
    let layerIndex = 0,
      biggest = 0,
      layer,
      places,
      rows,
      width,
      attempt;
    native.Z(layerCount);
    for (; layerIndex < layerCount; layerIndex++) {
      layer = native.L[layerIndex];
      sizes[layerIndex] = layer[2];
      layer[6] = 0;
      if (layer[4] * layer[5] > native.L[biggest][4] * native.L[biggest][5])
        biggest = layerIndex;
    }
    places = native.C(layerCount);
    if (places) {
      layer = native.L[biggest];
      width = layer[4];
      attempt = layer[2] + (1200 - native.u) + (2400 - native.v);
      // The most rows first: at most 16, the picture's height, what one read
      // can ask for (4095 bytes), what the free memory allows and what there
      // is room for. Fewer until the slots fit, while that is still more
      // than the slot it has.
      for (
        rows = Math.min(
          16,
          layer[5],
          (4095 / width) | 0,
          (((process.memory().free - 210) * 10) / width) | 0,
          (attempt / width) | 0,
        );
        rows * width > layer[2];
        rows--
      ) {
        sizes[biggest] = (rows * width + 3) & -4;
        attempt = native.C(layerCount, sizes);
        if (attempt) {
          places = attempt;
          layer[6] = rows;
          break;
        }
      }
      for (layerIndex = 0; layerIndex < layerCount; layerIndex++) {
        layer = native.L[layerIndex];
        layer[7] = native.Y(places[layerIndex]);
        // The rows of the slot, in the layer's record in the table.
        poke16(table + 2776 + 32 * layerIndex + 28, layer[6]);
      }
      if (native.bl)
        native.bl(
          'N q' +
            layerCount +
            ' big ' +
            biggest +
            ' rows ' +
            native.L[biggest][6] +
            ' (min ' +
            ((native.L[biggest][2] / native.L[biggest][4]) | 0) +
            ') free ' +
            process.memory().free +
            ' u ' +
            native.u +
            ' v ' +
            native.v +
            ' at ' +
            places.join(),
        );
    }
    native.lq = layerCount;
    native.lay = 0;
  };
  /**
   * Sends the picture to the LCD, a strip at a time, for at most 0.12 s; the
   * colour code calls it for every frame with the address of the table. Each
   * step (operation 10) either asks for pixels of a layer, which are read from
   * its file into its slot, or has written a strip.
   */
  native.T = function (table: number): void {
    const startTime = getTime();
    let firstStep = native.dr,
      result,
      layer,
      filePlace,
      file,
      pixels,
      readCount = 0,
      byteCount = 0;
    if (native.dr && native.q && (native.lay || native.q != native.lq))
      native.N(table);
    native.dr = 0;
    for (;;) {
      result = native.f(10, table, firstStep);
      firstStep = 0;
      if (result > 0) {
        // A read: the layer in bits 12 and up, the bytes in the low 12.
        layer = native.L[result >> 12];
        filePlace = peek32(table + 3260) + layer[8];
        file = native.G(native.FL[result >> 12]);
        // It could not be opened (memory is short): the next frame asks again.
        if (!file) break;
        if (filePlace != file.q) file.seek(filePlace);
        pixels = file.read(result & 4095)!;
        file.q = filePlace + pixels.length;
        poke8(layer[7], pixels);
        poke32(table + 3268, layer[7]);
        readCount++;
        byteCount += pixels.length;
      } else if (result != -2) {
        // -2 is a strip written. Anything else ends the work; -1 means the
        // picture has no layers any more, and true colour is over.
        if (result == -1) {
          native.tm = native.q = 0;
          native.Z(0);
        }
        break;
      }
      if (getTime() - startTime > 0.12) break;
    }
    if (native.bl && getTime() - startTime > 0.005)
      native.bl(
        'tc ' +
          (((getTime() - startTime) * 1000) | 0) +
          ' ms r' +
          readCount +
          ' b' +
          byteCount,
      );
  };
  /**
   * 1 when the picture `name` may be drawn in colour: the player has not put
   * one of their own in MYART. The list of MYART is read once and kept in
   * `native.LS`.
   */
  native.O = function (name: string): number {
    if (!native.LS) {
      native.LS = ' ';
      try {
        native.LS +=
          (require('fs').readdir(folder + 'MYART') || []).join(' ') + ' |';
      } catch (e) {}
    }
    return native.LS.indexOf(' ' + name + '.IMG ') >= 0 ? 0 : 1;
  };
  /**
   * Draws the whole-scene picture `name` in colour at (x, y), as the first
   * layer of a new picture; 1 when it did.
   */
  native.B = function (name: string, x: number, y: number): number {
    const picture = native.O(name) && native.R(name);
    if (!picture) return 0;
    native.X();
    screen
      .setColor(0)
      .fillRect(x, y, x + picture.width - 1, y + picture.height - 1);
    return native.A(picture, x, y) >= 0 ? 1 : 0;
  };
  /** The colour header of the sprite `name`, or 0. */
  native.S = function (name: string): ZionTrailPicture | 0 {
    return (native.O(name) && native.R(name)) || 0;
  };
  /**
   * The group picture number `group` (ART_COLOR/GROUPS.DAT has 6 bytes for each: x,
   * y and the number in the picture's file name, G<number>_C.IMG): the picture
   * and where it goes, or 0.
   */
  native.Q = function (group: number): [ZionTrailPicture, number, number] | 0 {
    let file: ZionTrailFile | undefined, entry: string | undefined;
    try {
      file = E.openFile(folder + 'ART_COLOR/GROUPS.DAT', 'r') as ZionTrailFile;
      file.seek(6 * group);
      entry = file.read(6);
    } catch (e) {}
    try {
      if (file) file.close();
    } catch (e) {}
    if (!entry || entry.length < 6) return 0;
    const fileNumber = entry.charCodeAt(4) | (entry.charCodeAt(5) << 8),
      picture = fileNumber && native.R('G' + fileNumber);
    return picture
      ? [
          picture,
          entry.charCodeAt(0) | (entry.charCodeAt(1) << 8),
          entry.charCodeAt(2) | (entry.charCodeAt(3) << 8),
        ]
      : 0;
  };
  /**
   * The screen's `drawImage`: a colour header becomes a layer; when there is
   * no room for it, the picture of that name is drawn the old way (`native.K`
   * loads it). Anything else is drawn as before.
   */
  screen.drawImage = function (
    this: Graphics,
    image: ZionTrailImage,
    x: number,
    y: number,
  ): Graphics {
    if (image.p) {
      if (native.A(image as ZionTrailPicture, x, y) < 0 && native.K && image.n)
        drawImageBefore.call(this, native.K(image.n), x, y);
      return this;
    }
    return drawImageBefore.call(this, image, x, y);
  };
  /** The screen's `clear`: also starts a new picture. */
  screen.clear = function (this: Graphics): Graphics {
    native.X();
    return clearBefore.call(this);
  };
  /** Forgets the sprites, as before, and starts a new picture. */
  native.r = function (): void {
    forgetSpritesBefore();
    native.X();
  };
  return 'on';
});
