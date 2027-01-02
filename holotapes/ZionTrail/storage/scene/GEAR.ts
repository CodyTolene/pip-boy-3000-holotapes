/**
 * The inventory: the weapons each party member carries, repairs, the spare
 * weapons in the pack and the perk list. The core calls `gear` to open it.
 */
(function (): ZionTrailGearScene {
  /**
   * The power the Eyebot's second circuit board adds to the party: 5/3 of a
   * point, which is +5 in 100 fight odds at 3 a point. The Eyebot is party
   * member 1 and must be alive.
   */
  const vatsBoardPower = (): number =>
    (0 | Z.eb) > 1 && Z.h[1] > 0 ? 5 / 3 : 0;
  /** The perks, in the order of the ranks in `Z.pk`. */
  const perks: ZionTrailGearPerk[] = [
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
  /** The party members who carry a weapon, in the order of the list. */
  const carriers: ZionTrailGearCarrier[] = [
    [0, 'Lead'],
    [3, 'BoS'],
    [1, 'Eyebot'],
    [4, 'Roxie'],
  ];
  /** The only weapons Roxie (party member 4) can use. */
  const roxieWeaponNames = [
    'Lead Pipe',
    'Tire Iron',
    'Baseball Bat',
    'Shovel',
    'Police Baton',
    'Pool Cue',
    'Rebar Club',
    'Brass Knuckles',
    'Combat Knife',
    'Axe',
    'Machete',
    'Cattle Prod',
    'War Club',
    'Sledgehammer',
    'Super Sledge',
    'Power Fist',
  ];
  /** A weapon's condition as text. */
  const conditionText = (weapon: ZionTrailGearWeapon): string =>
    weapon[2] ? weapon[2] + '%' : 'BROKE';
  /** The name of a party member. */
  const memberName = (memberIndex: number): string =>
    memberIndex == 1 ? 'Eyebot' : NM[Z.q[memberIndex]];
  /**
   * What a weapon counts for: its power, less when its condition is under
   * 50%.
   */
  const weaponWorth = (weapon: ZionTrailGearWeapon): number =>
    weapon[1] * Math.min(1, weapon[2] / 50);
  /** Rounds to one decimal place. */
  const roundToTenth = (value: number): number => Math.round(10 * value) / 10;
  /**
   * A change in party power as a signed change in fight odds, at 3 in 100 a
   * point.
   */
  const oddsChange = (powerChange: number): string =>
    (powerChange > 0 ? '+' : '') + Math.round(3 * powerChange);
  /** The power of the whole party: every living carrier's weapon. */
  const partyPower = (): number =>
    [0, 3, 1, 4].reduce(
      (total: number, memberIndex: number): number =>
        total +
        (Z.h[memberIndex] > 0
          ? weaponWorth((Z.wp as ZionTrailGearWeapon[])[memberIndex])
          : 0),
      vatsBoardPower(),
    );
  /** Shows the inventory menu; `onBack` is called to leave it. */
  function showGearMenu(onBack: () => void): void {
    'ram';
    const entries = ['Weapons', 'Perks'].concat(
      Z.ql ? ['Quest (taken)'] : [],
      'Back',
    );
    menu(
      IV(),
      entries,
      (choice: number): void => {
        'ram';
        const entry = entries[choice];
        if (entry == 'Weapons') showWeapons(gk(onBack as never));
        else if (entry == 'Perks') showPerks(gk(onBack as never));
        else if (entry[0] == 'Q')
          ld('quest', 'qmenu', [gk(onBack as never) as never]);
        else onBack();
      },
      {
        w: 205,
        hd(): void {
          'ram';
          (H as never as ZionTrailTitle)(IV());
          G.drawImage(sp('KIT'), 250, 62);
          T('Repair kits: ' + Z.k, 322, 152, 16, 3, 0);
        },
      },
    );
  }
  /**
   * Shows who carries which weapon, the pack and the party's power; `onBack`
   * is called to leave the list.
   */
  function showWeapons(onBack: () => void): void {
    'ram';
    const carrierLine = (memberIndex: number, shortName: string): string =>
      pd(shortName, 7) +
      (Z.h[memberIndex] > 0
        ? pd((Z.wp as ZionTrailGearWeapon[])[memberIndex][0], 20) +
          conditionText((Z.wp as ZionTrailGearWeapon[])[memberIndex])
        : 'down');
    menu(
      'Weapons',
      (): string[] =>
        carriers
          .map((carrier: ZionTrailGearCarrier): string =>
            carrierLine(carrier[0], carrier[1]),
          )
          .concat([
            'Pack (' + Z.pw.length + ' of 4)',
            'Equip the best',
            'Back',
          ]),
      (choice: number): void => {
        'ram';
        // Entries 0 to 3 are the carriers, then the pack, equip and back.
        if (choice < 4)
          showMemberWeapon(carriers[choice][0], (): void =>
            showWeapons(onBack),
          );
        else if (choice == 4)
          page(
            'Pack',
            Z.pw.length
              ? Z.pw
                  .map(
                    (spare: ZionTrailGearWeapon): string =>
                      spare[0] +
                      ', power ' +
                      spare[1] +
                      ', ' +
                      conditionText(spare),
                  )
                  .join('\n')
              : 'The pack is empty.',
            (): void => showWeapons(onBack),
          );
        else if (choice == 5) equipBest((): void => showWeapons(onBack));
        else onBack();
      },
      {
        // The note under the list, for the entry the cursor is on.
        n(this: ZionTrailScreen): string {
          'ram';
          const power = partyPower(),
            memberIndex = carriers[this.c!] ? carriers[this.c!][0] : -1;
          if (memberIndex >= 0) {
            if (Z.h[memberIndex] > 0)
              return (
                Z.wp[memberIndex][0] +
                ': counts ' +
                roundToTenth(
                  weaponWorth((Z.wp as ZionTrailGearWeapon[])[memberIndex]),
                ) +
                ' of ' +
                roundToTenth(power) +
                ' party power. Fight odds ' +
                oddsChange(power - 10) +
                ' in 100.' +
                (memberIndex == 1 && vatsBoardPower()
                  ? ' V.A.T.S. board +5 in 100.'
                  : '')
              );
            return memberName(memberIndex) + ' is down: counts nothing.';
          }
          return (
            'Party power ' +
            roundToTenth(power) +
            ': fight odds ' +
            oddsChange(power - 10) +
            ' in 100 (start 10, 3 a point). Kits ' +
            Z.k +
            '.'
          );
        },
      },
    );
  }
  /**
   * Shows one party member's weapon: repair it or swap in a spare. `onBack`
   * is called to leave the menu.
   */
  function showMemberWeapon(memberIndex: number, onBack: () => void): void {
    'ram';
    const carried = (Z.wp as ZionTrailGearWeapon[])[memberIndex],
      rows: ZionTrailGearRow[] = [];
    if (Z.h[memberIndex] <= 0)
      return page(
        'Weapons',
        memberName(memberIndex) + ' is not with you any more.',
        onBack,
      );
    if (carried[2] < 100)
      rows.push([
        'Repair with a kit (' + Z.k + ')',
        (): void => repairWeapon(memberIndex, 0, onBack),
      ]);
    // Only the Eyebot (party member 1) can be repaired with a spare part.
    if (carried[2] < 100 && memberIndex == 1)
      rows.push([
        'Repair with a part (' + Z.p + ')',
        (): void => repairWeapon(memberIndex, 1, onBack),
      ]);
    // The Eyebot's laser cannot be swapped; Roxie (4) takes only her own kind.
    if (memberIndex != 1)
      Z.pw.forEach((spare: ZionTrailGearWeapon, spareIndex: number): void => {
        if (memberIndex != 4 || roxieWeaponNames.indexOf(spare[0]) >= 0)
          rows.push([
            pd(spare[0], 20) +
              'PWR ' +
              spare[1] +
              ' ' +
              conditionText(spare) +
              ' ' +
              // "+" for a stronger spare, "-" for a weaker one, "=" for the same.
              '=+-'[
                weaponWorth(spare) > weaponWorth(carried)
                  ? 1
                  : weaponWorth(spare) < weaponWorth(carried)
                    ? 2
                    : 0
              ],
            (): void => swapWeapon(memberIndex, spareIndex, onBack),
            spare,
          ]);
      });
    rows.push(['Back', onBack]);
    menu(
      memberName(memberIndex),
      rows.map((row: ZionTrailGearRow): string => row[0]),
      (choice: number): void => rows[choice][1](),
      {
        // The note under the menu, for the entry the cursor is on.
        n(this: ZionTrailScreen): string {
          'ram';
          const spare = ((rows[this.c!] || 0) as ZionTrailGearRow)[2],
            worthChange = spare ? weaponWorth(spare) - weaponWorth(carried) : 0;
          if (spare)
            return (
              'Counts ' +
              roundToTenth(weaponWorth(spare)) +
              ' against ' +
              roundToTenth(weaponWorth(carried)) +
              ' now: ' +
              (worthChange
                ? (worthChange > 0 ? 'stronger' : 'weaker') +
                  ', fight odds ' +
                  oddsChange(worthChange) +
                  ' in 100.'
                : 'no change.')
            );
          return (
            carried[0] +
            ': power ' +
            carried[1] +
            (carried[2]
              ? ', condition ' + conditionText(carried)
              : ', broken, does nothing') +
            '.' +
            (memberIndex == 1
              ? vatsBoardPower()
                ? ' V.A.T.S. board: +5 in 100.'
                : ''
              : ' Pick a spare to swap.')
          );
        },
      },
    );
  }
  /**
   * Repairs a party member's weapon with a kit, or with a spare part when
   * `usePart` is set; `onBack` is called after the result page.
   */
  function repairWeapon(
    memberIndex: number,
    usePart: number,
    onBack: () => void,
  ): void {
    'ram';
    const weapon = (Z.wp as ZionTrailGearWeapon[])[memberIndex];
    if (usePart ? Z.p < 1 : Z.k < 1)
      return page(
        'Repair',
        usePart
          ? 'You have no spare part.'
          : 'You have no repair kit. Find one, or buy one at a trading post.',
        onBack,
      );
    if (usePart) Z.p--;
    else Z.k--;
    // A part gives back 40% condition, a kit 70%.
    weapon[2] = Math.min(100, weapon[2] + (usePart ? 40 : 70));
    sfx('REPAIRWEAPON-AI-SFX');
    page(
      'Repair',
      (memberIndex == 1
        ? "Eyebot's laser"
        : memberName(memberIndex) + "'s " + weapon[0]) +
        ' is back to ' +
        weapon[2] +
        '%.',
      onBack,
    );
  }
  /**
   * Swaps a party member's weapon with spare `spareIndex` from the pack;
   * `onBack` is called after the result page.
   */
  function swapWeapon(
    memberIndex: number,
    spareIndex: number,
    onBack: () => void,
  ): void {
    'ram';
    const oldWeapon = (Z.wp as ZionTrailGearWeapon[])[memberIndex];
    (Z.wp as ZionTrailGearWeapon[])[memberIndex] = Z.pw[spareIndex];
    Z.pw[spareIndex] = oldWeapon;
    page(
      'Weapons',
      memberName(memberIndex) +
        ' takes the ' +
        Z.wp[memberIndex][0] +
        '. The ' +
        oldWeapon[0] +
        ' goes in the pack.',
      onBack,
    );
  }
  /**
   * Gives each party member the best spare weapon they can use; `onBack` is
   * called after the result page.
   */
  function equipBest(onBack: () => void): void {
    'ram';
    let report = '';
    // Party members 4 (Roxie), 3 and 0; the Eyebot (1) keeps its laser.
    [4, 3, 0].forEach((memberIndex: number): void => {
      'ram';
      if (Z.h[memberIndex] <= 0) return;
      // The best spare found so far, or -1 while the carried weapon is best.
      let bestSpareIndex = -1;
      Z.pw.forEach((spare: ZionTrailGearWeapon, spareIndex: number): void => {
        'ram';
        if (
          (memberIndex != 4 || roxieWeaponNames.indexOf(spare[0]) >= 0) &&
          weaponWorth(spare) >
            weaponWorth(
              bestSpareIndex < 0
                ? (Z.wp as ZionTrailGearWeapon[])[memberIndex]
                : Z.pw[bestSpareIndex],
            )
        )
          bestSpareIndex = spareIndex;
      });
      if (bestSpareIndex >= 0) {
        const oldWeapon = (Z.wp as ZionTrailGearWeapon[])[memberIndex];
        (Z.wp as ZionTrailGearWeapon[])[memberIndex] = Z.pw[bestSpareIndex];
        Z.pw[bestSpareIndex] = oldWeapon;
        report +=
          memberName(memberIndex) +
          ' takes the ' +
          Z.wp[memberIndex][0] +
          '.\n';
      }
    });
    page(
      'Weapons',
      report || 'Nothing in the pack is better than what they carry.',
      onBack,
    );
  }
  /** Shows the perk list; `onBack` is called to leave it. */
  function showPerks(onBack: () => void): void {
    'ram';
    let selected = 0;
    cur = {
      o: 1,
      d(): void {
        'ram';
        (H as never as ZionTrailTitle)('Perks');
        perks.forEach((perk: ZionTrailGearPerk, perkIndex: number): void => {
          'ram';
          // Rows are 19 pixels apart, the first centred on y 56.
          const rowY = 56 + 19 * perkIndex,
            rank = Z.pk[perkIndex];
          if (perkIndex == selected)
            G.setColor(1)
              .fillRect(40, rowY - 9, 360, rowY + 9)
              .setColor(2)
              .drawRect(40, rowY - 9, 360, rowY + 9);
          T(
            pd(perk[0], 17) + (rank ? '+' + rank : '-'),
            48,
            rowY,
            18,
            perkIndex == selected ? HT : rank ? 3 : 2,
            -1,
          );
        });
        T(perks[selected][1], 200, 244, 16, 3, 0);
        T('Turn a wheel   Press left wheel: back', 200, 276, 16, 2, 0);
      },
      a(direction: number): void {
        'ram';
        if (!direction) return onBack();
        selected = (selected + direction + perks.length) % perks.length;
        draw();
      },
      b(direction: number): void {
        'ram';
        cur.a(direction > 0 ? 1 : -1);
      },
    };
    draw();
  }
  return { gear: showGearMenu };
});
