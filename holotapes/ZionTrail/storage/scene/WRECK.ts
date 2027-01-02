/**
 * Searching a wreck or a ruin. The core calls `srch`, which picks one find
 * from the place's list in WRD.TXT and shows what the party got.
 */
(function (): ZionTrailWreckScene {
  /**
   * Hurts one living party member and gives the text for it. `text` is the
   * find's text with `#` where the member's name goes, `damage` the health
   * lost and `cause` the cause of death should it kill. The Eyebot (character
   * number 16) is only picked when `canHurtEyebot` is set.
   */
  function hurtSomeone(
    text: string,
    damage: number,
    cause: string,
    canHurtEyebot?: number,
  ): string {
    'ram';
    const candidates = live().filter(
        (member) => canHurtEyebot || Z.q[member] != 16,
      ),
      victim = candidates[rnd(candidates.length)];
    return victim === undefined
      ? 'Eyebot hovers clear. Nobody is hurt.'
      : text.replace('#', NM[Z.q[victim]]) +
          ' ' +
          hurt(victim, damage, cause, canHurtEyebot);
  }
  /**
   * Decides whether a repair kit is found, and adds it; 1 when it was. The
   * chance starts at 60 in 100 and drops by 20 for each kit found before and
   * by 10 for each kit carried, down to 10 in 100.
   */
  function findRepairKit(): number {
    'ram';
    if (rnd(100) >= Math.max(10, 60 - 20 * Z.kf - 10 * Z.k)) return 0;
    Z.k++;
    Z.kf++;
    return 1;
  }
  /**
   * Reads one list of finds from WRD.TXT. The file holds the lists in blocks
   * of 400 bytes, two for each table: `tableNumber` picks the table and
   * `listNumber` (0 or 1) the first or second list of it.
   */
  const readFinds = (
    tableNumber: number,
    listNumber: number,
  ): ZionTrailWreckFind[] => {
    'ram';
    const file = E.openFile(DIR + 'WRD.TXT', 'r') as ZionTrailFile;
    file.seek(400 * (2 * tableNumber + listNumber));
    const json = file.read(400);
    file.close();
    return JSON.parse(json!);
  };
  /**
   * Searches the place: picks a find, applies it and shows the result.
   * `place` is the picture and title of the place, `tableNumber` and
   * `listNumber` say which list of finds to use (see `readFinds`).
   */
  function searchPlace(
    place: ZionTrailWreckPlace,
    tableNumber: number,
    listNumber: number,
  ): void {
    'ram';
    const finds = readFinds(tableNumber, listNumber),
      title = place[1],
      living = live();
    // Each find starts with its chance in 100; walk the list until the roll
    // falls inside one. The last find takes whatever is left.
    let roll = rnd(100),
      findIndex = 0;
    while (findIndex < finds.length - 1 && roll >= finds[findIndex][0])
      roll -= finds[findIndex++][0];
    // A find is [chance, kind, number, number, text, second text or cause].
    const find = finds[findIndex],
      kind = find[1],
      amount =
        kind == 'c'
          ? cf(rr(find[2], find[3]))
          : kind == 'a'
            ? am(rr(find[2], find[3]))
            : rr(find[2], find[3]);
    // In the text `#` stands for the amount and `*` for its plural "s". When
    // someone is hurt, `#` is left for the name of the one who is hit.
    let text = find[4]
      .replace('#', (kind == 'h' ? '#' : amount) as never)
      .replace('*', amount > 1 ? 's' : '');
    // A weapon: the loot scene shows it and lets the party take it.
    if (kind == 'w')
      return ld('loot', 'wfind', [
        title,
        text,
        dd(),
        trail,
        place[0],
      ] as ZionTrailArg[]);
    if (kind == 'h') {
      // Someone is hurt: the numbers are the damage and the Eyebot flag.
      text = hurtSomeone(text, find[2], find[5]!, find[3]);
    } else if (kind == 'x') {
      // Radiation for everyone but the Eyebot, up to 100.
      living.forEach(
        (member) =>
          (Z.x[member] =
            Z.q[member] == 16 ? 0 : Math.min(100, Z.x[member] + find[2])),
      );
    } else if (kind == 'k') {
      // A repair kit, or else a spare part with the second text.
      if (!findRepairKit()) {
        Z.p++;
        text = find[5]!;
      }
    } else if (kind != 'n') {
      // Any other kind is the name of the game-state count to add to.
      (Z as ZionTrailWreckCounts)[kind] += amount;
      if (kind == 'c') sfx('BOTTLE_CAPS-AI-SFX');
    }
    pg(title, text + dd(), trail, place[0]);
  }
  return { srch: searchPlace };
});
