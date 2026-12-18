/*
 * NESIZM.h: the NES itself, for Atomic NES (ATOMICNES.c includes it once).
 *
 * Made from NESizm, https://github.com/tswilliamson/nesizm, commit a73142b:
 *
 *   MIT License
 *
 *   Copyright (c) 2017 tswilliamson
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy
 *   of this software and associated documentation files (the "Software"), to deal
 *   in the Software without restriction, including without limitation the rights
 *   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 *   copies of the Software, and to permit persons to whom the Software is
 *   furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all
 *   copies or substantial portions of the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 *   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 *   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 *   SOFTWARE.
 *
 * NESizm is C++ for a Casio calculator, with the console in global variables,
 * the cartridge in banks of 8 KB and the picture in SH4 assembly. What's here
 * is a rewrite of it in C for a chip that has no room for any of those. It
 * keeps NESizm's shape: the opcode table, flags worked out late from the last
 * result, one event a line, a tile row made from a table, the sprite 0 test
 * on its own, channels advanced by a step a sample, and the boards. It does
 * not have NESizm's palette (which is FCEUX's) or its mapper 163.
 *
 * Not in NESizm: cartridge pages of 1 KB that may be missing at any read, with
 * the instruction or the line started again once they're there. The scroll
 * registers as the console has them. Sound in step with the CPU. The opcodes
 * Nintendo didn't document, OAM and sprite 0 at their real times, and NES 2.0
 * headers.
 *
 * Time. Everything is counted in dots of the picture (a CPU cycle is 3, a line
 * 341, a frame 262 lines) from the start of line 0. `left` is the dots to go
 * before the next thing that isn't the CPU happens, and is all the CPU's loop
 * looks at: the time is ev_t - left.
 */

#define NES_INF 0x3FFFFFFF
#define NES_LINE 341
#define NES_FRAME 89342
/* Sound: samples a frame, and dots a sample (24.8). */
#define NES_SAMPLES 271u
#define NES_STEP 84396u

/* Answers of the calls below. */
#define NES_MISS (-1)
#define NES_JAM (-2)

#define IRQ_FRAME 1u
#define IRQ_DMC 2u
#define IRQ_MAP 4u

#define M_ONE_A 0u
#define M_ONE_B 1u
#define M_VERT 2u
#define M_HORZ 3u
#define M_FOUR 4u

/* prg[4] when 0x6000 is the cartridge's RAM, and not a bank of its ROM. */
#define PRG_RAM 0xFFFFu
/* chr[] from here up is RAM on the cartridge. */
#define CHR_RAM 0x8000u

struct nes_ch {
  uint32_t ph;    /* dots to go before the next step of the waveform, 24.8 */
  uint16_t per;   /* the timer */
  uint8_t r0;     /* duty, loop, constant volume, volume */
  uint8_t len;    /* length counter */
  uint8_t pos;    /* step of the waveform */
  uint8_t start;  /* envelope to be started, or the triangle's reload */
  uint8_t div;    /* envelope divider */
  uint8_t vol;    /* envelope, or the triangle's linear counter */
  uint8_t sw;     /* sweep register, or the noise's period */
  uint8_t swd;    /* sweep divider */
  uint8_t swr;    /* sweep to be reloaded */
  uint8_t pad;
};

struct nes {
  /* Where each 1 KB of the CPU's addresses is, less the address, so that
   * adding an address gives its byte. 0 is not known yet, or not memory. */
  uintptr_t rd[64];
  uintptr_t wr[64];
  void *host; /* ATOMICNES.c's own */
  uint8_t ram[0x800];
  uint8_t vram[0x800];
  uint8_t oam[256];
  uint8_t pal[32];
  /* The same for the PPU: pattern tables, then name tables (whole pages). */
  uintptr_t ch[8];
  uint8_t *nt[4];
  /* CPU. nz is the last result: zero when its low byte is, negative with bit
   * 7 or bit 23. fl has the decimal, interrupt and overflow flags. */
  uint32_t nz;
  uint32_t fl;
  uint16_t pc;
  uint8_t a, x, y, sp, cy;
  uint8_t remap; /* the CPU's pages have changed under it */
  uint8_t late;  /* an IRQ gets in although the I flag is set again */
  uint8_t eb[4]; /* an instruction that's split between two pages */
  const uint8_t *wait_p; /* the last short loop, and what it waited for */
  int32_t wait_t;
  /* Time */
  int32_t left, ev_t, ppu_t, seq_t, dmc_t, map_t, int_t;
  uint32_t dph; /* dots since power on at line 0, modulo 6 */
  /* PPU */
  uint16_t v, t;
  uint8_t fx, w, ctrl, mask, st, ob, buf, oama;
  uint8_t line;   /* 0 to 239, then 240 to 244 for the five events after */
  uint8_t rend;   /* the last line that was drawn this frame */
  uint8_t draw;   /* this frame is being drawn */
  uint8_t odd;
  uint8_t s0l, s0x; /* a line, and where sprite 0 is hit on it (255 nowhere) */
  uint8_t odirty;
  uint8_t ovl;    /* the first line with more than eight sprites */
  uint8_t nmi, irq;
  uint8_t palseq; /* counts changes of color */
  uint8_t a12;    /* the PPU's address line 12, for MMC3. 255 nobody looks */
  uint8_t head[256], next[64]; /* the sprites that start on each line */
  /* Joypad */
  uint8_t joy, jsh, strobe;
  /* Sound */
  uint8_t en, seq, fmode;
  uint16_t lfsr;
  struct nes_ch snd[4];
  int32_t snd0;   /* when the sound of this frame began */
  uint32_t smp;   /* samples made of it */
  int32_t lp;     /* the output's average */
  int16_t *out;   /* where they go, or 0 */
  uint32_t dup;   /* how many times each goes in */
  /* The DMC: its registers, up to two bytes it has and hasn't begun, the one
   * it's playing, where it's reading and when its next eight bits begin. */
  uint8_t dr0, dlev, daddr, dlen, dbuf[2], dn, dsh, dbits;
  uint8_t latch[2];
  uint8_t mir, hmir; /* mirroring, and what the header said */
  uint16_t dcur, dleft;
  int32_t dout;
  uint32_t dphase;
  /* Cartridge */
  uint8_t mapper, sub, bat, pad;
  uint16_t nprg, nchr; /* pages of 1 KB. nchr 0 is 8 KB of RAM */
  uint16_t prg[5];     /* banks of 8 KB at 8000, A000, C000, E000, and 6000 */
  uint16_t chr[8];     /* pages of 1 KB */
  uint8_t m[20];
  int32_t mt;
};

/* What ATOMICNES.c has for this file. nes_rom: a page of the cartridge, or 0
 * when it has to be read first. nes_wram, nes_cram: 1 KB of the cartridge's
 * own RAM, or 0. nes_row: draws a line. */
static const uint8_t *nes_rom(struct nes *s, uint32_t page);
static uint8_t *nes_wram(struct nes *s, uint32_t i, int wr);
static uint8_t *nes_cram(struct nes *s, uint32_t i);
static int nes_row(struct nes *s, uint32_t ln);

#define PB(p) (*(const uint8_t *)(p))
#define NOW(s) ((s)->ev_t - (s)->left)
#define NES_COLD __attribute__((noinline, minsize))
#define NES_OUT __attribute__((noinline))
#define NES_IN static __inline__ __attribute__((always_inline))

/* ---------- time ---------- */

static void resched(struct nes *s) {
  int32_t now = NOW(s), m = s->ppu_t;
  if (s->dmc_t < m) m = s->dmc_t;
  if (s->map_t < m) m = s->map_t;
  if (s->int_t < m) m = s->int_t;
  /* The sound's own clock only matters to the CPU when it interrupts. */
  if (!s->fmode && s->seq_t < m) m = s->seq_t;
  s->ev_t = m;
  s->left = m - now;
}

/* Something wants the CPU's attention at time t. It looks between two
 * instructions. */
static void poke(struct nes *s, int32_t t) {
  if (t < s->int_t) s->int_t = t;
}

/* An interrupt that began at t is seen if that was before the last cycle of
 * an instruction, and after the next one otherwise. */
#define INT_LAG 4

static void irq_up(struct nes *s, uint32_t bit, int32_t t) {
  s->irq |= (uint8_t)bit;
  if (!(s->fl & 4u)) poke(s, t + INT_LAG);
}

/* ---------- memory ---------- */

/* Brings in the CPU's page i (of 1 KB). 1 done, 0 nothing is there, and
 * NES_MISS when it has to come from the card. */
static NES_OUT int cpu_page(struct nes *s, uint32_t i) {
  const uint8_t *p;
  if (i < 24u) return 0;
  if (i < 32u) {
    if (s->prg[4] == PRG_RAM) {
      p = nes_wram(s, i & 7u, 0);
      if (!p) return 0;
      s->rd[i] = (uintptr_t)p - (i << 10);
      return 1;
    }
    p = nes_rom(s, (uint32_t)s->prg[4] * 8u + (i & 7u));
  } else {
    p = nes_rom(s, (uint32_t)s->prg[(i >> 3) & 3u] * 8u + (i & 7u));
  }
  if (!p) return NES_MISS;
  s->rd[i] = (uintptr_t)p - (i << 10);
  return 1;
}

static NES_OUT int chr_page(struct nes *s, uint32_t i) {
  uint32_t b = s->chr[i];
  const uint8_t *p = (b & CHR_RAM) ? nes_cram(s, b & 7u)
                                   : nes_rom(s, (uint32_t)s->nprg + b);
  if (!p) return NES_MISS;
  s->ch[i] = (uintptr_t)p - (i << 10);
  return 0;
}

static int ppu_read(struct nes *s, uint32_t a) {
  a &= 0x3FFFu;
  if (a < 0x2000u) {
    if (!s->ch[a >> 10] && chr_page(s, a >> 10)) return NES_MISS;
    return PB(s->ch[a >> 10] + a);
  }
  return s->nt[(a >> 10) & 3u][a & 0x3FFu];
}

static int ppu_write(struct nes *s, uint32_t a, uint32_t v) {
  a &= 0x3FFFu;
  if (a >= 0x3F00u) {
    a &= (a & 3u) ? 31u : 15u;
    v &= 63u;
    if (s->pal[a] != v) {
      s->pal[a] = (uint8_t)v;
      s->palseq++;
    }
  } else if (a >= 0x2000u) {
    s->nt[(a >> 10) & 3u][a & 0x3FFu] = (uint8_t)v;
  } else if (s->chr[a >> 10] & CHR_RAM) {
    if (!s->ch[a >> 10] && chr_page(s, a >> 10)) return NES_MISS;
    *(uint8_t *)(s->ch[a >> 10] + a) = (uint8_t)v;
  }
  return 0;
}

/* ---------- sound ---------- */

static const uint8_t len_tab[32] = {
    10, 254, 20, 2,  40, 4,  80, 6,  160, 8,  60, 10, 14, 12, 26, 14,
    12, 16,  24, 18, 48, 20, 96, 22, 192, 24, 72, 26, 16, 28, 32, 30};
static const uint16_t noise_tab[16] = {4,   8,   16,  32,  64,  96,   128,  160,
                                       202, 254, 380, 508, 762, 1016, 2034, 4068};
static const uint16_t dmc_tab[16] = {428, 380, 340, 320, 286, 254, 226, 214,
                                     190, 160, 142, 128, 106, 84,  72,  54};

/* Where the sweep is taking a square. Over 0x7FF it's silent. */
static uint32_t sweep_to(const struct nes_ch *c, uint32_t i) {
  uint32_t d = (uint32_t)c->per >> (c->sw & 7u);
  if (c->sw & 8u) return c->per - d - (i == 0u && c->per >= d + 1u ? 1u : 0u);
  return c->per + d;
}

static void snd_quarter(struct nes *s) {
  uint32_t i;
  for (i = 0; i < 4u; i++) {
    struct nes_ch *c = &s->snd[i];
    if (i == 2u) {
      if (c->start) c->vol = c->r0 & 127u;
      else if (c->vol) c->vol--;
      if (!(c->r0 & 128u)) c->start = 0;
    } else if (c->start) {
      c->start = 0;
      c->vol = 15;
      c->div = c->r0 & 15u;
    } else if (c->div) {
      c->div--;
    } else {
      c->div = c->r0 & 15u;
      if (c->vol) c->vol--;
      else if (c->r0 & 32u) c->vol = 15;
    }
  }
}

static void snd_half(struct nes *s) {
  uint32_t i, to;
  snd_quarter(s);
  for (i = 0; i < 4u; i++) {
    struct nes_ch *c = &s->snd[i];
    if (c->len && !(c->r0 & (i == 2u ? 128u : 32u))) c->len--;
    if (i < 2u) {
      to = sweep_to(c, i);
      if (!c->swd && (c->sw & 128u) && (c->sw & 7u) && c->per >= 8u &&
          to < 0x800u)
        c->per = (uint16_t)to;
      if (!c->swd || c->swr) {
        c->swd = (c->sw >> 4) & 7u;
        c->swr = 0;
      } else {
        c->swd--;
      }
    }
  }
}

/*
 * Makes the samples up to number `to` of this frame. Each channel goes over
 * them on its own with its counters in registers, and adds its level times
 * what it's worth (the chip's mixer, near enough a straight line). A sample of
 * a square or the triangle is the average over its time and not the level at
 * one moment: a high note would whistle otherwise.
 */
static NES_OUT void snd_make(struct nes *s, uint32_t to) {
  const uint32_t n0 = s->smp, k = s->dup, st = NES_STEP * k, w = st >> 8;
  uint16_t *const o = (uint16_t *)s->out + n0 * k;
  uint32_t i, j, n, ph, q, g, pos;
  struct nes_ch *c;
  if (to > NES_SAMPLES) to = NES_SAMPLES;
  if (to <= n0) return;
  s->smp = to;
  n = to - n0;
  if (!s->out) {
    s->dn = 0; /* the DMC uses its bytes even when nobody's listening */
    return;
  }
  for (j = 0; j < n; j++) o[j] = 0;

  for (i = 0; i < 2u; i++) {
    /* The four duties, a step a bit. */
    const uint32_t d = (0xF91E0602u >> (((uint32_t)s->snd[i].r0 >> 6) * 8u));
    c = &s->snd[i];
    g = (c->r0 & 16u) ? c->r0 & 15u : c->vol;
    if (!c->len || !g || c->per < 8u || sweep_to(c, i) > 0x7FFu) continue;
    g = (g * 512u << 16) / w;
    q = (c->per + 1u) * (6u << 8);
    ph = c->ph;
    pos = c->pos;
    for (j = 0; j < n; j++) {
      uint32_t r = st, hi = 0;
      while (ph <= r) {
        r -= ph;
        if ((d >> (pos & 7u)) & 1u) hi += ph;
        pos++;
        ph = q;
      }
      ph -= r;
      if ((d >> (pos & 7u)) & 1u) hi += r;
      o[j] = (uint16_t)(o[j] + (((hi >> 8) * g) >> 16));
    }
    c->ph = ph;
    c->pos = (uint8_t)(pos & 7u);
  }

  /* The triangle holds its level when it's stopped. Notes too high to hear
   * stop it here too: some games use those for silence. */
  c = &s->snd[2];
  ph = c->ph;
  pos = c->pos;
  if (c->len && c->vol && c->per > 1u) {
    q = (c->per + 1u) * (3u << 8);
    g = (580u << 16) / w;
    for (j = 0; j < n; j++) {
      uint32_t r = st, hi = 0;
      while (ph <= r) {
        r -= ph;
        hi += (ph >> 8) * ((pos & 16u) ? pos & 15u : 15u - (pos & 15u));
        pos++;
        ph = q;
      }
      ph -= r;
      hi += (r >> 8) * ((pos & 16u) ? pos & 15u : 15u - (pos & 15u));
      o[j] = (uint16_t)(o[j] + ((hi * g) >> 16));
    }
    c->ph = ph;
    c->pos = (uint8_t)(pos & 31u);
  } else {
    g = ((pos & 16u) ? pos & 15u : 15u - (pos & 15u)) * 580u;
    for (j = 0; j < n; j++) o[j] = (uint16_t)(o[j] + g);
  }

  c = &s->snd[3];
  g = ((c->r0 & 16u) ? c->r0 & 15u : c->vol) * 336u;
  if (c->len && g) {
    const uint32_t tap = (c->sw & 128u) ? 6u : 1u;
    uint32_t l = s->lfsr;
    q = (uint32_t)noise_tab[c->sw & 15u] * (3u << 8);
    ph = c->ph;
    for (j = 0; j < n; j++) {
      uint32_t r = st, lim = 0;
      /* Past a few steps a sample it's noise all the same. */
      while (ph <= r && lim++ < 6u) {
        r -= ph;
        l = (l >> 1) | (((l ^ (l >> tap)) & 1u) << 14);
        ph = q;
      }
      ph = ph > r ? ph - r : q;
      if (!(l & 1u)) o[j] = (uint16_t)(o[j] + g);
    }
    s->lfsr = (uint16_t)l;
    c->ph = ph;
  }

  if (s->dn || s->dbits || s->dlev) {
    uint32_t b = s->dbits, sh = s->dsh, lev = s->dlev;
    q = (uint32_t)dmc_tab[s->dr0 & 15u] * (3u << 8);
    ph = s->dphase;
    for (j = 0; j < n; j++) {
      /* Its bytes come at the game's speed, so this one isn't stretched. */
      uint32_t r = NES_STEP;
      while (ph <= r) {
        r -= ph;
        ph = q;
        if (!b && s->dn) {
          sh = s->dbuf[0];
          s->dbuf[0] = s->dbuf[1];
          s->dn--;
          b = 8;
        }
        if (b) {
          b--;
          if (sh & 1u) {
            if (lev < 126u) lev += 2u;
          } else if (lev > 1u) {
            lev -= 2u;
          }
          sh >>= 1;
        }
      }
      ph -= r;
      o[j] = (uint16_t)(o[j] + lev * 228u);
    }
    s->dphase = ph;
    s->dbits = (uint8_t)b;
    s->dsh = (uint8_t)sh;
    s->dlev = (uint8_t)lev;
  }

  /* The console's own output has no deep bass either (90 Hz). Then the
   * copies, from the end so that nothing is written over before its turn. */
  {
    int16_t *const z = (int16_t *)o;
    int32_t lp = s->lp, v;
    for (j = 0; j < n; j++) {
      v = ((int32_t)o[j] << 8) - lp;
      lp += v >> 5;
      v >>= 8;
      z[j] = (int16_t)(v > 32767 ? 32767 : v < -32768 ? -32768 : v);
    }
    s->lp = lp;
    if (k > 1u)
      for (i = n; i--;)
        for (j = k; j--;) z[i * k + j] = z[i];
  }
}

/* The sound up to now: its samples, and the steps of its sequencer. */
static NES_OUT void snd_sync(struct nes *s, int32_t now) {
  static const uint16_t at[5] = {7458, 14914, 22372, 29830, 37282};
  while (s->seq_t <= now) {
    const int32_t t = s->seq_t;
    const uint32_t q = s->seq, five = s->fmode & 2u;
    if (t > s->snd0)
      snd_make(s, (uint32_t)(((t - s->snd0) << 8) / (int32_t)NES_STEP));
    /* Five steps are the first three, an empty one, and the last. */
    if (q & 1u) snd_half(s);
    else snd_quarter(s);
    if (q == 3u) {
      s->seq = 0;
      s->seq_t = t + 7458 * 3;
      if (!s->fmode) irq_up(s, IRQ_FRAME, t - 3);
    } else {
      s->seq = (uint8_t)(q + 1u);
      s->seq_t = t + (at[q == 2u && five ? 4u : q + 1u] - at[q]) * 3;
    }
  }
  if (now > s->snd0)
    snd_make(s, (uint32_t)(((now - s->snd0) << 8) / (int32_t)NES_STEP));
}

static void dmc_start(struct nes *s) {
  s->dcur = (uint16_t)(0xC000u + s->daddr * 64u);
  s->dleft = (uint16_t)(s->dlen * 16u + 1u);
}

/* The DMC has room for a byte: here's the next. Its output counts eight bits
 * whether it has any or not, and dout is when the next eight begin. */
static NES_OUT int dmc_event(struct nes *s) {
  const int32_t p8 = (int32_t)dmc_tab[s->dr0 & 15u] * 24, t = s->dmc_t;
  const uint32_t i = s->dcur >> 10;
  if (!s->rd[i] && cpu_page(s, i) < 0) return NES_MISS;
  snd_sync(s, t);
  if (s->dn < 2u) s->dbuf[s->dn++] = PB(s->rd[i] + s->dcur);
  s->dcur = s->dcur == 0xFFFFu ? 0x8000u : (uint16_t)(s->dcur + 1u);
  s->left -= 12;
  if (!--s->dleft) {
    if (s->dr0 & 64u) dmc_start(s);
    else if (s->dr0 & 128u) irq_up(s, IRQ_DMC, t);
  }
  if (s->dout <= t) s->dout += ((t - s->dout) / p8 + 1) * p8;
  s->dmc_t = s->dleft ? s->dout : NES_INF;
  return 0;
}

static void snd_write(struct nes *s, uint32_t a, uint32_t v) {
  const int32_t now = NOW(s);
  uint32_t i = (a >> 2) & 7u;
  snd_sync(s, now);
  if (a < 0x4010u) {
    struct nes_ch *c = &s->snd[i];
    switch (a & 3u) {
    case 0:
      c->r0 = (uint8_t)v;
      break;
    case 1:
      if (i < 2u) {
        c->sw = (uint8_t)v;
        c->swr = 1;
      }
      break;
    case 2:
      if (i == 3u) c->sw = (uint8_t)v;
      else c->per = (uint16_t)((c->per & 0x700u) | v);
      break;
    default:
      if (i != 3u) c->per = (uint16_t)((c->per & 255u) | ((v & 7u) << 8));
      if (s->en & (1u << i)) c->len = len_tab[v >> 3];
      c->start = 1;
      if (i < 2u) c->pos = 0;
      break;
    }
    return;
  }
  switch (a) {
  case 0x4010:
    if (s->dout > now) {
      /* The bits it still has to go are at the new rate. */
      const int32_t p0 = (int32_t)dmc_tab[s->dr0 & 15u] * 3;
      const int32_t k = (s->dout - now - 1) / p0;
      const int32_t o = s->dout;
      s->dout += k * ((int32_t)dmc_tab[v & 15u] * 3 - p0);
      if (s->dmc_t == o) s->dmc_t = s->dout;
    }
    s->dr0 = (uint8_t)v;
    if (!(v & 128u)) s->irq &= (uint8_t)~IRQ_DMC;
    break;
  case 0x4011:
    s->dlev = v & 127u;
    break;
  case 0x4012:
    s->daddr = (uint8_t)v;
    break;
  case 0x4013:
    s->dlen = (uint8_t)v;
    break;
  case 0x4015:
    s->en = (uint8_t)v;
    for (i = 0; i < 4u; i++)
      if (!(v & (1u << i))) s->snd[i].len = 0;
    s->irq &= (uint8_t)~IRQ_DMC;
    if (!(v & 16u)) {
      s->dleft = 0;
      s->dmc_t = NES_INF;
    } else if (!s->dleft) {
      dmc_start(s);
      /* At once, unless it still has a byte it hasn't begun. */
      s->dmc_t = s->dout > now ? s->dout : now;
    }
    break;
  case 0x4017: {
    /* The sequencer starts again a few cycles on, on an even one. */
    const uint32_t odd = ((uint32_t)(now + (int32_t)s->dph) / 3u) & 1u;
    s->fmode = (uint8_t)(v >> 6);
    if (v & 64u) s->irq &= (uint8_t)~IRQ_FRAME;
    s->seq = 0;
    s->seq_t = now + (int32_t)(7458u + 1u + odd) * 3;
    if (v & 128u) snd_half(s);
    break;
  }
  default:
    break;
  }
}

/* ---------- drawing ---------- */

/* The scroll register one line down. */
static void inc_y(struct nes *s) {
  uint32_t v = s->v, y;
  if ((v & 0x7000u) != 0x7000u) {
    v += 0x1000u;
  } else {
    y = v & 0x3E0u;
    v &= 0xFFFu;
    if (y == 0x3A0u) v ^= 0xBA0u;
    else if (y == 0x3E0u) v ^= 0x3E0u;
    else v += 0x20u;
  }
  s->v = (uint16_t)v;
}

/* MMC2 and MMC4 change pattern table when they see tile FD or FE fetched. */
static NES_OUT void latch_set(struct nes *s, uint32_t a) {
  uint32_t t = (a >> 4) & 255u, h = (a >> 12) & 1u, i;
  if (t != 0xFDu && t != 0xFEu) return;
  s->latch[h] = (uint8_t)(t - 0xFDu);
  t = s->m[h * 2u + s->latch[h]] * 4u;
  for (i = 0; i < 4u; i++) {
    uint32_t p = (t + i) % s->nchr;
    if (s->chr[h * 4u + i] != p) {
      s->chr[h * 4u + i] = (uint16_t)p;
      s->ch[h * 4u + i] = 0;
    }
  }
}

/* 256 pixels of background as 32 words of eight nibbles, the first pixel
 * lowest. A nibble is the tile's palette and the pixel: 0, 4, 8 and 12 are
 * all the backdrop. sp has a byte's bits spread over a word's nibbles. */
NES_IN int bg_make(struct nes *s, uint32_t *o, const uint32_t *sp,
                   const int lat) {
  const uint32_t v = s->v, row = v & 0x3E0u, at = 0x3C0u | ((v >> 4) & 0x38u);
  const uint32_t ash = (v >> 4) & 4u, sh = s->fx * 4u, sl = 31u - sh;
  const uint32_t pt = ((s->ctrl & 0x10u) << 8) | (v >> 12);
  uint32_t cx = v & 31u, nt = (v >> 10) & 3u, i, a, w, prev = 0, pa;
  const uint8_t *n = s->nt[nt];
  uintptr_t p;
  pa = ((n[at | (cx >> 2)] >> (ash | (cx & 2u))) & 3u) * 0x44444444u;
  for (i = 0; i < 33u; i++) {
    a = pt + ((uint32_t)n[row | cx] << 4);
    p = s->ch[a >> 10];
    if (!p) {
      if (chr_page(s, a >> 10)) return NES_MISS;
      p = s->ch[a >> 10];
    }
    p += a;
    w = sp[PB(p)] | (sp[PB(p + 8)] << 1) | pa;
    if (lat) latch_set(s, a);
    if (i) o[i - 1u] = (prev >> sh) | ((w << 1) << sl);
    prev = w;
    cx++;
    if (!(cx & 1u)) {
      if (cx == 32u) {
        cx = 0;
        n = s->nt[nt ^ 1u];
      }
      pa = ((n[at | (cx >> 2)] >> (ash | (cx & 2u))) & 3u) * 0x44444444u;
    }
  }
  return 0;
}

static NES_OUT int bg_line(struct nes *s, uint32_t *o, const uint32_t *sp) {
  return bg_make(s, o, sp, 0);
}
static NES_COLD int bg_line_latch(struct nes *s, uint32_t *o,
                                  const uint32_t *sp) {
  return bg_make(s, o, sp, 1);
}

/* Which sprites start on which line, after OAM has changed: a list a line,
 * and the first line that has more than eight. */
static NES_OUT void oam_sort(struct nes *s) {
  int8_t n[256 + 16];
  const uint32_t h = (s->ctrl & 32u) ? 16u : 8u;
  uint32_t i, y;
  int32_t c = 0;
  memset(s->head, 0xFF, sizeof s->head);
  memset(n, 0, sizeof n);
  for (i = 64; i--;) {
    y = s->oam[i * 4u];
    s->next[i] = s->head[y];
    s->head[y] = (uint8_t)i;
    n[y]++;
    n[y + h]--;
  }
  s->ovl = 255;
  for (i = 0; i < 240u; i++) {
    c += n[i];
    if (c > 8) {
      s->ovl = (uint8_t)i;
      break;
    }
  }
  s->odirty = 0;
}

/* Where a row of a sprite is in the pattern tables. */
static uint32_t spr_addr(const struct nes *s, const uint8_t *e, uint32_t row) {
  if (s->ctrl & 32u) {
    if (e[2] & 128u) row ^= 15u;
    return ((e[1] & 1u) << 12) | ((uint32_t)(e[1] & 0xFEu) << 4) |
           ((row & 8u) << 1) | (row & 7u);
  }
  if (e[2] & 128u) row ^= 7u;
  return ((s->ctrl & 8u) << 9) | ((uint32_t)e[1] << 4) | row;
}

/* The sprites of a line over its background: o gets a nibble for each pixel
 * that shows one (never 0), and 0 where none does. 1 if there were any. */
static NES_OUT int spr_line(struct nes *s, uint32_t ln, const uint32_t *bg,
                            uint32_t *o, const uint32_t *sp) {
  const uint32_t h = (s->ctrl & 32u) ? 16u : 8u;
  uint32_t m0 = 0, m1 = 0, occ[33], i, k, n;
  if (s->odirty) oam_sort(s);
  /* A sprite shows on the h lines after the one in its first byte. */
  for (i = ln > h ? ln - h : 0u; i < ln; i++)
    for (k = s->head[i]; k < 64u; k = s->next[k]) {
      if (k < 32u) m0 |= 1u << k;
      else m1 |= 1u << (k - 32u);
    }
  if (!(m0 | m1)) return 0;
  memset(occ, 0, sizeof occ);
  memset(o, 0, 32u * 4u);
  for (n = 0; n < 8u; n++) {
    const uint8_t *e;
    uint32_t a, w, q, at, sh, j, half;
    uintptr_t p;
    if (m0) {
      k = (uint32_t)__builtin_ctz(m0);
      m0 &= m0 - 1u;
    } else if (m1) {
      k = 32u + (uint32_t)__builtin_ctz(m1);
      m1 &= m1 - 1u;
    } else {
      break;
    }
    e = s->oam + k * 4u;
    a = spr_addr(s, e, ln - 1u - e[0]);
    p = s->ch[a >> 10];
    if (!p) {
      if (chr_page(s, a >> 10)) return NES_MISS;
      p = s->ch[a >> 10];
    }
    w = PB(p + a);
    q = PB(p + a + 8u);
    if (s->latch[0] != 255u) latch_set(s, a);
    if (!(w | q)) continue;
    at = e[2];
    if (at & 64u) {
      w = __builtin_bitreverse32(w) >> 24;
      q = __builtin_bitreverse32(q) >> 24;
    }
    w = sp[w] | (sp[q] << 1);
    q = ((w | (w >> 1)) & 0x11111111u) * 15u;
    w |= q & ((at & 3u) * 0x44444444u);
    j = e[3] >> 3;
    sh = (e[3] & 7u) * 4u;
    /* The first sprite with a pixel somewhere keeps the place, also when the
     * background then hides it. */
    for (half = 0; half < 2u && j < 32u; half++, j++) {
      const uint32_t ww = half ? (w >> 1) >> (31u - sh) : w << sh;
      uint32_t mm = half ? (q >> 1) >> (31u - sh) : q << sh;
      mm &= ~occ[j];
      occ[j] |= mm;
      if (at & 32u) mm &= ~(((bg[j] | (bg[j] >> 1)) & 0x11111111u) * 15u);
      o[j] |= ww & mm;
    }
  }
  if (!(s->mask & 4u)) o[0] = 0;
  return 1;
}

/* Where on this line sprite 0 first meets the background: its x, 255 for
 * nowhere, or NES_MISS. Kept for the line, as a game asks over and over. */
static NES_OUT int s0_find(struct nes *s) {
  const uint32_t ln = s->line, v = s->v;
  uint32_t a, b, x, i, hit = 0, fx, c, n;
  int lo, hi;
  if (s->s0l == ln) return s->s0x;
  a = spr_addr(s, s->oam, ln - 1u - s->oam[0]);
  lo = ppu_read(s, a);
  hi = ppu_read(s, a + 8u);
  if (lo < 0 || hi < 0) return NES_MISS;
  b = (uint32_t)(lo | hi);
  if (s->oam[2] & 64u) b = __builtin_bitreverse32(b) >> 24;
  x = s->oam[3];
  if (b) {
    fx = (v & 31u) * 8u + s->fx + x;
    for (i = 0; i < 2u; i++) {
      c = (fx >> 3) + i;
      n = (v >> 10) & 3u;
      if (c & 32u) n ^= 1u;
      a = ((s->ctrl & 0x10u) << 8) | (v >> 12) |
          ((uint32_t)s->nt[n][(v & 0x3E0u) | (c & 31u)] << 4);
      lo = ppu_read(s, a);
      hi = ppu_read(s, a + 8u);
      if (lo < 0 || hi < 0) return NES_MISS;
      hit = (hit << 8) | (uint32_t)(lo | hi);
    }
    b &= (hit >> (8u - (fx & 7u))) & 255u;
    if (x < 8u && (s->mask & 6u) != 6u) b &= 255u >> (8u - x);
  }
  s->s0x = 255;
  if (b) {
    x += (uint32_t)__builtin_clz(b) - 24u;
    if (x < 255u) s->s0x = (uint8_t)x;
  }
  s->s0l = (uint8_t)ln;
  return s->s0x;
}

/* Is sprite 0 on this line, and not hit yet this frame? */
static int s0_near(const struct nes *s) {
  return !(s->st & 0x40u) && (s->mask & 0x18u) == 0x18u && s->line < 240u &&
         (uint32_t)(s->line - 1u - s->oam[0]) < ((s->ctrl & 32u) ? 16u : 8u);
}

/*
 * Something the picture is made from is about to change. The line the beam
 * is on is drawn first, as it was, when the beam is far enough along it. A
 * game changes things between two lines, and is often a little late.
 */
static int touch(struct nes *s) {
  s->s0l = 255;
  if (s->draw && s->line < 240u && s->rend != s->line &&
      NOW(s) - (int32_t)s->line * NES_LINE > 120) {
    if (nes_row(s, s->line)) return NES_MISS;
    s->rend = s->line;
  }
  return 0;
}

/* ---------- cartridge boards ---------- */

static void set_mir(struct nes *s, uint32_t m) {
  /* Which of the two tables is in each of the four places, a bit each. */
  static const uint8_t t[4] = {0x0, 0xF, 0xA, 0xC};
  uint32_t i;
  if (s->hmir == M_FOUR) return;
  s->mir = (uint8_t)m;
  for (i = 0; i < 4u; i++)
    s->nt[i] = s->vram + (((uint32_t)t[m & 3u] >> i) & 1u) * 0x400u;
}

static void p8(struct nes *s, uint32_t i, uint32_t b) {
  uint32_t k;
  b %= (uint32_t)s->nprg >> 3;
  if (s->prg[i] == b) return;
  s->prg[i] = (uint16_t)b;
  i = i == 4u ? 24u : 32u + i * 8u;
  for (k = 0; k < 8u; k++) s->rd[i + k] = 0;
  s->remap = 1;
}
static void p16(struct nes *s, uint32_t i, uint32_t b) {
  p8(s, i * 2u, b * 2u);
  p8(s, i * 2u + 1u, b * 2u + 1u);
}
static void p32(struct nes *s, uint32_t b) {
  p16(s, 0, b * 2u);
  p16(s, 1, b * 2u + 1u);
}
/* n pages of 1 KB from page b of the pictures, at i. */
static void cset(struct nes *s, uint32_t i, uint32_t b, uint32_t n) {
  uint32_t p;
  for (; n--; i++, b++) {
    p = b;
    if (!s->nchr || (s->mapper == 119u && (b & 0x40u))) p = CHR_RAM | (b & 7u);
    else if (p >= s->nchr) p %= s->nchr;
    if (s->chr[i] != p) {
      s->chr[i] = (uint16_t)p;
      s->ch[i] = 0;
    }
  }
}

static void mmc1_set(struct nes *s) {
  const uint32_t c = s->m[0], b = s->m[3] & 15u;
  const uint32_t o = s->nprg > 256u ? s->m[1] & 16u : 0u;
  set_mir(s, c & 3u);
  if (c & 16u) {
    cset(s, 0, s->m[1] * 4u, 4);
    cset(s, 4, s->m[2] * 4u, 4);
  } else {
    cset(s, 0, (s->m[1] & 0x1Eu) * 4u, 8);
  }
  if (!(c & 8u)) {
    p32(s, (b | o) >> 1);
  } else if (c & 4u) {
    p16(s, 0, b | o);
    p16(s, 1, 15u | o);
  } else {
    p16(s, 0, o);
    p16(s, 1, b | o);
  }
}

/* m[0] to m[7] are the bank registers and m[8] the one that picks them. */
static void mmc3_set(struct nes *s) {
  const uint32_t x = (s->m[8] & 128u) ? 4u : 0u, y = (s->m[8] & 64u) ? 2u : 0u;
  uint32_t i;
  cset(s, x, s->m[0] & 0xFEu, 2);
  cset(s, x + 2u, s->m[1] & 0xFEu, 2);
  for (i = 0; i < 4u; i++) cset(s, (x ^ 4u) + i, s->m[2u + i], 1);
  p8(s, y, s->m[6]);
  p8(s, 1, s->m[7]);
  p8(s, y ^ 2u, ((uint32_t)s->nprg >> 3) - 2u);
  if (s->mapper == 118u)
    for (i = 0; i < 4u; i++)
      s->nt[i] = s->vram +
                 ((uint32_t)(x ? s->m[2u + i] : s->m[i >> 1]) >> 7) * 0x400u;
}

/* m[9] latch, m[10] counter, m[11] reload, m[12] on. */
static void mmc3_clock(struct nes *s, int32_t t) {
  if (!s->m[10] || s->m[11]) s->m[10] = s->m[9];
  else s->m[10]--;
  s->m[11] = 0;
  if (!s->m[10] && s->m[12]) irq_up(s, IRQ_MAP, t);
}

/* A rise of the PPU's address line 12 that the CPU causes itself, which it
 * only does while nothing is being drawn. */
static void a12_to(struct nes *s, uint32_t a) {
  if (s->a12 == 255u || (s->line < 240u && (s->mask & 0x18u))) return;
  a = (a >> 12) & 1u;
  if (a && !s->a12) {
    mmc3_clock(s, NOW(s));
    resched(s);
  }
  s->a12 = (uint8_t)a;
}

/* FME-7: m[0] to m[7] pictures, m[8] to m[11] program, m[16] the register
 * picked, m[13] control, m[14] and m[15] the counter, counted from mt. */
static void fme7_sync(struct nes *s, int32_t now) {
  uint32_t c = s->m[14] | ((uint32_t)s->m[15] << 8), n;
  if (s->m[13] & 128u) {
    n = (uint32_t)(now - s->mt) / 3u;
    c -= n;
    s->mt += (int32_t)(n * 3u);
    s->m[14] = (uint8_t)c;
    s->m[15] = (uint8_t)(c >> 8);
  } else {
    s->mt = now;
  }
  s->map_t = (s->m[13] & 0x81u) == 0x81u
                 ? s->mt + (int32_t)((c & 0xFFFFu) + 1u) * 3
                 : NES_INF;
}

static void fme7_write(struct nes *s, uint32_t i, uint32_t v) {
  static const uint8_t mt[4] = {M_VERT, M_HORZ, M_ONE_A, M_ONE_B};
  const int32_t now = NOW(s);
  uint8_t *m = s->m;
  uint32_t k;
  if (i < 2u) {
    m[16] = v & 15u;
    return;
  }
  if (i > 3u) return;
  i = m[16];
  if (i < 8u) {
    cset(s, i, v, 1);
  } else if (i == 8u) {
    m[8] = (uint8_t)v;
    for (k = 24; k < 32u; k++) s->rd[k] = s->wr[k] = 0;
    s->prg[4] = PRG_RAM;
    s->remap = 1;
    if (!(v & 64u)) p8(s, 4, v & 63u);
  } else if (i < 12u) {
    p8(s, i - 9u, v & 63u);
  } else if (i == 12u) {
    set_mir(s, mt[v & 3u]);
  } else {
    fme7_sync(s, now);
    m[i] = (uint8_t)v;
    if (i == 13u) s->irq &= (uint8_t)~IRQ_MAP;
    fme7_sync(s, now);
    resched(s);
  }
}

static NES_OUT int map_write(struct nes *s, uint32_t a, uint32_t v) {
  uint8_t *m = s->m;
  uint32_t i = (a >> 12) & 7u;
  if (touch(s)) return NES_MISS;
  switch (s->mapper) {
  case 1:
    /* Five writes of a bit each. m[4] is the shift register, with a 1 in
     * front that comes out on the fifth. */
    if (v & 128u) {
      m[4] = 16;
      m[0] |= 12u;
    } else {
      i = m[4] & 1u;
      m[4] = (uint8_t)((m[4] >> 1) | ((v & 1u) << 4));
      if (!i) break;
      m[(a >> 13) & 3u] = m[4];
      m[4] = 16;
    }
    mmc1_set(s);
    break;
  case 2:
    p16(s, 0, v);
    break;
  case 94:
    p16(s, 0, v >> 2);
    break;
  case 180:
    p16(s, 1, v);
    break;
  case 3:
    cset(s, 0, v * 8u, 8);
    break;
  case 4:
  case 118:
  case 119:
  case 206:
    i = (i & 6u) | (a & 1u);
    if (s->mapper == 206u) {
      if (i > 1u) break;
      if (!i) v &= 7u;
    }
    if (i == 0u) {
      m[8] = (uint8_t)v;
      mmc3_set(s);
    } else if (i == 1u) {
      m[m[8] & 7u] = (uint8_t)v;
      mmc3_set(s);
    } else if (i == 2u) {
      if (s->mapper != 118u) set_mir(s, M_VERT + (v & 1u));
    } else if (i == 4u) {
      m[9] = (uint8_t)v;
    } else if (i == 5u) {
      m[10] = 0;
      m[11] = 1;
    } else if (i == 6u) {
      m[12] = 0;
      s->irq &= (uint8_t)~IRQ_MAP;
    } else if (i == 7u) {
      m[12] = 1;
    }
    break;
  case 7:
    p32(s, v & 15u);
    set_mir(s, (v >> 4) & 1u);
    break;
  case 9:
  case 10:
    if (i == 2u) {
      if (s->mapper == 9u) p8(s, 0, v & 15u);
      else p16(s, 0, v & 15u);
    } else if (i == 7u) {
      set_mir(s, M_VERT + (v & 1u));
    } else if (i > 2u) {
      m[i - 3u] = v & 31u;
      i = (i - 3u) >> 1;
      cset(s, i * 4u, m[i * 2u + s->latch[i]] * 4u, 4);
    }
    break;
  case 11:
    p32(s, v & 15u);
    cset(s, 0, (v >> 4) * 8u, 8);
    break;
  case 34:
    if (s->nchr <= 8u) p32(s, v);
    break;
  case 66:
    p32(s, (v >> 4) & 3u);
    cset(s, 0, (v & 3u) * 8u, 8);
    break;
  case 69:
    fme7_write(s, i, v);
    break;
  case 71:
    if (a >= 0xC000u) p16(s, 0, v);
    else if ((a & 0xF000u) == 0x9000u) set_mir(s, (v >> 4) & 1u);
    break;
  default:
    break;
  }
  return 0;
}

/* Writes between the console's own registers and 0x8000, some of which a
 * board sees. */
static int low_write(struct nes *s, uint32_t a, uint32_t v) {
  uint8_t *p;
  if ((s->mapper == 79u && (a & 0xE100u) == 0x4100u) ||
      (s->mapper == 87u && a >= 0x6000u) ||
      (s->mapper == 34u && s->nchr > 8u && a >= 0x7FFDu)) {
    if (touch(s)) return NES_MISS;
    if (s->mapper == 79u) {
      p32(s, (v >> 3) & 1u);
      cset(s, 0, (v & 7u) * 8u, 8);
    } else if (s->mapper == 87u) {
      cset(s, 0, (((v & 1u) << 1) | ((v >> 1) & 1u)) * 8u, 8);
    } else if (a == 0x7FFDu) {
      p32(s, v & 1u);
    } else {
      cset(s, (a - 0x7FFEu) * 4u, (v & 15u) * 4u, 4);
    }
  }
  if (a < 0x6000u || s->prg[4] != PRG_RAM) return 0;
  if (s->mapper == 69u && (s->m[8] & 0xC0u) != 0xC0u) return 0;
  p = nes_wram(s, (a >> 10) & 7u, 1);
  if (p) {
    p[a & 0x3FFu] = (uint8_t)v;
    s->wr[a >> 10] = s->rd[a >> 10] = (uintptr_t)p - (a & 0xFC00u);
  }
  return 0;
}

/* ---------- the CPU's side of everything that isn't memory ---------- */

/* Reads and writes happen in the last cycle of their instruction, whose time
 * is already off `left`. */
static int ppu_event(struct nes *s);

/* What the PPU does by itself happens at its own time, and not after the
 * instruction that's reading its flags or writing its registers. The end of
 * line 239 is the end of a frame, and that's for nes_run. */
static int catch_up(struct nes *s, int32_t now) {
  while (s->line != 239u && now >= s->ppu_t + (s->line == 240u ? 2 : 0)) {
    if (ppu_event(s)) return NES_MISS;
    resched(s);
    /* A new frame sets the clock back, and now is still by the old one: it
     * would run every line up to 239 at once. */
    if (!s->line) break;
  }
  return 0;
}

static NES_OUT int io_read(struct nes *s, uint32_t a) {
  const int32_t now = NOW(s) - 2;
  uint32_t v, i;
  int r;
  if (a >= 0x4000u) {
    if (a == 0x4015u) {
      snd_sync(s, now);
      /* The frame's IRQ goes up in three cycles in a row, the first of them
       * before the channels are clocked. */
      i = s->seq == 3u && !s->fmode && now >= s->seq_t - 3;
      v = i || (s->irq & IRQ_FRAME) ? 64u : 0u;
      if (s->irq & IRQ_DMC) v |= 128u;
      if (s->dleft) v |= 16u;
      for (i = 0; i < 4u; i++)
        if (s->snd[i].len) v |= 1u << i;
      if (s->seq || s->seq_t - now <= 7458 * 3 - 3)
        s->irq &= (uint8_t)~IRQ_FRAME;
      resched(s);
      return (int)v;
    }
    if (a == 0x4016u) {
      if (s->strobe) s->jsh = s->joy;
      v = 0x40u | (s->jsh & 1u);
      s->jsh = (uint8_t)((s->jsh >> 1) | 128u);
      return (int)v;
    }
    if (a == 0x4017u) return 0x40;
    return (int)(a >> 8);
  }
  switch (a & 7u) {
  case 2:
    if (s0_near(s)) {
      r = s0_find(s);
      if (r < 0) return r;
      if (r < 255 && now >= (int32_t)s->line * NES_LINE + r + 2)
        s->st |= 0x40u;
    }
    if (s->line >= 240u) catch_up(s, now);
    v = s->st;
    if (s->line == 240u && now >= s->ppu_t - 1) {
      /* Right as the flag goes up. It's read as down just before, and either
       * way this frame has no flag and no NMI (bit 0 tells ppu_event). */
      if (now >= s->ppu_t) v |= 128u;
      s->st |= 1u;
    }
    v = (v & 0xE0u) | (s->ob & 31u);
    s->st &= 0x7Fu;
    s->w = 0;
    break;
  case 4:
    v = s->oam[s->oama];
    break;
  case 7:
    a = s->v & 0x3FFFu;
    r = ppu_read(s, a);
    if (r < 0) return r;
    if (a >= 0x3F00u) {
      v = s->pal[a & ((a & 3u) ? 31u : 15u)];
      if (s->mask & 1u) v &= 0x30u;
      v |= s->ob & 0xC0u;
    } else {
      v = s->buf;
    }
    s->buf = (uint8_t)r;
    /* MMC2 and MMC4 see this read as well, not only the ones for drawing. */
    if (a < 0x2000u && (a & 8u) && s->latch[0] != 255u) latch_set(s, a);
    s->v = (uint16_t)((s->v + ((s->ctrl & 4u) ? 32u : 1u)) & 0x7FFFu);
    a12_to(s, s->v);
    break;
  default:
    v = s->ob;
    break;
  }
  s->ob = (uint8_t)v;
  return (int)v;
}

static NES_OUT int ppu_reg(struct nes *s, uint32_t a, uint32_t v) {
  uint32_t o;
  a &= 7u;
  if ((a < 2u || a == 5u || a == 6u) &&
      (catch_up(s, NOW(s) - (s->line == 241u ? 1 : 2)) || touch(s)))
    return NES_MISS;
  switch (a) {
  case 0:
    o = s->ctrl;
    s->ctrl = (uint8_t)v;
    s->t = (uint16_t)((s->t & 0x73FFu) | ((v & 3u) << 10));
    if ((o ^ v) & 32u) s->odirty = 1;
    if ((v & ~o & 128u) && (s->st & 128u)) {
      s->nmi = 1;
      poke(s, NOW(s) + 1);
      resched(s);
    }
    break;
  case 1:
    if ((s->mask ^ v) & 0xE1u) s->palseq++;
    s->mask = (uint8_t)v;
    break;
  case 3:
    s->oama = (uint8_t)v;
    break;
  case 4:
    if ((s->oama & 3u) == 2u) v &= 0xE3u;
    s->oam[s->oama++] = (uint8_t)v;
    s->odirty = 1;
    s->s0l = 255;
    break;
  case 5:
    if (!s->w) {
      s->t = (uint16_t)((s->t & 0x7FE0u) | (v >> 3));
      s->fx = v & 7u;
    } else {
      s->t =
          (uint16_t)((s->t & 0x0C1Fu) | ((v & 7u) << 12) | ((v & 0xF8u) << 2));
    }
    s->w ^= 1u;
    break;
  case 6:
    if (!s->w) {
      s->t = (uint16_t)((s->t & 0xFFu) | ((v & 63u) << 8));
    } else {
      s->t = (uint16_t)((s->t & 0x7F00u) | v);
      s->v = s->t;
      a12_to(s, s->v);
    }
    s->w ^= 1u;
    break;
  case 7:
    if (ppu_write(s, s->v, v)) return NES_MISS;
    s->v = (uint16_t)((s->v + ((s->ctrl & 4u) ? 32u : 1u)) & 0x7FFFu);
    a12_to(s, s->v);
    break;
  default:
    break;
  }
  s->ob = (uint8_t)v;
  return 0;
}

static NES_OUT int io_write(struct nes *s, uint32_t a, uint32_t v) {
  if (a < 0x2000u) {
    s->ram[a & 0x7FFu] = (uint8_t)v;
    return 0;
  }
  if (a < 0x4000u) return ppu_reg(s, a, v);
  if (a >= 0x8000u) return map_write(s, a, v);
  if (a >= 0x4020u) return low_write(s, a, v);
  if (a == 0x4014u) {
    /* 256 bytes of one page to OAM, and the CPU stands still for it. */
    const uint32_t i = v >> 2;
    uint32_t k;
    const uint8_t *p = 0;
    if (!s->rd[i] && cpu_page(s, i) < 0) return NES_MISS;
    if (s->rd[i]) p = (const uint8_t *)(s->rd[i] + (v << 8));
    for (k = 0; k < 256u; k++) s->oam[(s->oama + k) & 255u] = p ? p[k] : 0xFF;
    for (k = 2; k < 256u; k += 4u) s->oam[k] &= 0xE3u;
    s->odirty = 1;
    s->s0l = 255;
    if (((uint32_t)(NOW(s) + (int32_t)s->dph) / 3u) & 1u) s->left -= 3;
    s->left -= 513 * 3;
    return 0;
  }
  if (a == 0x4016u) {
    if (s->strobe && !(v & 1u)) s->jsh = s->joy;
    s->strobe = v & 1u;
    return 0;
  }
  snd_write(s, a, v);
  resched(s);
  return 0;
}

/* ---------- events ---------- */

/* A frame is over: the time starts again from line 0. */
static void rebase(struct nes *s, int32_t n) {
  s->ppu_t -= n;
  s->ev_t -= n;
  s->seq_t -= n;
  s->snd0 -= n;
  s->mt -= n;
  s->dout -= n;
  if (s->dout < -(1 << 24)) s->dout += 1 << 24;
  if (s->dmc_t != NES_INF) s->dmc_t -= n;
  if (s->map_t != NES_INF) s->map_t -= n;
  if (s->int_t != NES_INF) s->int_t -= n;
  s->dph = (s->dph + (uint32_t)n) % 6u;
}

/* The part of a line MMC3's counter sees: where the fetches go from one
 * pattern table to the other, if the background and the sprites have one
 * each. */
static void a12_line(struct nes *s, int32_t t) {
  const uint32_t c = s->ctrl;
  if (s->a12 == 255u) return;
  if ((c & 0x20u) || (c & 0x18u) == 8u) mmc3_clock(s, t + 1);
  else if ((c & 0x18u) == 0x10u) mmc3_clock(s, t + 64 + 1);
}

/* 1 when the frame's picture is finished, NES_MISS, or 0. */
static NES_OUT int ppu_event(struct nes *s) {
  const uint32_t ln = s->line, on = s->mask & 0x18u;
  const int32_t t = s->ppu_t;
  int r;
  if (ln < 240u) {
    if (s0_near(s)) {
      r = s0_find(s);
      if (r < 0) return r;
      if (r < 255) s->st |= 0x40u;
    }
    if (s->draw && s->rend != ln) {
      if (nes_row(s, ln)) return NES_MISS;
      s->rend = (uint8_t)ln;
    }
    if (on) {
      if (s->odirty) oam_sort(s);
      if (s->ovl == ln) s->st |= 0x20u;
      inc_y(s);
      s->v = (uint16_t)((s->v & 0x7BE0u) | (s->t & 0x041Fu));
      a12_line(s, t);
    }
    s->line++;
    s->ppu_t = t + NES_LINE;
    if (ln < 239u) return 0;
    s->ppu_t = 241 * NES_LINE + 1;
    return 1;
  }
  switch (ln) {
  case 240:
    s->line = 241;
    s->ppu_t = 261 * NES_LINE + 1;
    if (s->mapper == 69u) fme7_sync(s, t);
    /* Bit 0 of st: the flag was read in the cycle it went up. */
    if (s->st & 1u) {
      s->st &= 0xFEu;
      break;
    }
    s->st |= 128u;
    if (s->ctrl & 128u) {
      s->nmi = 1;
      poke(s, t + INT_LAG);
    }
    break;
  case 241:
    s->st = 0;
    s->line = 242;
    s->ppu_t = 261 * NES_LINE + 260;
    break;
  case 242:
    if (on) a12_line(s, t);
    s->line = 243;
    s->ppu_t = 261 * NES_LINE + 304;
    break;
  case 243:
    if (on) s->v = s->t;
    s->line = 244;
    s->ppu_t = 261 * NES_LINE + 338;
    break;
  default:
    s->odd ^= 1u;
    s->line = 0;
    s->rend = 255;
    s->ppu_t = NES_FRAME + 260;
    r = NES_FRAME;
    if (s->odd && on) {
      s->ppu_t--;
      r--;
    }
    rebase(s, r);
    break;
  }
  return 0;
}

static uint32_t get_p(const struct nes *s) {
  return ((s->nz & 0x800080u) ? 128u : 0u) | ((s->nz & 255u) ? 0u : 2u) |
         (s->fl & 0x4Cu) | s->cy | 32u;
}
static void set_p(struct nes *s, uint32_t p) {
  s->nz = ((p & 2u) ? 0u : 1u) | ((p & 128u) << 16);
  s->fl = p & 0x4Cu;
  s->cy = p & 1u;
}
static void push(struct nes *s, uint32_t v) {
  s->ram[0x100u + s->sp--] = (uint8_t)v;
}

/* Takes an interrupt through the vector at a. */
static int trap(struct nes *s, uint32_t a, uint32_t pc, uint32_t p) {
  if (!s->rd[63] && cpu_page(s, 63) < 0) return NES_MISS;
  push(s, pc >> 8);
  push(s, pc);
  push(s, p);
  s->fl |= 4u;
  s->pc = (uint16_t)(PB(s->rd[63] + a) | (PB(s->rd[63] + a + 1u) << 8));
  s->left -= 21;
  return 0;
}

/* Whatever is due. 0, 1 at the end of a frame's picture, or NES_MISS with
 * nothing done that doing it again wouldn't do the same. */
static NES_OUT int event(struct nes *s) {
  int r = 0, q;
  while (s->left <= 0 && !r) {
    const int32_t t = s->ev_t;
    if (t == s->ppu_t) {
      q = ppu_event(s);
      if (q < 0) return q;
      r = q;
    } else if (t == s->dmc_t) {
      if (dmc_event(s)) return NES_MISS;
    } else if (t == s->map_t) {
      irq_up(s, IRQ_MAP, t);
      fme7_sync(s, t);
      if (s->map_t <= t) s->map_t = t + 0x10000 * 3;
    } else if (t == s->int_t) {
      if (s->nmi) {
        if (trap(s, 0xFFFAu, s->pc, get_p(s))) return NES_MISS;
        s->nmi = 0;
      } else if (s->irq && (s->late || !(s->fl & 4u))) {
        if (trap(s, 0xFFFEu, s->pc, get_p(s))) return NES_MISS;
      }
      s->late = 0;
      s->int_t = NES_INF;
    } else {
      snd_sync(s, t);
    }
    resched(s);
  }
  return r;
}

/* ---------- the CPU ---------- */

static int cpu_read(struct nes *s, uint32_t a) {
  int r;
  if (s->rd[a >> 10]) return PB(s->rd[a >> 10] + a);
  if (a < 0x6000u) return io_read(s, a);
  r = cpu_page(s, a >> 10);
  if (r < 0) return r;
  return r ? PB(s->rd[a >> 10] + a) : (int)(a >> 8);
}

/* Three bytes of program from pc into eb. 1 when the page is in now and pc
 * isn't at its end, so that the loop can go on as usual. */
static NES_OUT int code_at(struct nes *s, uint32_t pc) {
  uint32_t i, a;
  int r;
  if (!s->rd[pc >> 10] && cpu_page(s, pc >> 10) < 0) return NES_MISS;
  if (s->rd[pc >> 10] && (pc & 1023u) < 1022u) return 1;
  for (i = 0; i < 3u; i++) {
    a = (pc + i) & 0xFFFFu;
    /* What follows a one byte instruction is never used, and reading it
     * must not touch a register. */
    r = i && a >= 0x2000u && a < 0x6000u ? 0 : cpu_read(s, a);
    if (r < 0) return r;
    s->eb[i] = (uint8_t)r;
  }
  return 0;
}

/*
 * One instruction the long way, from its bytes in o: the ones that touch a
 * register or memory that isn't at hand, the ones Nintendo didn't document,
 * and those that can let an interrupt in. The registers are in s. 0, NES_JAM,
 * or NES_MISS with everything as it was.
 */
static NES_COLD int cpu_one(struct nes *s, const uint8_t *o) {
  const int32_t left0 = s->left;
  const uint32_t op = o[0], k = op >> 5, cc = op & 3u, g = (op >> 2) & 7u;
  const uint32_t abs = o[1] | ((uint32_t)o[2] << 8);
  const uint32_t st = k == 4u, rmw = cc >= 2u && (k < 4u || k > 5u);
  /* The index: X, but Y for the loads and stores of X. */
  const uint32_t xi = cc >= 2u && (k == 4u || k == 5u) ? s->y : s->x;
  uint32_t ea = 0, t = 0, n = 2, cy = 2, v = 0, x, imm = 0, ix = 0, c;
  int r;

  switch (op) {
  case 0x00: /* BRK */
    return trap(s, 0xFFFEu, s->pc + 2u, get_p(s) | 16u);
  case 0x40: /* RTI */
    set_p(s, s->ram[0x100u + (uint8_t)(s->sp + 1u)]);
    s->pc = (uint16_t)(s->ram[0x100u + (uint8_t)(s->sp + 2u)] |
                       (s->ram[0x100u + (uint8_t)(s->sp + 3u)] << 8));
    s->sp = (uint8_t)(s->sp + 3u);
    s->late = 0;
    s->left -= 18;
    if (s->irq && !(s->fl & 4u)) poke(s, NOW(s));
    resched(s);
    return 0;
  case 0x28: /* PLP */
  case 0x58: /* CLI */
    if (op == 0x58u) {
      s->fl &= ~4u;
      s->left -= 6;
    } else {
      s->sp++;
      set_p(s, s->ram[0x100u + s->sp]);
      s->left -= 12;
    }
    s->pc++;
    if (s->irq && !(s->fl & 4u)) {
      /* One more instruction first, whatever it does to the flag. */
      s->late = 1;
      poke(s, NOW(s) + 1);
      resched(s);
    }
    return 0;
  case 0x6C: /* JMP (abs), which doesn't carry into the high byte */
    r = cpu_read(s, abs);
    if (r < 0) return r;
    x = (uint32_t)r;
    r = cpu_read(s, (abs & 0xFF00u) | ((abs + 1u) & 255u));
    if (r < 0) return r;
    s->pc = (uint16_t)(x | ((uint32_t)r << 8));
    s->left -= 15;
    return 0;
  default:
    break;
  }

  /* The address. imm 1 is a number in the instruction, 2 is nothing. */
  switch (g) {
  case 0:
    if (cc & 1u) {
      x = (o[1] + s->x) & 255u;
      ea = s->ram[x] | ((uint32_t)s->ram[(x + 1u) & 255u] << 8);
      cy = 6;
    } else {
      if (cc == 2u && !(op & 128u)) return NES_JAM;
      imm = 1;
    }
    break;
  case 1:
    ea = o[1];
    cy = 3;
    break;
  case 2:
    imm = (cc & 1u) ? 1u : 2u;
    break;
  case 3:
    ea = abs;
    n = 3;
    cy = 4;
    break;
  case 4:
    if (cc == 2u) return NES_JAM;
    x = o[1];
    t = s->ram[x] | ((uint32_t)s->ram[(x + 1u) & 255u] << 8);
    ea = (t + s->y) & 0xFFFFu;
    cy = 5;
    ix = 1;
    break;
  case 5:
    ea = (o[1] + xi) & 255u;
    cy = 4;
    break;
  default:
    if (g == 6u && !(cc & 1u)) {
      imm = 2;
      break;
    }
    t = abs;
    ea = (t + (g == 6u ? s->y : xi)) & 0xFFFFu;
    n = 3;
    cy = 4;
    ix = 1;
    break;
  }
  if (imm) {
    s->left = left0 - 6;
    v = o[1];
    if (imm == 2u) n = 1;
    /* NOPs, of one byte and of two. */
    if (cc != 3u) goto done;
  } else {
    if (rmw) cy += 2u;
    x = (t ^ ea) >> 8;
    if (ix && (x || st || rmw)) cy++;
    s->left = left0 - (int32_t)cy * 3;
    if (ix && (x || st)) {
      /* The console reads from the wrong page first, and a register notices
       * that. */
      t = (t & 0xFF00u) | (ea & 255u);
      if (t - 0x2000u < 0x2020u) {
        s->left += 3;
        if (io_read(s, t) < 0) {
          r = NES_MISS;
          goto miss;
        }
        s->left -= 3;
      }
    }
    if (!st) {
      r = cpu_read(s, ea);
      if (r < 0) goto miss;
      v = (uint32_t)r;
    }
  }
  c = s->cy;

  if (cc == 0u) {
    /* STY LDY CPY CPX BIT, and NOPs that read. */
    if (op == 0x2Cu) {
      s->nz = (s->a & v) | ((v & 128u) << 16);
      s->fl = (s->fl & ~0x40u) | (v & 0x40u);
    } else if (st) {
      v = s->y;
      if (ix) {
        /* SHY: and with the high byte of the address plus 1. */
        v &= ((abs >> 8) + 1u) & 255u;
        if ((abs ^ ea) >> 8) ea = (ea & 255u) | (v << 8);
      }
      r = io_write(s, ea, v);
      if (r < 0) goto miss;
    } else if (k == 5u) {
      s->nz = s->y = (uint8_t)v;
    } else if (k > 5u && g < 4u) {
      x = (k == 6u ? s->y : s->x) + (v ^ 255u) + 1u;
      s->cy = (uint8_t)(x >> 8);
      s->nz = x & 255u;
    }
    goto done;
  }
  if (imm) {
    switch (k) {
    case 0:
    case 1: /* ANC */
      s->nz = s->a &= (uint8_t)v;
      s->cy = s->a >> 7;
      goto done;
    case 2: /* ALR */
      v &= s->a;
      s->cy = v & 1u;
      s->nz = s->a = (uint8_t)(v >> 1);
      goto done;
    case 3: /* ARR */
      v = ((v & s->a) >> 1) | (c << 7);
      s->nz = s->a = (uint8_t)v;
      s->cy = (v >> 6) & 1u;
      s->fl = (s->fl & ~0x40u) | ((v ^ (v << 1)) & 0x40u);
      goto done;
    case 4: /* XAA */
      s->nz = s->a = (uint8_t)((s->a | 0xEEu) & s->x & v);
      goto done;
    case 5: /* LAX # */
      s->nz = s->a = s->x = (uint8_t)v;
      goto done;
    case 6: /* AXS */
      v = (uint32_t)(s->a & s->x) + (v ^ 255u) + 1u;
      s->cy = (uint8_t)(v >> 8);
      s->nz = s->x = (uint8_t)v;
      goto done;
    default: /* SBC # again */
      break;
    }
  } else if (st) {
    v = cc == 1u ? s->a : cc == 2u ? s->x : (uint32_t)(s->a & s->x);
    if (ix && cc >= 2u) {
      /* SHX, SHA and TAS, the same as SHY. */
      x = g == 4u ? s->ram[(o[1] + 1u) & 255u] : abs >> 8;
      if (op == 0x9Bu) s->sp = (uint8_t)v;
      v &= (x + 1u) & 255u;
      if (x != ea >> 8) ea = (ea & 255u) | (v << 8);
    }
    r = io_write(s, ea, v);
    if (r < 0) goto miss;
    goto done;
  } else if (k == 5u) {
    /* LDA LDX LAX, and LAS, which goes through the stack pointer. */
    if (op == 0xBBu) v = s->sp &= (uint8_t)v;
    s->nz = v;
    if (cc & 1u) s->a = (uint8_t)v;
    if (cc & 2u) s->x = (uint8_t)v;
    goto done;
  } else if (rmw) {
    x = v;
    switch (k) {
    case 0: c = v >> 7; v <<= 1; break;
    case 1: v = (v << 1) | c; c = v >> 8; break;
    case 2: c = v & 1u; v >>= 1; break;
    case 3: v |= c << 8; c = v & 1u; v >>= 1; break;
    case 6: v--; break;
    default: v++; break;
    }
    v &= 255u;
    if (ea >= 0x2000u) {
      /* What was read is written back first, and MMC1 only sees that. */
      r = io_write(s, ea, x);
      if (r < 0) goto miss;
    }
    if (ea < 0x8000u || s->mapper != 1u) io_write(s, ea, v);
    if (k < 4u) s->cy = (uint8_t)c;
    if (cc == 2u) {
      s->nz = v;
      goto done;
    }
    /* The undocumented ones go on to do the one before them with it. */
  }
  switch (k) {
  case 0: s->nz = s->a |= (uint8_t)v; break;
  case 1: s->nz = s->a &= (uint8_t)v; break;
  case 2: s->nz = s->a ^= (uint8_t)v; break;
  case 6:
    x = s->a + (v ^ 255u) + 1u;
    s->cy = (uint8_t)(x >> 8);
    s->nz = x & 255u;
    break;
  default:
    if (k == 7u) v ^= 255u;
    x = s->a + v + s->cy;
    s->fl = (s->fl & ~0x40u) | ((~(s->a ^ v) & (s->a ^ x) & 128u) >> 1);
    s->cy = (uint8_t)(x >> 8);
    s->nz = s->a = (uint8_t)x;
    break;
  }
done:
  s->pc = (uint16_t)(s->pc + n);
  return 0;
miss:
  s->left = left0;
  return r;
}

/*
 * A branch back over a few bytes that only look at something: the game is
 * waiting. Nothing it can see changes before the next event, so as many
 * turns as fit before that are taken off at once. p is the loop, rel the
 * branch. With 0x2002 in it sprite 0 can end it sooner.
 */
static NES_OUT int32_t idle(struct nes *s, const uint8_t *p, int32_t rel,
                            int32_t left) {
  const uint32_t op = p[0], lo = op & ~8u;
  int32_t n, lim = left;
  uint32_t a = 0;
  int r;
  /* Only from the second turn on: an interrupt can have come between the look
   * and the branch, and changed what was looked at. */
  if (s->wait_p != p || s->wait_t != s->ev_t) {
    s->wait_p = p;
    s->wait_t = s->ev_t;
    return left;
  }
  /* LDA, LDX, LDY, BIT or CMP of the zero page, or of an address. */
  if (lo != 0xA5u && lo != 0xA6u && lo != 0xA4u && lo != 0x24u && lo != 0xC5u)
    return left;
  if (op & 8u) {
    a = p[1] | ((uint32_t)p[2] << 8);
    if (a >= 0x2000u && a != 0x2002u) return left;
    p += 3;
    rel += 5;
    n = 12 + 9;
  } else {
    p += 2;
    rel += 4;
    n = 9 + 9;
  }
  if (rel) {
    /* AND or CMP of a number as well. */
    if (rel != -2 || (p[0] != 0x29u && p[0] != 0xC9u)) return left;
    n += 6;
  }
  if (a >= 0x2000u) {
    s->left = left;
    if (s0_near(s)) {
      r = s0_find(s);
      if (r < 0) return left;
      if (r < 255) {
        r = (int32_t)s->line * NES_LINE + r + 2 - (s->ev_t - left);
        if (r < lim) lim = r;
      }
    }
  }
  if (lim <= n) return left;
  return left - lim / n * n;
}

#define SAVE(p)                                                                \
  (s->a = (uint8_t)a, s->x = (uint8_t)x, s->y = (uint8_t)y,                    \
   s->sp = (uint8_t)sp, s->cy = (uint8_t)cy, s->nz = nz, s->fl = fl,           \
   s->left = left, s->pc = (uint16_t)(p))
#define LOAD()                                                                 \
  (a = s->a, x = s->x, y = s->y, sp = s->sp, cy = s->cy, nz = s->nz,           \
   fl = s->fl, left = s->left)
#define PC() ((uint32_t)((uintptr_t)ip - base))
#define NEXT(n, c)                                                             \
  do {                                                                         \
    ip += (n);                                                                 \
    left -= (c) * 3;                                                           \
    goto next;                                                                 \
  } while (0)
#define ABS_() (ip[1] | ((uint32_t)ip[2] << 8))

/* Addresses. The indexed ones that read take a cycle more over a page. */
#define A_ZP() ea = ip[1]
#define A_ZX() ea = (ip[1] + x) & 255u
#define A_ZY() ea = (ip[1] + y) & 255u
#define A_AB() ea = ABS_()
#define A_AX() (t = ABS_(), ea = (t + x) & 0xFFFFu)
#define A_AY() (t = ABS_(), ea = (t + y) & 0xFFFFu)
#define A_IX()                                                                 \
  (t = (ip[1] + x) & 255u, ea = ram[t] | ((uint32_t)ram[(t + 1u) & 255u] << 8))
#define A_IY()                                                                 \
  (t = ip[1], t = ram[t] | ((uint32_t)ram[(t + 1u) & 255u] << 8),              \
   ea = (t + y) & 0xFFFFu)
#define CROSS()                                                                \
  if ((t ^ ea) & 0xFF00u) left -= 3
#define MEM()                                                                  \
  do {                                                                         \
    const uintptr_t p_ = s->rd[ea >> 10];                                      \
    if (!p_) goto slow;                                                        \
    v = PB(p_ + ea);                                                           \
  } while (0)
#define PUT(val)                                                               \
  do {                                                                         \
    const uintptr_t p_ = s->wr[ea >> 10];                                      \
    if (!p_) goto slow;                                                        \
    *(uint8_t *)(p_ + ea) = (uint8_t)(val);                                    \
  } while (0)

/* Operations. */
#define O_ORA() nz = a |= v
#define O_AND() nz = a &= v
#define O_EOR() nz = a ^= v
#define O_LDA() nz = a = v
#define O_LDX() nz = x = v
#define O_LDY() nz = y = v
#define O_ADC()                                                                \
  (t = a + v + cy, fl = (fl & ~0x40u) | ((~(a ^ v) & (a ^ t) & 128u) >> 1),    \
   cy = t >> 8, nz = a = t & 255u)
#define O_SBC() (v ^= 255u, O_ADC())
#define O_CP(r) (t = (r) + (v ^ 255u) + 1u, cy = t >> 8, nz = t & 255u)
#define O_CMP() O_CP(a)
#define O_BIT()                                                                \
  (nz = (a & v) | ((v & 128u) << 16), fl = (fl & ~0x40u) | (v & 0x40u))
#define O_ASL() (cy = v >> 7, nz = v = (v << 1) & 255u)
#define O_ROL() (v = (v << 1) | cy, cy = v >> 8, nz = v &= 255u)
#define O_LSR() (cy = v & 1u, nz = v >>= 1)
#define O_ROR() (v |= cy << 8, cy = v & 1u, nz = v >>= 1)
#define O_INC() nz = v = (v + 1u) & 255u
#define O_DEC() nz = v = (v - 1u) & 255u

/* The eight opcodes of each of the arithmetic ones, as NESizm lists them. The
 * cycle over a page comes off after the last thing that can be missing. */
#define ALU(b, O)                                                              \
  case (b) + 0x09: v = ip[1]; O(); NEXT(2, 2);                                 \
  case (b) + 0x05: v = ram[ip[1]]; O(); NEXT(2, 3);                            \
  case (b) + 0x15: A_ZX(); v = ram[ea]; O(); NEXT(2, 4);                       \
  case (b) + 0x0D: A_AB(); MEM(); O(); NEXT(3, 4);                             \
  case (b) + 0x1D: A_AX(); MEM(); CROSS(); O(); NEXT(3, 4);                    \
  case (b) + 0x19: A_AY(); MEM(); CROSS(); O(); NEXT(3, 4);                    \
  case (b) + 0x01: A_IX(); MEM(); O(); NEXT(2, 6);                             \
  case (b) + 0x11: A_IY(); MEM(); CROSS(); O(); NEXT(2, 5);
/* Shifts and steps of memory. */
#define RMW(b, O)                                                              \
  case (b) + 0x06: A_ZP(); v = ram[ea]; O(); ram[ea] = (uint8_t)v; NEXT(2, 5); \
  case (b) + 0x16: A_ZX(); v = ram[ea]; O(); ram[ea] = (uint8_t)v; NEXT(2, 6); \
  case (b) + 0x0E: A_AB(); if (ea >= 0x2000u) goto slow;                       \
    ea &= 0x7FFu; v = ram[ea]; O(); ram[ea] = (uint8_t)v; NEXT(3, 6);          \
  case (b) + 0x1E: A_AX(); if (ea >= 0x2000u) goto slow;                       \
    ea &= 0x7FFu; v = ram[ea]; O(); ram[ea] = (uint8_t)v; NEXT(3, 7);
#define BRANCH(op, cond)                                                       \
  case op: if (cond) goto taken; NEXT(2, 2);

/*
 * Runs until a frame's picture is done (1), a page is missing (NES_MISS) or
 * the game has crashed (NES_JAM). The registers live in this function's
 * variables and go to s when anything else needs them.
 *
 * ip is where the program is in the cache, base what to take off that for
 * the program counter, and lim the first place in the page where three bytes
 * can't be read. Nothing is changed before the last thing that can be missing
 * has been found, so a miss starts the instruction over.
 */
static NES_OUT int nes_run(struct nes *s) {
  uint8_t *const ram = s->ram;
  uint32_t a, x, y, sp, cy, nz, fl, ea, t, v, npc;
  int32_t left;
  const uint8_t *ip, *lim;
  uintptr_t base;
  int r;

  LOAD();
  npc = s->pc;
jump:
  {
    const uintptr_t p = s->rd[npc >> 10];
    if (p && (npc & 1023u) < 1022u) {
      base = p;
      ip = (const uint8_t *)(p + npc);
      lim = (const uint8_t *)(p + (npc | 1023u) - 1u);
      goto next;
    }
  }
  /* The end of a page, or a page that isn't in. */
  if (left <= 0) goto due;
  SAVE(npc);
  r = code_at(s, npc);
  if (r < 0) return r;
  left = s->left;
  if (r) goto jump;
  base = (uintptr_t)s->eb - npc;
  ip = s->eb;
  lim = 0;
  goto exec;

next:
  if (left <= 0) {
    npc = PC() & 0xFFFFu;
    goto due;
  }
  if (ip >= lim) {
    npc = PC() & 0xFFFFu;
    goto jump;
  }
exec:
  switch (*ip) {
    ALU(0x00, O_ORA)
    ALU(0x20, O_AND)
    ALU(0x40, O_EOR)
    ALU(0x60, O_ADC)
    ALU(0xC0, O_CMP)
    ALU(0xE0, O_SBC)
    RMW(0x00, O_ASL)
    RMW(0x20, O_ROL)
    RMW(0x40, O_LSR)
    RMW(0x60, O_ROR)
    RMW(0xC0, O_DEC)
    RMW(0xE0, O_INC)

  case 0x0A: v = a; O_ASL(); a = v; NEXT(1, 2);
  case 0x2A: v = a; O_ROL(); a = v; NEXT(1, 2);
  case 0x4A: v = a; O_LSR(); a = v; NEXT(1, 2);
  case 0x6A: v = a; O_ROR(); a = v; NEXT(1, 2);

  /* Loads. The plain LDA is the one that reads registers. */
  case 0xA9: v = ip[1]; O_LDA(); NEXT(2, 2);
  case 0xA5: v = ram[ip[1]]; O_LDA(); NEXT(2, 3);
  case 0xB5: A_ZX(); v = ram[ea]; O_LDA(); NEXT(2, 4);
  case 0xAD:
    A_AB();
    {
      const uintptr_t p = s->rd[ea >> 10];
      if (!p) {
        s->left = left - 12;
        r = cpu_read(s, ea);
        if (r < 0) goto miss;
        left = s->left;
        v = (uint32_t)r;
        O_LDA();
        NEXT(3, 0);
      }
      v = PB(p + ea);
    }
    O_LDA();
    NEXT(3, 4);
  case 0xBD: A_AX(); MEM(); CROSS(); O_LDA(); NEXT(3, 4);
  case 0xB9: A_AY(); MEM(); CROSS(); O_LDA(); NEXT(3, 4);
  case 0xA1: A_IX(); MEM(); O_LDA(); NEXT(2, 6);
  case 0xB1: A_IY(); MEM(); CROSS(); O_LDA(); NEXT(2, 5);
  case 0xA2: v = ip[1]; O_LDX(); NEXT(2, 2);
  case 0xA6: v = ram[ip[1]]; O_LDX(); NEXT(2, 3);
  case 0xB6: A_ZY(); v = ram[ea]; O_LDX(); NEXT(2, 4);
  case 0xAE: A_AB(); MEM(); O_LDX(); NEXT(3, 4);
  case 0xBE: A_AY(); MEM(); CROSS(); O_LDX(); NEXT(3, 4);
  case 0xA0: v = ip[1]; O_LDY(); NEXT(2, 2);
  case 0xA4: v = ram[ip[1]]; O_LDY(); NEXT(2, 3);
  case 0xB4: A_ZX(); v = ram[ea]; O_LDY(); NEXT(2, 4);
  case 0xAC: A_AB(); MEM(); O_LDY(); NEXT(3, 4);
  case 0xBC: A_AX(); MEM(); CROSS(); O_LDY(); NEXT(3, 4);

  case 0x85: ram[ip[1]] = (uint8_t)a; NEXT(2, 3);
  case 0x86: ram[ip[1]] = (uint8_t)x; NEXT(2, 3);
  case 0x84: ram[ip[1]] = (uint8_t)y; NEXT(2, 3);
  case 0x95: A_ZX(); ram[ea] = (uint8_t)a; NEXT(2, 4);
  case 0x94: A_ZX(); ram[ea] = (uint8_t)y; NEXT(2, 4);
  case 0x96: A_ZY(); ram[ea] = (uint8_t)x; NEXT(2, 4);
  case 0x8D: v = a; goto put;
  case 0x8E: v = x; goto put;
  case 0x8C: v = y; goto put;
  case 0x9D: A_AX(); PUT(a); NEXT(3, 5);
  case 0x99: A_AY(); PUT(a); NEXT(3, 5);
  case 0x81: A_IX(); PUT(a); NEXT(2, 6);
  case 0x91: A_IY(); PUT(a); NEXT(2, 6);

  case 0x24: v = ram[ip[1]]; O_BIT(); NEXT(2, 3);
  case 0x2C: A_AB(); MEM(); O_BIT(); NEXT(3, 4);
  case 0xE0: v = ip[1]; O_CP(x); NEXT(2, 2);
  case 0xE4: v = ram[ip[1]]; O_CP(x); NEXT(2, 3);
  case 0xEC: A_AB(); MEM(); O_CP(x); NEXT(3, 4);
  case 0xC0: v = ip[1]; O_CP(y); NEXT(2, 2);
  case 0xC4: v = ram[ip[1]]; O_CP(y); NEXT(2, 3);
  case 0xCC: A_AB(); MEM(); O_CP(y); NEXT(3, 4);

  case 0xAA: nz = x = a; NEXT(1, 2);
  case 0xA8: nz = y = a; NEXT(1, 2);
  case 0x8A: nz = a = x; NEXT(1, 2);
  case 0x98: nz = a = y; NEXT(1, 2);
  case 0xBA: nz = x = sp; NEXT(1, 2);
  case 0x9A: sp = x; NEXT(1, 2);
  case 0xE8: nz = x = (x + 1u) & 255u; NEXT(1, 2);
  case 0xC8: nz = y = (y + 1u) & 255u; NEXT(1, 2);
  case 0xCA: nz = x = (x - 1u) & 255u; NEXT(1, 2);
  case 0x88: nz = y = (y - 1u) & 255u; NEXT(1, 2);
  case 0x18: cy = 0; NEXT(1, 2);
  case 0x38: cy = 1; NEXT(1, 2);
  case 0xB8: fl &= ~0x40u; NEXT(1, 2);
  case 0xD8: fl &= ~8u; NEXT(1, 2);
  case 0xF8: fl |= 8u; NEXT(1, 2);
  case 0x78: fl |= 4u; NEXT(1, 2);
  case 0xEA: NEXT(1, 2);

  case 0x48: ram[0x100u + sp] = (uint8_t)a; sp = (sp - 1u) & 255u; NEXT(1, 3);
  case 0x68: sp = (sp + 1u) & 255u; nz = a = ram[0x100u + sp]; NEXT(1, 4);
  case 0x08:
    ram[0x100u + sp] =
        (uint8_t)(((nz & 0x800080u) ? 128u : 0u) | ((nz & 255u) ? 0u : 2u) |
                  (fl & 0x4Cu) | cy | 0x30u);
    sp = (sp - 1u) & 255u;
    NEXT(1, 3);

    BRANCH(0x10, !(nz & 0x800080u))
    BRANCH(0x30, nz & 0x800080u)
    BRANCH(0x50, !(fl & 0x40u))
    BRANCH(0x70, fl & 0x40u)
    BRANCH(0x90, !cy)
    BRANCH(0xB0, cy)
    BRANCH(0xD0, nz & 255u)
    BRANCH(0xF0, !(nz & 255u))

  case 0x4C:
    npc = ABS_();
    left -= 9;
    /* A jump to itself is how many games wait for the next frame. */
    if (npc == PC() && left > 0) left %= 9;
    goto jump;
  case 0x20:
    npc = ABS_();
    v = PC() + 2u;
    ram[0x100u + sp] = (uint8_t)(v >> 8);
    sp = (sp - 1u) & 255u;
    ram[0x100u + sp] = (uint8_t)v;
    sp = (sp - 1u) & 255u;
    left -= 18;
    goto jump;
  case 0x60:
    sp = (sp + 1u) & 255u;
    npc = ram[0x100u + sp];
    sp = (sp + 1u) & 255u;
    npc = ((npc | ((uint32_t)ram[0x100u + sp] << 8)) + 1u) & 0xFFFFu;
    left -= 18;
    goto jump;
  default:
    goto slow;
  }

taken: {
  const int32_t rel = (int8_t)ip[1];
  const uint32_t from = PC() + 2u, to = from + (uint32_t)rel;
  left -= 9;
  ip += rel + 2;
  if (((from ^ to) >> 8) || !lim) {
    if ((from ^ to) >> 8) left -= 3;
    if (((from ^ to) >> 10) || !lim) {
      npc = to & 0xFFFFu;
      goto jump;
    }
  }
  if ((uint32_t)(rel + 7) < 4u && left > 0) left = idle(s, ip, rel, left);
  goto next;
}

put:
  ea = ABS_();
  {
    const uintptr_t p = s->wr[ea >> 10];
    if (p) {
      *(uint8_t *)(p + ea) = (uint8_t)v;
      NEXT(3, 4);
    }
  }
  s->left = left - 12;
  r = io_write(s, ea, v);
  if (r < 0) goto miss;
  left = s->left;
  ip += 3;
  if (s->remap) {
    s->remap = 0;
    npc = PC() & 0xFFFFu;
    goto jump;
  }
  goto next;

slow:
  npc = PC() & 0xFFFFu;
  SAVE(npc);
  r = cpu_one(s, ip);
  if (r < 0) return r;
  LOAD();
  s->remap = 0;
  npc = s->pc;
  goto jump;

due:
  SAVE(npc);
  r = event(s);
  if (r) return r;
  LOAD();
  npc = s->pc;
  goto jump;

miss:
  npc = PC() & 0xFFFFu;
  SAVE(npc);
  return r;
}

/* ---------- the cartridge's header, and power on ---------- */

/* Why a header can't be used. */
#define HDR_OK 0
#define HDR_MAPPER 1
#define HDR_LENGTH 2
#define HDR_PAL 3
#define HDR_TRAINER 4
#define HDR_KIND 5

static int nes_mapper_ok(uint32_t m) {
  static const uint8_t ok[] = {0,  1,  2,  3,  4,   7,   9,   10,  11, 34,
                               66, 69, 71, 79, 87, 94, 118, 119, 180, 206};
  uint32_t i;
  for (i = 0; i < sizeof ok; i++)
    if (ok[i] == m) return 1;
  return 0;
}

/* h is the 12 bytes after "NES" and 0x1A, len the file without its header. */
static NES_COLD int nes_header(struct nes *s, const uint8_t *h, uint32_t len) {
  uint32_t prg = h[0], chr = h[1], m = (h[2] >> 4) | (h[3] & 0xF0u);
  s->sub = 0;
  if ((h[3] & 12u) == 8u) {
    /* NES 2.0 */
    m |= (h[4] & 15u) << 8;
    s->sub = h[4] >> 4;
    if ((h[5] & 15u) == 15u || (h[5] >> 4) == 15u) return HDR_LENGTH;
    prg |= (h[5] & 15u) << 8;
    chr |= (uint32_t)(h[5] >> 4) << 8;
    if (h[8] & 1u) return HDR_PAL;
    if (h[3] & 3u) return HDR_KIND;
  } else if (h[8] | h[9] | h[10] | h[11]) {
    /* Old tools signed their names over the end of the header. */
    m &= 15u;
  } else {
    if (h[5] & 1u) return HDR_PAL;
    if (h[3] & 1u) return HDR_KIND;
  }
  if (h[2] & 4u) return HDR_TRAINER;
  if (m > 255u || !nes_mapper_ok(m)) return HDR_MAPPER;
  if (!prg || prg > 64u || chr > 64u || len < prg * 16384u + chr * 8192u)
    return HDR_LENGTH;
  s->mapper = (uint8_t)m;
  s->nprg = (uint16_t)(prg * 16u);
  s->nchr = (uint16_t)(chr * 8u);
  s->bat = (h[2] >> 1) & 1u;
  s->hmir = (uint8_t)((h[2] & 8u) ? M_FOUR : (h[2] & 1u) ? M_VERT : M_HORZ);
  return HDR_OK;
}

/* Everything but what the header said and the cartridge's RAM, as at power
 * on. With four name tables the caller has put nt[] right. */
static NES_COLD void nes_power(struct nes *s) {
  const uint8_t mapper = s->mapper, sub = s->sub, bat = s->bat, hmir = s->hmir;
  const uint16_t nprg = s->nprg, nchr = s->nchr;
  void *const host = s->host;
  uint8_t *nt[4];
  uint32_t i, last = ((uint32_t)nprg >> 4) - 1u;
  for (i = 0; i < 4u; i++) nt[i] = s->nt[i];
  memset(s, 0, sizeof *s);
  s->host = host;
  s->mapper = mapper;
  s->sub = sub;
  s->bat = bat;
  s->hmir = s->mir = hmir;
  s->nprg = nprg;
  s->nchr = nchr;
  for (i = 0; i < 4u; i++) s->nt[i] = nt[i];
  for (i = 0; i < 8u; i++)
    s->rd[i] = s->wr[i] = (uintptr_t)s->ram - ((i & ~1u) << 10);
  s->latch[0] = s->latch[1] = 255;
  s->a12 = 255;
  for (i = 0; i < 4u; i++) s->prg[i] = 0xFFFE;
  for (i = 0; i < 8u; i++) s->chr[i] = 0x7FFF;
  s->prg[4] = PRG_RAM;
  set_mir(s, hmir);
  p16(s, 0, 0);
  p16(s, 1, last);
  cset(s, 0, 0, 8);
  switch (mapper) {
  case 1:
    s->m[0] = 12;
    s->m[4] = 16;
    mmc1_set(s);
    break;
  case 4:
  case 118:
  case 119:
  case 206:
    s->m[1] = 2;
    s->m[2] = 4;
    s->m[3] = 5;
    s->m[4] = 6;
    s->m[5] = 7;
    s->m[7] = 1;
    if (mapper != 206u) s->a12 = 0;
    mmc3_set(s);
    break;
  case 7:
    set_mir(s, 0);
    /* fallthrough */
  case 11:
  case 34:
  case 66:
  case 79:
    p32(s, 0);
    break;
  case 9:
    p8(s, 1, last * 2u - 1u);
    /* fallthrough */
  case 10:
    s->latch[0] = s->latch[1] = 1;
    break;
  case 180:
    p16(s, 1, 0);
    break;
  default:
    break;
  }
  s->sp = 0xFD;
  s->fl = 4;
  s->nz = 1;
  s->lfsr = 1;
  s->dup = 1;
  s->rend = 255;
  s->s0l = 255;
  s->odirty = 1;
  s->dmc_t = s->map_t = s->int_t = NES_INF;
  s->seq_t = 7458 * 3;
  s->ppu_t = s->ev_t = 260;
  s->left = 260 - 21;
}

/* The program starts where its last page says. */
static int nes_boot(struct nes *s) {
  if (!s->rd[63] && cpu_page(s, 63) < 0) return NES_MISS;
  s->pc = (uint16_t)(PB(s->rd[63] + 0xFFFCu) | (PB(s->rd[63] + 0xFFFDu) << 8));
  return 0;
}
