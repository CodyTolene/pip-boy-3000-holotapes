/**
 * The jobs the party can take on. The core calls `qoffer` and `work` to offer
 * one, `qstop` at a stop, `qfight` after a fight and `qmenu` from the
 * inventory.
 */
(function (): ZionTrailQuestScene {
  /**
   * The picture of the open road for where the party is: the first one
   * before mile `CW`, then the one of the leg of the trail.
   */
  const roadPicture = (): string =>
    'RP_' + RB[Z.m < CW ? 0 : Math.max(1, leg())];
  /** Reward names by reward kind, for one. */
  const rewardNames = ['caps', 'ammo', 'stimpak', 'RadAway', 'repair kit'];
  /** Reward names by reward kind, for several. */
  const rewardNamesPlural = [
    'caps',
    'ammo',
    'stimpaks',
    'RadAway',
    'repair kits',
  ];
  /** Makes up a job; a town's job, paid in caps only, when `townJob` is set. */
  function makeJob(townJob?: number): ZionTrailQuest {
    'ram';
    const currentLeg = leg();
    const kindRoll = rnd(100);
    // Starts as a job to drive off two or three packs of creatures.
    const job: Partial<ZionTrailQuest> = { t: 2, h: 0, k: 1, n: rr(2, 3) };
    // Looks for a stop a delivery can end at: one of kind "w", "c" or "s".
    let stopIndex = (Z.at ? Z.n + 1 : Z.n) + rr(0, 2);
    while (stopIndex < ZI && !/[wcs]/.test(ST(stopIndex)![2])) stopIndex++;
    const stopFound = stopIndex < ZI;
    if (kindRoll < 40 && stopFound) {
      // Carry a package.
      job.t = 0;
      job.s = stopIndex;
    } else if (kindRoll < 62 && stopFound && ST(stopIndex)![2] == 'w') {
      // Bring 40 to 100 lb of meat.
      job.t = 1;
      job.s = stopIndex;
      job.n = 40 + 20 * rr(0, 3);
    } else if (currentLeg > 3 && rnd(100) < 40) {
      // Late on the trail: drive off one White Legs raid instead.
      job.k = 0;
      job.n = 1;
    }
    const rewardRoll = rnd(100);
    // The reward: its kind (0 caps, 1 ammo, 2 stimpaks, 3 RadAway, 4 repair
    // kits, 5 a weapon) and how many.
    job.r =
      rewardRoll < 40
        ? [0, rr(50, 90) + 20 * currentLeg]
        : rewardRoll < 58
          ? [1, rr(20, 40) + 5 * currentLeg]
          : rewardRoll < 68
            ? [2, rr(1, 2)]
            : rewardRoll < 75
              ? [3, 1]
              : rewardRoll < 88
                ? [4, currentLeg > 2 ? 2 : 1]
                : [5, 0];
    if (townJob) {
      job.c = 1;
      job.r = [0, rr(25, 60) + 8 * currentLeg];
    }
    return job as ZionTrailQuest;
  }
  /**
   * Describes what a job pays. `reward` is not passed in: it is only the
   * place the job's reward is kept while the text is made.
   */
  const describeReward = (job: ZionTrailQuest, reward?: number[]): string => {
    reward = job.r;
    return job.c
      ? reward[1] + ' caps'
      : (reward[0] < 5
          ? reward[1] +
            ' ' +
            (reward[1] > 1 ? rewardNamesPlural : rewardNames)[reward[0]] +
            ' and '
          : reward[0] == 5
            ? 'a better weapon and '
            : '') + 'a perk (+1)';
  };
  /** Describes a job: what is wanted and what it pays. */
  function describeJob(job: ZionTrailQuest): string {
    'ram';
    /** The stop a delivery ends at: its name and how far on it is. */
    const destination =
      job.t == 2
        ? ''
        : ST(job.s!)![1] + ', ' + (ST(job.s!)![0] - Z.m) + ' miles on';
    return (
      (job.t == 2
        ? job.k
          ? 'Drive off ' +
            job.n +
            ' packs of creatures or mutants (' +
            job.h +
            ' done)'
          : 'Drive off a White Legs raid'
        : job.t
          ? 'Bring ' + job.n + ' lb of meat to ' + destination
          : 'Carry a sealed package to ' + destination) +
      '. Will Receive: ' +
      describeReward(job) +
      '.'
    );
  }
  /**
   * Offers a job and lets the player take it or leave it; `onBack` is called
   * afterwards. With `townJob` set it is the job of the town the party is in,
   * else a new one from a stranger.
   */
  function offerJob(onBack: () => void, townJob?: number): void {
    'ram';
    const offeredJob = townJob ? Z.jb![2]! : makeJob();
    page(
      'A job',
      (townJob
        ? [
            'A shopkeeper needs a hand.',
            'A caravan guard asks a favor.',
            'A settler is looking for help.',
            'A scavenger has a job.',
          ]
        : [
            'A stranger flags you down.',
            'A lone courier hails you.',
            'A settler waves you over.',
            'A trader hails you from the road.',
          ])[rnd(4)] +
        ' "' +
        describeJob(offeredJob) +
        '"',
      () =>
        menu('Take the job?', ['Accept', 'Decline'], (choice) => {
          'ram';
          if (choice) return onBack();
          (Z as ZionTrailQuestState).ql = offeredJob;
          // Marks the town's job as taken.
          if (townJob) Z.jb![1] = 2;
          page('Quest', 'You take the job. It is in ' + IV() + '.', onBack);
        }),
    );
  }
  /** Offers the job of the town the party is in, making it up the first time. */
  function offerTownJob(onBack: () => void): void {
    'ram';
    if (!Z.jb![2]) Z.jb![2] = makeJob(1);
    offerJob(onBack, 1);
  }
  /**
   * Ends the job and pays its reward. `doneText` tells how it was done,
   * `next` is called afterwards, and `picture` is shown with the text (the
   * stop's picture or the road when left out).
   */
  function finishJob(
    doneText: string,
    next: () => void,
    picture?: string,
  ): void {
    'ram';
    const reward = ((Z as ZionTrailQuestState).ql as ZionTrailQuest).r;
    const shownPicture =
      picture || (Z.at && ST(Z.n) ? ST(Z.n)![3] : roadPicture());
    /** What follows the reward: the perk, unless the job pays caps only. */
    const afterReward = ((Z as ZionTrailQuestState).ql as ZionTrailQuest).c
      ? next
      : zp('loot', 'pkup', [
          'Job done',
          'And for the work:',
          next as never,
          shownPicture,
        ]);
    (Z as ZionTrailQuestState).ql = 0;
    Z.qd++;
    if (reward[0] > 5) return afterReward();
    if (reward[0] == 5)
      return ld('loot', 'wfind', [
        'Job done',
        doneText + ' Pay:',
        '',
        afterReward as never,
        shownPicture,
        1,
      ]);
    const amount =
      reward[0] == 0
        ? cf(reward[1])
        : reward[0] == 1
          ? am(reward[1])
          : reward[1];
    // Adds the reward to its count in the game state, by reward kind.
    (Z as ZionTrailState & Record<string, number>)[
      ['c', 'a', 'i', 'r', 'k'][reward[0]]
    ] += amount;
    if (!reward[0]) sfx('BOTTLE_CAPS-AI-SFX');
    pg(
      'Job done',
      doneText +
        ' You get ' +
        amount +
        ' ' +
        (amount > 1 ? rewardNamesPlural : rewardNames)[reward[0]] +
        '.',
      afterReward,
      shownPicture,
    );
  }
  /**
   * Settles a package or meat job when the party is at the job's stop, else
   * goes straight on to `onBack`.
   */
  function settleDelivery(onBack: () => void): void {
    'ram';
    const job = (Z as ZionTrailQuestState).ql;
    if (!job || job.t > 1 || job.s != Z.n) return onBack();
    if (!job.t) return finishJob('The package is delivered.', onBack);
    if (Z.f < job.n)
      return page(
        'Meat order',
        'The buyer wants ' +
          job.n +
          ' lb of meat and you have ' +
          Math.floor(Z.f) +
          '. The order lapses.',
        () => {
          'ram';
          (Z as ZionTrailQuestState).ql = 0;
          onBack();
        },
      );
    menu(
      'Meat order',
      ['Hand over ' + job.n + ' lb', 'Keep the food'],
      (choice) => {
        'ram';
        if (choice) {
          (Z as ZionTrailQuestState).ql = 0;
          return onBack();
        }
        Z.f -= job.n;
        finishJob('You hand over ' + job.n + ' lb of meat.', onBack);
      },
      { n: 'Will Receive: ' + describeReward(job) + '.' },
    );
  }
  /**
   * Counts a fight towards a fighting job, then goes on to what comes next.
   * `fightKind` is the kind of attacker: 0 is a White Legs raid, 7 never
   * counts, anything else counts as a pack of creatures.
   */
  function countFight(
    fightKind: number,
    next: string | ZionTrailCall,
    args?: ZionTrailArg[],
  ): void {
    'ram';
    const job = (Z as ZionTrailQuestState).ql;
    const continueOn = zg(next, args);
    fightKind |= 0;
    if (
      job &&
      job.t == 2 &&
      fightKind != 7 &&
      (job.k ? fightKind : !fightKind)
    ) {
      job.h++;
      if (job.h >= job.n)
        return finishJob('The job is done.', continueOn, 'RAIDBG');
      pg('Quest', describeJob(job), continueOn, 'RAIDBG');
      return;
    }
    return continueOn();
  }
  /** Shows the job the party has, with a way to give it up. */
  function showJob(onBack: () => void): void {
    'ram';
    const job = (Z as ZionTrailQuestState).ql;
    if (!job)
      return page(
        'Quest',
        'No job right now. Ask around in a town, or a stranger may flag you down on the trail.',
        onBack,
      );
    page('Quest', describeJob(job), () =>
      menu('Quest', ['Back', 'Give up the job'], (choice) => {
        'ram';
        if (choice) (Z as ZionTrailQuestState).ql = 0;
        onBack();
      }),
    );
  }
  return {
    qmenu: showJob,
    qoffer: offerJob,
    work: offerTownJob,
    qstop: settleDelivery,
    qfight: countFight,
  };
});
