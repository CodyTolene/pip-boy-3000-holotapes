// The first half of the menus: their words and how they look and work. It is read
// in when a menu opens and let go on the bottle screen, so each thing here is a
// value that is set, not a declaration.
T = {
  // The menus: their rows, and a line under the chosen one.
  TITLES: [
    'PIP-TWIST',
    'MENU',
    '',
    'BOTTLE UPGRADES',
    'SAVE AND LOAD',
    'VOLUME',
  ],
  // The first row is named by the mode, and the third buys the next drink, so
  // their words are found as they are drawn.
  MENU: [
    '',
    'BOTTLE UPGRADES',
    '',
    'SOUND',
    'SAVE / LOAD GAME',
    'MAIN MENU',
    'EXIT GAME',
    'BACK',
  ],
  MENU_ABOUT: [
    'FLAVORS THAT TWIST CAPS OFF FOR YOU',
    'ONE-TIME BOOSTS, WITH WASTELAND CHARM',
    '',
    'SOUND ON OR OFF, AND HOW LOUD',
    'SAVE, LOAD OR START OVER',
    'BACK TO THE TITLE SCREEN',
    'LEAVE. ONLY WHAT YOU SAVED IS KEPT',
    'BACK TO THE CAP',
  ],
  // The screen each of those rows opens (0 for the rows that open none),
  // and the row each screen goes back to.
  OPENS: [2, 3, 0, 5, 4, 0, 0, 0],
  FROM: [0, 0, 0, 1, 4, 3],
  SAVEM: ['SAVE GAME', 'LOAD GAME', 'NEW GAME', 'BACK'],
  SAVE_ABOUT: [
    'KEEP YOUR STASH AS IT IS NOW',
    'GO BACK TO YOUR SAVED GAME',
    'START OVER. YOUR SAVED GAME STAYS',
    'BACK TO THE MENU',
  ],
  SOUND_ABOUT: [
    'PRESS TO TURN THE SOUND ON OR OFF',
    'HOW LOUD THE FIZZ POP IS',
    'HOW LOUD THE KNOB AND BUTTON ARE',
    'HEAR A BOTTLE CAP POP',
    'BACK TO THE MENU',
  ],
};

calc = function (): void {
  let i = 0;
  let n = 0;
  let best = 0;
  let add = 0;
  for (i = 0; i < owned.length; i++) add += owned[i] * MODE.ADDS[i];
  // The second drink pays double, the third triple, and so on.
  const each = (1 + add) * (drink + 1) * bonus();
  hand = Math.floor(each * (up[0] ? 2 : 1));
  auto = Math.floor(each * boost());
  // Only the twisters set the speed, not the upgrades menu: each better
  // flavor is a clear step up, and each extra twister adds a little.
  for (i = 0; i < owned.length; i++) {
    n += owned[i];
    if (owned[i]) best = i;
  }
  pace = n ? Math.min(3, 0.65 + 0.35 * best + 0.04 * (n - 1)) : 0;
};

cost = function (i: number): number {
  return Math.ceil(MODE.BASE[i] * Math.pow(MODE.GROW, owned[i]));
};

// The star-cap scam adds a quarter to everything you earn.
bonus = function (): number {
  return up[5] ? 1.25 : 1;
};

// What the upgrades do for the twisters' pops.
boost = function (): number {
  return (up[2] ? 1.5 : 1) * (up[3] ? 2 : 1);
};

// How many rows the list on screen has.
rows = function (): number {
  if (phase === 6) return 4;
  if (phase > 6) return 3;
  if (phase === 1) return T.MENU.length;
  if (phase === 4) return T.SAVEM.length;
  if (phase === 5) return T.SOUND_ABOUT.length;
  // The flavors, or the upgrades, and BACK.
  return (phase === 2 ? owned.length : up.length) + 1;
};

// A flavor's twisters stay locked until you have bought that drink's cap.
locked = function (i: number): boolean {
  return i > drink && i < owned.length;
};

rowName = function (i: number): string {
  // The main menu's words are the same as in the other menus.
  if (phase === 6) {
    if (!i) return 'PLAY';
    return i === 1 ? T.SAVEM[1] : T.MENU[i === 2 ? 3 : 6];
  }
  if (phase > 6) {
    return i < 2 ? (phase === 8 ? 'LOAD ' : '') + C.NAMES[i] : 'BACK';
  }
  if (phase === 1) {
    if (i !== 2) return i ? T.MENU[i] : MODE.TWIST;
    return drink < TOP
      ? 'BUY ' + MODE.HELP[drink + 1]
      : 'ALL EIGHT DRINKS BOUGHT';
  }
  if (phase === 4) return T.SAVEM[i];
  if (phase === 5) {
    if (i === 0) return 'SOUND: ' + (on ? 'ON' : 'OFF');
    if (i === 1 || i === 2) {
      const v = i === 1 ? level : clicks;
      return (
        (i === 1 ? 'FIZZ' : 'UI') +
        ' VOLUME: ' +
        (setting && sel === i ? '< ' + v + ' >' : v)
      );
    }
    if (i === 3) return preview > 0 ? 'PREVIEW: PLAYING' : 'PREVIEW: PLAY';
    return 'BACK';
  }
  if (i === rows() - 1) return 'BACK';
  return phase === 2 ? MODE.HELP[i] : MODE.UP[i];
};

// 3 can be picked or bought, 2 is already bought, 1 costs too much.
lvl = function (i: number): number {
  if (phase === 6) return i === 1 && !kept ? 2 : 3;
  // A mode with nothing saved cannot be loaded.
  if (phase === 8) return i < 2 && !(kept & (i + 1)) ? 2 : 3;
  if (phase === 1 && i === 2) {
    if (drink === TOP) return 2;
    return caps >= MODE.PRICE[drink + 1] ? 3 : 1;
  }
  if (phase !== 2 && phase !== 3) return 3;
  if (i === rows() - 1) return 3;
  if (phase === 2) return !locked(i) && caps >= cost(i) ? 3 : 1;
  if (up[i]) return 2;
  return caps >= MODE.UPCOST[i] ? 3 : 1;
};

// The two lines under the list: k 0 is the first, 1 the second.
about = function (i: number, k: number): string {
  const M = MODE;
  if (phase === 1) {
    if (i !== 2) return k ? '' : T.MENU_ABOUT[i];
    if (drink === TOP) return k ? '' : 'NOTHING LEFT TO BUY';
    return k
      ? 'ONE MORE TURN TO OPEN EACH CAP'
      : 'EVERY CAP PAYS X' + (drink + 2);
  }
  if (phase === 4) return k ? '' : T.SAVE_ABOUT[i];
  if (phase === 5) {
    if (setting) return k ? 'PRESS TO FINISH' : 'TURN THE LEFT KNOB TO ADJUST';
    if (!k) return T.SOUND_ABOUT[i];
    return i === 1 || i === 2 ? 'PRESS, THEN TURN THE LEFT KNOB' : '';
  }
  if (i === rows() - 1) return k ? '' : 'BACK TO THE MENU';
  if (phase === 3) return k ? M.UPB[i] : M.UPA[i];
  if (locked(i)) return k ? 'BUY THE ' + M.HELP[i] + ' CAP FIRST' : 'LOCKED';
  if (!k) return M.HELPA[i];
  const n = Math.floor(M.ADDS[i] * (drink + 1) * bonus() * boost());
  return '+' + fmt(n) + (n > 1 ? ' CAPS' : ' CAP') + ' A POP EACH';
};

// The volume's fifteen bars, rising to the right, at the end of its row.
drawMeter = function (y: number, chosen: boolean, v: number): void {
  let i = 0;
  let x = 0;
  for (i = 0; i < 15; i++) {
    x = 280 + i * 10;
    h.setColor(i < v ? 3 : chosen ? 2 : 1);
    // Over the chosen row's dim lines an empty bar is just its foot.
    h.fillRect(x, chosen && i >= v ? y + 20 : y + 18 - i, x + 6, y + 21);
  }
};

// Every menu is one list, laid out and highlighted like the Pip-Boy's own
// settings menus; the main menu's and the mode choices are narrow and centred
// under the logo. A row
// you cannot buy yet, or already own, is a step dimmer but still easy to
// read. The chosen row's name is always bright.
drawList = function (from?: number): void {
  // With a row to come from, only the bar has moved: that row, the chosen one
  // and the words under the list are all that is drawn again.
  const part = from !== undefined;
  const f = phase >= 6;
  // The in-game menu has a title over its first three rows, so its rows sit a
  // little closer to make room.
  const m = phase === 1;
  const gap = m ? 21 : C.ROW;
  // The mode names are longer than the main menu's words.
  const x = phase === 6 ? 130 : f ? 100 : 25;
  let i = 0;
  let y = 0;
  let c = 0;
  let t = '';
  if (!part) h.clearRect(24, f ? 196 : 50, 450, 319);
  h.setFontMonofonto16();
  if (m && !part) {
    h.setColor(3).setFontAlign(-1, -1).drawString('FIZZ OPTIONS', 40, 55);
    h.drawLine(40, 71, 136, 71);
  }
  const top = f ? 198 : m ? 74 : 52;
  if (part) {
    y = top + from! * gap;
    h.clearRect(24, y, 450, y + gap - 1);
    y = top + sel * gap;
    h.clearRect(24, y, 450, y + gap - 1);
  }
  for (i = 0; i < rows(); i++) {
    // The row above each cleared one is written over again too, as a "/" hangs
    // a pixel below its row.
    if (part && i !== from && i !== sel && i !== from! - 1 && i !== sel - 1) {
      continue;
    }
    y = top + i * gap;
    c = lvl(i) === 3 ? 3 : 2;
    // Blinks after buying.
    if (i === sel && !(flash & 1)) {
      Pip.shadeBox(x, y, f ? 480 - x : 450, y + gap - 1);
    }
    if (phase === 5 && (i === 1 || i === 2)) {
      drawMeter(y, i === sel, i === 1 ? level : clicks);
    }
    h.setColor(i === sel ? 3 : c)
      .setFontAlign(f ? 0 : -1, -1)
      .drawString(rowName(i), f ? 240 : m && i < 3 ? 64 : 40, y + 3);
    h.setColor(c).setFontAlign(1, -1);
    t = '';
    if (i < owned.length && phase === 2) {
      h.drawString('x' + owned[i], 330, y + 3);
      t = locked(i) ? 'LOCKED' : fmt(cost(i));
    } else if (i < up.length && phase === 3) {
      t = up[i] ? 'OWNED' : fmt(MODE.UPCOST[i]);
    } else if (phase === 1) {
      if (i === 2 && drink < TOP) t = fmt(MODE.PRICE[drink + 1]);
      if (i === 3) t = on ? 'VOL ' + level : 'OFF';
    }
    if (t) h.drawString(t, 443, y + 3);
  }
  h.setColor(2).setFontAlign(0, 0);
  if (f) {
    // Nothing under these rows, unless the caps could not be put in color.
    if (problem && !part) {
      h.setFontMonofonto14().drawString('NO COLOR: ' + problem, 240, 304);
    }
  } else {
    if (part) h.clearRect(24, 276, 450, 319);
    // The dim text under a list is in small letters of its own, 4 pixels shorter
    // than the rows', with capitals only. They are 7 by 12, 2 bits a pixel.
    // They stay in memory with the menu, so the card is not read at each turn.
    try {
      face = face || (fs.readFileSync(C.FONT) as string);
      (h as PipTwistGraphics).setFontCustom(face, 32, 7, 12 | (2 << 16));
    } catch (e) {
      h.setFontMonofonto14();
    }
    h.drawString(msgT > 0 ? msg : about(sel, 0), 240, 286).drawString(
      msgT > 0 ? msg2 : about(sel, 1),
      240,
      303,
    );
  }
  if (phase === 1 && !part) {
    h.setFontAlign(-1, 0)
      .drawString('YOUR POP ' + fmt(hand), 40, 266)
      .setFontAlign(1, 0)
      .drawString(
        'TWISTERS ' +
          fmt(Math.round((auto * 60 * pace) / need())) +
          ' A MINUTE',
        443,
        266,
      );
  }
  // Back to a built-in font.
  h.setFontMonofonto16();
  dirty = false;
};

// Draws a menu that has just opened. Only the main menu has its list drawn at
// once; the others get theirs on the next frame.
openMenu = function (): void {
  if (phase < 6) {
    drawFrame();
    return;
  }
  // The main menu: the logo over its rows, or just the name without it.
  if (!logo()) {
    h.setColor(3)
      .setFontMonofonto36()
      .setFontAlign(0, 0)
      .drawString('PIP-TWIST', 240, 98);
  }
  drawList();
};

// A menu's share of each frame.
tickMenu = function (dt: number): void {
  let i = 0;
  let mask = 0;
  if (msgT > 0) {
    msgT -= dt;
    if (msgT <= 0) {
      arm = false;
      dirty = true;
    }
  }
  if (flash) {
    flash--;
    dirty = true;
  }
  if (phase === 2 || phase === 3) {
    for (i = 0; i < rows() - 1; i++) {
      if (lvl(i) === 3) mask |= 1 << i;
    }
    if (mask !== affordable) {
      affordable = mask;
      dirty = true;
    }
  }
  if (dirty) drawList();
  else if (moved >= 0) drawList(moved);
  moved = -1;
};

// In a list, a twist moves the bar, a press picks the row, and holding goes back
// one step.
menuKnob = function (dir: KnobDirection, long?: boolean): void {
  const n = sel + dir;
  if (setting) {
    // The knob is setting the volume until it is pressed.
    if (dir) {
      const d = dir > 0 ? 1 : -1;
      if (sel === 1) {
        level = Math.max(0, Math.min(15, level + d));
      } else {
        clicks = Math.max(0, Math.min(15, clicks + d));
        // The click is heard right away at the new volume.
      }
      ui('SCROLL');
    } else {
      setting = false;
      ui('SELECT');
      // Saved once, when you are done: writing the card at every notch stalls.
      keepVolume();
      dirty = true;
      return;
    }
    if (moved < 0) moved = sel;
  } else if (dir) {
    if (n < 0 || n >= rows()) return;
    if (moved < 0) moved = sel;
    sel = n;
    arm = false;
    msgT = 0;
    ui('SCROLL');
  } else if (long) {
    back();
  } else {
    act();
  }
};
