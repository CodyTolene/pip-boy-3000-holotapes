/**
 * The game core: the screen, text, pictures, menus and the loaders for the
 * scenes. The launcher evals CORE, CORE2 and CORE3 in its own scope, in that
 * order, so they share names. The scenes in ART.pak share them too.
 *
 * `Z`, `cur`, `PF`, `M` and `BN` are set to undefined by `unhook()` in CORE3.
 */
'ram';
declare let ZT_TCPS: number | undefined;

const OX = 40,
  OY = 10;
let G: ZionTrailCanvas = {
  setColor(t: number): ZionTrailCanvas {
    'ram';
    return (h.setColor(t), G);
  },
  clear(): ZionTrailCanvas {
    'ram';
    return (h.clearRect(OX, OY, OX + 399, OY + 299), G);
  },
  fillRect(t: number, r: number, e: number, n: number): ZionTrailCanvas {
    'ram';
    return (h.fillRect(t + OX, r + OY, e + OX, n + OY), G);
  },
  drawRect(t: number, r: number, e: number, n: number): ZionTrailCanvas {
    'ram';
    return (h.drawRect(t + OX, r + OY, e + OX, n + OY), G);
  },
  drawLine(t: number, r: number, e: number, n: number): ZionTrailCanvas {
    'ram';
    return (h.drawLine(t + OX, r + OY, e + OX, n + OY), G);
  },
  drawImage(t: ZionTrailSprite, r: number, e: number): ZionTrailCanvas {
    'ram';
    if (void 0 === t.lz) h.drawImage(t as GraphicsImageObject, r + OX, e + OY);
    else
      try {
        const n = t.width,
          a = 3 & n ? (1 & n ? 4 : 2) : 1,
          o = Math.max(a, ((1600 / n) | 0) - (((1600 / n) | 0) % a));
        for (let a = 0; a < t.height; a += o) {
          const s = Math.min(o, t.height - a);
          PF!.seek(t.lz + ((a * n) >> 2));
          const c = PF!.read((n * s + 3) >> 2);
          if (!c || c.length < (n * s + 3) >> 2) break;
          h.drawImage(
            {
              width: n,
              height: s,
              bpp: 2,
              transparent: t.transparent,
              palette: PIC4,
              buffer: c,
            },
            r + OX,
            e + OY + a,
          );
        }
      } catch (t) {}
    return G;
  },
  flip(): void {
    'ram';
    (h.flip(), (Pip.lastFlip = getTime()));
  },
};
// @ts-expect-error the game core declares its own fs, as the launcher does
const fs = require('fs'),
  DIR = 'HOLO/ZIONTRAIL/';
let NB: number,
  NT: Int32Array,
  FM = '',
  FW = '';
try {
  ((NB = fs.statSync(DIR + 'ZNAT.BIN')!.size),
    NB > 100 ? (NT = new Int32Array(833)) : (NB = 0));
} catch (t) {
  NB = 0;
}
const NM: Record<number, string> = {
    16: 'Eyebot',
    17: 'Dogmeat',
    18: 'BoS Outcast',
    19: 'Roxie',
    20: 'Calloway',
    21: 'Tilly Torque',
    22: 'Magpie',
  },
  MN = 'JanFebMarAprMayJunJulAugSepOctNovDec',
  MEL = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31],
  S0 = [59, 90, 120, 151, 181],
  pull = (t: number): number => (t > 1 ? 1 : t ? 0.8 : 0.6),
  PC: Array<[string, number, number]> = [
    ['Steady', 20, 0],
    ['Hustle', 28, 1],
    ['Forced march', 36, 3],
  ],
  RT: Array<[string, number, number]> = [
    ['Full', 2.1, 2],
    ['Half', 1.4, 0],
    ['Scraps', 0.7, -2],
  ],
  WX: Array<[string, number]> = [
    ['Clear', 1],
    ['Dust storm', 0.7],
    ['Rain', 0.8],
    ['Rad storm', 0.8],
  ],
  LEN = 2e3,
  LB = [300, 700, 1200, 1600, 1900, 2e3],
  CW = 300,
  RB = ['02', '06', '09', '13', '17', '23'],
  STS =
    '0|Capital Wasteland|c|S01\n90|Allegheny Ridge|s|S03\n190|The Pitt|p|S04\n280|Ohio River|r|S05\n470|Midwest Waystation|w|S07\n680|Mississippi River|r|S08\n830|Missouri River|r|S10\n1000|Prairie Trading Post|w|S11\n1080|Crossroads|x|CROSSA\n1150|Dust Basin|s|S12\n1260|Front Range Waystation|w|S14\n1400|High Pass|s|S15\n1540|Continental Divide Camp|s|S16\n1650|Green River|r|S18\n1700|Crossroads|x|CROSSB\n1760|Salt Flats Waystation|w|S19\n1790|Provo Bay|s|S51\n1830|Nephi|w|S52\n1860|New Canaan Ruins|w|S20\n1925|La Verkin Ford|r|S21\n1965|Springdale Gate|f|S22\n2000|Zion Canyon|z|WIN\n',
  ST = (t: number): ZionTrailStop | undefined => {
    'ram';
    let r = 0;
    for (; t-- > 0 && r < STS.length;) r = STS.indexOf('\n', r) + 1;
    if (r >= STS.length) return;
    const e: Array<string | number> = STS.substring(
      r,
      STS.indexOf('\n', r),
    ).split('|');
    return ((e[0] = +e[0]), e as ZionTrailStop);
  },
  ZI = 21,
  ap = (t: ZionTrailStop): string => t[3];
let Z: ZionTrailState = void 0 as never,
  cur!: ZionTrailScreen,
  qk: number | undefined,
  sc0 = 0,
  run = 0,
  tk: number | undefined,
  fl: number | undefined,
  fi = 0,
  hp: number | undefined,
  hd = 0,
  lk = 0,
  lk2 = 0,
  ex: number | undefined;
const rnd = (t: number): number => Math.floor(Math.random() * t),
  rr = (t: number, r: number): number => t + rnd(r - t + 1),
  ZQ: string[] = [];
let ZL: Record<string, number> = {},
  ZEN = 0;
const ZGO = (t: string | ZionTrailCall, r?: ZionTrailArg[]): void =>
    'string' == typeof t
      ? ld(t.slice(0, t.indexOf(':')), t.slice(t.indexOf(':') + 1), r || [])
      : t.apply(0, r || []),
  zp =
    (t: string, r: string, e?: ZionTrailArg[]): (() => void) =>
    (): void =>
      ld(t, r, e),
  zg =
    (t: string | ZionTrailCall, r?: ZionTrailArg[]): (() => void) =>
    (): void =>
      ZGO(t, r);
function ZTK(t: string, r: string, e?: ZionTrailArg[]): void {
  'ram';
  ld('talk', 'zt', [t, r, e || []]);
}
const pd = (t: string, r: number): string =>
    (t + '                    ').slice(0, r),
  live = (): number[] => Z.q.map((t, r) => r).filter((t) => Z.h[t] > 0),
  K = (t: number): number => 0 | Z.pk[t],
  am = (t: number): number => Math.round(t * (1 + 0.25 * K(3))),
  cf = (t: number): number => Math.round(t * (1 + 0.2 * K(4))),
  ration = (t: number): number => Math.round(t * RT[Z.rt][1]),
  mouths = (): number =>
    live().reduce((t, r) => t + (16 == Z.q[r] ? 0 : 17 == Z.q[r] ? 0.5 : 1), 0),
  fdays = (t: number): number => Math.floor(t / Math.max(1, ration(mouths()))),
  leg = (): number => {
    'ram';
    for (let t = 0; t < 6; t++) if (Z.m < LB[t]) return t;
    return 5;
  };
function dt(t: ZionTrailDate): number[] {
  'ram';
  let r = (S0[t.s] + t.d) % 365,
    e = 0;
  for (; r >= MEL[e];) r -= MEL[e++];
  return [e, r + 1];
}
const dts = (t: ZionTrailDate): string => {
  'ram';
  const r = dt(t);
  return MN.substr(3 * r[0], 3) + ' ' + r[1];
};
function T(
  t: string,
  r: number,
  e: number,
  n: number,
  a: number,
  o: number,
): void {
  'ram';
  h.setFont('Monofonto' + n)
    .setColor(a)
    .setFontAlign(o, 0)
    .drawString(t, r + OX, e + OY);
}
const HT = 3;
// @ts-expect-error FlappyRoach's GLOBALS.d.ts also declares a global H
function H(t: string): void {
  'ram';
  (G.clear(), T(t, 200, 26, 23, 3, 0), G.setColor(2).drawLine(48, 44, 352, 44));
}
function wl(t: string, r: number): string[] {
  'ram';
  h.setFont('Monofonto' + r);
  const e: string[] = [];
  return (
    t
      .split('\n')
      .forEach((t) => h.wrapString(t, 304).forEach((t) => e.push(t))),
    e
  );
}
function lines(t: string): number {
  return wl(t, 16).length;
}
const TYP = 'number' == typeof ZT_TCPS ? ZT_TCPS : 2;
let tmr: number | void;
function ty(t: ZionTrailTypewriter, r?: number): void {
  'ram';
  let e = 0;
  t.e.forEach((n) => {
    'ram';
    const a = n[0].length;
    (t.s > e &&
      (void 0 === r || r < e + a) &&
      T(n[0].slice(0, t.s - e).padEnd(a), n[1], n[2], n[3], n[4], n[5]),
      (e += a));
  });
}
function twf(t: number, r?: string): void {
  'ram';
  const e = cur.tw!;
  ((e.y = t),
    (e.t = r || 'Press left wheel'),
    e.s >= e.n && G.setColor(0).fillRect(0, t - 10, 399, t + 10),
    T(e.s < e.n ? 'Press left wheel to skip' : e.t, 200, t, 16, 2, 0));
}
function txs(t: number, r?: number): void {
  'ram';
  const e = cur.tw!,
    n = e.s;
  ((e.s = Math.min(t, e.n)),
    ty(e, n),
    e.s >= e.n && (tmr && (tmr = clearInterval(tmr)), twf(e.y!, e.t)),
    r && G.flip());
}
const tyk = (t: ZionTrailTypewriter, r: number, e: number): number =>
  r * Math.round((1e3 * (getTime() - t.t0!)) / e);
function sk(): number | undefined {
  'ram';
  const t = cur.tw;
  if (t && t.s < t.n) return (txs(t.n, 1), 1);
}
function twl(t: ZionTrailTextLine[], r: string, e?: number): void {
  'ram';
  let n = cur.tw!;
  if (!n || n.x !== r) {
    let a = 0;
    (t.forEach((t) => (a += t[0].length)),
      (n = cur.tw = { x: r, e: t, n: a, s: !e && TYP > 0 ? 0 : a }),
      tmr && clearInterval(tmr),
      n.s < a &&
        ((n.t0 = getTime()),
        (tmr = setInterval(() => {
          'ram';
          cur && cur.tw === n
            ? tyk(n, TYP, 100) > n.s &&
              !(
                (global as ZionTrailGlobal).ZN &&
                (global as ZionTrailGlobal).ZN.W &&
                (global as ZionTrailGlobal).ZN.W(n)
              ) &&
              txs(tyk(n, TYP, 100))
            : tmr && (tmr = clearInterval(tmr));
        }, 100))));
  }
  ty(n);
}
function L(t: string, r: number, e: number, n: number, a?: number): void {
  'ram';
  twl(
    wl(t, e).map((t, a): ZionTrailTextLine => [
      t,
      48,
      r + a * (16 == e ? 19 : 22),
      e,
      n,
      -1,
    ]),
    t,
    a,
  );
}
let SP: Record<string, ZionTrailSprite> = {},
  BN: string = void 0 as never,
  M: ZionTrailMini | undefined = void 0;
const RDB: Record<number, Uint8Array> = {
    4: new Uint8Array(4),
    36: new Uint8Array(36),
  },
  rd = (t: ZionTrailFile, r: number): Uint8Array => {
    'ram';
    const e = t.read(r) || '',
      n = RDB[r];
    for (let t = 0; t < r; t++) n[t] = 0 | e.charCodeAt(t);
    return n;
  };
let LS: string | undefined,
  OF: number,
  PF: ZionTrailFile | undefined,
  NW = '';
const cl = (t: ZionTrailFile): void => {
  t !== PF && t.close();
};
function ix(
  t: ZionTrailFile,
  r: string,
  e: number,
  n?: number,
  a?: number,
): string | 0 {
  'ram';
  let o: string | undefined,
    s = -1,
    c = 0 | a!;
  for (; c < e && s < 0; c += 224)
    (t.seek((0 | n!) + c),
      (o = t.read(256)),
      (s = o ? o.indexOf('\n' + r + ' ') : -1),
      s >= 0 && (s + r.length + 14 > o!.length || c + s >= e) && (s = -1));
  return ((ix.q = c - 224), s < 0 ? 0 : o!.substr(s + r.length + 2, 12));
}
// ix.q is where the search stopped, so it can continue from there.
declare namespace ix {
  let q: number;
}
function op(t: string): ZionTrailFile {
  'ram';
  if (!LS) {
    LS = ' ';
    try {
      LS += (fs.readdir(DIR + 'MYART') || []).join(' ') + ' |';
    } catch (t) {}
  }
  if (LS.indexOf(' ' + t + '.IMG ') >= 0)
    return E.openFile(DIR + 'MYART/' + t + '.IMG', 'r') as ZionTrailFile;
  const r = PF || (PF = E.openFile(DIR + 'ART.PAK', 'r') as ZionTrailFile),
    e = ix(r, t, 4096);
  if (!e) throw 0;
  return (r.seek((OF = parseInt(e, 10))), r);
}
function art(t: string, r: number, e: number): number | undefined {
  'ram';
  try {
    if (
      !M &&
      (global as ZionTrailGlobal).ZN &&
      (global as ZionTrailGlobal).ZN.B &&
      (global as ZionTrailGlobal).ZN.B(
        t,
        r,
        e,
        PF || (PF = E.openFile(DIR + 'ART.PAK', 'r') as ZionTrailFile),
        ix,
      )
    )
      return 1;
    const n = op(t);
    let a = r;
    for (let t = 0; t < 2; t++) {
      const t = n.read(3) || '',
        r = [t.charCodeAt(0), t.charCodeAt(1), t.charCodeAt(2)],
        o = r[0] >> 2,
        s = Math.max(1, (500 / o) | 0);
      if (2 != r[2]) break;
      for (let t = 0; t < r[1]; t += s) {
        const c = Math.min(s, r[1] - t),
          i = n.read(o * c) || '';
        if (i.length < o * c) break;
        G.drawImage(
          { width: r[0], height: c, bpp: 2, palette: PIC4, buffer: i },
          a,
          e + t,
        );
      }
      a += r[0];
    }
    (n === PF &&
      (global as ZionTrailGlobal).ZN &&
      (global as ZionTrailGlobal).ZN.s &&
      (global as ZionTrailGlobal).ZN.s!(n, r, e),
      cl(n));
  } catch (t) {}
}
const PIC4 = new Uint16Array([0, 1, 2, 3]),
  NS: ZionTrailSprite = {
    width: 1,
    height: 1,
    bpp: 2,
    transparent: 1,
    palette: PIC4,
    buffer: '\0',
  },
  spK = (t: string): ZionTrailSprite => sp(t, 1);
function sp(t: string, r?: number): ZionTrailSprite {
  'ram';
  if (SP[t]) return SP[t];
  const e =
    !r &&
    !M &&
    (global as ZionTrailGlobal).ZN &&
    (global as ZionTrailGlobal).ZN.S &&
    (global as ZionTrailGlobal).ZN.S(
      t,
      PF || (PF = E.openFile(DIR + 'ART.PAK', 'r') as ZionTrailFile),
      ix,
    );
  if (e) return e;
  let n = NS;
  try {
    const r = op(t),
      e = rd(r, 4);
    if (130 == e[2] && e[3] < 2) {
      const t = (e[0] * e[1] + 3) >> 2;
      if ((M || t > 700) && r === PF)
        n = {
          width: e[0],
          height: e[1],
          bpp: 2,
          transparent: e[3],
          palette: PIC4,
          lz: OF + 4,
        };
      else {
        const a = r.read(t);
        a &&
          a.length >= t &&
          (n = {
            width: e[0],
            height: e[1],
            bpp: 2,
            transparent: e[3],
            palette: PIC4,
            buffer: a,
          });
      }
      if (
        n !== NS &&
        r === PF &&
        (global as ZionTrailGlobal).ZN &&
        (global as ZionTrailGlobal).ZN.d
      ) {
        r.seek(OF + 4 + t);
        const e = r.read(4);
        e &&
          255 == e.charCodeAt(0) &&
          (r.seek(OF + 4 + t),
          (n.z = r.read(e.charCodeAt(2) + 256 * e.charCodeAt(3))));
      }
    }
    cl(r);
  } catch (t) {}
  return M ? (SP[t] = n) : n;
}
const PIC: Record<number, string> = {
  16: 'EYE_',
  17: 'DOG_',
  18: 'STL_',
  19: 'ROX_',
};
function sx(t: string, r: number, e: number): void {
  'ram';
  const n = sp(t);
  G.drawImage(n, r - (n.width >> 1), e - n.height);
}
const pn = (t: number): string =>
    t ? PIC[Z.q[t]] : ['TRD_', 'MEC_', 'SCV_'][Z.bg],
  pq = (t: number, r: string): string =>
    'AC' == r && 1 != t && Z.wp[t] && !Z.wp[t][2] ? 'FT' : r,
  SHC: Record<string, ZionTrailSprite> = {};
function shd(t: string, r: number, e: number): void {
  'ram';
  const n = SHC[t] || (SHC[t] = sp('SH_' + t));
  G.drawImage(n, r - (n.width >> 1), e + (n.height >> 1) - 1 - n.height);
}
function grp(t: ZionTrailGroupItem[]): void {
  'ram';
  (t.forEach((t) => shd(t[3], t[1], t[4] || t[2])),
    t.sort((t, r) => t[2] - r[2]).forEach((t) => sx(t[0], t[1], t[2])));
}
const bk = (): number | undefined => art(BN, 28, 8),
  ah = (t: string | string[], r: string): ZionTrailHeading => {
    'ram';
    const e: ZionTrailHeading = (): void => {
      'ram';
      (G.clear(),
        Array.isArray(t)
          ? (art('RAIDBG', 28, 8),
            t.forEach((r, e) =>
              sx(r, 200 + 96 * (e - (t.length - 1) / 2), 152),
            ))
          : art(t, 28, 8),
        T(r, 200, 174, 23, 3, 0),
        G.setColor(2).drawLine(48, 190, 352, 190));
    };
    return ((e.s = 1), e);
  };
function draw(): void {
  'ram';
  try {
    G &&
      cur &&
      (cur.t0 || ((cur.t0 = 1), (sc0 = getTime())), cur.d(), G.flip());
  } catch (t) {
    oops(t);
  }
}
const items = (): string[] =>
    'function' == typeof cur.it ? cur.it() : cur.it!,
  more = (t: string, r?: string): string =>
    r && t.length + r.length < 44 ? t + '   ' + r : t;
function dMenu(): void {
  'ram';
  (qk && cur.hv && cur.hd && cur.hd.s
    ? G.setColor(0).fillRect(0, 196, 399, 299)
    : (cur.hd ? cur.hd() : (H as never as ZionTrailTitle)(cur.t!),
      (cur.hv = 1)),
    (qk = 0));
  const t = items(),
    r = t.length,
    e = cur.hd && cur.hd.s,
    n = cur.rw || (e ? 3 : 7),
    a = cur.y0 || (e ? 208 : 64),
    o = E.clip(cur.c! - Math.min(3, n - 1), 0, Math.max(0, r - n));
  for (let e = 0; e < n && o + e < r; e++) {
    const r = a + 22 * e,
      n = o + e == cur.c;
    (n &&
      G.setColor(1)
        .fillRect(40, r - 10, cur.w || 360, r + 10)
        .setColor(2)
        .drawRect(40, r - 10, cur.w || 360, r + 10),
      T(t[o + e], 48, r, cur.fs || 18, n ? HT : 3, -1));
  }
  const s = r - o - n,
    c = a + 22 * (n - 1);
  if (r > n) {
    const t = c - a - 6,
      e = a + 3 + Math.round((t * o) / r);
    (G.setColor(2).drawLine(384, a + 3, 384, c - 3),
      G.setColor(3).fillRect(
        382,
        e,
        386,
        e + Math.max(6, Math.round((t * n) / r)),
      ));
  }
  G.setColor(3);
  for (let t = 0; t < 7; t++)
    (o > 0 && G.fillRect(384 - t, a - 6 + t, 384 + t, a - 6 + t),
      s > 0 && G.fillRect(384 - t, c + 6 - t, 384 + t, c + 6 - t));
  const i = 'function' == typeof cur.n ? cur.n() : cur.n;
  if (i && !e) {
    h.setFont('Monofonto16');
    let t = 236;
    h.wrapString(i, 304).forEach((r) => {
      'ram';
      (T(r, 48, t, 16, 2, -1), (t += 19));
    });
  }
  T(
    cur.h ||
      (e &&
        i &&
        more(
          i,
          r > n
            ? (o > 0 ? o + ' above' + (s > 0 ? ', ' : '') : '') +
                (s > 0 ? s + ' below' : '')
            : '',
        )) ||
      (r > n
        ? (o > 0 ? o + ' more above' + (s > 0 ? ', ' : '') : '') +
          (s > 0 ? s + ' more below' : '') +
          ': turn a wheel'
        : 'Turn a wheel   Press left wheel to pick'),
    200,
    276,
    16,
    2,
    0,
  );
}
function mA(t: number): void {
  'ram';
  if (t) {
    const r = items().length;
    ((cur.c = (cur.c! + t + r) % r), (qk = 1), draw());
  } else cur.f!(cur.c!);
}
function mB(t: number): void {
  'ram';
  cur.k2 ? (cur.k2(t, cur.c!), (qk = 1), draw()) : mA(t);
}
function menu(
  t: string,
  r: string[] | (() => string[]),
  e: (index: number) => void,
  n?: Partial<ZionTrailScreen>,
): void {
  'ram';
  if (((cur = { t: t, it: r, f: e, c: 0, d: dMenu, a: mA, b: mB }), n))
    for (const t in n) (cur as ZionTrailBag)[t] = (n as ZionTrailBag)[t];
  draw();
}
function page(
  t: string,
  r: string,
  e: () => void,
  n?: number,
  a?: string | string[],
): void {
  'ram';
  ((cur = {
    d() {
      'ram';
      (a && lines(r) < 5
        ? (ah(a, t)(), L(r, 203, n || 16, 3))
        : ((H as never as ZionTrailTitle)(t),
          L(r, 64, n || (a || lines(r) > 7 ? 16 : 18), 3)),
        twf(276));
    },
    a(t) {
      'ram';
      t || sk() || e();
    },
    b() {
      // no top wheel on this screen
    },
  }),
    draw());
}
const pg = (t: string, r: string, e: () => void, n?: string | string[]): void =>
  page(t, r, () => (Z.h[0] <= 0 ? ld('end', 'over') : e()), 0, n);
function logo(): void {
  'ram';
  (musicPlay(0),
    (cur = {
      d() {
        'ram';
        (G.clear(),
          art('LOGO', 28, 14),
          T('Press left wheel', 200, 278, 16, 2, 0));
      },
      a(t) {
        t || ld('start', 'mainMenu');
      },
      b() {
        // no top wheel on this screen
      },
    }),
    draw());
}
