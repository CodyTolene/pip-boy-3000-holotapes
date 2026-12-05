/*
 * Atomic GB native core for the Pip-Boy 3000.
 *
 * Peanut-GB (MIT, Mahyar Koshkouei, pinned to v1.3.0, see native/README.md)
 * wrapped in a platform layer that is built into one raw, position
 * independent Cortex-M4 image, storage/ATOMICGB.bin
 * (HOLO/ATOMICGB/ATOMICGB.BIN on the device), and run with
 *   E.nativeCall(1, 'int(int,int,int)', fs.readFileSync(...))
 * Single entry point first in the image, no globals, no libc, no heap.
 *
 * Build: node native/build-native.mjs  (reads the toolchain from argument 1,
 * the ATOMICGB_TOOLCHAIN environment variable or tmp/toolchain). It compiles
 * with -fropi so every table and function address is formed PC-relative, links
 * with native/atomicgb.ld, and fails if anything unresolved, relocated or
 * writable is left. Building with -DHOST swaps the device bits for plain
 * buffers so native/tests can run the same code on a PC.
 *
 * Everything that changes lives in buffers the caller owns. The image keeps no
 * state between calls. Because JavaScript can move or free any of those
 * buffers (and the image itself) between calls, every call re-reads every
 * address from the table, validates it, and re-installs every callback and
 * buffer pointer. Nothing from an earlier call is trusted.
 *
 *   int atomicgb(int op, int table, int arg)
 *     table  address of an Int32Array of at least TABLE_WORDS words
 *     arg    the length of that table in words (must be >= TABLE_WORDS)
 *
 * Return value: >= 0 is a status, < 0 is an error. Details for errors are in
 * the table (T_ERR_CODE, T_ERR_ADDR, T_WANT_PAGE).
 *
 * Status codes
 *    0 ST_OK          done
 *    1 ST_FRAME       run: a frame completed
 *    2 ST_BUDGET      run: instruction or cycle budget used up first
 *    3 ST_HALT_STALL  run: the CPU was halted and nothing could wake it within
 *                     the halt budget. The halt is released and the next
 *                     instruction is ready to run. If a frame finished in the
 *                     same call the status is ST_FRAME, and the stall is only
 *                     counted in T_HALT_STALLS
 *
 * Error codes
 *   -1 ERR_OP          unknown op
 *   -2 ERR_TABLE       table null, not 4-byte aligned, or shorter than needed
 *   -3 ERR_ABI         T_ABI_IN is not ATOMICGB_ABI
 *   -4 ERR_STATE       state buffer null, misaligned or too small
 *   -5 ERR_CTX         context buffer null, misaligned or too small
 *   -6 ERR_ROM_BUF     ROM cache buffers null, misaligned, too small, or a
 *                      page size or slot count out of range
 *   -7 ERR_RAM_BUF     cart RAM buffer null or wraps the address space
 *   -8 ERR_LCD         screen buffer null, row bytes or origin invalid, or
 *                      the 320x288 window does not fit in the capacity
 *   -9 ERR_NOT_INIT    op needs an initialised emulator
 *  -10 ERR_POISONED    an earlier run faulted. The emulator state is not
 *                      usable. Run RESET or INIT (the rollback order will relax
 *                      this for ERR_ROM_MISS)
 *  -11 ERR_BUDGET      run with both budgets zero (it must be bounded)
 *  -12 ERR_OVERLAP     two of the caller's buffers overlap
 *  -13 ERR_CHANGED     ROM length, page size or slot count differs from INIT
 *  -14 ERR_INTERNAL    cross-check against Peanut-GB failed
 *  -20 ERR_ROM_SHORT   fewer than 0x150 bytes, no complete header
 *  -21 ERR_ROM_CHECKSUM header checksum (0x14D) is wrong
 *  -22 ERR_ROM_TYPE    cartridge type not supported
 *  -23 ERR_ROM_SIZE    ROM size code (0x148) not 0..8
 *  -24 ERR_ROM_LENGTH  ROM length differs from the size the header declares
 *  -25 ERR_RAM_CODE    RAM size code (0x149) invalid or unsupported for the type
 *  -26 ERR_RAM_SMALL   cart RAM capacity is below what the cartridge needs
 *  -30 ERR_ROM_MISS    the ROM page the CPU needed is not in the cache. The
 *                      wanted page index is in T_WANT_PAGE. During INIT and
 *                      RESET nothing was changed. During RUN the emulator
 *                      state is no longer valid (see ERR_POISONED)
 *  -31 ERR_ROM_RANGE   ROM read past the ROM length
 *  -32 ERR_RAM_RANGE   cart RAM access past the RAM the cartridge has
 *  -33 ERR_EMU         Peanut-GB reported an error, code in T_ERR_CODE
 *
 * Ops
 *   0 OP_QUERY     Writes T_ABI_OUT, T_STATE_SIZE, T_CTX_SIZE, T_TABLE_WORDS.
 *                  Needs only a valid table. Does not look at the image state
 *   1 OP_INIT      Validates every buffer, then the ROM header (checksum, type,
 *                  size code against the real length, RAM code against the RAM
 *                  capacity), then clears state and context and starts
 *                  Peanut-GB. The page holding 0x100..0x14F must be in the
 *                  cache. Outputs T_CART_TYPE, T_RAM_NEEDED, T_SAVE_SIZE,
 *                  T_SAVE_FLAGS
 *   2 OP_RUN       Runs until a frame completes, a budget is used or an error.
 *                  Never calls gb_run_frame. Outputs T_INSNS, T_CYCLES,
 *                  T_FRAMES, T_PC
 *   3 OP_RESET     Hardware-style restart (clears WRAM, VRAM, OAM and I/O,
 *                  then gb_reset). Keeps cart RAM. Clears an earlier fault
 *   4 OP_JOYPAD    Sets the joypad from T_JOY (low 8 bits, active low)
 *   5 OP_STATUS    Writes T_STATE_FLAGS, T_FRAMES, T_PC, T_HALT_STALLS and the
 *                  last error words. Works before INIT
 *   6 OP_SAVEINFO  Writes T_SAVE_SIZE and T_SAVE_FLAGS
 *   7 OP_SHUTDOWN  Detaches every pointer and marks the context uninitialised,
 *                  so the buffers can be freed. Reports dirty in T_SAVE_FLAGS
 *   8 OP_ACK_SAVE  Clears the dirty flag once the caller has saved cart RAM
 *
 * Table (Int32Array, TABLE_WORDS words). IN is set by the caller, OUT by us.
 *    0 T_ABI_IN       IN  ABI the caller was written for (every op but QUERY)
 *    1 T_STATE        IN  struct gb_s buffer address (4-byte aligned)
 *    2 T_STATE_CAP    IN  its capacity in bytes
 *    3 T_CTX          IN  context buffer address (4-byte aligned)
 *    4 T_CTX_CAP      IN  its capacity in bytes
 *    5 T_ROM          IN  ROM page cache data buffer
 *    6 T_ROM_CAP      IN  its capacity (must be >= slots << page shift)
 *    7 T_TAGS         IN  tag array, one int32 per slot (4-byte aligned). A
 *                         slot holds the page index it was loaded with, or -1
 *    8 T_TAGS_CAP     IN  its capacity in bytes (>= 4 * slots)
 *    9 T_ROM_LEN      IN  ROM length in bytes
 *   10 T_PAGE_SHIFT   IN  log2 of the page size, 9..14
 *   11 T_SLOTS        IN  slot count, 1..512
 *   12 T_RAM          IN  cart RAM buffer (may be 0 when the cartridge has none)
 *   13 T_RAM_CAP      IN  its capacity in bytes
 *   14 T_LCD          IN  screen buffer address (the 2bpp MSB-first firmware
 *                         buffer, 38400 bytes)
 *   15 T_LCD_CAP      IN  its capacity in bytes
 *   16 T_LCD_RB       IN  bytes per screen row (120)
 *   17 T_LCD_X        IN  window origin x in pixels, multiple of 4 (80)
 *   18 T_LCD_Y        IN  window origin y in pixels (16)
 *   19 T_JOY          IN  joypad, active low: A 01 B 02 SELECT 04 START 08
 *                         RIGHT 10 LEFT 20 UP 40 DOWN 80. 0xFF is released
 *   20 T_MAX_INSNS    IN  run: instruction budget, 0 = no instruction limit
 *   21 T_MAX_CYCLES   IN  run: cycle budget (4.19 MHz clocks), 0 = no limit
 *   22 T_FLAGS        IN  bit 0 frame skip, bit 1 interlace (Peanut-GB's own)
 *   23 T_HALT_BUDGET  IN  run: halt loop iterations per instruction, 0 = 4096
 *   24 T_ABI_OUT      OUT op 0: ABI version
 *   25 T_STATE_SIZE   OUT op 0: sizeof(struct gb_s) in this build
 *   26 T_CTX_SIZE     OUT op 0: sizeof(context) in this build
 *   27 T_TABLE_WORDS  OUT op 0: TABLE_WORDS
 *   28 T_ERR_CODE     OUT detail of the last error (Peanut-GB enum gb_error_e
 *                         for ERR_EMU, else 0)
 *   29 T_ERR_ADDR     OUT address of the last error (ROM or RAM offset, or the
 *                         Game Boy address for ERR_EMU)
 *   30 T_WANT_PAGE    OUT page index the CPU needed (ERR_ROM_MISS)
 *   31 T_FRAMES       OUT frames completed since INIT or RESET
 *   32 T_INSNS        OUT run: instructions executed this call
 *   33 T_CYCLES       OUT run: cycles consumed this call
 *   34 T_SAVE_SIZE    OUT cart RAM bytes the cartridge needs and saves
 *   35 T_SAVE_FLAGS   OUT bit 0 battery, 1 dirty, 2 RTC chip, 3 has cart RAM
 *   36 T_CART_TYPE    OUT cartridge type byte (0x147)
 *   37 T_RAM_NEEDED   OUT cart RAM bytes that must be resident
 *   38 T_STATE_FLAGS  OUT bit 0 initialised, 1 poisoned, 2 halted, 3 LCD on,
 *                         4 IME, 5 dirty
 *   39 T_HALT_STALLS  OUT times a run ended in ST_HALT_STALL
 *   40 T_PC           OUT program counter
 *   41..47            reserved, untouched
 *
 * ROM access. Every ROM read goes through rom_fetch(): the linear offset maps
 * to page = offset >> T_PAGE_SHIFT, found by scanning the tags (one remembered
 * hit makes straight-line code cost one compare). The caller decides what to
 * load into which slot and writes the tag after the data. A page that is not
 * there stops the slice with ERR_ROM_MISS and the page index in T_WANT_PAGE.
 * The byte handed to the CPU for that one access is 0xFF, but the fault is
 * recorded first and the state is marked unusable, so it is never treated as
 * real. The hook for instruction-boundary rollback and resume is marked
 * ATOMICGB_SNAPSHOT / ATOMICGB_ROLLBACK in op_run().
 *
 * Cart RAM is fully resident. Reads and writes are bounds checked against
 * T_RAM_NEEDED. A write that changes a byte sets the dirty flag.
 *
 * LCD. The Peanut-GB line callback writes each 160 pixel line straight into
 * the screen buffer: 2x scale, so one Game Boy line becomes two screen rows,
 * 80 bytes each at byte (T_LCD_X / 4) of the row. Shade 0 (lightest) maps to
 * Pip-Boy colour 3 and shade 3 to colour 0. No separate frame buffer.
 *
 * Halting. Peanut-GB loops inside one CPU step while the CPU is halted, and
 * with nothing able to wake it that loop never ends. The vendored header has
 * three small hooks (see native/README.md): the halt loop counts iterations
 * against T_HALT_BUDGET, long idle stretches advance in 4096 cycle pieces,
 * and every step's cycles are counted for T_MAX_CYCLES.
 */

#define ATOMICGB_ABI 1
#define ATOMICGB_TABLE_WORDS 48
#define ATOMICGB_HALT_DEFAULT 4096
#define ATOMICGB_HALT_STEP 4096

/* Peanut-GB configuration. */
#define ENABLE_LCD 1
#define ENABLE_SOUND 0
#define PEANUT_GB_12_COLOUR 0
#define PEANUT_GB_HIGH_LCD_ACCURACY 1

#include <stddef.h>
#include <stdint.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#if defined(HOST) || defined(_MSC_VER)
#define AGB_ENTRY_ATTR
#else
#define AGB_ENTRY_ATTR \
  __attribute__((section(".text.atomicgb_entry"), used, noinline))
#endif

/* Table words. */
#define T_ABI_IN 0
#define T_STATE 1
#define T_STATE_CAP 2
#define T_CTX 3
#define T_CTX_CAP 4
#define T_ROM 5
#define T_ROM_CAP 6
#define T_TAGS 7
#define T_TAGS_CAP 8
#define T_ROM_LEN 9
#define T_PAGE_SHIFT 10
#define T_SLOTS 11
#define T_RAM 12
#define T_RAM_CAP 13
#define T_LCD 14
#define T_LCD_CAP 15
#define T_LCD_RB 16
#define T_LCD_X 17
#define T_LCD_Y 18
#define T_JOY 19
#define T_MAX_INSNS 20
#define T_MAX_CYCLES 21
#define T_FLAGS 22
#define T_HALT_BUDGET 23
#define T_ABI_OUT 24
#define T_STATE_SIZE 25
#define T_CTX_SIZE 26
#define T_TABLE_WORDS 27
#define T_ERR_CODE 28
#define T_ERR_ADDR 29
#define T_WANT_PAGE 30
#define T_FRAMES 31
#define T_INSNS 32
#define T_CYCLES 33
#define T_SAVE_SIZE 34
#define T_SAVE_FLAGS 35
#define T_CART_TYPE 36
#define T_RAM_NEEDED 37
#define T_STATE_FLAGS 38
#define T_HALT_STALLS 39
#define T_PC 40

/* Ops. */
#define OP_QUERY 0
#define OP_INIT 1
#define OP_RUN 2
#define OP_RESET 3
#define OP_JOYPAD 4
#define OP_STATUS 5
#define OP_SAVEINFO 6
#define OP_SHUTDOWN 7
#define OP_ACK_SAVE 8
#define OP_LAST 8

/* Status and error codes. */
#define ST_OK 0
#define ST_FRAME 1
#define ST_BUDGET 2
#define ST_HALT_STALL 3
#define ERR_OP (-1)
#define ERR_TABLE (-2)
#define ERR_ABI (-3)
#define ERR_STATE (-4)
#define ERR_CTX (-5)
#define ERR_ROM_BUF (-6)
#define ERR_RAM_BUF (-7)
#define ERR_LCD (-8)
#define ERR_NOT_INIT (-9)
#define ERR_POISONED (-10)
#define ERR_BUDGET (-11)
#define ERR_OVERLAP (-12)
#define ERR_CHANGED (-13)
#define ERR_INTERNAL (-14)
#define ERR_ROM_SHORT (-20)
#define ERR_ROM_CHECKSUM (-21)
#define ERR_ROM_TYPE (-22)
#define ERR_ROM_SIZE (-23)
#define ERR_ROM_LENGTH (-24)
#define ERR_RAM_CODE (-25)
#define ERR_RAM_SMALL (-26)
#define ERR_ROM_MISS (-30)
#define ERR_ROM_RANGE (-31)
#define ERR_RAM_RANGE (-32)
#define ERR_EMU (-33)

#define CTX_MAGIC 0x31424741u /* "AGB1" */
#define ST_F_INIT 1u
#define ST_F_POISONED 2u

/*
 * Platform context. It lives in the caller's buffer. The pointer members are
 * rebuilt from the table on every call and mean nothing between calls.
 */
struct atomicgb_ctx {
  uint32_t magic;
  uint32_t flags;        /* ST_F_* */
  int32_t fault;         /* first ERR_* seen since the last clear, or 0 */
  uint32_t fault_detail; /* gb_error_e for ERR_EMU */
  uint32_t fault_addr;
  uint32_t want_page;
  uint32_t dirty;
  uint32_t frames;
  uint32_t halt_stalls;
  /* Fixed at INIT, checked on every later call. */
  uint32_t rom_len;
  uint32_t shift;
  uint32_t slots;
  uint32_t cart_type;
  uint32_t ram_size; /* bytes the cartridge needs and saves */
  /* Rebuilt each call. */
  uint32_t mask;
  uint32_t npages;
  uint32_t mru_page;
  uint8_t *mru_base;
  uint8_t *rom_data;
  int32_t *tags;
  uint8_t *ram;
  uint8_t *lcd;
  uint32_t lcd_rb;
  uint32_t lcd_off; /* byte offset of the window's first byte */
  /* Per run. */
  uint32_t cycles;
  uint32_t halt_iters;
  uint32_t halt_budget;
  uint32_t halt_stalled;
};

/* Hooks the vendored header calls. See native/README.md. */
static __inline int atomicgb_halt_continue(struct atomicgb_ctx *c) {
  if (++c->halt_iters > c->halt_budget) {
    c->halt_stalled = 1;
    return 0;
  }
  return 1;
}
#define PEANUT_GB_TICK(gb, cyc)                                                \
  do {                                                                         \
    struct atomicgb_ctx *atomicgb_c = (struct atomicgb_ctx *)(gb)->direct.priv;\
    if ((gb)->gb_halt && (cyc) > ATOMICGB_HALT_STEP)                           \
      (cyc) = ATOMICGB_HALT_STEP;                                              \
    atomicgb_c->cycles += (cyc);                                               \
  } while (0)
#define PEANUT_GB_HALT_CONTINUE(gb)                                            \
  atomicgb_halt_continue((struct atomicgb_ctx *)(gb)->direct.priv)
#define PEANUT_GB_HALT_MAX_CYCLES ATOMICGB_HALT_STEP

/*
 * Peanut-GB calls gb_error and then PGB_UNREACHABLE(), which assumes the error
 * callback never returns. Ours does return (it records the error), so make it
 * a plain no-op and let the step finish normally.
 */
static __inline void atomicgb_unreachable(void) {}
#define PGB_UNREACHABLE() atomicgb_unreachable()

/*
 * Upstream sorts the sprites on a line with qsort (at most NUM_SPRITES = 40
 * entries). The ordering is total (x, then sprite number), so any correct sort
 * gives the same result. This is a bounded insertion sort with no libc.
 */
static void atomicgb_sort(void *base, size_t n, size_t size,
                          int (*cmp)(const void *, const void *)) {
  uint8_t *a = (uint8_t *)base;
  size_t i, j, k;
  if (n > 40 || size > 8) return;
  for (i = 1; i < n; i++) {
    uint8_t tmp[8];
    for (k = 0; k < size; k++) tmp[k] = a[i * size + k];
    for (j = i; j > 0 && cmp(&a[(j - 1) * size], tmp) > 0; j--)
      for (k = 0; k < size; k++) a[j * size + k] = a[(j - 1) * size + k];
    for (k = 0; k < size; k++) a[j * size + k] = tmp[k];
  }
}
#define qsort atomicgb_sort

#include "../native/vendor/peanut_gb.h"

#ifndef HOST
/*
 * The image links with no libc. Peanut-GB and the compiler need these. The
 * build uses -fno-builtin so the loops are not turned back into calls to
 * themselves, and build-native.mjs fails if llvm-nm -u lists anything else.
 */
void *memset(void *d, int v, size_t n) {
  uint8_t *p = (uint8_t *)d;
  while (n--) *p++ = (uint8_t)v;
  return d;
}
void *memcpy(void *d, const void *s, size_t n) {
  uint8_t *p = (uint8_t *)d;
  const uint8_t *q = (const uint8_t *)s;
  while (n--) *p++ = *q++;
  return d;
}
void __aeabi_memclr4(void *d, size_t n) { memset(d, 0, n); }
#endif

/* ---------- ROM, cart RAM, error and LCD callbacks ---------- */

static void fault(struct atomicgb_ctx *c, int32_t code, uint32_t addr) {
  if (c->fault == 0) {
    c->fault = code;
    c->fault_addr = addr;
  }
}

static uint8_t rom_slow(struct atomicgb_ctx *c, uint32_t off) {
  uint32_t page = off >> c->shift, i;
  if (page >= c->npages) {
    fault(c, ERR_ROM_RANGE, off);
    return 0xFF;
  }
  for (i = 0; i < c->slots; i++) {
    if ((uint32_t)c->tags[i] == page) {
      c->mru_page = page;
      c->mru_base = c->rom_data + (i << c->shift);
      return c->mru_base[off & c->mask];
    }
  }
  c->want_page = page;
  fault(c, ERR_ROM_MISS, off);
  return 0xFF; /* flagged above, never trusted as a real byte */
}

/* The one path every ROM read takes. */
static __inline uint8_t rom_fetch(struct atomicgb_ctx *c, uint32_t off) {
  if ((off >> c->shift) == c->mru_page) return c->mru_base[off & c->mask];
  return rom_slow(c, off);
}

static uint8_t cb_rom_read(struct gb_s *gb, const uint_fast32_t addr) {
  return rom_fetch((struct atomicgb_ctx *)gb->direct.priv, (uint32_t)addr);
}

static uint8_t cb_ram_read(struct gb_s *gb, const uint_fast32_t addr) {
  struct atomicgb_ctx *c = (struct atomicgb_ctx *)gb->direct.priv;
  if (addr >= c->ram_size) {
    fault(c, ERR_RAM_RANGE, (uint32_t)addr);
    return 0xFF;
  }
  return c->ram[addr];
}

static void cb_ram_write(struct gb_s *gb, const uint_fast32_t addr,
                         const uint8_t val) {
  struct atomicgb_ctx *c = (struct atomicgb_ctx *)gb->direct.priv;
  if (addr >= c->ram_size) {
    fault(c, ERR_RAM_RANGE, (uint32_t)addr);
    return;
  }
  if (c->ram[addr] != val) {
    c->ram[addr] = val;
    c->dirty = 1;
  }
}

static void cb_error(struct gb_s *gb, const enum gb_error_e e,
                     const uint16_t addr) {
  struct atomicgb_ctx *c = (struct atomicgb_ctx *)gb->direct.priv;
  if (c->fault == 0) c->fault_detail = (uint32_t)e;
  fault(c, ERR_EMU, addr);
}

/*
 * One Game Boy line (160 shade bytes, bits 1..0) to two screen rows. Two
 * pixels at 2x are four screen pixels, which is exactly one byte: shade a then
 * shade b gives colour (3-a) twice then colour (3-b) twice, which is
 * (3-a)*0x50 + (3-b)*0x05.
 */
static void cb_lcd_line(struct gb_s *gb, const uint8_t *px,
                        const uint_fast8_t line) {
  struct atomicgb_ctx *c = (struct atomicgb_ctx *)gb->direct.priv;
  uint8_t *d;
  uint32_t i;
  if (line >= 144) return;
  d = c->lcd + c->lcd_off + (uint32_t)line * 2u * c->lcd_rb;
  for (i = 0; i < 80; i++)
    d[i] = (uint8_t)((3u - (px[2 * i] & 3u)) * 0x50u +
                     (3u - (px[2 * i + 1] & 3u)) * 0x05u);
  memcpy(d + c->lcd_rb, d, 80);
}

/* ---------- cartridge header ---------- */

#define BIT(n) (1u << (n))
/* Types Peanut-GB runs and this layer accepts. MMM01, rumble, MBC6, MBC7,
 * Pocket Camera, TAMA5 and HuC are left out. */
#define TYPES_OK                                                               \
  (BIT(0x00) | BIT(0x01) | BIT(0x02) | BIT(0x03) | BIT(0x05) | BIT(0x06) |     \
   BIT(0x08) | BIT(0x09) | BIT(0x0F) | BIT(0x10) | BIT(0x11) | BIT(0x12) |     \
   BIT(0x13) | BIT(0x19) | BIT(0x1A) | BIT(0x1B))
/* Same RAM table Peanut-GB uses (cart_ram[]), so the two agree. */
#define TYPES_RAM                                                              \
  (BIT(0x02) | BIT(0x03) | BIT(0x05) | BIT(0x06) | BIT(0x08) | BIT(0x09) |     \
   BIT(0x10) | BIT(0x12) | BIT(0x13) | BIT(0x1A) | BIT(0x1B))
#define TYPES_BATTERY                                                          \
  (BIT(0x03) | BIT(0x06) | BIT(0x09) | BIT(0x0F) | BIT(0x10) | BIT(0x13) |     \
   BIT(0x1B))
#define TYPES_RTC (BIT(0x0F) | BIT(0x10))
#define TYPES_MBC2 (BIT(0x05) | BIT(0x06))

/* ---------- table checks ---------- */

struct geom {
  struct gb_s *gb;
  struct atomicgb_ctx *c;
  uint8_t *rom;
  int32_t *tags;
  uint8_t *ram;
  uint8_t *lcd;
  uint32_t rom_len, shift, slots, ram_cap, lcd_rb, lcd_x, lcd_y;
};

#define NEED_ROM 1u
#define NEED_LCD 2u

#define W(i) ((uint32_t)t[i])

static int span_ok(uint32_t a, uint32_t cap, uint32_t need, uint32_t align) {
  return a != 0 && (a & (align - 1u)) == 0 && cap >= need && cap <= 0u - a;
}

static int overlap(uint32_t a, uint32_t al, uint32_t b, uint32_t bl) {
  return al && bl && (uint64_t)a < (uint64_t)b + bl &&
         (uint64_t)b < (uint64_t)a + al;
}

static int bind(const int32_t *t, struct geom *g, unsigned needs) {
  uint32_t ra[6], rl[6], i, j, n = 0;
  const uint32_t al = (uint32_t)sizeof(void *);
  g->rom_len = g->shift = g->slots = g->ram_cap = 0;
  g->rom = 0;
  g->tags = 0;
  g->ram = 0;
  g->lcd = 0;
  if (!span_ok(W(T_STATE), W(T_STATE_CAP), (uint32_t)sizeof(struct gb_s), al))
    return ERR_STATE;
  if (!span_ok(W(T_CTX), W(T_CTX_CAP), (uint32_t)sizeof(struct atomicgb_ctx),
               al))
    return ERR_CTX;
  g->gb = (struct gb_s *)(uintptr_t)W(T_STATE);
  g->c = (struct atomicgb_ctx *)(uintptr_t)W(T_CTX);
  ra[n] = W(T_STATE); rl[n++] = (uint32_t)sizeof(struct gb_s);
  ra[n] = W(T_CTX); rl[n++] = (uint32_t)sizeof(struct atomicgb_ctx);
  if (needs & NEED_ROM) {
    uint32_t shift = W(T_PAGE_SHIFT), slots = W(T_SLOTS), len = W(T_ROM_LEN);
    if (shift < 9 || shift > 14 || slots < 1 || slots > 512 || len == 0)
      return ERR_ROM_BUF;
    if (!span_ok(W(T_ROM), W(T_ROM_CAP), slots << shift, 1) ||
        !span_ok(W(T_TAGS), W(T_TAGS_CAP), slots * 4u, al))
      return ERR_ROM_BUF;
    g->rom = (uint8_t *)(uintptr_t)W(T_ROM);
    g->tags = (int32_t *)(uintptr_t)W(T_TAGS);
    g->rom_len = len;
    g->shift = shift;
    g->slots = slots;
    ra[n] = W(T_ROM); rl[n++] = slots << shift;
    ra[n] = W(T_TAGS); rl[n++] = slots * 4u;
    if (W(T_RAM) != 0 || W(T_RAM_CAP) != 0) {
      if (!span_ok(W(T_RAM), W(T_RAM_CAP), 1, 1)) return ERR_RAM_BUF;
      g->ram = (uint8_t *)(uintptr_t)W(T_RAM);
      ra[n] = W(T_RAM); rl[n++] = W(T_RAM_CAP);
    }
    g->ram_cap = W(T_RAM_CAP);
  }
  if (needs & NEED_LCD) {
    uint32_t rb = W(T_LCD_RB), x = W(T_LCD_X), y = W(T_LCD_Y);
    if (rb < 80 || rb > 4096 || (x & 3u) || y > 4096 || x / 4u + 80u > rb)
      return ERR_LCD;
    if (!span_ok(W(T_LCD), W(T_LCD_CAP), (y + 287u) * rb + x / 4u + 80u, 1))
      return ERR_LCD;
    g->lcd = (uint8_t *)(uintptr_t)W(T_LCD);
    g->lcd_rb = rb;
    g->lcd_x = x;
    g->lcd_y = y;
    ra[n] = W(T_LCD); rl[n++] = W(T_LCD_CAP);
  }
  for (i = 0; i < n; i++)
    for (j = i + 1; j < n; j++)
      if (overlap(ra[i], rl[i], ra[j], rl[j])) return ERR_OVERLAP;
  return 0;
}

/* Put every pointer and callback back, from this call's table. */
static void install(struct geom *g, const int32_t *t, unsigned needs) {
  struct gb_s *gb = g->gb;
  struct atomicgb_ctx *c = g->c;
  if (needs & NEED_ROM) {
    c->rom_data = g->rom;
    c->tags = g->tags;
    c->ram = g->ram;
    c->shift = g->shift;
    c->slots = g->slots;
    c->mask = (1u << g->shift) - 1u;
    c->npages = (g->rom_len + c->mask) >> g->shift;
    c->mru_page = 0xFFFFFFFFu;
    c->mru_base = 0;
  }
  if (needs & NEED_LCD) {
    c->lcd = g->lcd;
    c->lcd_rb = g->lcd_rb;
    c->lcd_off = (g->lcd_y * g->lcd_rb) + g->lcd_x / 4u;
    gb->display.lcd_draw_line = cb_lcd_line;
  }
  gb->gb_rom_read = cb_rom_read;
  gb->gb_cart_ram_read = cb_ram_read;
  gb->gb_cart_ram_write = cb_ram_write;
  gb->gb_error = cb_error;
  gb->gb_serial_tx = 0;
  gb->gb_serial_rx = 0;
  gb->gb_bootrom_read = 0;
  gb->direct.priv = c;
  gb->direct.frame_skip = (W(T_FLAGS) & 1u) != 0;
  gb->direct.interlace = (W(T_FLAGS) & 2u) != 0;
}

/* After INIT the geometry must not change under us. */
static int same_geometry(struct geom *g) {
  struct atomicgb_ctx *c = g->c;
  return c->rom_len == g->rom_len && c->shift == g->shift &&
         c->slots == g->slots;
}

static int resident(struct atomicgb_ctx *c, uint32_t page) {
  uint32_t i;
  for (i = 0; i < c->slots; i++)
    if ((uint32_t)c->tags[i] == page) return 1;
  return 0;
}

static void put_error(int32_t *t, struct atomicgb_ctx *c) {
  t[T_ERR_CODE] = (int32_t)c->fault_detail;
  t[T_ERR_ADDR] = (int32_t)c->fault_addr;
  t[T_WANT_PAGE] = (int32_t)c->want_page;
}

static void put_save(int32_t *t, struct atomicgb_ctx *c) {
  uint32_t type = c->cart_type, f = 0;
  if (BIT(type & 31) & TYPES_BATTERY) f |= 1;
  if (c->dirty) f |= 2;
  if (BIT(type & 31) & TYPES_RTC) f |= 4;
  if (c->ram_size) f |= 8;
  t[T_SAVE_SIZE] = (int32_t)c->ram_size;
  t[T_SAVE_FLAGS] = (int32_t)f;
  t[T_CART_TYPE] = (int32_t)type;
  t[T_RAM_NEEDED] = (int32_t)c->ram_size;
}

/* ---------- ops ---------- */

static int op_init(int32_t *t, struct geom *g) {
  struct gb_s *gb = g->gb;
  struct atomicgb_ctx *c = g->c;
  uint32_t len = g->rom_len, type, code, need, declared, sum, i;
  uint32_t header_page;

  memset(gb, 0, sizeof *gb);
  memset(c, 0, sizeof *c);
  c->rom_len = len;
  install(g, t, NEED_ROM | NEED_LCD);

  if (len < 0x150u) return ERR_ROM_SHORT;
  header_page = 0x100u >> g->shift; /* shift >= 9, so 0x100..0x14F is one page */
  if (!resident(c, header_page)) {
    c->want_page = header_page;
    t[T_WANT_PAGE] = (int32_t)header_page;
    t[T_ERR_ADDR] = 0x100;
    return ERR_ROM_MISS;
  }

  for (sum = 0, i = 0x134; i <= 0x14C; i++)
    sum = (sum - rom_fetch(c, i) - 1u) & 0xFFu;
  if (sum != rom_fetch(c, 0x14D)) return ERR_ROM_CHECKSUM;

  type = rom_fetch(c, 0x147);
  if (type > 0x1Fu || !(BIT(type) & TYPES_OK)) return ERR_ROM_TYPE;
  code = rom_fetch(c, 0x148);
  if (code > 8u) return ERR_ROM_SIZE;
  declared = 0x8000u << code;
  if (len != declared) return ERR_ROM_LENGTH;

  need = 0;
  if (BIT(type) & TYPES_MBC2) {
    need = 0x200u;
  } else if (BIT(type) & TYPES_RAM) {
    code = rom_fetch(c, 0x149);
    if (code < 1u || code > 4u) return ERR_RAM_CODE;
    need = code == 1u ? 0x800u : code == 2u ? 0x2000u
         : code == 3u ? 0x8000u : 0x20000u;
  }
  if (need && g->ram == 0) return ERR_RAM_SMALL;
  if (need > g->ram_cap) return ERR_RAM_SMALL;
  if (c->fault) {
    int rc = c->fault;
    c->fault = 0;
    return rc;
  }

  if (gb_init(gb, cb_rom_read, cb_ram_read, cb_ram_write, cb_error, c) !=
      GB_INIT_NO_ERROR)
    return ERR_ROM_TYPE;
  gb_init_lcd(gb, cb_lcd_line);
  install(g, t, NEED_ROM | NEED_LCD); /* gb_init cleared what install set */
  if (need && gb_get_save_size(gb) != need) return ERR_INTERNAL;
  if (c->fault) {
    int rc = c->fault;
    c->fault = 0;
    return rc;
  }

  c->cart_type = type;
  c->ram_size = need;
  c->magic = CTX_MAGIC;
  c->flags = ST_F_INIT;
  put_save(t, c);
  t[T_FRAMES] = 0;
  return ST_OK;
}

static int op_run(int32_t *t, struct geom *g) {
  struct gb_s *gb = g->gb;
  struct atomicgb_ctx *c = g->c;
  uint32_t max_i = W(T_MAX_INSNS), max_c = W(T_MAX_CYCLES), insns = 0;
  uint32_t hb = W(T_HALT_BUDGET);
  int rc;

  if (c->magic != CTX_MAGIC || !(c->flags & ST_F_INIT)) return ERR_NOT_INIT;
  if (c->flags & ST_F_POISONED) return ERR_POISONED;
  if (max_i == 0 && max_c == 0) return ERR_BUDGET;
  c->halt_budget = hb ? hb : ATOMICGB_HALT_DEFAULT;
  c->cycles = 0;
  c->fault = 0;
  gb->gb_frame = false;

  for (;;) {
    c->halt_iters = 0;
    c->halt_stalled = 0;
    /*
     * ATOMICGB_SNAPSHOT: the next order saves the registers (and the few
     * counters one instruction can change) here, once per instruction, so a
     * ROM page miss can be rolled back to this boundary and resumed.
     */
    __gb_step_cpu(gb);
    insns++;

    if (c->fault) {
      /*
       * ATOMICGB_ROLLBACK: the next order restores the snapshot here for
       * ERR_ROM_MISS and returns with the state still valid. Until then a
       * fault leaves the state unusable.
       */
      rc = c->fault;
      c->flags |= ST_F_POISONED;
      put_error(t, c);
      break;
    }
    /* Halted with nothing pending: finish the HALT, no interrupt entry. */
    if (gb->gb_halt && (gb->hram_io[IO_IF] & gb->hram_io[IO_IE]) == 0)
      gb->gb_halt = false;
    if (c->halt_stalled) c->halt_stalls++;
    if (gb->gb_frame) {
      c->frames++;
      rc = ST_FRAME;
      break;
    }
    if (c->halt_stalled) {
      rc = ST_HALT_STALL;
      break;
    }
    if ((max_i && insns >= max_i) || (max_c && c->cycles >= max_c)) {
      rc = ST_BUDGET;
      break;
    }
  }
  t[T_INSNS] = (int32_t)insns;
  t[T_CYCLES] = (int32_t)c->cycles;
  t[T_FRAMES] = (int32_t)c->frames;
  t[T_HALT_STALLS] = (int32_t)c->halt_stalls;
  t[T_PC] = (int32_t)gb->cpu_reg.pc.reg;
  put_save(t, c);
  return rc;
}

static int op_reset(int32_t *t, struct geom *g) {
  struct gb_s *gb = g->gb;
  struct atomicgb_ctx *c = g->c;
  uint32_t page = 0x100u >> g->shift;
  if (c->magic != CTX_MAGIC || !(c->flags & ST_F_INIT)) return ERR_NOT_INIT;
  if (!resident(c, page)) {
    c->want_page = page;
    t[T_WANT_PAGE] = (int32_t)page;
    t[T_ERR_ADDR] = 0x100;
    return ERR_ROM_MISS;
  }
  memset(gb->wram, 0, sizeof gb->wram);
  memset(gb->vram, 0, sizeof gb->vram);
  memset(gb->oam, 0, sizeof gb->oam);
  memset(gb->hram_io, 0, sizeof gb->hram_io);
  gb_reset(gb);
  c->fault = 0;
  c->fault_detail = 0;
  c->fault_addr = 0;
  c->flags = ST_F_INIT;
  c->frames = 0;
  t[T_FRAMES] = 0;
  t[T_ERR_CODE] = 0;
  t[T_ERR_ADDR] = 0;
  return ST_OK;
}

static int op_status(int32_t *t, struct geom *g) {
  struct gb_s *gb = g->gb;
  struct atomicgb_ctx *c = g->c;
  uint32_t f = 0;
  if (c->magic == CTX_MAGIC) {
    if (c->flags & ST_F_INIT) f |= 1;
    if (c->flags & ST_F_POISONED) f |= 2;
    if (gb->gb_halt) f |= 4;
    if (gb->hram_io[IO_LCDC] & 0x80) f |= 8;
    if (gb->gb_ime) f |= 16;
    if (c->dirty) f |= 32;
    t[T_FRAMES] = (int32_t)c->frames;
    t[T_HALT_STALLS] = (int32_t)c->halt_stalls;
    t[T_PC] = (int32_t)gb->cpu_reg.pc.reg;
    put_error(t, c);
  }
  t[T_STATE_FLAGS] = (int32_t)f;
  return ST_OK;
}

/* The only public symbol. The linker script places it at offset 0. */
AGB_ENTRY_ATTR
int atomicgb(int op, int table, int arg) {
  int32_t *t = (int32_t *)(uintptr_t)(uint32_t)table;
  struct geom g;
  unsigned needs;
  int rc;

  if (op < 0 || op > OP_LAST) return ERR_OP;
  if (table == 0 || (table & 3) != 0 || arg < ATOMICGB_TABLE_WORDS)
    return ERR_TABLE;
  if (op == OP_QUERY) {
    t[T_ABI_OUT] = ATOMICGB_ABI;
    t[T_STATE_SIZE] = (int32_t)sizeof(struct gb_s);
    t[T_CTX_SIZE] = (int32_t)sizeof(struct atomicgb_ctx);
    t[T_TABLE_WORDS] = ATOMICGB_TABLE_WORDS;
    return ST_OK;
  }
  if (t[T_ABI_IN] != ATOMICGB_ABI) return ERR_ABI;

  needs = (op == OP_INIT || op == OP_RUN || op == OP_RESET)
              ? (NEED_ROM | NEED_LCD)
              : 0;
  rc = bind(t, &g, needs);
  if (rc) return rc;

  if (op == OP_INIT) return op_init(t, &g);

  /* Every later op needs the context INIT left behind, and the same shape. */
  if (needs) {
    if (g.c->magic == CTX_MAGIC && !same_geometry(&g)) return ERR_CHANGED;
    install(&g, t, needs);
  }
  switch (op) {
  case OP_RUN:
    return op_run(t, &g);
  case OP_RESET:
    return op_reset(t, &g);
  case OP_JOYPAD:
    if (g.c->magic != CTX_MAGIC) return ERR_NOT_INIT;
    g.gb->direct.joypad = (uint8_t)W(T_JOY);
    return ST_OK;
  case OP_STATUS:
    return op_status(t, &g);
  case OP_SAVEINFO:
    if (g.c->magic != CTX_MAGIC) return ERR_NOT_INIT;
    put_save(t, g.c);
    return ST_OK;
  case OP_SHUTDOWN:
    if (g.c->magic == CTX_MAGIC) put_save(t, g.c);
    memset(g.gb, 0, sizeof *g.gb);
    memset(g.c, 0, sizeof *g.c);
    return ST_OK;
  default: /* OP_ACK_SAVE */
    if (g.c->magic != CTX_MAGIC) return ERR_NOT_INIT;
    g.c->dirty = 0;
    put_save(t, g.c);
    return ST_OK;
  }
}
