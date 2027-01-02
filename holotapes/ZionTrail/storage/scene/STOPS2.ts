/**
 * The harder stops: river crossings, the Pitt steel mill and the bad road at
 * a crossroads. The core calls `river`, `pitt`, `road` and `bad`.
 */
(function (): ZionTrailStops2Scene {
  /**
   * The raft picture that goes with a river picture.
   * @param riverPicture The name of the river's picture.
   */
  const raftPicture = (riverPicture: string): string =>
    'RF_' + riverPicture.slice(1);
  /**
   * Hurts one of the party at random and says so.
   * @param text What happens; `#` becomes the name of the one hurt.
   * @param damage The health to take away.
   * @param cause The cause of death, should it kill.
   * @param hitsEyebot Set when the Eyebot (16) can be hurt too.
   */
  function hurtSomeone(
    text: string,
    damage: number,
    cause: string,
    hitsEyebot?: number,
  ): string {
    'ram';
    const candidates = live().filter(
        (partyIndex) => hitsEyebot || Z.q[partyIndex] != 16,
      ),
      victim = candidates[rnd(candidates.length)];
    return victim === undefined
      ? 'Eyebot hovers clear. Nobody is hurt.'
      : text.replace('#', NM[Z.q[victim]]) +
          ' ' +
          hurt(victim, damage, cause, hitsEyebot);
  }
  /**
   * Loses a brahmin and says what that means for the cart.
   * @param notKilled Set when the brahmin is lost some way other than dying.
   */
  function loseBrahmin(notKilled?: number): string {
    'ram';
    Z.b--;
    if (Z.b) return ' One brahmin is left to pull the cart.';
    ZQ.push('foot');
    const leftBehind = bags();
    return (
      (notKilled
        ? ' The last brahmin is gone.'
        : ' The last brahmin is dead.') +
      ' You leave the cart and go on foot.' +
      (leftBehind ? ' ' + leftBehind : '')
    );
  }
  /**
   * Spends a day hunting for food.
   * @param onBack Called after the hunt's page and talk.
   */
  function hunt(onBack: () => void): void {
    'ram';
    if (Z.a < 1) return page('Hunt', 'You have no ammo to hunt with.', onBack);
    const shotsFired = Math.min(Z.a, rr(4, 7)),
      // The party can carry 100 lb back, and 25 lb more for each point of K(5).
      carryLimit = 100 + 25 * K(5);
    let kills = 0,
      foodShot = 0;
    for (let i = 0; i < shotsFired; i++) {
      // Each shot has a 35% chance of a kill worth 15 to 30 lb.
      if (rnd(100) < 35) {
        kills++;
        foodShot += rr(15, 30);
      }
    }
    Z.a -= shotsFired;
    const foodGained = Math.min(carryLimit, foodShot);
    Z.f += foodGained;
    let huntText =
      'You hunt all day. You fire ' +
      shotsFired +
      (shotsFired > 1 ? ' shots' : ' shot') +
      ' and ';
    huntText += kills
      ? 'make ' +
        kills +
        (kills > 1 ? ' kills' : ' kill') +
        '. +' +
        foodGained +
        ' lb of food' +
        (foodShot > carryLimit
          ? ' (you can carry only ' + carryLimit + ')'
          : '') +
        '.'
      : 'miss every one. You come back empty handed.';
    const dayText = day(0, 0);
    pg('Hunt', (dayText ? dayText + '\n' : '') + huntText, () =>
      ZTK(kills ? 'hunt1' : 'hunt0', onBack as never),
    );
  }
  /**
   * Carries out an entry of the river menu.
   * @param stopIndex The river's stop.
   * @param riverPicture The name of the river's picture.
   * @param choice The entry: 0 wade, 1 raft, 2 ferry, 3 guide, 4 wait,
   *   5 supplies, 6 fill up, 7 hunt, 8 medicine.
   */
  function crossRiver(
    stopIndex: number,
    riverPicture: string,
    choice: number,
  ): void {
    'ram';
    if (choice == 4) {
      // A day's wait moves the depth by a foot at most, within 1 to 7 ft.
      Z.rd = E.clip(Z.rd + rr(-1, 1), 1, 7);
      return pg(
        'Wait',
        day(0, 0) || 'You wait a day. The water is ' + Z.rd + ' ft deep.',
        () => showRiverMenu(stopIndex),
        riverPicture,
      );
    }
    if (choice == 5) return ld('camp', 'sup', [rb as never]);
    if (choice == 6) return ld('stops', 'fillUp', [rb as never]);
    if (choice == 7) return hunt(rb);
    if (choice == 8) return ld('camp', 'med', [rb as never]);
    if (
      (choice == 1 && Z.p < 1) ||
      (choice == 2 && Z.c < 25) ||
      (choice == 3 && Z.c < 50)
    )
      return page('River', 'You cannot afford that.', () =>
        showRiverMenu(stopIndex),
      );
    if (choice == 1) Z.p--;
    if (choice == 2) Z.c -= 25;
    if (choice == 3) Z.c -= 50;
    // The chance in 100 of the crossing going wrong, by way of crossing.
    const failChance = [9 * Z.rd, 4 * Z.rd + 2, 5, 2][choice],
      // With two brahmin, the raft and the ferry show the raft picture.
      crossingPicture =
        Z.b > 1 && (choice == 1 || choice == 2)
          ? raftPicture(riverPicture)
          : riverPicture;
    if (rnd(100) >= failChance)
      return pg(
        'River',
        (choice == 1
          ? Z.b
            ? 'You roll the cart and the brahmin onto the raft. '
            : 'You pole the raft across with the packs on board. '
          : choice == 2
            ? Z.b
              ? 'The ferryman takes the cart and the brahmin over. '
              : 'The ferryman takes the party and its packs over. '
            : '') + 'You make it across safely.',
        () => ZTK('rvok', 'travel:leave'),
        crossingPicture,
      );
    const foodLost = Math.min(Z.f, rr(20, 60)),
      ammoLost = Math.min(Z.a, rr(5, 25));
    Z.f -= foodLost;
    Z.a -= ammoLost;
    let lossText =
      'The crossing goes wrong. You lose ' +
      foodLost +
      ' lb of food and ' +
      ammoLost +
      ' ammo.';
    if (Z.b > 0 && rnd(100) < 30)
      lossText += ' A brahmin is swept away.' + loseBrahmin();
    // Deep water (over 4 ft) drowns far more often.
    if (rnd(100) < (Z.rd > 4 ? 35 : 12))
      lossText += ' ' + hurtSomeone('# is swept under.', 100, 'drowning');
    pg(
      'River',
      lossText,
      () => ZTK('rvbad', 'travel:leave'),
      Z.b > 1 && (choice == 1 || choice == 2)
        ? raftPicture(riverPicture)
        : riverPicture,
    );
  }
  /**
   * Shows the river menu of a stop.
   * @param stopIndex The river's stop.
   */
  function showRiverMenu(stopIndex: number): void {
    'ram';
    const riverPicture = ap(ST(stopIndex)!),
      entries = [
        'Wade across',
        'Raft (1 spare part)',
        'Ferry (25 caps)',
        'Hire a guide (50 caps)',
        'Wait a day',
        'Supplies',
        FILL,
        'Hunt',
        'Use medicine',
      ];
    menu(
      ST(stopIndex)![1],
      entries,
      (choice) => crossRiver(stopIndex, riverPicture, choice),
      {
        n: 'The water is ' + Z.rd + ' ft deep.',
        hd: ah(riverPicture, ST(stopIndex)![1]),
      },
    );
  }
  /** The menu entry that gives up on the bad road. */
  const turnBackLabel = 'Turn back (2 days)';
  /**
   * Takes a road at a crossroads.
   * @param stopIndex The crossroads.
   * @param side The road taken: 0 left, 1 right.
   */
  function takeRoad(stopIndex: number, side: number): void {
    'ram';
    if (side != (Z as ZionTrailRoadState)[XX(stopIndex)])
      return ld('travel', 'leave');
    walkBadRoad(stopIndex, 0);
  }
  /**
   * Walks down the bad road of a crossroads.
   * @param stopIndex The crossroads.
   * @param progress How far along: 0 the first sight, 1 and 2 the later ones,
   *   'a' to ask whether to press on, 'g' to ask at the gate of hands.
   */
  function walkBadRoad(stopIndex: number, progress: number | string): void {
    'ram';
    // One bad road ends at the Rift, the other at Salt Lake City.
    const endsAtRift = xb(stopIndex),
      turnBack = (): void => {
        'ram';
        // Remember the bad road: 1 for left, 2 for right.
        (Z as ZionTrailRoadState)[XK(stopIndex)] =
          (Z as ZionTrailRoadState)[XX(stopIndex)] + 1;
        pg(
          'Turn back',
          'You turn the cart around. It costs two days. The ' +
            ['left', 'right'][(Z as ZionTrailRoadState)[XX(stopIndex)]] +
            ' road is the bad one.' +
            dd() +
            dd(),
          () => ZTK('back', 'stops:stop'),
          ap(ST(stopIndex)!),
        );
      },
      askPressOn = (onPressOn: () => void): void =>
        menu(
          'Press on?',
          ['Press on', turnBackLabel],
          (choice) => (choice ? turnBack() : onPressOn()),
          {
            hd: ah(endsAtRift ? 'DIVIDE' : 'DHROAD', 'Press on?'),
            y0: 208,
            rw: 2,
          },
        );
    if (progress == 'a') return askPressOn(() => walkBadRoad(stopIndex, 1));
    if (progress == 'g')
      return menu(
        'Go through?',
        ['Go through', turnBackLabel],
        (choice) => (choice ? turnBack() : walkBadRoad(stopIndex, 2)),
        {
          hd: ah('DHGATE', 'Go through?'),
          y0: 208,
          rw: 2,
        },
      );
    if (endsAtRift) {
      if (progress) {
        Z.ca = 'the Rift';
        return page(
          'The Rift',
          'The road ends at the rift. The ground gives way under the cart. The Rift takes the whole party.',
          () => ZTK('rift', 'end:over'),
          0,
          'DIVIDE',
        );
      }
      return page(
        'The Rift',
        'The road runs on into a rift of red fire. Broken overpasses hang over it. Nothing comes back from here.',
        () => ZTK('riftw', 'stops2:bad', [stopIndex, 'a']),
        0,
        'DIVIDE',
      );
    }
    if (progress) {
      if (progress == 1)
        return page(
          'The gate of hands',
          'A gate of white handprints stands across the road. Beyond it green fire lights the sky.',
          () => ZTK('gate', 'stops2:bad', [stopIndex, 'g']),
          0,
          'DHGATE',
        );
      Z.ca = 'the White Legs';
      page(
        'Salt Lake City',
        'Torches line the road. White Legs step out of the dark on every side. This is their city.',
        () => ZTK('slc', 'end:over'),
        0,
        'SLCITY',
      );
      return;
    }
    return page(
      'The forbidden road',
      'White handprints cover every wall. The Dead Horses paint them on ground they forbid.',
      () => ZTK('dhr', 'stops2:bad', [stopIndex, 'a']),
      0,
      'DHROAD',
    );
  }
  /** Asks whether to go into the Pitt mill, and plays out the search. */
  function askEnterMill(): void {
    return menu(
      'Go in?',
      ['Go through the gate', 'Stay out'],
      (choice) => {
        'ram';
        if (choice) return ld('stops', 'stop');
        // The mill can be searched once.
        Z.pt = 1;
        // Under 15 the party dies, under 40 it fights, otherwise it finds loot.
        const roll = rnd(100);
        if (roll < 15) {
          Z.ca = 'the creatures of the Pitt';
          return page(
            'The Pitt',
            'The gate swings shut behind you. Something huge comes out of the steam. Nobody comes back out.',
            () => ZTK('pitd', 'end:over'),
            0,
            'PITT',
          );
        }
        let millText: string;
        if (roll < 40) {
          const ammoSpent = Math.min(Z.a, rr(10, 30));
          Z.a -= ammoSpent;
          millText =
            'Feral creatures nest in the mill. You fight your way out and spend ' +
            ammoSpent +
            ' ammo.\n' +
            hurtSomeone('# is mauled.', 25, 'feral creatures', 1) +
            '\n' +
            hurtSomeone('# is hit.', 20, 'feral creatures', 1);
        } else {
          const ammoFound = am(rr(20, 50));
          Z.p += 2;
          Z.e++;
          Z.a += ammoFound;
          millText =
            'Racks of steel, parts and ammo. +2 spare parts, +1 scrap and electronics, +' +
            ammoFound +
            ' ammo.';
        }
        pg(
          'The Pitt',
          millText + dd(),
          () => ZTK(roll < 40 ? 'pitf' : 'pitl', 'stops:stop'),
          'PITT',
        );
      },
      { hd: ah('PITT', 'Go in?'), y0: 208, rw: 2 },
    );
  }
  /**
   * The Pitt: its talk first, then the open gate.
   * @param talkDone Set once the talk has been shown.
   */
  function showPitt(talkDone?: number): void {
    'ram';
    if (!talkDone) return ZTK('pitt', 'stops2:pitt', [1]);
    page(
      'The Pitt',
      'The gate stands open. The mill beyond is silent, bones on the rails. Something moves in the steam.',
      () => askEnterMill(),
      0,
      'PITT',
    );
  }
  return {
    river: showRiverMenu,
    pitt: showPitt,
    road: takeRoad,
    bad: walkBadRoad,
  };
});
