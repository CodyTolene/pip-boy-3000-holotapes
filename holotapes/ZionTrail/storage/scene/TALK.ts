/**
 * The talks: a talking head with lines that type themselves out. The core
 * calls `zt` to show a talk from TALKS.TXT and `stopV` to stop its timers and
 * close the head picture when the scene is left.
 */
(function (): ZionTrailTalkScene {
  /**
   * Bytes of the index at the start of TALKS.TXT. Each index line is
   * "<talk> <offset> <length> <title>"; the offset counts from the end of
   * the index.
   */
  let indexSize = 4096;
  /** The name shown under the head, by speaker number. */
  const speakerNames = [
    'Calloway',
    'Tilly Torque',
    'Magpie',
    'Dogmeat',
    'Eyebot',
    'BoS Outcast',
    'Roxie',
    'Super Mutant 1',
    'Super Mutant 2',
    'Super Mutant 3',
    'Raider 1',
    'Raider 2',
    'Raider 3',
    'White Legs 1',
    'White Legs 2',
    'White Legs 3',
    'Joshua Graham',
  ];
  /** The letter of the head picture (ART/HD_<letter>.IMG), by speaker number. */
  const headLetters = 'CTWDBORSUVXYZLKJG';
  /** The speaker number of each speaker code used in TALKS.TXT. */
  let speakerNumbers: Record<string, number> = {
    C: 0,
    T: 1,
    W: 2,
    D: 3,
    B: 4,
    O: 5,
    R: 6,
    m1: 7,
    m2: 8,
    m3: 9,
    w1: 13,
    w2: 14,
    w3: 15,
    j: 16,
  };
  /** The speaker code of each kind of enemy that can talk. */
  let enemySpeakerCodes: Record<string, string> = {
    WL_KNIFE: 'w1',
    WL_CLUB: 'w2',
    WL_BOW: 'w3',
    SM_ROCKET: 'm1',
    SM_GUN: 'm2',
    SM_BLADE: 'm3',
  };
  /** The sorted speaker codes of the enemies of the coming fight, or 0. */
  let enemiesPresent: string[] | 0 = 0;
  /** Whether the party member with character number `character` is alive. */
  let isMemberAlive = (character: number): boolean => {
    'ram';
    const slot = Z.q.indexOf(character);
    return slot >= 0 && Z.h[slot] > 0;
  };
  /**
   * Whether the speaker with code `code` is there to say a part. L is the
   * leader (C, T and W are the three leaders), B the Eyebot, D Dogmeat, O the
   * Outcast and R Roxie (character numbers 16 to 19), e any enemy of the
   * fight, and a two-letter code one kind of enemy.
   */
  let isSpeakerPresent = (code: string): boolean =>
    code == 'L' || code == 'C' || code == 'T' || code == 'W'
      ? Z.h[0] > 0
      : code == 'B'
        ? isMemberAlive(16)
        : code == 'D'
          ? isMemberAlive(17)
          : code == 'O'
            ? isMemberAlive(18)
            : code == 'R'
              ? isMemberAlive(19)
              : code == 'e'
                ? !(!enemiesPresent || !enemiesPresent.length)
                : code.length != 2 ||
                  !enemiesPresent ||
                  enemiesPresent.indexOf(code) >= 0;
  /** Finds talk `talkName` in TALKS.TXT: its title and text, or 0. */
  function findTalk(talkName: string): ZionTrailTalkFound | 0 {
    'ram';
    const file = E.openFile(DIR + 'TALKS.TXT', 'r') as ZionTrailFile;
    let chunk: string | undefined,
      lineEnd = -1,
      lineStart = -1;
    // Read the index 512 bytes at a time until the talk's line is found
    // whole; a line cut off by the end of the chunk does not count.
    for (let offset = 0; offset < indexSize && lineStart < 0; offset += 512) {
      file.seek(offset);
      chunk = file.read(512);
      if (!chunk) break;
      lineStart = chunk.indexOf('\n' + talkName + ' ');
      lineEnd = lineStart < 0 ? -1 : chunk.indexOf('\n', lineStart + 1);
      if (lineEnd < 0) lineStart = -1;
    }
    let found: ZionTrailTalkFound | 0 = 0;
    if (lineStart >= 0) {
      // The index line: name, offset of the text, its length, the title.
      const fields = chunk!.substring(lineStart + 1, lineEnd).split(' ');
      file.seek(indexSize + +fields[1]);
      const text = file.read(+fields[2]);
      if (text && text.length == +fields[2])
        found = [fields.slice(3).join(' '), text];
    }
    file.close();
    return found;
  }
  /**
   * The parts of one variant of a talk, or 0 when a speaker is missing. The
   * variant is `text` from `variantStart` up to `variantEnd`: parts
   * "<code>: <words>" separated by `|`. A part written for a leader other than `leaderCode` is
   * left out. With `wantParts` set the parts are given; without it only
   * their number counts (each is a 0).
   */
  function readVariantParts(
    text: string,
    variantStart: number,
    variantEnd: number,
    leaderCode: string,
    wantParts?: number,
  ): Array<ZionTrailTalkPart | 0> | 0 {
    'ram';
    const pieces = text.substring(variantStart, variantEnd).split('|'),
      parts: Array<ZionTrailTalkPart | 0> = [];
    for (let i = 0; i < pieces.length; i++) {
      const colonAt = pieces[i].indexOf(':'),
        code = pieces[i].slice(0, colonAt);
      if (!(
        code.length == 1 &&
        'CTW'.indexOf(code) >= 0 &&
        code != leaderCode
      )) {
        if (!isSpeakerPresent(code)) return 0;
        if (wantParts) parts.push([code, pieces[i].slice(colonAt + 2)]);
        else parts.push(0);
      }
    }
    return parts.length ? parts : 0;
  }
  /**
   * Picks a variant of talk `talkName` from its text `text` and gives its
   * lines. Each line of the text is one variant; a last line starting with
   * `~` is the fallback used when no variant has all its speakers.
   */
  function pickTalkLines(
    talkName: string,
    text: string,
  ): ZionTrailTalkLine[] | 0 {
    'ram';
    const leaderCode = 'CTW'[Z.q[0] - 20],
      // The usable variants, three numbers each: start, end, variant number.
      usable: number[] = [];
    // `cursor` is a place in the text first, then in `usable`, then in the
    // chosen parts.
    let cursor = text.lastIndexOf('\n') + 1,
      variantsEnd = text.length,
      fallbackStart = 0,
      freshCount = 0,
      variantNumber = 0,
      variantEnd: number;
    if (text.charAt(cursor) == '~') {
      fallbackStart = cursor + 1;
      variantsEnd = cursor - 1;
    }
    // Only the f and r talks (f1, r2, ...) have enemy speakers.
    enemiesPresent =
      ZEN && /^(f|r)\d/.test(talkName)
        ? (ZEN as never as ZionTrailTalkFoe[])
            .map((enemy) => enemySpeakerCodes[enemy[0]])
            .filter((code) => code)
            .sort()
        : 0;
    for (cursor = 0; cursor < variantsEnd; variantNumber++) {
      variantEnd = text.indexOf('\n', cursor);
      if (variantEnd < 0 || variantEnd > variantsEnd) variantEnd = variantsEnd;
      if (readVariantParts(text, cursor, variantEnd, leaderCode))
        usable.push(cursor, variantEnd, variantNumber);
      cursor = variantEnd + 1;
    }
    // Count the usable variants other than the one shown last time (`ZL`).
    for (cursor = 0; cursor < usable.length; cursor += 3)
      if (usable[cursor + 2] != ZL[talkName]) freshCount++;
    let chosen = 0,
      parts: ZionTrailTalkPart[] | 0 = 0;
    if (usable.length) {
      // Pick among the fresh ones, or among all when there is none.
      let skips = rnd(freshCount || usable.length / 3);
      for (cursor = 0; cursor < usable.length; cursor += 3)
        if (
          (!freshCount || usable[cursor + 2] != ZL[talkName]) &&
          skips-- < 1
        ) {
          chosen = cursor;
          break;
        }
      if (Object.keys(ZL).length > 12) ZL = {};
      ZL[talkName] = usable[chosen + 2];
      parts = readVariantParts(
        text,
        usable[chosen],
        usable[chosen + 1],
        leaderCode,
        1,
      ) as ZionTrailTalkPart[] | 0;
    } else if (fallbackStart)
      parts = readVariantParts(
        text,
        fallbackStart,
        text.length,
        leaderCode,
        1,
      ) as ZionTrailTalkPart[] | 0;
    if (!parts) return 0;
    const talkLines: ZionTrailTalkLine[] = [],
      // The road the radio warned about (`Z.rq[1]`), for `{R}` in the words.
      roadSide = Z.rq && Z.rq[1] ? 'right' : 'left';
    // `{N}` in the words is the leader's name.
    for (cursor = 0; cursor < parts.length; cursor++)
      talkLines.push([
        parts[cursor][0] == 'L'
          ? Z.q[0] - 20
          : parts[cursor][0] == 'e'
            ? speakerNumbers[(enemiesPresent as string[])[0]]
            : speakerNumbers[parts[cursor][0]],
        parts[cursor][1]
          .replace(/\{N\}/g, NM[Z.q[0]])
          .replace(/\{R\}/g, roadSide),
      ]);
    return talkLines;
  }
  /** Dogmeat's four mouth frames over one word, by the kind of bark. */
  const barkMouthFrames: Record<string, number[]> = {
    woof: [0, 1, 1, 1],
    bark: [0, 1, 3, 2],
    growl: [0, 2, 2, 2],
    howl: [0, 1, 4, 4],
  };
  /** The kind of bark a word of Dogmeat's is. */
  const barkKind = (word: string): string => {
    'ram';
    word = word.toLowerCase().replace(/[^a-z]/g, '');
    return /^grr/.test(word)
      ? 'growl'
      : /^awoo/.test(word)
        ? 'howl'
        : /^(woof|wuff|woo)/.test(word)
          ? 'woof'
          : 'bark';
  };
  /**
   * Dogmeat's mouth frame when `shownCount` characters of the lines
   * `textLines` are shown: the frame of the word being typed, by how far
   * into the word the typing is, or 0 between words.
   */
  function dogMouthFrame(
    textLines: ZionTrailTextLine[],
    shownCount: number,
  ): number {
    'ram';
    let charsBefore = 0;
    for (let i = 0; i < textLines.length; i++) {
      const lineText = textLines[i][0];
      let wordStart = 0;
      while (wordStart < lineText.length) {
        let wordEnd = lineText.indexOf(' ', wordStart);
        if (wordEnd < 0) wordEnd = lineText.length;
        if (
          wordEnd > wordStart &&
          shownCount > charsBefore + wordStart &&
          shownCount <= charsBefore + wordEnd
        )
          return barkMouthFrames[barkKind(lineText.slice(wordStart, wordEnd))][
            Math.min(
              3,
              Math.floor(
                4 *
                  ((shownCount - charsBefore - wordStart) /
                    (wordEnd - wordStart) -
                    1e-6),
              ),
            )
          ];
        wordStart = wordEnd + 1;
      }
      charsBefore += lineText.length;
    }
    return 0;
  }
  /** The line being shown and its head, timers and mouth. */
  let talkState: ZionTrailTalkState = {};
  /**
   * Stops the talk's timers and, unless `keepHead` is set, closes the head
   * picture.
   */
  const stopTalk = (keepHead?: number): void => {
    'ram';
    if (tmr) tmr = clearInterval(tmr);
    if (talkState.bt) talkState.bt = clearTimeout(talkState.bt);
    if (!keepHead && talkState.f) {
      try {
        talkState.f.close();
      } catch (e) {}
      talkState.f = 0;
    }
  };
  /**
   * Draws the speaker's head and leaves its picture open for the frames. The
   * file is a 4 byte header, the head of 88 by 94 pixels at 2 bits a pixel
   * (22 bytes a row), the 36 byte table at byte 2072, the eye and mouth
   * frames from byte 2108 and the colour data at byte 6448.
   */
  const drawHead = (): void => {
    'ram';
    if (talkState.f) {
      talkState.f.close();
      talkState.f = 0;
    }
    const file = (talkState.f = op('HD_' + talkState.k));
    talkState.o = PK;
    // Eight rows at a time, to keep the strings read short.
    for (let row = 0; row < 94; row += 8) {
      const rowCount = Math.min(8, 94 - row);
      file.seek(4 + 22 * row);
      const pixels = file.read(22 * rowCount);
      if (pixels && pixels.length == 22 * rowCount)
        G.drawImage(
          {
            width: 88,
            height: rowCount,
            bpp: 2,
            palette: PIC4,
            buffer: pixels,
          },
          27,
          55 + row,
        );
    }
    file.seek(2072);
    talkState.m = rd(file, 36);
    if (
      talkState.o &&
      (global as ZionTrailGlobal).ZN &&
      (global as ZionTrailGlobal).ZN.s
    ) {
      file.seek(6448);
      (global as ZionTrailGlobal).ZN.s!(file, 27, 55);
    }
  };
  /**
   * Draws frame `frame` of the eyes (`isEyes` set) or of the mouth. The
   * head's table holds the box of the eyes in bytes 0 to 3 and of the mouth
   * in bytes 4 to 7 (x, y, width, height); the file has three eye frames,
   * then the mouth frames.
   */
  const drawFaceFrame = (isEyes: number, frame: number): void => {
    'ram';
    const table = talkState.m as Uint8Array,
      boxAt = isEyes ? 0 : 4,
      width = table[boxAt + 2],
      height = table[boxAt + 3],
      frameBytes = (width * height + 3) >> 2;
    (talkState.f as ZionTrailFile).seek(
      2108 +
        (isEyes ? 0 : 3 * ((table[2] * table[3] + 3) >> 2)) +
        frame * frameBytes,
    );
    const pixels = (talkState.f as ZionTrailFile).read(frameBytes);
    if (pixels && pixels.length >= frameBytes)
      G.drawImage(
        { width: width, height: height, bpp: 2, palette: PIC4, buffer: pixels },
        27 + table[boxAt],
        55 + table[boxAt + 1],
      );
  };
  /** Shows mouth frame `frame` when it is not the one on screen. */
  const showMouthFrame = (frame: number): void => {
    'ram';
    if (frame != talkState.mo) {
      talkState.mo = frame;
      drawFaceFrame(0, frame);
    }
  };
  /** Draws the talk screen: title, head, speaker's name and the line. */
  const drawTalkScreen = (): void => {
    'ram';
    const line = talkState.s!;
    (H as never as ZionTrailTitle)(talkState.ttl!);
    G.setColor(2).drawRect(26, 54, 115, 149).drawRect(140, 54, 384, 214);
    drawHead();
    T(speakerNames[line[0]], 71, 168, 16, 3, 0);
    T(talkState.i! + 1 + ' / ' + talkState.LN!.length, 71, 188, 16, 2, 0);
    h.setFont('Monofonto16');
    twl(
      h
        .wrapString(line[1], 226)
        .map((rowText, row): ZionTrailTextLine => [
          rowText,
          150,
          66 + 19 * row,
          16,
          3,
          -1,
        ]),
      talkState.i as never,
    );
    twf(266);
  };
  /** Left wheel press: shows the whole line, or goes to the next one. */
  const onLeftWheel = (direction: number): void => {
    'ram';
    if (direction) return;
    const typing = cur.tw;
    if (typing && typing.s < typing.n) {
      if (talkState.m) showMouthFrame(0);
      sk();
    } else {
      stopTalk();
      if (talkState.i! + 1 < talkState.LN!.length)
        showLine(
          talkState.LN!,
          talkState.i! + 1,
          talkState.nx!,
          talkState.ttl!,
        );
      else talkState.nx!();
    }
  };
  /** Top wheel: goes a line back or on. */
  const onTopWheel = (direction: number): void => {
    'ram';
    const lineNumber = talkState.i! + (direction < 0 ? -1 : 1);
    if (lineNumber >= 0 && lineNumber < talkState.LN!.length) {
      stopTalk();
      showLine(talkState.LN!, lineNumber, talkState.nx!, talkState.ttl!);
    }
  };
  /** Timer of a line: types the text on and moves the mouth. */
  const typeTick = (): void => {
    'ram';
    if (cur !== talkState.me) return stopTalk();
    const typing = cur.tw!,
      now = 1e3 * getTime(),
      shownCount = tyk(
        typing,
        talkState.dog ? 1 : TYP,
        talkState.dog ? 125 : 100,
      ),
      allShown = shownCount >= typing.n;
    // Nothing new to show, or the colour code shows the text itself.
    if (
      shownCount <= typing.s ||
      ((global as ZionTrailGlobal).ZN &&
        (global as ZionTrailGlobal).ZN.W &&
        (global as ZionTrailGlobal).ZN.W(typing))
    )
      return;
    if (talkState.dog)
      showMouthFrame(allShown ? 0 : dogMouthFrame(typing.e, shownCount));
    else if (allShown) showMouthFrame(0);
    else if (now >= talkState.nm!) {
      // The head's table lists 28 mouth frames from byte 8, run in a loop;
      // one every 150 ms, and never sooner than 75 ms from now.
      showMouthFrame((talkState.m as Uint8Array)[8 + (talkState.si!++ % 28)]);
      talkState.nm = Math.max(talkState.nm! + 150, now + 75);
    }
    txs(shownCount);
  };
  /** Timer of the blink: runs the eye frames, then waits three seconds. */
  const blinkTick = (): void => {
    'ram';
    talkState.bt = 0;
    if (cur === talkState.me) {
      if (talkState.st! < 5) {
        // The eyes close and open again over five steps of 50 ms.
        drawFaceFrame(1, [1, 2, 2, 1, 0][talkState.st!++]);
        G.flip();
        talkState.bt = setTimeout(blinkTick, talkState.st! < 5 ? 50 : 3e3);
      } else {
        talkState.st = 0;
        talkState.bt = setTimeout(blinkTick, 0);
      }
    }
  };
  /**
   * Shows line `lineNumber` of the lines `talkLines` under the title
   * `title`; `afterLast` runs after the last one.
   */
  function showLine(
    talkLines: ZionTrailTalkLine[],
    lineNumber: number,
    afterLast: () => void,
    title: string,
  ): void {
    'ram';
    stopTalk();
    const headLetter = headLetters[talkLines[lineNumber][0]];
    talkState = {
      LN: talkLines,
      i: lineNumber,
      nx: afterLast,
      ttl: title,
      s: talkLines[lineNumber],
      k: headLetter,
      dog: headLetter == 'D',
      f: 0,
      o: 0,
      mo: 0,
      m: 0,
      bt: 0,
      si: 1,
      nm: 0,
      st: 0,
    };
    talkState.me = cur = { d: drawTalkScreen, a: onLeftWheel, b: onTopWheel };
    draw();
    const typing = cur.tw;
    // Drawing filled in the head's table; without it there is no head to move.
    if (typing && talkState.m) {
      stopTalk(1);
      if (typing.s < typing.n) {
        talkState.nm = 1e3 * getTime();
        typing.t0 = getTime();
        tmr = setInterval(typeTick, talkState.dog ? 125 : 100);
      }
      // A head with an eye box (a width in byte 2 of its table) blinks.
      if (talkState.m[2]) talkState.bt = setTimeout(blinkTick, 1500);
    }
  }
  /**
   * Shows talk `talkName`, then goes on to `next` (a scene function's name
   * or a function) with the arguments `nextArgs`.
   */
  function showTalk(
    talkName: string,
    next: string | ZionTrailCall,
    nextArgs?: ZionTrailArg[],
  ): void {
    'ram';
    let found: ZionTrailTalkFound | 0 = 0,
      talkLines: ZionTrailTalkLine[] | 0 = 0;
    // At the crossroads the radio warned about, a stop's talk (s1, s2, ...)
    // gives way to the warning, said by the Eyebot when it is alive.
    if (/^s\d/.test(talkName) && Z.rq && Z.rq[0] == Z.n)
      talkName = isMemberAlive(16) ? 'xrb' : 'xrl';
    let title = '';
    try {
      found = findTalk(talkName);
      talkLines = found && pickTalkLines(talkName, found[1]);
      title = found ? found[0] : '';
    } catch (e) {
      talkLines = 0;
    }
    found = 0;
    // Frees the scene's own code and tables for finding a talk before the
    // next scene loads: they are not needed once the lines are picked.
    (findTalk as ZionTrailTalkFreed) =
      (readVariantParts as ZionTrailTalkFreed) =
      (pickTalkLines as ZionTrailTalkFreed) =
      isSpeakerPresent =
      isMemberAlive =
      speakerNumbers =
      enemySpeakerCodes =
      indexSize =
      enemiesPresent =
        0 as never;
    if (typeof MD == 'object') MD.n = '';
    const afterTalk = (): void => {
      'ram';
      // After an r talk (r1, rC, rX, ...) the enemies it named are cleared.
      if (/^r[\dCX]/.test(talkName)) ZEN = 0;
      if (next) ZGO(next, nextArgs);
    };
    if (!talkLines || !talkLines.length) return afterTalk();
    showLine(talkLines, 0, afterTalk, title);
  }
  return { zt: showTalk, stopV: stopTalk };
});
