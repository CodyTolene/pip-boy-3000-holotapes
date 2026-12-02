/*
 * PipStream native code for the Pip-Boy 3000: compressed-stream decoder,
 * reference encoder, and the "turbo" USB session that receives frames
 * straight from the USB hardware and decodes them as they arrive.
 *
 * Built to a raw position-independent Cortex-M4 binary, storage/PIPDEC.bin
 * (HOLO/PIPSTREAM/PIPDEC.BIN on the device), and run with
 *   E.nativeCall(1, 'int(int,int,int)', fs.readFileSync(...))
 * Single entry point, first in .text, no globals, no libc.
 *
 * Build (LLVM: clang, llvm-objdump, llvm-nm, llvm-objcopy), from storage/:
 *   clang --target=thumbv7em-none-eabi -mcpu=cortex-m4 -mthumb  *     -mfloat-abi=soft -Os -ffreestanding -fno-builtin -nostdlib  *     -fno-exceptions -fno-unwind-tables -fno-asynchronous-unwind-tables  *     -c PIPDEC.c -o pipdec.o
 *   llvm-objcopy -O binary --only-section=.text pipdec.o PIPDEC.bin
 * Then check: `llvm-objdump -r -j .text pipdec.o` lists no relocations,
 * `llvm-nm -u pipdec.o` lists no external symbols, and `llvm-nm pipdec.o`
 * shows pipdec at 00000000. Building with -DHOST turns the LCD and USB
 * register accesses into host_cmd/host_dat/host_rd/host_wr calls, for
 * testing on a PC against a simulated LCD and USB controller.
 *
 * Stream format. Frame data is 2bpp msb-first, `rb` bytes per row (W/4),
 * H rows, raster order. A stream is a sequence of byte ops:
 *   0x00-0x3F  literal: n = op+1 (1..64) bytes follow
 *   0x40-0x7F  repeat:  n = (op&63)+3 (3..66), one byte follows
 *   0x80-0xBF  skip:    n = (op&63)+1 (1..64) bytes left as they are
 *   0xC0-0xFF  skip:    n = (((op&63)<<8)|next)+1 (1..16384)
 * A stream may start anywhere in the frame (a byte offset).
 *
 *   int pipdec(int op, int tbl, int unused)
 *   tbl -> int32 P[16]:
 *     P[0] src address   P[1] src length (bytes)
 *     P[2] palette address: 8 x RGB565, [0..3] even screen rows,
 *          [4..7] odd screen rows (ops 0, 3)
 *     P[3] row bytes (W/4)   P[4] rows (H)
 *     P[5] screen x (px)     P[6] screen y (px)
 *     P[7] dst address       P[8] dst capacity (op 2)
 *     P[9] prev frame address, 0 = key frame (op 2)
 *     P[10] frame byte offset the stream starts at (ops 0/1)
 *     P[11] session length in ms (op 3)
 *     P[12] out: frames decoded in the session (op 3)
 *   op 0: decode src stream straight to the LCD at (x, y)
 *   op 1: decode src stream into the frame at dst (skip leaves dst as is)
 *   op 2: encode frame src (vs prev) into dst; returns length or -1
 *   op 3: turbo session (below); returns 0 (time up), 1 (PC quit) or < 0
 *
 * Turbo session (op 3). Espruino's USB driver takes one 64-byte packet per
 * 1 ms frame (~64 KB/s). The session turns the USB interrupt off, takes the
 * CDC data endpoints (EP3 OUT/IN) and polls the OTG_FS FIFO directly
 * (~900 KB/s measured), then hands everything back as Espruino's HAL left
 * it. Protocol, all on the USB serial port:
 *   Pip -> PC  0xA5  credit: send one message now
 *   PC -> Pip  6-byte header: 'F', 0, offset (u16 LE), length (u16 LE),
 *              then `length` stream bytes, decoded to the LCD as they come
 *          or  'N', 0, 0, 0, 0, 0: nothing new (answer within ~2 s)
 *          or  'Q', 0, 0, 0, 0, 0: stop turbo (session returns 1)
 *   Pip -> PC  0xA6  session over (after time up, quit or an error); the
 *              PC sends nothing more until the next credit
 * The PC answers every credit with exactly one message. A credit is given
 * at the start and after each message, until P[11] ms have passed, so a
 * session never ends with a credit outstanding. Errors: -2 CDC IN busy,
 * -3 bus reset/suspend, -4 control transfer arrived, -5 PC did not collect
 * a byte, -6 bad header, -7 frame data stalled, -8 credit not answered.
 * Pip-Boy: STM32F407VE @168 MHz, OTG_FS at 0x50000000, IRQ 67, EP3 TX FIFO
 * at 0x50004000, 256-byte RX FIFO (Espruino targetlibs/stm32usb, RM0090).
 */

#ifdef HOST
void host_cmd(unsigned short v);
void host_dat(unsigned short v);
unsigned host_rd(unsigned a);
void host_wr(unsigned a, unsigned v);
#define CMDW(v) host_cmd(v)
#define DATW(v) host_dat(v)
#define RD(a) host_rd(a)
#define WR(a, v) host_wr((a), (v))
#else
#define CMDW(v) (*(volatile unsigned short *)0x60000000 = (v))
#define DATW(v) (*(volatile unsigned short *)0x60020000 = (v))
#define RD(a) (*(volatile unsigned *)(a))
#define WR(a, v) (*(volatile unsigned *)(a) = (v))
#endif

#define USB 0x50000000u
#define GINTSTS (USB + 0x014)
#define GRXSTSR (USB + 0x01C)
#define GRXSTSP (USB + 0x020)
#define DCTL (USB + 0x804)
#define DIEPCTL3 (USB + 0x960)
#define DIEPINT3 (USB + 0x968)
#define DIEPTSIZ3 (USB + 0x970)
#define DTXFSTS3 (USB + 0x978)
#define DOEPCTL3 (USB + 0xB60)
#define DOEPINT3 (USB + 0xB68)
#define DOEPTSIZ3 (USB + 0xB70)
#define RXFIFO (USB + 0x1000)
#define TXFIFO3 (USB + 0x4000) /* EP n TX FIFO is at 0x1000*(n+1) */
#define ISER2 0xE000E108u
#define ICER2 0xE000E188u
#define DEMCR 0xE000EDFCu
#define DWT_CTRL 0xE0001000u
#define CYCCNT 0xE0001004u
#define EPENA (1u << 31)
#define EPDIS (1u << 30)
#define SNAK (1u << 27)
#define CNAK (1u << 26)
#define MS 168000u

static inline __attribute__((always_inline)) void win(int x0, int x1, int y0,
                                                     int y1) {
  CMDW(0x2A);
  DATW((unsigned short)(x0 >> 8)); DATW((unsigned short)(x0 & 255));
  DATW((unsigned short)(x1 >> 8)); DATW((unsigned short)(x1 & 255));
  CMDW(0x2B);
  DATW((unsigned short)(y0 >> 8)); DATW((unsigned short)(y0 & 255));
  DATW((unsigned short)(y1 >> 8)); DATW((unsigned short)(y1 & 255));
  CMDW(0x2C);
}

/* Where stream bytes come from: a buffer, or USB packets (refilled from
 * the FIFO into pkt). `left` counts stream bytes still to be read. */
typedef struct {
  const unsigned char *p, *e;
  int left, usb, fail, armed;
  unsigned last, idle;
  unsigned pkt[16];
} Src;

static void arm(void) {
  WR(DOEPTSIZ3, (1023u << 19) | (1023u << 6));
  WR(DOEPCTL3, RD(DOEPCTL3) | EPENA | CNAK);
}

/* Waits for the next EP3 OUT data packet. 0 on failure (S->fail set). */
static int refill(Src *S) {
  if (!S->usb) { S->fail = -7; return 0; }
  for (;;) {
    unsigned gi = RD(GINTSTS);
    if (gi & ((1u << 11) | (1u << 12) | (1u << 13))) { S->fail = -3; return 0; }
    if (gi & (1u << 4)) {
      unsigned st = RD(GRXSTSR), ep = st & 15, ps = (st >> 17) & 15;
      unsigned bc = (st >> 4) & 0x7FF, i;
      if (ep != 3 || (ps != 2 && ps != 3)) { S->fail = -4; return 0; }
      (void)RD(GRXSTSP);
      if (ps == 3) { /* transfer complete: endpoint disabled, re-arm */
        WR(DOEPINT3, 1u);
        arm();
        continue;
      }
      if (!bc) continue;
      for (i = 0; i < (bc + 3) >> 2; i++) S->pkt[i] = RD(RXFIFO);
      S->p = (const unsigned char *)S->pkt;
      S->e = S->p + bc;
      S->last = RD(CYCCNT);
      return 1;
    }
    if (RD(CYCCNT) - S->last > S->idle) { S->fail = -7; return 0; }
  }
}

static inline __attribute__((always_inline)) int nb(Src *S) {
  S->left--;
  if (S->p == S->e && !refill(S)) return 0;
  return *S->p++;
}

/* Decodes S->left stream bytes from frame offset p0 into dst (RAM) or,
 * with dst 0, to the LCD. Returns the frame offset reached. */
static int decode(Src *S, const int *P, int p0, unsigned char *dst) {
  const unsigned short *pal = (const unsigned short *)P[2];
  int rb = P[3], H = P[4], X = P[5], Y = P[6], wpx = rb * 4;
  int total = rb * H, p = p0;
  if (p < 0 || p > total) p = total;
  int row = p / rb, col = p - row * rb;
  int open = 0, single = 0;
  const unsigned short *pr = pal + (((Y + row) & 1) << 2);
  while (S->left > 0 && p < total && !S->fail) {
    int c = nb(S), n;
    if (c >= 0x80) {
      n = (c & 63) + 1;
      if (c >= 0xC0) {
        if (S->left <= 0) break;
        n = (((c & 63) << 8) | nb(S)) + 1;
      }
      p += n;
      col += n;
      if (col >= rb) { row += col / rb; col %= rb; }
      pr = pal + (((Y + row) & 1) << 2);
      open = 0;
      continue;
    }
    int rep = c >= 0x40;
    n = rep ? (c & 63) + 3 : c + 1;
    int v = 0;
    if (rep) {
      if (S->left <= 0) break;
      v = nb(S);
    } else if (n > S->left)
      n = S->left; /* truncated literal: use what is there */
    if (dst) {
      while (n > 0 && p < total) { dst[p++] = (unsigned char)(rep ? v : nb(S)); n--; }
      while (n-- > 0 && !rep) (void)nb(S); /* clipped by `total` */
      col = p % rb; row = p / rb;
      continue;
    }
    while (n > 0 && p < total) {
      if (!open) {
        if (col == 0) { win(X, X + wpx - 1, Y + row, Y + H - 1); single = 0; }
        else { win(X + col * 4, X + wpx - 1, Y + row, Y + row); single = 1; }
        open = 1;
      }
      int b = rep ? v : nb(S);
      DATW(pr[(b >> 6) & 3]);
      DATW(pr[(b >> 4) & 3]);
      DATW(pr[(b >> 2) & 3]);
      DATW(pr[b & 3]);
      n--; p++;
      if (++col == rb) {
        col = 0; row++;
        pr = pal + (((Y + row) & 1) << 2);
        if (single) open = 0;
      }
    }
    while (n-- > 0 && !rep) (void)nb(S); /* clipped by `total` */
  }
  return p;
}

/* Sends one byte on CDC IN and waits for the host to collect it. Leaves
 * DIEPINT3.XFRC set, so the HAL's DataIn sees a finished transfer. */
static int send_byte(unsigned v) {
  unsigned t = RD(CYCCNT);
  while (RD(DIEPCTL3) & EPENA)
    if (RD(CYCCNT) - t > 20 * MS) return -2;
  WR(DIEPINT3, 1u);
  WR(DIEPTSIZ3, (1u << 19) | 1u);
  WR(DIEPCTL3, RD(DIEPCTL3) | EPENA | CNAK);
  while ((RD(DTXFSTS3) & 0xFFFF) < 1)
    if (RD(CYCCNT) - t > 20 * MS) return -2;
  WR(TXFIFO3, v);
  while (!(RD(DIEPINT3) & 1u))
    if (RD(CYCCNT) - t > 50 * MS) return -5;
  return 0;
}

static int session(int *P) {
  Src S;
  int status = 0, frames = 0;
  WR(DEMCR, RD(DEMCR) | (1u << 24)); /* cycle counter on */
  WR(DWT_CTRL, RD(DWT_CTRL) | 1u);
  int irq = (RD(ISER2) >> 3) & 1;
  WR(ICER2, 1u << 3); /* USB interrupt off: the HAL no longer runs */
#ifndef HOST
  __asm__ volatile("dsb\n\tisb" ::: "memory");
#endif
  int armed0 = (RD(DOEPCTL3) & EPENA) != 0; /* HAL had armed 1 packet */
  unsigned start = RD(CYCCNT), dur = (unsigned)P[11] * MS;
  S.p = S.e = 0;
  S.usb = 1;
  S.fail = 0;
  status = send_byte(0xA5);
  if (status) goto handback;
  if (!armed0) arm();
  for (;;) {
    unsigned char hd[6];
    int i;
    /* Every credit is answered (a frame, 'N' for nothing new, or 'Q'), so
     * the session only ever ends with no credit outstanding: a frame can
     * never arrive after the hand-back. */
    S.last = RD(CYCCNT);
    S.idle = 2000 * MS;
    S.left = 6;
    for (i = 0; i < 6; i++) {
      int c = nb(&S);
      if (S.fail) break;
      hd[i] = (unsigned char)c;
    }
    if (S.fail) {
      if (S.fail == -7 && i == 0) S.fail = -8; /* credit never answered */
      status = S.fail;
      break;
    }
    if (hd[0] == 'Q') { status = 1; break; }
    if (hd[0] == 'F') {
      S.left = hd[4] | (hd[5] << 8);
      S.idle = 200 * MS;
      decode(&S, P, hd[2] | (hd[3] << 8), 0);
      while (S.left > 0 && !S.fail) (void)nb(&S); /* past the frame end */
      if (S.fail) { status = S.fail; break; }
      frames++;
    } else if (hd[0] != 'N') { status = -6; break; }
    if (RD(CYCCNT) - start >= dur) break;
    status = send_byte(0xA5);
    if (status) goto handback;
  }
  if (status < 0 && status != -2 && status != -5) {
    /* Swallow whatever is still coming, so it cannot reach the console. */
    S.idle = 100 * MS;
    S.last = RD(CYCCNT);
    S.fail = 0;
    while (!S.fail) { S.p = S.e; (void)refill(&S); }
  }
  {
    /* Collect a trailing "transfer complete" (the host's last write ends
     * with a short packet), so the HAL never sees a transfer it did not
     * start. A control transfer entry stays for the HAL. */
    unsigned t = RD(CYCCNT);
    while (RD(CYCCNT) - t < MS) {
      if (!(RD(GINTSTS) & (1u << 4))) continue;
      unsigned st = RD(GRXSTSR), ep = st & 15, ps = (st >> 17) & 15;
      unsigned bc = (st >> 4) & 0x7FF, k;
      if (ep != 3 || (ps != 2 && ps != 3)) break;
      (void)RD(GRXSTSP);
      for (k = 0; k < bc; k += 4) (void)RD(RXFIFO);
      if (ps == 3) WR(DOEPINT3, 1u); /* endpoint now disabled */
    }
  }
  {
    int r = send_byte(0xA6);
    if (!status) status = r;
  }
  /* Disable EP3 OUT (armed by us) with the global OUT NAK procedure. */
  if (RD(DOEPCTL3) & EPENA) {
    unsigned t = RD(CYCCNT);
    WR(DCTL, RD(DCTL) | (1u << 9)); /* SGONAK */
    while (!(RD(GINTSTS) & (1u << 7)) && RD(CYCCNT) - t < 5 * MS) {
      if (RD(GINTSTS) & (1u << 4)) {
        unsigned st = RD(GRXSTSR), ep = st & 15, ps = (st >> 17) & 15;
        unsigned bc = (st >> 4) & 0x7FF, k;
        if (!(ps == 1 || (ep == 3 && (ps == 2 || ps == 3)))) break;
        (void)RD(GRXSTSP);
        for (k = 0; k < bc; k += 4) (void)RD(RXFIFO);
        if (ps == 3) WR(DOEPINT3, 1u);
      }
    }
    WR(DOEPCTL3, RD(DOEPCTL3) | EPDIS | SNAK);
    t = RD(CYCCNT);
    while (!(RD(DOEPINT3) & 2u) && RD(CYCCNT) - t < 5 * MS) {}
    WR(DOEPINT3, 3u); /* clear EPDISD and XFRC */
    WR(DCTL, RD(DCTL) | (1u << 10)); /* CGONAK */
  }
handback:
  /* EP3 OUT back as the HAL left it: armed for one 64-byte packet into its
   * own buffer (its bookkeeping is untouched), or disabled and waiting for
   * its SOF handler to arm it. */
  if (armed0 && !(RD(DOEPCTL3) & EPENA)) {
    WR(DOEPTSIZ3, (1u << 19) | 64u);
    WR(DOEPCTL3, RD(DOEPCTL3) | EPENA | CNAK);
  }
#ifndef HOST
  __asm__ volatile("dsb\n\tisb" ::: "memory");
#endif
  if (irq) WR(ISER2, 1u << 3);
  P[12] = frames;
  return status;
}

static int encode(const int *P) {
  const unsigned char *s = (const unsigned char *)P[0];
  const unsigned char *pv = (const unsigned char *)P[9];
  unsigned char *o = (unsigned char *)P[7];
  int cap = P[8], olen = 0, i = 0, n = P[1];
  while (i < n) {
    int j = i;
    if (pv)
      while (j < n && s[j] == pv[j]) j++;
    if (j - i >= 3 || (j == n && j > i)) {
      int k = j - i;
      while (k > 0) {
        int m = k > 16384 ? 16384 : k;
        if (m <= 64) {
          if (olen + 1 > cap) return -1;
          o[olen++] = (unsigned char)(0x80 | (m - 1));
        } else {
          if (olen + 2 > cap) return -1;
          o[olen++] = (unsigned char)(0xC0 | ((m - 1) >> 8));
          o[olen++] = (unsigned char)((m - 1) & 255);
        }
        k -= m;
      }
      i = j;
      continue;
    }
    int e = i;
    while (e < n) {
      if (pv && s[e] == pv[e]) {
        int z = e;
        while (z < n && s[z] == pv[z] && z - e < 3) z++;
        if (z - e >= 3 || z == n) break;
        e = z;
      } else
        e++;
    }
    int lit = i;
    while (i < e) {
      int r = i + 1;
      while (r < e && s[r] == s[i] && r - i < 66) r++;
      if (r - i >= 3) {
        while (lit < i) {
          int m = i - lit > 64 ? 64 : i - lit, q;
          if (olen + 1 + m > cap) return -1;
          o[olen++] = (unsigned char)(m - 1);
          for (q = 0; q < m; q++) o[olen++] = s[lit + q];
          lit += m;
        }
        if (olen + 2 > cap) return -1;
        o[olen++] = (unsigned char)(0x40 | (r - i - 3));
        o[olen++] = s[i];
        i = r;
        lit = i;
      } else
        i = r;
    }
    while (lit < e) {
      int m = e - lit > 64 ? 64 : e - lit, q;
      if (olen + 1 + m > cap) return -1;
      o[olen++] = (unsigned char)(m - 1);
      for (q = 0; q < m; q++) o[olen++] = s[lit + q];
      lit += m;
    }
    i = e;
  }
  return olen;
}

int pipdec(int op, int tbl, int unused) {
  int *P = (int *)tbl;
  (void)unused;
  if (op == 3) return session(P);
  if (op == 2) return encode(P);
  Src S;
  S.p = (const unsigned char *)P[0];
  S.e = S.p + P[1];
  S.left = P[1];
  S.usb = 0;
  S.fail = 0;
  return decode(&S, P, P[10], op == 1 ? (unsigned char *)P[7] : 0);
}
