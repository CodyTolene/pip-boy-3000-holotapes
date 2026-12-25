/**
 * The game core, part 3: the day's food and water, the wheel handlers, leaving
 * the game and the loader for the scenes in ART.pak. Run by the launcher after
 * CORE.ts and CORE2.ts in the same scope, so it uses their names.
 */
declare let RM: (() => void) | undefined;

function stopT(): void {
  'ram';
  (tk && clearTimeout(tk), (tk = void 0));
}
function hurt(t: number, r: number, e: string, n?: number): string {
  'ram';
  return 16 != Z.q[t] || n
    ? ((Z.h[t] = Math.max(0, Z.h[t] - Math.round(1.1 * r * (1 - 0.1 * K(0))))),
      (Z.ca = e),
      Z.h[t] ? 'Health ' + Math.round(Z.h[t]) + ' of 100.' : gone(t, e))
    : 'Eyebot hovers clear.';
}
const gone = (t: number, r: string): string => (
    t && ZQ.push('d' + Z.q[t]),
    NM[Z.q[t]] +
      (16 == Z.q[t]
        ? ' has shut down for good (' + r + ').'
        : ' has died of ' + r + '.')
  ),
  cap = (t: number): number[] => {
    'ram';
    return (
      (t = Math.min(t, live().length)),
      [100 + 100 * t, 30 + 20 * t, 10 + 10 * t]
    );
  };
function bags(): string {
  'ram';
  if (Z.b > 0) return '';
  const t = cap(Z.g),
    r = Math.max(0, Z.f - t[0]),
    e = Math.max(0, Z.a - t[1]),
    n = Math.max(0, Z.w + Z.y - t[2]),
    a = Math.min(Z.y, n),
    o = [];
  return (
    (Z.f -= r),
    (Z.a -= e),
    (Z.y -= a),
    (Z.w -= n - a),
    r && o.push(r + ' lb of food'),
    n && o.push(n + ' water'),
    e && o.push(e + ' ammo'),
    o.length
      ? 'You can carry only so much. You leave ' + o.join(', ') + ' behind.'
      : ''
  );
}
function day(t: number, r: number): string {
  'ram';
  const e = live(),
    n = mouths(),
    a = e.filter((t) => 16 != Z.q[t]).length,
    o = leg(),
    s = dt(Z)[0],
    c: string[] = [],
    i = rnd(100);
  Z.wx = i < 62 ? 0 : i < 77 ? 1 : i < 88 ? 2 : o < 2 || 4 == o ? 3 : 0;
  const l = (s > 8 || s < 2) && (3 == o || 4 == o),
    u = 4 == o && s > 4 && s < 9;
  if ((Z.d++, t)) {
    let sp = PC[Z.pc][1] * pull(Z.b) * WX[Z.wx][1] * (l ? 0.8 : 1);
    ((sp = Math.round(sp * (0.85 + rnd(31) / 100))),
      (Z.m = Math.min(
        Z.m + sp,
        ST(Z.n)![0],
        Z.sp[0] && Z.sp[0][0] > Z.m ? Z.sp[0][0] : LEN,
      )));
  }
  const h = ration(n),
    f = n
      ? Math.max(1, Math.round(0.9 * n - (1 & Z.d ? 0.5 : 0))) * (u ? 2 : 1)
      : 0,
    m = Z.f < h,
    d = Z.w + Z.y < f,
    p = Z.f,
    w = Z.w + Z.y,
    S = m ? Math.ceil((8 * (h - p)) / h) : 0,
    g = d ? Math.ceil((10 * (f - w)) / f) : 0;
  Z.f = Math.max(0, Z.f - h);
  const y = Z.dk ? Math.min(Z.y, f) : Math.max(0, Math.min(Z.y, f - Z.w)),
    P = f ? y / f : 0;
  ((Z.y -= y),
    (Z.w = Math.max(0, Z.w - (f - y))),
    2 == Z.wx && (Z.y += 6),
    e.forEach((e) => {
      'ram';
      let n = r
          ? RT[Z.rt][2] + 6
          : Math.min(0, RT[Z.rt][2]) - (t ? PC[Z.pc][2] : 0),
        s = '';
      (m && ((n -= S), (s = 'starvation')), d && ((n -= g), (s = 'thirst')));
      const i =
        5 == o
          ? -2
          : 3 == Z.wx
            ? Z.u >= a
              ? 1
              : 3
            : (0 != o && 4 != o) || rnd(4)
              ? 0
              : 1;
      r && (n += Math.round(2 * P));
      let u = i + (K(2) && rnd(3) < K(2) ? 0 : Math.round(P * rnd(2)));
      (u > 0 && K(1) && rnd(4) < K(1) && (u = 0),
        (Z.x[e] = E.clip(Z.x[e] + u, 0, 100)),
        16 == Z.q[e] && (Z.x[e] = 0),
        Z.x[e] >= 100
          ? ((n -= 6), (s = 'radiation'))
          : Z.x[e] >= 50 && ((n -= 2), (s = s || 'radiation')),
        l && Z.u < a && ((n -= 1), (s = s || 'the cold')),
        16 == Z.q[e] && (n = Math.max(0, n)),
        (Z.h[e] = E.clip(Z.h[e] + n, 0, 100)),
        Z.h[e] <= 0 && ((Z.ca = s || 'exhaustion'), c.push(gone(e, Z.ca))));
    }));
  const bk = bags();
  return (
    bk && c.push(bk),
    p > 0 && !Z.f && (c.push('You are out of food!'), ZQ.push('nofood')),
    w > 0 &&
      !(Z.w + Z.y) &&
      (c.push('You are out of water!'), ZQ.push('nowater')),
    c.join('\n')
  );
}
const tm = (): void => ld('travel', 'tmenu'),
  tr = (): void => trail(),
  sb = (): void => ld('stops', 'stop'),
  rb = (): void => ld('stops2', 'river', [Z.n]),
  gk =
    (t: number): (() => void) =>
    (): void =>
      ld('gear', 'gear', [t]),
  IV = (): string => 'Inventory' + (Z.ql ? ' & Quests' : ''),
  FILL = 'Fill water (2 caps)',
  dd = (): string => {
    'ram';
    const t = day(0, 0);
    return t ? '\n' + t : '';
  },
  xb = (t: number): number => ('CROSSB' == ST(t)![3] ? 1 : 0),
  XK = (t: number): string => 'k' + 'ab'[xb(t)],
  XX = (t: number): string => 'x' + 'ab'[xb(t)];
function onK1(t: number, r?: boolean): void {
  'ram';
  const e = getTime();
  if (!(e - lk < 0.03) && ((lk = e), cur))
    return t
      ? (clk(1, t), void cur.a(t > 0 ? 1 : -1))
      : void (r || e - sc0 < 0.2 || cur.a(0));
}
function onK2(t: number): void {
  'ram';
  const r = getTime();
  r - lk2 < 0.03 || ((lk2 = r), cur && t && (clk(2, t), cur.b(t > 0 ? 1 : -1)));
}
function unhook(): void {
  'ram';
  (fl && clearInterval(fl),
    (fl = void 0),
    tk && clearTimeout(tk),
    (tk = void 0),
    hp && clearInterval(hp),
    (hp = void 0),
    ex && clearTimeout(ex),
    (ex = void 0),
    MD.x.stopV && MD.x.stopV(),
    st && clearTimeout(st),
    (st = void 0),
    lt && clearTimeout(lt),
    (lt = void 0),
    wd && clearTimeout(wd),
    (wd = void 0),
    tmr && clearInterval(tmr),
    (tmr = 0),
    (MD.n = ''),
    (MD.x = {}),
    musicStop());
  try {
    M && M.f && M.f.close();
  } catch (t) {}
  (Pip.removeListener('knob1', onK1), Pip.removeListener('knob2', onK2));
  try {
    PF && PF.close();
  } catch (t) {}
  ((PF = void 0),
    (Z = cur = M = BN = void 0 as never),
    (SP = {}),
    h.setClipRect(0, 0, 479, 319),
    (Pip.lastFlip = 0));
  try {
    (global as ZionTrailGlobal).ZN &&
      (global as ZionTrailGlobal).ZN.F &&
      ((global as ZionTrailGlobal).ZN.f(
        11,
        E.getAddressOf((global as ZionTrailGlobal).ZN.P, 1 as never),
        0,
      ),
      (global as ZionTrailGlobal).ZN.F.close(),
      h.clearRect(0, 0, 479, 9).clearRect(0, 310, 479, 319));
  } catch (t) {}
  (delete (global as Partial<ZionTrailGlobal>).ZN, (G = void 0 as never));
}
function exitApp(): void {
  'ram';
  ex ||
    (ex = setTimeout(() => {
      'ram';
      ex = void 0;
      try {
        M && M.f && M.f.close();
      } catch (t) {}
      setTimeout(
        new Function('Pip.changeMenu&&Pip.changeMenu()') as () => void,
        30,
      );
    }, 10));
}
RM = unhook;
const MD: ZionTrailScene = { n: '', x: {}, t: '', p: 0 };
let lt: number | undefined,
  bz = 0;
function rp(): string {
  const t = MD.t + (MD.p > 1 ? '-' + MD.p : ''),
    r = op('CODE'),
    e = OF,
    n = ix(r, t, 2048, e, MD.p > 1 ? MD.q : 0),
    a = ((MD.q = ix.q), n ? parseInt(n.substr(7, 5), 10) : 0);
  let o = process.memory(!1).free,
    s: string | undefined;
  if (
    (n && o < a / 6 + 40 && (o = process.memory().free),
    n && o >= a / 6 + 40 && (r.seek(e + parseInt(n, 10)), (s = r.read(a))),
    !s)
  )
    throw n
      ? 'low memory, ' + o + ' free, ' + ((a / 6 + 40) | 0) + ' needed'
      : 'no file ' + t;
  return s;
}
function lm(): void {
  for (MD.p = 1; MD.p && MD.p < 9;) eval(rp());
}
function bad(t: string, r: string): void {
  ((cur = {
    d() {
      ((H as never as ZionTrailTitle)('Could not load'),
        L(t + ': ' + r, 64, 16, 3),
        T('Press left wheel to leave', 200, 276, 16, 2, 0));
    },
    a(t) {
      t || exitApp();
    },
    b() {
      // no top wheel on this screen
    },
  }),
    draw());
}
function aw(t: () => void, r: number): void {
  let e = 0;
  try {
    e = Pip.audioIsPlaying() ? Pip.audioGetFree() : 0;
  } catch (t) {}
  lt = setTimeout(
    () => {
      lt = void 0;
      try {
        e > 1800 && r < 4 ? aw(t, r + 1) : t();
      } catch (t) {
        oops(t);
      }
    },
    e > 1800 ? 15 : 1,
  );
}
let LT = 0;
const WT: ZionTrailScreen = {
  d() {
    // nothing to draw while a scene loads
  },
  a(t) {
    'ram';
    // a press does nothing at first; after 4 seconds of waiting it opens the Low memory menu
    t || getTime() - LT < 4 || oops('stuck');
  },
  b() {
    // the wheels do nothing while a scene loads
  },
};
let wd: number | undefined,
  LD: [string, string, (ZionTrailArg[] | IArguments)?] | undefined,
  LN: string | undefined,
  WK = 0;
function oops(t: unknown): void {
  'oops' == LN || ld('oops', 's', [t as ZionTrailArg, LD as never]);
}
function ld(t: string, r: string, e?: ZionTrailArg[] | IArguments): void {
  if (('oops' != t && (LD = [t, r, e]), (LN = t), MD.n == t))
    try {
      return MD.x[r].apply(0, e as ZionTrailArg[]);
    } catch (t) {
      return oops(t);
    }
  const k = ++WK;
  (wd && clearTimeout(wd),
    (wd = setTimeout(() => {
      ((wd = void 0), WK == k && oops('stopped'));
    }, 8e3)),
    (LT = getTime()),
    lt && clearTimeout(lt),
    (bz = 1),
    (lt = setTimeout(() => {
      lt = void 0;
      try {
        MD.x.stopV && MD.x.stopV();
      } catch (t) {}
      ((MD.n = ''),
        (MD.x = {}),
        (SP = {}),
        (cur = WT),
        process.memory(),
        aw(() => {
          let n;
          try {
            ((MD.t = t), lm(), (MD.n = t));
          } catch (t) {
            n = t;
          }
          if (n)
            return (
              (bz = 0),
              WK == k && (clearTimeout(wd), (wd = void 0)),
              bad(t, n)
            );
          aw(() => {
            ((bz = 0),
              MD.x[r].apply(0, e as ZionTrailArg[]),
              WK == k && (clearTimeout(wd), (wd = void 0)));
          }, 0);
        }, 0));
    }, 1)));
}
function trail(): void {
  ld('travel', 'trail', arguments);
}
(h.reset().clear(),
  h.setClipRect(OX, OY, OX + 399, OY + 299),
  ld('nat', 'natInit'),
  Pip.onExclusive('knob1', onK1),
  Pip.onExclusive('knob2', onK2));
