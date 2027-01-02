/**
 * The game core, part 3: the day's food and water, the wheel handlers, leaving
 * the game and the loader for the scenes in scene/. Run by the launcher after
 * CORE.ts and CORE2.ts in the same scope, so it uses their names.
 */

/** The launcher's hook: the function it calls to take the game down. */
declare let RM: (() => void) | undefined;

/** Stops the timer `tk`, if it runs. */
function stopT(): void {
  'ram';
  if (tk) clearTimeout(tk);
  tk = undefined;
}
/**
 * Takes `damage` health from party member `member` (perk 0 softens it) and
 * records `cause` as the last cause of death. The Eyebot (character 16) is
 * hurt only when `hitsEyebot` is set. Returns the line to show the player.
 */
function hurt(
  member: number,
  damage: number,
  cause: string,
  hitsEyebot?: number,
): string {
  'ram';
  if (Z.q[member] != 16 || hitsEyebot) {
    Z.h[member] = Math.max(
      0,
      Z.h[member] - Math.round(1.1 * damage * (1 - 0.1 * K(0))),
    );
    Z.ca = cause;
    return Z.h[member]
      ? 'Health ' + Math.round(Z.h[member]) + ' of 100.'
      : gone(member, cause);
  }
  return 'Eyebot hovers clear.';
}
/**
 * The line that says party member `member` died of `cause`. For a companion
 * (anyone but the leader) it also queues the "d<character>" event in `ZQ`.
 */
const gone = (member: number, cause: string): string => {
  if (member) ZQ.push('d' + Z.q[member]);
  return (
    NM[Z.q[member]] +
    (Z.q[member] == 16
      ? ' has shut down for good (' + cause + ').'
      : ' has died of ' + cause + '.')
  );
};
/**
 * What the party can carry with `packs` packs (one pack counts per living
 * member at most): lb of food, ammo and water.
 */
const cap = (packs: number): number[] => {
  'ram';
  packs = Math.min(packs, live().length);
  return [100 + 100 * packs, 30 + 20 * packs, 10 + 10 * packs];
};
/**
 * Drops what the party cannot carry and returns the line that says so, or ''
 * when nothing was left behind. With a brahmin there is no limit. Dirty water
 * is left behind before pure water.
 */
function bags(): string {
  'ram';
  if (Z.b > 0) return '';
  const limits = cap(Z.g),
    foodOver = Math.max(0, Z.f - limits[0]),
    ammoOver = Math.max(0, Z.a - limits[1]),
    waterOver = Math.max(0, Z.w + Z.y - limits[2]),
    dirtyOver = Math.min(Z.y, waterOver),
    leftBehind = [];
  Z.f -= foodOver;
  Z.a -= ammoOver;
  Z.y -= dirtyOver;
  Z.w -= waterOver - dirtyOver;
  if (foodOver) leftBehind.push(foodOver + ' lb of food');
  if (waterOver) leftBehind.push(waterOver + ' water');
  if (ammoOver) leftBehind.push(ammoOver + ' ammo');
  return leftBehind.length
    ? 'You can carry only so much. You leave ' +
        leftBehind.join(', ') +
        ' behind.'
    : '';
}
/**
 * Lets a day pass: the weather, the miles when `travelling` is set, food and
 * water, radiation and everyone's health (a day of rest when `resting` is
 * set). Returns the day's news, one line each, or '' when there is none.
 */
function day(travelling: number, resting: number): string {
  'ram';
  const alive = live(),
    eaters = mouths(),
    // Everyone but the Eyebot needs a duster against rad storms and the cold.
    dustersNeeded = alive.filter((member) => Z.q[member] != 16).length,
    stretch = leg(),
    month = dt(Z)[0],
    news: string[] = [],
    weatherRoll = rnd(100);
  // 0 clear, 1 and 2 as in `WX` (2 is rain), 3 a rad storm, which only some
  // stretches of the trail have.
  Z.wx =
    weatherRoll < 62
      ? 0
      : weatherRoll < 77
        ? 1
        : weatherRoll < 88
          ? 2
          : stretch < 2 || stretch == 4
            ? 3
            : 0;
  // Months count from 0: cold from October to February on stretches 3 and 4,
  // hot from June to September on stretch 4.
  const cold = (month > 8 || month < 2) && (stretch == 3 || stretch == 4),
    hot = stretch == 4 && month > 4 && month < 9;
  Z.d++;
  if (travelling) {
    // Pace, brahmin, weather and cold set the day's miles, give or take 15%.
    let miles = PC[Z.pc][1] * pull(Z.b) * WX[Z.wx][1] * (cold ? 0.8 : 1);
    miles = Math.round(miles * (0.85 + rnd(31) / 100));
    // Never past the next stop, the next limit on the route or the trail's end.
    Z.m = Math.min(
      Z.m + miles,
      ST(Z.n)![0],
      Z.sp[0] && Z.sp[0][0] > Z.m ? Z.sp[0][0] : LEN,
    );
  }
  // Water needed alternates a little from day to day; heat doubles it.
  const foodNeeded = ration(eaters),
    waterNeeded = eaters
      ? Math.max(1, Math.round(0.9 * eaters - (1 & Z.d ? 0.5 : 0))) *
        (hot ? 2 : 1)
      : 0,
    starving = Z.f < foodNeeded,
    thirsty = Z.w + Z.y < waterNeeded,
    foodBefore = Z.f,
    waterBefore = Z.w + Z.y,
    // The less there is of what is needed, the more it hurts.
    hungerDamage = starving
      ? Math.ceil((8 * (foodNeeded - foodBefore)) / foodNeeded)
      : 0,
    thirstDamage = thirsty
      ? Math.ceil((10 * (waterNeeded - waterBefore)) / waterNeeded)
      : 0;
  Z.f = Math.max(0, Z.f - foodNeeded);
  // `Z.dk` set: dirty water is drunk first; else only once the pure is gone.
  const dirtyDrunk = Z.dk
      ? Math.min(Z.y, waterNeeded)
      : Math.max(0, Math.min(Z.y, waterNeeded - Z.w)),
    dirtyShare = waterNeeded ? dirtyDrunk / waterNeeded : 0;
  Z.y -= dirtyDrunk;
  Z.w = Math.max(0, Z.w - (waterNeeded - dirtyDrunk));
  // Rain brings in dirty water.
  if (Z.wx == 2) Z.y += 6;
  alive.forEach((member) => {
    'ram';
    // Rest heals; on the trail thin rations and a hard pace wear down.
    let healthChange = resting
        ? RT[Z.rt][2] + 6
        : Math.min(0, RT[Z.rt][2]) - (travelling ? PC[Z.pc][2] : 0),
      cause = '';
    if (starving) {
      healthChange -= hungerDamage;
      cause = 'starvation';
    }
    if (thirsty) {
      healthChange -= thirstDamage;
      cause = 'thirst';
    }
    // Radiation from the land: it fades on the last stretch, a rad storm adds
    // 3 (1 when everyone has a duster), stretches 0 and 4 add 1 now and then.
    const landRads =
      stretch == 5
        ? -2
        : Z.wx == 3
          ? Z.u >= dustersNeeded
            ? 1
            : 3
          : (stretch != 0 && stretch != 4) || rnd(4)
            ? 0
            : 1;
    if (resting) healthChange += Math.round(2 * dirtyShare);
    // Dirty water adds radiation; perks 2 and 1 can keep it away.
    let rads =
      landRads + (K(2) && rnd(3) < K(2) ? 0 : Math.round(dirtyShare * rnd(2)));
    if (rads > 0 && K(1) && rnd(4) < K(1)) rads = 0;
    Z.x[member] = E.clip(Z.x[member] + rads, 0, 100);
    if (Z.q[member] == 16) Z.x[member] = 0;
    if (Z.x[member] >= 100) {
      healthChange -= 6;
      cause = 'radiation';
    } else if (Z.x[member] >= 50) {
      healthChange -= 2;
      cause = cause || 'radiation';
    }
    if (cold && Z.u < dustersNeeded) {
      healthChange -= 1;
      cause = cause || 'the cold';
    }
    // The Eyebot never loses health to a day on the trail.
    if (Z.q[member] == 16) healthChange = Math.max(0, healthChange);
    Z.h[member] = E.clip(Z.h[member] + healthChange, 0, 100);
    if (Z.h[member] <= 0) {
      Z.ca = cause || 'exhaustion';
      news.push(gone(member, Z.ca));
    }
  });
  const carryNews = bags();
  if (carryNews) news.push(carryNews);
  if (foodBefore > 0 && !Z.f) {
    news.push('You are out of food!');
    ZQ.push('nofood');
  }
  if (waterBefore > 0 && !(Z.w + Z.y)) {
    news.push('You are out of water!');
    ZQ.push('nowater');
  }
  return news.join('\n');
}
/** Opens the trail menu. */
const tm = (): void => ld('travel', 'tmenu');
/** Goes back to the trail, with no arguments. */
const tr = (): void => trail();
/** Opens the screen of the stop the party is at. */
const sb = (): void => ld('stops', 'stop');
/** Opens the river crossing of the stop the party is at. */
const rb = (): void => ld('stops2', 'river', [Z.n]);
/** Gives the function that opens the gear screen with `mode`. */
const gk =
  (mode: number): (() => void) =>
  (): void =>
    ld('gear', 'gear', [mode]);
/** The label of the inventory menu entry; it names the quests once there is one. */
const IV = (): string => 'Inventory' + (Z.ql ? ' & Quests' : '');
/** The label of the menu entry that fills up the water. */
const FILL = 'Fill water (2 caps)';
/**
 * Lets a day pass without travel or rest and returns its news, with a line
 * break in front so it can follow other text; '' when there is none.
 */
const dd = (): string => {
  'ram';
  const news = day(0, 0);
  return news ? '\n' + news : '';
};
/** Which crossroads stop `stop` is: 1 for the second one, else 0. */
const xb = (stop: number): number => (ST(stop)![3] == 'CROSSB' ? 1 : 0);
/**
 * The game state field that holds which road is known to be bad at the
 * crossroads of stop `stop`: "ka" or "kb".
 */
const XK = (stop: number): string => 'k' + 'ab'[xb(stop)];
/**
 * The game state field that holds the bad road at the crossroads of stop
 * `stop`: "xa" or "xb".
 */
const XX = (stop: number): string => 'x' + 'ab'[xb(stop)];
/**
 * Left wheel: `direction` is 0 for a press and else the turn, `longPress` is
 * set for a long press, which is ignored. Passes it on to the screen.
 */
function onK1(direction: number, longPress?: boolean): void {
  'ram';
  const now = getTime();
  // Two events within 30 ms are one.
  if (now - lk < 0.03) return;
  lk = now;
  if (!cur) return;
  if (direction) {
    clk(1, direction);
    cur.a(direction > 0 ? 1 : -1);
    return;
  }
  // A press within a fifth of a second of `sc0` is not passed on.
  if (!(longPress || now - sc0 < 0.2)) cur.a(0);
}
/** Top wheel: `direction` is the turn. Passes it on to the screen. */
function onK2(direction: number): void {
  'ram';
  const now = getTime();
  // Two events within 30 ms are one.
  if (now - lk2 < 0.03) return;
  lk2 = now;
  if (cur && direction) {
    clk(2, direction);
    cur.b(direction > 0 ? 1 : -1);
  }
}
/**
 * Takes the game down: stops every timer and the sound, closes the open
 * files, removes the wheel handlers, drops the game state and gives the
 * screen back to the Pip-Boy. The launcher calls it through `RM`.
 */
function unhook(): void {
  'ram';
  if (fl) clearInterval(fl);
  fl = undefined;
  if (tk) clearTimeout(tk);
  tk = undefined;
  if (ex) clearTimeout(ex);
  ex = undefined;
  if (MD.x.stopV) MD.x.stopV();
  if (st) clearTimeout(st);
  st = undefined;
  if (lt) clearTimeout(lt);
  lt = undefined;
  if (wd) clearTimeout(wd);
  wd = undefined;
  if (tmr) clearInterval(tmr);
  tmr = 0;
  MD.n = '';
  MD.x = {};
  musicStop();
  try {
    if (M && M.f) M.f.close();
  } catch (error) {}
  Pip.removeListener('knob1', onK1);
  Pip.removeListener('knob2', onK2);
  lzc();
  Z = cur = M = BN = undefined as never;
  SP = {};
  h.setClipRect(0, 0, 479, 319);
  Pip.lastFlip = 0;
  try {
    // With the true-colour loader on: operation 11 of the compiled colour
    // code hands the screen back, the picture files are closed and the
    // strips above and below the game's screen are wiped.
    if ((global as ZionTrailGlobal).ZN && (global as ZionTrailGlobal).ZN.F) {
      (global as ZionTrailGlobal).ZN.f(
        11,
        E.getAddressOf((global as ZionTrailGlobal).ZN.P, 1 as never),
        0,
      );
      (global as ZionTrailGlobal).ZN.Z(0);
      h.clearRect(0, 0, 479, 9).clearRect(0, 310, 479, 319);
    }
  } catch (error) {}
  delete (global as Partial<ZionTrailGlobal>).ZN;
  G = undefined as never;
}
/**
 * Leaves the game: closes the mini-game's file and asks the Pip-Boy to change
 * menu a moment later, which takes the game down. A second call while the
 * first is under way does nothing.
 */
function exitApp(): void {
  'ram';
  if (!ex)
    ex = setTimeout(() => {
      'ram';
      ex = undefined;
      try {
        if (M && M.f) M.f.close();
      } catch (error) {}
      setTimeout(
        new Function('Pip.changeMenu&&Pip.changeMenu()') as () => void,
        30,
      );
    }, 10);
}
RM = unhook;
/** The loaded scene: its name, its functions and the name being loaded. */
const MD: ZionTrailScene = { n: '', x: {}, t: '' };
/** The timer of the scene loader's next step; unset when none is waiting. */
let lt: number | undefined;
/**
 * Loads the scene `MD.t` from SCENE/<name>.JS. A scene file is one function
 * that returns the scene's functions; it is evaluated here, so it shares the
 * core's names. Throws when the file is missing or memory is too low for it.
 */
function lm(): void {
  const scenePath = DIR + 'SCENE/' + MD.t + '.JS',
    fileStat = fs.statSync(scenePath),
    fileSize = fileStat ? fileStat.size : 0;
  if (!fileSize) throw 'no file ' + MD.t;
  // A colour screen may be holding picture files open, about 40 blocks each.
  // It gives them back before every load and opens them again as it paints.
  // (`FO`, the list of open files, is there once that loader is on.)
  if ((global as ZionTrailGlobal).ZN && (global as ZionTrailGlobal).ZN.FO)
    (global as ZionTrailGlobal).ZN.FX();
  // A scene needs about a sixth of its file size in variable blocks, plus 40.
  // events.js is dense and needs about 110 blocks more than that.
  const neededBlocks = fileSize / 6 + (MD.t == 'events' ? 150 : 40);
  let freeBlocks = process.memory(false).free;
  // A low count gets a second look after a garbage collection.
  if (freeBlocks < neededBlocks) freeBlocks = process.memory().free;
  if (freeBlocks < neededBlocks)
    throw (
      'low memory, ' +
      freeBlocks +
      ' free, ' +
      (neededBlocks | 0) +
      ' needed'
    );
  MD.x = (eval(fs.readFileSync(scenePath)) as ZionTrailSceneFactory)();
}
/**
 * Shows the "Could not load" screen for the scene `sceneName` with the reason
 * `reason`; a press leaves the game.
 */
function bad(sceneName: string, reason: string): void {
  cur = {
    d() {
      (H as never as ZionTrailTitle)('Could not load');
      L(sceneName + ': ' + reason, 64, 16, 3);
      T('Press left wheel to leave', 200, 276, 16, 2, 0);
    },
    a(direction) {
      if (!direction) exitApp();
    },
    b() {
      // no top wheel on this screen
    },
  };
  draw();
}
/**
 * Runs `action` in a moment, through the timer `lt`. While sound plays and
 * its buffer has more than 1800 free, it waits 15 ms and looks again, four
 * times at most (`attempt` counts them), so that loading does not get in the
 * way of the sound. An error in `action` opens the Low memory menu.
 */
function aw(action: () => void, attempt: number): void {
  let audioFree = 0;
  try {
    audioFree = Pip.audioIsPlaying() ? Pip.audioGetFree() : 0;
  } catch (error) {}
  lt = setTimeout(
    () => {
      lt = undefined;
      try {
        if (audioFree > 1800 && attempt < 4) aw(action, attempt + 1);
        else action();
      } catch (error) {
        oops(error);
      }
    },
    audioFree > 1800 ? 15 : 1,
  );
}
/** The time the scene loader last started loading a scene. */
let LT = 0;
/** The screen that is current while a scene loads. */
const WT: ZionTrailScreen = {
  d() {
    // nothing to draw while a scene loads
  },
  a(direction) {
    'ram';
    // a press does nothing at first; after 4 seconds of waiting it opens the Low memory menu
    if (!(direction || getTime() - LT < 4)) oops('stuck');
  },
  b() {
    // the wheels do nothing while a scene loads
  },
};
/** The timer that gives up on a scene load after 8 seconds; unset when none runs. */
let wd: number | undefined;
/**
 * The last call to `ld` other than for the Low memory menu: scene name,
 * function name and arguments. The Low memory menu can repeat it.
 */
let LD: [string, string, (ZionTrailArg[] | IArguments)?] | undefined;
/** The scene name of the last call to `ld`. */
let LN: string | undefined;
/** Counts the scene loads, so a finished load knows if it is still the latest. */
let WK = 0;
/**
 * Opens the Low memory menu (the scene "oops") with what went wrong, unless
 * it is what is being opened already.
 */
function oops(problem: ZionTrailArg): void {
  if (LN != 'oops') ld('oops', 's', [problem, LD as never]);
}
/**
 * Calls the function `entry` of the scene `sceneName` with `args`. When
 * another scene is loaded, that one is dropped first and the new one is read
 * from the card, in steps on the timer `lt`. A load that fails shows the
 * "Could not load" screen; one that takes over 8 seconds, or an error in the
 * scene, opens the Low memory menu.
 */
function ld(
  sceneName: string,
  entry: string,
  args?: ZionTrailArg[] | IArguments,
): void {
  if (sceneName != 'oops') LD = [sceneName, entry, args];
  LN = sceneName;
  if (MD.n == sceneName)
    try {
      return MD.x[entry].apply(0, args as ZionTrailArg[]);
    } catch (error) {
      return oops(error);
    }
  const loadNumber = ++WK;
  if (wd) clearTimeout(wd);
  wd = setTimeout(() => {
    wd = undefined;
    if (WK == loadNumber) oops('stopped');
  }, 8e3);
  LT = getTime();
  if (lt) clearTimeout(lt);
  lt = setTimeout(() => {
    lt = undefined;
    try {
      if (MD.x.stopV) MD.x.stopV();
    } catch (error) {}
    // Drop the old scene and its pictures before the new one is read.
    MD.n = '';
    MD.x = {};
    SP = {};
    lzc();
    cur = WT;
    process.memory();
    aw(() => {
      let failure;
      try {
        MD.t = sceneName;
        lm();
        MD.n = sceneName;
      } catch (error) {
        failure = error;
      }
      if (failure) {
        if (WK == loadNumber) {
          clearTimeout(wd);
          wd = undefined;
        }
        return bad(sceneName, failure);
      }
      aw(() => {
        MD.x[entry].apply(0, args as ZionTrailArg[]);
        if (WK == loadNumber) {
          clearTimeout(wd);
          wd = undefined;
        }
      }, 0);
    }, 0);
  }, 1);
}
/** Goes back to the trail; its arguments are passed on to the travel scene. */
function trail(): void {
  ld('travel', 'trail', arguments);
}
// Start: clear the screen, keep drawing inside the game's 400x300 area, open
// the first scene and take both wheels.
h.reset().clear();
h.setClipRect(OX, OY, OX + 399, OY + 299);
ld('nat', 'natInit');
Pip.onExclusive('knob1', onK1);
Pip.onExclusive('knob2', onK2);
