// =============================================================================
//  Name: Hanafuda (Koi-Koi)
//  File: HELP.JS (scene)
//  Description: How to play, and every yaku with its cards drawn from the
//  real card art. Turn either wheel to change page; press to go back.
// =============================================================================

(function (app: HanaApp): HanaScene {
  let page = 0;

  /**
   * Draws a centred row of cards.
   * @param ids Card ids.
   * @param y Top of the row.
   */
  function row(ids: number[], y: number): void {
    const x0 = 240 - ids.length * 20;
    let i: number;
    for (i = 0; i < ids.length; i++) app.card(ids[i], x0 + i * 40 + 3, y);
  }

  /**
   * Draws lines of text, left aligned, 20px apart.
   * @param lines Text lines; a line starting with '*' is highlighted.
   * @param y Top of the first line.
   */
  function text(lines: string[], y: number): void {
    let i: number, hi: boolean;
    h.setFontMonofonto16().setFontAlign(-1, -1);
    for (i = 0; i < lines.length; i++) {
      hi = lines[i][0] === '*';
      h.setColor(hi ? 3 : 2).drawString(
        hi ? lines[i].slice(1) : lines[i],
        34,
        y + i * 20,
      );
    }
  }

  /** Draws the current page. */
  function draw(): void {
    h.clear(0);
    h.setColor(3)
      .setFontMonofonto23()
      .setFontAlign(0, -1)
      .drawString(
        [
          'HOW TO PLAY',
          'HIKARI (LIGHTS)',
          'SAKE & ANIMALS',
          'RIBBONS & SETS',
          'SCORING',
        ][page],
        240,
        12,
      );
    if (page === 0) {
      text(
        [
          '*Match a card to the field by month.',
          'Each month has 4 cards. Play one from your',
          'hand: if a field card shares its month, take',
          'both. Then the top deck card is turned over',
          'and played the same way. Make a YAKU, then',
          'call KOI-KOI to play on, or SHOBU to stop.',
          '',
          '*LEFT WHEEL  turn: up/down  press: play',
          '*RIGHT WHEEL turn: left/right',
          '*Hold LEFT WHEEL to see captured cards,',
          '*also at the Koi-Koi prompt.',
          'Press on a field card to play your match.',
        ],
        46,
      );
    } else if (page === 1) {
      row([0, 8, 28, 40, 44], 44);
      text(
        [
          'Crane, Curtain, Moon, Rain Man, Phoenix',
          '*Gokou       all 5 Hikari            10',
          '*Shikou      4, without Rain Man      8',
          '*Ame-Shikou  4, with Rain Man         7',
          '*Sankou      3, without Rain Man      5',
          'Rain Man spoils three Hikari.',
        ],
        104,
      );
    } else if (page === 2) {
      row([8, 32, 28], 44);
      text(
        [
          '*Hanami-zake  Curtain + Sake Cup       5',
          '*Tsukimi-zake Moon + Sake Cup          5',
        ],
        100,
      );
      row([24, 36, 20], 148);
      text(
        [
          '*Ino-Shika-Cho Boar + Deer + Butterflies 5',
          '*Tane         any 5 animals   1, +1 each',
        ],
        204,
      );
    } else if (page === 3) {
      row([1, 5, 9, 21, 33, 37], 44);
      text(
        [
          '*Akatan    3 poem ribbons (red, written) 5',
          '*Aotan     3 blue ribbons                5',
          '*Tanzaku   any 5 ribbons      1, +1 each',
          '*Kasu      any 10 plain cards 1, +1 each',
          'Yaku add up: Akatan + Aotan = 10, and',
          'their ribbons count toward Tanzaku too.',
        ],
        104,
      );
    } else {
      text(
        [
          'Both players start with 1000 mon. The month',
          'winner takes their points from the loser.',
          '*7 points or more: doubled.',
          '*Win after the other side called Koi-Koi:',
          '*doubled again.',
          'No yaku when the cards run out: nobody',
          'scores. Game ends at 0 mon or the last month.',
        ],
        46,
      );
    }
    h.setColor(1)
      .setFontMonofonto14()
      .setFontAlign(0, -1)
      .drawString('< ' + (page + 1) + '/5 >    PRESS TO RETURN', 240, 294);
    h.flip();
    Pip.lastFlip = getTime();
  }

  /**
   * Either wheel: turn to page, press to return to the title.
   * @param dir Knob direction, 0 for a press.
   */
  function onKnob(dir: KnobDirection): void {
    if (!dir) {
      Pip.playSound('TAB');
      app.go(app.scenes.TITLE);
      return;
    }
    page = (page + dir + 5) % 5;
    Pip.playSound('SCROLL');
    draw();
  }

  Pip.onExclusive('knob1', onKnob);
  Pip.onExclusive('knob2', onKnob);
  draw();

  return {
    remove: function (): void {
      Pip.removeListener('knob1', onKnob);
      Pip.removeListener('knob2', onKnob);
    },
  };
});
