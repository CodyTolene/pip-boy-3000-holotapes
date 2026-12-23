import type {
  CaravanCore,
  CaravanOutcome,
  CaravanResultArg,
  CaravanScene,
  CaravanSide,
} from './TYPES';

declare const D: string;
declare let ante: CaravanCore['ante'];
declare let funds: CaravanCore['funds'];
declare let oppFunds: CaravanCore['oppFunds'];
declare const opp: CaravanCore['opp'];
declare const RT: CaravanCore['RT'];
declare const GS: CaravanCore['GS'];
declare const bx: CaravanCore['bx'];
declare const fb: CaravanCore['fb'];
declare const rl: CaravanCore['rl'];
declare const tx: CaravanCore['tx'];
declare const card: CaravanCore['card'];
declare const fl: CaravanCore['fl'];
declare const ld: CaravanCore['ld'];
declare const cfgGet: CaravanCore['cfgGet'];

/*
 * CARAVAN - GAME scene: the rules, the CPU, the match screen and the card sounds.
 * Loaded when a match starts; at the end of the match RES.JS shows the result and loads this file again for a rematch.
 * Shares the names of CORE.JS (tx, bx, fb, rl, fl, ld, pick, cfgGet, ante, funds, oppFunds, opp, D, ...).
 *
 * A card is one byte: (suit << 4) | rank. Rank 1 is the ace, 2 to 10 the numbers, 11 jack, 12 queen, 13 king, 14 joker.
 * The suit is 0 spades, 1 hearts, 2 diamonds, 3 clubs. A side is { c: three caravans (arrays of cards),
 * d: their directions, h: the hand, k: the deck, n: the cards drawn from it, o: 1 after the opening }.
 */
(function (): CaravanScene {
  const LX = [60, 196, 332],
    BANK = D + 'CARAVAN_SFX.BIN';
  let sd: CaravanSide[] = [0, 0] as never, // the two sides: 0 you, 1 the CPU
    seed = ((Date.now() & 2147483647) ^ 1511508451) >>> 0,
    hi = 0, // the hand card on the cursor
    ti = 0, // the caravan on the cursor
    mode = 0, // 0 hand, 1 card menu, 2 choose caravan, 3 face: choose board, 4 face: choose target, 5 tracks, 6 track menu
    sel = 0, // the row of the menu
    fbd = 0,
    fln = 0,
    fcu = 0,
    fba = -1, // the face card's board, caravan, cursor and target card
    msg = '',
    turn = 0,
    tc = 0,
    fin = 0,
    ready = 0,
    gone = 0,
    t1 = 0,
    t2 = 0, // timers: the CPU, the end of the match
    rdelta = 0,
    rout: CaravanOutcome | '' = '', // the end of the match: who won and how many caps moved
    // card sounds
    acfg: number[] = 0 as never,
    ab: EspruinoFile | 0 = 0,
    sb: Uint8Array | 0 = 0,
    dv: Uint8Array | 0 = 0,
    ba = 0,
    pk = -1,
    pT = 0,
    lk = -1,
    ll = 0,
    aon = 0;

  // ------------------------------------------------------------ rules
  function rnd(): number {
    if (!seed) seed = 1831565813;
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed >>> 0;
  }
  function isN(c: number): boolean {
    return (c & 15) <= 10;
  }
  function lastN(a: number[]): number {
    for (let i = a.length - 1; i >= 0; i--) if (isN(a[i])) return i;
    return -1;
  }
  // the index after the face cards of the number card at b
  function gEnd(a: number[], b: number): number {
    let i = b + 1;
    while (i < a.length && !isN(a[i])) i++;
    return i;
  }
  function rmGroup(a: number[], b: number): void {
    const e = gEnd(a, b),
      n = e - b,
      t = a.length - n;
    if (n <= 0) return;
    for (let i = e; i < a.length; i++) a[i - n] = a[i];
    while (a.length > t) a.pop(); // not a.length = ..., it throws on this Espruino
  }
  // a number card with its kings
  function gVal(a: number[], b: number): number {
    if (b < 0 || b >= a.length || !isN(a[b])) return 0;
    let v = a[b] & 15;
    for (let i = b + 1; i < a.length && !isN(a[i]); i++)
      if ((a[i] & 15) === 13) v <<= 1;
    return v;
  }
  function tot(a: number[]): number {
    let v = 0;
    for (let i = 0; i < a.length; i++) if (isN(a[i])) v += gVal(a, i);
    return v;
  }
  function nCount(a: number[]): number {
    let n = 0;
    for (let i = 0; i < a.length; i++) if (isN(a[i])) n++;
    return n;
  }
  function nthN(a: number[], k: number): number {
    for (let i = 0, n = 0; i < a.length; i++)
      if (isN(a[i]) && n++ === k) return i;
    return -1;
  }
  // the suit that counts: the last number card's, or the last queen on it
  function effSuit(a: number[]): number {
    const b = lastN(a);
    if (b < 0) return 0;
    let s = (a[b] >> 4) & 3;
    for (let i = b + 1, e = gEnd(a, b); i < e; i++)
      if ((a[i] & 15) === 12) s = (a[i] >> 4) & 3;
    return s;
  }
  // 1 going up, -1 going down, 0 free: from the last two number cards, turned by each queen on the last one
  function dirOf(a: number[]): number {
    let p = -1,
      l = -1,
      d = 0;
    for (let i = 0; i < a.length; i++)
      if (isN(a[i])) {
        p = l;
        l = i;
      }
    if (p >= 0)
      d = (a[l] & 15) > (a[p] & 15) ? 1 : (a[l] & 15) < (a[p] & 15) ? -1 : 0;
    if (l >= 0 && d)
      for (let i = l + 1, e = gEnd(a, l); i < e; i++)
        if ((a[i] & 15) === 12) d = -d;
    return d;
  }
  function refresh(): void {
    for (let s = 0; s < 2; s++)
      for (let i = 0; i < 3; i++) sd[s].d[i] = dirOf(sd[s].c[i]);
  }
  function opening(s: CaravanSide): boolean {
    const c = s.c;
    return !s.o && (!c[0].length || !c[1].length || !c[2].length);
  }
  function canPlay(s: CaravanSide, i: number, card: number): number | boolean {
    const a = s.c[i],
      r = card & 15;
    let p: number, d: number;
    if (opening(s)) return r <= 10 && !a.length;
    if (r > 10) return 0;
    if (!a.length) return 1;
    p = a[lastN(a)] & 15;
    if (r === p) return 0;
    if (nCount(a) === 1) return 1;
    if (((card >> 4) & 3) === effSuit(a)) return 1;
    d = s.d[i];
    return d > 0 ? r > p : d < 0 ? r < p : 1;
  }
  function playNum(s: CaravanSide, i: number, card: number): void {
    const c = s.c;
    c[i].push(card);
    s.d[i] = dirOf(c[i]);
    if (!s.o && c[0].length && c[1].length && c[2].length) s.o = 1;
  }
  // the face card goes just after its number card
  function insertAt(a: number[], b: number, card: number): void {
    const at = gEnd(a, b);
    a.push(card);
    for (let i = a.length - 1; i > at; i--) a[i] = a[i - 1];
    a[at] = card;
  }
  // plays a face card on the number card b of caravan i of side s; 0 when it cannot go there
  function playFace(s: number, i: number, b: number, card: number): number {
    const a = sd[s].c[i],
      r = card & 15;
    if (b < 0 || b >= a.length || !isN(a[b])) return 0;
    if (r === 14) {
      // joker: every other number card of the same rank (of the same suit when it is on an ace) leaves the table
      process.memory(true);
      const tr = a[b] & 15,
        ts = (a[b] >> 4) & 3;
      insertAt(a, b, card);
      for (let x = 0; x < 2; x++) {
        for (let l = 0; l < 3; l++) {
          const c = sd[x].c[l];
          for (let k = c.length - 1; k >= 0; k--) {
            if (!isN(c[k]) || (c === a && k === b)) continue;
            if (tr === 1 ? ((c[k] >> 4) & 3) === ts : (c[k] & 15) === tr)
              rmGroup(c, k);
          }
        }
      }
      refresh();
    } else if (r === 11) {
      rmGroup(a, b);
      refresh();
    } else {
      insertAt(a, b, card);
      sd[s].d[i] = dirOf(a);
    }
    return 1;
  }
  function deck(cpu: number): Uint8Array {
    const k = new Uint8Array(54),
      o = cpu ? 1 : 0;
    let n = 0,
      i: number,
      j: number,
      t: number;
    for (i = 0; i < 4; i++)
      for (j = 1; j <= 13; j++) k[n++] = (((i + o) & 3) << 4) | j;
    k[n++] = ((cpu ? 2 : 0) << 4) | 14;
    k[n] = ((cpu ? 3 : 1) << 4) | 14;
    for (i = 53; i > 0; i--) {
      j = rnd() % (i + 1);
      t = k[i];
      k[i] = k[j];
      k[j] = t;
    }
    // at least 3 number cards among the first 8
    let c = 0,
      r = 0,
      f = 8;
    for (i = 0; i < 8; i++) if (isN(k[i])) c++;
    while (c < 3 && f < 54) {
      while (r < 8 && isN(k[r])) r++;
      while (f < 54 && !isN(k[f])) f++;
      if (r >= 8 || f >= 54) break;
      t = k[r];
      k[r] = k[f];
      k[f] = t;
      c++;
      r++;
      f++;
    }
    return k;
  }
  function side(cpu: number): CaravanSide {
    return {
      c: [[], [], []],
      d: new Int8Array(3),
      h: [],
      k: deck(cpu),
      n: 0,
      o: 0,
    };
  }
  function draw1(s: CaravanSide): void {
    if (s.n < s.k.length) s.h.push(s.k[s.n++]);
  }
  function laneWin(p: number, c: number): number {
    const ps = p >= 21 && p <= 26,
      cs = c >= 21 && c <= 26;
    if (!ps && !cs) return 0;
    if (ps && !cs) return 1;
    if (!ps && cs) return -1;
    return p === c ? 0 : p > c ? 1 : -1;
  }
  // '' while the match goes on, else PLAYER, CPU or DRAW
  function winner(): CaravanOutcome | '' {
    let sold = 0,
      pw = 0,
      cw = 0,
      r: number;
    for (let i = 0; i < 3; i++) {
      r = laneWin(tot(sd[0].c[i]), tot(sd[1].c[i]));
      if (r) sold++;
      if (r > 0) pw++;
      if (r < 0) cw++;
    }
    if (sold === 3) {
      if (pw >= 2) return 'PLAYER';
      if (cw >= 2) return 'CPU';
    }
    if (tc > 120 || (!sd[0].h.length && !sd[1].h.length))
      return pw > cw ? 'PLAYER' : cw > pw ? 'CPU' : 'DRAW';
    if (sd[0].n >= sd[0].k.length && !sd[0].h.length) return 'CPU';
    if (sd[1].n >= sd[1].k.length && !sd[1].h.length) return 'PLAYER';
    return '';
  }
  // the CPU's move: (hand index << 13) | (board << 12) | (caravan << 10) | (target card + 1); -1 discard; -(caravan + 2) disband
  function cpuMove(): number {
    const me = sd[1],
      hd_ = me.h;
    let best = -10000,
      mv = -1,
      sc: number,
      i: number,
      l: number,
      c: number,
      b: number,
      a: number[],
      v: number,
      g: number,
      p: number,
      r: number,
      k: number;
    if (opening(me)) {
      for (i = 0; i < hd_.length; i++) {
        if (!isN(hd_[i])) continue;
        for (l = 0; l < 3; l++) {
          if (me.c[l].length) continue;
          sc = (hd_[i] & 15) * 3 + (rnd() & 7);
          if (sc > best) {
            best = sc;
            mv = (i << 13) | (l << 10);
          }
        }
      }
      return mv;
    }
    for (l = 0; l < 3; l++) {
      if (tot(me.c[l]) > 26) {
        best = 70 + (rnd() & 7);
        mv = -(l + 2);
        break;
      }
    }
    for (i = 0; i < hd_.length; i++) {
      c = hd_[i];
      r = c & 15;
      if (r <= 10) {
        for (l = 0; l < 3; l++) {
          if (!canPlay(me, l, c)) continue;
          v = tot(me.c[l]) + r;
          sc = v > 26 ? -700 - v : v >= 21 ? 250 + v : v * 3;
          sc += rnd() & 7;
          if (sc > best) {
            best = sc;
            mv = (i << 13) | (l << 10);
          }
        }
        continue;
      }
      for (b = 0; b < 2; b++) {
        for (l = 0; l < 3; l++) {
          a = sd[b ? 0 : 1].c[l];
          p = tot(a);
          for (k = 0; k < a.length; k++) {
            if (!isN(a[k])) continue;
            g = gVal(a, k);
            if (r === 13) {
              v = p + g;
              sc = b
                ? p >= 21 && p <= 26 && v > 26
                  ? 480 + p
                  : 20
                : v > 26
                  ? -520
                  : v >= 21
                    ? 320 + v
                    : v * 3;
            } else if (r === 11) {
              v = p - g;
              sc = b
                ? p >= 21 && p <= 26
                  ? 430 + p
                  : 35
                : p > 26 && v <= 26
                  ? 360
                  : p >= 21 && p <= 26
                    ? -220
                    : 25;
            } else if (r === 12) {
              sc =
                !b && k === lastN(a) && (a[a.length - 1] & 15) !== 12
                  ? 55
                  : -300;
            } else {
              sc = b ? 25 + g * 2 : -300;
            }
            sc += rnd() & 7;
            if (sc > best) {
              best = sc;
              mv = (i << 13) | (b << 12) | (l << 10) | (k + 1);
            }
          }
        }
      }
    }
    return best < -200 ? -1 : mv;
  }

  // ------------------------------------------------------------ card sounds (the same files and offsets as before)
  function aStart(): void {
    if (aon) return;
    aon = 1;
    acfg = cfgGet();
    try {
      sb = new Uint8Array(2560);
      dv = new Uint8Array(sb.buffer, 0, 1536);
      ba = E.getAddressOf(sb.buffer as ArrayBuffer, true);
    } catch (e) {
      sb = dv = 0;
      ba = 0;
    }
    try {
      ab = E.openFile(BANK, 'r');
    } catch (e) {
      ab = 0;
    }
    if (acfg[6] && acfg[7])
      try {
        Pip.audioStart(D + 'LAZY_DAYZ-TIRED.WAV', { repeat: true });
      } catch (e) {}
  }
  function aFill(kind: number, lv: number): number {
    const n = kind ? 1536 : 2560,
      o = 818700 + (lv - 1) * 4284 + (kind ? 2654 : 0) + 94;
    let p = 0,
      c: string | Uint8Array | undefined | 0,
      m: number;
    if (lk === kind && ll === lv && sb) return 1;
    if (!sb || !ba || !ab) return 0;
    try {
      ab.seek(o);
      while (p < n) {
        m = n - p > 256 ? 256 : n - p;
        c = ab.read(m);
        if (!c || c.length !== m) throw 'read';
        poke8(ba + p, c as Uint8Array);
        c = 0;
        p += m;
      }
      lk = kind;
      ll = lv;
      return 1;
    } catch (e) {
      lk = -1;
      ll = 0;
      return 0;
    }
  }
  function aSubmit(): void {
    const k = pk;
    pT = 0;
    if (gone || !aon || k < 0) return;
    if (acfg[6] && acfg[7] && Pip.audioGetFree) {
      try {
        if (Pip.audioGetFree() > (k ? 13354 : 11334)) {
          pT = setTimeout(aSubmit, 8);
          return;
        }
      } catch (e) {}
    }
    pk = -1;
    try {
      Pip.audioStartVar((k ? dv : sb) as Uint8Array, {
        encoding: 'adpcm',
        sampleRate: 16000,
        blockAlign: 256,
        overlap: true,
      });
    } catch (e) {}
  }
  // kind 0: a card is played, 1: a card is thrown away
  function aPlay(kind: number): void {
    const lv = acfg && acfg[kind * 2] ? acfg[kind * 2 + 1] : 0;
    if (gone || !aon || !lv || !aFill(kind, lv)) return;
    pk = kind;
    if (pT) clearTimeout(pT);
    pT = setTimeout(aSubmit, 90);
  }
  function aIdle(): void {
    aon = 0;
    if (pT) clearTimeout(pT);
    pT = 0;
    pk = -1;
    try {
      Pip.audioStop();
    } catch (e) {}
    try {
      ab && ab.close();
    } catch (e) {}
    ab = sb = dv = 0;
    ba = 0;
    lk = -1;
    ll = 0;
  }

  // ------------------------------------------------------------ drawing
  // a small card (in a caravan): b is 1 for the card on the cursor
  function tile(c: number, x: number, y: number, inv: number): void {
    const r = c & 15,
      f = inv ? 0 : 2;
    if (inv) fb(x, y, x + 27, y + 33, 2);
    else bx(x, y, x + 27, y + 33, 2);
    tx(RT[r], x + 14, y + 10, 16, f, 0, inv ? 2 : 0);
    h.setColor(f).drawImage(r === 14 ? GS[4] : GS[(c >> 4) & 3], x + 8, y + 19);
  }
  // a caravan: s 0 you (lower row), 1 the CPU (upper row); hl: the cursor is on it; sc: the card marked for a face card
  function lane(s: number, i: number, hl: number | boolean, sc: number): void {
    const x = LX[i],
      y = s ? 50 : 129,
      a = sd[s].c[i],
      v = tot(a),
      o = tot(sd[1 - s].c[i]),
      sold = v >= 21 && v <= 26 && (o < 21 || o > 26 || v > o),
      d = sd[s].d[i];
    let st = 0,
      n: number,
      k: number,
      px: number;
    fb(x - 3, s ? y - 2 : y - 3, x + 132, y + 78, 0);
    if (hl) bx(x - 3, y - 3, x + 132, y + 78, 3);
    bx(x, y, x + 129, y + 75, 3);
    tx(String(v), x + 9, y + 15, 23, 2, -1);
    if (sold) {
      fb(x + 78, y + 5, x + 122, y + 25, 2);
      tx('SOLD', x + 100, y + 15, 16, 0, 0, 2);
    } else if (v > 26) tx('BUST', x + 100, y + 15, 16, 2, 0);
    if (d) {
      // an arrow: the direction the caravan goes
      for (k = 0; k < 5; k++)
        fb(
          x + 66 - k,
          d > 0 ? y + 7 + k : y + 21 - k,
          x + 66 + k,
          d > 0 ? y + 7 + k : y + 21 - k,
          3,
        );
    }
    fb(x + 8, y + 27, x + 122, y + 31, 1);
    px = (((v > 30 ? 30 : v) * 115) / 30) | 0;
    if (px) fb(x + 8, y + 27, x + 7 + px, y + 31, v > 26 ? 2 : 3);
    fb(x + 8 + 80 - 1, y + 25, x + 8 + 80, y + 33, 2);
    fb(x + 8 + 100 - 1, y + 25, x + 8 + 100, y + 33, 2);
    if (!a.length) {
      tx('EMPTY', x + 65, y + 55, 16, 2, 0);
      return;
    }
    n = a.length > 4 ? a.length - 4 : 0;
    st = sc >= 0 ? (sc > 1 ? sc - 1 : 0) : n;
    if (st > n) st = n;
    if (st > 0)
      for (k = 0; k < 4; k++)
        fb(x + 2 + k, y + 53 - k, x + 2 + k, y + 53 + k, 3);
    for (k = st; k < a.length && k < st + 4; k++) {
      tile(a[k], x + 9 + (k - st) * 29, y + 36, 0);
      if (k === sc)
        bx(x + 7 + (k - st) * 29, y + 34, x + 38 + (k - st) * 29, y + 71, 3);
    }
  }
  function lanes(): void {
    const fc = mode === 4;
    for (let i = 0; i < 3; i++) {
      lane(1, i, 0, fc && fbd && i === fln ? fba : -1);
      lane(
        0,
        i,
        (mode === 2 && i === ti) || ((mode === 5 || mode === 6) && i === ti),
        fc && !fbd && i === fln ? fba : -1,
      );
    }
  }
  function top(): void {
    fb(0, 0, 479, 47, 0);
    if (!fin) {
      tx(opp, 44, 17, 16, 2, -1);
      tx(
        'DECK ' + (sd[0].k.length - sd[0].n + sd[0].h.length),
        240,
        17,
        16,
        2,
        0,
      );
      tx('BET ' + ante, 436, 17, 16, 2, 1);
    }
    tx(msg, 240, fin ? 28 : 36, fin ? 23 : 16, 2, 0);
    rl(40, 440, 46, 3);
  }
  function hand(): void {
    const a = sd[0].h,
      n = a.length,
      st = Math.min(hi > 2 ? hi - 2 : 0, n > 5 ? n - 5 : 0);
    fb(0, 208, 479, 290, 0);
    for (let i = st; i < n && i < st + 5; i++)
      card(a[i], 41 + (i - st) * 82, 211, i === hi && mode !== 5 && mode !== 6);
    for (let i = 0; i < n; i++)
      fb(
        240 - n * 7 + i * 14,
        287,
        240 - n * 7 + i * 14 + 9,
        290,
        i === hi ? 3 : 1,
      );
  }
  function foot(): void {
    const l =
        mode === 5
          ? 'L/R Scroll Tracks'
          : mode === 2 || mode === 4
            ? 'L/R Target / Edge Back'
            : mode === 1 || mode === 3 || mode === 6
              ? 'L/R Scroll Menu'
              : 'L/R Scroll Cards',
      r =
        mode === 2 || mode === 4
          ? 'Left Press Place'
          : mode === 1 || mode === 3 || mode === 6
            ? 'Left Press Select'
            : 'Left Press Actions';
    fb(0, 291, 479, 319, 0);
    rl(40, 440, 292, 3);
    tx(l, 44, 303, 16, 2, -1);
    tx(r, 436, 303, 16, 2, 1);
  }
  function popup(): void {
    const t =
        mode === 3
          ? ['Player Board', 'Opponent Board', 'Back']
          : mode === 6
            ? ['Disband Caravan', 'Cancel']
            : ['Play Card', 'Discard Card', 'Cancel'],
      y0 = 60,
      y1 = y0 + 38 + t.length * 28;
    fb(120, y0, 360, y1, 0);
    bx(120, y0, 360, y1, 3);
    tx(
      mode === 3 ? 'TARGET BOARD' : mode === 6 ? 'TRACK ACTION' : 'CARD ACTION',
      240,
      y0 + 16,
      16,
      2,
      0,
    );
    rl(136, 344, y0 + 28, 3);
    for (let i = 0; i < t.length; i++) {
      const y = y0 + 46 + i * 28;
      if (i === sel) fb(130, y - 12, 350, y + 12, 3);
      tx(t[i], 240, y, 16, i === sel ? 0 : 2, 0, i === sel ? 3 : 0);
    }
  }
  function all(): void {
    h.clear();
    top();
    tx('CPU', 40, 88, 16, 2, 0);
    tx('YOU', 40, 167, 16, 2, 0);
    lanes();
    hand();
    foot();
    if (mode === 1 || mode === 3 || mode === 6) popup();
    fl();
  }
  function say(m: string, snd?: number): void {
    msg = m;
    if (snd) Pip.playSound('SCROLL');
    top();
    fl();
  }

  // ------------------------------------------------------------ the match
  function begin(): void {
    sd = [side(0), side(1)];
    for (let i = 0; i < 8; i++) {
      draw1(sd[0]);
      draw1(sd[1]);
    }
    hi = ti = mode = sel = fbd = fln = fcu = 0;
    fba = -1;
    turn = tc = fin = 0;
    msg = 'OPENING - YOUR TURN';
    all();
    aStart();
    ready = 1;
  }
  function after(snd: number): void {
    const w = winner();
    tc++;
    if (w) {
      over(w);
      aPlay(snd);
      return;
    }
    turn = 1;
    msg = opening(sd[1]) ? opp + ' OPENING' : opp + "'S TURN";
    mode = 0;
    all();
    aPlay(snd);
    t1 = setTimeout(cpuTurn, 1500 + (rnd() % 1501));
  }
  function yourTurn(): void {
    t1 = 0;
    if (fin || gone) return;
    turn = 0;
    msg = opening(sd[0]) ? 'OPENING - YOUR TURN' : 'YOUR TURN';
    top();
    hand();
    fl();
  }
  function cpuTurn(): void {
    const me = sd[1],
      op = opening(me),
      mv = cpuMove();
    let snd = 0,
      w: CaravanOutcome | '',
      i: number,
      l: number,
      b: number,
      k: number;
    t1 = 0;
    if (fin || gone) return;
    if (mv <= -2) {
      l = -mv - 2;
      if (l >= 0 && l < 3 && me.c[l].length) {
        while (me.c[l].length) me.c[l].pop();
        me.d[l] = 0;
        msg = opp + ' DISBANDED';
      } else {
        if (me.h.length) me.h.splice(0, 1);
        draw1(me);
        msg = opp + ' DISCARDED';
      }
      snd = 1;
    } else if (mv < 0 || !me.h.length) {
      if (me.h.length) me.h.splice(0, 1);
      draw1(me);
      msg = opp + ' DISCARDED';
      snd = 1;
    } else {
      i = mv >> 13;
      l = (mv >> 10) & 3;
      b = (mv >> 12) & 1;
      k = (mv & 1023) - 1;
      if (isN(me.h[i])) playNum(me, l, me.h[i]);
      else playFace(b ? 0 : 1, l, k, me.h[i]);
      me.h.splice(i, 1);
      if (!op) draw1(me);
      msg = opp + ' PLAYED';
    }
    tc++;
    w = winner();
    if (w) {
      over(w);
      aPlay(snd);
      return;
    }
    turn = 1;
    all();
    aPlay(snd);
    t1 = setTimeout(yourTurn, 1500 + (rnd() % 1501));
  }
  function over(w: CaravanOutcome): void {
    fin = 1;
    turn = 0;
    rout = w;
    msg = w === 'PLAYER' ? 'YOU WIN' : w === 'CPU' ? opp + ' WINS' : 'DRAW';
    mode = 0;
    all();
    t2 = setTimeout(settle, 450);
  }
  // the bottle caps move, then the win sound, then the results
  function settle(): void {
    let m: number;
    t2 = 0;
    rdelta = 0;
    if (rout === 'PLAYER') {
      rdelta = ante;
      funds += ante;
      oppFunds -= ante;
      if (oppFunds < 0) oppFunds = 0;
    } else if (rout === 'CPU') {
      rdelta = -ante;
      funds -= ante;
      if (funds < 0) funds = 0;
      oppFunds += ante;
    }
    m = funds < oppFunds ? funds : oppFunds;
    if (funds < 10 || m < 10) ante = 0;
    else if (ante > m) ante = m;
    aIdle();
    ready = 0;
    ld('RES.JS', { o: rout, d: rdelta } as CaravanResultArg);
  }
  // ------------------------------------------------------------ the player's moves
  function bad(m: string): void {
    say(m, 1);
  }
  function menuOpen(m: number): void {
    mode = m;
    sel = 0;
    Pip.playSound('SELECT');
    all();
  }
  function backMenu(): void {
    mode = 1;
    sel = 0;
    ti = 0;
    fcu = 0;
    fba = -1;
    msg = 'YOUR TURN';
    all();
  }
  // the caravan that the number card can go to, from lane f in direction s (0: that lane itself)
  function nextLane(card: number, f: number, s: number): number {
    let l = f;
    while (l >= 0 && l < 3 && !canPlay(sd[0], l, card)) l += s;
    return l;
  }
  function cards(b: number): number {
    let n = 0;
    for (let i = 0; i < 3; i++) n += nCount(sd[b].c[i]);
    return n;
  }
  function target(): void {
    const c = sd[fbd ? 1 : 0].c;
    let r = fcu;
    fba = -1;
    for (let i = 0; i < 3; i++) {
      const n = nCount(c[i]);
      if (r < n) {
        fln = i;
        fba = nthN(c[i], r);
        return;
      }
      r -= n;
    }
  }
  function drop(n: number | boolean): void {
    // the played card leaves the hand, a new one is drawn
    sd[0].h.splice(hi, 1);
    if (n) draw1(sd[0]);
    if (hi >= sd[0].h.length) hi = Math.max(0, sd[0].h.length - 1);
  }
  function confirm(): void {
    const c = sd[0].h[hi],
      op = opening(sd[0]);
    if (mode === 6) {
      if (sel === 0) {
        if (op) {
          bad('INVALID OPENING');
          return;
        }
        if (!sd[0].c[ti].length) {
          mode = 5;
          msg = 'EMPTY CARAVAN';
          Pip.playSound('SCROLL');
          all();
          return;
        }
        while (sd[0].c[ti].length) sd[0].c[ti].pop();
        sd[0].d[ti] = 0;
        ti = 0;
        mode = 0;
        msg = 'CARAVAN DISBANDED';
        after(1);
        return;
      }
      Pip.playSound('SELECT');
      mode = 5;
      all();
      return;
    }
    if (sel === 1) {
      mode = 0;
      drop(1);
      msg = 'CARD DISCARDED';
      after(1);
      return;
    }
    if (sel === 2) {
      Pip.playSound('SELECT');
      mode = 0;
      all();
      return;
    }
    if (c === undefined) return;
    if (op && !isN(c)) {
      bad('INVALID OPENING');
      return;
    }
    if (!op && !isN(c)) {
      mode = 3;
      sel = 0;
      fbd = fln = fcu = 0;
      fba = -1;
      msg = 'SELECT BOARD';
      Pip.playSound('SELECT');
      all();
      return;
    }
    const l = nextLane(c, 0, 1);
    if (l > 2) {
      msg = 'NO VALID CARAVAN';
      Pip.playSound('SCROLL');
      all();
      return;
    }
    mode = 2;
    ti = l;
    msg = 'SELECT CARAVAN';
    all();
  }
  function press(): void {
    const c = sd[0].h[hi],
      op = opening(sd[0]);
    if (mode === 0) {
      if (sd[0].h.length) menuOpen(1);
      return;
    }
    if (mode === 5) {
      menuOpen(6);
      return;
    }
    if (mode === 1 || mode === 6) {
      confirm();
      return;
    }
    if (mode === 2) {
      if (c === undefined || !canPlay(sd[0], ti, c)) {
        mode = 1;
        sel = 0;
        msg = op ? 'INVALID OPENING' : 'INVALID PLAY';
        Pip.playSound('SCROLL');
        all();
        return;
      }
      mode = 0;
      playNum(sd[0], ti, c);
      ti = 0;
      drop(!op);
      msg = 'CARD PLAYED';
      after(0);
      return;
    }
    if (mode === 3) {
      if (sel === 2) {
        backMenu();
        return;
      }
      fbd = sel;
      if (!cards(fbd)) {
        bad('INVALID TARGET');
        return;
      }
      mode = 4;
      fcu = 0;
      target();
      msg = 'TARGET CARD';
      Pip.playSound('SELECT');
      all();
      return;
    }
    if (mode === 4) {
      if (c === undefined || fba < 0 || !playFace(fbd ? 1 : 0, fln, fba, c)) {
        bad('INVALID TARGET');
        return;
      }
      mode = 0;
      fba = -1;
      drop(1);
      msg = 'CARD PLAYED';
      after(0);
    }
  }
  function turnKnob(d: number): void {
    const n = sd[0].h.length,
      s = d > 0 ? 1 : -1;
    let l: number;
    if (mode === 0) {
      if (!n) return;
      if (d < 0 && hi === 0) {
        mode = 5;
        ti = 2;
        msg = 'YOUR TURN';
        Pip.playSound('SCROLL');
        all();
        return;
      }
      if (d > 0 ? hi >= n - 1 : 0) return;
      hi += s;
      Pip.playSound('SCROLL');
      hand();
      fl();
    } else if (mode === 1 || mode === 3 || mode === 6) {
      sel += s;
      if (sel < 0) sel = mode === 6 ? 1 : 2;
      if (sel > (mode === 6 ? 1 : 2)) sel = 0;
      Pip.playSound('SCROLL');
      popup();
      fl();
    } else if (mode === 5) {
      if (d > 0) {
        if (ti < 2) ti++;
        else {
          mode = 0;
          ti = 0;
          hi = 0;
          msg = 'YOUR TURN';
          Pip.playSound('SCROLL');
          all();
          return;
        }
      } else if (ti > 0) ti--;
      else return;
      Pip.playSound('SCROLL');
      lanes();
      fl();
    } else if (mode === 2) {
      l = nextLane(sd[0].h[hi], ti + s, s);
      if (l < 0 || l > 2) {
        mode = 1;
        sel = 0;
        ti = 0;
        msg = 'YOUR TURN';
        Pip.playSound('SCROLL');
        all();
        return;
      }
      ti = l;
      Pip.playSound('SCROLL');
      lanes();
      fl();
    } else if (mode === 4) {
      l = cards(fbd);
      if (!l) {
        bad('INVALID TARGET');
        return;
      }
      fcu += s;
      if (fcu < 0) fcu = l - 1;
      if (fcu >= l) fcu = 0;
      target();
      Pip.playSound('SCROLL');
      lanes();
      fl();
    }
  }

  // ------------------------------------------------------------ wheels
  function key(d: number): void {
    if (!ready || fin || turn) return;
    if (!d) press();
    else turnKnob(d);
  }
  function rm(): void {
    gone = 1;
    ready = 0;
    if (t1) clearTimeout(t1);
    if (t2) clearTimeout(t2);
    t1 = t2 = 0;
    aIdle();
    sd = 0 as never;
  }
  begin();
  return { k: key, rm: rm };
});
