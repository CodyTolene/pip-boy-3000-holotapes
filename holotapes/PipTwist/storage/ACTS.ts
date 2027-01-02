// The second half of the menus: what picking a row does.
// Saves the game to the card. False if the card would not take it.
store = function (): boolean {
  const o: number[] = [];
  let i = 0;
  let u = 0;
  for (i = 0; i < owned.length; i++) {
    o.push(owned[i]);
    u |= up[i] << i;
  }
  try {
    const s: PipTwistSave = {
      c: Math.floor(caps),
      o: o,
      u: u,
      d: drink,
    };
    return fs.writeFileSync(C.SAVES[kind], JSON.stringify(s)) !== false;
  } catch (e) {
    // A full or locked card only loses the save; it never stops the game.
    return false;
  }
};

// A mode's saved game from the card, if there is a good one.
read = function (k: number): PipTwistSave | undefined {
  try {
    if (fs.statSync(C.SAVES[k])) {
      const s = JSON.parse(fs.readFileSync(C.SAVES[k])) as PipTwistSave;
      if (s.o) {
        // Saved when there were six drinks, Quantum the sixth: the two new ones
        // go in before it.
        if (s.o.length === 6) {
          s.o.splice(5, 0, 0, 0);
          if (s.d === 5) s.d = TOP;
        }
        return s;
      }
    }
  } catch (e) {
    // Corrupt save: as if there were none.
  }
  return undefined;
};

// Makes a saved stash the one in play.
apply = function (s: PipTwistSave): void {
  let i = 0;
  caps = s.c >= 0 ? s.c : 0;
  // 1.1.0 kept caps still to be popped apart from the rest.
  if (s.b! > 0) caps += s.b!;
  for (i = 0; i < owned.length; i++) {
    owned[i] = s.o[i] >= 0 && s.o[i] < 60000 ? s.o[i] : 0;
    up[i] = (s.u >> i) & 1;
  }
  drink = 0;
  if (s.d! >= 0 && s.d! <= TOP) {
    drink = s.d!;
  } else {
    // Saved before drinks were bought: keep the ones already open.
    // (1.0 opened them at these totals.)
    const at = [500, 5000, 40000, 300000, 2500000];
    while (drink < 5 && s.e! >= at[drink]) drink++;
    if (drink === 5) drink = TOP;
  }
};

keepVolume = function (): void {
  try {
    fs.writeFileSync(
      C.VOLUME,
      (on ? '1' : '0') + level.toString(16) + clicks.toString(16),
    );
  } catch (e) {
    // A full or locked card only forgets the setting.
  }
};

say = function (m: string, secs: number, more?: string): void {
  msg = m;
  msg2 = more || '';
  msgT = secs;
  dirty = true;
};

// The next drink goes on the bottle only when you buy it.
buyDrink = function (): void {
  if (drink === TOP) {
    say('YOU HAVE ALL EIGHT DRINKS', 1.2);
    return;
  }
  if (caps < MODE.PRICE[drink + 1]) {
    say('NOT ENOUGH CAPS', 1.2);
    return;
  }
  caps -= MODE.PRICE[drink + 1];
  drink++;
  changed = true;
  // A fresh cap for the new drink.
  upright();
  calc();
  shown = fmt(caps);
  go(0, 0);
  setNote('NEW DRINK!', MODE.HELP[drink], 6);
};

// A buy in the auto twisters (phase 2) or the upgrades (phase 3) list.
buy = function (): void {
  if (phase === 2 && locked(sel)) {
    say(about(sel, 0), 2.5, about(sel, 1));
    return;
  }
  const c = phase === 2 ? cost(sel) : MODE.UPCOST[sel];
  if (phase === 3 && up[sel]) {
    say('YOU ALREADY HAVE THIS ONE', 1.2);
    return;
  }
  if (caps < c) {
    say('NOT ENOUGH CAPS', 1.2);
    return;
  }
  caps -= c;
  changed = true;
  if (phase === 2) {
    owned[sel]++;
  } else {
    up[sel] = 1;
  }
  calc();
  flash = 6;
  dirty = true;
};

// The main menu's logo. It is read and drawn 16 rows at a time, so it never
// needs much memory. False if the file is not there.
logo = function (): boolean {
  try {
    const f = E.openFile(C.LOGO, 'r');
    const head = f.read(4) as string;
    // The file's own header, made 16 rows tall, goes in front of each piece.
    const piece = head.charAt(0) + '\x10' + head.substr(2);
    const size = head.charCodeAt(0);
    // At 4 pixels a byte, 16 rows are 4 bytes for each pixel of the width.
    let s = f.read(size * 4);
    // A picture's four shades run from black up to the colour in use.
    h.setColor(3);
    for (let y = 10; s; y += 16) {
      h.drawImage(piece + s, 240 - size / 2, y);
      s = f.read(size * 4);
    }
    f.close();
    return true;
  } catch (e) {
    return false;
  }
};

// Puts another stash on the bottle: a new game, or the saved one.
restart = function (s: PipTwistSave, a: string, b: string): void {
  front = false;
  apply(s);
  hits = 0;
  upright();
  calc();
  shown = fmt(caps);
  go(0, 0);
  // With no second line, the note names the drink now on the bottle.
  setNote(a, b || MODE.HELP[drink], 6);
  changed = false;
};

// Puts the game away and shows the main menu, on LOAD GAME if there is one
// to load. A fresh stash sits behind it, so nothing twists or pops there.
title = function (): void {
  front = true;
  kept = (read(0) ? 1 : 0) | (read(1) ? 2 : 0);
  apply({ c: 0, o: [], u: 0, d: 0 });
  hits = 0;
  upright();
  calc();
  pop.fill(9);
  changed = false;
  ours = false;
  shown = fmt(caps);
  go(6, kept ? 1 : 0);
};

// MAIN MENU and EXIT GAME. Nothing is saved on the way, so if SAVE GAME has
// not kept everything, it asks first. Leaving for the Pip-Boy's menu removes
// the game.
quit = function (): void {
  const toTitle = phase === 1 && sel === 5;
  if (leaving) return;
  if (changed && !arm) {
    arm = true;
    say(
      'NOT SAVED. SAVE FIRST TO KEEP IT',
      3,
      'PRESS AGAIN ' + (toTitle ? 'FOR THE MAIN MENU' : 'TO LEAVE ANYWAY'),
    );
    return;
  }
  if (toTitle) {
    title();
    return;
  }
  // Not from inside the knob's own event.
  leaving = setTimeout(function (): void {
    leaving = undefined;
    if (Pip.changeMenu) Pip.changeMenu();
    else Pip.emit('mode', Pip.MODE, true);
  }, 20);
};

// Puts a mode's drinks in play, if they are not already: their words now, and
// their caps the next time the bottle is drawn. Only the one set is held.
pick = function (k: number): void {
  if (k === kind) return;
  kind = k;
  MODE = undefined!;
  eval(fs.readFileSync(C.MODES[k]) as string);
  capFor = -1;
  // Each mode has its own bottle: let the old one go, to be read in again.
  packed = glass = undefined;
  // In color it is small enough to read in beside the menu. The plain green
  // picture is big, so the menu makes way for that one.
  if (!colour) pictured = false;
};

// A press on the main menu, or on a choice of mode.
actFront = function (): void {
  if (phase === 6) {
    if (sel === 0) {
      go(7, kind);
    } else if (sel === 1) {
      // On the mode last played, if it has a save, or else the other.
      if (kept) go(8, kept & (kind + 1) ? kind : 1 - kind);
    } else if (sel === 2) {
      go(5, 0);
    } else {
      quit();
    }
  } else if (sel === 2) {
    go(6, phase - 7);
  } else if (phase === 7) {
    pick(sel);
    restart({ c: 0, o: [], u: 0, d: 0 }, 'LEFT KNOB: TWIST', 'PRESS IT: MENU');
    ours = false;
  } else {
    const s = read(sel);
    if (s) {
      pick(sel);
      restart(s, 'GAME LOADED', '');
      ours = true;
    }
  }
};

// What the saved game holds, for the lines under a question about it.
ask = function (s: PipTwistSave, what: string): void {
  arm = true;
  say('SAVED: ' + fmt(s.c) + ' CAPS, ' + (MODE.HELP[s.d!] || ''), 4, what);
};

// A press in the save and load screen. Loading, starting over and saving
// over a game you have not loaded each take a second press.
actSave = function (): void {
  if (sel === 0) {
    const s = ours || arm ? undefined : read(kind);
    if (s) {
      ask(s, 'PRESS AGAIN TO SAVE OVER IT');
    } else if (store()) {
      ours = true;
      changed = false;
      arm = false;
      say('GAME SAVED', 1.5);
    } else {
      say('COULD NOT SAVE', 1.5);
    }
  } else if (sel === 1) {
    const s = read(kind);
    if (!s) {
      say('NO SAVED GAME YET', 1.5);
    } else if (arm) {
      restart(s, 'GAME LOADED', '');
      ours = true;
    } else {
      ask(s, 'PRESS AGAIN TO LOAD IT');
    }
  } else if (sel === 2) {
    if (arm) {
      restart({ c: 0, o: [], u: 0, d: 0 }, 'NEW GAME', 'LEFT KNOB: TWIST');
      ours = false;
    } else {
      arm = true;
      say('PRESS AGAIN TO START OVER', 3);
    }
  } else {
    go(1, T.FROM[4]);
  }
};

// One step back: from the volume screen to the menu it was opened from, from a
// choice of mode to the main menu, and from the menu to the cap. There is
// nothing behind the main menu.
back = function (): void {
  if (!front) go(phase === 1 ? 0 : 1, T.FROM[phase]);
  else if (phase === 5) go(6, 2);
  else if (phase > 6) go(6, phase - 7);
};

// A press on the volume screen: on or off, set the volume, hear it, back.
actSound = function (): void {
  if (sel === 0) {
    on = !on;
    if (!on) hush();
    keepVolume();
  } else if (sel < 3) {
    setting = true;
  } else if (sel === 3) {
    if (preview > 0) {
      hush();
    } else if (!on || !level) {
      say('SOUND IS OFF', 1.2);
    } else {
      sounded = -9;
      popSound();
      preview = C.POP_SECS;
    }
  } else {
    back();
    return;
  }
  dirty = true;
};

// A press on the chosen row.
act = function (): void {
  // No click over the preview.
  if (phase !== 5 || sel !== 3) ui('SELECT');
  if (phase >= 6) {
    actFront();
  } else if (phase === 1) {
    if (sel === 2) buyDrink();
    else if (sel === 5 || sel === 6) quit();
    else go(T.OPENS[sel], 0);
  } else if (phase < 4) {
    if (sel < rows() - 1) buy();
    else go(1, T.FROM[phase]);
  } else if (phase === 4) {
    actSave();
  } else {
    actSound();
  }
};
