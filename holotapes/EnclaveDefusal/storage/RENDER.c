/* pipboy-build: -Oz -fropi -ffunction-sections -fdata-sections
 * pipboy-build-max-bytes: 8192 */
/* Small native RGB565 renderer for HAMCo holotapes.
 * LCD window/data protocol verified against the PipStream / AtomicGBC
 * public device code. No LCD timing, flash, GPIO or firmware changes.
 * Command list + scratch RAM supplied by JS. No dynamic allocations.
 * op 0: direct LCD; op 1: output to test framebuffer only.
 */
#include "FONT.h"
#include "SPRITES.h"
#include <stddef.h>
#include <stdint.h>
#define W 480
#define H 320
#define BAND 2
#define CAP 192
#define CMD(v) (*(volatile uint16_t *)0x60000000u = (uint16_t)(v))
#define DAT(v) (*(volatile uint16_t *)0x60020000u = (uint16_t)(v))
static void window(unsigned first, unsigned last) {
  CMD(0x2a);
  DAT(0);
  DAT(0);
  DAT(1);
  DAT(223);
  CMD(0x2b);
  DAT(first >> 8);
  DAT(first & 255);
  DAT(last >> 8);
  DAT(last & 255);
  CMD(0x2c);
}
static int max(int a, int b) { return a > b ? a : b; }
static int min(int a, int b) { return a < b ? a : b; }
static void rect(uint16_t *buf, int band, int x, int y, int w, int h,
                 uint16_t c) {
  int a = max(0, x), b = min(W, x + w), u = max(band, y),
      v = min(band + BAND, y + h);
  if (a >= b || u >= v)
    return;
  for (int j = u; j < v; j++) {
    uint16_t *p = buf + (j - band) * W + a;
    for (int i = a; i < b; i++)
      *p++ = c;
  }
}
static void text(uint16_t *buf, int band, int x, int y, int scale,
                 const uint8_t *s, int len, uint16_t c) {
  if (y + 7 * scale <= band || y >= band + BAND)
    return;
  int lo = max(0, (band - y) / scale),
      hi = min(7, (band + BAND - y + scale - 1) / scale);
  for (int k = 0; k < len; k++) {
    unsigned ch = s[k];
    if (ch < 32 || ch > 126)
      ch = 63;
    for (int row = lo; row < hi; row++) {
      unsigned bits = font5[ch - 32][row];
      for (int col = 0; col < 5; col++)
        if (bits & (16u >> col))
          rect(buf, band, x + k * 6 * scale + col * scale, y + row * scale,
               scale, scale, c);
    }
  }
}
static uint16_t mix(uint16_t bg, uint16_t fg, unsigned a) {
  if (a == 3)
    return fg;
  if (!a)
    return bg;
  unsigned b = 3 - a;
  unsigned r = (((bg >> 11) * b + (fg >> 11) * a + 1) / 3);
  unsigned g = ((((bg >> 5) & 63) * b + ((fg >> 5) & 63) * a + 1) / 3);
  unsigned z = (((bg & 31) * b + (fg & 31) * a + 1) / 3);
  return (uint16_t)((r << 11) | (g << 5) | z);
}
static void sprite(uint16_t *buf, int band, int x, int y, int id, int scale,
                   uint16_t c) {
  const uint8_t *data = id == 0 ? seal : id == 1 ? device : robotface;
  int sw = id == 0 ? 44 : 48, sh = id == 0 ? 44 : 60;
  int a = max(band, y), b = min(band + BAND, y + sh * scale), l = max(0, x),
      r = min(W, x + sw * scale);
  if (a >= b || l >= r)
    return;
  for (int j = a; j < b; j++)
    for (int i = l; i < r; i++) {
      unsigned n = (unsigned)(((j - y) / scale) * sw + (i - x) / scale);
      uint16_t *dst = buf + (j - band) * W + i;
      if (id == 1) {
        unsigned p = data[n >> 1];
        unsigned v = (n & 1) ? p & 15 : p >> 4;
        if (v)
          *dst = devicepal[v];
      } else {
        unsigned p = data[n >> 2];
        unsigned v = (p >> (6 - 2 * (n & 3))) & 3;
        if (v)
          *dst = mix(*dst, c, v);
      }
    }
}
__attribute__((section(".text.entry"))) int hg_render(int op, uintptr_t table,
                                                      int unused) {
  (void)unused;
  if (!table || (op != 0 && op != 1 && op != 2))
    return -1;
  const uintptr_t *t = (const uintptr_t *)table;
  const int16_t *cmd = (const int16_t *)t[0];
  unsigned n = (unsigned)t[1];
  const uint8_t *str = (const uint8_t *)t[2];
  unsigned sn = (unsigned)t[3];
  uint16_t *buf = (uint16_t *)t[4];
  unsigned cap = (unsigned)t[5];
  uint16_t *out = op == 1 ? (uint16_t *)t[6] : 0;
  if (!cmd || !str || !buf || n < 1 || n > CAP || sn > 384 || cap != W * BAND ||
      (op == 1 && (!out || t[7] != W * H)))
    return -1;
  for (unsigned i = 0; i < n; i++) {
    const int16_t *q = cmd + i * 8;
    if (q[1] < -W || q[1] > W || q[2] < -H || q[2] > H)
      return -2;
    if (q[0] == 1) {
      if (q[3] < 0 || q[3] > W || q[4] < 0 || q[4] > H)
        return -2;
    } else if (q[0] == 2) {
      if (q[3] < 1 || q[3] > 6 || q[4] < 0 || q[5] < 0 || q[5] > 80 ||
          (unsigned)(q[4] + q[5]) > sn)
        return -2;
    } else if (q[0] == 3) {
      if (q[3] < 0 || q[3] > 2 || q[4] < 1 || q[4] > 2)
        return -2;
    } else
      return -2;
  }
  unsigned first = 0, last = H;
  if (op == 2) {
    first = (unsigned)t[6];
    last = (unsigned)t[7];
    if (first >= last || last > H || first % BAND || last % BAND)
      return -3;
  }
  if (op != 1)
    window(first, last - 1);
  for (int band = (int)first; band < (int)last; band += BAND) {
    for (unsigned j = 0; j < W * BAND; j++)
      buf[j] = 0;
    for (unsigned i = 0; i < n; i++) {
      const int16_t *q = cmd + i * 8;
      if (q[0] == 1)
        rect(buf, band, q[1], q[2], q[3], q[4], (uint16_t)q[5]);
      else if (q[0] == 2)
        text(buf, band, q[1], q[2], q[3], str + q[4], q[5], (uint16_t)q[6]);
      else
        sprite(buf, band, q[1], q[2], q[3], q[4], (uint16_t)q[5]);
    }
    if (op == 1) {
      for (unsigned j = 0; j < W * BAND; j++)
        *out++ = buf[j];
    } else {
      for (unsigned j = 0; j < W * BAND; j++)
        DAT(buf[j]);
    }
  }
  return (int)n;
}
