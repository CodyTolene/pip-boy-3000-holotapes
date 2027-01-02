/* pipboy-build: -Oz */
/*
 * CNAT: the screen blit of Caravan for the Pip-Boy 3000a (STM32F407VE, Cortex-M4 at 168 MHz).
 * It does what the OS's h.flip does: it sends the game's picture (480 x 320, 2 bits a pixel) to the LCD,
 * but through a colour table of its own, so the game can show green frames and orange text and cards.
 * It is the picture-to-LCD part of Zion Trail's ZNAT.c, cut down to the two calls Caravan needs.
 *
 * Built to a raw position-independent Cortex-M4 binary (CNAT.BIN) and run with
 *   E.nativeCall(1, 'int(int,int,int)', <the code>)
 * One entry point, first in .text, no globals, no libc, no tables in .rodata.
 *
 *   int zn(int op, int tbl, int unused)     tbl: the address of an int32 block P[16] or longer (E.getAddressOf(Int32Array(20), true))
 *   op 0  returns 0x5A4E4154 ("ZNAT"): the call works
 *   op 1  a picture of 2 or 4 bits a pixel to the LCD:
 *         P[0] the first byte, P[1] w (a multiple of 8 / bpp), P[2] h, P[3] x, P[4] y on the LCD, P[5] bytes from one row of the picture to the next,
 *         P[6] bits a pixel (2 or 4), P[7] the colour table: u16 RGB565, 2 rows of (P[10] + 1, or 1 << bpp) colours for each band of P[8] picture rows
 *         (the even row, the odd row of the LCD), P[9] 0: the first pixel of a byte is in the high bits (msb), 1: in the low bits,
 *         P[10] the colours used less one (3: only the lowest two bits of a pixel count).
 *         Returns the cycles it took, or -1 if the call is wrong.
 *   op 2  (called for black text on a green fill: the font's blend from green to black would show an orange edge, so that text is made crisp)
 *         every pixel of the rectangle x P[11] .. P[13], y P[12] .. P[14] (inclusive) of the picture
 *         is replaced by (P[15] >> (2 * its value)) & 3. The picture is the one at P[0] (2 bits a pixel, P[5] bytes a row, P[9] as in op 1).
 *         Returns 0, or -1 if the call is wrong.
 *   The LCD is written the way PipStream does it (FSMC: command 0x60000000, data 0x60020000: a window 0x2A, 0x2B, then 0x2C and the pixels).
 *
 * Credit: the way the native code is loaded and called follows PipStream (https://github.com/AidansLab/PipStreamApp) by Aidan Lee-Calamera (@AidansLab, https://github.com/AidansLab).
 * Writing straight to the LCD this way is his method too (PipStream, PIPDEC.c; Atomic GB and GBC use it as well). This file never touches the LCD timing register and never writes flash.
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

int zn(int op, int tbl, int unused) {
  const int *P = PTR(const int, tbl);
  (void)unused;
  if (op == 0) return 0x5A4E4154;
  if (op == 2) {
    u8 *pic = PTR(u8, P[0]);
    int rb = P[5], lsb = P[9], x0 = P[11], y0 = P[12], x1 = P[13], y1 = P[14], x, y;
    u32 lut = (u32)P[15];
    if (P[6] != 2 || rb < 1) return -1;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 >= P[1]) x1 = P[1] - 1;
    if (y1 >= P[2]) y1 = P[2] - 1;
    for (y = y0; y <= y1; y++) {
      u8 *row = pic + y * rb;
      for (x = x0; x <= x1; x++) {
        int sh = (x & 3) * 2, q;
        u8 v;
        if (!lsb) sh = 6 - sh;
        v = row[x >> 2];
        q = (int)((lut >> (((v >> sh) & 3) * 2)) & 3);
        row[x >> 2] = (u8)((v & ~(3 << sh)) | (q << sh));
      }
    }
    return 0;
  }
  if (op != 1) return 0;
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
}
