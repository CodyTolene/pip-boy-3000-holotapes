/**
 * The stops along the trail: arriving at one, its menu, the hunt, the water
 * seller, scouting a crossroads and the Rim Road into Zion. The core calls
 * `stop`, `arrive` and `fillUp`.
 */
(function (): ZionTrailStopsScene {
  /** What the locals say at a stop, by the mile the stop is at. */
  const localTalk: Record<number, string> = {
    90: 'Old ridge road. Watch the packs for radroaches.',
    470: 'Traders say the big rivers run low by late summer.',
    1e3: 'Dust Basin is past the crossroads, with no water for days. One of the two roads runs to Salt Lake City. Fill up.',
    1150: 'Rad storms roll through the basin. Dusters help.',
    1260: 'The Rockies are ahead. Nights turn cold from fall on.',
    1400: 'Thin air, thin trail. Rest before the long descent.',
    1540: 'West of the divide the White Legs raid the Utah trail. Keep your ammo up.',
    1760: 'Salt crust glares white. The Green River is behind you.',
    1830: 'The Dead Horses paint white handprints on ground they forbid. Respect them.',
    1860: 'Tribal camps trade here. Ask about the road into Zion.',
    1965: 'The Narrows is quick but wet, and no cart fits down it: a gate hand leads yours round by the Rim Road. The Rim Road is long and safer, but the White Legs still ride it.',
  };
  /** The menu entry that asks for a job at a waystation. */
  const askForWorkLabel = 'Ask around for work';
  /**
   * Buys 40 dirty water for 2 caps.
   * @param onBack Called when the page is closed.
   */
  function fillUp(onBack: () => void): void {
    'ram';
    if (Z.c < 2) return page('Water', 'You cannot afford that.', onBack);
    Z.c -= 2;
    Z.y += 40;
    page(
      'Water',
      'You pay 2 caps and fill the canteens. +40 dirty water. It adds rads.',
      onBack,
    );
  }
  /**
   * Spends a day hunting for food.
   * @param onBack Called after the hunt's page and talk.
   */
  function hunt(onBack: () => void): void {
    'ram';
    if (Z.a < 1) return page('Hunt', 'You have no ammo to hunt with.', onBack);
    const shotsFired = Math.min(Z.a, rr(4, 7));
    // The party can carry 100 lb back, and 25 lb more for each point of K(5).
    const carryLimit = 100 + 25 * K(5);
    let kills = 0;
    let foodShot = 0;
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
   * Arrives at the next stop.
   * @param extraText Extra text for the end of the arrival page.
   */
  function arriveAtStop(extraText?: string): void {
    'ram';
    Z.at = 1;
    // The depth of the river here, in feet.
    Z.rd = rr(1, 6);
    // A stop is [miles, name, kind, scene].
    const stopInfo = ST(Z.n)!;
    pg(
      stopInfo[1],
      'You reach ' +
        (stopInfo[2] == 'x' ? 'a crossroads' : stopInfo[1]) +
        ' on ' +
        dts(Z) +
        '.' +
        (stopInfo[2] == 'x'
          ? radioWarningLine()
          : stopInfo[2] == 'p'
            ? ' The mill is dead ground. Nothing here is safe to buy, drink or sleep on.'
            : '') +
        (extraText ? '\n' + extraText : ''),
      () =>
        ZTK(
          's' + Z.n,
          Z.ql &&
            ((Z as ZionTrailQuestState).ql as ZionTrailQuest).t < 2 &&
            ((Z as ZionTrailQuestState).ql as ZionTrailQuest).s == Z.n
            ? 'quest:qstop'
            : 'stops:stop',
          [sb as never],
        ),
      ap(stopInfo),
    );
  }
  /** Shows the menu of the stop the party is at. */
  function showStopMenu(): void {
    'ram';
    if (ZQ.length) return ZTK(ZQ.shift()!, 'stops:stop');
    const stopIndex = Z.n;
    // A stop is [miles, name, kind, scene].
    const stopInfo = ST(stopIndex)!;
    // The kind of stop: z Zion, r river, x crossroads, f the fork at
    // Springdale Gate, p the Pitt, w waystation, c town.
    const stopKind = stopInfo[2];
    if (stopKind == 'z') return ld('end', 'win');
    if (stopKind == 'r') return ld('stops2', 'river', [stopIndex]);
    const isCrossroads = stopKind == 'x';
    const entries =
      stopKind == 'f'
        ? ['Take the Narrows', 'Take the Rim Road']
        : isCrossroads
          ? ['Take the left road', 'Take the right road']
          : ['Continue on the trail'];
    // The Eyebot (16) or Dogmeat (17), when alive, can scout a crossroads.
    if (
      isCrossroads &&
      Z.q.some(
        (member, partyIndex) =>
          (member == 16 || member == 17) && Z.h[partyIndex] > 0,
      )
    )
      entries.push(scoutLabel);
    if (stopKind == 'p') {
      if (!Z.pt) entries.push(searchMillLabel);
      entries.push('Use medicine', IV());
    } else entries.push('Rest a day', 'Hunt', 'Supplies', FILL);
    // A waystation has work on offer 40% of the time, rolled once a visit.
    if (stopKind == 'w' && !(Z.jb && Z.jb[0] == stopIndex))
      Z.jb = [stopIndex, rnd(100) < 40 ? 1 : 0];
    if (stopKind == 'w' || stopKind == 'c') entries.push('Shop', 'Buy weapons');
    if (stopKind == 'w') entries.push('Trade');
    if (stopKind == 'w' && Z.jb![1] == 1 && !Z.ql)
      entries.push(askForWorkLabel);
    if (localTalk[stopInfo[0]]) entries.push('Talk to locals');
    if (stopKind != 'p') entries.push('Use medicine', IV());
    menu(
      stopInfo[1],
      entries,
      (choice) => {
        'ram';
        const entry = entries[choice];
        if (entry[0] == 'C') ld('travel', 'leave');
        else if (entry[0] == 'R') ld('camp', 'rest', [sb as never]);
        else if (entry == 'Hunt') hunt(sb);
        else if (entry == 'Supplies') ld('camp', 'sup', [sb as never]);
        else if (entry == FILL) fillUp(showStopMenu);
        // Prices are 1.3 times the starting ones.
        else if (entry == 'Shop') ld('shop', 'shop', [1.3, 0]);
        else if (entry == 'Buy weapons') ld('loot', 'wbuy', [sb as never]);
        else if (entry == 'Trade') ld('trade', 'tswap', [sb as never]);
        else if (entry == askForWorkLabel) ld('quest', 'work', [sb as never]);
        else if (entry == 'Talk to locals')
          page(stopInfo[1], localTalk[stopInfo[0]], showStopMenu);
        else if (entry == searchMillLabel) ld('stops2', 'pitt');
        else if (entry == scoutLabel) scoutAhead(stopIndex);
        // Letter 9 tells "Take the left road" from "Take the right road".
        else if (isCrossroads)
          ld('stops2', 'road', [stopIndex, entry[9] == 'l' ? 0 : 1]);
        else if (entry == 'Use medicine') ld('camp', 'med', [sb as never]);
        else if (entry == IV()) ld('gear', 'gear', [sb as never]);
        // Letter 9 tells "Take the Narrows" from "Take the Rim Road".
        else leaveGate(entry[9] == 'N' ? 0 : 1);
      },
      {
        n: isCrossroads
          ? crossroadsNote(stopIndex)
          : 'Mile ' + stopInfo[0] + ' of ' + LEN + '   ' + dts(Z),
        hd: ah(ap(stopInfo), stopInfo[1]),
      },
    );
  }
  /**
   * Leaves Springdale Gate.
   * @param route 0 for the Narrows, 1 for the Rim Road.
   */
  function leaveGate(route: number): void {
    'ram';
    if (route == 0) return ZTK('narrows', 'narrows:narrows');
    let roadText = '';
    let daysText = '';
    // The Rim Road takes four days.
    for (let i = 0; i < 4; i++) daysText += day(0, 0);
    if (rnd(100) < 15) {
      const victim = live()[rnd(live().length)];
      Z.a = Math.max(0, Z.a - rr(10, 30));
      Z.c = Math.max(0, Z.c - rr(20, 60));
      roadText =
        'White Legs raiders hit you on the Rim Road.' +
        (victim === undefined
          ? ''
          : ' ' +
            NM[Z.q[victim]] +
            ' is hurt. ' +
            hurt(victim, 25, 'a White Legs raid', 1));
    } else roadText = 'You ride the Rim Road high above the canyon.';
    Z.m = LEN;
    Z.n = ZI;
    Z.at = 1;
    pg(
      'Zion Canyon',
      (daysText ? daysText + '\n' : '') + roadText,
      () => ZTK(/hit you/.test(roadText) ? 'rimr' : 'rim', 'end:win'),
      'S22',
    );
  }
  /** The menu entry that sends a companion down the roads of a crossroads. */
  const scoutLabel = 'Scout ahead (1 day)';
  /** The menu entry that goes into the Pitt. */
  const searchMillLabel = 'Search the steel mill';
  /** The line about the radio warning when arriving at a crossroads. */
  const radioWarningLine = (): string => {
    'ram';
    // Z.rq is [stop, side] of the crossroads the radio warned about.
    const badSide = Z.rq && Z.rq[0] == Z.n ? ['left', 'right'][Z.rq[1]] : 0;
    return badSide
      ? Z.q.some((member, partyIndex) => member == 16 && Z.h[partyIndex] > 0)
        ? ' Eyebot plays the radio again: keep off the ' + badSide + ' road.'
        : ' The radio said to keep off the ' + badSide + ' road.'
      : ' The road splits in two and nothing says which way is safe.';
  };
  /**
   * The note under the menu of a crossroads.
   * @param stopIndex The crossroads.
   */
  const crossroadsNote = (stopIndex: number): string =>
    // The known bad road is kept as 1 for left and 2 for right; 0 is unknown.
    (Z as ZionTrailRoadState)[XK(stopIndex)]
      ? 'The ' +
        ['left', 'right'][(Z as ZionTrailRoadState)[XK(stopIndex)] - 1] +
        ' road is said to be the bad one.'
      : 'Two roads. Nothing says which is safe.';
  /**
   * Sends the Eyebot or Dogmeat ahead at a crossroads, for a day.
   * @param stopIndex The crossroads.
   */
  function scoutAhead(stopIndex: number): void {
    'ram';
    const scout =
      Z.q[
        Z.q.findIndex(
          (member, partyIndex) =>
            (member == 16 || member == 17) && Z.h[partyIndex] > 0,
        )
      ];
    // The bad road: 0 left, 1 right.
    const badSide = (Z as ZionTrailRoadState)[XX(stopIndex)];
    (Z as ZionTrailRoadState)[XK(stopIndex)] = badSide + 1;
    pg(
      'Scout',
      NM[scout] +
        (scout == 16 ? ' flies' : ' runs') +
        ' ahead and back. ' +
        (xb(stopIndex)
          ? 'A red glow and broken overpasses down the '
          : 'White handprints and a green glow down the ') +
        ['left', 'right'][badSide] +
        ' road.' +
        dd(),
      () => ZTK('scout', 'stops:stop'),
      ap(ST(stopIndex)!),
    );
  }
  return { stop: showStopMenu, arrive: arriveAtStop, fillUp: fillUp };
});
