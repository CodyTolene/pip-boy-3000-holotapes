/**
 * The online scoreboard menu shown after a game. The scoreboard's web address
 * comes from SCOREBOARD.txt when that file holds a usable one. The core calls
 * `uMenu` to open the menu.
 */
(function (): ZionTrailNetScene {
  /**
   * Shows the scoreboard menu. `score` is the score to upload, passed on to
   * the upload screens as it is; `startRow` is the entry the menu starts on.
   */
  function showScoreMenu(score: ZionTrailArg, startRow: number): void {
    'ram';
    let scoreboardUrl =
      'https://zion-trail-scores.llamanativeyeye.workers.dev/';
    try {
      // The first line of SCOREBOARD.txt replaces the address when it is a
      // plain https address of at most 80 characters.
      const url = (fs.readFileSync(DIR + 'SCOREBOARD.txt') || '')
        .split('\n')[0]
        .trim();
      // The escaped slash in the class is kept: the device reads it that way.
      // eslint-disable-next-line no-useless-escape
      if (url.length <= 80 && /^https:\/\/[A-Za-z0-9.:\/_~-]+$/.test(url))
        scoreboardUrl = url;
    } catch (error) {}
    if (scoreboardUrl.charAt(scoreboardUrl.length - 1) != '/')
      scoreboardUrl += '/';
    menu(
      'Online scoreboard',
      [
        'Upload my score: QR code',
        'Upload my score: type a code',
        'Scoreboard: QR code',
        'Hall of Zion',
        'Main menu',
      ],
      (choice: number): void => {
        'ram';
        try {
          // The last argument of `qr` is 1 to add the score to the link.
          if (choice == 0)
            ld('netq', 'qr', [
              'Scan to upload your score',
              scoreboardUrl,
              score,
              1,
            ]);
          else if (choice == 1) ld('netq', 'code', [score, scoreboardUrl]);
          else if (choice == 2)
            ld('netq', 'qr', [
              'Scan to see the scoreboard',
              scoreboardUrl,
              score,
              0,
            ]);
          else if (choice == 3) ld('end', 'hall');
          else ld('start', 'mainMenu');
        } catch (error) {
          oops(error);
        }
      },
      {
        c: 0 | startRow,
        // The note under the menu: the scoreboard's host name, with a space
        // after its first dot when it is too wide for the screen.
        n: (): string => {
          'ram';
          const hostName = scoreboardUrl.split('/')[2];
          h.setFont('Monofonto16');
          return h.stringWidth(hostName) > 300
            ? hostName.replace('.', '. ')
            : hostName;
        },
      },
    );
  }
  return { uMenu: showScoreMenu };
});
