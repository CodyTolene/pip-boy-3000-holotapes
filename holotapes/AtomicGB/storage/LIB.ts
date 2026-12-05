(function (app: AtomicGBApp): AtomicGBScene {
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
  };
  // 0 is the main menu, 1 is the browser.
  let md = 0;
  // Main menu row.
  let mi = 0;
  // .gb file names in ROMS and their sizes in bytes.
  let ls: string[] = [];
  let zs: number[] = [];
  // Browser row (0 is BACK, then the files) and the first row on screen.
  let sel = 0;
  let top = 0;
  // Set when the SD card couldn't be read.
  let bad = 0;
  // The selected file once its header checks out, or the reason it doesn't,
  // wrapped for the panel.
  let cur: AtomicGBRom | undefined;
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

  // Lists the .gb files. Makes the ROMS and SAVES folders if they're missing.
  function scan(): void {
    let d!: string[];
    let s: { size: number; dir: boolean } | undefined;
    let i = 0;
    ls = [];
    zs = [];
    bad = 0;
    try {
      mk('HOLO');
      mk('HOLO/ATOMICGB');
      mk('HOLO/ATOMICGB/ROMS');
      mk('HOLO/ATOMICGB/SAVES');
      d = fs.readdir('HOLO/ATOMICGB/ROMS').sort();
      for (i = 0; i < d.length; i++)
        if (d[i].slice(d[i].length - 3).toLowerCase() == '.gb') {
          s = fs.statSync('HOLO/ATOMICGB/ROMS/' + d[i]);
          if (s && !s.dir) {
            ls.push(d[i]);
            zs.push(s.size);
          }
        }
    } catch (e) {
      bad = 1;
    }
    sel = E.clip(app.i, 0, ls.length);
    top = E.clip(sel - 3, 0, Math.max(0, ls.length - 6));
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
          'COPY YOUR .GB FILES TO THIS FOLDER ON THE SD CARD:',
          16,
          230,
        )
        .drawString('HOLO/ATOMICGB/ROMS/', 16, 250)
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
    const n = zs[sel - 1];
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
    if (n < 336) m = "IT'S TOO SHORT TO HOLD A GAME BOY HEADER.";
    else {
      try {
        f = E.openFile('HOLO/ATOMICGB/ROMS/' + ls[sel - 1], 'r');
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
        m = "THE HEADER CHECKSUM IS WRONG. IT'S DAMAGED OR NOT A GAME BOY ROM.";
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
          x = [0, 2048, 8192, 32768, 131072][i] || 0;
          if (!x) m = 'RAM SIZE CODE 0x' + i.toString(16) + " ISN'T SUPPORTED.";
        }
      }
    }
    if (m) why = h.setFontMonofonto16().wrapString(m, 448);
    else
      cur = {
        f: ls[sel - 1],
        n: n,
        t: t,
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
        h.setFontAlign(1, -1).drawString(size(zs[i - 1]), 467, 42 + r * 22);
    }
  }

  function draw(): void {
    let i = 0;
    h.clear().setColor(3).setFontAlign(0, -1);
    if (md) {
      h.setFontMonofonto23().drawString('SELECT A GAME', 240, 8);
      rows();
      panel();
    } else {
      h.setFontMonofonto36()
        .drawString('ATOMIC GB', 240, 50)
        .setFontMonofonto23();
      for (i = 0; i < 4; i++)
        h.setColor(i == mi ? 3 : 2).drawString(
          (i == mi ? '> ' : '  ') +
            ['PLAY GAME', 'SETTINGS', 'ABOUT', 'EXIT'][i] +
            '  ',
          240,
          120 + i * 36,
        );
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

  // Either wheel moves. Only the left one has a press.
  function onKnob(dir: KnobDirection): void {
    if (!md) {
      if (dir) {
        mi = (mi + (dir > 0 ? 1 : 3)) % 4;
        draw();
      } else if (mi > 2) app.quit();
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
        app.go('GAME', cur);
      }
    }
  }

  function remove(): void {
    if (tm) clearTimeout(tm);
    tm = undefined;
    Pip.removeListener('knob1', onKnob);
    Pip.removeListener('knob2', onKnob);
  }

  Pip.onExclusive('knob1', onKnob);
  Pip.onExclusive('knob2', onKnob);
  // Coming back from a game opens the browser on that game.
  if (app.i) {
    md = 1;
    scan();
  }
  draw();
  if (md) tm = setTimeout(head, 0);

  return { remove: remove };
});
