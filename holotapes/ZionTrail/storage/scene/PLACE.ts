/**
 * A building or a wreck found beside the trail. The core calls `place` when
 * the party reaches one on the route and `cabin` to show its menu.
 */
(function (): ZionTrailPlaceScene {
  /**
   * Hurts a random living party member and gives the line that tells of it.
   * `text` is the line, with `#` where the name goes; `damage` and
   * `causeOfDeath` are passed on to the core's `hurt`. Eyebot (character 16)
   * is only picked when `hitsEyebot` is set.
   */
  function hurtSomeone(
    text: string,
    damage: number,
    causeOfDeath: string,
    hitsEyebot?: number,
  ): string {
    'ram';
    const candidates = live().filter(
      (member) => hitsEyebot || Z.q[member] != 16,
    );
    const victim = candidates[rnd(candidates.length)];
    return victim === undefined
      ? 'Eyebot hovers clear. Nobody is hurt.'
      : text.replace('#', NM[Z.q[victim]]) +
          ' ' +
          hurt(victim, damage, causeOfDeath, hitsEyebot);
  }
  /**
   * Rolls for a repair kit and counts it; 1 when one is found. The chance
   * drops with every kit found before and every kit carried, to 10 in 100
   * at the least.
   */
  function findRepairKit(): number {
    'ram';
    if (rnd(100) >= Math.max(10, 60 - 20 * Z.kf - 10 * Z.k)) return 0;
    Z.k++;
    Z.kf++;
    return 1;
  }
  /**
   * The buildings, kinds 0 to 5: picture, name, first and last leg it turns
   * up on, and the two things to do there.
   */
  const buildings: ZionTrailPlaceKind[] = [
    ['B_GAS', 'A gas station', 0, 2, 'Search the station', 'Strip the pumps'],
    [
      'B_DINER',
      'A roadside diner',
      1,
      4,
      'Search the diner',
      'Raid the pantry',
    ],
    [
      'B_CHAPEL',
      'A little chapel',
      3,
      3,
      'Search the chapel',
      'Rest in the pews',
    ],
    ['B_VAULT', 'An abandoned vault', 3, 5, 'Search the entrance', 'Go inside'],
    [
      'B_RADIO',
      'A radio station',
      1,
      4,
      'Search the station',
      'Listen to the radio',
    ],
    ['B_BARN', 'An old barn', 1, 2, 'Search the barn', 'Search the hayloft'],
  ];
  /** The wrecks, kinds 6 to 9, laid out like the buildings. */
  const wrecks: ZionTrailPlaceKind[] = [
    [
      'EV_PILE',
      'A pile of wrecked cars',
      0,
      5,
      'Strip the engines',
      'Open the trunks',
    ],
    [
      'EV_CARA',
      'An abandoned caravan',
      1,
      5,
      'Search the wagons',
      'Check the strongbox',
    ],
    [
      'EV_VERT',
      'A crashed vertibird',
      2,
      5,
      'Strip the wreck',
      'Open the cargo bay',
    ],
    ['EV_GRAV', 'A row of graves', 0, 5, 'Check the crosses', 'Dig a little'],
  ];
  /** Takes the next place off the route and shows its talk, then its menu. */
  function reachPlace(): void {
    'ram';
    // A route entry is the mile and the kind of place.
    const placeKind = Z.sp.shift()![1];
    ZTK('pl' + placeKind, 'place:cabin', [placeKind]);
  }
  /**
   * Carries out the entry picked on a place's menu and tells what came of it.
   * `kindIndex` is the place's number (6 and up are wrecks), `kind` its
   * record, `picture` and `title` its picture and name, `isVault` is set for
   * the vault, and `choice` is the entry: 0 the search, 1 the place's own
   * action, 2 moving on.
   */
  function doPlaceAction(
    kindIndex: number,
    kind: ZionTrailPlaceKind,
    picture: string,
    title: string,
    isVault: boolean,
    choice: number,
  ): void {
    'ram';
    if (choice == 2) return trail();
    if (kindIndex > 5)
      return ld('wreck', 'srch', [kind, kindIndex - 6, choice]);
    const roll = rnd(100);
    const survivors = live();
    /** The text that tells what happened. */
    let outcome: string;
    if (choice == 1) {
      if (picture == 'B_CHAPEL') return ld('camp', 'rest', [trail as never]);
      if (picture == 'B_RADIO') {
        // Looks for the next crossroads (stop kind "x") ahead.
        let crossroads = Z.n;
        while (crossroads < ZI && ST(crossroads)![2] != 'x') crossroads++;
        if (crossroads == ZI)
          outcome =
            'Static, and a tune from before the war. Nothing else is on the air.';
        else {
          // The radio names the bad road (0 left, 1 right) 80 times in 100,
          // and the good one otherwise.
          const namedRoad =
            rnd(100) < 80
              ? (Z as ZionTrailRoadState)[XX(crossroads)]
              : 1 - (Z as ZionTrailRoadState)[XX(crossroads)];
          (Z as ZionTrailRoadState)[XK(crossroads)] = namedRoad + 1;
          Z.rq = [crossroads, namedRoad];
          outcome =
            "A voice crackles: 'Keep off the " +
            ['left', 'right'][namedRoad] +
            " road at the next crossroads. It does not come back.'";
        }
      } else if (picture == 'B_VAULT')
        if (roll < 45) {
          Z.i++;
          Z.r++;
          outcome =
            'Medical shelves line the first room. +1 stimpak and +1 RadAway.';
        } else {
          if (roll < 85)
            return ld('loot', 'wfind', [
              title,
              'On a rack inside:',
              dd(),
              trail as never,
              picture,
            ]);
          // Everyone takes 10 rads; Eyebot (character 16) takes none.
          survivors.forEach(
            (member) =>
              (Z.x[member] =
                Z.q[member] == 16 ? 0 : Math.min(100, Z.x[member] + 10)),
          );
          outcome =
            'The air inside is hot. Everyone' +
            (survivors.some((member) => Z.q[member] == 16)
              ? ' but Eyebot'
              : '') +
            ' takes 10 rads before you back out.';
        }
      else if (picture == 'B_GAS')
        if (roll < 60) {
          const partsFound = rr(1, 2);
          Z.p += partsFound;
          outcome =
            'The pumps hold good parts. +' +
            partsFound +
            (partsFound > 1 ? ' spare parts.' : ' spare part.');
        } else if (roll < 82) {
          const ammoFound = am(rr(10, 25));
          Z.a += ammoFound;
          outcome =
            'A cashier cage holds an ammo box. +' + ammoFound + ' ammo.';
        } else
          outcome = hurtSomeone(
            'A pump blows. # is hit.',
            15,
            'an explosion',
            1,
          );
      else if (picture == 'B_DINER')
        if (roll < 70) {
          const foodFound = rr(25, 60);
          Z.f += foodFound;
          outcome = 'Sealed cans in the back. +' + foodFound + ' lb of food.';
        } else if (roll < 88) {
          const capsFound = cf(rr(15, 45));
          Z.c += capsFound;
          sfx('BOTTLE_CAPS-AI-SFX');
          outcome = 'A register still holds caps. +' + capsFound + ' caps.';
        } else
          outcome = hurtSomeone(
            'Radroaches swarm the kitchen. # is bitten.',
            15,
            'radroaches',
          );
      // What is left is the barn's hayloft.
      else if (roll < 40 && Z.b == 1) {
        Z.b++;
        outcome =
          'A stray brahmin is chewing hay in a stall. It follows you out and takes the other place at the cart. +1 brahmin.';
      } else if (roll < 75) {
        const grainFound = rr(20, 40);
        Z.f += grainFound;
        outcome =
          'Dry hay and a sack of grain in the loft. +' +
          grainFound +
          ' lb of food.';
      } else
        outcome = hurtSomeone(
          'The loft floor gives way. # is hurt in the fall.',
          20,
          'a collapsing floor',
        );
    } else if (roll < 38) {
      // The search, which is the same in every building.
      const stashFood = rr(20, 50);
      const stashCaps = cf(rr(10, 40));
      Z.f += stashFood;
      Z.c += stashCaps;
      sfx('BOTTLE_CAPS-AI-SFX');
      outcome =
        (isVault
          ? 'A stash in the old guard booth. +'
          : 'A stash under the floorboards. +') +
        stashFood +
        ' lb food and ' +
        stashCaps +
        ' caps.';
    } else if (roll < 62) {
      const boxKind = rnd(3);
      if (boxKind == 0) {
        Z.i++;
        outcome = 'A dusty first aid box. +1 stimpak.';
      } else if (boxKind == 1) {
        Z.r++;
        outcome = 'A dusty first aid box. +1 RadAway.';
      } else if (findRepairKit())
        outcome = isVault
          ? 'A rusty toolbox in the guard booth. +1 repair kit.'
          : 'A rusty toolbox under a counter. +1 repair kit.';
      else {
        Z.p++;
        outcome = isVault
          ? 'A rusty toolbox in the guard booth holds a spare part. +1 spare part.'
          : 'A rusty toolbox under a counter holds a spare part. +1 spare part.';
      }
    } else {
      if (roll < 80)
        return ld('loot', 'wfind', [
          title,
          isVault ? 'In a guard locker by the door:' : 'Wrapped in oilcloth:',
          dd(),
          trail as never,
          picture,
        ]);
      outcome =
        roll < 90
          ? hurtSomeone(
              isVault
                ? 'Radroaches nest in the guard booth. # is bitten.'
                : 'Radroaches nest in the walls. # is bitten.',
              15,
              'radroaches',
            )
          : isVault
            ? hurtSomeone(
                'A rusted walkway gives way. # is hurt in the fall.',
                20,
                'a collapsing walkway',
              )
            : hurtSomeone(
                'The floor gives way. # is hurt in the fall.',
                20,
                'a collapsing floor',
              );
    }
    pg(title, outcome + dd(), trail, picture);
  }
  /**
   * Shows the menu of place `kindIndex`; picks a building that turns up on
   * this leg of the trail when none is given.
   */
  function showPlaceMenu(kindIndex?: number): void {
    'ram';
    if (kindIndex === undefined) {
      const currentLeg = leg();
      const fittingBuildings = buildings.filter(
        (building) => currentLeg >= building[2] && currentLeg <= building[3],
      );
      kindIndex = buildings.indexOf(
        fittingBuildings[rnd(fittingBuildings.length)],
      );
    }
    const kind = kindIndex < 6 ? buildings[kindIndex] : wrecks[kindIndex - 6];
    const picture = kind[0];
    const isVault = picture == 'B_VAULT';
    const title = kind[1];
    menu(
      title,
      [kind[4], kind[5], 'Move on'],
      (choice) =>
        doPlaceAction(kindIndex, kind, picture, title, isVault, choice),
      {
        hd: ah(picture, title),
        y0: 208,
        rw: 3,
      },
    );
  }
  return { place: reachPlace, cabin: showPlaceMenu };
});
