import type { CaravanCore, CaravanScene } from './TYPES';

declare const D: string;
declare const tx: CaravanCore['tx'];
declare const fl: CaravanCore['fl'];
declare const ld: CaravanCore['ld'];
declare const cfgGet: CaravanCore['cfgGet'];
declare const cfgSet: CaravanCore['cfgSet'];

/*
 * CARAVAN - APPLY scene: the volume of the music is written into the music file (the volume bytes of each block).
 * It runs before a match, only when the music level in VOLUME_SOUND.CFG is not the one the file has (character 8 of the file).
 * It takes about 5 seconds. Then the match starts.
 */
(function (): CaravanScene {
  const MF = D + 'LAZY_DAYZ-TIRED.WAV',
    HS = 2436;
  let c = cfgGet(),
    t = c[7],
    lf: EspruinoFile | 0 = 0,
    mf: EspruinoFile | 0 = 0,
    hdr: string | Uint8Array | undefined | 0 = 0,
    on: string | Uint8Array | undefined | 0 = 0,
    ph = 0,
    b = 0,
    T = 0,
    old = 0,
    flg = 0,
    end = 0;
  function dots(): void {
    h.clear();
    tx('RE-ADJUSTING VOLUME' + '...'.substr(0, ph + 1), 240, 160, 16, 2, 0);
    fl();
    ph = (ph + 1) % 3;
  }
  function finish(ok: number): void {
    if (end) return;
    end = 1;
    if (T) clearTimeout(T);
    T = 0;
    try {
      lf && lf.close();
    } catch (e) {}
    try {
      mf && mf.close();
    } catch (e) {}
    lf = mf = 0;
    if (flg) {
      try {
        E.setFlags({ unsyncFiles: old });
      } catch (e) {}
    }
    if (ok) {
      c[8] = t;
      cfgSet(c);
    }
    hdr = on = 0;
    ld('GAME.JS');
  }
  function step(): void {
    const t0 = getTime(),
      e = Math.min(b + 16, 812);
    let d: number;
    T = 0;
    if (end) return;
    dots();
    try {
      while (b < e) {
        (mf as EspruinoFile).seek(94 + b * 1024);
        if ((mf as EspruinoFile).write((hdr as string).substr(b * 3, 3)) !== 3)
          throw 'write';
        b++;
      }
      if (b < 812) {
        d = 100 - (getTime() - t0) * 1000;
        T = setTimeout(step, d < 1 ? 1 : d);
        return;
      }
      (mf as EspruinoFile).seek(94 + 3 * 1024);
      if ((mf as EspruinoFile).write(on as string) !== 1024) throw 'onset';
      finish(1);
    } catch (e) {
      finish(0);
    }
  }
  try {
    lf = E.openFile(D + 'CARAVAN_VOLUME.BIN', 'r');
    lf.seek(t * HS);
    hdr = lf.read(HS);
    lf.seek(HS * 16 + t * 1024);
    on = lf.read(1024);
    lf.close();
    lf = 0;
    if (!hdr || hdr.length !== HS || !on || on.length !== 1024) throw 'short';
    mf = E.openFile(MF, 'r+');
    if (!mf) throw 'open';
    try {
      old = E.getFlags().unsyncFiles ? 1 : 0;
      E.setFlags({ unsyncFiles: 1 });
      flg = 1;
    } catch (e) {}
    T = setTimeout(step, 1);
  } catch (e) {
    T = setTimeout(function () {
      finish(0);
    }, 1);
  }
  return {
    k: function () {},
    rm: function () {
      end = 1;
      if (T) clearTimeout(T);
      T = 0;
      try {
        lf && lf.close();
      } catch (e) {}
      try {
        mf && mf.close();
      } catch (e) {}
    },
  };
});
