/**
 * The launcher's messages. The launcher evals this file and calls the function
 * it returns. `message` is 0 for "Loading Zion Trail", 1 for "Not enough
 * memory" (`detail` is the free blocks, `blocksNeeded` what the game needs),
 * anything else for "Could not start" (`detail` is the error).
 */
(function (
  message: number,
  detail: number | string | undefined,
  blocksNeeded: number,
): void {
  h.reset().clear();
  h.setColor(3).setFontAlign(0, 0).setFont('Monofonto23');
  h.drawString(
    message == 1
      ? 'Not enough memory'
      : message
        ? 'Could not start'
        : 'Loading Zion Trail',
    240,
    110,
  );
  h.setFont('Monofonto16');
  h.drawString(
    message == 1
      ? 'Zion Trail needs ' +
          blocksNeeded +
          ' free blocks.\nThe Pip-Boy has ' +
          detail +
          ' free now.\nLeft wheel: try anyway (may crash).\nItems button: leave.'
      : message
        ? 'Zion Trail did not load:\n' +
          String(detail).slice(0, 38) +
          '\nCopy all its files again.\nItems button: leave.'
        : 'One moment...',
    240,
    190,
  );
  h.flip();
  // Tells the OS when the screen was last sent.
  Pip.lastFlip = getTime();
});
