(function (app: AtomicGBCApp): AtomicGBCScene {
  // Main menu and ROM browser. The shell drops this scene before a game
  // starts, so none of it is in memory while the emulator runs.

  // Cartridge types the native core runs, by header byte 0x147.
  const N: Record<number, string | undefined> = {
    0: 'ROM ONLY',
    1: 'MBC1',
    2: 'MBC1+RAM',
    3: 'MBC1+RAM+BATTERY',
    5: 'MBC2',
    6: 'MBC2+BATTERY',
    8: 'ROM+RAM',
    9: 'ROM+RAM+BATTERY',
    15: 'MBC3+TIMER+BATTERY',
    16: 'MBC3+TIMER+RAM+BATTERY',
    17: 'MBC3',
    18: 'MBC3+RAM',
    19: 'MBC3+RAM+BATTERY',
    25: 'MBC5',
    26: 'MBC5+RAM',
    27: 'MBC5+RAM+BATTERY',
    28: 'MBC5+RUMBLE',
    29: 'MBC5+RUMBLE+RAM',
    30: 'MBC5+RUMBLE+RAM+BATTERY',
  };
  // 0 is the main menu, 1 is the browser.
  let md = 0;
  // Main menu row, and the top of the bar that marks it, which glides there.
  let mi = 0;
  let by = 104;
  // The main menu's animation, and how far the console is in switching on.
  let ai: number | undefined;
  let fr = 0;
  // .gbc file names in ROMS/GBC, and the sizes in bytes of the ones len() has seen.
  let ls: string[] = [];
  let zs: Array<number | undefined> = [];
  // Browser row (0 is BACK, then the files) and the first row on screen.
  let sel = 0;
  let top = 0;
  // Set when the SD card couldn't be read.
  let bad = 0;
  // The selected file once its header checks out, or the reason it doesn't,
  // wrapped for the panel.
  let cur: AtomicGBCRom | undefined;
  let why: string[] = [];
  // Timeout that reads the selected file's header after the wheel stops.
  let tm: number | undefined;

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

  // True for the name of a .gbc file.
  function mine(f: string): boolean {
    return f.slice(f.lastIndexOf('.')).toLowerCase() == '.gbc';
  }

  // Games used to go straight into ROMS, with their button maps next to them.
  // Any that are still there are moved to ROMS/GBC and ROMS/SETTINGS/GBC. A map
  // goes before its game, so a move that's cut short is finished the next time.
  // One whose name is taken stays where it is.
  function move(): void {
    const d = fs.readdir('ROMS');
    const g = d.filter(mine);
    const b = d.filter((f: string): boolean => f.slice(-5) == '.json');
    let i = 0;
    // Set once the message is up.
    let k = 0;
    let n = '';
    for (i = 0; i < g.length; i++)
      try {
        n = g[i].slice(0, g[i].lastIndexOf('.')) + '.json';
        if (b.indexOf(n) >= 0 && !fs.statSync('ROMS/SETTINGS/GBC/' + n))
          fs.rename('ROMS/' + n, 'ROMS/SETTINGS/GBC/' + n);
        if (!fs.statSync('ROMS/GBC/' + g[i])) {
          if (!k) {
            // Nothing else is sent to the display until this is done.
            k = 1;
            h.clear()
              .setColor(3)
              .setFontMonofonto23()
              .setFontAlign(0, 0)
              .drawString('MOVING YOUR GAMES TO ROMS/GBC/', 240, 140)
              .setColor(2)
              .setFontMonofonto16()
              .drawString('KEEP THE POWER ON.', 240, 170);
            Pip.blitScreen(h, Pip.blitOptions);
          }
          fs.rename('ROMS/' + g[i], 'ROMS/GBC/' + g[i]);
        }
      } catch (e) {
        print('ATOMIC GBC MOVE: ' + e);
      }
  }

  // Lists the .gbc files. Makes the folders that are missing.
  // It only takes the names: a size means finding the file in the folder again,
  // and for hundreds of them that takes a while.
  function scan(): void {
    ls = [];
    zs = [];
    bad = 0;
    try {
      mk('HOLO');
      mk('HOLO/ATOMICGBC');
      mk('ROMS');
      mk('ROMS/GBC');
      mk('HOLO/ATOMICGBC/SAVES');
      mk('ROMS/SETTINGS');
      mk('ROMS/SETTINGS/GBC');
      move();
      ls = fs.readdir('ROMS/GBC').filter(mine).sort();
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
      s = fs.statSync('ROMS/GBC/' + ls[i]);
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
          'COPY YOUR .GBC FILES TO THIS FOLDER ON THE SD CARD:',
          16,
          230,
        )
        .drawString('ROMS/GBC/', 16, 250)
        .drawString('THEN OPEN THIS SCREEN AGAIN.', 16, 270);
    else if (cur)
      h.setColor(3)
        .drawString('TITLE  ' + cur.t, 16, 210)
        .drawString('TYPE   ' + N[cur.c], 16, 230)
        .drawString('ROM    ' + size(cur.n), 16, 250)
        .drawString('RAM    ' + (cur.r ? size(cur.r) : 'NONE'), 16, 270);
    else if (why.length) {
      h.setColor(3).drawString("I CAN'T PLAY THIS FILE.", 16, 210).setColor(2);
      for (i = 0; i < why.length && i < 3; i++)
        h.drawString(why[i], 16, 230 + i * 20);
    }
  }

  // Reads the first 0x150 bytes of the selected file and checks them the same
  // way the native core will. Only the header is read, never the whole ROM.
  function head(): void {
    const n = sel ? len(sel - 1) : 0;
    let f: EspruinoFile | undefined;
    let s!: string;
    let m = '';
    let t = '';
    let id = '';
    let i = 0;
    let c = 0;
    let x = 0;
    tm = undefined;
    cur = undefined;
    why = [];
    if (!sel) return panel();
    if (!n) m = "THERE'S NOTHING IN IT THAT I CAN READ.";
    else if (n < 336) m = "IT'S TOO SHORT TO HOLD A CARTRIDGE HEADER.";
    else {
      try {
        f = E.openFile('ROMS/GBC/' + ls[sel - 1], 'r');
        s = f.read(336) as string;
        f.close();
      } catch (e) {
        if (f) f.close();
        s = '';
      }
      if (!s || s.length != 336) m = "I COULDN'T READ IT FROM THE SD CARD.";
    }
    if (!m) {
      // Header checksum over 0x134 to 0x14C, kept at 0x14D.
      for (i = 308; i < 333; i++) x = (x - s.charCodeAt(i) - 1) & 255;
      // Title, up to 16 printable characters. The id keeps letters and digits.
      for (i = 308; i < 324; i++) {
        c = s.charCodeAt(i);
        if (c < 32 || c > 126) break;
        t += s.charAt(i);
        if ((c > 47 && c < 58) || (c > 64 && c < 91) || (c > 96 && c < 123))
          id += s.charAt(i);
      }
      // Cartridge type, then the ROM size code.
      c = s.charCodeAt(327);
      i = s.charCodeAt(328);
      if (x != s.charCodeAt(333))
        m = "THE HEADER CHECKSUM IS WRONG. IT'S DAMAGED OR NOT A GAME.";
      // Bit 7 of 0x143 is what makes it a color game.
      else if (s.charCodeAt(323) < 128) m = "IT ISN'T A GAME BOY COLOR GAME.";
      else if (!N[c])
        m = 'CARTRIDGE TYPE 0x' + c.toString(16) + " ISN'T SUPPORTED.";
      else if (i > 8) m = 'ROM SIZE CODE 0x' + i.toString(16) + " ISN'T VALID.";
      else if (n != 32768 << i)
        m =
          'THE HEADER SAYS ' +
          (32768 << i) +
          ' BYTES BUT THE FILE HAS ' +
          n +
          '.';
      else {
        // Cart RAM: MBC2 has 512 bytes built in, the rest go by code 0x149.
        i = s.charCodeAt(329);
        x = 0;
        if (c == 5 || c == 6) x = 512;
        else if (N[c]!.indexOf('RAM') > 0) {
          x = [0, 2048, 8192, 32768, 131072, 65536][i] || 0;
          if (!x) m = 'RAM SIZE CODE 0x' + i.toString(16) + " ISN'T SUPPORTED.";
        }
      }
    }
    if (m) why = h.setFontMonofonto16().wrapString(m, 448);
    else
      cur = {
        f: ls[sel - 1],
        n: n,
        // A color game's title is 11 characters, then a code for its maker.
        t: t.length > 14 ? t.slice(0, 11) : t,
        c: c,
        r: x,
        // Title plus the global checksum (0x14E, 0x14F) as four hex digits.
        s:
          (id || 'GAME').toUpperCase() +
          '_' +
          (65536 + (s.charCodeAt(334) << 8) + s.charCodeAt(335))
            .toString(16)
            .slice(1)
            .toUpperCase(),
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

  // The console on the main menu, lit from the top left like the cartridge on
  // the loading screen. Its screen is where the shell draws the atom.
  function unit(): void {
    let i = 0;
    slab(25, 13, 193, 287, 14, 1);
    slab(20, 8, 188, 283, 14, 3);
    slab(22, 10, 188, 283, 13, 2);
    // The grooves along the top.
    h.setColor(1)
      .fillRect(22, 24, 188, 25)
      .fillRect(38, 10, 39, 24)
      .fillRect(169, 10, 170, 24);
    // The glass, the screen set into it, and the power light.
    slab(34, 38, 176, 206, 9, 3);
    slab(32, 36, 174, 204, 9, 1);
    h.setColor(2)
      .fillRect(46, 74, 163, 191)
      .setColor(0)
      .fillRect(46, 74, 161, 189)
      .setColor(3)
      .fillCircle(39, 120, 3)
      .setBgColor(1)
      .setFontMonofonto18()
      .setFontAlign(0, 0)
      .drawString('ATOMIC GBC', 104, 57);
    // The D-pad, A and B, with what's under them in the shade.
    for (i = 2; i >= 0; i -= 2)
      h.setColor(i ? 1 : 0)
        .fillRect(47 + i, 214 + i, 62 + i, 258 + i)
        .fillRect(33 + i, 228 + i, 77 + i, 243 + i)
        .fillCircle(125 + i, 242 + i, 12)
        .fillCircle(158 + i, 226 + i, 12);
    h.setBgColor(0)
      .setColor(3)
      .setFontMonofonto16()
      .drawString('B', 126, 244)
      .drawString('A', 159, 228)
      .setColor(1);
    // SELECT, START and the speaker.
    for (i = 0; i < 2; i++)
      h.fillRect(80 + i * 26, 265, 96 + i * 26, 271)
        .fillCircle(80 + i * 26, 268, 3)
        .fillCircle(96 + i * 26, 268, 3);
    for (i = 0; i < 8; i++)
      h.drawLine(
        142 + (i >> 1) * 9 + (i & 1),
        276,
        150 + (i >> 1) * 9 + (i & 1),
        258,
      );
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

  // One frame of the main menu: the console's screen comes on with a flash that
  // dies away and leaves the atom, and the bar goes half of the way to its row.
  function live(): void {
    const y = 104 + mi * 34;
    const r = [1, 4, 24, 57, 57, 57, 57][fr];
    if (fr < 7) {
      h.setColor([3, 3, 3, 3, 2, 1, 0][fr]).fillRect(47, 132 - r, 160, 132 + r);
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
        .drawString('ATOMIC GBC', 215, 21)
        .setColor(3)
        .drawString('ATOMIC GBC', 212, 18)
        .setColor(2)
        .setFontMonofonto16()
        .drawString('GAME BOY COLOR ON YOUR WRIST', 212, 76);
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
  // a map in its own file in ROMS/SETTINGS/GBC takes their place: nine digits,
  // and one of them has to open the menu. Anything else is the same as no file.
  function keys(): void {
    const p =
      'ROMS/SETTINGS/GBC/' + cur!.f.slice(0, cur!.f.lastIndexOf('.')) + '.json';
    let b!: AtomicGBCButtons;
    app.bm = '670354128';
    try {
      if (fs.statSync(p)) {
        b = JSON.parse(fs.readFileSync(p)) as AtomicGBCButtons;
        if (
          /^\d\d\d\d\d\d\d\d\d$/.test(b.buttons) &&
          b.buttons.indexOf('8') >= 0
        )
          app.bm = b.buttons;
      }
    } catch (e) {
      print('ATOMIC GBC BUTTONS: ' + e);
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
        .toUpperCase() || cur!.t
    );
  }

  // The cartridge on the loading screen with its top edge at row y, which is
  // above the screen while it drops in, and the slot it drops into. The light
  // comes from the top left.
  function cart(y: number): void {
    // The label has room for 16 letters, which a title from the header fits.
    const n = cur!.t && name().length > 16 ? cur!.t : name();
    let i = 0;
    h.setClipRect(12, 28, 200, 241)
      .clearRect(12, 28, 200, 241)
      // The side that's in the shade, then the face and its lit edges.
      .setColor(1)
      .fillPoly([170, y, 190, y + 20, 190, y + 206, 28, y + 206])
      .setColor(2)
      .fillPoly([22, y, 170, y, 184, y + 14, 184, y + 206, 22, y + 206])
      .setColor(3)
      .drawLine(22, y, 170, y)
      .drawLine(170, y, 184, y + 14)
      .fillRect(22, y, 23, y + 206);
    // The grip.
    for (i = 8; i < 36; i += 5)
      h.setColor(1)
        .fillRect(30, y + i, 176, y + i + 1)
        .setColor(3)
        .fillRect(30, y + i + 2, 176, y + i + 2);
    h.setColor(2)
      .fillRect(49, y + 6, 157, y + 37)
      .setColor(1)
      .setBgColor(1)
      .fillRect(62, y + 8, 144, y + 35)
      .fillCircle(62, y + 21, 13)
      .fillCircle(144, y + 21, 13)
      .setColor(3)
      .setFontMonofonto18()
      .setFontAlign(0, 0)
      .drawString('ATOMIC GBC', 104, y + 23)
      // The label, set into the face, with room for the atom.
      .setColor(1)
      .fillRect(36, y + 44, 171, y + 173)
      .setColor(3)
      .fillRect(38, y + 46, 171, y + 173)
      .setColor(0)
      .fillRect(38, y + 46, 169, y + 171)
      .setColor(2)
      .setBgColor(2)
      .fillRect(38, y + 151, 169, y + 171)
      .setColor(0)
      .setFontMonofonto16()
      .drawString(n.slice(0, 16), 104, y + 162)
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
    // The name, as big as it fits on one line, or on two. Not every game has
    // a title in its header, and the file's name is what was picked.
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
        !g.r || N[g.c]!.indexOf('BATTERY') < 0
          ? 'THIS GAME HAS NO SAVES'
          : fs.statSync('HOLO/ATOMICGBC/SAVES/' + g.s + '.SAV')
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
        'TIP: ' +
          [
            'SAVE INSIDE THE GAME. THE SD CARD GETS IT BY ITSELF.',
            'EVERY GAME CAN HAVE ITS OWN BUTTONS. SEE SETTINGS.',
            'THE GAME MENU HAS SETTINGS, SAVE GAME AND EXIT.',
            "THE PIP-BOY WON'T SLEEP IN A GAME. EXIT WHEN DONE.",
            'POWER EXITS. YOUR IN-GAME SAVE IS WRITTEN FIRST.',
          ][Math.randInt(5)],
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
      rows();
      panel();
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
        app.i = sel;
        keys();
        card();
        app.go('GAME', cur);
      }
    }
  }

  function remove(): void {
    if (tm) clearTimeout(tm);
    if (ai) clearInterval(ai);
    tm = ai = undefined;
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
