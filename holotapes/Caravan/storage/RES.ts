import type { CaravanCore, CaravanResultArg, CaravanScene } from './TYPES';

declare const D: string;
declare let ante: CaravanCore['ante'];
declare const funds: CaravanCore['funds'];
declare let oppFunds: CaravanCore['oppFunds'];
declare let opp: CaravanCore['opp'];
declare const fb: CaravanCore['fb'];
declare const hx: CaravanCore['hx'];
declare const hd: CaravanCore['hd'];
declare const mr: CaravanCore['mr'];
declare const tx: CaravanCore['tx'];
declare const fl: CaravanCore['fl'];
declare const ld: CaravanCore['ld'];
declare const pick: CaravanCore['pick'];
declare const cfgGet: CaravanCore['cfgGet'];

/*
 * CARAVAN - RESULTS scene: the win sound, then who won, the bottle caps counting up or down with the cap sound,
 * and Rematch / Challenge New Opponent / Back. GAME.JS has already moved the caps (funds, oppFunds, ante in CORE.JS).
 * argument: { o: PLAYER, CPU or DRAW, d: the caps you won (or lost, negative) }
 */
(function (a: CaravanResultArg): CaravanScene {
  const out = a.o,
    delta = a.d,
    amt = delta < 0 ? -delta : delta;
  let sel = 0,
    step = 0,
    steps = 10,
    dur = 893,
    start = 0,
    T = 0,
    V = -1,
    done = 0,
    shown = 0;

  function vol(): void {
    if (V >= 0) {
      try {
        Pip.setVol(V);
      } catch (e) {}
      V = -1;
    }
  }
  // plays a WAV of the card at the level of the settings (the Pip-Boy's volume times level / 15)
  function wav(file: string, lv: number): number {
    try {
      V =
        Pip.settings && typeof Pip.settings.volume === 'number'
          ? Pip.settings.volume
          : 15;
      Pip.setVol(Math.round((V * lv) / 15));
      Pip.audioStart(D + file);
      return 1;
    } catch (e) {
      vol();
      return 0;
    }
  }
  function cap(): void {
    let f: EspruinoFile | 0 = 0,
      im: string | Uint8Array | undefined | 0 = 0;
    try {
      process.memory(true);
      f = E.openFile(D + 'CARAVAN_RESULT_CAPS.BIN', 'r');
      f.seek(out === 'PLAYER' ? 2140 : out === 'CPU' ? 4280 : 0);
      im = f.read(2140);
      f.close();
      if (im) h.drawImage(im, 148, 86);
    } catch (e) {}
    im = 0;
  }
  function choices(): void {
    fb(0, 200, 479, 319, 0);
    if (funds < 10 || oppFunds < 10) {
      hx(40, 236, 440, 264);
      tx(
        funds < 10
          ? 'Not enough bottle caps to play...EXIT GAME!'
          : 'Oops! You have won to much! GET OUT!',
        240,
        250,
        16,
        2,
        0,
      );
      return;
    }
    const t = ['Rematch', 'Challenge New Opponent', 'Back'];
    for (let i = 0; i < 3; i++) mr(t[i], 224 + i * 34, i === sel);
  }
  // the number counts up in steps that follow the cap sound
  function tick(): void {
    const now = getTime() * 1000;
    let v = 0,
      n: number;
    T = 0;
    if (!start) {
      start = now;
      step = 1;
      const c = cfgGet();
      if (amt && c[4] && c[5] > 0)
        wav(
          amt > 24
            ? 'BOTTLE_CAP_RESULT3.WAV'
            : amt > 12
              ? 'BOTTLE_CAP_RESULT2.WAV'
              : 'BOTTLE_CAP_RESULT1.WAV',
          c[5],
        );
    } else {
      n = 1 + Math.floor(((now - start) * (steps - 1)) / dur);
      step = n <= step ? step + 1 : n;
      if (step > steps) step = steps;
    }
    if (amt) v = Math.floor((amt * step + (steps >> 1)) / steps);
    if (v > amt) v = amt;
    fb(248, 104, 336, 140, 0);
    tx(!v ? '0' : delta < 0 ? '-' + v : '+' + v, 292, 122, 23, 2, 0);
    if (step >= steps) {
      done = 1;
      choices();
      fl();
      // the master volume comes back after the sound
      T = setTimeout(vol, 1600);
      return;
    }
    fl();
    n = Math.round(start + (step * dur) / (steps - 1) - getTime() * 1000);
    T = setTimeout(tick, n < 1 ? 1 : n);
  }
  function show(): void {
    T = 0;
    shown = 1;
    if (amt > 24) {
      steps = 30;
      dur = 2934;
    } else if (amt > 12) {
      steps = 20;
      dur = 1913;
    } else {
      steps = 10;
      dur = 893;
    }
    hd('CARAVAN', 'RESULTS');
    if (out === 'PLAYER') tx('YOU WIN', 240, 67, 18, 2, 0);
    else if (out === 'CPU') {
      tx(opp + ' WINS', 240, 58, 18, 2, 0);
      tx('YOU LOSE', 240, 80, 18, 2, 0);
    } else tx('DRAW', 240, 67, 18, 2, 0);
    cap();
    tx('0', 292, 122, 23, 2, 0);
    tx('CAPS', 292, 156, 16, 2, 0);
    tx('You ' + funds + '    ' + opp + ' ' + oppFunds, 240, 190, 16, 2, 0);
    fl();
    T = setTimeout(tick, 80);
  }
  // the win sound plays about 1.6 seconds before the results
  function winEnd(): void {
    T = 0;
    try {
      Pip.audioStop();
    } catch (e) {}
    vol();
    show();
  }
  function again(o: string | 0): void {
    if (o) {
      opp = o;
      oppFunds = 500;
    }
    const m = funds < oppFunds ? funds : oppFunds;
    if (m < 10) return;
    if (ante < 10) ante = Math.min(50, m);
    else if (ante > m) ante = m;
    ld('GAME.JS');
  }
  function k(d: number): void {
    if (!done) return;
    if (funds < 10 || oppFunds < 10) {
      if (!d) {
        Pip.playSound('SELECT');
        ld('MENU.JS');
      }
      return;
    }
    if (d) {
      sel += d > 0 ? 1 : -1;
      if (sel < 0) sel = 2;
      if (sel > 2) sel = 0;
      Pip.playSound('SCROLL');
      choices();
      fl();
      return;
    }
    Pip.playSound('SELECT');
    if (sel === 2) ld('MENU.JS');
    else again(sel === 1 ? pick(opp) : 0);
  }
  function rm(): void {
    if (T) clearTimeout(T);
    T = 0;
    try {
      Pip.audioStop();
    } catch (e) {}
    vol();
  }
  (function () {
    const c = cfgGet();
    if (out !== 'DRAW' && c[9] && c[10] > 0 && wav('GAME_OVER_WIN.WAV', c[10]))
      T = setTimeout(winEnd, 1600);
    else T = setTimeout(show, 1);
  })();
  return { k: k, rm: rm };
});
