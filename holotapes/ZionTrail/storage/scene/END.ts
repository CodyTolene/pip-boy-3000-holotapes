/**
 * The endings. The core calls `over` when the run is lost, `win` when the
 * party reaches Zion and `hall` to show the Hall of Zion.
 */
(function (): ZionTrailEndScene {
  /** The backgrounds: name, a number not used here, and score multiplier. */
  const backgrounds: Array<[string, number, number]> = [
    ['Trader', 1200, 1],
    ['Mechanic', 800, 2],
    ['Scavenger', 500, 3],
  ];
  /**
   * Types out centred lines on an ending screen. Each line is its text, y,
   * font size and colour; x is always 200, the middle of the screen.
   */
  function typeCentredLines(endLines: ZionTrailEndLine[]): void {
    'ram';
    twl(
      endLines.map((endLine): ZionTrailTextLine => [
        endLine[0],
        200,
        endLine[1],
        endLine[2],
        endLine[3],
        0,
      ]),
      endLines.join('|'),
    );
  }
  /**
   * Reads the Hall of Zion from the card; empty when there is none. An entry
   * is the score, the leader's character number and the background. Older
   * files hold a number below 16 for the leader; those get the character that
   * goes with the background instead.
   */
  function readHall(): ZionTrailHallEntry[] {
    'ram';
    try {
      return (
        JSON.parse(fs.readFileSync(DIR + 'HALL')) as ZionTrailHallEntry[]
      ).map((entry): ZionTrailHallEntry => [
        entry[0],
        entry[1] < 16 ? 20 + (0 | entry[2]) : entry[1],
        entry[2],
      ]);
    } catch (e) {
      return [];
    }
  }
  /** Shows the Hall of Zion. */
  function showHall(): void {
    'ram';
    const hallEntries = readHall();
    page(
      'Hall of Zion',
      hallEntries.length
        ? hallEntries
            .map(
              (entry, rank) =>
                rank +
                1 +
                '. ' +
                NM[entry[1]] +
                ' ' +
                backgrounds[entry[2]][0] +
                ' ' +
                entry[0],
            )
            .join('\n')
        : 'Nobody has reached Zion yet.',
      () => ld('start', 'mainMenu'),
      16,
    );
  }
  /**
   * The run is lost: shows the grave. When the leader is dead the talk plays
   * first and calls this again with `talkDone` set.
   */
  function showGameOver(talkDone?: number): void {
    'ram';
    if (!talkDone && Z.h[0] <= 0) return ZTK('dl', 'end:over', [1]);
    run = 0;
    musicStop();
    sfx('GAME_OVER');
    sw = -1;
    stopT();
    cur = {
      d() {
        'ram';
        G.clear();
        art('GRAVE', 28, 8);
        const epitaph = 'lost to ' + Z.ca + ' at mile ' + Z.m + ' of ' + LEN;
        /** Set when the epitaph is too long for one line. */
        const splitEpitaph = epitaph.length > 46;
        T('Here lies ' + NM[Z.q[0]], 200, splitEpitaph ? 229 : 238, 23, 3, 0);
        typeCentredLines(
          splitEpitaph
            ? [
                ['lost to ' + Z.ca, 248, 16, 2],
                ['at mile ' + Z.m + ' of ' + LEN, 262, 16, 2],
              ]
            : [[epitaph, 262, 16, 2]],
        );
        twf(281);
      },
      a(turn) {
        'ram';
        // A press, once the text has been typed out, goes to the main menu.
        if (!turn && !sk()) ld('start', 'mainMenu');
      },
      b() {
        // no top wheel on this screen
      },
    };
    draw();
  }
  /**
   * The party reached Zion: works out the score, saves it and shows it. The
   * talk plays first and calls this again with `talkDone` set.
   */
  function showWin(talkDone?: number): void {
    'ram';
    if (!talkDone) return ZTK('win', 'end:win', [1]);
    const survivors = live();
    let peoplePoints = 0;
    let radiationSum = 0;
    survivors.forEach((member) => {
      'ram';
      peoplePoints +=
        Z.h[member] >= 75
          ? 100
          : Z.h[member] >= 50
            ? 75
            : Z.h[member] >= 25
              ? 50
              : 25;
      radiationSum += Z.x[member];
    });
    const cartPoints = 5 * Z.b + 20;
    const partsPoints = 3 * Z.p + 2 * (Z.i + Z.r + Z.u + Z.e);
    const suppliesPoints =
      Math.floor(Z.a / 20) +
      Math.floor(Z.f / 25) +
      Math.floor(Math.min(Z.w + Z.y, 200) / 10) +
      Math.floor(Z.c / 10);
    /** 50 points when the survivors average under 25 rads. */
    const radiationBonus = radiationSum / survivors.length < 25 ? 50 : 0;
    const basePoints =
      peoplePoints + cartPoints + partsPoints + suppliesPoints + radiationBonus;
    const multiplier = backgrounds[Z.bg][2];
    const finalScore = basePoints * multiplier;
    run = 0;
    musicStop();
    sfx('WIN');
    const score: ZionTrailScore = {
      s: basePoints,
      m: multiplier,
      b: radiationBonus ? 1 : 0,
      v: survivors.length,
    };
    const hallEntries = readHall();
    // Adds this run and keeps the ten best.
    hallEntries.push([finalScore, Z.q[0], Z.bg]);
    hallEntries.sort((first, second) => second[0] - first[0]);
    hallEntries.splice(10);
    try {
      fs.mkdir(DIR.slice(0, -1));
    } catch (e) {}
    try {
      fs.writeFileSync(DIR + 'HALL', JSON.stringify(hallEntries));
    } catch (e) {}
    const scoreText =
      'People ' +
      peoplePoints +
      '\nBrahmin and cart ' +
      cartPoints +
      '\nParts and medicine ' +
      partsPoints +
      '\nSupplies and caps ' +
      suppliesPoints +
      '\nLow radiation bonus ' +
      radiationBonus +
      '\nTotal ' +
      basePoints +
      ' x' +
      multiplier +
      ' = ' +
      finalScore;
    cur = {
      d() {
        'ram';
        G.clear();
        art('WIN', 28, 8);
        T('REACHED THE HALLS OF ZION!', 200, 176, 23, 3, 0);
        typeCentredLines([
          ['You arrived on ' + dts(Z) + '.', 206, 18, 3],
          [
            survivors.length + ' of ' + Z.q.length + ' made it alive.',
            232,
            16,
            2,
          ],
        ]);
        twf(274, 'Press left wheel for your score');
      },
      a(turn) {
        'ram';
        // A press, once the text has been typed out, shows the score.
        if (!turn && !sk())
          page('Your score', scoreText, () =>
            ld('net', 'uMenu', [score as never]),
          );
      },
      b() {
        // no top wheel on this screen
      },
    };
    draw();
  }
  return { over: showGameOver, hall: showHall, win: showWin };
});
