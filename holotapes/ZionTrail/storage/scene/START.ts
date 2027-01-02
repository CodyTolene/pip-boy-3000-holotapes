/**
 * The start of a game: the main menu, the help pages, choosing who you are
 * and when to leave. The core calls `mainMenu` after the logo and `ready`
 * when the outfitter is done.
 */
(function (): ZionTrailStartScene {
  /** Who you can be: name, caps to start with, score multiplier. */
  const professions: Array<[string, number, number]> = [
    ['Trader', 1200, 1],
    ['Mechanic', 800, 2],
    ['Scavenger', 500, 3],
  ];
  /** Number of pages in HELP.TXT. */
  const helpPageCount = 16;
  /** For each kind of roadside place: the first and last leg it may be on. */
  const placeLegs = [
    [0, 2],
    [1, 4],
    [3, 3],
    [3, 5],
    [1, 4],
    [1, 2],
    [0, 5],
    [1, 5],
    [2, 5],
    [0, 5],
  ];
  /** Picks the places by the road for this game: miles and kind of each. */
  function pickPlaces(): number[][] {
    'ram';
    const places: number[][] = [];
    const kindsUsed: number[] = [];
    const stopLines = STS.split('\n');
    // Three to six places, giving up after 300 tries.
    for (
      let placesLeft = 3 + rnd(4), tries = 0;
      placesLeft > 0 && tries < 300;
      tries++
    ) {
      const kind = rnd(10);
      const miles = rr(30, 1960);
      let legIndex = 0;
      while (miles >= LB[legIndex]) legIndex++;
      // Skipped when: the kind is already used, it does not belong on this
      // leg, it is within 15 miles of a stop or within 100 of another place.
      if (!(
        kindsUsed.indexOf(kind) >= 0 ||
        legIndex < placeLegs[kind][0] ||
        legIndex > placeLegs[kind][1] ||
        (legIndex == 3 && kind > 5) ||
        stopLines.some(
          (stopLine) => Math.abs(parseInt(stopLine, 10) - miles) < 15,
        ) ||
        places.some((place) => Math.abs(place[0] - miles) < 100)
      )) {
        kindsUsed.push(kind);
        places.push([miles, kind]);
        placesLeft--;
      }
    }
    return places.sort((first, second) => first[0] - second[0]);
  }
  /** Types out centred lines: text, y, font size and colour of each. */
  function typeCentred(
    centredLines: Array<[string, number, number, number]>,
  ): void {
    'ram';
    twl(
      centredLines.map((line): ZionTrailTextLine => [
        line[0],
        200,
        line[1],
        line[2],
        line[3],
        0,
      ]),
      centredLines.join('|'),
    );
  }
  /**
   * Where each party member stands: x and y of the feet, shadow size letter
   * and, when the shadow is not under the feet, its y.
   */
  const partySpots: Array<[number, number, string, number?]> = [
    [68, 144, 'S'],
    [238, 124, 'S', 136],
    [140, 146, 'S'],
    [298, 140, 'M'],
    [342, 146, 'S'],
  ];
  /**
   * Draws the party; `poseOf` gives the pose of each member, or nothing to
   * skip that one.
   */
  function drawParty(poseOf: (member: number) => string | 0): void {
    'ram';
    const members: ZionTrailStartMember[] = [];
    Z.q.forEach((kind, place) => {
      'ram';
      const pose = place < 5 && poseOf(place);
      const spot = partySpots[place];
      // The last entry is the width code of the pose: 1 sitting, 2 otherwise.
      if (pose)
        members.push([
          pn(place) + pose,
          spot[0],
          spot[1],
          spot[2],
          spot[3],
          place,
          pose == 'SI' ? 1 : 2,
        ]);
    });
    /** The width code of the member at `place`; 0 when not drawn. */
    const widthCode = (place: number): number => {
      'ram';
      const found = members.filter((member) => member[5] == place)[0];
      return found ? found[6] : 0;
    };
    /** The drawn members that stand at one of `places`. */
    const membersAt = (places: number[]): ZionTrailStartMember[] =>
      members.filter((member) => places.indexOf(member[5]) >= 0);
    // With the colour code loaded, each group of neighbours is one picture,
    // numbered from a base plus the width codes of the members in it.
    grp(
      ((global as ZionTrailGlobal).ZN &&
      ((global as ZionTrailGlobal).ZN.A as ZionTrailNative['A'] | 0)
        ? drawGroupPictures([
            [209 + widthCode(1), membersAt([1])],
            [
              182 + 9 * Z.bg + 3 * widthCode(0) + widthCode(2),
              membersAt([0, 2]),
            ],
            [212 + 3 * widthCode(3) + widthCode(4), membersAt([3, 4])],
          ])
        : members) as never,
    );
  }
  /** Shows the main menu. */
  function showMainMenu(): void {
    'ram';
    run = 0;
    musicPlay(0);
    stopT();
    menu(
      '',
      [
        'Start a new trail',
        'Game Mechanics and Control Functions',
        'Hall of Zion',
        'Volume Adjustment',
        'Leave Zion Trail',
      ],
      (choice) => {
        'ram';
        if (choice == 0) startNewGame();
        else if (choice == 1) showHelpPage(0);
        else if (choice == 2) ld('end', 'hall');
        else if (choice == 3) ld('vol', 'volMenu');
        else exitApp();
      },
      {
        hd(): void {
          'ram';
          G.clear();
          T('ZION TRAIL', 200, 40, 36, 3, 0);
          T('A wasteland journey to Zion Canyon', 200, 74, 16, 2, 0);
        },
        y0: 110,
        rw: 5,
        fs: 16,
        w: 380,
        n: NW,
      },
    );
  }
  /**
   * Reads help page `wantedPage` from HELP.TXT; "" when there is no such
   * page. Pages are separated by a line holding only `~`.
   */
  function readHelpPage(wantedPage: number): string {
    'ram';
    let text = '',
      pageIndex = 0,
      separatorAt!: number,
      chunk!: string | undefined,
      helpFile!: ZionTrailFile,
      found = 0;
    try {
      helpFile = E.openFile(DIR + 'HELP.TXT', 'r') as ZionTrailFile;
      while (!found && (chunk = helpFile.read(256))) {
        text += chunk.replace(/\r/g, '');
        while (
          !found &&
          (separatorAt = text.indexOf('\n~\n')) >= 0 &&
          separatorAt + 3 <= text.length
        )
          if (pageIndex == wantedPage) {
            text = text.slice(0, separatorAt);
            found = 1;
          } else {
            text = text.slice(separatorAt + 3);
            pageIndex++;
          }
      }
      helpFile.close();
    } catch (readError) {}
    return found || pageIndex == wantedPage ? text : '';
  }
  /** Shows help page `pageIndex`; a wheel turns the page, a press goes back. */
  function showHelpPage(pageIndex: number): void {
    'ram';
    const pageText = readHelpPage(pageIndex);
    // The first line of a page is its title.
    const titleEnd = pageText.indexOf('\n');
    cur = {
      d() {
        'ram';
        (H as never as ZionTrailTitle)(
          titleEnd > 0
            ? pageText.slice(0, titleEnd)
            : 'Page ' + (pageIndex + 1),
        );
        L(
          titleEnd > 0
            ? pageText.slice(titleEnd + 1).trim()
            : 'This page is missing. HELP.TXT must be in HOLO/ZIONTRAIL.',
          64,
          16,
          3,
          1,
        );
        T(
          'Page ' +
            (pageIndex + 1) +
            ' of ' +
            helpPageCount +
            '   Right wheel turns   Press: back',
          200,
          276,
          16,
          2,
          0,
        );
      },
      a(turn) {
        'ram';
        if (turn)
          showHelpPage((pageIndex + helpPageCount + turn) % helpPageCount);
        else showMainMenu();
      },
      b(turn) {
        'ram';
        showHelpPage((pageIndex + helpPageCount + turn) % helpPageCount);
      },
    };
    draw();
  }
  /** Starts a new game: clears the state and asks who you are. */
  function startNewGame(): void {
    'ram';
    ZQ.splice(0);
    ZEN = 0;
    Z = {
      m: 0,
      d: 0,
      s: 0,
      c: 0,
      f: 0,
      w: 0,
      y: 0,
      dk: 0,
      a: 0,
      p: 0,
      i: 0,
      r: 0,
      u: 0,
      b: 2,
      e: 0,
      g: 0,
      pc: 0,
      rt: 0,
      bg: 0,
      q: [],
      h: [],
      x: [],
      n: 1,
      wx: 0,
      ca: 'the wasteland',
      at: 0,
      rd: 0,
      jg: 0,
      k: 0,
      kf: 0,
      qt: 0,
      dc: 0,
      qn: 0,
      ev: [],
      sp: [],
      eb: 0,
      wp: {} satisfies ZionTrailStartWeapons as never,
      pw: [],
      pk: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      ql: 0,
      qd: 0,
      sg: 15,
      xa: rnd(2),
      xb: rnd(2),
      ka: 0,
      kb: 0,
      rq: 0 as never,
      pt: 0,
    };
    menu(
      'Who are you?',
      professions.map(
        (profession) =>
          pd(profession[0], 11) + profession[1] + ' caps  x' + profession[2],
      ),
      (choice) => {
        'ram';
        Z.bg = choice;
        Z.c = professions[choice][1];
        Z.sp = pickPlaces();
        // The leader's kind follows the choice; the other four are fixed.
        Z.q = [20 + choice, 16, 17, 18, 19];
        Z.h = [100, 100, 100, 100, 100];
        Z.x = [0, 0, 0, 0, 0];
        // Weapons by place in the party: name and two numbers the fights use.
        Z.wp = {
          0: [
            ['10mm Pistol', 'Lead Pipe', 'Sawed-Off Shotgun'][choice],
            2,
            100,
          ],
          3: ['Laser Pistol', 3, 100],
          1: ['Laser', 2, 100],
          4: ['Sledgehammer', 3, 100],
        } satisfies ZionTrailStartWeapons as never;
        showParty(askMonth);
      },
      {
        w: 292,
        hd(): void {
          'ram';
          (H as never as ZionTrailTitle)('Who are you?');
          cur.n =
            NM[20 + cur.c!] +
            ' leads the way. ' +
            [
              'Most caps, smallest score bonus.',
              'Fewer caps, a better score bonus.',
              'Fewest caps, the biggest score bonus.',
            ][cur.c!];
          G.drawImage(sp(['WANDER', 'SCAV', 'HUNTER'][cur.c!]), 304, 56);
        },
      },
    );
  }
  /** Shows the party and the goal; a press calls `onContinue`. */
  function showParty(onContinue: () => void): void {
    'ram';
    cur = {
      d() {
        'ram';
        G.clear();
        // Set when the colour code drew the whole scene as one picture.
        const drawnInColour =
          !M &&
          (global as ZionTrailGlobal).ZN &&
          (global as ZionTrailGlobal).ZN.B &&
          (global as ZionTrailGlobal).ZN.B('IN_' + Z.bg, 28, 8);
        if (!drawnInColour) art('NIGHT', 28, 8);
        if (G.ui) G.ui(122, 10, 278, 40);
        G.setColor(0)
          .fillRect(122, 10, 278, 40)
          .setColor(2)
          .drawRect(122, 10, 278, 40);
        T('Your party', 200, 26, 23, 3, 0);
        if (!drawnInColour) drawParty(() => 'ST');
        if (G.ui) G.ui(24, 150, 376, 264);
        G.setColor(0)
          .fillRect(24, 150, 376, 264)
          .setColor(2)
          .drawRect(24, 150, 376, 264);
        T(
          Z.q
            .slice(0, 3)
            .map((kind) => NM[kind])
            .join(', ') + ',',
          200,
          161,
          16,
          3,
          0,
        );
        T(
          Z.q
            .slice(3)
            .map((kind) => NM[kind])
            .join(', '),
          200,
          177,
          16,
          3,
          0,
        );
        T('THE GOAL: SURVIVE', 200, 197, 23, 3, 0);
        typeCentred([
          ['The trail starts in the Capital Wasteland', 217, 16, 3],
          ['and ends in Zion Canyon, ' + LEN + ' miles west.', 233, 16, 3],
          ['Keep all five of you alive on the way.', 249, 16, 3],
        ]);
        twf(280);
      },
      a(turn) {
        'ram';
        if (!turn && !sk()) onContinue();
      },
      b() {
        // no top wheel on this screen
      },
    };
    draw();
  }
  /** Asks which month to leave in, then opens the outfitter. */
  function askMonth(): void {
    'ram';
    menu(
      'Leave in which month?',
      ['March', 'April', 'May', 'June', 'July'],
      (choice) => {
        'ram';
        Z.s = choice;
        ld('shop', 'shop', [1, 1]);
      },
      { n: 'Leave late and the Rockies may freeze.' },
    );
  }
  /** Shows the leaving picture; a press starts the trail. */
  function showLeaving(): void {
    'ram';
    run = 1;
    musicPlay(1);
    Z.n = 1;
    cur = {
      d() {
        'ram';
        G.clear();
        art('LEAVE', 28, 8);
        L(
          'Ready. You leave the Capital Wasteland on ' +
            dts(Z) +
            '. Zion Canyon is ' +
            LEN +
            ' miles west. Keep your party alive.',
          186,
          16,
          3,
        );
        twf(280);
      },
      a(turn) {
        'ram';
        if (!turn && !sk()) ZTK('start', 'travel:trail');
      },
      b() {
        // no top wheel on this screen
      },
    };
    draw();
  }
  /**
   * Colour screen: shows each group as one picture when there is one, and
   * gives back the members that still have to be drawn one by one.
   */
  function drawGroupPictures(
    groups: ZionTrailStartGroup[],
  ): ZionTrailStartMember[] {
    'ram';
    const leftOver: ZionTrailStartMember[] = [];
    const colour = (global as ZionTrailGlobal).ZN;
    groups.forEach((group) => {
      'ram';
      // The group picture, its x and its y; 0 when there is none.
      let picture!: [ZionTrailPicture, number, number] | 0;
      // An empty group needs nothing. Otherwise its members are drawn one by
      // one unless the group has a picture and that picture could be drawn.
      if (!(
        !group[1].length ||
        (group[0] &&
          (picture = colour.Q(group[0])) &&
          colour.A(picture[0], picture[1] + (0 | group[2]!), picture[2]) >= 0)
      ))
        group[1].forEach((member) => leftOver.push(member));
    });
    return leftOver;
  }
  return { mainMenu: showMainMenu, ready: showLeaving };
});
