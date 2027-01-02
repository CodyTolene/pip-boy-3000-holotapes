/**
 * The fight result scene: works out how a fight on the trail ends (win, loss,
 * flight or payment), what it costs and what it gives. The core calls `res`
 * on it.
 */
(function (): ZionTrailFresScene {
  /** Firepower Eyebot adds once it has been upgraded. */
  const eyebotFirepower = (): number =>
    (0 | Z.eb) > 1 && Z.h[1] > 0 ? 5 / 3 : 0;
  /** Breaks the weapon of party member `member` and says so. */
  function breakWeapon(member: number): string {
    'ram';
    // A weapon is its name, its power and its condition.
    const weapon = Z.wp[member];
    weapon[2] = 0;
    return member == 1
      ? "Eyebot's laser overheats and shorts out."
      : NM[Z.q[member]] + "'s " + weapon[0] + ' breaks.';
  }
  /** 1 when a repair kit is found, which gets rarer with each one. */
  function findRepairKit(): number {
    'ram';
    if (rnd(100) >= Math.max(10, 60 - 20 * Z.kf - 10 * Z.k)) return 0;
    Z.k++;
    Z.kf++;
    return 1;
  }
  /**
   * Takes a brahmin away and tells what that means for the cart. With
   * `ranOff` set the last one is "gone" rather than "dead".
   */
  function loseBrahmin(ranOff?: number): string {
    'ram';
    Z.b--;
    if (Z.b) return ' One brahmin is left to pull the cart.';
    ZQ.push('foot');
    const leftBehind = bags();
    return (
      (ranOff ? ' The last brahmin is gone.' : ' The last brahmin is dead.') +
      ' You leave the cart and go on foot.' +
      (leftBehind ? ' ' + leftBehind : '')
    );
  }
  /** Wears the party's weapons down after a fight and lists the ones that break. */
  function wearWeapons(): string {
    'ram';
    const brokenMembers: number[] = [];
    [0, 3, 1, 4].forEach((member) => {
      'ram';
      const weapon = Z.wp[member];
      if (Z.h[member] <= 0 || !weapon[2]) return;
      weapon[2] = Math.max(0, weapon[2] - rr(2, 7));
      // Worn out, or it breaks: 25 in 100 below condition 30, else 3 in 100.
      if (!weapon[2] || (weapon[2] < 30 ? rnd(100) < 25 : rnd(100) < 3))
        brokenMembers.push(member);
    });
    // Eyebot (party index 1) gets its own sentence.
    const brokenHandHeld = brokenMembers.filter((member) => member != 1);
    return brokenHandHeld.length < 3
      ? brokenMembers.map((member) => ' ' + breakWeapon(member)).join('')
      : ' Weapons break: ' +
          brokenHandHeld
            .map((member) => {
              breakWeapon(member);
              return Z.wp[member][0];
            })
            .join(', ') +
          '.' +
          (brokenMembers.indexOf(1) >= 0 ? ' ' + breakWeapon(1) : '');
  }
  /** The party's firepower: every living member's weapon, by its condition. */
  const partyFirepower = (): number =>
      [0, 3, 1, 4].reduce(
        (total, member) =>
          total +
          (Z.h[member] > 0
            ? Z.wp[member][1] * Math.min(1, Z.wp[member][2] / 50)
            : 0),
        eyebotFirepower(),
      ),
    /** Where each party member stands: party index, x, y, shadow size, shadow y. */
    fightSpots: ZionTrailFresSpot[] = [
      [4, 62, 124, 'M'],
      [3, 140, 130, 'L'],
      [1, 210, 88, 'S', 138],
      [0, 92, 152, 'L'],
      [2, 190, 152, 'M'],
    ];
  /**
   * Lays out the colour group pictures and gives back the items that still
   * have to be drawn one by one: those of a group with no picture, or whose
   * picture could not be placed.
   */
  function placeGroupPictures(
    groups: ZionTrailFresPick[],
  ): ZionTrailFresItem[] {
    'ram';
    const leftToDraw: ZionTrailFresItem[] = [],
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
        group[1].forEach((item) => leftToDraw.push(item));
    });
    return leftToDraw;
  }
  /** Picks the colour group pictures for the party `party` and the foes `foes`. */
  function pickGroupPictures(
    party: ZionTrailFresItem[],
    foes: ZionTrailFresGroup,
  ): ZionTrailFresItem[] {
    'ram';
    /** 0 when `member` is not drawn, 2 when it is fighting, else 1. */
    const poseCode = (member: number): number =>
        party.some((item) => item[5] == member)
          ? pq(member, 'AC') == 'FT'
            ? 2
            : 1
          : 0,
      /** The party items whose party index is in `members`. */
      partyAmong = (members: number[]): ZionTrailFresItem[] =>
        party.filter((item) => members.indexOf(item[5]!) >= 0);
    // The party's group pictures are numbered by who is in them and how.
    return placeGroupPictures([
      [
        145 + 6 * poseCode(4) + 2 * poseCode(3) + poseCode(1),
        partyAmong([4, 3, 1]),
      ],
      [foes.ci, foes],
      [
        163 + 6 * Z.bg + 2 * poseCode(0) + (poseCode(2) ? 1 : 0),
        partyAmong([0, 2]),
      ],
    ]);
  }
  /** Draws the party (unless `hideParty` is set) and the foes `foes`. */
  function drawFighters(
    foes?: ZionTrailFresGroup | 0,
    hideParty?: number,
  ): void {
    'ram';
    const party: ZionTrailFresItem[] = hideParty
      ? []
      : fightSpots
          .filter((spot) => Z.h[spot[0]] > 0)
          .map((spot): ZionTrailFresItem => [
            pn(spot[0]) + pq(spot[0], 'AC'),
            spot[1],
            spot[2],
            spot[3],
            spot[4],
            spot[0],
          ]);
    // Without colour the foes are joined on as a copy: on the device
    // concat() also takes the list's `ci` number as one more entry, and
    // grp() then fails on it. slice() leaves `ci` behind.
    grp(
      ((global as ZionTrailGlobal).ZN &&
      ((global as ZionTrailGlobal).ZN as Partial<ZionTrailNative>).A
        ? pickGroupPictures(party, foes || [])
        : party.concat((foes || []).slice())) as ZionTrailGroupItem[],
    );
  }
  /**
   * Draws the fight picture: the background, the party (unless `hideParty`
   * is set) and the foes `foes`.
   */
  function drawFight(foes?: ZionTrailFresGroup | 0, hideParty?: number): void {
    'ram';
    G.clear();
    art('RAIDBG', 28, 8);
    drawFighters(foes, hideParty);
  }
  /**
   * Shows the Mysterious Stranger ending the fight with the foes `foes`,
   * then runs `afterStranger`.
   */
  function showStranger(
    foes: ZionTrailFresGroup,
    afterStranger: () => void,
  ): void {
    'ram';
    sfx('MYSTERIOUS_STRANGER');
    /** Which of the three lines is shown. */
    let step = 0;
    const strangerLines = [
      'Something moves in the dust behind you. A man in a trench coat walks up, in no hurry.',
      'The Mysterious Stranger steps in front of you, draws his revolver and fires.',
      'Everything that was coming at you drops. Then he is gone.',
    ];
    cur = {
      d(): void {
        'ram';
        // The party is hidden from the second line on, the foes on the last.
        drawFight(step > 1 ? 0 : foes, step);
        if (step) grp([['STRANGER', 150, 152, 'M']]);
        L(strangerLines[step], 172, 16, 3);
        twf(276);
      },
      a(direction: number): void {
        'ram';
        if (!direction && !sk()) {
          if (step++ < 2) draw();
          else afterStranger();
        }
      },
      b(): void {
        // no top wheel on this screen
      },
    };
    draw();
  }
  /**
   * Settles a fight with foe number `foeNumber` (0 is the White Legs):
   * `choice` is what the player picked (0 fight, 1 flee, 2 pay), `foe` the
   * foe's record and `foesOnScreen` the foes that are drawn.
   */
  function settleFight(
    foeNumber: number,
    choice: number,
    foe: ZionTrailFresFoe,
    foesOnScreen?: ZionTrailFresGroup,
  ): void {
    'ram';
    // The loot: kind (0 caps, 1 food, 2 scrap), least, most and its text.
    const loot = foe[9];
    let resultText!: string,
      /** Ending of the talk's name: w won, p paid, f fled, l lost. */
      outcome = 'w',
      /** Where the game goes after the talk, and with what arguments. */
      nextCall = 'travel:trail',
      nextArgs: ZionTrailArg[] = [],
      /** Set when the Mysterious Stranger ends the fight. */
      strangerCame: number | boolean = 0,
      /** Set when the loot is caps, for the sound. */
      wonCaps: number | boolean = 0,
      /** The members whose weapon broke in this fight. */
      newlyBroken: number[] = [];
    musicPlay(1);
    if (!foeNumber && choice == 2 && Z.c >= 60) {
      Z.c -= 60;
      outcome = 'p';
      resultText = 'You pay 60 caps and the White Legs let you go.';
    } else if (choice == 1) {
      outcome = 'f';
      resultText = 'You run. It costs a day.' + dd();
      if (rnd(2)) {
        const foodLost = Math.min(Z.f, 40);
        Z.f -= foodLost;
        resultText += ' You lose ' + foodLost + ' lb of food.';
      }
    } else {
      strangerCame = rnd(100) < Z.sg;
      // foe[5] and foe[6] are the least and the most ammo the fight takes.
      const ammoSpent = strangerCame ? 0 : Math.min(Z.a, rr(foe[5], foe[6])),
        cannotPay = choice == 2 ? 'You cannot pay. ' : '';
      Z.a -= ammoSpent;
      // Won with enough ammo and a roll under the foe's chance (foe[7]),
      // which firepower and perk 7 raise; kept between 15 and 95.
      if (
        strangerCame ||
        (ammoSpent >= foe[5] &&
          rnd(100) <
            E.clip(
              foe[7] + Math.round(3 * (partyFirepower() - 10)) + 4 * K(7),
              15,
              95,
            ))
      ) {
        const lootAmount = loot[0]
          ? rr(loot[1], loot[2])
          : cf(rr(loot[1], loot[2]));
        // The loot kind picks the state field: caps, food or scrap.
        Z['cfe'[loot[0]] as 'c' | 'f' | 'e'] += lootAmount;
        wonCaps = !loot[0];
        // Foes 2, 7 and 8 come alone.
        const pronoun =
          foeNumber == 2 || foeNumber == 7 || foeNumber == 8 ? 'it' : 'them';
        resultText =
          cannotPay +
          (strangerCame
            ? 'The Mysterious Stranger has dealt with ' +
              pronoun +
              '. You spend no ammo and '
            : (foeNumber
                ? 'You drive ' + pronoun + ' off.'
                : 'You drive off the White Legs.') +
              ' You spend ' +
              ammoSpent +
              ' ammo and ') +
          loot[3].replace('#', lootAmount as never);
        const findRoll = rnd(100),
          // Foes 0 and 6 are people, who carry more.
          carriesGear = !foeNumber || foeNumber == 6;
        if (carriesGear && findRoll < 12) {
          if (findRepairKit()) resultText += ' You also find a repair kit.';
          else {
            Z.p++;
            resultText += ' You also find a spare part.';
          }
        } else if (carriesGear ? findRoll < 28 : findRoll < 10) {
          nextCall = 'loot:wfind';
          nextArgs = [
            'Loot',
            carriesGear
              ? 'Something lies in the dirt:'
              : 'Among the bones of an old kill:',
            '',
            trail as never,
            'RAIDBG',
          ];
        }
        // A job of kind 2 counts the fight first, then goes on as planned.
        if (
          (Z as ZionTrailQuestState).ql &&
          ((Z as ZionTrailQuestState).ql as ZionTrailQuest).t == 2
        ) {
          nextArgs = [foeNumber, nextCall, nextArgs];
          nextCall = 'quest:qfight';
        }
      } else {
        // Foe 7 (Mr. Gutsy) does not pick the Eyebot (character 16) here.
        const targets = live().filter(
            (member) => foeNumber != 7 || Z.q[member] != 16,
          ),
          victim = targets[rnd(targets.length)];
        outcome = 'l';
        resultText =
          cannotPay +
          'The fight goes badly. ' +
          NM[Z.q[victim]] +
          ' is hurt. ' +
          hurt(victim, foe[8], foe[4], 1);
        if (Z.b > 0 && rnd(100) < 25)
          resultText += ' A brahmin is killed in the panic.' + loseBrahmin();
      }
      const eyebot = Z.q.indexOf(16);
      if (
        foeNumber == 7 &&
        !strangerCame &&
        Z.h[0] > 0 &&
        eyebot >= 0 &&
        Z.h[eyebot] > 0 &&
        rnd(100) < 70
      )
        resultText +=
          ' Its EMP burst catches Eyebot. ' +
          hurt(eyebot, rr(10, 25), 'a Mr. Gutsy EMP burst', 1);
      const hadWeapon = [0, 3, 4].filter((member) => Z.wp[member][2] > 0);
      resultText += strangerCame ? '' : wearWeapons();
      newlyBroken = hadWeapon.filter(
        (member) => !Z.wp[member][2] && Z.h[member] > 0,
      );
    }
    /** Shows the result, then plays the talk that fits it. */
    const showResult = (): void => {
      'ram';
      if (wonCaps) sfx('BOTTLE_CAPS-AI-SFX');
      pg(
        'Fight',
        resultText,
        () =>
          ZTK(
            strangerCame ? 'rXs' : 'r' + foeNumber + outcome,
            nextCall,
            nextArgs,
          ),
        newlyBroken.length
          ? newlyBroken.map((member) => pn(member) + 'FT')
          : 'RAIDBG',
      );
    };
    if (strangerCame) showStranger(foesOnScreen || foe[3], showResult);
    else showResult();
  }
  return { res: settleFight };
});
