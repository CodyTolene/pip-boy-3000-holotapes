/**
 * A cave found beside the trail: go in, follow the water or search the old
 * mine. The core calls `cave`.
 */
(function (): ZionTrailSiteScene {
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
  /** Rolls for a repair kit and adds it; 1 when one was found. */
  function findRepairKit(): number {
    'ram';
    // The chance starts at 60%, drops 20 for every kit found before and 10
    // for every kit carried, and never goes under 10%.
    if (rnd(100) >= Math.max(10, 60 - 20 * Z.kf - 10 * Z.k)) return 0;
    Z.k++;
    Z.kf++;
    return 1;
  }
  /**
   * Plays out the choice made inside the cave.
   * @param choice 0 follow the water, 1 search the old mine, 2 turn back.
   */
  function exploreCave(choice: number): void {
    'ram';
    if (choice == 2) return trail();
    const party = live(),
      roll = rnd(100);
    let findText: string;
    // With the Eyebot (16) along, a rogue robot may come for it.
    if (rnd(100) < 12 && party.some((partyIndex) => Z.q[partyIndex] == 16))
      return pg(
        'Cave',
        'A low hum in the dark. A rogue Mr. Gutsy rolls out of the ' +
          (choice ? 'old mine' : 'water') +
          ', its eyestalks swinging towards Eyebot.' +
          dd(),
        () => ld('fight', 'raid', [7]),
        'CAVE',
      );
    if (choice == 0) {
      if (roll < 55) {
        Z.w += 50;
        findText =
          'A sealed barrel sits in the shallows. The water inside is clean. +50 pure water.';
      } else if (roll < 85) {
        Z.y += 60;
        findText =
          'A cold seep drips into the pool. You fill the canteens. +60 dirty water.';
      } else {
        party.forEach(
          (partyIndex) =>
            (Z.x[partyIndex] =
              Z.q[partyIndex] == 16 ? 0 : Math.min(100, Z.x[partyIndex] + 8)),
        );
        findText =
          'The pool glows faintly. Everyone' +
          (party.some((partyIndex) => Z.q[partyIndex] == 16)
            ? ' but Eyebot'
            : '') +
          ' takes 8 rads before you back out.';
      }
    } else if (roll < 50) {
      // What the mine holds: 0 ammo, 1 a toolbox, 2 a stimpak, 3 caps,
      // 4 a weapon.
      const findKind = rnd(5);
      if (findKind == 0) {
        const ammoFound = am(rr(15, 40));
        Z.a += ammoFound;
        findText = 'An old ammo crate. +' + ammoFound + ' ammo.';
      } else if (findKind == 1) {
        if (rnd(3) == 0) {
          Z.e++;
          findText = 'A toolbox holds scrap metal and electronics. +1 scrap.';
        } else if (rnd(2)) {
          Z.p++;
          findText = 'A toolbox holds a good spare part. +1 spare part.';
        } else if (findRepairKit())
          findText = 'A toolbox holds a repair kit. +1 repair kit.';
        else {
          Z.p++;
          findText = 'A toolbox holds a good spare part. +1 spare part.';
        }
      } else if (findKind == 2) {
        Z.i++;
        findText = 'A dusty medical kit holds a stimpak. +1 stimpak.';
      } else {
        if (findKind != 3)
          return ld('loot', 'wfind', [
            'Cave',
            'Wedged in the rocks:',
            dd(),
            trail as never,
            'CAVE',
          ]);
        const capsFound = cf(rr(30, 90));
        Z.c += capsFound;
        sfx('BOTTLE_CAPS-AI-SFX');
        findText =
          'A strongbox rusted shut. You pry it open. +' + capsFound + ' caps.';
      }
    } else if (roll < 78) {
      const ammoSpent = Math.min(Z.a, rr(5, 15));
      Z.a -= ammoSpent;
      findText = hurtSomeone(
        'Radroaches pour out of the crates. You drive them off with ' +
          ammoSpent +
          ' ammo. # is bitten.',
        20,
        'radroaches',
      );
    } else
      findText = hurtSomeone(
        'A beam gives way. # is hurt digging out.',
        15,
        'a cave-in',
        1,
      );
    pg('Cave', findText + dd(), trail, 'CAVE');
  }
  /**
   * Shows the menu inside the cave, or moves on.
   * @param movedOn The choice outside the cave: 0 go in, 1 move on.
   */
  function enterCave(movedOn: number): void {
    'ram';
    if (movedOn) return trail();
    menu(
      'Cave',
      ['Follow the water', 'Search the old mine', 'Turn back'],
      (choice) => exploreCave(choice),
      { hd: ah('CAVE', 'Inside the cave'), y0: 208, rw: 3 },
    );
  }
  /**
   * The cave: its talk first, then the menu outside it.
   * @param talkDone Set once the talk has been shown.
   */
  function showCave(talkDone?: number): void {
    'ram';
    if (!talkDone) return ZTK('cave', 'site:cave', [1]);
    menu('Cave', ['Go in', 'Move on'], (choice) => enterCave(choice), {
      hd: ah('CAVE', 'A cave in the rocks'),
      y0: 208,
      rw: 2,
    });
  }
  return { cave: showCave };
});
