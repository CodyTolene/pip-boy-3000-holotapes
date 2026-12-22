/**
 * The launcher's messages: 0 "Loading Zion Trail", 1 "Not enough memory"
 * (`o` free blocks, `e` needed), anything else "Could not start" (`o` is the
 * error). The launcher evals this file and calls the function it returns.
 */
(function (n: number, o: number | string | undefined, e: number): void {
  (h.reset().clear(),
    h.setColor(3).setFontAlign(0, 0).setFont('Monofonto23'),
    h.drawString(
      1 == n
        ? 'Not enough memory'
        : n
          ? 'Could not start'
          : 'Loading Zion Trail',
      240,
      110,
    ),
    h.setFont('Monofonto16'),
    h.drawString(
      1 == n
        ? 'Zion Trail needs ' +
            e +
            ' free blocks.\nThe Pip-Boy has ' +
            o +
            ' free now.\nLeft wheel: try anyway (may crash).\nItems button: leave.'
        : n
          ? 'Zion Trail did not load:\n' +
            String(o).slice(0, 38) +
            '\nCopy all its files again.\nItems button: leave.'
          : 'One moment...',
      240,
      190,
    ),
    h.flip(),
    (Pip.lastFlip = getTime()));
});
