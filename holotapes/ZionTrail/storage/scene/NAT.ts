/**
 * The colour start. The core calls `natInit` once when the game opens: it
 * copies the compiled colour code and its loaders into flash Storage, builds
 * the colour interface `global.ZN`, and then shows the title picture. When
 * colour cannot start, the reason is kept in `NW` and the game runs without.
 *
 * The functions made with `new Function` are written as text so that they
 * hold no reference to this scene, which is dropped once colour has started.
 * In them `z` is the colour interface and `a` the address of its table.
 */
(function (): ZionTrailNatScene {
  /**
   * Puts the colour hooks on the interface `native` and on the game's
   * screen. `table` is the colour code's table or its address; the hooks
   * write what the game draws into it (see ZNAT.c for its layout).
   */
  const installColourHooks = (
    native: ZionTrailNatNative,
    table: Int32Array | number,
  ): void => {
    'ram';
    // The start of every hook: the interface and the table's address.
    const hookStart =
      'const z=global.ZN,a=' +
      (typeof table == 'number' ? table : 'E.getAddressOf(z.P,true)') +
      ';';
    // Takes the colour sets and cells that follow a picture in its file.
    native.s = new Function(
      'f',
      'x',
      'y',
      hookStart +
        'const c=f.read(1),q=c?c.charCodeAt(0):0;z.k=z.h=z.p=0;poke32(a+32,0);poke32(a+44,[0,x,y,q]);if(q){poke8(a+80,f.read(256));poke8(a+336,f.read(10*((q+15)>>4)))}',
    ) as ZionTrailNatNative['s'];
    native.d = G.drawImage;
    native.c = G.clear;
    // Notes each sprite that carries colour data, then draws it as before.
    G.drawImage = new Function(
      'o',
      'x',
      'y',
      hookStart +
        'const k=z.k|0,r=o.z,p=z.p|0;if(r&&r.charCodeAt(0)==255&&k<12&&p+r.length<=2116){poke8(a+652+p,r);poke16(a+476+12*k,[x,y,o.height,o.width,p,r.length]);poke32(a+44,z.k=k+1);z.p=p+r.length}return z.d.call(this,o,x,y)',
    ) as ZionTrailCanvas['drawImage'];
    // Marks a rectangle as interface; at most four are kept.
    (G as ZionTrailNatCanvas).ui = new Function(
      'x',
      'y',
      'X',
      'Y',
      hookStart +
        'const n=z.h|0;if(n<4){poke16(a+620+8*n,[x,y,X,Y]);poke32(a+32,z.h=n+1)}',
    ) as ZionTrailNatCanvas['ui'];
    // Forgets the picture, sprites and rectangles, then clears as before.
    G.clear = new Function(
      hookStart +
        'poke32(a+32,0);poke32(a+44,[0,0,0,0]);z.k=z.h=z.p=0;return z.c.call(this)',
    ) as ZionTrailCanvas['clear'];
    native.r = new Function(
      hookStart + 'z.k=z.p=0;poke32(a+44,0)',
    ) as ZionTrailNatNative['r'];
  };
  /**
   * Checks the screen `h` and gives the numbers the colour code needs: the
   * address of the game picture's first byte, the bytes from one row to the
   * next (120), the bits a pixel (2), the picture's x and y on the screen,
   * 1 when the first pixel of a byte is in its low bits, and the free memory
   * blocks needed to start (1400).
   */
  const readScreenLayout = (): number[] => {
    'ram';
    const screenBuffer = h.buffer,
      screenAddress = screenBuffer && E.getAddressOf(screenBuffer, true);
    if (
      h.getBPP() != 2 ||
      h.getWidth() != 480 ||
      h.getHeight() != 320 ||
      !screenAddress
    )
      throw (
        'the screen h is ' +
        h.getWidth() +
        'x' +
        h.getHeight() +
        ' at ' +
        h.getBPP() +
        ' bits, ' +
        (screenBuffer
          ? screenBuffer.byteLength +
            ' bytes, ' +
            (screenAddress ? 'in one block' : 'not in one block of memory')
          : 'no buffer')
      );
    // Set the first pixel and see in which end of the first byte it lands.
    h.setPixel(0, 0, 1);
    const lowBitsFirst = new Uint8Array(h.buffer)[0] == 1;
    h.setPixel(0, 0, 0);
    return [
      screenAddress + 120 * OY + (OX >> 2),
      120,
      2,
      OX,
      OY,
      lowBitsFirst ? 1 : 0,
      1400,
    ];
  };
  /** The table for the colour code: the one the core kept, or a new one. */
  const getColourTable = (): Int32Array => NT || new Int32Array(833);
  /**
   * Copies file `fileName` of the game folder into flash Storage as
   * `storageName` when it is not there yet or differs, and gives it back as
   * stored. With `keepOld` set, an older copy is kept when there is no room
   * for the new one. What was done is added to the note `FW`.
   */
  const copyToStorage = (
    storageName: string,
    fileName: string,
    keepOld?: number,
  ): string | undefined => {
    'ram';
    const storage = require('Storage'),
      fileSize = fs.statSync(DIR + fileName)!.size,
      file = E.openFile(DIR + fileName, 'r');
    // Before the first copy: when the colour code and both loaders (each
    // with 256 bytes to spare) do not fit in what is free, compact Storage.
    if (storageName == 'zionnat')
      try {
        let bytesNeeded = fileSize + 256,
          bytesFree = storage.getFree();
        for (const loaderName of ['HYB.JS', 'HD.JS'])
          try {
            bytesNeeded += fs.statSync(DIR + loaderName)!.size + 256;
          } catch (e) {}
        if (
          bytesFree <= bytesNeeded &&
          (!storage.getStats || storage.getStats().trashBytes > 0)
        ) {
          storage.compact(true);
          FW +=
            ' Storage compacted: ' +
            bytesFree +
            ' -> ' +
            storage.getFree() +
            ' bytes free';
        }
      } catch (e) {}
    try {
      let isSame: number | boolean | string | undefined = 0;
      // The first pass compares and writes, the second checks the write.
      for (let pass = 0; pass < 2 && !isSame; pass++) {
        const stored = storage.read(storageName);
        isSame = stored && stored.length == fileSize;
        file.seek(0);
        // Compare 240 bytes at a time, to keep the strings short.
        for (
          let compareAt = 0;
          isSame && compareAt < fileSize;
          compareAt += 240
        )
          if (storage.read(storageName, compareAt, 240) != file.read(240))
            isSame = 0;
        if (!isSame) {
          if (pass) throw 'the write to Storage failed';
          if (storage.getFree() <= fileSize + 256) {
            if (keepOld && stored) {
              FW +=
                ' ' +
                storageName +
                ' not updated (no room: ' +
                storage.getFree() +
                ' bytes free)';
              break;
            }
            throw 'no room in Storage: ' + storage.getFree() + ' bytes free';
          }
          file.seek(0);
          let writeOk: number | boolean = 1;
          for (let writeAt = 0; writeOk && writeAt < fileSize; writeAt += 240)
            writeOk = storage.write(
              storageName,
              file.read(240)!,
              writeAt,
              fileSize,
            );
          FW +=
            ' ' +
            storageName +
            ' written now (' +
            fileSize +
            ' bytes, Storage free now ' +
            storage.getFree() +
            ')';
          if (!writeOk) {
            storage.erase(storageName);
            throw 'the write to Storage failed';
          }
        }
      }
    } finally {
      file.close();
    }
    return storage.read(storageName);
  };
  /**
   * Gives the compiled colour code, run from flash or else from memory.
   * Where it runs from, and why, is left in `FM`. Running from memory is
   * only tried when a file ZNAT.RAM is on the card. `codeSize` is not used.
   */
  const loadColourCode = (codeSize: number): ZionTrailNatCode => {
    'ram';
    let ramAllowed = 0;
    FM = 'memory';
    try {
      let ramMarker: string | undefined;
      try {
        ramMarker = fs.readFileSync(DIR + 'ZNAT.RAM');
      } catch (e) {}
      if (ramMarker) {
        ramAllowed = 1;
        throw 'ZNAT.RAM is on the card';
      }
      const stored = copyToStorage('zionnat', 'ZNAT.BIN'),
        codeAddress = E.getAddressOf(stored!, true);
      if (!codeAddress || 3 & codeAddress)
        FM = codeAddress
          ? 'memory (flash address ' +
            codeAddress +
            ' is not a multiple of 4)' +
            FW
          : 'memory (no address for the code in flash)' + FW;
      else {
        // The address plus 1 calls it as Thumb code. Operation 0 answers
        // 0x5A4E4154 ("ZNAT") when the call works.
        const flashCode = E.nativeCall(codeAddress + 1, 'int(int,int,int)');
        if (flashCode(0, 0, 0) == 1515077972) {
          FM = 'flash' + FW;
          return flashCode;
        }
        FM = 'memory (flash code did not answer)' + FW;
      }
    } catch (e) {
      FM = 'memory (' + e + ')' + FW;
    }
    if (!ramAllowed)
      throw (
        'the colour code cannot run from flash ' +
        // Without the leading "memory ": the reason in brackets.
        FM.slice(7) +
        ' and the memory is too short to run it from memory'
      );
    return E.nativeCall(
      1,
      'int(int,int,int)',
      fs.readFileSync(DIR + 'ZNAT.BIN'),
    );
  };
  /**
   * Builds the colour interface around the code `code` and its table
   * `table`, and puts it in `global.ZN`. `params` is not used.
   */
  const buildInterface = (
    code: ZionTrailNatCode,
    params: Int32Array,
    table: Int32Array | number,
  ): ZionTrailNatNative => {
    'ram';
    // Sends a frame: true colour when `z.tm` is set, else the whole LCD
    // (operation 2) when the picture changed (operation 3) or `f` is 0.
    const native = new Function(
      'f',
      'const z=global.ZN,a=E.getAddressOf(z.P,true),b=a&&E.getAddressOf(h.buffer,true);if(b){poke32(a,b+' +
        (120 * OY + (OX >> 2)) +
        ');poke32(a+28,a+64);if(z.tm)return f>=0?z.T(a):0;const c=z.f(3,a,0);if(!f||c!==z.v){z.v=c;return z.f(2,a,0)}}',
    ) as ZionTrailNatNative;
    native.f = code;
    native.P = table;
    (global as ZionTrailNatGlobal).ZN = native;
    return native;
  };
  /**
   * Makes the interface `native` the game's flip and starts its frame timer:
   * every 50 ms a frame, and every twentieth one is sent whatever changed.
   * `Pip.lastFlip` is kept in the future so the OS does not flip by itself.
   */
  const startColourFlip = (native: ZionTrailNatNative): void => {
    'ram';
    Pip.lastFlip = getTime() + 1e6;
    G.flip = native;
    installColourHooks(native, native.P);
    fl = setInterval(
      new Function(
        'Pip.lastFlip=getTime()+1e6;const z=global.ZN;z&&z((z.n=(z.n|0)+1)%20)',
      ) as () => void,
      50,
    );
  };
  /**
   * Starts the colour code when it can, then shows the title picture.
   * `startArg` is not used.
   */
  const startColour = (startArg?: ZionTrailArg): void => {
    'ram';
    // The kind of colour table: 2 would be 15 bands of 20 picture rows with
    // their own colours; any other kind is one band for the whole picture.
    const tableKind = 4 as number;
    // Each is "on", or "off: " and the reason.
    let colourStatus = 'on',
      hybridStatus = 'off: the colour is off';
    try {
      const blocksFree = process.memory().free;
      let tryMarker: string | undefined, codeSize: number | undefined;
      // ZNAT.TRY is written before the first frame and deleted after it: a
      // marker still there means the last start crashed the device.
      try {
        tryMarker = fs.readFileSync(DIR + 'ZNAT.TRY');
      } catch (e) {}
      try {
        codeSize = NB || fs.statSync(DIR + 'ZNAT.BIN')!.size;
      } catch (e) {}
      const layout = readScreenLayout();
      // layout[6] is the free memory needed; a file ZNAT.NEED overrides it.
      layout[6] += -547;
      try {
        layout[6] = +fs.readFileSync(DIR + 'ZNAT.NEED') || layout[6];
      } catch (e) {}
      if (tryMarker) colourStatus = 'off: ZNAT.TRY found (delete it)';
      else if (codeSize! > 100)
        if (blocksFree < layout[6])
          colourStatus = 'off: memory ' + blocksFree + ' of ' + layout[6];
        else {
          const bandCount = tableKind == 2 ? 15 : 1,
            // The parameters of the colour code (P[0] to P[15] in ZNAT.c),
            // with the interface colours in the last four numbers.
            params = new Int32Array(20),
            paramsAddress = E.getAddressOf(params, true),
            code = loadColourCode(codeSize!);
          if (paramsAddress && code(0, paramsAddress, 0) == 1515077972) {
            // Running from flash, the core need not keep the code's size.
            if (FM.slice(0, 5) == 'flash') NB = codeSize = 0;
            // The theme colour as 0xRRGGBB (amber or green when none is
            // set), and from it the hue for the background.
            const themeColour = ((Pip.settings && Pip.settings.theme) ||
                (Pip.settings && Pip.settings.nv
                  ? 16750088
                  : 1244958)) as number,
              red = ((themeColour >> 16) & 255) / 255,
              green = ((themeColour >> 8) & 255) / 255,
              blue = (255 & themeColour) / 255,
              brightest = Math.max(red, green, blue),
              chroma = brightest - Math.min(red, green, blue),
              hue = chroma
                ? brightest == red
                  ? ((green - blue) / chroma + (green < blue ? 6 : 0)) / 6
                  : brightest == green
                    ? ((blue - red) / chroma + 2) / 6
                    : ((red - green) / chroma + 4) / 6
                : 0,
              // The interface colours of levels 0 to 3, as 0xRRGGBB.
              uiColours = [0, 804896, 1876036, 7929750];
            let hasCustomColours: number | boolean = 0;
            // A file ZUI.TXT with four hex colours replaces them.
            try {
              const hexColours = String(fs.readFileSync(DIR + 'ZUI.TXT'))
                .split(/\s+/)
                .map((word) => word.replace('#', ''))
                .filter(
                  (word) => word.length == 6 && /^[0-9a-fA-F]+$/.test(word),
                );
              if (hexColours.length > 3)
                for (let i = 0; i < 4; i++)
                  uiColours[i] = parseInt(hexColours[i], 16);
              hasCustomColours = hexColours.length > 3;
            } catch (e) {}
            // Two rows of four RGB565 colours, packed two to a number from
            // params[16]: the even LCD rows at full brightness (32/32), the
            // odd rows at 25/32. Level 0 is a dark shade of the theme's hue
            // unless ZUI.TXT gave the colours.
            for (let band = 0; band < bandCount; band++)
              for (let oddRow = 0; oddRow < 2; oddRow++)
                for (let level = 0; level < 4; level++) {
                  const slot = 4 * oddRow + level,
                    colour = uiColours[level],
                    brightness = oddRow ? 25 : 32,
                    rgb565 =
                      level || hasCustomColours
                        ? (((((colour >> 16) & 255) * brightness) >> 8) << 11) |
                          (((((colour >> 8) & 255) * brightness) >> 7) << 5) |
                          (((255 & colour) * brightness) >> 8)
                        : E.HSBtoRGB(
                            hue,
                            brightest ? chroma / brightest : 0,
                            ((oddRow ? 18 : 24) / 255) *
                              E.clip(brightest, 0.03, 1),
                            16,
                          );
                  params[16 + (slot >> 1)] |= rgb565 << (16 * (1 & slot));
                }
            // P[0] to P[10]: first byte, width, height, x, y, bytes a row,
            // bits a pixel, colour table, rows a band, bit order, colours
            // used less one.
            params.set([
              layout[0],
              400,
              300,
              layout[3],
              layout[4],
              layout[1],
              layout[2],
              paramsAddress + 64,
              bandCount > 1 ? 20 : 300,
              layout[5],
              3,
            ]);
            let table: Int32Array | number = getColourTable(),
              tableAddress =
                typeof table == 'number' ? table : E.getAddressOf(table, true);
            // No address: the table is not in one block of memory. Drop it,
            // defragment and make a new one.
            if (!tableAddress) {
              table = NT = 0 as never;
              E.defrag();
              table = getColourTable();
              tableAddress = E.getAddressOf(table, true);
            }
            if (!tableAddress) throw 'no table';
            // The table starts with the parameters; its colours are at byte
            // 64 of itself, it has no holes yet and is 3332 bytes long.
            params[7] = tableAddress + 64;
            params[8] = 0;
            params[15] = 3332;
            poke32(tableAddress, params as never);
            poke32(tableAddress + 3328, 1);
            fs.writeFileSync(DIR + 'ZNAT.TRY', '1');
            poke32(tableAddress, params as never);
            G.clear();
            const native = buildInterface(code, params, table),
              firstFrame = native();
            fs.unlink(DIR + 'ZNAT.TRY');
            if (firstFrame < 0) throw 'wrong ZNAT.BIN';
            startColourFlip(native);
            native.K = spK;
            // The hybrid loader (colour pictures), when 750 blocks are free
            // and its code did not end up in RAM (more than 40 blocks).
            try {
              let blocksAtStart = process.memory().free,
                hybridBlocks = blocksAtStart,
                hybridLoader: ZionTrailNatLoader | 0 =
                  blocksAtStart < 750
                    ? 0
                    : new Function('s', 'return eval(s)')(
                        copyToStorage('zionhyb', 'HYB.JS'),
                      );
              hybridBlocks -= process.memory().free;
              hybridStatus = hybridLoader
                ? hybridBlocks > 40
                  ? 'off: its code is in RAM (' + hybridBlocks + ' blocks)'
                  : hybridLoader(native, DIR, 0, G) +
                    ', ' +
                    blocksAtStart +
                    ' blocks free at its start'
                : 'off: memory ' + blocksAtStart + ' of 750';
            } catch (e) {
              hybridStatus = 'off: error ' + e;
            }
            // The HD loader, only when the hybrid is on (its status starts
            // with "on") and its code did not end up in RAM.
            try {
              if (hybridStatus[1] == 'n') {
                let hdBlocks = process.memory().free;
                const hdLoader: ZionTrailNatLoader = new Function(
                  's',
                  'return eval(s)',
                )(copyToStorage('zionhd', 'HD.JS', 1));
                hdBlocks -= process.memory().free;
                // The head loader is used only when its code runs from flash.
                if (hdBlocks <= 30) hdLoader(native, DIR, 0, G);
              }
            } catch (e) {}
            // With the hybrid on, wrap its true-colour draw: it eases off
            // (`z.g`) while the audio buffer runs short.
            if (hybridStatus[1] == 'n') {
              native.T1 = native.T;
              native.T = new Function(
                'a',
                'var z=global.ZN,f;z.T1(a);if(z.g){f=Pip.audioIsPlaying()?Pip.audioGetFree():0;if(f<7000)z.g=0;else if(f<10000)z.g-=.06}',
              ) as ZionTrailNatNative['T'];
            }
          } else colourStatus = 'off: ZNAT.BIN failed';
        }
      else colourStatus = 'off: no ZNAT.BIN';
    } catch (e) {
      colourStatus = 'off: error ' + e;
    }
    try {
      // The reason without its "off: ", cut to fit the screen.
      NW =
        colourStatus == 'on'
          ? ''
          : 'Color is off: ' + colourStatus.slice(5, 70);
    } catch (e) {}
    // Without colour the core has no use for the code's size and table.
    if (colourStatus != 'on') NB = NT = 0 as never;
    FM = 0 as never;
    logo();
  };
  return { natInit: startColour };
});
