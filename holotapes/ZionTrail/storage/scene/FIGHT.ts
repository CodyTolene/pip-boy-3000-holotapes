/**
 * Fights on the trail: picks the attackers, shows them facing the party and
 * asks whether to fight, flee or pay. The core calls `wild` for a creature
 * attack and `raid` for a given kind of attacker.
 */
(function (): ZionTrailFightScene {
  /** The road picture for this part of the trail. */
  const roadPicture = (): string =>
    'RP_' + RB[Z.m < CW ? 0 : Math.max(1, leg())];
  /** For each kind of attacker: 0, then the first and last leg it is met on. */
  const attackerLegs = [
    [0, 4, 5],
    [0, 1, 5],
    [0, 2, 5],
    [0, 2, 5],
    [0, 1, 5],
    [0, 1, 5],
    [0, 1, 3],
    [0, 2, 5],
    [0, 4, 5],
  ];
  /** Reads the record of attacker `kind`: 208 bytes of JSON in FTD.TXT. */
  const readFightRecord = (kind: number): ZionTrailFightRecord => {
    'ram';
    const recordFile = E.openFile(DIR + 'FTD.TXT', 'r') as ZionTrailFile;
    recordFile.seek(208 * kind);
    const recordText = recordFile.read(208);
    recordFile.close();
    return JSON.parse(recordText!);
  };
  /** Picks a wild attacker for this part of the trail, unless it slinks off. */
  function startWildFight(): void {
    'ram';
    const currentLeg = leg();
    // Kind 16 in Z.q is the Eyebot; attacker 7 only comes while it is alive.
    const eyebotAlive = Z.q.some(
      (memberKind, place) => memberKind == 16 && Z.h[place] > 0,
    );
    // Attacker 0 is never a wild one.
    const kindsHere = attackerLegs
      .map((legs, kind) => kind)
      .filter(
        (kind) =>
          kind &&
          currentLeg >= attackerLegs[kind][1] &&
          currentLeg <= attackerLegs[kind][2] &&
          (kind != 7 || eyebotAlive),
      );
    const attackerKind = Z.dc ? 8 : kindsHere[rnd(kindsHere.length)];
    Z.dc = 0;
    if (
      K(6) &&
      (attackerKind < 6 || attackerKind == 8) &&
      rnd(100) < 15 * K(6)
    ) {
      pg(
        'On the trail',
        'A pack of creatures sniffs the air, keeps its distance and drifts away.',
        trail,
        roadPicture(),
      );
      return;
    }
    startFight(attackerKind);
  }
  /**
   * Where each party member stands in a fight, back to front: place in the
   * party, x and y of the feet, shadow size letter and, when the shadow is
   * not under the feet, its y.
   */
  const partySpots: Array<[number, number, number, string, number?]> = [
    [4, 62, 124, 'M'],
    [3, 140, 130, 'L'],
    [1, 210, 88, 'S', 138],
    [0, 92, 152, 'L'],
    [2, 190, 152, 'M'],
  ];
  /**
   * Colour screen: shows each group as one picture when there is one, and
   * gives back the people that still have to be drawn one by one.
   */
  function drawGroupPictures(
    groups: ZionTrailFightGroup[],
  ): Array<ZionTrailFightMember | ZionTrailGroupItem> {
    'ram';
    const leftOver: Array<ZionTrailFightMember | ZionTrailGroupItem> = [];
    const colour = (global as ZionTrailGlobal).ZN;
    groups.forEach((group) => {
      'ram';
      // The group picture, its x and its y; 0 when there is none.
      let picture!: [ZionTrailPicture, number, number] | 0;
      // An empty group needs nothing. Otherwise its people are drawn one by
      // one unless the group has a picture and that picture could be drawn.
      if (!(
        !group[1].length ||
        (group[0] &&
          (picture = colour.Q(group[0])) &&
          colour.A(picture[0], picture[1] + (0 | group[2]!), picture[2]) >= 0)
      ))
        group[1].forEach((person) => leftOver.push(person));
    });
    return leftOver;
  }
  /** Splits the party and the attackers into the groups that have pictures. */
  function drawInGroups(
    members: ZionTrailFightMember[],
    enemies: ZionTrailFightEnemies,
  ): Array<ZionTrailFightMember | ZionTrailGroupItem> {
    'ram';
    /** 0 when the member at `place` is not drawn, 2 when fighting, else 1. */
    const poseCode = (place: number): number =>
      members.some((member) => member[5] == place)
        ? pq(place, 'AC') == 'FT'
          ? 2
          : 1
        : 0;
    /** The drawn members that stand at one of `places`. */
    const membersAt = (places: number[]): ZionTrailFightMember[] =>
      members.filter((member) => places.indexOf(member[5]) >= 0);
    // Each group picture is numbered from a base plus the pose codes of the
    // members in it; the attackers carry their own number in `ci`.
    return drawGroupPictures([
      [
        145 + 6 * poseCode(4) + 2 * poseCode(3) + poseCode(1),
        membersAt([4, 3, 1]),
      ],
      [enemies.ci, enemies],
      [
        163 + 6 * Z.bg + 2 * poseCode(0) + (poseCode(2) ? 1 : 0),
        membersAt([0, 2]),
      ],
    ]);
  }
  /** Draws the living party, unless `hideParty` is set, and the `enemies`. */
  function drawSides(
    enemies?: ZionTrailFightEnemies,
    hideParty?: number,
  ): void {
    'ram';
    const members: ZionTrailFightMember[] = hideParty
      ? []
      : partySpots
          .filter((spot) => Z.h[spot[0]] > 0)
          .map((spot): ZionTrailFightMember => [
            pn(spot[0]) + pq(spot[0], 'AC'),
            spot[1],
            spot[2],
            spot[3],
            spot[4],
            spot[0],
          ]);
    // Without colour the attackers are joined on as a copy: on the device
    // concat() also takes the list's `ci` number as one more entry, and
    // grp() then fails on it. slice() leaves `ci` behind.
    grp(
      ((global as ZionTrailGlobal).ZN &&
      ((global as ZionTrailGlobal).ZN.A as ZionTrailNative['A'] | 0)
        ? drawInGroups(members, enemies || [])
        : (members as Array<ZionTrailFightMember | ZionTrailGroupItem>).concat(
            (enemies || []).slice(),
          )) as never,
    );
  }
  /**
   * Draws the fight picture: background, both sides and the title `title`.
   * `hideParty` leaves the party out.
   */
  function drawFight(
    enemies?: ZionTrailFightEnemies,
    title?: string,
    hideParty?: number,
  ): void {
    'ram';
    G.clear();
    art('RAIDBG', 28, 8);
    drawSides(enemies, hideParty);
    if (title) T(title, 200, 174, 23, 3, 0);
  }
  /** Picks how many of the attackers in `available` show up, and which. */
  function pickEnemies(available: ZionTrailGroupItem[]): ZionTrailGroupItem[] {
    'ram';
    const availableCount = available.length;
    const shownCount = availableCount < 2 ? 1 : 1 + rnd(availableCount);
    const shown: ZionTrailGroupItem[] = [];
    // One alone is the middle one; several are spread evenly over the list.
    for (let i = 0; i < shownCount; i++)
      shown.push(
        available[
          shownCount < 2
            ? availableCount >> 1
            : Math.round((i * (availableCount - 1)) / (shownCount - 1))
        ],
      );
    return shown;
  }
  /**
   * The group picture number for the attackers `shown` out of `available`,
   * all those of kind `attackerKind`; 0 when there is no such picture.
   */
  function groupPictureNumber(
    attackerKind: number,
    available: ZionTrailGroupItem[],
    shown: ZionTrailGroupItem[],
  ): number {
    'ram';
    // One bit for each attacker shown, by its position in the full list
    // (entry 1 of an attacker, its x, tells them apart).
    const shownBits = shown.reduce(
      (bits, enemy) =>
        bits | (1 << available.map((item) => item[1]).indexOf(enemy[1])),
      0,
    );
    return shownBits > 0 && shownBits < 16
      ? 1 + 16 * attackerKind + shownBits
      : 0;
  }
  /**
   * Starts fight `attackerKind`. Without `chosenEnemies` it picks the
   * attackers and plays the talk first, which comes back here with them;
   * with `chosenEnemies` it shows the menu.
   */
  function startFight(
    attackerKind: number,
    chosenEnemies?: ZionTrailFightEnemies,
  ): void {
    'ram';
    const fightRecord = readFightRecord(0 | attackerKind);
    const enemies: ZionTrailFightEnemies =
      chosenEnemies || pickEnemies(fightRecord[3]);
    const fightTitle = fightRecord[0];
    if (!chosenEnemies) {
      ZEN = enemies as never;
      ZTK('f' + (0 | attackerKind), 'fight:raid', [
        attackerKind,
        enemies as ZionTrailArg,
      ]);
      return;
    }
    enemies.ci = groupPictureNumber(0 | attackerKind, fightRecord[3], enemies);
    // Only fight 0 can be bought off.
    menu(
      fightTitle,
      attackerKind ? ['Fight', 'Flee'] : ['Fight', 'Flee', 'Pay 60 caps'],
      (choice) =>
        ld('fres', 'res', [
          0 | attackerKind,
          choice,
          fightRecord as ZionTrailArg,
          enemies as ZionTrailArg,
        ]),
      {
        hd(): void {
          drawFight(enemies, fightTitle);
        },
        y0: 208,
        rw: 3,
      },
    );
    musicPlay(2, 1);
  }
  return { wild: startWildFight, raid: startFight, FT: attackerLegs };
});
