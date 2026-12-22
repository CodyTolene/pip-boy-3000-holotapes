/**
 * Music and sound effects. Part of the game core: the launcher evals this file
 * in its own scope, so names from CORE.ts and CORE3.ts are shared.
 */
const MUS = [
    'LAZY_MORNING_COFFEE',
    'PRAIRIE_DOGS',
    'HOT_PURSUIT',
    'STIMPAK-AI-SFX',
    'RADAWAY-AI-SFX',
    'REPAIRWEAPON-AI-SFX',
    'WIN',
    'MYSTERIOUS_STRANGER',
    'GAME_OVER',
    'BOTTLE_CAPS-AI-SFX',
  ],
  MG = '0123334567',
  wv = (t: number): string => DIR + MUS[t] + '.wav',
  SND = DIR + 'SOUND.cfg';
let mq = -1,
  vo: number | undefined,
  st: number | undefined,
  sw = -1,
  tkm = -1,
  sst: string | undefined;
const tks = (): number[] => {
    'ram';
    if (tkm < 0)
      try {
        const t = fs.readdir(DIR.slice(0, -1)) || [];
        // A folder listing is case sensitive. Files installed from the
        // holotape list have upper-case names (.WAV), a card copied by hand
        // may have .wav, so both count.
        ((tkm = 0),
          MUS.forEach(
            (r, e) =>
              (tkm |=
                ((t.indexOf(r + '.wav') >= 0 ||
                  t.indexOf(r + '.WAV') >= 0) as never) << e),
          ));
      } catch (t) {}
    return tkm < 0 ? [] : MUS.map((t, r) => r).filter((t) => (tkm >> t) & 1);
  },
  sset = (): number[][] => {
    'ram';
    if (void 0 === sst)
      try {
        sst = fs.readFileSync(SND) || '';
      } catch (t) {
        sst = '';
      }
    const t = sst || '';
    return MUS.map((r, e) => {
      'ram';
      const n = parseInt(t.charAt(2 * e + 1), 16);
      return ['0' == t.charAt(2 * e) ? 0 : 1, n >= 0 && n <= 15 ? n : 15];
    });
  };
function setv(t: number): void {
  'ram';
  try {
    const r = Pip.settings && Pip.settings.volume,
      e = 'number' == typeof r ? r : 33;
    (void 0 === vo && (vo = e), Pip.setVol(Math.round((e * t) / 15)));
  } catch (t) {}
}
function resv(): void {
  'ram';
  try {
    void 0 !== vo && Pip.setVol(vo);
  } catch (t) {}
  vo = void 0;
}
function musicPlay(t: number, r?: number): number | void {
  'ram';
  const e = sset(),
    n = tks().find((r) => +MG[r] == t && e[r][0] && e[r][1] > 0);
  if (void 0 === n) return r ? 0 : musicStop();
  if ((setv(e[n][1]), n !== mq))
    try {
      (Pip.audioStart(wv(n), { repeat: !0 }), (mq = n));
    } catch (t) {
      musicStop();
    }
}
const DU: Record<number, number> = {},
  dur = (t: number): number => {
    'ram';
    if (DU[t]) return DU[t];
    try {
      return (DU[t] = Math.min(
        7680,
        Math.round(fs.statSync(wv(t))!.size / 8) + 250,
      ));
    } catch (t) {
      return 7680;
    }
  };
function sfx(t: string): void {
  'ram';
  const r = MUS.indexOf(t),
    e: number[] | 0 = r < 0 ? 0 : sset()[r];
  if (e && e[0] && e[1] && !(tks().indexOf(r) < 0)) {
    ((sw = st ? sw : mq < 0 ? -1 : +MG[mq]),
      st && clearTimeout(st),
      (st = void 0),
      musicStop(),
      setv(e[1]));
    try {
      Pip.audioStart(wv(r));
    } catch (t) {
      return resv();
    }
    st = setTimeout(() => {
      'ram';
      ((st = void 0), mq >= 0 || (resv(), sw >= 0 && musicPlay(sw)));
    }, dur(r));
  }
}
function musicStop(): void {
  'ram';
  if (!(mq < 0)) {
    mq = -1;
    try {
      Pip.audioStop();
    } catch (t) {}
    resv();
  }
}
function clk(t: number, r: number): void {
  'ram';
  if (cur.d === dMenu || cur.o)
    try {
      Pip.playSound(2 == t ? 'TAB' : 'SCROLL');
    } catch (t) {}
}
