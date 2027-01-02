/**
 * The Low memory screen. The core calls `s` when a scene could not be loaded
 * or failed while it ran.
 */
(function (): ZionTrailOopsScene {
  /**
   * Shows the Low memory menu: try the last scene again, main menu or leave.
   * `reason` is what went wrong (its first 30 characters are shown) and
   * `lastScene` the scene call to repeat for "Try again"; without one, "Try
   * again" goes to the main menu.
   */
  function showLowMemory(
    reason: ZionTrailArg,
    lastScene?: ZionTrailOopsLast,
  ): void {
    'ram';
    stopT();
    menu(
      'Low memory',
      ['Try again', 'Main menu', 'Leave the game'],
      (choice) => {
        'ram';
        if (choice == 0)
          ld.apply(
            0,
            lastScene || (['start', 'mainMenu'] as ZionTrailOopsLast),
          );
        else if (choice == 1) ld('start', 'mainMenu');
        else exitApp();
      },
      {
        n:
          'Zion Trail ran short of memory (' +
          String(reason).slice(0, 30) +
          '). Try again, or go back to the main menu.',
      },
    );
  }
  return { s: showLowMemory };
});
