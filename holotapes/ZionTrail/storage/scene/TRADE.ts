/**
 * Goods-for-goods swaps at a waystation, and Joshua Graham's cave: his talk,
 * his own swaps and leaving. The core calls `joshua`, `tswap`, `jvisit`,
 * `jtrade` and `jtalk`.
 */
(function (): ZionTrailTradeScene {
  /** The goods a waystation swaps: parts, kits, ammo, dusters. */
  const waystationGoods: ZionTrailTradeGood[] = ['p', 'k', 'a', 'u'],
    /** The goods Joshua swaps: pure water, ammo, stimpaks, RadAway, parts. */
    joshuaGoods: ZionTrailTradeGood[] = ['w', 'a', 'i', 'r', 'p'],
    /** Each good's name for one, its name for many and its worth in caps. */
    goodInfo: Record<ZionTrailTradeGood, [string, string, number]> = {
      p: ['part', 'parts', 25],
      k: ['kit', 'kits', 50],
      a: ['ammo', 'ammo', 0.6],
      u: ['duster', 'dusters', 12],
      w: ['pure water', 'pure water', 0.3],
      i: ['stimpak', 'stimpaks', 25],
      r: ['RadAway', 'RadAway', 30],
    },
    /** An amount of a good in words: "2 parts". */
    amountText = (good: ZionTrailTradeGood, amount: number): string =>
      amount + ' ' + goodInfo[good][amount > 1 ? 1 : 0];
  /**
   * Shows the three swaps on offer.
   * @param onBack Called to leave the swaps.
   * @param joshuaScreen Given for Joshua's swaps: the extra fields of his
   *   menu.
   */
  function showSwaps(
    onBack: () => void,
    joshuaScreen?: Partial<ZionTrailScreen>,
  ): void {
    'ram';
    const goods = joshuaScreen ? joshuaGoods : waystationGoods,
      // The place the offers belong to: 'J' for Joshua, else the stop.
      place = joshuaScreen ? 'J' : Z.n;
    // The offers are rolled once for a place and kept in the game state.
    if (!Z.tr || Z.tr[0] != place) {
      const offers: ZionTrailTradeSwap[] = [],
        worthOf = (good: ZionTrailTradeGood): number => goodInfo[good][2],
        // Ammo and pure water are swapped in tens.
        isBulk = (good: ZionTrailTradeGood): boolean =>
          good == 'a' || good == 'w';
      for (; offers.length < 3;) {
        const goodToGet = goods[rnd(goods.length)];
        // No two offers are for the same good.
        if (offers.some((offer) => offer[0] == goodToGet)) continue;
        let goodToGive: ZionTrailTradeGood;
        // Joshua swaps bulk goods only for bulk goods.
        do {
          goodToGive = goods[rnd(goods.length)];
        } while (
          goodToGive == goodToGet ||
          (joshuaScreen && isBulk(goodToGive) != isBulk(goodToGet))
        );
        const amountToGet = isBulk(goodToGet)
            ? 10 * rr(4, 10)
            : goodToGet == 'k'
              ? 1
              : rr(1, goodToGet == 'u' ? 4 : 2),
          // What to give for it, at a price 90% to 130% of an even swap.
          exactAmountToGive =
            (amountToGet * worthOf(goodToGet)) /
            (rr(90, 130) / 100) /
            worthOf(goodToGive),
          amountToGive = isBulk(goodToGive)
            ? 10 * Math.round(exactAmountToGive / 10)
            : Math.round(exactAmountToGive),
          // The worth got for each cap's worth given, after rounding.
          worthRatio =
            (amountToGet * worthOf(goodToGet)) /
            (amountToGive * worthOf(goodToGive));
        if (amountToGive > 0 && worthRatio > 0.8 && worthRatio < 1.4)
          offers.push([goodToGet, amountToGet, goodToGive, amountToGive]);
      }
      Z.tr = [place, offers];
    }
    // A swap is [good to get, amount, good to give, amount], or 0 once taken.
    const swaps = Z.tr[1],
      showResult = (text: string): void =>
        page(
          joshuaScreen ? 'Joshua Graham' : 'Trade',
          text,
          () => showSwaps(onBack, joshuaScreen),
          0,
          (joshuaScreen ? 'JOSHUA' : 0) as string,
        );
    menu(
      'Trade',
      () =>
        swaps
          .map((swap) =>
            swap
              ? 'Get ' +
                amountText(swap[0], swap[1]) +
                ' for ' +
                amountText(swap[2], swap[3])
              : 'Swapped',
          )
          .concat('Back'),
      (choice) => {
        'ram';
        const chosenSwap = swaps[choice];
        // Entry 3 is "Back".
        if (choice > 2) return onBack();
        if (chosenSwap) {
          if (Z[chosenSwap[2]] < chosenSwap[3])
            return showResult(
              'You do not have ' +
                amountText(chosenSwap[2], chosenSwap[3]) +
                '. You have ' +
                Math.floor(Z[chosenSwap[2]]) +
                '.',
            );
          Z[chosenSwap[2]] -= chosenSwap[3];
          Z[chosenSwap[0]] += chosenSwap[1];
          swaps[choice] = 0;
          showResult(
            'You swap ' +
              amountText(chosenSwap[2], chosenSwap[3]) +
              ' for ' +
              amountText(chosenSwap[0], chosenSwap[1]) +
              '.',
          );
          return;
        }
        return showResult('That swap is done.');
      },
      joshuaScreen || { n: 'Take a swap or leave it.' },
    );
  }
  /** Meets Joshua Graham for the first time. */
  function meetJoshua(): void {
    'ram';
    Z.jg = 1;
    page(
      'The Burned Man',
      'A bandaged man sits at a table in a cave, cleaning a pistol by lantern light. He looks up as you come in.',
      () => ZTK('jg', 'trade:jvisit'),
      0,
      'JOSHUA',
    );
  }
  /** Shows the menu in Joshua's cave. */
  function showJoshuaMenu(): void {
    'ram';
    menu(
      'Joshua',
      ['Talk', 'Trade', 'Move on'],
      (choice) => {
        'ram';
        if (choice == 0) showJoshuaTopics();
        else if (choice == 1) ZTK('jtr', 'trade:jtrade');
        else ZTK('jx', 'travel:trail');
      },
      {
        n: 'A lantern burns low. He waits.',
        hd: ah('JOSHUA', 'The Burned Man'),
      },
    );
  }
  /** Shows Joshua's swaps. */
  function showJoshuaSwaps(): void {
    'ram';
    showSwaps(showJoshuaMenu, {
      hd: ah('JOSHUA', 'No caps, goods for goods'),
      y0: 204,
      rw: 4,
      h: ' ',
    });
  }
  /** Shows the things Joshua can be asked about. */
  function showJoshuaTopics(): void {
    'ram';
    menu(
      'Talk',
      ['The White Legs', 'The two roads', 'Why he is here', 'Back'],
      // Entry 3 is "Back"; the others play the talks jt0 to jt2.
      (choice) =>
        choice > 2 ? showJoshuaMenu() : ZTK('jt' + choice, 'trade:jtalk'),
      { hd: ah('JOSHUA', 'The Burned Man'), y0: 204, rw: 4, h: ' ' },
    );
  }
  return {
    joshua: meetJoshua,
    tswap: showSwaps,
    jvisit: showJoshuaMenu,
    jtrade: showJoshuaSwaps,
    jtalk: showJoshuaTopics,
  };
});
