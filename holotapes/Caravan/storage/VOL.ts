import type { CaravanCore, CaravanScene } from './TYPES';

declare const D: string;
declare const fb: CaravanCore['fb'];
declare const rl: CaravanCore['rl'];
declare const hd: CaravanCore['hd'];
declare const mr: CaravanCore['mr'];
declare const tx: CaravanCore['tx'];
declare const fl: CaravanCore['fl'];
declare const ld: CaravanCore['ld'];
declare const cfgGet: CaravanCore['cfgGet'];
declare const cfgSet: CaravanCore['cfgSet'];

/*
 * CARAVAN - VOLUME scene: sound on/off and level for the card sound, the discard sound, the bottle caps, the win sound and the music,
 * with a preview of each. Saved in VOLUME_SOUND.CFG after every change (see cfgGet in CORE.JS).
 */
(function (): CaravanScene {
  const EN = [0, 2, 4, 9, 6],
    VL = [1, 3, 5, 10, 7],
    TT = [
      'PLAYING CARD SOUND',
      'DISCARD SOUND',
      'BOTTLE CAP',
      'GAME OVER WIN',
      'Lazy Day - Tired',
    ],
    LS = [
      'Playing Card',
      'Discard',
      'Bottle Cap',
      'Game Over Win',
      'Lazy Day - Tired',
      '< Back',
    ],
    PF = [
      'BOTTLE_CAP_PREVIEW.WAV',
      'GAME_OVER_WIN.WAV',
      'LAZY_DAYS-TIRED_PREVIEW.WAV',
    ],
    PD = [2050, 1650, 7680],
    CR = [
      'Sound Effect|by Alex from Pixabay',
      'Sound Effect|by Alex from Pixabay',
      'Sound Distributed From|Wand Company PIP-BOY 3000',
      'Sound Distributed From|Wand Company MK V (TV Series) PIP-BOY',
      'Music|by Geoff Harvey from Pixabay',
    ],
    C = cfgGet();
  let detail = 0,
    row = 0,
    kind = 0,
    editing = 0,
    pv = 0,
    wt = 0,
    pT = 0,
    mv = -1;

  function lv(): number {
    return C[VL[kind]];
  }
  function on(): number {
    return C[EN[kind]];
  }
  function drawList(): void {
    hd('VOLUME ADJUSTMENT', '');
    tx('SOUND EFFECTS - Will Be Applied In-Game', 40, 56, 16, 2, -1);
    rl(40, 440, 66, 3);
    tx('BACKGROUND MUSIC - Will Be Applied In-Game', 40, 202, 16, 2, -1);
    rl(40, 440, 212, 3);
    for (let i = 0; i < 6; i++) {
      const y = i < 4 ? 88 + i * 28 : i === 4 ? 234 : 272;
      mr(LS[i], y, i === row);
      if (i < 5)
        tx(
          C[EN[i]] ? 'ON  ' + C[VL[i]] : 'OFF',
          424,
          y,
          16,
          i === row ? 0 : 2,
          1,
          i === row ? 3 : 0,
        );
    }
    fl();
  }
  function drawDetail(): void {
    hd('VOLUME', TT[kind]);
    mr(
      (kind === 4 ? 'Music: ' : 'Sound: ') + (on() ? 'ON' : 'OFF'),
      82,
      row === 0,
    );
    mr(
      editing ? 'Volume: < ' + lv() + ' >' : 'Volume: ' + lv(),
      120,
      row === 1,
    );
    // the level: 15 bars, orange up to the level (inside the row)
    for (let i = 0; i < 15; i++) {
      if (row === 1)
        fb(290 + i * 10, i < lv() ? 126 - i : 126, 296 + i * 10, 127, 0); // on the green bar: black bars
      else fb(290 + i * 10, 126 - i, 296 + i * 10, 127, i < lv() ? 3 : 1);
    }
    mr(
      pv ? 'Preview: PLAYING' : wt ? 'Preview: WAIT' : 'Preview: PLAY',
      158,
      row === 2,
    );
    mr('< Back', 196, row === 3);
    const cr = CR[kind].split('|');
    tx(cr[0], 240, 236, 16, 2, 0);
    tx(cr[1], 240, 254, 16, 2, 0);
    if (editing)
      tx('Turn left wheel to adjust. Press to finish.', 240, 286, 16, 2, 0);
    fl();
  }
  function draw(): void {
    if (detail) drawDetail();
    else drawList();
  }
  function restoreVol(): void {
    if (mv < 0) return;
    try {
      Pip.setVol(mv);
    } catch (e) {}
    mv = -1;
  }
  function stopPv(): void {
    if (pT) clearTimeout(pT);
    pT = 0;
    if (pv) {
      try {
        Pip.audioStop();
      } catch (e) {}
    }
    restoreVol();
    pv = wt = 0;
  }
  function u32(s: string, o: number): number {
    return (
      (s.charCodeAt(o) & 255) +
      ((s.charCodeAt(o + 1) & 255) << 8) +
      ((s.charCodeAt(o + 2) & 255) << 16) +
      (s.charCodeAt(o + 3) & 255) * 16777216
    );
  }
  function done(): void {
    pT = 0;
    try {
      Pip.audioStop();
    } catch (e) {}
    restoreVol();
    pv = wt = 0;
    draw();
  }
  // a card sound: the clip of the bank is copied to a small file that is played
  function sfx(): number {
    let f: EspruinoFile | 0 = 0,
      g: EspruinoFile | 0 = 0,
      r: string | Uint8Array | number | undefined,
      o: number,
      n: number,
      c: string | Uint8Array | undefined;
    try {
      f = E.openFile(D + 'CARAVAN_SFX.IDX', 'r');
      f.seek((kind * 16 + lv()) * 8);
      r = f.read(8);
      f.close();
      f = 0;
      o = u32(r as string, 0);
      n = u32(r as string, 4);
      if (n < 94) throw 'empty';
      f = E.openFile(D + 'CARAVAN_SFX.BIN', 'r');
      g = E.openFile(D + 'CARAVAN_SFX_PLAY.WAV', 'w');
      f.seek(o);
      for (r = n; r > 0; ) {
        c = f.read(r > 1024 ? 1024 : r);
        if (!c || !c.length) throw 'read';
        g.write(c);
        r -= c.length;
      }
      f.close();
      g.close();
      f = g = 0;
      Pip.audioStart(D + 'CARAVAN_SFX_PLAY.WAV');
      return Math.ceil(Math.floor((n - 94) / 256) * 31.5625) + 120;
    } catch (e) {
      try {
        f && f.close();
      } catch (x) {}
      try {
        g && g.close();
      } catch (x) {}
      return 0;
    }
  }
  function wav(): number {
    try {
      mv =
        Pip.settings && typeof Pip.settings.volume === 'number'
          ? Pip.settings.volume
          : 15;
      Pip.setVol(Math.round((mv * lv()) / 15));
      Pip.audioStart(D + PF[kind - 2]);
      return PD[kind - 2];
    } catch (e) {
      restoreVol();
      return 0;
    }
  }
  function run(): void {
    pT = 0;
    if (!wt) return;
    const t = kind < 2 ? sfx() : wav();
    if (!t) {
      wt = 0;
      draw();
      return;
    }
    wt = 0;
    pv = 1;
    pT = setTimeout(done, t);
    draw();
  }
  function startPv(): void {
    if (wt || pv || lv() <= 0) return;
    wt = 1;
    draw();
    pT = setTimeout(run, 80);
  }
  function back(): void {
    stopPv();
    ld('MENU.JS', { e: 3 });
  }
  function k(d: number): void {
    if (editing) {
      if (d) {
        C[VL[kind]] = Math.max(0, Math.min(15, lv() + (d > 0 ? 1 : -1)));
        cfgSet(C);
        Pip.playSound('SCROLL');
      } else {
        editing = 0;
        cfgSet(C);
        Pip.playSound('SELECT');
      }
      draw();
      return;
    }
    if (d) {
      const m = detail ? 3 : 5;
      stopPv();
      row += d > 0 ? 1 : -1;
      if (row < 0) row = m;
      if (row > m) row = 0;
      Pip.playSound('SCROLL');
      draw();
      return;
    }
    if (!(detail && row === 2)) Pip.playSound('SELECT');
    if (!detail) {
      if (row === 5) {
        back();
        return;
      }
      kind = row;
      row = 0;
      detail = 1;
    } else if (row === 0) {
      C[EN[kind]] = on() ? 0 : 1;
      cfgSet(C);
    } else if (row === 1) {
      stopPv();
      editing = 1;
    } else if (row === 2) {
      if (pv || wt) stopPv();
      else {
        startPv();
        return;
      }
    } else {
      stopPv();
      detail = 0;
      row = kind;
    }
    draw();
  }
  drawList();
  return { k: k, rm: stopPv };
});
