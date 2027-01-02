/**
 * The Narrows: the raft ride down the canyon that ends the trail. The core
 * calls `narrows` when the party takes the river at Springdale Gate.
 */
(function (): ZionTrailNarrowsScene {
  /** Names the background picture the core draws behind the screen. */
  const setBackground = (pictureName: string): string => (BN = pictureName);
  /**
   * Hurts a random party member and gives the line that says so.
   * `lineTemplate` has a `#` where the name goes, `damage` is the health
   * lost, `cause` names what did it, and `eyebotToo` lets the Eyebot be
   * picked as well.
   */
  function hurtSomeone(
    lineTemplate: string,
    damage: number,
    cause: string,
    eyebotToo?: number,
  ): string {
    'ram';
    // Kind 16 in Z.q is the Eyebot, which hovers above the water.
    const candidates = live().filter(
      (member) => eyebotToo || Z.q[member] != 16,
    );
    const victim = candidates[rnd(candidates.length)];
    return victim === undefined
      ? 'Eyebot hovers clear. Nobody is hurt.'
      : lineTemplate.replace('#', NM[Z.q[victim]]) +
          ' ' +
          hurt(victim, damage, cause, eyebotToo);
  }
  /** Shows a message in place of the hit count for a short while. */
  const showMessage = (text: string): void => {
    M!.msg = text;
    M!.mm = 7;
  };
  /** Bottom edge of each of the three lanes, before the 8 pixel top margin. */
  const laneBottoms = [92, 116, 140];
  /** Shows the briefing; a press starts the raft ride. */
  function showBriefing(): void {
    'ram';
    page(
      'The Narrows',
      (Z.b
        ? 'No cart fits down the Narrows. A gate hand leads the cart and brahmin round by the Rim Road to meet you at Zion, and your cargo rides the raft. '
        : 'Your packs ride the raft. ') +
        'Left wheel steers it between three lanes. Dodge the rocks and logs: every hit costs supplies and speed. Beat the flash flood. Summer floods come early.',
      () => {
        'ram';
        const month = dt(Z)[0];
        setBackground('NARROWS');
        M = {
          t: 0,
          p: 0,
          // The flood comes soonest in summer, a little later in late
          // spring and early autumn.
          ft:
            month > 5 && month < 9 ? 96 : month == 5 || month == 9 ? 110 : 124,
          l: 1,
          ob: [],
          hi: 0,
          lf: 0,
          hv: 0,
          msg: '',
          mm: 0,
          sp: 0,
          tm: getTime(),
          f0: 0,
        };
        cur = {
          d: drawRun,
          a: onLeftWheel,
          b() {
            // no top wheel on this screen
          },
        };
        draw();
        tk = setTimeout(stepRun, 40);
      },
      16,
    );
  }
  /** Left wheel: a turn changes lane, a press after the ride moves on. */
  function onLeftWheel(turn: number): void {
    'ram';
    if (turn) {
      M!.l = E.clip(M!.l + turn, 0, 2);
      draw();
    } else if (M!.dn && !M!.hw) settleRun(M!.b!);
  }
  /** Ends the ride: 0 made it, 1 flash flood, 2 the raft broke apart. */
  function endRun(outcome: number): void {
    'ram';
    const ride = M!;
    ride.dn = ride.hw = 1;
    ride.b = outcome;
    ride.msg = outcome
      ? outcome > 1
        ? 'The raft breaks apart!'
        : 'A flash flood!'
      : 'You shoot the Narrows!';
    ride.mm = 0;
    draw();
    // A press is ignored for a moment, so a late steer does not skip the end.
    setTimeout(() => (ride.hw = 0), 700);
  }
  /** One step of the ride: moves everything, checks for hits and the end. */
  function stepRun(): void {
    'ram';
    tk = undefined;
    if (Pip.kickIdleTimer) Pip.kickIdleTimer();
    const now = getTime();
    // Time since the last step, in fifths of a second, two at the most.
    const elapsed = Math.min(2, (now - M!.tm) / 0.2);
    M!.tm = now;
    M!.t += elapsed;
    M!.p += 1.25 * elapsed;
    if (M!.mm && (M!.mm -= elapsed) <= 0) {
      M!.mm = 0;
      M!.msg = '';
    }
    // Every four steps there is a three in four chance of a new obstacle.
    if ((M!.sp += elapsed) >= 4 && ((M!.sp -= 4), rnd(100) < 75)) {
      const upstream = M!.ob.filter((obstacle) => obstacle.x > 250);
      const newLane = rnd(3);
      if (
        upstream.length < 2 &&
        !upstream.some((obstacle) => obstacle.l == newLane)
      )
        M!.ob.push({ l: newLane, x: 345, r: rnd(2), h: 0 });
    }
    M!.ob.forEach((obstacle) => {
      'ram';
      // Logs drift faster than rocks and are longer.
      obstacle.x -= (obstacle.r ? 20 : 16) * elapsed;
      if (
        !obstacle.h &&
        obstacle.l == M!.l &&
        obstacle.x + (obstacle.r ? 76 : 41) > 36 &&
        obstacle.x + 8 < 118
      ) {
        const foodLost = rr(6, 16);
        obstacle.h = 1;
        M!.hi++;
        M!.p = Math.max(0, M!.p - 6);
        M!.lf += foodLost;
        if (rnd(100) < 20) M!.hv++;
        showMessage('Crash! -' + foodLost + ' lb food');
      }
    });
    M!.ob = M!.ob.filter((obstacle) => obstacle.x > -90);
    if (M!.p >= 100) endRun(0);
    else if (M!.hi >= 5) endRun(2);
    else if (M!.t >= M!.ft) endRun(1);
    else {
      draw();
      scheduleStep(0);
    }
  }
  /** Redraws the river from the strip picture, or the whole scene without it. */
  function drawRiver(): void {
    'ram';
    const ride = M!;
    if (!ride.f) {
      bk();
      maskMargins();
      return;
    }
    try {
      // Rows read per pass: more when there is memory to spare.
      const rowsPerPass = process.memory(false).free > 420 ? 14 : 6;
      ride.f.seek(ride.of!);
      // The strip is 118 rows of 400 pixels at 2 bits: 100 bytes a row.
      for (let row = 0; row < 118; row += rowsPerPass) {
        const rowCount = Math.min(rowsPerPass, 118 - row);
        const pixels = ride.f.read(100 * rowCount) || '';
        if (pixels.length < 100 * rowCount) throw 0;
        G.drawImage(
          {
            width: 400,
            height: rowCount,
            bpp: 2,
            palette: PIC4,
            buffer: pixels,
          },
          0,
          40 + row,
        );
      }
    } catch (readError) {
      try {
        ride.f.close();
      } catch (closeError) {}
      (ride as ZionTrailNarrowsFile).f = 0;
      bk();
      maskMargins();
    }
  }
  /**
   * Sets the timer for the next step, waiting while the audio needs data.
   * `waits` counts the short waits already taken, six at the most.
   */
  function scheduleStep(waits: number): void {
    'ram';
    let audioFree = 0;
    try {
      audioFree = Pip.audioIsPlaying() ? Pip.audioGetFree() : 0;
    } catch (audioError) {}
    tk = setTimeout(
      audioFree > 1800 && waits < 6
        ? (): void => scheduleStep(waits + 1)
        : stepRun,
      audioFree > 1800 ? 15 : 10,
    );
  }
  /** Reads a streamed picture into memory when there is room for it. */
  function intoMemory(sprite: ZionTrailSprite): ZionTrailSprite {
    'ram';
    if (!sprite.lz) return sprite;
    try {
      if (process.memory(false).free < 300) return sprite;
      // 2 bits a pixel: four pixels to the byte, rounded up.
      const byteCount = (sprite.width * sprite.height + 3) >> 2;
      lzf(sprite.fn!).seek(sprite.lz);
      const pixels = lzf(sprite.fn!).read(byteCount);
      if (pixels && pixels.length == byteCount)
        return {
          width: sprite.width,
          height: sprite.height,
          bpp: 2,
          transparent: sprite.transparent,
          palette: PIC4,
          buffer: pixels,
          z: sprite.z,
        };
    } catch (readError) {}
    return sprite;
  }
  /** Keeps the colour code off the two side margins. */
  function maskMargins(): void {
    'ram';
    if (G.ui) {
      G.ui(0, 8, 27, 157);
      G.ui(368, 8, 399, 157);
    }
  }
  /** Draws the ride: river, flood, obstacles, raft, the two bars and text. */
  function drawRun(): void {
    'ram';
    const ride = M!;
    const wholeSteps = Math.floor(ride.t);
    const messageLine = ride.msg || 'Hits ' + ride.hi + ' of 5';
    const promptLine = ride.dn
      ? 'Press left wheel for next'
      : 'Left wheel: raft up and down';
    if (ride.f0) {
      drawRiver();
      // The colour code, when loaded, forgets the sprites it had noted.
      if (
        (global as ZionTrailGlobal).ZN &&
        ((global as ZionTrailGlobal).ZN.r as ZionTrailNative['r'] | 0)
      )
        (global as ZionTrailGlobal).ZN.r();
    } else {
      ride.f0 = 1;
      G.clear();
      bk();
      maskMargins();
      try {
        if (LS!.indexOf(' NARROWS.IMG ') < 0) {
          ride.f = op('NARROWSB');
          ride.of = 0;
        }
      } catch (openError) {
        (ride as ZionTrailNarrowsFile).f = 0;
      }
      T('Raft', 48, 178, 16, 3, -1);
      T('Flood', 48, 204, 16, 3, -1);
    }
    // The flood shows once 45% of its time has gone: 0 then, 1 on arrival.
    const floodProgress =
      ride.t > 0.45 * ride.ft
        ? (ride.t - 0.45 * ride.ft) / (0.55 * ride.ft)
        : 0;
    // Fourteen ripples that slide left as time passes.
    for (let ripple = 0; ripple < 14; ripple++) {
      const rippleX =
        (((71 * ripple - Math.round(18 * ride.t)) % 340) + 340) % 340;
      const rippleY = 86 + ((37 * ripple) % 62);
      G.setColor(1 & ripple ? 3 : 1).fillRect(
        28 + rippleX,
        rippleY,
        40 + rippleX,
        rippleY,
      );
    }
    if (floodProgress > 0) {
      const floodX = 368 - Math.round(250 * floodProgress);
      const floodWidth = Math.max(8, 366 - floodX);
      const streakCount = 4 + Math.round(14 * floodProgress);
      const streakDrift = Math.round(14 * ride.t);
      // The ragged front edge of the flood.
      for (let edgeY = 88; edgeY < 144; edgeY += 4) {
        const edgeX =
          floodX + ((13 * edgeY + Math.round(5 * ride.t)) % 21) - 10;
        G.setColor(3).fillRect(
          Math.max(28, edgeX),
          edgeY,
          Math.min(366, edgeX + 5 + ((7 * edgeY) % 9)),
          edgeY + 1,
        );
      }
      // Streaks of foam behind the front.
      for (let streak = 0; streak < streakCount; streak++) {
        const streakX =
          floodX +
          8 +
          ((((53 * streak - streakDrift) % floodWidth) + floodWidth) %
            floodWidth);
        const streakY = 88 + ((29 * streak + Math.round(4 * ride.t)) % 50);
        const streakEnd = Math.min(366, streakX + 8 + (streak % 3) * 6);
        if (streakX < 362)
          G.setColor(0)
            .fillRect(streakX, streakY + 1, streakEnd, streakY + 2)
            .setColor(2)
            .fillRect(streakX + 2, streakY, streakEnd - 2, streakY);
      }
    }
    // Lane by lane from the far bank, so nearer things cover farther ones.
    for (let lane = 0; lane < 3; lane++) {
      ride.ob.forEach((obstacle) => {
        'ram';
        if (obstacle.l == lane) {
          const picture = sp(obstacle.r ? 'LOG' : 'ROCK');
          const x = 28 + Math.round(obstacle.x);
          if (x + picture.width > 28 && x < 368)
            G.drawImage(
              intoMemory(picture),
              x,
              8 + laneBottoms[lane] - picture.height,
            );
        }
      });
      // The raft is 54 pixels tall and bobs a pixel on every other step.
      if (ride.l == lane)
        G.drawImage(
          intoMemory(sp('RAFT')),
          52,
          8 + laneBottoms[lane] - 54 + (1 & wholeSteps),
        );
    }
    G.setColor(0).fillRect(0, 8, 27, 157).fillRect(368, 8, 399, 157);
    G.setColor(0).fillRect(110, 170, 352, 184).fillRect(110, 196, 352, 210);
    // The raft's progress bar.
    G.setColor(2)
      .drawRect(110, 170, 352, 184)
      .setColor(3)
      .fillRect(
        112,
        172,
        112 + Math.round(238 * Math.min(1, ride.p / 100)),
        182,
      );
    // The flood's bar.
    G.setColor(3)
      .drawRect(110, 196, 352, 210)
      .setColor(2)
      .fillRect(
        112,
        198,
        112 + Math.round(238 * Math.min(1, ride.t / ride.ft)),
        208,
      );
    if (ride.sh != messageLine) {
      ride.sh = messageLine;
      G.setColor(0).fillRect(0, 222, 399, 250);
      T(messageLine, 200, 236, 18, 3, 0);
    }
    if (ride.sf != promptLine) {
      ride.sf = promptLine;
      G.setColor(0).fillRect(0, 266, 399, 288);
      T(promptLine, 200, 276, 16, 2, 0);
    }
  }
  /**
   * Settles the ride: two days pass, food and health are lost, then Zion.
   * `outcome` is 0 made it, 1 flash flood, 2 the raft broke apart.
   */
  function settleRun(outcome: number): void {
    'ram';
    let dayNews = '';
    try {
      if (M!.f) M!.f.close();
    } catch (closeError) {}
    for (let i = 0; i < 2; i++) {
      const news = day(0, 0);
      if (news) dayNews += (dayNews ? '\n' : '') + news;
    }
    const foodLost = Math.min(Z.f, M!.lf + (outcome ? rr(30, 80) : 0));
    const hitCount = M!.hi;
    const hurtCount = M!.hv;
    Z.f -= foodLost;
    let story = outcome
      ? outcome > 1
        ? 'The raft breaks apart on the rocks.'
        : 'A flash flood sweeps the Narrows!'
      : 'You shoot the Narrows between sheer canyon walls.';
    if (hitCount)
      story +=
        ' You hit ' + hitCount + (hitCount > 1 ? ' obstacles.' : ' obstacle.');
    if (foodLost) story += ' You lose ' + foodLost + ' lb of food.';
    // One person is hurt for each bad hit, and one more when the ride failed.
    for (
      let injury = 0;
      injury < hurtCount + (outcome ? 1 : 0) && live().length;
      injury++
    )
      story +=
        '\n' +
        hurtSomeone(
          '# is hurt.',
          injury < hurtCount ? 15 : 35,
          injury < hurtCount ? 'the rapids' : 'a flash flood',
          1,
        );
    M = BN = undefined as never;
    SP = {};
    Z.m = LEN;
    Z.n = ZI;
    Z.at = 1;
    pg(
      'The Narrows',
      (dayNews ? dayNews + '\n' : '') + story,
      () => ZTK(outcome ? 'nbad' : 'nok', 'end:win'),
      'NARROWS',
    );
  }
  return { narrows: showBriefing };
});
