/**
 * The shop: the outfitter before the trail and the trading posts along it.
 * The core calls `shop` to open one.
 */
(function (): ZionTrailShopScene {
  /** Everything a shop can sell: name, price of one, game-state count. */
  const wares: ZionTrailShopItem[] = [
    ['Brahmin', 60, 'b'],
    ['Food (lb)', 0.3, 'f'],
    ['Dirty water', 0.1, 'y'],
    ['Pure water', 0.3, 'w'],
    ['Ammo', 0.6, 'a'],
    ['Stimpak', 25, 'i'],
    ['RadAway', 30, 'r'],
    ['Spare part', 25, 'p'],
    ['Duster', 12, 'u'],
    ['Repair kit', 50, 'k'],
    ['Scrap+Elec', 25, 'e'],
    ['Backpack', 35, 'g'],
  ];
  /** The picture of each ware, in the same order. */
  const warePictures = [
    'I_BRAH',
    'I_FOOD',
    'I_DIRTY',
    'I_WATER',
    'I_AMMO',
    'I_STIM',
    'I_RAD',
    'I_PART',
    'I_DUST',
    'I_KIT',
    'I_SCRAP',
    'I_PACK',
  ];
  /**
   * Opens a shop: `priceFactor` multiplies the prices, `isOutfitter` is set
   * for the outfitter, `onLeave` is called on leaving, `onSale` lists the
   * wares on sale (all but the brahmin when not given) and `shopTitle` is
   * the title.
   */
  function openShop(
    priceFactor: number,
    isOutfitter?: number,
    onLeave?: () => void,
    onSale?: number[],
    shopTitle?: string,
  ): void {
    'ram';
    onSale = onSale || wares.map((ware, wareIndex) => wareIndex).slice(1);
    /** The amount chosen of each ware, by ware number. */
    const amounts = wares.map(() => 0);
    /** Number of rows with a ware; the row after them is "Done". */
    const wareRows = onSale.length;
    /** The row the box is on. */
    let selectedRow = 0;
    /** The row whose amount is being set; -1 when none. */
    let editingRow = -1;
    /** The row whose picture is on screen; -1 before the first full draw. */
    let pictureRow = -1;
    /** Clock time of the last redraw. */
    let lastDrawTime = 0;
    /** The timer of a redraw that is waiting, when there is one. */
    let redrawTimer: number | undefined;
    /** Redraws now, or a little later when the last redraw was just now. */
    const requestRedraw = (): void => {
      'ram';
      if (getTime() - lastDrawTime >= 0.05) {
        draw();
        lastDrawTime = getTime();
      } else if (!redrawTimer)
        redrawTimer = setTimeout(() => {
          'ram';
          redrawTimer = 0;
          draw();
          lastDrawTime = getTime();
        }, 50);
    };
    /** The price of everything chosen, in caps. */
    const totalCost = (): number =>
      Math.round(
        wares.reduce(
          (sum, ware, wareIndex) =>
            sum + ware[1] * priceFactor * amounts[wareIndex],
          0,
        ),
      );
    const shopScreen: ZionTrailScreen = {
      o: 1,
      d() {
        'ram';
        const heading =
          shopTitle || (isOutfitter ? 'Outfitter' : 'Trading post');
        // The box is on the same row as at the last draw: only the list and
        // the text are cleared, and the ware's picture stays.
        const sameRow = pictureRow == selectedRow;
        if (sameRow) {
          G.setColor(0)
            .fillRect(0, 40, 305, 251)
            .fillRect(306, 157, 399, 251)
            .fillRect(0, 252, 399, 299);
          G.setColor(2).drawLine(48, 44, 352, 44);
        } else {
          (H as never as ZionTrailTitle)(heading);
          pictureRow = -1;
        }
        for (let row = 0; row <= wareRows; row++) {
          const rowY = 54 + 17 * row;
          const isSelected = selectedRow == row;
          if (isSelected)
            G.setColor(1)
              .fillRect(40, rowY - 8, 304, rowY + 8)
              .setColor(editingRow >= 0 ? 3 : 2)
              .drawRect(40, rowY - 8, 304, rowY + 8);
          if (row < wareRows)
            T(
              pd(wares[onSale![row]][0], 12) +
                pd('x' + amounts[onSale![row]], 6) +
                Math.round(wares[onSale![row]][1] * priceFactor * 100) / 100 +
                ' ea',
              48,
              rowY,
              18,
              isSelected ? HT : 3,
              -1,
            );
          else T('Done', 48, rowY, 18, isSelected ? HT : 3, -1);
        }
        if (selectedRow < wareRows) {
          if (!sameRow) {
            const picture = sp(warePictures[onSale![selectedRow]]);
            G.setColor(0)
              .fillRect(316, 96, 372, 156)
              .setColor(2)
              .drawRect(316, 96, 372, 156);
            G.drawImage(
              picture,
              316 + ((56 - picture.width) >> 1),
              96 + ((60 - picture.height) >> 1),
            );
            pictureRow = selectedRow;
          }
          // A note under the picture for food, scrap, duster and backpack.
          if (onSale![selectedRow] == 1)
            T(fdays(Z.f + amounts[1]) + ' days', 344, 170, 16, 3, 0);
          if (onSale![selectedRow] == 10) {
            T('heals', 344, 170, 16, 3, 0);
            T('Eyebot', 344, 186, 16, 3, 0);
          }
          if (onSale![selectedRow] == 8) {
            T('Radiation', 344, 170, 16, 3, 0);
            T('Resistant', 344, 186, 16, 3, 0);
          }
          if (onSale![selectedRow] == 11) {
            T('Insurance', 344, 170, 16, 3, 0);
            T('on foot', 344, 186, 16, 3, 0);
          }
        }
        const cost = totalCost();
        T(
          'Caps ' + Z.c + '   Cost ' + cost + '   Left ' + (Z.c - cost),
          200,
          262,
          16,
          3,
          0,
        );
        T(
          editingRow >= 0
            ? 'Left wheel: ' +
                wheelStep(1) +
                '   Right wheel: ' +
                wheelStep(2) +
                '   Press: set'
            : selectedRow < wareRows && onSale![selectedRow] == 11
              ? 'For the walk, if the brahmin die'
              : 'Press a row to set the amount',
          200,
          280,
          16,
          2,
          0,
        );
      },
      a(turn) {
        'ram';
        if (editingRow >= 0) {
          if (turn) changeAmount(-turn * wheelStep(1));
          else {
            editingRow = -1;
            requestRedraw();
          }
        } else if (turn) {
          selectedRow = (selectedRow + turn + wareRows + 1) % (wareRows + 1);
          requestRedraw();
        } else if (selectedRow < wareRows) {
          editingRow = selectedRow;
          requestRedraw();
        } else finishShopping();
      },
      b(turn) {
        'ram';
        if (editingRow >= 0) changeAmount(turn * wheelStep(2));
        else shopScreen.a(turn ? (turn > 0 ? 1 : -1) : 0);
      },
    };
    /**
     * How much one click changes the amount: wheel 1 is the left one, 2 the
     * right one. Food (ware 1) goes in bigger steps.
     */
    const wheelStep = (wheel: number): number =>
      editingRow >= 0 && onSale![editingRow] == 1
        ? wheel == 1
          ? 50
          : 10
        : wheel == 1
          ? 10
          : 1;
    /** Changes the amount of the row being set, within caps and carry limits. */
    function changeAmount(change: number): void {
      'ram';
      const wareIndex = onSale![editingRow];
      amounts[wareIndex] = Math.max(
        0,
        Math.min(9999, amounts[wareIndex] + change),
      );
      // No more backpacks (ware 11) than living members without one.
      amounts[11] = Math.min(amounts[11], Math.max(0, live().length - Z.g));
      if (Z.b < 1) {
        // On foot: food, ammo and water are held to what the party carries.
        const carryLimits = cap(Z.g + amounts[11]);
        amounts[1] = Math.min(amounts[1], Math.max(0, carryLimits[0] - Z.f));
        amounts[4] = Math.min(amounts[4], Math.max(0, carryLimits[1] - Z.a));
        while (
          (wareIndex == 2 || wareIndex == 3) &&
          amounts[wareIndex] > 0 &&
          amounts[2] + amounts[3] > Math.max(0, carryLimits[2] - Z.w - Z.y)
        )
          amounts[wareIndex]--;
      }
      while (amounts[wareIndex] > 0 && totalCost() > Z.c) amounts[wareIndex]--;
      requestRedraw();
    }
    /** Done: pays, adds what was bought and leaves the shop. */
    function finishShopping(): void {
      'ram';
      if (isOutfitter && amounts[1] < 200)
        page('Not yet', 'You need at least 200 lb of food.', () => {
          'ram';
          cur = shopScreen;
          draw();
        });
      else {
        Z.c -= totalCost();
        wares.forEach((ware, wareIndex) => (Z[ware[2]] += amounts[wareIndex]));
        if (isOutfitter) ld('start', 'ready');
        else if (onLeave) onLeave();
        else ld('stops', 'stop');
      }
    }
    cur = shopScreen;
    draw();
  }
  return { shop: openShop };
});
