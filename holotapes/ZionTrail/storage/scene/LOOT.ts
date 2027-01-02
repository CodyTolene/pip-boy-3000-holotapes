/**
 * Things the party finds or buys: weapons, circuit boards for the Eyebot and
 * perks. Other scenes call `pkup` for a perk, `wfind` for a found weapon and
 * `wbuy` for a trading post's weapon shop.
 */
(function (): ZionTrailLootScene {
  /** The name of the road picture for the leg the party is on. */
  const roadPictureName = (): string =>
    'RP_' + RB[Z.m < CW ? 0 : Math.max(1, leg())];
  /** The weapon names of each power, 1 (first list) to 5 (last list). */
  const weaponNamesByPower = [
    [
      'Lead Pipe',
      'Tire Iron',
      'Baseball Bat',
      'Shovel',
      'Police Baton',
      'Pool Cue',
      'Rebar Club',
      'Brass Knuckles',
    ],
    [
      'Combat Knife',
      'Axe',
      'Machete',
      '9mm Pistol',
      '10mm Pistol',
      'Sawed-Off Shotgun',
      'Cattle Prod',
      'War Club',
      'Pipe Pistol',
    ],
    [
      'Hunting Rifle',
      '10mm SMG',
      'Combat Shotgun',
      'Lever Action Rifle',
      '12 Gauge Shotgun',
      'Sledgehammer',
      'Laser Pistol',
      '.45 Auto Pistol',
      'Pump Shotgun',
      '.357 Revolver',
    ],
    [
      'Assault Rifle',
      'Service Rifle',
      'Combat Rifle',
      'Laser Rifle',
      'Plasma Pistol',
      '.44 Magnum',
      'Super Sledge',
      '.45 Auto SMG',
    ],
    ['Sniper Rifle', 'Plasma Rifle', 'Flamer', 'Power Fist', 'Rocket Launcher'],
  ];
  /** The names of the rare weapons, which have power 6. */
  const rareWeaponNames = [
    'Gauss Rifle',
    'Minigun',
    'Gatling Laser',
    'Missile Launcher',
    'Anti-Materiel Rifle',
  ];
  /**
   * The price in caps of a weapon of the given power (1 to 6), in steps of 5
   * caps. The first table scales it by the party's background (`Z.bg`), the
   * second by the weapon's power.
   */
  const weaponPrice = (power: number): number =>
    5 *
    Math.round(
      ([1600, 800, 400][Z.bg] * [3, 6, 10, 15, 22, 32][power - 1]) / 500,
    );
  /** The perks, in the order of the ranks in `Z.pk`. */
  const perks: ZionTrailLootPerk[] = [
    ['Toughness', 'Takes 10% less damage a rank.'],
    ['Rad Resistance', 'Rads build up less often.'],
    ['Lead Belly', 'Dirty water adds fewer rads.'],
    ['Scrounger', '25% more ammo found a rank.'],
    ['Fortune Finder', '20% more caps found a rank.'],
    ['Strong Back', 'Carry 25 lb more meat a rank.'],
    ['Animal Friend', 'Creatures lose interest, 15% a rank.'],
    ['Commando', 'Foes are driven off 4% more often.'],
    ['Medic', 'A stimpak heals 10 more a rank.'],
  ];
  /**
   * Makes a random weapon for this part of the trail. `bonus` is added to its
   * power and, when set, makes a rare weapon much more likely.
   */
  function makeWeapon(bonus: number): ZionTrailGearWeapon {
    'ram';
    const currentLeg = leg(),
      power = Math.min(5, rr(1, 2 + ((currentLeg + 1) >> 1)) + bonus);
    // A rare weapon: 30 in 100 with a bonus, else 6 in 100 past leg 2.
    if ((currentLeg > 2 || bonus) && rnd(100) < (bonus ? 30 : 6))
      return [rareWeaponNames[rnd(rareWeaponNames.length)], 6, rr(60, 100)];
    const names = weaponNamesByPower[power - 1];
    return [names[rnd(names.length)], power, rr(45, 95)];
  }
  /**
   * Puts a weapon in the pack, dropping the weakest one when it is full, and
   * gives the text that tells of it.
   */
  function packWeapon(weapon: ZionTrailGearWeapon): string {
    'ram';
    if (Z.pw.length < 4) {
      Z.pw.push(weapon);
      return 'It goes in the pack.';
    }
    let weakestIndex = 0;
    Z.pw.forEach((spare: ZionTrailGearWeapon, spareIndex: number): void => {
      'ram';
      if (spare[1] < Z.pw[weakestIndex][1]) weakestIndex = spareIndex;
    });
    if (Z.pw[weakestIndex][1] < weapon[1]) {
      const dropped = Z.pw[weakestIndex];
      Z.pw[weakestIndex] = weapon;
      return 'The pack is full: ' + dropped[0] + ' is left behind for it.';
    }
    return 'The pack is full. You leave it behind.';
  }
  /**
   * Gives a found weapon, or a circuit board for the Eyebot, and shows it.
   * `title` and `text` start the page, `tail` ends the text, `onNext` is
   * called after the page, `picture` replaces the usual one, and `better` is
   * 1 for a better weapon with no chance of a circuit board.
   */
  function findWeapon(
    title: string,
    text: string,
    tail: string | 0 | undefined,
    onNext: () => void,
    picture?: string | 0,
    better?: number,
  ): void {
    'ram';
    // A living Eyebot (party member 1) with fewer than two boards may get
    // one: 30 in 100 for the first, 20 in 100 for the second.
    if (
      !better &&
      Z.h[1] > 0 &&
      (0 | Z.eb) < 2 &&
      rnd(100) < 30 - 10 * (0 | Z.eb)
    ) {
      const boardRank = (Z.eb = 1 + (0 | Z.eb));
      if (boardRank < 2) {
        (Z.wp as ZionTrailGearWeapon[])[1][0] = 'Laser +1';
        Z.wp[1][1] = 3;
      }
      return pg(
        title,
        text +
          ' a circuit board. ' +
          [
            '',
            'Rank 1, Beam Weapon Damage. Eyebot fits it: laser power 3.',
            'Rank 2, V.A.T.S. Accuracy. Eyebot fits it: fight odds +5 in 100.',
          ][boardRank] +
          (tail || ''),
        onNext,
        picture || 'EV_VERT',
      );
    }
    const found = makeWeapon(0 | better!);
    pg(
      title,
      text +
        ' ' +
        found[0] +
        ', power ' +
        found[1] +
        ', ' +
        found[2] +
        '% condition. ' +
        packWeapon(found) +
        (tail || ''),
      onNext,
      picture || roadPictureName(),
    );
  }
  /**
   * Gives a rank of a random perk, or caps when every perk is full, and shows
   * it. `title` and `text` start the page, `onNext` is called after it and
   * `picture` replaces the usual one.
   */
  function givePerk(
    title: string,
    text: string,
    onNext: () => void,
    picture?: string,
  ): void {
    'ram';
    // The numbers of the perks that are below rank 3.
    const openPerks = perks
      .map((perk: ZionTrailLootPerk, perkIndex: number): number => perkIndex)
      .filter((perkIndex: number): boolean => Z.pk[perkIndex] < 3);
    if (!openPerks.length) {
      const capsFound = cf(100);
      Z.c += capsFound;
      sfx('BOTTLE_CAPS-AI-SFX');
      return pg(
        title,
        text + ' ' + capsFound + ' caps. Every perk is at +3.',
        onNext,
        picture || 'EV_VERT',
      );
    }
    const chosenPerk = openPerks[rnd(openPerks.length)];
    Z.pk[chosenPerk]++;
    pg(
      title,
      text +
        ' the perk ' +
        perks[chosenPerk][0] +
        ' is now +' +
        Z.pk[chosenPerk] +
        '. ' +
        perks[chosenPerk][1],
      onNext,
      picture || 'EV_VERT',
    );
  }
  /**
   * Shows the three weapons a trading post sells and sells them; `onBack` is
   * called to leave the shop.
   */
  function showWeaponShop(onBack: () => void): void {
    'ram';
    // The stock is made once for a stop (`Z.ws[0]` is the stop's number):
    // three weapons in full condition, the third a better one.
    if (!(Z.ws && Z.ws[0] == Z.n))
      Z.ws = [
        Z.n,
        [makeWeapon(0), makeWeapon(0), makeWeapon(1)].map(
          (weapon: ZionTrailGearWeapon): ZionTrailGearWeapon => {
            'ram';
            weapon[2] = 100;
            return weapon;
          },
        ),
      ];
    const stock = Z.ws![1];
    menu(
      'Weapons for sale',
      (): string[] =>
        stock
          .map((weapon: ZionTrailGearWeapon | 0): string =>
            weapon
              ? pd(weapon[0], 20) +
                'PWR ' +
                weapon[1] +
                ' ' +
                weaponPrice(weapon[1])
              : 'Sold',
          )
          .concat(['Back']),
      (choice: number): void => {
        'ram';
        const weapon = stock[choice];
        // Entries 0 to 2 are the weapons; the one after them is "Back".
        if (choice > 2) return onBack();
        if (weapon) {
          if (Z.c < weaponPrice(weapon[1]))
            return page('Weapons', 'You cannot afford that.', (): void =>
              showWeaponShop(onBack),
            );
          if (Z.pw.length > 3)
            return page(
              'Weapons',
              'The pack is full. Equip a spare first.',
              (): void => showWeaponShop(onBack),
            );
          Z.c -= weaponPrice(weapon[1]);
          Z.pw.push(weapon);
          stock[choice] = 0;
          page(
            'Weapons',
            'You buy the ' +
              weapon[0] +
              ' (power ' +
              weapon[1] +
              ') for ' +
              weaponPrice(weapon[1]) +
              ' caps. It goes in the pack.',
            (): void => showWeaponShop(onBack),
          );
          return;
        }
        return page('Weapons', 'That one is sold.', (): void =>
          showWeaponShop(onBack),
        );
      },
      { n: 'Caps ' + Z.c + '. All in good shape.' },
    );
  }
  return { pkup: givePerk, wfind: findWeapon, wbuy: showWeaponShop };
});
