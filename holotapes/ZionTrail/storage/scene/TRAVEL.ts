/**
 * The travel scene: the trail screen that walks the party from stop to stop,
 * the trail menu, hunting and the low-food warning. The core calls `tmenu`,
 * `trail`, `leave` and `lowf` on it.
 */
(function (): ZionTrailTravelScene {
  // Chances in 100, rolled once for every day on the trail.
  const eventChance = 20,
    /** A wild fight, on any stretch but the first. */
    wildChance = 2,
    /** Added to `wildChance` before the Utah desert (stretches 0 to 3). */
    earlyWildChance = 1,
    /** A White Legs raid, from the Utah desert on. */
    raidChance = 4,
    /** A second roll for a wild fight from the Utah desert on; sets `Z.dc`. */
    lateWildChance = 9,
    /** Added to the fight the party's job asks for (a job of kind 2). */
    jobFightBonus = 7,
    /** Names of the stretches of the trail, by `leg()`. */
    stretchNames = [
      'Eastern ridges',
      'Midwest flats',
      'Great Plains',
      'Rockies',
      'Utah desert',
      'Zion approach',
    ],
    /** Name of the trail picture for the stretch the party is on. */
    trailPicture = (): string => 'RP_' + RB[Z.m < CW ? 0 : Math.max(1, leg())],
    /** Event pictures that do not fit the Rockies; the trail picture is used. */
    lowlandPictures = [
      'EV_CARA',
      'EV_DUST',
      'EV_SAND',
      'EV_RAD',
      'EV_FLOOD',
      'EV_VERT',
      'EV_PILE',
      'EV_GRAV',
    ],
    /** Picks the picture for an event, or the trail picture when it has none. */
    eventPicture = (picture: string | 0): string =>
      !picture ||
      (Z.m >= CW && leg() == 3 && lowlandPictures.indexOf(picture) >= 0)
        ? trailPicture()
        : picture,
    /** Name of today's weather. */
    weatherName = (): string =>
      Z.wx == 1 && Z.m >= CW && leg() == 3 ? 'Snow' : WX[Z.wx][0];
  /** Starts the timer for the next day on the trail. */
  function startDayTimer(): void {
    'ram';
    stopT();
    tk = setTimeout(travelDay, 600);
  }
  /** Shows the trail screen, after any talk that is waiting. */
  function trail(): void {
    'ram';
    if (ZQ.length) return ZTK(ZQ.shift()!, 'travel:trail');
    cur = {
      tr: 1,
      d: drawTrail,
      a(direction: number): void {
        'ram';
        if (!direction) {
          if ((cur as ZionTrailTravelScreen).hold) {
            // The notice box is up: a press leaves it, once it may be left.
            if (!(cur as ZionTrailTravelScreen).hw) {
              const afterNotice = (cur as ZionTrailTravelScreen).nx!;
              (cur as ZionTrailTravelScreen).hold = 0;
              afterNotice();
            }
          } else {
            stopT();
            openTrailMenu();
          }
        }
      },
      b(): void {
        // no top wheel on this screen
      },
    } satisfies ZionTrailTravelScreen as ZionTrailScreen;
    draw();
    startDayTimer();
  }
  /**
   * Stops the trail and shows a notice box with the title `title`; a press
   * then runs `afterNotice`. Presses are ignored for the first 450 ms.
   */
  function showNotice(title: string, afterNotice: () => void): void {
    'ram';
    stopT();
    const screen = cur as ZionTrailTravelScreen;
    screen.hold = title;
    screen.nx = afterNotice;
    screen.hw = 1;
    draw();
    setTimeout(() => (screen.hw = 0), 450);
  }
  /** Where each party member walks: party index, x, y, shadow size, shadow y. */
  const walkSpots: ZionTrailTravelSpot[] = [
    [0, 296, 152, 'M'],
    [4, 246, 154, 'M'],
    [3, 196, 152, 'L'],
    [2, 148, 154, 'M'],
    [1, 104, 134, 'S', 152],
  ];
  /** Draws the trail screen. */
  function drawTrail(): void {
    'ram';
    // A stop record starts with its mile and its name.
    const nextStop = (ST(Z.n) || ST(ZI))!,
      alive = live(),
      hurtCount = alive.filter((member) => Z.h[member] < 50).length,
      stretchCode = RB[Z.m < CW ? 0 : Math.max(1, leg())],
      // Names what the picture shows: the walkers, or the cart and its brahmin.
      pictureKey =
        Z.b < 1
          ? 'W' + stretchCode + alive.join('')
          : (Z.b < 2 ? 'RE' : 'RD') + Z.bg + '_' + stretchCode;
    if ((cur as ZionTrailTravelScreen).pv != pictureKey) {
      G.clear();
      if (Z.b < 1) {
        // On foot: the trail picture with every living member walking on it.
        art('RP_' + stretchCode, 28, 14);
        const walkers = walkSpots
            .filter((spot) => alive.indexOf(spot[0]) >= 0)
            .map((spot): ZionTrailTravelMember => [
              pn(spot[0]) + 'WK',
              spot[1],
              spot[2],
              spot[3],
              spot[4],
              spot[0],
            ]),
          /** The walkers whose party index is in `members`. */
          walkersAmong = (members: number[]): ZionTrailTravelMember[] =>
            walkers.filter((walker) => members.indexOf(walker[5]!) >= 0),
          /** 1 when party member `member` is alive. */
          isAlive = (member: number): number =>
            alive.indexOf(member) >= 0 ? 1 : 0;
        grp(
          ((global as ZionTrailGlobal).ZN &&
          ((global as ZionTrailGlobal).ZN as Partial<ZionTrailNative>).A
            ? placeGroupPictures([
                // The colour group pictures are numbered by who is in them.
                [
                  233 + isAlive(1) + 2 * isAlive(2) + 4 * isAlive(3),
                  walkersAmong([1, 2, 3]),
                ],
                [
                  241 + 2 * (isAlive(0) ? 1 + Z.bg : 0) + isAlive(4),
                  walkersAmong([0, 4]),
                ],
              ])
            : walkers) as ZionTrailGroupItem[],
        );
      } else art(pictureKey, 28, 14);
      (cur as ZionTrailTravelScreen).pv = pictureKey;
    } else G.setColor(0).fillRect(0, 168, 399, 299);
    T(stretchNames[leg()] + ', ' + dts(Z), 48, 184, 16, 3, -1);
    T(
      'Mile ' + Z.m + ' of ' + LEN + '   Next in ' + (nextStop[0] - Z.m),
      48,
      203,
      16,
      3,
      -1,
    );
    // Cold: September to January in the Rockies and the Utah desert.
    const isCold = (dt(Z)[0] > 8 || dt(Z)[0] < 2) && leg() > 2 && leg() < 5,
      // Everyone alive but the Eyebot (character 16) needs a duster.
      dustersNeeded = alive.filter((member) => Z.q[member] != 16).length;
    T(
      nextStop[1] + '  ' + weatherName() + (isCold ? ', cold' : ''),
      48,
      222,
      16,
      2,
      -1,
    );
    T(
      'Food ' + Z.f + '  Pure ' + Z.w + '  Dirty ' + Z.y + '  Ammo ' + Z.a,
      48,
      241,
      16,
      3,
      -1,
    );
    T(
      'Party ' +
        alive.length +
        ' of ' +
        Z.q.length +
        (hurtCount ? '  ' + hurtCount + ' hurt' : '  all well') +
        (isCold || Z.wx == 3
          ? '  Dusters ' + Z.u + ' of ' + dustersNeeded
          : ''),
      48,
      260,
      16,
      hurtCount ? 2 : 3,
      -1,
    );
    // The progress bar along the whole trail.
    G.setColor(2)
      .drawRect(48, 274, 352, 282)
      .setColor(3)
      .fillRect(48, 274, 48 + Math.round((304 * Z.m) / LEN), 282);
    if ((cur as ZionTrailTravelScreen).hold) {
      if (G.ui) G.ui(62, 84, 338, 150);
      G.setColor(0)
        .fillRect(62, 84, 338, 150)
        .setColor(3)
        .drawRect(62, 84, 338, 150);
      T((cur as ZionTrailTravelScreen).hold as string, 200, 106, 23, 3, 0);
      T('Press left wheel for next', 200, 134, 16, 2, 0);
    }
  }
  /** One day on the trail: moves the party and picks what happens next. */
  function travelDay(): number | void {
    'ram';
    tk = undefined;
    if (Pip.kickIdleTimer) Pip.kickIdleTimer();
    if (!cur) return run && Z ? trail() : 0;
    if (Z.sp[0] && Z.m >= Z.sp[0][0]) {
      Z.qt = 1 + rnd(2);
      return showNotice('A place by the road', () => ld('place', 'place'));
    }
    const dayNews = day(1, 0);
    if (Z.m >= ST(Z.n)![0]) {
      Z.qt = 1;
      return ld('stops', 'arrive', [dayNews]);
    }
    if (dayNews)
      return showNotice('Trail news', () =>
        pg(
          'Trail news',
          dayNews,
          () => (foodJustRanLow() ? lowFood() : trail()),
          eventPicture(/died|shut down/.test(dayNews) ? 'EV_GRAV' : 0),
        ),
      );
    if (Z.qt > 0) Z.qt--;
    else {
      const jobBonus =
          (Z as ZionTrailQuestState).ql &&
          ((Z as ZionTrailQuestState).ql as ZionTrailQuest).t == 2
            ? jobFightBonus
            : 0,
        // No fights on the first stretch.
        wildRoll = leg() ? rnd(100) : 99;
      let encounter: (() => void) | 0 =
        wildRoll <
        wildChance +
          (leg() < 4 ? earlyWildChance : 0) +
          ((Z as ZionTrailQuestState).ql &&
          ((Z as ZionTrailQuestState).ql as ZionTrailQuest).k
            ? jobBonus
            : 0)
          ? (): void => ld('fight', 'wild')
          : leg() > 3 &&
              rnd(100) <
                raidChance +
                  ((Z as ZionTrailQuestState).ql &&
                  !((Z as ZionTrailQuestState).ql as ZionTrailQuest).k
                    ? jobBonus
                    : 0)
            ? (): void => ld('fight', 'raid')
            : 0;
      if (!encounter && leg() > 3 && rnd(100) < lateWildChance) {
        Z.dc = 1;
        encounter = (): void => ld('fight', 'wild');
      }
      if (!encounter && rnd(100) < eventChance)
        encounter = (): void => ld('events', 'event');
      if (encounter) {
        Z.qt = 1 + rnd(2);
        return showNotice('Something happens!', encounter);
      }
    }
    if (foodJustRanLow()) return showNotice('Food is running low', lowFood);
    draw();
    startDayTimer();
  }
  /** 1 once the low-food warning has been given; cleared when food is back. */
  let lowFoodWarned = 0;
  /** 1 the first time food drops to two days or less and there is ammo. */
  function foodJustRanLow(): number {
    'ram';
    const foodDays = fdays(Z.f);
    if (foodDays > 5) lowFoodWarned = 0;
    return foodDays > 2 || lowFoodWarned || Z.a < 1 ? 0 : (lowFoodWarned = 1);
  }
  /**
   * Low food: plays the talk first, then (called again with `talkDone` set)
   * offers to hunt or keep going.
   */
  function lowFood(talkDone?: number): void {
    'ram';
    if (!talkDone) {
      const queuedAt = ZQ.indexOf('nofood');
      if (queuedAt >= 0) ZQ.splice(queuedAt, 1);
      return ZTK(queuedAt >= 0 ? 'nofood' : 'lowfood', 'travel:lowf', [1]);
    }
    const foodDays = fdays(Z.f);
    menu(
      'Food is low',
      ['Hunt for food', 'Keep going'],
      (choice) => (choice ? trail() : hunt(tr)),
      {
        n:
          'Food for ' +
          foodDays +
          (foodDays == 1 ? ' day' : ' days') +
          ', ' +
          Z.a +
          ' ammo. A hunt takes a day.',
        hd: ah(trailPicture(), 'Food is low'),
        rw: 2,
      },
    );
  }
  /** Opens the trail menu. */
  function openTrailMenu(): void {
    'ram';
    menu(
      'Trail menu',
      () => [
        'Continue on the trail',
        'Supplies',
        'Party and health',
        'Use medicine',
        'Pace: ' + PC[Z.pc][0],
        'Rations: ' + RT[Z.rt][0],
        'Rest a day',
        'Hunt',
        'Purify water (1 part)',
        'Drink ' + (Z.dk ? 'dirty first' : 'pure first'),
        IV(),
      ],
      (choice) => {
        'ram';
        if (choice == 0) trail();
        else if (choice == 1) ld('camp', 'sup', [tm as never]);
        else if (choice == 2) ld('camp', 'pty', [tm as never]);
        else if (choice == 3) ld('camp', 'med', [tm as never]);
        else if (choice == 4) {
          Z.pc = (Z.pc + 1) % 3;
          draw();
        } else if (choice == 5) {
          Z.rt = (Z.rt + 1) % 3;
          draw();
        } else if (choice == 6) ld('camp', 'rest', [tm as never]);
        else if (choice == 7) hunt(tm);
        else if (choice == 8) ld('camp', 'pur', [tm as never]);
        else if (choice == 9) {
          Z.dk ^= 1;
          draw();
        } else ld('gear', 'gear', [tm as never]);
      },
      { h: 'Items button: leave', n: dts(Z) + '  Mile ' + Z.m + ' of ' + LEN },
    );
  }
  /** Spends a day hunting for food, then goes on with `afterHunt`. */
  function hunt(afterHunt: () => void): void {
    'ram';
    if (Z.a < 1)
      return page('Hunt', 'You have no ammo to hunt with.', afterHunt);
    const shots = Math.min(Z.a, rr(4, 7)),
      // The most food that can be carried back; perk 5 adds to it.
      carryLimit = 100 + 25 * K(5);
    let kills = 0,
      meat = 0;
    for (let i = 0; i < shots; i++)
      if (rnd(100) < 35) {
        kills++;
        meat += rr(15, 30);
      }
    Z.a -= shots;
    const foodGained = Math.min(carryLimit, meat);
    Z.f += foodGained;
    let report =
      'You hunt all day. You fire ' +
      shots +
      (shots > 1 ? ' shots' : ' shot') +
      ' and ';
    report += kills
      ? 'make ' +
        kills +
        (kills > 1 ? ' kills' : ' kill') +
        '. +' +
        foodGained +
        ' lb of food' +
        (meat > carryLimit ? ' (you can carry only ' + carryLimit + ')' : '') +
        '.'
      : 'miss every one. You come back empty handed.';
    const dayNews = day(0, 0);
    pg('Hunt', (dayNews ? dayNews + '\n' : '') + report, () =>
      ZTK(kills ? 'hunt1' : 'hunt0', afterHunt as never),
    );
  }
  /**
   * Lays out the colour group pictures and gives back the members that still
   * have to be drawn one by one: those of a group with no picture, or whose
   * picture could not be placed.
   */
  function placeGroupPictures(
    groups: ZionTrailTravelGroup[],
  ): ZionTrailTravelMember[] {
    'ram';
    const leftToDraw: ZionTrailTravelMember[] = [],
      native = (global as ZionTrailGlobal).ZN;
    groups.forEach((group) => {
      'ram';
      // The picture as the colour code finds it: picture, x and y.
      let found: [ZionTrailPicture, number, number] | 0;
      if (!(
        !group[1].length ||
        (group[0] &&
          (found = native.Q(group[0])) &&
          native.A(found[0], found[1] + (0 | group[2]!), found[2]) >= 0)
      ))
        group[1].forEach((member) => leftToDraw.push(member));
    });
    return leftToDraw;
  }
  /** Leaves the stop the party is at and goes back on the trail. */
  function leaveStop(): void {
    'ram';
    Z.at = 0;
    Z.n++;
    trail();
  }
  return {
    tmenu: openTrailMenu,
    trail: trail,
    leave: leaveStop,
    lowf: lowFood,
  };
});
