import type { CaravanCore, CaravanMenuArg, CaravanScene } from './TYPES';

declare const NW: CaravanCore['NW'];
declare let ante: CaravanCore['ante'];
declare let funds: CaravanCore['funds'];
declare let oppFunds: CaravanCore['oppFunds'];
declare const opp: CaravanCore['opp'];
declare const bx: CaravanCore['bx'];
declare const fb: CaravanCore['fb'];
declare const hx: CaravanCore['hx'];
declare const rl: CaravanCore['rl'];
declare const hd: CaravanCore['hd'];
declare const mr: CaravanCore['mr'];
declare const tx: CaravanCore['tx'];
declare const card: CaravanCore['card'];
declare const fl: CaravanCore['fl'];
declare const ld: CaravanCore['ld'];
declare const bye: CaravanCore['bye'];
declare const cfgGet: CaravanCore['cfgGet'];

/*
 * CARAVAN - MENU scene: the main menu, the bet, the deck, the rules and the reset.
 * The bet (ante, funds, oppFunds) and the opponent (opp) live in CORE.JS, so they stay while other scenes load.
 * argument: { s: screen, e: row } to come back to a row of the main menu from the tutorial or the volume screen.
 */
(function (a?: CaravanMenuArg): CaravanScene {
  // screens: 0 main menu, 1 bet, 2 deck, 4 rules, 5 reset
  let screen = (a && a.s) || 0,
    sel = (a && a.e) || 0;
  const MAIN = [
    'Play Caravan',
    'Tutorial',
    'Rules / Controls',
    'Volume Adjustment',
    '< Back',
  ];

  function limit(): number {
    return funds < oppFunds ? funds : oppFunds;
  }
  function broke(): boolean {
    return funds < 10 || oppFunds < 10;
  }

  function main(): void {
    hd('CARAVAN', 'FALLOUT: NEW VEGAS');
    tx('Opponent: ' + opp, 40, 62, 16, 2, -1);
    rl(40, 270, 80, 3);
    for (let i = 0; i < 5; i++) mr(MAIN[i], 110 + i * 34, i === sel, 58, 270);
    // three cards, as they lie on a caravan table
    card(0x1d, 278, 98, 0);
    card(0x0e, 326, 124, 0);
    card(0x01, 374, 150, 0);
    if (NW) tx('Color is off: ' + NW.slice(0, 40), 240, 306, 16, 2, 0);
  }
  function bet(): void {
    hd('CARAVAN', 'BET');
    bx(40, 48, 440, 134, 3);
    tx(opp + ' has', 56, 66, 16, 2, -1);
    tx(oppFunds + ' caps', 424, 66, 16, 2, 1);
    tx('You have', 56, 91, 16, 2, -1);
    tx(funds + ' caps', 424, 91, 16, 2, 1);
    tx('Your ante', 56, 116, 16, 2, -1);
    tx(ante + ' caps', 424, 116, 16, 2, 1);
    if (funds < 10 || oppFunds < 10) {
      mr('', 230, 1);
      tx(
        funds < 10
          ? 'Not enough bottle caps to play...CLICK HERE!'
          : 'Opponent has no bottle caps...CLICK HERE!',
        240,
        230,
        16,
        2,
        0,
      );
      return;
    }
    mr('Auto-Match', 164, sel === 0);
    mr('Raise', 198, sel === 1);
    mr('Accept', 232, sel === 2);
    mr('Exit', 266, sel === 3);
    tx('Right wheel: ante - 10 / + 10', 240, 302, 16, 2, 0);
  }
  function deck(): void {
    hd('CARAVAN', 'BUILD DECK');
    bx(40, 48, 440, 134, 3);
    tx('Cards in Deck: 54', 56, 72, 16, 2, -1);
    tx('Total Cards: 54', 56, 104, 16, 2, -1);
    tx('Caravan Deck', 424, 88, 16, 2, 1);
    mr('Play Caravan', 190, sel === 0);
    mr('< Back', 232, sel === 1);
  }
  function rules(): void {
    const t = [
      'BOTH WHEELS|Turn: scroll menus, cards and targets.',
      'LEFT WHEEL PRESS|Press: open or confirm an action.',
      'NORMAL PLAY|Scroll LEFT past card 1 for tracks.|Card: Play / Discard / Cancel.|Track: Disband Caravan / Cancel.|Face: choose board, then target.|21-26 wins lane; win 2 of 3.|Empty deck + hand = loss.',
    ];
    let y = 52;
    hd('CARAVAN', 'CONTROLS');
    for (let i = 0; i < 3; i++) {
      const l = t[i].split('|');
      tx(l[0], 40, y, 16, 2, -1);
      y += 20;
      for (let k = 1; k < l.length; k++) {
        tx(l[k], 52, y, 16, 2, -1);
        y += 20;
      }
      y += 1;
    }
    mr('< Back', 293, 1);
  }
  function reset(): void {
    bet();
    fb(70, 74, 410, 200, 0);
    bx(70, 74, 410, 200, 3);
    tx('RESET', 240, 94, 23, 2, 0);
    rl(90, 390, 114, 3);
    hx(100, 136, 380, 172);
    tx('Reset Total Ante', 240, 154, 16, 2, 0);
  }
  function draw(): void {
    if (screen === 0) main();
    else if (screen === 1) bet();
    else if (screen === 2) deck();
    else if (screen === 5) reset();
    else rules();
    fl();
  }
  // the volume of the music in the WAV is not the one that is set: the file has to be changed first
  function musicNeeds(): number | boolean {
    const c = cfgGet();
    return c[6] && c[7] > 0 && c[7] !== c[8];
  }
  function go(file: string, text: string): void {
    h.clear();
    tx(text, 240, 160, 16, 2, 0);
    fl();
    ld(file);
  }
  function play(): void {
    go(musicNeeds() ? 'APPLY.JS' : 'GAME.JS', 'LOADING GAME...');
  }
  function k(d: number, w?: number): void {
    let n: number;
    if (w === 2) {
      if (screen !== 1 || broke()) return;
      ante += d > 0 ? 10 : -10;
      if (ante < 10) ante = 10;
      if (ante > limit()) ante = limit();
      Pip.playSound('SCROLL');
      draw();
      return;
    }
    if (d) {
      n =
        screen === 0
          ? 5
          : screen === 1
            ? broke()
              ? 1
              : 4
            : screen === 2
              ? 2
              : 1;
      sel += d > 0 ? 1 : -1;
      if (sel < 0) sel = n - 1;
      if (sel >= n) sel = 0;
      Pip.playSound('SCROLL');
      if (n > 1) draw();
      return;
    }
    // no select sound just before the game or the volume screen: the card sounds are 16 kHz and the cue would overlap them
    if (!((screen === 2 && sel === 0) || (screen === 0 && sel === 3)))
      Pip.playSound('SELECT');
    if (screen === 0) {
      if (sel === 0) {
        screen = 1;
        sel = 0;
      } else if (sel === 1) {
        go('TUT.JS', 'LOADING TUTORIAL...');
        return;
      } else if (sel === 2) {
        screen = 4;
        sel = 0;
      } else if (sel === 3) {
        ld('VOL.JS');
        return;
      } else {
        bye();
        return;
      }
    } else if (screen === 1) {
      if (broke()) {
        screen = 5;
        sel = 0;
      } else if (sel === 0) ante = Math.min(50, limit());
      else if (sel === 1) {
        ante += 10;
        if (ante > limit()) ante = limit();
      } else if (sel === 2) {
        if (ante < 10 || ante > limit()) {
          draw();
          return;
        }
        screen = 2;
        sel = 0;
      } else {
        screen = 0;
        sel = 0;
      }
    } else if (screen === 5) {
      funds = oppFunds = 500;
      ante = Math.min(50, limit());
      screen = 1;
      sel = 0;
    } else if (screen === 2) {
      if (sel === 0) {
        play();
        return;
      }
      screen = 1;
      sel = 2;
    } else {
      screen = 0;
      sel = 2;
    }
    draw();
  }
  draw();
  return { k: k, rm: function () {} };
});
