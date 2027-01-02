/*
 * ZNAT: the screen blit of the compiled-C builds of Zion Trail (Pip-Boy 3000 Mk V and 3000a: both an STM32F407VE, Cortex-M4 at 168 MHz).
 * It does what Pip.blitImage (Mk V) and the OS's h.flip (3000a) do: it sends the game's picture to the LCD, but through a colour table of its own.
 *
 * Built to a raw position-independent Cortex-M4 binary (ZNAT.BIN) the way PipStream builds PIPDEC.BIN, and run with
 *   E.nativeCall(1, 'int(int,int,int)', fs.readFileSync('.../ZNAT.BIN'))
 * One entry point, first in .text, no globals, no libc, no tables in .rodata. Build: `npm run build` (clang, ld.lld, llvm-objcopy), with the flag asked for below. -DHOST: LCD writes become host_cmd / host_dat calls.
 *
 *   int zn(int op, int tbl, int unused)     tbl: the address of an int32 P[16] (E.getAddressOf(Int32Array(16), true))
 *   op 0  returns 0x5A4E4154 ("ZNAT"): the call works
 *   op 1  a picture of 2 or 4 bits a pixel to the LCD:
 *         P[0] the first byte, P[1] w (a multiple of 8 / bpp), P[2] h, P[3] x, P[4] y on the LCD, P[5] bytes from one row of the picture to the next,
 *         P[6] bits a pixel (2 or 4), P[7] the colour table: u16 RGB565, 2 rows of (P[10] + 1, or 1 << bpp) colours for each band of P[8] picture rows (the even row, the odd row of the LCD),
 *         P[9] 0: the first pixel of a byte is in the high bits (msb), 1: in the low bits, P[10] the colours used less one (3: only the lowest two bits of a pixel count, so a table of 4 colours
 *         does for a 4 bit picture; 0: all of them).  Returns the cycles it took, or -1 if the call is wrong.
 *   op 3  (only when built with -DCELL) a number (an FNV hash, as an int; -1 if the table is wrong) of the picture and of the table of op 2: it is the same while neither changed
 *   op 2  (only when built with -DCELL: the Cell build; returns 1, or -1 if the table is wrong) the whole LCD, 480 x 320 (outside the picture in the colour of level 0 of the table of op 1, the game's background, so no stripe of another colour is left at the edges), with the picture of op 1
 *         (2 or 4 bits a pixel, only the lowest two bits of a pixel count) inside it, and a colour set for each place of the picture instead of one table:
 *         the places are small cells of a scene and the opaque parts of sprites; the rest of the picture (the text, the frames) uses the table of op 1 (P[7]: 2 rows of 4 colours). Everything is relative to the
 *         address of P (the firmware moves buffers), which is 2768 bytes long:
 *         P[11] the number of sprites (at most 12), P[12] P[13] the scene's x and y on the picture (the game's own pixels), P[14] its height (0: no scene), P[15] the bytes of the whole table (2768), P[8] the number of holes (0 to 4)
 *         byte 80:  the scene's 32 colour sets (4 u16 RGB565 each, one for each level), ids 1 to 32; the odd rows of the screen are 25/32 of the even colours
 *         byte 336: the scene's cells, 10 bytes a row of 16 rows (34 px each), each the number (0 to 31) of its colour set
 *                   (a scene 94 rows high is a talking head: its cells are 4 across of 22 px, 8 rows high, so 4 bytes a row of 8 rows)
 *         byte 476: the sprites, 12 bytes each: x, y (int16), height, width (uint16), the place of its record in the pool (uint16, bytes from byte 652), the length of the record (uint16); the first one drawn is the first
 *         byte 620: the holes, P[8] of them (at most 4), 8 bytes each: x0, y0, x1, y1 (int16, both ends inside): a part of the picture that is drawn over the scene and the sprites
 *                   (a box with text on it) and so has no colour of the picture's own: it uses the table of op 1 (P[7])
 *         byte 652: the pool of the sprites' records (2116 bytes, as many as fit, each as long as it needs): [255][n: the number of colour sets, 1 to 10][the length of the record, u16 (the game reads it; this code takes the length from the sprite)][n x 4 u16: the colours of the levels of each set]
 *                   [the cells: a map of 8 x 8 pixel cells, (width + 7) / 8 across, (height + 7) / 8 down, a nibble each (the low nibble of a byte first): 0 = the scene shows through there, 1 to n = that colour set]
 *                   [the outline: for each row of the sprite x0 and x1: only the pixels from x0 up to (not with) x1 of that row belong to the sprite, the others show the scene (the width is 255 at most). A byte a row: the step
 *                   of x0 and of x1 from the row above (both start at 0), each plus 7 in a nibble (x0 in the high one), or the byte 255 and the two bytes x0 and x1 themselves]
 *         a later sprite is over an earlier one, the sprites over the scene, the holes over all of them.
 *   The LCD is written the way PipStream does it (FSMC: command 0x60000000, data 0x60020000: a window 0x2A, 0x2B, then 0x2C and the pixels).
 *
 * Credit: the way the native code is loaded and called follows PipStream (https://github.com/AidansLab/PipStreamApp) by Aidan Lee-Calamera (@AidansLab, https://github.com/AidansLab).
 * Writing straight to the LCD this way is his method too (PipStream, PIPDEC.c; Atomic GB and GBC use it as well). This file never touches the LCD timing register and never writes flash.
 *
 * The game needs op 2 (the Cell build), and the binary that was run on a device was built with -Oz, so the
 * repository build compiles this file with both:
 *   pipboy-build: -Oz -DCELL
 */
typedef unsigned int u32;
typedef unsigned short u16;
typedef unsigned char u8;

#ifdef HOST
void host_cmd(u16 v);
void host_dat(u16 v);
#define CMDW(v) host_cmd(v)
#define DATW(v) host_dat(v)
#define CYC() 0u
#define CYCON()
#else
#define CMDW(v) (*(volatile u16 *)0x60000000 = (v))
#define DATW(v) (*(volatile u16 *)0x60020000 = (v))
#define CYC() (*(volatile u32 *)0xE0001004u)
#define CYCON() do { *(volatile u32 *)0xE000EDFCu |= (1u << 24); *(volatile u32 *)0xE0001000u |= 1u; } while (0)
#endif

#define PTR(t, a) ((t *)(unsigned long)(u32)(a))

#ifdef CELL
#define CL_ST 80
#define CL_CELLS 336
#define CL_SPR 476
#define CL_HOLE 620
#define CL_POOL 652
#define CL_END 2768
/* the hybrid (true colour pictures under the text): the number of layers, the bands that the game says changed, the layers (32 bytes each), the hash of each of the 20 bands of 16 rows of the LCD,
 * the state of the scheduler of op 10 (16 u32) and the record that op 7 takes (4 u32) */
#define CL_TCN 2768
#define CL_TCD 2772
#define CL_LAY 2776
#define CL_NLAY 12
#define CL_LSZ 32
#define CL_BH (CL_LAY + CL_NLAY * CL_LSZ)
#define CL_SCH (CL_BH + 80)
#define CL_STG (CL_SCH + 64)
#define CL_END2 (CL_STG + 24)   /* the staging record: 4 u32 and the 8 bytes of the picture's header (at CL_STG + 16) */
#define CL_OPT CL_END2          /* the options (u32, only in a table of CL_OPT + 4 bytes or more): bit 0 = the screen is not blanked while a big new scene is written */
#define CL_END3 (CL_OPT + 4)
#define CL_CHUNK 192      /* the most bytes of a layer that the game reads at once (one row at least) */
/* the scheduler: pending bands, the band and the row being written, the phase (0 none, 1 reading, 2 to plan), the layer asked for and the place and length of what it asked for, the answer (the address of the string
 * the game read), the layers still to read for the strip, the end of the strip, the hybrid is on, the layers that the last picture had, and (the new scene: SBL, SCG, SLM, SLC) the bands to write without the pictures first, the flag, the bands that the pictures touch, the bands where the LCD shows pictures.
 * Phase 3 (a new scene): every band that is pending is written first without the pictures (the text, the frames and the boxes at once, black where a picture goes), the bands without a picture are then done, and only then the pictures are read
 * and written band by band: the old text, head and boxes are gone at once and the new scene fills a black place, instead of the top of the new scene over the lower part of the old screen. A band where the LCD shows a picture
 * is not made black: the old scene stays there until the new one is written over it from the top. */
#define SPM 0
#define SCB 1
#define SCR 2
#define SPH 3
#define SRK 4
#define SRP 5
#define SRL 6
#define SRS 7
#define STM 8
#define SOLD 9
#define SND 10
#define SCE 11
#define SBL 12   /* the bands that a new scene still has to be written without its pictures (phase 3) */
#define SCG 13   /* a new picture has its first layer (the scene) changed: its bands are written black first */
#define SLM 14   /* the bands that the layers of the picture touch */
#define SLC 15   /* the bands where the LCD shows pictures (written with them): an old scene stays there until the new one is written over it, no black first */
/* The blank screen (a big new scene): the display is switched off (command 0x28, the backlight stays on) when the first bands of the new scene are written, and on again (0x29) as soon as the last band is written, so the
 * new screen appears at once and nothing of its writing is seen. It is kept in the top bits of S[SLC] (the bands are in the 20 low bits): HID = the display is off, DCN = the count of the reads asked for since the last strip
 * was written (a read that never comes, the card not answering: after BLK_TRY of them the display is switched on anyway). Every other way the LCD is written (ops 2 and 6, the end of the hybrid, op 11 from the game's
 * exit) switches it on first or at its end. */
#define HID 0x80000000u
#define DCN 0x7F000000u
#define DC1 0x01000000u
#define BAND20 0xFFFFFu
#define BLK_MIN 16000   /* the least bytes of pictures that make a new scene big enough to blank the screen for */
#define BLK_TRY 40
#define CL_NSPR 12
#define CL_NHOLE 4
/* an RGB565 colour at 25/32 of its brightness (the odd rows of the screen) */
static u32 dim(u32 c) {
  u32 x = (c | (c << 16)) & 0x07E0F81Fu;
  x = (x * 25u) >> 5;
  x &= 0x07E0F81Fu;
  return (x | (x >> 16)) & 0xFFFFu;
}
static void fill(u8 *own, int w, int a, int b, int id, const int *hs, const int *he, int nm) {   /* own[a..b) = id, except where a hole of a sprite (hs[m]..he[m]) is */
  int m;
  if (a < 0) a = 0;
  if (b > w) b = w;
  for (; a < b; a++) {
    for (m = 0; m < nm; m++) if (a >= hs[m] && a < he[m]) break;
    if (m == nm) own[a] = (u8)id;
  }
}
#endif

#ifdef CELL
/* the window of the LCD that the rows ra to rb (not with) of the whole screen fill: all 480 columns */
static void win(int ra, int rb) {
  CMDW(0x2A);
  DATW(0); DATW(0); DATW(1); DATW(0xDF);
  CMDW(0x2B);
  DATW((u16)(ra >> 8)); DATW((u16)(ra & 255)); DATW((u16)((rb - 1) >> 8)); DATW((u16)((rb - 1) & 255));
  CMDW(0x2C);
}
/* the rows ra to rb of the LCD (op 2: all 320; op 6: a few of them, tc: with the true colour layers of the table), 1 or -1 if the table is wrong (then nothing is written) */
static int render(const int *P, int tbl, int ra, int rb, int tc) {
  const u8 *src = PTR(const u8, P[0]);
  const u8 *B = PTR(const u8, tbl);
  const u16 *UI = PTR(const u16, P[7]);
  const u16 *ST = (const u16 *)(B + CL_ST);
  const u8 *rec[CL_NSPR], *sptr[CL_NSPR];
  int sx0[CL_NSPR], sx1[CL_NSPR], srow[CL_NSPR], hs[8], he[8];
  int w = P[1], h = P[2], x = P[3], y = P[4], stride = P[5], bpp = P[6], lsb = P[9], mask = P[10] ? P[10] : 3;
  int nsp = P[11], scx = P[12], scy = P[13], sch = P[14], nh = P[8], per = 8 / bpp, r, i, k, j, cw = 34, nc = 10, rs = 4;
  u8 own[400];
  u16 tcc[400];
  int nl = 0, q2;
  if (w < 4 || w > 400 || h < 1 || x < 0 || y < 0 || x + w > 480 || y + h > 320 || (bpp != 2 && bpp != 4) || nsp < 0 || nsp > CL_NSPR || nh < 0 || nh > CL_NHOLE || P[15] < CL_END || mask != 3 || sch < 0 || sch > 224 || ra < 0 || rb > 320 || ra >= rb) return -1;
  if (tc) { nl = *(const int *)(B + CL_TCN); if (P[15] < CL_END2 || nl < 0 || nl > CL_NLAY) return -1; }
  if (sch == 94) { cw = 22; nc = 4; rs = 3; }
  for (k = 0; k < nsp; k++) {      /* a sprite whose record is not all in the pool is left out (the scene shows there); its outline is read only up to the end of the record */
    const short *sp = (const short *)(B + CL_SPR + k * 12);
    int hh = (u16)sp[2], ww = (u16)sp[3], off = (u16)sp[4], len = (u16)sp[5], n;
    const u8 *q = B + CL_POOL + off;
    rec[k] = 0;
    if (len < 5 || len > CL_END - CL_POOL - off) continue;
    n = q[1];
    if (q[0] != 255 || n < 1 || n > 10 || ww < 1 || ww > 255 || hh < 1 || hh > 255) continue;
    sptr[k] = q + 4 + n * 8 + ((((ww + 7) >> 3) * ((hh + 7) >> 3) + 1) >> 1);
    if (sptr[k] >= q + len || sptr[k][0] > 8) continue;
    sptr[k] += 1 + 4 * sptr[k][0];      /* the holes (rectangles inside the outline where the scene shows through) come before the outline: [count][row0 row1 x0 x1] ... */
    if (sptr[k] > q + len) continue;
    rec[k] = q;
    sx0[k] = sx1[k] = 0; srow[k] = -1;
  }
  win(ra, rb);
  for (r = ra; r < rb; r++) {
    const u8 *s;
    int odd = r & 1, pr = r - y;
    u16 bg = UI[odd << 2];
    if (pr < 0 || pr >= h) { for (i = 0; i < 480; i++) DATW(bg); continue; }
    s = src + pr * stride;
    for (i = 0; i < x; i++) DATW(bg);
    for (i = 0; i < w; i++) own[i] = 0;
    if (sch > 0 && pr >= scy && pr < scy + sch) {
      const u8 *cl = B + CL_CELLS + ((pr - scy) >> rs) * nc;
      for (j = 0; j < nc; j++) fill(own, w, scx + j * cw, scx + j * cw + cw, 1 + (cl[j] & 31), 0, 0, 0);
    }
    for (k = 0; k < nsp; k++) {
      const short *sp = (const short *)(B + CL_SPR + k * 12);
      int sy = sp[1], hh = (u16)sp[2], cols = ((u16)sp[3] + 7) >> 3;
      const u8 *q = rec[k];
      if (q && pr >= sy && pr < sy + hh) {
        int n = q[1], rr = pr - sy, cr = (rr >> 3) * cols, a0, a1, nm = 0;
        const u8 *mp = q + 4 + n * 8, *e = mp + ((cols * ((hh + 7) >> 3) + 1) >> 1);
        for (j = *e++; j > 0; j--, e += 4) if (rr >= e[0] && rr < e[1]) { hs[nm] = sp[0] + e[2]; he[nm++] = sp[0] + e[3]; }
        while (srow[k] < rr && sptr[k] < q + (u16)sp[5]) {       /* the outline, a row at a time (the first row of a sprite that starts above the picture is found by going down from its top) */
          u32 b = *sptr[k]++;
          if (b == 255) { sx0[k] = sptr[k][0]; sx1[k] = sptr[k][1]; sptr[k] += 2; }
          else { sx0[k] += (int)(b >> 4) - 7; sx1[k] += (int)(b & 15) - 7; }
          srow[k]++;
        }
        a0 = sx0[k]; a1 = sx1[k];
        if (a0 < 0) a0 = 0;
        if (a1 > cols * 8) a1 = cols * 8;
        for (j = a0 >> 3; j < cols && j * 8 < a1; j++) {
          int p = cr + j, id = (mp[p >> 1] >> ((p & 1) * 4)) & 15, b0 = j * 8, b1 = b0 + 8;
          if (b0 < a0) b0 = a0;
          if (b1 > a1) b1 = a1;
          if (id && id <= n) fill(own, w, sp[0] + b0, sp[0] + b1, 33 + k * 16 + id, hs, he, nm);
        }
      }
    }
    for (k = 0; k < nh; k++) {
      const short *hp = (const short *)(B + CL_HOLE + k * 8);
      if (pr >= hp[1] && pr <= hp[3]) fill(own, w, hp[0], hp[2] + 1, 255, 0, 0, 0);
    }
    if (nl) {      /* the true colour pictures (layers, the first at the bottom): a pixel of the picture that is level 0 and no hole, sprite or scene has is the colour of the last layer that has one */
      for (i = 0; i < w; i++) tcc[i] = 0;
      for (q2 = 0; q2 < nl; q2++) {
        const u8 *L = B + CL_LAY + q2 * CL_LSZ, *ls = PTR(const u8, *(const u32 *)(L + 16));
        const u16 *pal = PTR(const u16, *(const u32 *)(L + 12));
        int lx = ((const short *)L)[0], ly = ((const short *)L)[1], lw = ((const u16 *)L)[2], lh = ((const u16 *)L)[3], tr = ((const short *)L)[4], bk = ((const short *)L)[5];
        int l0 = ((const short *)L)[10], l1 = ((const short *)L)[11], lr = pr - ly;
        if (lr < 0 || lr >= lh || lr < l0 || lr >= l1 || lw < 1 || !pal || !ls) continue;
        ls += (lr - l0) * lw;
        for (j = 0; j < lw; j++) {
          int xx = lx + j, p = ls[j];
          u32 c;
          if (xx < 0 || xx >= w || p == tr) continue;
          if (p == bk) c = bg;
          else { c = pal[p]; if (odd) c = dim(c); if (!c) c = bg; }
          tcc[xx] = (u16)c;
        }
      }
    }
    for (i = 0; i < w; i += per) {
      u32 b = *s++;
      for (k = 0; k < per; k++) {
        u32 v = (b >> (lsb ? k * bpp : 8 - bpp * (k + 1))) & 3u, id = own[i + k], c;
        if (id == 255) c = UI[(odd << 2) + v];
        else if (id) { c = (id <= 32 ? ST + ((id - 1) << 2) : (const u16 *)(rec[(id - 33) >> 4] + 4 + (((id - 33) & 15) - 1) * 8))[v]; if (odd) c = dim(c); if (!c) c = bg; }   /* a colour of 0 is the background of the game (the OS's own) */
        else if (nl && !v && tcc[i + k]) c = tcc[i + k];
        else c = UI[(odd << 2) + v];
        DATW((u16)c);
      }
    }
    for (i = x + w; i < 480; i++) DATW(bg);
  }
  return 1;
}
#endif

#ifdef CELL
/* the bands of 16 rows of the LCD that changed since the last call (bit b for rows 16 * b to 16 * b + 15), and the ones the game said changed (CL_TCD): a hash of the picture rows of the band, of the holes that touch it
 * and of what else is in the table; -1 if the table is wrong */
static int bandmask(const int *P, int tbl) {
  u8 *Bw = PTR(u8, tbl);
  const u8 *src = PTR(const u8, P[0]);
  u32 *BH = (u32 *)(Bw + CL_BH), th = 2166136261u, mk = 0;
  int w = P[1], h = P[2], y = P[4], stride = P[5], bpp = P[6], n = (w * bpp) >> 3, nsp = P[11], sch = P[14], nh = P[8], b, i, k, r;
  if (w < 4 || w > 400 || h < 1 || h > 320 || y < 0 || (bpp != 2 && bpp != 4) || stride < n || P[15] < CL_END2 || nsp < 0 || nsp > CL_NSPR || nh < 0 || nh > CL_NHOLE) return -1;
  for (i = 0; i < 80; i++) th = (th ^ Bw[i]) * 16777619u;
  if (sch > 0) for (i = 80; i < 476; i++) th = (th ^ Bw[i]) * 16777619u;
  if (nsp > 0) { for (i = 476; i < 476 + 12 * nsp; i++) th = (th ^ Bw[i]) * 16777619u; for (i = 652; i < CL_END; i++) th = (th ^ Bw[i]) * 16777619u; }
  for (b = 0; b < 20; b++) {
    int pa = b * 16 - y, pb = pa + 16;
    u32 c = th;
    for (k = 0; k < nh; k++) {
      const short *hp = (const short *)(Bw + CL_HOLE + k * 8);
      if (hp[3] >= pa && hp[1] < pb) for (i = 0; i < 8; i++) c = (c ^ Bw[CL_HOLE + k * 8 + i]) * 16777619u;
    }
    if (pa < 0) pa = 0;
    if (pb > h) pb = h;
    for (r = pa; r < pb; r++) { const u8 *s = src + r * stride; for (i = 0; i < n; i++) c = (c ^ s[i]) * 16777619u; }
    if (c != BH[b]) { BH[b] = c; mk |= 1u << b; }
  }
  { int *D = (int *)(Bw + CL_TCD); mk |= (u32)*D; *D = 0; }
  return (int)(mk & 0xFFFFFu);
}
/* the bands (bit b for the rows 16 * b to 16 * b + 15) that rows a to a + n of the LCD are in */
static u32 bnd(int a, int n) {
  int b = a + n;
  if (a < 0) a = 0;
  if (b > 320) b = 320;
  return b > a ? (u32)((1u << (((b - 1) >> 4) + 1)) - (1u << (a >> 4))) : 0;
}
#define LREC(B, k) ((B) + CL_LAY + (k) * CL_LSZ)
#define LS(L, o) (((short *)(L))[(o) >> 1])
#define LU(L, o) (((u16 *)(L))[(o) >> 1])
#define LW32(L, o) (*(u32 *)((L) + (o)))
/* op 7: a new layer (the last one, over the others) from the record at CL_STG: x and y (int16 each, in one u32), the address of the picture's palette, the place of its pixels in the file, and (at CL_STG + 16) the 8 bytes
 * of its header (w and h u16, see through + 1, black + 1, the number of colours u16); the layer's number, or -1. A layer that is the same as the one that the last picture had in that place stays as it is (what is in the LCD of it is not written again). */
static int lay_add(const int *P, int tbl) {
  u8 *B = PTR(u8, tbl), *L;
  int *nlp = (int *)(B + CL_TCN), k = *nlp, w, h, top = P[4];
  u32 *S = (u32 *)(B + CL_SCH);
  const u32 *G = (const u32 *)(B + CL_STG);
  const u8 *hd = B + CL_STG + 16;
  int x = (short)(G[0] & 0xFFFF), y = (short)(G[0] >> 16);
  if (k < 0 || k >= CL_NLAY || !G[1] || P[15] < CL_END2) return -1;
  w = hd[0] | hd[1] << 8;
  h = hd[2] | hd[3] << 8;
  if (w < 1 || w > 400 || h < 1 || h > 320) return -1;
  L = LREC(B, k);
  if (!(k < (int)S[SOLD] && LU(L, 4) == w && LU(L, 6) == h && LS(L, 0) == x && LS(L, 2) == y && LW32(L, 24) == G[2])) {
    if (k < (int)S[SOLD] && LU(L, 4)) S[SPM] |= bnd(top + LS(L, 2), LU(L, 6));
    S[SPM] |= bnd(top + y, h);
    if (!k) S[SCG] = 1;
    LS(L, 0) = x; LS(L, 2) = y; LU(L, 4) = w; LU(L, 6) = h; LS(L, 8) = hd[4] - 1; LS(L, 10) = hd[5] - 1;
    LW32(L, 16) = 0; LS(L, 20) = 0; LS(L, 22) = 0; LW32(L, 24) = G[2];
    S[SPH] = 0;
  }
  LW32(L, 12) = G[1];
  *nlp = k + 1;
  if (!S[STM]) { S[STM] = 1; S[SPM] = 0xFFFFFu; S[SPH] = 0; }
  return k;
}
static void lit(u32 *S) {      /* the display on again, if the scheduler had it off */
  if (S[SLC] & HID) { S[SLC] &= BAND20; CMDW(0x29); }
}
/* op 10: one step of the work of putting the layers on the LCD. unused: 1 for the first call of a tick (what the game read before is gone), else 0. It returns
 *   > 0  the game has to read: bits 0 to 11 the number of bytes, bits 12 and up the layer; from the place in the file at CL_SCH + 20; it puts the string in the layer's slot and gives its address at CL_SCH + 28, then calls again
 *   -2   a strip of rows is written, call again if there is time
 *   0    nothing to write
 *   -1   there are no layers now: the whole LCD was written without them (the hybrid is over)
 *   -3   the table is wrong */
static int tick1(const int *P, int tbl, int first) {
  u8 *B = PTR(u8, tbl);
  int *nlp = (int *)(B + CL_TCN), nl, j, k, top = P[4], chk = first;
  u32 *S = (u32 *)(B + CL_SCH);
  if (P[15] < CL_END2) return -3;
  if (first) { for (k = 0; k < CL_NLAY; k++) LW32(LREC(B, k), 16) = 0; if (S[SPH] == 1) S[SPH] = 2; S[SRS] = 0; }
  else if (S[SPH] == 1 && S[SRS] && S[SRK] < CL_NLAY) { LW32(LREC(B, S[SRK]), 16) = S[SRS]; S[SND] &= ~(1u << S[SRK]); }
  S[SRS] = 0;
  if (S[SOLD]) {      /* layers that the last picture had and this one has not: their bands are written again */
    for (j = *nlp; j < (int)S[SOLD] && j < CL_NLAY; j++) {
      u8 *L = LREC(B, j);
      if (LU(L, 4)) { S[SPM] |= bnd(top + LS(L, 2), LU(L, 6)); for (k = 0; k < CL_LSZ; k++) L[k] = 0; }
    }
    S[SOLD] = 0;
  }
  nl = *nlp;
  if (nl < 0 || nl > CL_NLAY) return -3;
  if (!nl) {
    if (!S[STM]) return 0;
    S[STM] = 0; S[SPM] = 0; S[SPH] = 0; S[SCG] = 0;
    j = render(P, tbl, 0, 320, 0);
    lit(S);
    S[SLC] = 0;
    return j < 0 ? -3 : -1;
  }
  for (;;) {
    int be;
    if (S[SPH] == 0) {      /* the next band to write: the one with the lowest number of those that changed */
      if (chk || !S[SPM]) { j = bandmask(P, tbl); if (j < 0) return -3; S[SPM] |= (u32)j; }
      chk = 0;
      if (!S[SPM]) { S[SCG] = 0; return 0; }
      if (S[SCG]) {      /* a new scene: first everything that is pending without the pictures (see phase 3) */
        u32 lm = 0;
        int tot = 0;
        for (k = 0; k < nl; k++) { u8 *L = LREC(B, k); if (LU(L, 4)) { lm |= bnd(top + LS(L, 2), LU(L, 6)); tot += LU(L, 4) * LU(L, 6); } }
        S[SLM] = lm; S[SBL] = S[SPM] & ~(lm & S[SLC]); S[SCG] = 0; S[SPH] = 3;
        if (tot >= BLK_MIN && !(S[SLC] & HID) && !(P[15] >= CL_END3 && (*(const u32 *)(B + CL_OPT) & 1))) { CMDW(0x28); S[SLC] |= HID; }      /* a big scene: the display off until it is written */
        continue;
      }
      for (k = 0; !((S[SPM] >> k) & 1); k++) ;
      S[SCB] = (u32)k; S[SCR] = (u32)k * 16; S[SPH] = 2;
    }
    if (S[SPH] == 3) {      /* phase 3: the band with the lowest number of those to be written without the pictures; the bands that have no picture are final then */
      u32 m = S[SBL];
      int b0, b1;
      if (!m) { S[SPH] = 0; continue; }
      for (k = 0; !((m >> k) & 1); k++) ;
      b0 = k * 16; b1 = b0 + 16;
      if (b1 > 320) b1 = 320;
      if (render(P, tbl, b0, b1, 0) < 0) return -3;
      S[SBL] &= ~(1u << k);
      S[SLC] &= ~(1u << k);
      if (!((S[SLM] >> k) & 1)) S[SPM] &= ~(1u << k);
      return -2;
    }
    be = ((int)S[SCB] + 1) * 16;
    if (be > 320) be = 320;
    if (S[SPH] == 2) {      /* plan the strip that starts at row S[SCR]: each layer that is in it must have its rows (at most CL_CHUNK bytes of them, but one row at least), and the strip ends where the first of these ends */
      int cr = (int)S[SCR], ce = be;
      u32 need = 0;
      for (k = 0; k < nl; k++) {
        u8 *L = LREC(B, k);
        int lw = LU(L, 4), lh = LU(L, 6), ly = top + LS(L, 2), a0 = cr > ly ? cr : ly, a1 = be < ly + lh ? be : ly + lh, r0 = LS(L, 20), r1 = LS(L, 22), n0 = a0 - ly, e;
        if (!lw || a1 <= a0) continue;
        if (!(LW32(L, 16) && r0 <= n0 && n0 < r1)) {
          int rows = LU(L, 28);      /* the rows the game gave this layer room for (0: CL_CHUNK bytes of them) */
          if (rows < 1) rows = CL_CHUNK / lw;
          if (rows > 16) rows = 16;
          while (rows > 1 && rows * lw > 4095) rows--;
          if (rows < 1) rows = 1;
          r0 = n0; r1 = n0 + rows;
          if (r1 > lh) r1 = lh;
          LS(L, 20) = (short)r0; LS(L, 22) = (short)r1; LW32(L, 16) = 0;
          need |= 1u << k;
        }
        e = ly + r1;
        if (e < ce) ce = e;
      }
      S[SND] = need; S[SCE] = (u32)ce; S[SPH] = 1;
    }
    if (S[SND]) {
      u8 *L;
      for (k = 0; !((S[SND] >> k) & 1); k++) ;
      L = LREC(B, k);
      S[SRK] = (u32)k; S[SRP] = LW32(L, 24) + (u32)(LS(L, 20) * (int)LU(L, 4)); S[SRL] = (u32)((LS(L, 22) - LS(L, 20)) * (int)LU(L, 4));
      return (int)(S[SRL] | ((u32)k << 12));
    }
    if (render(P, tbl, (int)S[SCR], (int)S[SCE], 1) < 0) return -3;
    S[SCR] = S[SCE];
    if ((int)S[SCR] >= be) {
      u32 lm = 0, bit = 1u << S[SCB];
      for (k = 0; k < nl; k++) { u8 *L = LREC(B, k); if (LU(L, 4)) lm |= bnd(top + LS(L, 2), LU(L, 6)); }
      S[SPM] &= ~bit; S[SPH] = 0;
      if (lm & bit) S[SLC] |= bit; else S[SLC] &= ~bit;
    } else S[SPH] = 2;
    return -2;
  }
}
/* op 10 with the blank screen: it goes on when the work is done (nothing to write, a strip written and no band pending, the hybrid over or the table wrong), or the game has asked BLK_TRY times for a read without a strip written */
static int tick(const int *P, int tbl, int first) {
  int r = tick1(P, tbl, first);
  if (P[15] >= CL_END2) {
    u32 *S = (u32 *)(PTR(u8, tbl) + CL_SCH);
    if (S[SLC] & HID) {
      if (r > 0) { S[SLC] += DC1; if (((S[SLC] & DCN) >> 24) >= BLK_TRY) lit(S); }
      else if (r == -2) { S[SLC] &= ~DCN; if (!S[SPM] && !S[SPH]) lit(S); }
      else lit(S);
    }
  }
  return r;
}
static void unblank(const int *P, int tbl) { if (P[15] >= CL_END2) lit((u32 *)(PTR(u8, tbl) + CL_SCH)); }
#endif

int zn(int op, int tbl, int unused) {
  const int *P = PTR(const int, tbl);
  (void)unused;
  if (op == 0) return 0x5A4E4154;
#ifdef CELL
  if (op == 3) {      /* a number that stays the same while the picture (the rows of P[0], P[1] and P[2]) and the table are the same: the game sends the screen again only when it changed */
    const u8 *s = PTR(const u8, P[0]), *T = PTR(const u8, tbl);
    int n = (P[1] * P[6]) >> 3, hh = P[2], r, i;
    u32 c = 2166136261u;
    if (P[1] < 4 || P[1] > 400 || hh < 1 || hh > 320 || (P[6] != 2 && P[6] != 4) || P[5] < n || P[15] < CL_END) return -1;
    for (r = 0; r < hh; r++, s += P[5]) for (i = 0; i < n; i++) c = (c ^ s[i]) * 16777619u;
    for (i = 0; i < CL_END; i++) c = (c ^ T[i]) * 16777619u;
    return (int)c;
  }
  if (op == 2) { int r = render(P, tbl, 0, 320, 0); unblank(P, tbl); return r; }
  /* op 6: the rows unused & 0xFFFF and the (unused >> 16) after them, with the layers */
  if (op == 6) { int r = render(P, tbl, unused & 0xFFFF, (unused & 0xFFFF) + ((unused >> 16) & 0xFFFF), 1); unblank(P, tbl); return r; }
  if (op == 11) { unblank(P, tbl); return 0; }      /* the display on (the game's exit) */
  if (op == 5) return 0x5A544303;   /* the hybrid ops (4, 6, 7, 9, 10) are in this code */
  if (op == 4) return bandmask(P, tbl);
  if (op == 7) return lay_add(P, tbl);
  if (op == 9) { int *nlp = (int *)(PTR(u8, tbl) + CL_TCN); u32 *S = (u32 *)(PTR(u8, tbl) + CL_SCH); if (*nlp > 0) S[SOLD] = (u32)*nlp; *nlp = 0; S[SPH] = 0; S[SBL] = 0; return 0; }
  if (op == 10) return tick(P, tbl, unused);
#endif
  if (op != 1) return 0;
#if !defined(CELL) || defined(OP1)
  {
    const u8 *src = PTR(const u8, P[0]);
    const u16 *T = PTR(const u16, P[7]);
    int w = P[1], h = P[2], x = P[3], y = P[4], stride = P[5], bpp = P[6], bh = P[8], lsb = P[9];
    int per = 8 / bpp, mask = P[10] ? P[10] : (1 << bpp) - 1, ncol = mask + 1, r, i, k;
    u32 c0;
    if (w < per || h < 1 || bh < 1 || (bpp != 2 && bpp != 4)) return -1;
    CYCON();
    c0 = CYC();
    CMDW(0x2A);
    DATW((u16)(x >> 8)); DATW((u16)(x & 255));
    DATW((u16)((x + w - 1) >> 8)); DATW((u16)((x + w - 1) & 255));
    CMDW(0x2B);
    DATW((u16)(y >> 8)); DATW((u16)(y & 255));
    DATW((u16)((y + h - 1) >> 8)); DATW((u16)((y + h - 1) & 255));
    CMDW(0x2C);
    for (r = 0; r < h; r++) {
      const u16 *t = T + ((r / bh) * 2 + ((y + r) & 1)) * ncol;
      const u8 *s = src + r * stride;
      for (i = 0; i < w; i += per) {
        u32 b = *s++;
        for (k = 0; k < per; k++) DATW(t[(b >> (lsb ? k * bpp : 8 - bpp * (k + 1))) & mask]);
      }
    }
    return (int)(CYC() - c0);
  }
#else
  return -1;
#endif
}
