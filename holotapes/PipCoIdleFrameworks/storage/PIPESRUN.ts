/*
 * PIP-CO Idle Frameworks - built-in "Pipes" screensaver (Pip-Boy 3000a)
 *
 * Loaded by SERVICE.JS from PIPESRUN.JS like BOMBRUN.JS. Green pipes grow
 * and turn in a 3D scene seen in perspective, like the Windows 3D Pipes. No sound.
 */
(function (
  idleService: PipCoIdleService,
  fs: FsModule,
  basePath: string,
  ignoreError: PipCoIdleIgnoreError,
  audioAlreadyActive: number,
  balls: number, // 1 = joints can be shiny balls, 0 = plain rounded bends only
) {
  const W = 480;
  const H = 320;
  const CX = 240; // the middle of the screen
  const CY = 160;
  const F = 580; // how strong the perspective is: a grid step is F / depth pixels across
  const D = 13; // how far the middle of the grid is from the eye, in grid steps
  const NX = 10; // grid size: NX x NY x NZ points
  const NY = 7;
  const NZ = 12;
  const MG = 14; // pipe joints keep this far from the screen edge
  const g = h;
  h.reset().setClipRect(0, 0, 479, 319).clear(0);
  h.flip();
  Pip.lastFlip = getTime();
  // Sends the picture to the screen.
  // Only the rows that were painted are copied to the screen (on the Pip-Boy a band of 32 rows takes 5.5 ms, the whole screen 33 ms);
  // every 24th picture, and after a wipe, the whole screen is copied, which puts right anything that was missed.
  let dy0 = 9999; // the first and the last row painted since the last copy
  let dy1 = -1;
  let nb = 0; // band copies since the last whole copy
  function flip(all?: number): void {
    const o = Pip.blitOptions;
    if (all || !o || ++nb > 24) {
      h.flip();
      nb = 0;
    } else if (dy1 >= dy0) {
      // the OS may have queued a screen glitch animation, which would change the rows and colours of a band copy: drop it
      if (o.anim && o.anim.length) {
        o.anim = [];
        o.y = Pip.settings.vShift as number;
        o.ydiff = 1;
      }
      // whole rows (the painted rows are not whole numbers) with 3 more on each side
      o.y1 = dy0 < 3 ? 0 : (dy0 - 3) | 0;
      o.y2 = dy1 > 316 ? 319 : (dy1 + 3) | 0;
      h.flip();
      delete o.y1;
      delete o.y2;
    }
    dy0 = 9999;
    dy1 = -1;
    Pip.lastFlip = getTime();
  }
  // ---- the pipes: a 3D scene seen in perspective (the same drawing code on both Pip-Boys; only the numbers differ)
  // Pipes grow along a 3D grid, like the Windows 3D Pipes screensaver. The grid is looked at straight on from a
  // distance, so near pipes are thick and far ones thin.
  // A pipe is a straight run of grid steps that ends in a joint (a rounded elbow, or
  // when `balls` is 1 sometimes a shiny ball) and turns. Nothing is cleared between frames: each frame only paints the new
  // bit of each pipe. To keep near pipes in front of far ones, a new bit that has to go
  // behind something is painted first and the nearer pieces are then painted again over it
  // (only inside the box of the new bit).
  const GROW = 0.5; // the least a pipe grows in a frame, in grid steps
  const SPEED = 6; // grid steps a pipe grows each second (a slow frame grows it more, up to a whole step)
  const RT = 0.19; // pipe radius in grid steps
  const RB = 0.32; // ball joint radius
  const OFF = 0.25; // a ball joint pushes the pipe this far away from the grid point
  const LIMIT = 140; // grid steps grown before the picture is wiped
  const MAXP = 170; // most pieces kept (for painting nearer ones again; a run keeps about 115 to 155)
  const PIPES = 1; // pipes growing at the same time: one pipe carries on, and when it ends the next one starts
  const CELL = 32;
  const CW = Math.ceil(W / CELL);
  // the lists of kept pieces are made per part of the screen 64 pixels across (the boxes are in 2 pixels, so a box number >> LS is the part)
  const LS = 5;
  const LW = 8; // parts across
  const LR = 5; // parts down
  const LCAP = MAXP * 3; // list entries
  const CI = (NX - 1) / 2;
  const CJ = (NY - 1) / 2;
  const CK = (NZ - 1) / 2;
  // The 4 paints: [shadow, body, highlight, lit edge] grey levels.
  const PAL = [
    [1, 2, 3, 2],
    [2, 3, 3, 2],
    [1, 1, 2, 1],
    [1, 2, 2, 1],
  ];
  const DI = [1, -1, 0, 0, 0, 0];
  const DJ = [0, 0, 1, -1, 0, 0];
  const DK = [0, 0, 0, 0, 1, -1];
  const BP = [0, 0, 0, 0, 0, 0, 0, 0]; // the polygon of one band
  const BT = [-0.3, 0.2, 0.55, 0.3]; // where the bands start across the pipe (the last: the one band of a thin pipe)
  const T = new Float32Array(4); // result of proj: screen x, y, depth, scale
  const Z = new Float32Array(16); // the thing about to be painted: start x, y, radius; end x, y, radius; axis x, y; box x0, y0, x1, y1; depth key
  let VX = 0; // how far the grid is moved across and up from the middle of the view, in grid steps
  let VY = 0;
  let occupied: Uint8Array | undefined; // one bit for each grid point: a pipe is on it
  let pipes: PipCoIdlePipesPipe[] | undefined = [];
  let pNode: Uint16Array | undefined; // grid point: i * 256 + j * 16 + k
  let pMeta: Uint8Array | undefined; // direction (0-5; of the pipe going in at an elbow), +8 ball, +16 elbow, + 32 * paint
  let pAB: Uint8Array | undefined; // where along the step it starts and ends, in 32nds
  let pBox: Uint8Array | undefined; // its box on the screen, in 2 pixels
  let pKey: Uint8Array | undefined; // how near it is (smaller = nearer)
  let pRun: Uint8Array | undefined; // the run it belongs to
  let cells: Uint8Array | undefined; // nearest piece in each part of the screen
  // which kept pieces lie in each part of the screen (a linked list per part), so that a new bit only looks at its neighbours
  let lHead: Int16Array | undefined;
  let lNext: Int16Array | undefined;
  let lPiece: Uint8Array | undefined; // the piece of each list entry (pieces are numbered below 256)
  let pCell: Uint8Array | undefined; // the parts of the screen a piece is listed in: x0, y0, x1, y1
  let stamp: Uint8Array | undefined; // which look at the neighbours last saw a piece
  let ln = 0; // list entries used
  let sid = 0; // number of the current look
  let cand: Uint8Array | undefined; // kept pieces to paint again
  let pn = 0; // pieces kept
  let runs = 0; // runs started since the last wipe
  let grown = 0; // grid steps grown since the last wipe
  let hold = 0; // when the pause before a wipe ends, in seconds (0 = growing)
  let last = 0; // when the last frame was drawn, in seconds
  let timer: number | undefined;
  // The big lists are made when the saver starts, not while its text is being read: while the text is read the file's own copy is in memory too.
  function alloc(): void {
    occupied = new Uint8Array((NX * NY * NZ + 7) >> 3);
    pNode = new Uint16Array(MAXP);
    pMeta = new Uint8Array(MAXP);
    pAB = new Uint8Array(MAXP * 2);
    pBox = new Uint8Array(MAXP * 4);
    pKey = new Uint8Array(MAXP);
    pRun = new Uint8Array(MAXP);
    cells = new Uint8Array(CW * Math.ceil(H / CELL));
    lHead = new Int16Array(LW * LR);
    lNext = new Int16Array(LCAP);
    lPiece = new Uint8Array(LCAP);
    pCell = new Uint8Array(MAXP * 4);
    stamp = new Uint8Array(MAXP);
    cand = new Uint8Array(64);
  }
  function rnd(n: number): number {
    return (Math.random() * n) | 0;
  }
  // Looks into the grid straight on, from a spot a random bit to the side: across lines stay level, up lines stay
  // upright (every turn is a true right angle) and lines that go away from us run to the middle of the screen.
  function view(): void {
    VX = (rnd(2001) - 1000) * 0.0016;
    VY = (rnd(2001) - 1000) * 0.001;
  }
  // Puts grid position x, y, z (in grid steps from the middle) on the screen: T = x, y, depth, scale.
  function proj(x: number, y: number, z: number): void {
    const d = D + z;
    const s = F / d;
    T[0] = CX + s * (x + VX);
    T[1] = CY + s * (y + VY);
    T[2] = d;
    T[3] = s;
  }
  // How near a depth is: 0 (very near) to 255.
  function key(d: number): number {
    return E.clip(((d - D + 6) * 22) | 0, 0, 255);
  }
  // Which paint a bit at depth key k gets: near ones are bright and far ones dim, so the picture has depth.
  function tone(k: number): number {
    return k < 64 ? 1 : k < 128 ? 0 : k < 192 ? 3 : 2;
  }
  // 1 if grid point i, j, k is on the grid, free, and its pipe fits on the screen.
  function free(i: number, j: number, k: number): number {
    if (i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ) {
      return 0;
    }
    const bit = (k * NY + j) * NX + i;
    if ((occupied![bit >> 3] >> (bit & 7)) & 1) {
      return 0;
    }
    proj(i - CI, j - CJ, k - CK);
    return T[0] >= MG && T[0] <= W - MG && T[1] >= MG && T[1] <= H - MG ? 1 : 0;
  }
  // Works out where a bit of pipe goes: the pipe from grid point i, j, k going in direction d,
  // from fa to fb grid steps along it. Fills Z. (ax, ay: which way it points on the screen, when known already.)
  function prep(
    i: number,
    j: number,
    k: number,
    d: number,
    fa: number,
    fb: number,
    ax?: number,
    ay?: number,
  ): void {
    const x = i - CI;
    const y = j - CJ;
    const z = k - CK;
    const dx = DI[d];
    const dy = DJ[d];
    const dz = DK[d];
    let za: number;
    let m: number;
    let n: number;
    n = D + (z + dz * fa);
    m = F / n;
    Z[0] = CX + m * (x + dx * fa + VX);
    Z[1] = CY + m * (y + dy * fa + VY);
    T[2] = n;
    T[3] = m;
    Z[2] = RT * T[3];
    za = T[2];
    n = D + (z + dz * fb);
    m = F / n;
    Z[3] = CX + m * (x + dx * fb + VX);
    Z[4] = CY + m * (y + dy * fb + VY);
    T[2] = n;
    T[3] = m;
    Z[5] = RT * T[3];
    m = (((za + T[2]) / 2 - D + 6) * 22) | 0;
    Z[12] = m < 0 ? 0 : m > 255 ? 255 : m;
    if (ax === undefined) {
      aim(x, y, z, d);
    } else {
      Z[6] = ax;
      Z[7] = ay!;
    }
    m = (Z[2] > Z[5] ? Z[2] : Z[5]) + 2;
    Z[8] = (Z[0] < Z[3] ? Z[0] : Z[3]) - m;
    Z[9] = (Z[1] < Z[4] ? Z[1] : Z[4]) - m;
    Z[10] = (Z[0] > Z[3] ? Z[0] : Z[3]) + m;
    Z[11] = (Z[1] > Z[4] ? Z[1] : Z[4]) + m;
  }
  // Works out which way a pipe from x, y, z going in direction d points on the screen (the same for every
  // bit of one run). Fills Z[6] and Z[7]; Z[6] is 9 when it points straight at us.
  function aim(x: number, y: number, z: number, d: number): void {
    let ux: number;
    let uy: number;
    let len: number;
    proj(x, y, z);
    ux = T[0];
    uy = T[1];
    proj(x + DI[d], y + DJ[d], z + DK[d]);
    ux = T[0] - ux;
    uy = T[1] - uy;
    len = Math.sqrt(ux * ux + uy * uy);
    Z[6] = len < 3 ? 9 : ux / len;
    Z[7] = len < 3 ? 0 : uy / len;
  }
  // The box round the two ends of Z, grown by m.
  function box(m: number): void {
    Z[8] = Math.min(Z[0], Z[3]) - m;
    Z[9] = Math.min(Z[1], Z[4]) - m;
    Z[10] = Math.max(Z[0], Z[3]) + m;
    Z[11] = Math.max(Z[1], Z[4]) + m;
  }
  // Works out a ball joint (or an elbow with a pipe coming in along direction d) at grid point i, j, k. Fills Z.
  function prepBall(
    i: number,
    j: number,
    k: number,
    big: number,
    d: number,
  ): void {
    proj(i - CI, j - CJ, k - CK);
    Z[0] = Z[3] = T[0];
    Z[1] = Z[4] = T[1];
    Z[2] = Z[5] = (big ? RB : RT) * T[3];
    Z[12] = key(T[2] - (big ? 0.5 : 0.3));
    Z[6] = 9;
    if (!big) {
      aim(i - CI, j - CJ, k - CK, d);
    }
    box(Z[2] + 2);
  }
  // A ball at x, y with radius r.
  function sphere(
    x: number,
    y: number,
    r: number,
    c: number[],
    big: number,
  ): void {
    x = (x + 0.5) | 0;
    y = (y + 0.5) | 0;
    if (r >= 3) {
      g.setColor(0).fillCircle(x, y, r + 1);
    }
    g.setColor(c[0]).fillCircle(x, y, r);
    g.setColor(c[1]).fillCircle(x - r / 8, y - r / 8, r * 0.82);
    g.setColor(c[2]).fillCircle(x - r / 3, y - r / 3, r * 0.42);
    if (big && r >= 5) {
      g.setColor(3).fillCircle(x - r * 0.4, y - r * 0.4, r * 0.16);
    }
  }
  // A rounded pipe end or elbow at x, y with radius r: a disc shaded like a pipe that points the way Z[6], Z[7]
  // say, so the bands carry on round the corner (no ball shape).
  function cap(x: number, y: number, r: number, c: number[]): void {
    let nx: number;
    let ny: number;
    let ph: number;
    let a: number;
    let q: number;
    let t: number;
    let pts: number[];
    const big = r >= 2.2;
    if (Z[6] == 9) {
      sphere(x, y, r, c, 0);
      return;
    }
    x = (x + 0.5) | 0;
    y = (y + 0.5) | 0;
    nx = -Z[7];
    ny = Z[6];
    // the light is up on the left, like on the pipes
    if (nx + ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    // the dark edge goes only round the half that points the way the pipe goes (the other half is the pipe itself)
    pts = [];
    for (q = 0; q <= 8; q++) {
      a = (3.1416 * q) / 8;
      pts.push(
        x + (r + 1) * (nx * Math.cos(a) + Z[6] * Math.sin(a)),
        y + (r + 1) * (ny * Math.cos(a) + Z[7] * Math.sin(a)),
      );
    }
    g.setColor(0).fillPoly(pts);
    g.setColor(c[big ? 0 : 1]).fillCircle(x, y, r);
    for (t = 0; t < (big ? 3 : 1); t++) {
      ph = Math.acos(big ? [-0.3, 0.2, 0.55][t] : 0.3);
      pts = [];
      for (q = 0; q <= 6; q++) {
        a = -ph + (2 * ph * q) / 6;
        pts.push(
          x + r * (nx * Math.cos(a) + Z[6] * Math.sin(a)),
          y + r * (ny * Math.cos(a) + Z[7] * Math.sin(a)),
        );
      }
      g.setColor(c[big ? t + 1 : 2]).fillPoly(pts);
    }
  }
  // Paints what Z holds, in paint c.
  function paint(c: number[]): void {
    let nx: number;
    let ny: number;
    let r: number;
    let ux: number;
    let uy: number;
    let len: number;
    let e: number;
    let z0: number;
    let z1: number;
    let z3: number;
    let z4: number;
    let ax: number;
    let ay: number;
    let bx: number;
    let by: number;
    let q: number;
    let u: number;
    let big: boolean;
    if (Z[6] == 9) {
      // pointing straight at us: all that shows is its nearer end, a round disc
      if (Z[2] > Z[5]) {
        sphere(Z[0], Z[1], Z[2], c, 0);
      } else {
        sphere(Z[3], Z[4], Z[5], c, 0);
      }
      return;
    }
    r = Math.min(Z[2], Z[5]);
    nx = -Z[7];
    ny = Z[6];
    // the light is up on the left
    if (nx + ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    // one pixel back so that neighbouring bits overlap
    ux = Z[3] - Z[0];
    uy = Z[4] - Z[1];
    len = Math.sqrt(ux * ux + uy * uy);
    if (len > 0.5) {
      Z[0] -= ux / len;
      Z[1] -= uy / len;
    }
    // Each band is painted from its start across to the lit edge, so that no gap can show between bands.
    // The lit edge of every band is the same, so it is worked out once per size; a band then only moves its shadow edge.
    z0 = Z[0];
    z1 = Z[1];
    z3 = Z[3];
    z4 = Z[4];
    big = r >= 2.2;
    e = big ? 1.2 : 1;
    ax = nx * (Z[2] + e);
    ay = ny * (Z[2] + e);
    bx = nx * (Z[5] + e);
    by = ny * (Z[5] + e);
    BP[0] = z0 - ax;
    BP[1] = z1 - ay;
    BP[2] = z3 - bx;
    BP[3] = z4 - by;
    BP[4] = z3 + bx;
    BP[5] = z4 + by;
    BP[6] = z0 + ax;
    BP[7] = z1 + ay;
    g.setColor(0).fillPoly(BP);
    ax = nx * Z[2];
    ay = ny * Z[2];
    bx = nx * Z[5];
    by = ny * Z[5];
    BP[0] = z0 - ax;
    BP[1] = z1 - ay;
    BP[2] = z3 - bx;
    BP[3] = z4 - by;
    BP[4] = z3 + bx;
    BP[5] = z4 + by;
    BP[6] = z0 + ax;
    BP[7] = z1 + ay;
    g.setColor(c[big ? 0 : 1]).fillPoly(BP);
    for (q = big ? 0 : 3; q < (big ? 3 : 4); q++) {
      u = BT[q];
      BP[0] = z0 + ax * u;
      BP[1] = z1 + ay * u;
      BP[2] = z3 + bx * u;
      BP[3] = z4 + by * u;
      g.setColor(c[big ? q + 1 : 2]).fillPoly(BP);
    }
  }
  // Paints the kept piece p again.
  function again(p: number): void {
    const n = pNode![p];
    const m = pMeta![p];
    const c = PAL[m >> 5];
    if (m & 24) {
      prepBall(n >> 8, (n >> 4) & 15, n & 15, m & 8, m & 7);
      if (m & 8) {
        sphere(Z[0], Z[1], Z[2], c, 1);
      } else {
        cap(Z[0], Z[1], Z[2], c);
      }
    } else {
      prep(
        n >> 8,
        (n >> 4) & 15,
        n & 15,
        m & 7,
        pAB![p * 2] / 32,
        pAB![p * 2 + 1] / 32,
      );
      paint(c);
    }
  }
  // Keeps what Z holds as a piece (m = kind), if there is room.
  function keep(
    i: number,
    j: number,
    k: number,
    m: number,
    fa: number,
    fb: number,
    run: number,
  ): void {
    let b: number;
    if (pn >= MAXP) {
      return;
    }
    pNode![pn] = i * 256 + j * 16 + k;
    pMeta![pn] = m;
    pAB![pn * 2] = (fa * 32 + 0.5) | 0;
    pAB![pn * 2 + 1] = (fb * 32 + 0.5) | 0;
    b = pn * 4;
    pBox![b] = E.clip(Z[8], 0, 510) >> 1;
    pBox![b + 1] = E.clip(Z[9], 0, 510) >> 1;
    pBox![b + 2] = E.clip(Z[10], 0, 510) >> 1;
    pBox![b + 3] = E.clip(Z[11], 0, 510) >> 1;
    pKey![pn] = Z[12];
    pRun![pn] = run;
    pCell![b] = 255;
    reg(pn);
    pn++;
  }
  // Lists piece p in every part of the screen its box reaches (the parts it is not listed in yet).
  function reg(p: number): void {
    const b = p * 4;
    const x0 = pBox![b] >> LS;
    const y0 = pBox![b + 1] >> LS;
    const x1 = pBox![b + 2] >> LS;
    const y1 = Math.min(pBox![b + 3] >> LS, LR - 1);
    const o = pCell!;
    let cx: number;
    let cy: number;
    for (cy = y0; cy <= y1; cy++) {
      for (cx = x0; cx <= x1; cx++) {
        if (
          o[b] == 255 ||
          cx < o[b] ||
          cx > o[b + 2] ||
          cy < o[b + 1] ||
          cy > o[b + 3]
        ) {
          if (ln >= LCAP) {
            continue;
          }
          lNext![ln] = lHead![cy * LW + cx];
          lPiece![ln] = p;
          lHead![cy * LW + cx] = ln++;
        }
      }
    }
    o[b] = x0;
    o[b + 1] = y0;
    o[b + 2] = x1;
    o[b + 3] = y1;
  }
  // Looks over the parts of the screen inside Z's box: returns 1 if something nearer than Z has been painted in
  // one of them, and notes in the screen map that something this near is painted there now.
  function note(): number {
    let cx: number;
    let cy: number;
    let ci: number;
    let near = 0;
    const kk = Z[12];
    const rows = ((Z[11] < 0 ? 0 : Z[11] > H - 1 ? H - 1 : Z[11]) / CELL) | 0;
    const cols = ((Z[10] < 0 ? 0 : Z[10] > W - 1 ? W - 1 : Z[10]) / CELL) | 0;
    const c0 = ((Z[8] < 0 ? 0 : Z[8] > W - 1 ? W - 1 : Z[8]) / CELL) | 0;
    const cm = cells!;
    for (
      cy = ((Z[9] < 0 ? 0 : Z[9] > H - 1 ? H - 1 : Z[9]) / CELL) | 0;
      cy <= rows;
      cy++
    ) {
      for (cx = c0; cx <= cols; cx++) {
        ci = cy * CW + cx;
        if (cm[ci] < kk) {
          near = 1;
        } else if (cm[ci] > kk) {
          cm[ci] = kk;
        }
      }
    }
    return near;
  }
  // Paints what Z holds in paint c (a pipe bit, or a ball when ball is 1 = big or 2 = small), putting it
  // behind everything kept that is nearer and overlaps it (the run and the run before are left out).
  // Z is spoilt afterwards.
  function put(c: number[], ball: number, run: number, prev: number): void {
    const x0 = E.clip(Z[8], 0, W - 1);
    const y0 = E.clip(Z[9], 0, H - 1);
    const x1 = E.clip(Z[10], 0, W - 1);
    const y1 = E.clip(Z[11], 0, H - 1);
    const kk = Z[12];
    if (y0 < dy0) {
      dy0 = y0;
    }
    if (y1 > dy1) {
      dy1 = y1;
    }
    const cs = cand!;
    let nc = 0;
    let p: number;
    let n: number;
    let b: number;
    let e: number;
    let cx: number;
    let cy: number;
    // the boxes are kept in 2 pixels
    const bx0 = x0 >> 1;
    const by0 = y0 >> 1;
    const bx1 = x1 >> 1;
    const by1 = y1 >> 1;
    if (note()) {
      sid = (sid + 1) & 255;
      if (!sid) {
        stamp!.fill(0);
        sid = 1;
      }
      for (cy = by0 >> LS; cy <= by1 >> LS; cy++) {
        for (cx = bx0 >> LS; cx <= bx1 >> LS; cx++) {
          for (e = lHead![cy * LW + cx]; e >= 0; e = lNext![e]) {
            p = lPiece![e];
            if (stamp![p] != sid) {
              stamp![p] = sid;
              if (pKey![p] < kk && pRun![p] != run) {
                b = p * 4;
                if (
                  pBox![b] <= bx1 &&
                  pBox![b + 2] >= bx0 &&
                  pBox![b + 1] <= by1 &&
                  pBox![b + 3] >= by0 &&
                  nc < 64
                ) {
                  // keep the list ordered far to near (pieces of one depth in the order they were kept)
                  n = nc++;
                  while (
                    n > 0 &&
                    (pKey![cs[n - 1]] < pKey![p] ||
                      (pKey![cs[n - 1]] == pKey![p] && cs[n - 1] > p))
                  ) {
                    cs[n] = cs[n - 1];
                    n--;
                  }
                  cs[n] = p;
                }
              }
            }
          }
        }
      }
    }
    if (nc) {
      g.setClipRect(x0, y0, x1, y1);
    }
    if (ball == 1) {
      sphere(Z[0], Z[1], Z[2], c, 1);
    } else if (ball) {
      cap(Z[0], Z[1], Z[2], c);
    } else {
      paint(c);
    }
    if (nc) {
      for (n = 0; n < nc; n++) {
        again(cs[n]);
      }
      g.setClipRect(0, 0, W - 1, H - 1);
    }
  }
  // Picks the way pipe p goes on from grid point i, j, k (the first run: any way, later runs: a turn)
  // and how far (2 to 6 steps, as far as it is free). Returns 0 if there is no way.
  function startRun(
    p: PipCoIdlePipesPipe,
    i: number,
    j: number,
    k: number,
  ): number {
    const ways: number[] = [];
    let d: number;
    let s: number;
    let b: number;
    let len = 0;
    for (d = 0; d < 6; d++) {
      if (
        (p.d < 0 || d >> 1 != p.d >> 1) &&
        free(i + DI[d], j + DJ[d], k + DK[d])
      ) {
        ways.push(d);
      }
    }
    if (!ways.length) {
      return 0;
    }
    d = ways[rnd(ways.length)];
    for (s = 1; s <= 6; s++) {
      if (!free(i + DI[d] * s, j + DJ[d] * s, k + DK[d] * s)) {
        break;
      }
      len = s;
    }
    len = Math.min(len, 2 + rnd(5));
    // the whole run has one paint, by how far away its middle is
    proj(
      i - CI + (DI[d] * len) / 2,
      j - CJ + (DJ[d] * len) / 2,
      k - CK + (DK[d] * len) / 2,
    );
    p.c = tone(key(T[2]));
    for (s = 1; s <= len; s++) {
      b = ((k + DK[d] * s) * NY + j + DJ[d] * s) * NX + i + DI[d] * s;
      occupied![b >> 3] |= 1 << (b & 7);
    }
    p.i = i;
    p.j = j;
    p.k = k;
    p.d = d;
    p.L = len;
    p.n--;
    p.pr = p.r;
    p.r = ++runs & 255 || 1;
    p.ka = p.kb;
    p.kb = balls && (p.n < 1 || !rnd(3)) ? 1 : 2; // with balls: the last run ends in a ball and a joint is a ball one time in three; else every joint is a plain elbow
    p.a = p.ka == 1 ? OFF : 0;
    p.b = p.kb == 1 ? OFF : 0;
    p.u = p.a;
    p.cu = -1;
    p.s = -1;
    aim(i - CI, j - CJ, k - CK, d);
    p.ax = Z[6];
    p.ay = Z[7];
    return 1;
  }
  // Starts pipe p on a free grid point with a ball (or a rounded end). Returns 0 if it found none (the picture is full).
  function start(p: PipCoIdlePipesPipe): number {
    let tries: number;
    let i: number;
    let j: number;
    let k: number;
    let b: number;
    for (tries = 0; tries < 40; tries++) {
      i = rnd(NX);
      j = rnd(NY);
      k = rnd(NZ);
      if (free(i, j, k)) {
        p.d = -1;
        p.n = 12 + rnd(10); // a long pipe: many turns before it ends
        p.kb = balls ? 1 : 2;
        p.r = 0;
        if (startRun(p, i, j, k)) {
          b = (k * NY + j) * NX + i;
          occupied![b >> 3] |= 1 << (b & 7);
          // a rounded start faces away from the pipe (direction p.d ^ 1)
          prepBall(i, j, k, balls, p.d ^ 1);
          keep(i, j, k, (balls ? 8 : 16 + (p.d ^ 1)) + p.c * 32, 0, 0, p.r);
          put(PAL[p.c], balls ? 1 : 2, p.r, p.pr);
          return 1;
        }
      }
    }
    p.d = -1;
    return 0;
  }
  // Grows pipe p by a bit.
  function grow(p: PipCoIdlePipesPipe, step: number): void {
    const hi = p.L - p.b;
    const from = p.u;
    const n = (from + 0.001) | 0; // the grid step it is in
    // a bit never crosses from one grid step into the next
    const to = Math.min(from + step, n + 1, hi);
    const ni = p.i + DI[p.d] * n;
    const nj = p.j + DJ[p.d] * n;
    const nk = p.k + DK[p.d] * n;
    let b: number;
    let base: number;
    let kind: number;
    prep(p.i, p.j, p.k, p.d, from, to, p.ax, p.ay);
    // a run across (x or y) stays at one depth, so all of it is one kept piece; a run in depth is one piece for each grid step
    base = p.d >= 4 ? n : 0;
    if (p.cu != n && (p.d >= 4 || !n)) {
      // a new piece, which grows with the pipe
      p.cu = n;
      b = pn;
      keep(
        p.i + DI[p.d] * base,
        p.j + DJ[p.d] * base,
        p.k + DK[p.d] * base,
        p.d + p.c * 32,
        from - base,
        to - base,
        p.r,
      );
      p.s = pn > b ? b : -1;
    } else if (p.s >= 0) {
      p.cu = n;
      pAB![p.s * 2 + 1] = ((to - base) * 32 + 0.5) | 0;
      b = p.s * 4;
      pBox![b] = Math.min(pBox![b], E.clip(Z[8], 0, 510) >> 1);
      pBox![b + 1] = Math.min(pBox![b + 1], E.clip(Z[9], 0, 510) >> 1);
      pBox![b + 2] = Math.max(pBox![b + 2], E.clip(Z[10], 0, 510) >> 1);
      pBox![b + 3] = Math.max(pBox![b + 3], E.clip(Z[11], 0, 510) >> 1);
      pKey![p.s] = Z[12];
      reg(p.s);
    }
    p.u = to;
    grown += to - from;
    put(PAL[p.c], 0, p.r, p.pr);
    if (to >= hi) {
      // arrived at the end of the run: a joint there (or the pipe's end ball), then turn
      p.i += DI[p.d] * p.L;
      p.j += DJ[p.d] * p.L;
      p.k += DK[p.d] * p.L;
      kind = p.kb;
      prepBall(p.i, p.j, p.k, kind == 1 ? 1 : 0, p.d);
      keep(p.i, p.j, p.k, (kind == 1 ? 8 : 16 + p.d) + p.c * 32, 0, 0, p.r);
      put(PAL[p.c], kind, p.r, p.pr);
      if (!(p.n > 0 && grown < LIMIT && startRun(p, p.i, p.j, p.k))) {
        p.d = -1;
        p.n = 0;
      }
    }
  }
  // Wipes the screen and every pipe and starts again.
  function restart(): void {
    let n: number;
    view();
    occupied!.fill(0);
    cells!.fill(255);
    g.setColor(0).fillRect(0, 0, W - 1, H - 1);
    pn = 0;
    ln = 0;
    lHead!.fill(-1);
    stamp!.fill(0);
    sid = 0;
    runs = 0;
    grown = 0;
    hold = 0;
    for (n = 0; n < PIPES; n++) {
      if (!pipes![n]) {
        pipes![n] = {
          i: 0,
          j: 0,
          k: 0,
          d: -1,
          L: 0,
          u: 0,
          n: 0,
          a: 0,
          b: 0,
          ka: 1,
          kb: 1,
          c: 0,
          r: 0,
          pr: 0,
          cu: -1,
          s: -1,
          ax: 0,
          ay: 0,
        };
      }
      pipes![n].d = -1;
      start(pipes![n]);
    }
  }
  // One frame: every pipe grows a little.
  function frame(): void {
    'ram';
    let n: number;
    let p: PipCoIdlePipesPipe;
    let active = 0;
    const now = getTime();
    // a slow device grows each bit longer, so the pipes keep their speed
    const step = last ? E.clip((now - last) * SPEED, GROW, 1) : GROW;
    last = now;
    if (hold) {
      if (now >= hold) {
        restart();
        flip(1);
      }
      return;
    }
    for (n = 0; n < PIPES; n++) {
      p = pipes![n];
      if (p.d < 0 && grown < LIMIT) {
        start(p);
      }
      if (p.d >= 0) {
        active = 1;
        grow(p, step);
      }
    }
    if (!active) {
      hold = now + 3.3; // nothing can grow any more: pause, then wipe
    }
    flip();
  }
  function stopPipes(): void {
    if (timer) {
      clearInterval(timer);
      timer = undefined;
    }
    occupied = undefined;
    pipes = undefined;
    pNode = undefined;
    pMeta = undefined;
    pAB = undefined;
    pBox = undefined;
    pKey = undefined;
    pRun = undefined;
    cells = undefined;
    cand = undefined;
    lHead = undefined;
    lNext = undefined;
    lPiece = undefined;
    pCell = undefined;
    stamp = undefined;
  }
  alloc();
  g.setColor(0).fillRect(0, 0, W - 1, H - 1);
  restart();
  flip(1);
  timer = setInterval(frame, 83);
  function stopRenderer(): void {
    stopPipes();
    h.reset().setClipRect(0, 0, 479, 319);
    process.memory(true);
    E.defrag();
  }
  return { stop: stopRenderer };
});
