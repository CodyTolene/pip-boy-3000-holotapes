/**
 * The things that happen on the trail between stops: lost food, storms,
 * breakdowns, finds and the offers that open other scenes. The core calls
 * `event` once for a day's event.
 */
(function (): ZionTrailEventsScene {
  /** Chance in 100 that a day's event is a stranger offering a job. */
  const questOfferChance = 10;
  /** The name of the road picture for the leg the party is on. */
  const roadPictureName = (): string =>
    'RP_' + RB[Z.m < CW ? 0 : Math.max(1, leg())];
  /** Event pictures that do not fit the snow of leg 3. */
  const picturesNotForSnow = [
    'EV_CARA',
    'EV_DUST',
    'EV_SAND',
    'EV_RAD',
    'EV_FLOOD',
    'EV_VERT',
    'EV_PILE',
    'EV_GRAV',
  ];
  /** The picture to show for an event: its own, or the road picture. */
  const eventPicture = (pictureName?: string): string =>
    !pictureName ||
    (Z.m >= CW && leg() == 3 && picturesNotForSnow.indexOf(pictureName) >= 0)
      ? roadPictureName()
      : pictureName;
  /**
   * Hurts one party member picked at random and gives the text for it.
   * `text` has a `#` where the name goes, `damage` and `cause` are passed on
   * to `hurt`, and `canHitEyebot` lets the Eyebot (kind 16) be picked too.
   */
  function hurtRandomMember(
    text: string,
    damage: number,
    cause: string,
    canHitEyebot?: number,
  ): string {
    'ram';
    const candidates = live().filter(
      (memberIndex: number): number | boolean =>
        canHitEyebot || Z.q[memberIndex] != 16,
    );
    const victimIndex = candidates[rnd(candidates.length)];
    if (victimIndex === undefined)
      return 'Eyebot hovers clear. Nobody is hurt.';
    return (
      text.replace('#', NM[Z.q[victimIndex]]) +
      ' ' +
      hurt(victimIndex, damage, cause, canHitEyebot)
    );
  }
  /**
   * Takes a brahmin away; with none left the party goes on foot. `ranOff` is
   * set when the brahmin ran away rather than died.
   */
  function loseBrahmin(ranOff?: number): string {
    'ram';
    Z.b--;
    if (Z.b) return ' One brahmin is left to pull the cart.';
    ZQ.push('foot');
    const leftBehindText = bags();
    return (
      (ranOff ? ' The last brahmin is gone.' : ' The last brahmin is dead.') +
      ' You leave the cart and go on foot.' +
      (leftBehindText ? ' ' + leftBehindText : '')
    );
  }
  /** Makes one party member ill; a stimpak is used when health is low. */
  function fallIll(): string {
    'ram';
    // The Eyebot (kind 16) cannot fall ill.
    const candidates = live().filter(
      (memberIndex: number): boolean => Z.q[memberIndex] != 16,
    );
    const victimIndex = candidates[rnd(candidates.length)];
    const victimName = NM[Z.q[victimIndex]];
    if (victimIndex === undefined)
      return 'A fever goes round the camp. Eyebot hovers clear of it.';
    if (Z.h[victimIndex] <= 30 && Z.i > 0) {
      Z.i--;
      return victimName + ' falls ill and takes a stimpak.';
    }
    return victimName + ' falls ill. ' + hurt(victimIndex, 25, 'illness');
  }
  /**
   * Every trail event: first leg, last leg, what it does, and for some a
   * picture and a leg it never happens on. More are added below `playEvent`.
   */
  const trailEvents: ZionTrailEventsRow[] = [
    [
      0,
      5,
      (): string => {
        'ram';
        const foodLost = rr(10, 40);
        Z.f = Math.max(0, Z.f - foodLost);
        return 'Radroaches got into the food. You lose ' + foodLost + ' lb.';
      },
    ],
    [
      0,
      5,
      (): string => {
        if (Z.b) {
          if (rnd(10) < 3)
            return (
              'A brahmin bolts at a noise and runs off into the waste. You search a day, but it is gone.' +
              loseBrahmin(1) +
              dd()
            );
          return 'A brahmin wandered off. You lose a day finding it.' + dd();
        }
        return 'A backpack strap tears. You lose a day mending it.' + dd();
      },
    ],
    [
      0,
      5,
      (): string => {
        'ram';
        const breakdownText = Z.b
          ? 'The cart breaks down'
          : 'A backpack frame snaps';
        if (Z.p > 0) {
          Z.p--;
          return (
            breakdownText + '. You swap in a spare part and lose a day.' + dd()
          );
        }
        return (
          breakdownText +
          ' and you have no spare part. Three days lost.' +
          dd() +
          dd() +
          dd()
        );
      },
    ],
    [
      0,
      5,
      (): string => {
        'ram';
        const capsFound = cf(rr(15, 60));
        Z.c += capsFound;
        sfx('BOTTLE_CAPS-AI-SFX');
        return 'You find a stash and pocket ' + capsFound + ' caps.';
      },
    ],
    [0, 5, fallIll],
    [
      0,
      3,
      (): string =>
        'You lose the trail and spend a day finding it again.' + dd(),
    ],
    [
      0,
      5,
      (): string => {
        'ram';
        // The 20 water comes out of the dirty water first, then the pure.
        const dirtyWaterLost = Math.min(Z.y, 20);
        Z.y -= dirtyWaterLost;
        Z.w = Math.max(0, Z.w - (20 - dirtyWaterLost));
        return 'A canteen springs a leak. You lose 20 water.';
      },
    ],
    [
      0,
      5,
      (): string => {
        'ram';
        const foodSpoiled = Math.round(Z.f / 10);
        Z.f -= foodSpoiled;
        return leg() == 3
          ? 'Frost splits the tins. ' + foodSpoiled + ' lb of food is ruined.'
          : 'Heat spoils ' + foodSpoiled + ' lb of food.';
      },
    ],
    [
      4,
      5,
      (): string => {
        'ram';
        if (Z.c >= 40) {
          Z.c -= 40;
          Z.i += 2;
          return 'A Sorrows camp sells you 2 stimpaks for 40 caps.';
        }
        return 'A Sorrows camp sells medical supplies. You are short on caps.';
      },
    ],
    [
      4,
      5,
      (): 0 => {
        ld('fight', 'raid');
        return 0;
      },
    ],
    [
      1,
      5,
      (): 0 => {
        ld('fight', 'wild');
        return 0;
      },
    ],
    [
      2,
      5,
      (): 0 => {
        ld('site', 'cave');
        return 0;
      },
    ],
    [
      0,
      0,
      (): 0 => {
        ld('site', 'cave');
        return 0;
      },
    ],
    [
      1,
      4,
      (): string => {
        'ram';
        // The Eyebot (kind 16) needs no duster and takes no rads.
        const wearers = live().filter(
          (memberIndex: number): boolean => Z.q[memberIndex] != 16,
        );
        if (Z.u >= wearers.length)
          return 'A radiation storm rolls over the trail. Everyone has a duster and the party rides it out.';
        wearers.forEach((memberIndex: number): void => {
          Z.x[memberIndex] = Math.min(100, Z.x[memberIndex] + rr(8, 16));
        });
        return (
          'A radiation storm rolls over the trail. Everyone without a duster takes rads.' +
          dd()
        );
      },
      'EV_RAD',
      3,
    ],
    [
      1,
      2,
      (): string => {
        'ram';
        // The water comes out of the dirty water first, then the pure.
        const waterLost = rr(5, 15);
        const dirtyWaterLost = Math.min(Z.y, waterLost);
        Z.y -= dirtyWaterLost;
        Z.w = Math.max(0, Z.w - (waterLost - dirtyWaterLost));
        return (
          'A dust storm swallows the road. You shelter for a day and the canteens lose ' +
          waterLost +
          ' water.' +
          dd()
        );
      },
      'EV_DUST',
    ],
  ];
  /** Plays one trail event: a quest or trade offer, or one from the list. */
  function playEvent(): void {
    'ram';
    const currentLeg = leg();
    if (currentLeg >= 4 && !Z.jg && rnd(100) < 7) return ld('trade', 'joshua');
    if (currentLeg && !Z.ql && Z.m >= Z.qn && rnd(100) < questOfferChance) {
      // No other job is offered for the next 250 miles.
      Z.qn = Z.m + 250;
      return ld('quest', 'qoffer', [trail as never]);
    }
    const possibleEvents = trailEvents.filter(
      (row: ZionTrailEventsRow): boolean =>
        currentLeg >= row[0] && currentLeg <= row[1] && row[4] !== currentLeg,
    );
    // `Z.ev` holds the numbers of the last three events, so they do not repeat.
    const freshEvents = possibleEvents.filter(
      (row: ZionTrailEventsRow): boolean =>
        Z.ev.indexOf(trailEvents.indexOf(row)) < 0,
    );
    const choices = freshEvents.length ? freshEvents : possibleEvents;
    const chosenEvent = choices[rnd(choices.length)];
    Z.ev.push(trailEvents.indexOf(chosenEvent));
    if (Z.ev.length > 3) Z.ev.shift();
    const eventText = chosenEvent[2]();
    if (eventText)
      pg(
        'On the trail',
        eventText,
        (): void =>
          ZTK('ev' + trailEvents.indexOf(chosenEvent), 'travel:trail'),
        eventPicture(chosenEvent[3]),
      );
  }
  trailEvents.push(
    [
      4,
      4,
      (): string => {
        'ram';
        // The water comes out of the dirty water first, then the pure.
        const waterLost = rr(5, 15);
        const dirtyWaterLost = Math.min(Z.y, waterLost);
        Z.y -= dirtyWaterLost;
        Z.w = Math.max(0, Z.w - (waterLost - dirtyWaterLost));
        return (
          'A dust storm swallows the road. You shelter for a day and the canteens lose ' +
          waterLost +
          ' water.' +
          dd()
        );
      },
      'EV_SAND',
    ],
    [
      3,
      3,
      (): string => {
        'ram';
        // The water comes out of the dirty water first, then the pure.
        const waterLost = rr(5, 15);
        const dirtyWaterLost = Math.min(Z.y, waterLost);
        Z.y -= dirtyWaterLost;
        Z.w = Math.max(0, Z.w - (waterLost - dirtyWaterLost));
        return (
          'A blizzard shuts the pass. You shelter for a day and ice splits the canteens: ' +
          waterLost +
          ' water lost.' +
          dd()
        );
      },
      'EV_SNOW',
    ],
    [
      3,
      4,
      (): string =>
        'A rockfall blocks the road. Clearing it takes a day.' +
        (rnd(100) < 35
          ? '\n' +
            hurtRandomMember('A boulder slips. # is hit.', 15, 'a rockfall', 1)
          : '') +
        dd(),
      'EV_ROCK',
    ],
    [
      1,
      2,
      (): string => {
        'ram';
        Z.y += 12;
        return (
          'A flash flood has washed the road out. You lose a day and fill the canteens with runoff. +12 dirty water.' +
          dd()
        );
      },
      'EV_FLOOD',
    ],
    [
      0,
      5,
      (): string => {
        if (Z.b) {
          if (rnd(2) < 1)
            return (
              'A brahmin eats glowing moss from a dry pool and drops. It does not get up.' +
              loseBrahmin()
            );
          return 'A brahmin noses at glowing moss in a dry pool. You haul it away in time.';
        }
        return 'A pool glows green by the trail. You steer well clear of it.';
      },
    ],
  );
  return { event: playEvent };
});
