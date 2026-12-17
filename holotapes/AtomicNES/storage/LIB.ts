(function (app: AtomicNESApp): AtomicNESScene {
  // Main menu and ROM browser. The shell drops this scene before a game
  // starts, so none of it is in memory while the emulator runs.

  // Cartridge boards the native core runs, by their mapper number.
  const N: Record<number, string | undefined> = {
    0: 'NROM',
    1: 'MMC1',
    2: 'UNROM',
    3: 'CNROM',
    4: 'MMC3',
    7: 'AOROM',
    9: 'MMC2',
    10: 'MMC4',
    11: 'COLOR DREAMS',
    34: 'BNROM',
    66: 'GNROM',
    69: 'FME-7',
    71: 'CAMERICA',
    79: 'NINA-03',
    87: 'JALECO',
    94: 'UN1ROM',
    118: 'TXSROM',
    119: 'TQROM',
    180: 'UNROM-180',
    206: 'DXROM',
  };
  // 0 is the main menu, 1 is the browser.
  let md = 0;
  // Main menu row, and the top of the bar that marks it, which glides there.
  let mi = 0;
  let by = 104;
  // The main menu's animation, and how far the TV is in switching on.
  let ai: number | undefined;
  let fr = 0;
  // .nes file names in ROMS/NES, and the sizes in bytes of the ones len() has seen.
  let ls: string[] = [];
  let zs: Array<number | undefined> = [];
  // Browser row (0 is BACK, then the files) and the first row on screen.
  let sel = 0;
  let top = 0;
  // Set when the SD card couldn't be read.
  let bad = 0;
  // The selected file once its header checks out, or the reason it doesn't,
  // wrapped for the panel.
  let cur: AtomicNESRom | undefined;
  let why: string[] = [];
  // Timeout that reads the selected file's header after the wheel stops.
  let tm: number | undefined;
  // Timeout that draws the list once the waiting clicks are all in.
  let dr: number | undefined;

  // File size for a list row.
  function size(b: number): string {
    return b < 1024
      ? b + ' B'
      : b < 1048576
        ? (b >> 10) + ' KB'
        : (b / 1048576).toFixed(1) + ' MB';
  }

  // fs.mkdir doesn't make parents, so each level gets its own call.
  function mk(p: string): void {
    if (!fs.statSync(p)) fs.mkdir(p);
  }

  // True for the name of a .nes file.
  function mine(f: string): boolean {
    return f.slice(f.lastIndexOf('.')).toLowerCase() == '.nes';
  }

  // Lists the .nes files. Makes the folders that are missing.
  // It only takes the names: a size means finding the file in the folder again,
  // and for hundreds of them that takes a while.
  function scan(): void {
    ls = [];
    zs = [];
    bad = 0;
    try {
      mk('HOLO');
      mk('HOLO/ATOMICNES');
      mk('ROMS');
      mk('ROMS/NES');
      mk('HOLO/ATOMICNES/SAVES');
      mk('ROMS/SETTINGS');
      mk('ROMS/SETTINGS/NES');
      ls = fs.readdir('ROMS/NES').filter(mine).sort();
    } catch (e) {
      bad = 1;
    }
    sel = E.clip(app.i, 0, ls.length);
    top = E.clip(sel - 3, 0, Math.max(0, ls.length - 6));
  }

  // Size of file i in the list, looked up the first time it's needed. It's 0
  // for a folder and for one that can't be read.
  function len(i: number): number {
    let s: { size: number; dir: boolean } | undefined;
    if (zs[i] === undefined) {
      s = fs.statSync('ROMS/NES/' + ls[i]);
      zs[i] = s && !s.dir ? s.size : 0;
    }
    return zs[i]!;
  }

  // Bottom panel: details of the selected game, or why it can't run, or what
  // to do when there aren't any.
  function panel(): void {
    let i = 0;
    h.clearRect(0, 200, 479, 292)
      .setColor(1)
      .drawLine(12, 202, 467, 202)
      .setFontMonofonto16()
      .setFontAlign(-1, -1);
    if (bad)
      h.setColor(3)
        .drawString("I COULDN'T READ THE SD CARD.", 16, 210)
        .setColor(2)
        .drawString('CHECK THE CARD AND OPEN THIS SCREEN AGAIN.', 16, 230);
    else if (!ls.length)
      h.setColor(3)
        .drawString('NO GAMES FOUND.', 16, 210)
        .setColor(2)
        .drawString(
          'COPY YOUR .NES FILES TO THIS FOLDER ON THE SD CARD:',
          16,
          230,
        )
        .drawString('ROMS/NES/', 16, 250)
        .drawString('THEN OPEN THIS SCREEN AGAIN.', 16, 270);
    else if (cur)
      h.setColor(3)
        .drawString(
          'BOARD     ' + N[cur.c] + ' (MAPPER ' + cur.c + ')',
          16,
          210,
        )
        .drawString('PROGRAM   ' + size((cur.h[0] & 255) << 14), 16, 230)
        .drawString(
          'GRAPHICS  ' +
            ((cur.h[0] >> 8) & 255
              ? size(((cur.h[0] >> 8) & 255) << 13)
              : 'DRAWN BY THE GAME'),
          16,
          250,
        )
        .drawString('SAVES     ' + (cur.r ? 'YES' : 'NO'), 16, 270);
    else if (why.length) {
      h.setColor(3).drawString("I CAN'T PLAY THIS FILE.", 16, 210).setColor(2);
      for (i = 0; i < why.length && i < 3; i++)
        h.drawString(why[i], 16, 230 + i * 20);
    }
  }

  // Reads the 16 byte header of the selected file and checks it the same way the
  // native core will. Only the header is read, never the whole ROM.
  function head(): void {
    const n = sel ? len(sel - 1) : 0;
    let f: EspruinoFile | undefined;
    let s!: string;
    let m = '';
    // The header, a number for each byte, and whether it's the newer kind (NES
    // 2.0), which says more about the cartridge.
    let b: number[] = [];
    let v = false;
    let i = 0;
    // The mapper number, and the size the header says.
    let c = 0;
    let z = 0;
    tm = undefined;
    cur = undefined;
    why = [];
    if (!sel) return panel();
    if (!n) m = "THERE'S NOTHING IN IT THAT I CAN READ.";
    else if (n < 16) m = "IT'S TOO SHORT TO HOLD A GAME.";
    else {
      try {
        f = E.openFile('ROMS/NES/' + ls[sel - 1], 'r');
        s = f.read(16) as string;
        f.close();
      } catch (e) {
        if (f) f.close();
        s = '';
      }
      if (!s || s.length != 16) m = "I COULDN'T READ IT FROM THE SD CARD.";
      else if (s.slice(0, 4) != 'NES\x1a')
        m = "IT DOESN'T START LIKE A .NES FILE. IT'S DAMAGED OR NOT A GAME.";
    }
    if (!m) {
      for (i = 0; i < 16; i++) b.push(s.charCodeAt(i));
      c = (b[6] >> 4) | (b[7] & 240);
      v = (b[7] & 12) == 8;
      if (v) c |= (b[8] & 15) << 8;
      // Old tools signed their names over the end of the header.
      else if (b[12] | b[13] | b[14] | b[15]) {
        c &= 15;
        b = b.slice(0, 7).concat([0, 0, 0, 0, 0, 0, 0, 0, 0]);
      }
      z = b[4] * 16384 + b[5] * 8192;
      if (v ? b[12] & 1 : b[9] & 1)
        m = "IT'S FOR PAL CONSOLES ONLY, WHICH RUN AT ANOTHER SPEED.";
      else if (b[7] & (v ? 3 : 1))
        m = "IT'S FOR AN ARCADE MACHINE OR ANOTHER CONSOLE.";
      else if (b[6] & 4)
        m = "IT HAS A TRAINER, WHICH IS EXTRA CODE, AND THAT ISN'T SUPPORTED.";
      else if (!N[c]) m = 'MAPPER ' + c + " ISN'T SUPPORTED.";
      else if (!b[4]) m = 'THE HEADER SAYS THE GAME HAS NO PROGRAM.';
      else if (b[4] > 64 || b[5] > 64 || (v && b[9]))
        m = "IT'S BIGGER THAN THE 1 MB I CAN RUN.";
      else if (v && ((b[10] & 15) > 7 || b[10] >> 4 > 7))
        m = 'IT NEEDS MORE THAN 8 KB OF CARTRIDGE RAM.';
      else if (n - 16 < z)
        m =
          'THE HEADER SAYS ' +
          z +
          ' BYTES BUT THE FILE ONLY HAS ' +
          (n - 16) +
          '.';
    }
    if (m) why = h.setFontMonofonto16().wrapString(m, 448);
    else
      cur = {
        f: ls[sel - 1],
        n: z,
        c: c,
        // Every cartridge with a battery has 8 KiB.
        r: b[6] & 2 ? 8192 : 0,
        // The header from byte 4 on, as the core takes it.
        h: [4, 8, 12].map(
          (k: number): number =>
            s.charCodeAt(k) |
            (s.charCodeAt(k + 1) << 8) |
            (s.charCodeAt(k + 2) << 16) |
            (s.charCodeAt(k + 3) << 24),
        ),
      };
    panel();
  }

  // The seven list rows of the browser.
  function rows(): void {
    let r = 0;
    let i = 0;
    h.clearRect(0, 40, 479, 198).setFontMonofonto18();
    for (r = 0; r < 7 && top + r <= ls.length; r++) {
      i = top + r;
      h.setColor(i == sel ? 3 : 2)
        .setFontAlign(-1, -1)
        .drawString(
          (i == sel ? '> ' : '  ') +
            (i
              ? ls[i - 1].length > 32
                ? ls[i - 1].slice(0, 31) + '~'
                : ls[i - 1]
              : 'BACK TO MENU'),
          12,
          42 + r * 22,
        );
      if (i)
        h.setFontAlign(1, -1).drawString(size(len(i - 1)), 467, 42 + r * 22);
    }
  }

  // A filled rectangle with round corners.
  function slab(
    x: number,
    y: number,
    u: number,
    v: number,
    r: number,
    c: number,
  ): void {
    h.setColor(c)
      .fillRect(x + r, y, u - r, v)
      .fillRect(x, y + r, u, v - r)
      .fillCircle(x + r, y + r, r)
      .fillCircle(u - r, y + r, r)
      .fillCircle(x + r, v - r, r)
      .fillCircle(u - r, v - r, r);
  }

  // The TV and the console on the main menu, lit from the top left like the
  // cartridge on the loading screen. The TV's screen is where the shell draws
  // the atom.
  function unit(): void {
    let i = 0;
    // The aerial, and the TV with its feet.
    for (i = 0; i < 3; i++)
      h.setColor(i > 1 ? 1 : 2)
        .drawLine(100 + i, 30, 66 + i, 5)
        .drawLine(108 + i, 30, 142 + i, 5);
    h.setColor(1).fillRect(44, 212, 62, 217).fillRect(146, 212, 164, 217);
    slab(21, 31, 193, 214, 10, 1);
    slab(16, 26, 188, 210, 10, 3);
    slab(18, 28, 188, 210, 9, 2);
    // The front, the screen set into it with round corners, and what's under
    // it: the speaker, the channel and volume knobs and the power light.
    slab(26, 36, 180, 203, 8, 3);
    slab(26, 36, 178, 201, 8, 1);
    slab(42, 70, 167, 195, 12, 2);
    slab(42, 70, 165, 193, 12, 0);
    h.setColor(3)
      .setBgColor(1)
      .setFontMonofonto18()
      .setFontAlign(0, 0)
      .drawString('ATOMIC NES', 103, 54)
      .fillCircle(34, 188, 2)
      .setBgColor(0);
    for (i = 0; i < 6; i++)
      h.setColor(2).drawLine(31, 80 + i * 6, 37, 80 + i * 6);
    for (i = 0; i < 2; i++)
      h.setColor(3)
        .fillCircle(173, 96 + i * 22, 4)
        .setColor(0)
        .drawLine(173, 93 + i * 22, 173, 96 + i * 22);
    // The console: a flat box with a flap over the slot, two buttons and a
    // light, and the darker part with the two sockets.
    slab(26, 229, 151, 292, 4, 1);
    slab(20, 224, 145, 287, 4, 3);
    slab(22, 226, 145, 287, 3, 2);
    h.setColor(1)
      .fillRect(22, 259, 145, 260)
      .fillRect(30, 233, 101, 234)
      .fillRect(30, 233, 31, 254)
      .setColor(3)
      .fillRect(30, 254, 102, 255)
      .fillRect(101, 233, 102, 255)
      .setColor(0)
      .fillRect(22, 262, 145, 284)
      .setColor(3)
      .fillCircle(31, 273, 2);
    for (i = 0; i < 2; i++)
      h.setColor(2)
        .fillRect(40 + i * 24, 267, 58 + i * 24, 278)
        .setColor(1)
        .fillRect(42 + i * 24, 269, 58 + i * 24, 278)
        .fillRect(96 + i * 24, 266, 112 + i * 24, 280)
        .setColor(3)
        .drawLine(40 + i * 24, 267, 58 + i * 24, 267);
    for (i = 0; i < 5; i++)
      h.setColor(1).drawLine(110, 232 + i * 5, 140, 232 + i * 5);
    // The joypad in front of it, and its cord.
    h.setColor(1).drawLine(128, 281, 150, 291).drawLine(128, 280, 150, 290);
    slab(125, 250, 199, 287, 3, 1);
    slab(122, 247, 196, 284, 3, 3);
    slab(123, 248, 196, 284, 3, 2);
    h.setColor(0)
      .fillRect(126, 253, 192, 280)
      .setColor(2)
      .fillRect(131, 264, 145, 269)
      .fillRect(136, 259, 140, 274)
      .setColor(1)
      .fillRect(149, 258, 166, 262)
      .fillRect(149, 266, 166, 274)
      .setColor(2)
      .fillRect(150, 269, 156, 271)
      .fillRect(159, 269, 165, 271)
      .setColor(3)
      .fillCircle(175, 270, 4)
      .fillCircle(186, 270, 4);
  }

  // The main menu's rows with the bar wherever it has got to, and the line that
  // says what the selected one is for.
  function items(): void {
    let i = 0;
    let k = 0;
    h.clearRect(206, 100, 479, 284)
      .setFontMonofonto23()
      .setFontAlign(-1, 0)
      .setColor(2);
    // Every row twice: in grey, then in black on the part the bar is over.
    for (; k < 2; k++) {
      for (i = 0; i < 4; i++)
        h.drawString(
          ['PLAY GAME', 'SETTINGS', 'ABOUT', 'EXIT'][i],
          238,
          121 + i * 34,
        );
      if (!k)
        h.fillRect(214, by + 2, 469, by + 31)
          .setColor(3)
          .fillRect(212, by, 467, by + 29)
          .setClipRect(212, by, 467, by + 29)
          .setColor(0)
          .setBgColor(3)
          .fillPoly([221, by + 7, 230, by + 14, 221, by + 22]);
    }
    h.setClipRect(0, 0, 479, 319)
      .setBgColor(0)
      .setColor(1)
      .drawLine(212, 248, 467, 248)
      .setColor(3)
      .setFontMonofonto16()
      .drawString(
        [
          'GAMES ON YOUR SD CARD',
          'SPEED, SOUND AND VOLUME',
          'CONTROLS, CREDITS AND VERSION',
          'BACK TO THE PIP-BOY',
        ][mi],
        212,
        266,
      );
  }

  // One frame of the main menu: the TV's screen comes on with a flash that
  // dies away and leaves the atom, and the bar goes half of the way to its row.
  function live(): void {
    const y = 104 + mi * 34;
    const r = [1, 4, 24, 50, 50, 50, 50][fr];
    if (fr < 7) {
      h.setColor([3, 3, 3, 3, 2, 1, 0][fr]).fillRect(54, 132 - r, 154, 132 + r);
      fr++;
    } else app.a();
    if (by != y) {
      by = Math.abs(y - by) < 4 ? y : (y + by) >> 1;
      items();
    }
  }

  function draw(): void {
    if (ai) clearInterval(ai);
    ai = undefined;
    h.clear().setColor(3).setFontAlign(0, -1);
    if (md) {
      h.setFontMonofonto23().drawString('SELECT A GAME', 240, 8);
      rows();
      panel();
    } else {
      fr = 0;
      unit();
      // The name, with its shadow.
      h.setFont('Monofonto23', 2)
        .setFontAlign(-1, -1)
        .setColor(1)
        .drawString('ATOMIC NES', 215, 21)
        .setColor(3)
        .drawString('ATOMIC NES', 212, 18)
        .setColor(2)
        .setFontMonofonto16()
        .drawString('NES GAMES ON YOUR WRIST', 212, 76);
      items();
      ai = setInterval(live, 50);
    }
    h.setColor(2)
      .setFontMonofonto16()
      .setFontAlign(0, -1)
      .drawString(
        'TURN A WHEEL TO MOVE. PRESS THE LEFT WHEEL TO SELECT.',
        240,
        298,
      );
  }

  // The game's buttons. Every game starts with the ones the README lists, and
  // a map in its own file in ROMS/SETTINGS/NES takes their place: nine digits,
  // and one of them has to open the menu. Anything else is the same as no file.
  function keys(): void {
    const p =
      'ROMS/SETTINGS/NES/' + cur!.f.slice(0, cur!.f.lastIndexOf('.')) + '.json';
    let b!: AtomicNESButtons;
    app.bm = '670354128';
    try {
      if (fs.statSync(p)) {
        b = JSON.parse(fs.readFileSync(p)) as AtomicNESButtons;
        if (
          /^\d\d\d\d\d\d\d\d\d$/.test(b.buttons) &&
          b.buttons.indexOf('8') >= 0
        )
          app.bm = b.buttons;
      }
    } catch (e) {
      print('ATOMIC NES BUTTONS: ' + e);
    }
  }

  // The selected file's name without its extension or what comes after it in
  // brackets, which is the region and the like.
  function name(): string {
    const f = cur!.f;
    return (
      f
        .slice(0, f.lastIndexOf('.'))
        .split('(')[0]
        .split('[')[0]
        .trim()
        .toUpperCase() || 'GAME'
    );
  }

  // The cartridge on the loading screen with its top edge at row y, which is
  // above the screen while it drops in, and the slot it drops into. The light
  // comes from the top left.
  function cart(y: number): void {
    let i = 0;
    h.setClipRect(12, 28, 200, 241)
      .clearRect(12, 28, 200, 241)
      // The side that's in the shade, then the face and its lit edges. The top
      // has a step at both ends.
      .setColor(1)
      .fillPoly([
        178,
        y,
        192,
        y + 14,
        196,
        y + 206,
        24,
        y + 206,
        24,
        y + 20,
        178,
        y + 20,
      ])
      .setColor(2)
      .fillRect(28, y, 178, y + 12)
      .fillRect(18, y + 12, 188, y + 206)
      .setColor(3)
      .fillRect(28, y, 178, y + 1)
      .fillRect(18, y + 12, 28, y + 13)
      .fillRect(178, y + 12, 188, y + 13)
      .fillRect(18, y + 12, 19, y + 206);
    // The grips down both sides of the label.
    for (i = 24; i < 172; i += 6)
      h.setColor(1)
        .fillRect(23, y + i, 33, y + i + 2)
        .fillRect(174, y + i, 184, y + i + 2)
        .setColor(3)
        .fillRect(23, y + i + 3, 33, y + i + 3)
        .fillRect(174, y + i + 3, 184, y + i + 3);
    h.setColor(1)
      // The label, set into the face, with the name over the atom.
      .fillRect(36, y + 8, 171, y + 173)
      .setColor(3)
      .fillRect(38, y + 10, 171, y + 173)
      .setColor(0)
      .fillRect(38, y + 10, 169, y + 171)
      .setColor(1)
      .fillRect(38, y + 10, 169, y + 37)
      .setColor(3)
      .setBgColor(1)
      .setFontMonofonto18()
      .setFontAlign(0, 0)
      .drawString('ATOMIC NES', 104, y + 25)
      .setColor(2)
      .setBgColor(2)
      .fillRect(38, y + 151, 169, y + 171)
      .setColor(0)
      .setFontMonofonto16()
      // There's room for 16 letters.
      .drawString(name().slice(0, 16), 104, y + 162)
      .setBgColor(0)
      // The arrow that says which way it goes in.
      .setColor(1)
      .fillPoly([92, y + 179, 116, y + 179, 104, y + 191])
      // The slot, with a light that's on once the cartridge is in place.
      .setColor(0)
      .fillRect(12, 226, 200, 241)
      .setColor(3)
      .fillRect(12, 228, 200, 228)
      .setColor(1)
      .fillRect(12, 229, 200, 241)
      .setColor(y == 34 ? 3 : 0)
      .fillCircle(190, 235, 3)
      .setClipRect(0, 0, 479, 319);
  }

  // The loading screen: the cartridge dropping into place, the game's name,
  // its save, its buttons and a tip. It's drawn here, because this scene is
  // gone before the game needs the memory. The shell only moves the atom and
  // the bar (app.p), so what's here stays up until the game's first frame.
  function card(): void {
    const g = cur!;
    const m = app.bm;
    // What a digit of the button map does.
    const a = [
      'A',
      'B',
      'SELECT',
      'START',
      'RIGHT',
      'LEFT',
      'UP',
      'DOWN',
      'MENU',
      'OFF',
    ];
    let w: string[] = [];
    let i = 0;
    // The name, as big as it fits on one line, or on two. There's no title in a
    // .nes file, so it's the file's name.
    h.clear().setFontMonofonto36();
    if (h.stringWidth(name()) > 256) h.setFontMonofonto28();
    if (h.stringWidth(name()) > 256) h.setFontMonofonto23();
    w = h.wrapString(name(), 256);
    h.setColor(3).setFontAlign(-1, 0);
    for (i = 0; i < w.length && i < 2; i++)
      h.drawString(w[i], 212, (w.length > 1 ? 43 : 56) + i * 25);
    // The save, if the cartridge keeps one.
    h.setColor(2)
      .setFontMonofonto16()
      .setFontAlign(-1, -1)
      .drawString(
        !g.r
          ? 'THIS GAME HAS NO SAVES'
          : fs.statSync(
                'HOLO/ATOMICNES/SAVES/' +
                  g.f.slice(0, g.f.lastIndexOf('.')) +
                  '.SAV',
              )
            ? 'YOUR SAVE IS ON THE SD CARD'
            : 'NO SAVE YET',
        212,
        82,
      )
      // The buttons this game has.
      .setColor(1)
      .drawRect(212, 113, 467, 241)
      .clearRect(221, 105, 294, 121)
      .setColor(3)
      .drawString('CONTROLS', 226, 105);
    w = [
      'LEFT WHEEL',
      a[+m[0]] + ' / ' + a[+m[1]],
      '  PRESS',
      a[+m[2]],
      '  HOLD',
      a[+m[3]],
      'RIGHT WHEEL',
      a[+m[4]] + ' / ' + a[+m[5]],
      'STATS',
      a[+m[6]],
      'ITEMS',
      a[+m[7]],
      'DATA',
      a[+m[8]],
    ];
    for (i = 0; i < 14; i += 2)
      h.setColor(2)
        .setFontAlign(-1, -1)
        .drawString(w[i], 226, 124 + i * 8)
        .setColor(3)
        .setFontAlign(1, -1)
        .drawString(w[i + 1], 455, 124 + i * 8);
    // The line across the top, the empty bar and the tip.
    h.setColor(1)
      .drawLine(12, 22, 467, 22)
      .drawRect(12, 270, 467, 289)
      .setColor(2)
      .drawString(size(g.n) + ' CARTRIDGE', 467, 3)
      .setFontAlign(-1, -1)
      .drawString('NOW LOADING', 12, 3)
      .setFontAlign(0, -1)
      .drawString(
        // Always the one that gets you past the title screen.
        'TIP: ' +
          (m.indexOf('3') < 0
            ? 'START IS IN THE GAME MENU.'
            : [
                'TURN THE LEFT WHEEL UP',
                'TURN THE LEFT WHEEL DOWN',
                'PRESS THE LEFT WHEEL',
                'HOLD THE LEFT WHEEL',
                'TURN THE RIGHT WHEEL LEFT',
                'TURN THE RIGHT WHEEL RIGHT',
                'PRESS STATS',
                'PRESS ITEMS',
                'PRESS DATA',
              ][m.indexOf('3')] + ' FOR START.'),
        240,
        298,
      );
    // In it goes, a little past its place and back. The first time sends the
    // whole screen, and after that only the cartridge's rows change.
    for (i = 0; i < 7; i++) {
      cart([-150, -70, -10, 24, 40, 38, 34][i]);
      if (i) {
        Pip.blitOptions.y1 = 28;
        Pip.blitOptions.y2 = 241;
      }
      Pip.blitScreen(h, Pip.blitOptions);
    }
    delete Pip.blitOptions.y1;
    delete Pip.blitOptions.y2;
  }

  // The list and the panel after a turn.
  function show(): void {
    dr = undefined;
    if (md) {
      rows();
      panel();
    }
  }

  // Either wheel moves. Only the left one has a press.
  function onKnob(dir: KnobDirection): void {
    if (!md) {
      // live() moves the bar there.
      if (dir) mi = (mi + (dir > 0 ? 1 : 3)) % 4;
      else if (mi > 2) app.quit();
      else if (mi) app.go(mi > 1 ? 'ABOUT' : 'SET');
      else {
        md = 1;
        scan();
        draw();
        head();
      }
    } else if (dir) {
      sel = E.clip(sel + dir, 0, ls.length);
      top = E.clip(top, Math.max(0, sel - 6), sel);
      cur = undefined;
      why = [];
      // Drawn after the clicks that are already waiting, so a fast spin
      // through a long list doesn't leave it catching up.
      if (!dr) dr = setTimeout(show, 0);
      // Read the header once the wheel has stopped, not on every click.
      if (tm) clearTimeout(tm);
      tm = setTimeout(head, 200);
    } else if (!sel) {
      // A turn onto BACK leaves a header read waiting. It would draw the
      // panel over the main menu.
      if (tm) clearTimeout(tm);
      tm = undefined;
      app.i = 0;
      md = 0;
      draw();
    } else {
      if (tm) {
        clearTimeout(tm);
        head();
      }
      // A file that failed its checks stays in the browser with its reason.
      if (cur) {
        if (dr) clearTimeout(dr);
        dr = undefined;
        app.i = sel;
        keys();
        card();
        app.go('GAME', cur);
      }
    }
  }

  function remove(): void {
    if (tm) clearTimeout(tm);
    if (dr) clearTimeout(dr);
    if (ai) clearInterval(ai);
    tm = dr = ai = undefined;
    Pip.removeListener('knob1', onKnob);
    Pip.removeListener('knob2', onKnob);
  }

  // The atom's three orbits for the shell: ellipses of 47 by 16 pixels
  // around 104, 132, turned 60 degrees from each other, as 32 points of x
  // and y each. Working them out here took a good part of a second.
  app.o = [
    'aLNlsmKvX6tdpVueWZZYjViEWHtZcltqXWNfXWJZZVZoVWtWbllxXXNjdWp3cnh7eIR4jXeWdZ5zpXGrbq9rsg==',
    'P5w/mD+UQpBGi0uGUYBYe2B2aHJwbnhrf2qFaYtpjmqRbZFwkXSOeIp9hYJ/iHiNcJJolmCaWJ1RnkufRZ9Cng==',
    'P21CakVpS2lRalhrYG5ocnB2eHt/gIWGiouOkJGUkZiRnI6ei5+Fn3+eeJ1wmmiWYJJYjVGIS4JGfUJ4P3Q/cA==',
  ].map((v: string): Uint8Array => E.toUint8Array(atob(v)));
  Pip.onExclusive('knob1', onKnob);
  Pip.onExclusive('knob2', onKnob);
  // Coming back from a game opens the browser on that game. The main menu
  // doesn't read the folder: with hundreds of games in it that takes a while.
  if (app.i) {
    md = 1;
    scan();
  }
  draw();
  if (md) tm = setTimeout(head, 0);

  return { remove: remove };
});
