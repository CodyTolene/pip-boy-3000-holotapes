/**
 * Music and sound effects. Part of the game core: the launcher evals this file
 * in its own scope, so names from CORE.ts and CORE3.ts are shared.
 *
 * A "track" is an index into `MUS`. Music is asked for by "group" (see `MG`),
 * a sound effect by its file name.
 */

/** The sound files in SFX/, without the .wav ending. The index is the track number. */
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
];
/**
 * The group of each track, one digit per track: `musicPlay(group)` plays the
 * first track of that group that is on the card and switched on.
 */
const MG = '0123334567';
/** The path of track `track`'s sound file. */
const wv = (track: number): string => DIR + 'SFX/' + MUS[track] + '.wav';
/**
 * The path of the sound settings file. It holds two characters per track:
 * '0' when the track is switched off, then its volume as a hex digit (0 to F).
 */
const SND = DIR + 'SOUND.cfg';
/** The track playing as music, or -1 when no music plays. */
let mq = -1;
/** The Pip-Boy's own volume from before the game changed it; unset when unchanged. */
let vo: number | undefined;
/** The timer that runs when a sound effect has finished; unset when none plays. */
let st: number | undefined;
/** The music group to go back to after a sound effect, or -1 for none. */
let sw = -1;
/** Which tracks have a file on the card, one bit per track; -1 until looked up. */
let tkm = -1;
/** The text of the sound settings file, once read ('' when there is none). */
let sst: string | undefined;
/** The tracks that have a file on the card. The card is looked at only once. */
const tks = (): number[] => {
  'ram';
  if (tkm < 0)
    try {
      const fileNames = fs.readdir(DIR + 'SFX') || [];
      // A folder listing is case sensitive. Files installed from the
      // holotape list have upper-case names (.WAV), a card copied by hand
      // may have .wav, so both count.
      tkm = 0;
      MUS.forEach(
        (trackName, track) =>
          (tkm |=
            ((fileNames.indexOf(trackName + '.wav') >= 0 ||
              fileNames.indexOf(trackName + '.WAV') >= 0) as never) << track),
      );
    } catch (error) {}
  return tkm < 0
    ? []
    : MUS.map((trackName, track) => track).filter(
        (track) => (tkm >> track) & 1,
      );
};
/**
 * The sound settings, one entry per track: 1 when it is switched on (else 0)
 * and its volume, 0 to 15. A track the file does not mention is on at 15.
 */
const sset = (): number[][] => {
  'ram';
  if (sst === undefined)
    try {
      sst = fs.readFileSync(SND) || '';
    } catch (error) {
      sst = '';
    }
  const settingsText = sst || '';
  return MUS.map((trackName, track) => {
    'ram';
    const volume = parseInt(settingsText.charAt(2 * track + 1), 16);
    return [
      settingsText.charAt(2 * track) == '0' ? 0 : 1,
      volume >= 0 && volume <= 15 ? volume : 15,
    ];
  });
};
/**
 * Sets the volume for a track whose own volume is `trackVolume` (0 to 15), as
 * a share of the Pip-Boy's volume, which is remembered in `vo` the first time.
 */
function setv(trackVolume: number): void {
  'ram';
  try {
    const setting = Pip.settings && Pip.settings.volume,
      systemVolume = typeof setting == 'number' ? setting : 33;
    if (vo === undefined) vo = systemVolume;
    Pip.setVol(Math.round((systemVolume * trackVolume) / 15));
  } catch (error) {}
}
/** Puts the Pip-Boy's volume back to what it was before `setv` changed it. */
function resv(): void {
  'ram';
  try {
    if (vo !== undefined) Pip.setVol(vo);
  } catch (error) {}
  vo = undefined;
}
/**
 * Plays the music of group `group` on repeat, unless it plays already. When
 * the group has no track that is on the card and switched on, the music stops;
 * with `keepMusic` set the music that plays is left alone and 0 is returned.
 */
function musicPlay(group: number, keepMusic?: number): number | void {
  'ram';
  const settings = sset(),
    track = tks().find(
      (candidate) =>
        +MG[candidate] == group &&
        settings[candidate][0] &&
        settings[candidate][1] > 0,
    );
  if (track === undefined) return keepMusic ? 0 : musicStop();
  setv(settings[track][1]);
  if (track !== mq)
    try {
      Pip.audioStart(wv(track), { repeat: true });
      mq = track;
    } catch (error) {
      musicStop();
    }
}
/** The length of each track that has been measured, in milliseconds. */
const DU: Record<number, number> = {};
/**
 * How long track `track` plays, in milliseconds, worked out from the size of
 * its file (8 bytes a millisecond) plus a quarter of a second; 7680 at most,
 * and when the file cannot be measured.
 */
const dur = (track: number): number => {
  'ram';
  if (DU[track]) return DU[track];
  try {
    return (DU[track] = Math.min(
      7680,
      Math.round(fs.statSync(wv(track))!.size / 8) + 250,
    ));
  } catch (error) {
    return 7680;
  }
};
/**
 * Plays the sound effect with the file name `trackName`, when it is on the
 * card and switched on. The music stops for it and starts again afterwards.
 */
function sfx(trackName: string): void {
  'ram';
  const track = MUS.indexOf(trackName),
    setting: number[] | 0 = track < 0 ? 0 : sset()[track];
  if (setting && setting[0] && setting[1] && !(tks().indexOf(track) < 0)) {
    // While another effect still plays, the music to go back to is already
    // in `sw`; the music itself has been stopped by then.
    sw = st ? sw : mq < 0 ? -1 : +MG[mq];
    if (st) clearTimeout(st);
    st = undefined;
    musicStop();
    setv(setting[1]);
    try {
      Pip.audioStart(wv(track));
    } catch (error) {
      return resv();
    }
    st = setTimeout(() => {
      'ram';
      st = undefined;
      // Nothing to do when music was started while the effect played.
      if (!(mq >= 0)) {
        resv();
        if (sw >= 0) musicPlay(sw);
      }
    }, dur(track));
  }
}
/** Stops the music and puts the Pip-Boy's volume back. */
function musicStop(): void {
  'ram';
  if (!(mq < 0)) {
    mq = -1;
    try {
      Pip.audioStop();
    } catch (error) {}
    resv();
  }
}
/**
 * Plays the wheel's click: `wheel` is 1 for the left wheel and 2 for the top
 * one, `direction` the turn (not used). Only menus and screens that ask for it
 * (`cur.o`) click.
 */
function clk(wheel: number, direction: number): void {
  'ram';
  if (cur.d === dMenu || cur.o)
    try {
      Pip.playSound(wheel == 2 ? 'TAB' : 'SCROLL');
    } catch (error) {}
}
