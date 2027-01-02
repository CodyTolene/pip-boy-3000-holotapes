/**
 * The camp scene: the supplies and party screens, medicine, resting a day and
 * purifying water. The core calls `sup`, `pty`, `med`, `rest` and `pur` on it,
 * each with the function that goes back to where the player came from.
 */
(function (): ZionTrailCampScene {
  /** Name of the night camp picture for the stretch the party is on. */
  const campPicture = (): string =>
      Z.m < CW ? 'NIGHTCAMPC' : leg() > 4 ? 'NIGHTCAMPZ' : 'NIGHTCAMP',
    /** The radiation of party member `member`, as text (Eyebot is character 16). */
    radiationText = (member: number): string =>
      Z.q[member] == 16 ? 'immune' : 'rad ' + Z.x[member],
    /** A health value as text. */
    healthText = (health: number): string =>
      health > 0 ? Math.round(health) + '/100 HP' : 'Dead';
  /** Draws party member `member` in pose `pose` with its feet at (x, y). */
  function drawMember(
    member: number,
    pose: string,
    x: number,
    y: number,
  ): void {
    'ram';
    const pictureName = pn(member);
    if (pictureName) sx(pictureName + pq(member, pose), x, y);
  }
  /** Where each party member stands on the party screen: x, y, shadow size, shadow y. */
  const partySpots: ZionTrailCampSpot[] = [
    [68, 144, 'S'],
    [238, 124, 'S', 136],
    [140, 146, 'S'],
    [298, 140, 'M'],
    [342, 146, 'S'],
  ];
  /**
   * Draws the party; `poseOf` gives each member's pose, or 0 to leave the
   * member out.
   */
  function drawParty(poseOf: (index: number) => string | 0): void {
    'ram';
    const members: ZionTrailCampMember[] = [];
    Z.q.forEach((character, member) => {
      'ram';
      const pose = member < 5 && poseOf(member),
        spot = partySpots[member];
      // The last two entries: the party index and 1 sitting, 2 standing.
      if (pose)
        members.push([
          pn(member) + pose,
          spot[0],
          spot[1],
          spot[2],
          spot[3],
          member,
          pose == 'SI' ? 1 : 2,
        ]);
    });
    /** 0 when `member` is not drawn, 1 when it sits, 2 when it stands. */
    const poseCode = (member: number): number => {
        'ram';
        const drawn = members.filter((entry) => entry[5] == member)[0];
        return drawn ? drawn[6]! : 0;
      },
      /** The drawn members whose party index is in `indexes`. */
      membersAmong = (indexes: number[]): ZionTrailCampMember[] =>
        members.filter((entry) => indexes.indexOf(entry[5]!) >= 0);
    grp(
      ((global as ZionTrailGlobal).ZN &&
      ((global as ZionTrailGlobal).ZN as Partial<ZionTrailNative>).A
        ? placeGroupPictures([
            // The colour group pictures are numbered by who is in them and how.
            [209 + poseCode(1), membersAmong([1])],
            [
              182 + 9 * Z.bg + 3 * poseCode(0) + poseCode(2),
              membersAmong([0, 2]),
            ],
            [212 + 3 * poseCode(3) + poseCode(4), membersAmong([3, 4])],
          ])
        : members) as ZionTrailGroupItem[],
    );
  }
  /**
   * Turns up to 200 dirty water into pure water for one spare part, then
   * goes on with `back`.
   */
  function purifyWater(back: () => void): void {
    'ram';
    if (Z.p < 1)
      return page('Purify', 'You need a spare part to rig a filter.', back);
    if (Z.y < 1) return page('Purify', 'You have no dirty water.', back);
    const purified = Math.min(Z.y, 200);
    Z.p--;
    Z.y -= purified;
    Z.w += purified;
    page(
      'Purify',
      'A spare part rigs a filter. ' + purified + ' dirty water is now pure.',
      back,
    );
  }
  /** Shows the supplies screen; a press goes on with `back`. */
  function showSupplies(back: () => void): void {
    'ram';
    // Icon, label and the field of the game state that holds the count.
    const supplies: ZionTrailCampSupply[] = [
      ['I_FOOD', 'Food', 'f'],
      ['I_WATER', 'Purified', 'w'],
      ['I_DIRTY', 'Dirty', 'y'],
      ['I_AMMO', 'Ammo', 'a'],
      ['I_CAPS', 'Caps', 'c'],
      ['I_BRAH', 'Brahmin', 'b'],
      ['I_PART', 'Parts', 'p'],
      ['I_STIM', 'Stimpaks', 'i'],
      ['I_RAD', 'RadAway', 'r'],
      ['I_DUST', 'Dusters', 'u'],
      ['I_SCRAP', 'Scrap', 'e'],
      ['I_PACK', 'Packs', 'g'],
    ];
    cur = {
      d(): void {
        'ram';
        (H as never as ZionTrailTitle)('Supplies');
        // Three columns, four rows.
        supplies.forEach((supply, index) => {
          'ram';
          const x = 24 + (index % 3) * 122,
            y = 52 + 52 * ((index / 3) | 0);
          G.drawImage(sp(supply[0]), x, y);
          T(supply[1], x + 48, y + 11, 16, 2, -1);
          T('' + Z[supply[2]], x + 48, y + 30, 23, 3, -1);
        });
        T(
          'Food lasts about ' + fdays(Z.f) + ' days   Press left wheel',
          200,
          276,
          16,
          2,
          0,
        );
      },
      a(direction: number): void {
        if (!direction) back();
      },
      b(): void {
        // no top wheel on this screen
      },
    };
    draw();
  }
  /**
   * Shows the party screen: everyone's health and radiation. A press goes on
   * with `back`.
   */
  function showParty(back: () => void): void {
    'ram';
    cur = {
      d(): void {
        'ram';
        G.clear();
        art('NIGHT', 28, 8);
        if (G.ui) G.ui(166, 10, 234, 40);
        G.setColor(0)
          .fillRect(166, 10, 234, 40)
          .setColor(2)
          .drawRect(166, 10, 234, 40);
        T('Party', 200, 26, 23, 3, 0);
        // The hurt sit (SI), the others stand (ST); the dead are left out.
        drawParty((member) =>
          member < 5 && Z.h[member] > 0 ? (Z.h[member] < 50 ? 'SI' : 'ST') : 0,
        );
        Z.q.forEach((character, member) =>
          T(
            pd(NM[character], 13) +
              pd(healthText(Z.h[member]), 11) +
              radiationText(member),
            48,
            172 + 19 * member,
            16,
            Z.h[member] > 0 ? 3 : 2,
            -1,
          ),
        );
        const eyebot = Z.q.indexOf(16);
        T(
          (eyebot >= 0 && Z.h[eyebot] > 0 ? 'Scrap heals Eyebot   ' : '') +
            'Press left wheel',
          200,
          276,
          16,
          2,
          0,
        );
      },
      a(direction: number): void {
        if (!direction) back();
      },
      b(): void {
        // no top wheel on this screen
      },
    };
    draw();
  }
  /** The stops whose picture is the backdrop of a rest whatever the hour. */
  const restStopPictures = ['S03', 'S12', 'S15', 'S16'];
  /**
   * Where a character rests by the fire: pose, x and y. The key is the
   * character number, or 0 for the party's leader.
   */
  const restSpots: Record<number, ZionTrailCampRest> = {
    0: ['SI', 76, 146],
    16: ['SI', 286, 98],
    17: ['SL', 296, 140],
    18: ['SL', 130, 136],
    19: ['SI', 244, 134],
  };
  /**
   * Rests a day and shows the party by the fire, then goes on with
   * `afterRest`.
   */
  function restDay(afterRest: () => void): void {
    'ram';
    const dayNews = day(0, 1),
      restText = dayNews || 'You rest a day. Everyone feels a little better.',
      // The picture is shown only when the text fits under it.
      withPicture = lines(restText) < 5;
    cur = {
      d(): void {
        'ram';
        if (withPicture) {
          G.clear();
          // The picture name of the stop the party is at, or ''.
          const stopPicture = Z.at && ST(Z.n) ? ST(Z.n)![3] : '';
          // Some stops have a night picture, named with an N at the end.
          art(
            restStopPictures.indexOf(stopPicture) >= 0
              ? stopPicture == 'S03' ||
                stopPicture == 'S15' ||
                stopPicture == 'S16'
                ? stopPicture + 'N'
                : stopPicture
              : stopPicture == 'S07' ||
                  stopPicture == 'S14' ||
                  stopPicture == 'S19'
                ? stopPicture + 'N'
                : campPicture(),
            28,
            8,
          );
          // With colour: the members no group picture could show; else 0.
          const leftToDraw =
            (global as ZionTrailGlobal).ZN &&
            ((global as ZionTrailGlobal).ZN as Partial<ZionTrailNative>).A
              ? placeGroupPictures<number>([
                  [
                    221 + Z.bg,
                    Z.h[0] > 0 ? [0] : [],
                    stopPicture == 'S19' ? -11 : 0,
                  ],
                  [224, Z.h[3] > 0 ? [3] : [], stopPicture == 'S19' ? -28 : 0],
                  [
                    225 +
                      (Z.h[1] > 0 ? 1 : 0) +
                      (Z.h[2] > 0 ? 2 : 0) +
                      (Z.h[4] > 0 ? 4 : 0),
                    [1, 2, 4].filter((member) => Z.h[member] > 0),
                  ],
                ])
              : 0;
          Z.q.forEach((character, member) => {
            'ram';
            if (
              member < 5 &&
              Z.h[member] > 0 &&
              (!leftToDraw || leftToDraw.indexOf(member) >= 0)
            ) {
              const restSpot = restSpots[member ? character : 0];
              // The leader moves left with the background set; at stop S19
              // the leader and character 18 sit further left.
              if (restSpot)
                drawMember(
                  member,
                  restSpot[0],
                  (member ? restSpot[1] : restSpot[1] - [0, 1, 6][Z.bg]) +
                    ((stopPicture == 'S19' &&
                      { 0: -11, 18: -28 }[
                        (member ? character : 0) as 0 | 18
                      ]) ||
                      0),
                  restSpot[2],
                );
            }
          });
          T('Rest', 200, 174, 23, 3, 0);
          G.setColor(2).drawLine(48, 190, 352, 190);
          L(restText, 203, 16, 3);
        } else {
          (H as never as ZionTrailTitle)('Rest');
          L(restText, 64, 16, 3);
        }
        twf(276);
      },
      a(direction: number): void {
        'ram';
        if (!direction && !sk()) {
          if (Z.h[0] <= 0) ld('end', 'over');
          else ZTK('rest', afterRest as never);
        }
      },
      b(): void {
        // no top wheel on this screen
      },
    };
    draw();
  }
  /**
   * Menu with the title `title` to pick a living party member (the Eyebot
   * only when `eyebotOnly` is set, everyone else when it is not); `onPick`
   * gets the party index, `onBack` goes back.
   */
  function pickMember(
    title: string,
    onPick: (index: number) => void,
    onBack: () => void,
    eyebotOnly?: number,
  ): void {
    'ram';
    const choices = live().filter(
      (member) => (Z.q[member] == 16) == !!eyebotOnly,
    );
    menu(
      title,
      () =>
        choices
          .map(
            (member) =>
              pd(NM[Z.q[member]], 13) +
              pd(healthText(Z.h[member]), 11) +
              radiationText(member),
          )
          .concat(['Back']),
      (choice) =>
        choice < choices.length ? onPick(choices[choice]) : onBack(),
    );
  }
  /**
   * Acts on entry `entry` of the medicine menu (0 Stimpak, 1 RadAway, then
   * Repair Eyebot when `eyebotListed` is set, then Back); `back` leaves the
   * menu.
   */
  function useMedicine(
    eyebotListed: boolean,
    back: () => void,
    entry: number,
  ): void {
    'ram';
    if (entry == (eyebotListed ? 3 : 2)) return back();
    if (entry == 2) {
      if (Z.e)
        return pickMember(
          'Scrap on...',
          (member) => {
            'ram';
            if (Z.h[member] >= 100)
              return page(
                'Medicine',
                'Eyebot is running fine. Nothing is used up.',
                () => openMedicine(back),
              );
            Z.e--;
            // Perk 8 makes medicine heal more.
            Z.h[member] = Math.min(100, Z.h[member] + 50 + 10 * K(8));
            sfx('REPAIRWEAPON-AI-SFX');
            page(
              'Medicine',
              'You patch Eyebot up with scrap metal and electronics. Health is ' +
                Math.round(Z.h[member]) +
                ' of 100.',
              () => openMedicine(back),
            );
          },
          () => openMedicine(back),
          1,
        );
      return page(
        'Medicine',
        'You have no scrap metal and electronics. Only scrap heals Eyebot.',
        () => openMedicine(back),
      );
    }
    // Entry 1 is RadAway (`Z.r`), entry 0 a Stimpak (`Z.i`).
    if (entry ? Z.r : Z.i) {
      pickMember(
        entry ? 'RadAway on...' : 'Stimpak on...',
        (member) => {
          'ram';
          const memberName = NM[Z.q[member]];
          if (entry ? !Z.x[member] : Z.h[member] >= 100)
            return page(
              'Medicine',
              memberName +
                (entry ? ' has no radiation to clear.' : ' is in top shape.'),
              () => openMedicine(back),
            );
          let message: string;
          if (entry) {
            Z.r--;
            Z.x[member] = Math.max(0, Z.x[member] - 70);
            message =
              memberName +
              ' feels better. Rads are down to ' +
              Z.x[member] +
              '.';
          } else {
            Z.i--;
            Z.h[member] = Math.min(100, Z.h[member] + 50 + 10 * K(8));
            message =
              memberName +
              ' feels better. Health is ' +
              Math.round(Z.h[member]) +
              ' of 100.';
          }
          sfx(entry ? 'RADAWAY-AI-SFX' : 'STIMPAK-AI-SFX');
          page('Medicine', message, () => openMedicine(back));
        },
        () => openMedicine(back),
      );
      return;
    }
    return page('Medicine', 'You have none.', () => openMedicine(back));
  }
  /** Opens the medicine menu; `back` leaves it. */
  function openMedicine(back: () => void): void {
    'ram';
    const eyebot = Z.q.indexOf(16),
      eyebotAlive = eyebot >= 0 && Z.h[eyebot] > 0;
    menu(
      'Medicine',
      () =>
        ['Stimpak (' + Z.i + ')', 'RadAway (' + Z.r + ')'].concat(
          eyebotAlive ? ['Repair Eyebot (' + Z.e + ' scrap)'] : [],
          'Back',
        ),
      (entry) => useMedicine(eyebotAlive, back, entry),
      { h: eyebotAlive ? 'Scrap heals Eyebot   Left wheel: pick' : undefined },
    );
  }
  /**
   * Lays out the colour group pictures and gives back what still has to be
   * drawn one by one: the entries of a group with no picture, or whose
   * picture could not be placed.
   */
  function placeGroupPictures<Entry>(
    groups: Array<ZionTrailCampPick<Entry>>,
  ): Entry[] {
    'ram';
    const leftToDraw: Entry[] = [],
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
        group[1].forEach((entry) => leftToDraw.push(entry));
    });
    return leftToDraw;
  }
  return {
    sup: showSupplies,
    pty: showParty,
    med: openMedicine,
    rest: restDay,
    pur: purifyWater,
  };
});
