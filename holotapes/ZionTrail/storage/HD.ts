/**
 * The talking-head loader. The colour code evals this file after HYB.ts and
 * calls the function it returns with the same four arguments; it returns "on",
 * or "off: the reason".
 */
(function (
  go: ZionTrailNative,
  D: string,
  B: ZionTrailLogger | 0,
  G: Graphics,
): string {
  if (!go.A || !go.R || !go.O || !go.X || !go.T) return 'off: no hybrid';
  go.H = function (
    n: string,
    f: ZionTrailFile,
    ix: ZionTrailIndexFn,
  ): Array<ZionTrailPicture | number> | 0 {
    let w = 'no picture in ZTC.PAK',
      m = 0;
    try {
      const q = go.O(n, f, ix),
        r = q && go.R(q);
      if (r) {
        go.X();
        G.setColor(0).fillRect(27, 55, 114, 148);
        m = process.memory().free;
        w = 'no room in the picture memory';
        if (go.A(r, 27, 0) >= 0) {
          try {
            go.s &&
              go.s(
                {
                  read: function () {
                    return 0;
                  },
                },
                27,
                55,
              );
          } catch (e) {}
          go.hd = getTime();
          B && B('head ' + n + ' true colour, free ' + m);
          return [r, 0, 0, 0, 0];
        }
      }
    } catch (e) {
      w = 'error ' + e;
    }
    B && B('head ' + n + ' old way: ' + w + ', free ' + m);
    return 0;
  };
  go.J = function (
    i: Array<ZionTrailPicture | number>,
    m: number[],
    e: number,
    p: number,
  ): void {
    try {
      const r = i[0] as ZionTrailPicture,
        w = 8 + 2 * (r.s.charCodeAt(6) | (r.s.charCodeAt(7) << 8)),
        a = m[2] * m[3] ? w + m[2] * m[3] : 0,
        b = w + m[6] * m[7],
        t = r.p + w + r.width * r.height + 36;
      let k = 0,
        q;
      go.hd = getTime();
      i[4 - e] = p;
      go.X();
      go.A(r, 27, 0);
      for (; k < 2; k++)
        if (
          (p = i[3 + k] as number) &&
          (k || a) &&
          (q = go.R(k ? t + 2 * a + (p - 1) * b : t + (p - 1) * a))
        )
          go.A(q, 27 + m[4 * k], 55 + m[4 * k + 1]);
    } catch (x) {}
  };
  go.W = function (w: ZionTrailTypewriter, t?: number): number {
    t = getTime();
    w.c = w.c || t;
    if (
      go.tm &&
      !w.s &&
      t - w.c < 4 &&
      (go.dr || peek32(E.getAddressOf(go.P, true) + 3300) & 2147483648)
    ) {
      w.t0 = t;
      return 1;
    }
    return 0;
  };
  const t0 = go.T;
  go.T = function (a: number, t?: number, e?: number): void {
    t = getTime();
    if (t < go.g) return;
    t0(a);
    e = getTime();
    go.g =
      e - t > 0.05 &&
      e - go.hd < 1 &&
      !(peek32(E.getAddressOf(go.P, true) + 3300) & 2147483648)
        ? e + 0.1
        : 0;
  };
  return 'on';
});
