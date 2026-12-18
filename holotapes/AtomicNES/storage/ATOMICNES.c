/*
 * Atomic NES native core for the Pip-Boy 3000.
 *
 * NESIZM.h is the console (made from NESizm, MIT, tswilliamson). This is what
 * it needs to run here: the cartridge read from the card a piece at a time,
 * the picture scaled and written to the display, the frames kept on time, and
 * one entry point JavaScript can call. It's built into one raw, position
 * independent Cortex-M4 image, storage/ATOMICNES.bin
 * (HOLO/ATOMICNES/ATOMICNES.BIN on the device), and run with
 *   E.nativeCall(1, 'int(int,int,int)', fs.readFileSync(...))
 * Single entry point first in the image, no globals, no libc, no heap.
 *
 * Build: `npm run build` compiles this file (.scripts/build/native.ts), with
 * the common flags and the ones asked for here:
 *
 *   pipboy-build: -std=c99 -O2 -fropi -ffunction-sections -fdata-sections
 *   pipboy-build: -fno-unroll-loops -mllvm -inline-threshold=40
 *   pipboy-build: -Wno-return-type -Wall -Wextra -Wno-unused-parameter
 *   pipboy-build-max-bytes: 32768
 *
 * -fropi forms every table and function address PC-relative, and the build
 * fails if anything unresolved or writable is left or the image depends on
 * where it's loaded. The size limit is what fits in the Pip-Boy's internal
 * flash, and the last two flags are what keep the image under it: without
 * them it's 41 KB.
 *
 * Everything that changes lives in buffers the caller owns. The image keeps no
 * state between calls. Because JavaScript can move or free any of those
 * buffers (and the image itself) between calls, every call reads every address
 * from the table again, checks it, and puts every pointer back. Nothing from
 * an earlier call is trusted.
 *
 *   int atomicnes(int op, int table, int arg)
 *     table  address of an Int32Array of at least TABLE_WORDS words
 *     arg    the length of that table in words (must be >= TABLE_WORDS)
 *
 * It's the interface Atomic GB and Atomic GBC have, with the same numbers for
 * the same things. Words those two use for something the NES doesn't have are
 * free or mean something else here.
 *
 * Return value: >= 0 is a status, < 0 is an error.
 *
 *    0 ST_OK          done
 *    1 ST_FRAME       run: a frame completed
 *   -1 ERR_OP         unknown op
 *   -2 ERR_TABLE      table null, not 4-byte aligned, or too short
 *   -3 ERR_ABI        T_ABI_IN is not this one's
 *   -4 ERR_STATE      state buffer null, misaligned or too small
 *   -5 ERR_CTX        context buffer null, misaligned or too small
 *   -6 ERR_ROM_BUF    page buffers null, misaligned or too small
 *   -7 ERR_RAM_BUF    cartridge RAM buffer null or too small
 *   -8 ERR_LCD        picture origin or test buffer invalid
 *   -9 ERR_NOT_INIT   op needs a game that's started
 *  -10 ERR_POISONED   the game crashed earlier. RESET or INIT
 *  -12 ERR_OVERLAP    two of the caller's buffers overlap
 *  -13 ERR_CHANGED    the cache has another shape than CACHE_RESET was given
 *  -15 ERR_NO_FILL    ROM_LOADED with no such page asked for
 *  -16 ERR_SLOTS      too few pages
 *  -18 ERR_NO_CACHE   the op needs CACHE_RESET first
 *  -21 ERR_PAL        a game for PAL consoles only
 *  -22 ERR_ROM_TYPE   cartridge board (T_CART_TYPE) not supported
 *  -23 ERR_TRAINER    the file has a trainer (512 bytes of a copier's program)
 *  -24 ERR_ROM_LENGTH the file is shorter than its header says, or the header
 *                     asks for more than 1 MB of either kind
 *  -25 ERR_KIND       for an arcade machine or another console
 *  -26 ERR_RAM_SMALL  no RAM buffer for a cartridge that saves
 *  -30 ERR_ROM_MISS   a page of the game isn't in the cache. T_WANT_PAGE is
 *                     the page and T_SLOT the slot to fill. Nothing has
 *                     happened since the last instruction or line that was
 *                     complete. Fill it, call ROM_LOADED, call the op again
 *  -31 ERR_ROM_RANGE  ROM_REQUEST past the end of the game
 *  -33 ERR_EMU        the game ran into an opcode that stops the CPU. The
 *                     opcode is in T_ERR_CODE and where it is in T_ERR_ADDR
 *  -37 ERR_MOVED      one of the caller's buffers isn't where the table says
 *
 * Ops
 *   0 OP_QUERY     T_ABI_OUT, T_STATE_SIZE, T_CTX_SIZE, T_TABLE_WORDS,
 *                  T_MIN_SLOTS and T_WORK_SIZE. Needs only a table
 *   1 OP_INIT      Needs CACHE_RESET first. Reads the header, finds room for
 *                  the cartridge's own RAM and starts the game. May miss, for
 *                  the last page of its program
 *   2 OP_RUN       Runs until a frame's picture is done
 *   3 OP_RESET     Power off and on. The saved RAM and the cache stay
 *   4 OP_JOYPAD    Sets the joypad from T_JOY
 *   5 OP_STATUS    T_STATE_FLAGS, T_FRAMES, T_PC, the cache's counters and the
 *                  last error. Works before INIT
 *   6 OP_SAVEINFO  T_SAVE_SIZE and T_SAVE_FLAGS
 *   7 OP_SHUTDOWN  Wipes the context, so the buffers can be freed
 *   8 OP_ACK_SAVE  The caller has saved the cartridge's RAM
 *   9 OP_CACHE_RESET  Empties the cache and the context. Before INIT
 *  10 OP_ROM_REQUEST  Is the page in T_WANT_PAGE there? ST_OK, or a miss as
 *                  RUN gives. For reading ahead
 *  11 OP_ROM_LOADED  The page in T_WANT_PAGE is now in slot T_SLOT, or it's
 *                  where T_FILL says with its neighbor, and both are copied
 *  12 OP_FORGET    The pages in the T_ROM buffer have been drawn over. All of
 *                  them are missing again, and T_OFF is looked at
 *  13 OP_PLAY      The frame loop. See op_play
 *
 * Table (Int32Array, TABLE_WORDS words). IN is set by the caller, OUT by us.
 *    0 T_ABI_IN       IN  ABI the caller was written for
 *    1 T_STATE        IN  struct nes, 4-byte aligned
 *    2 T_STATE_CAP    IN  its capacity in bytes
 *    3 T_CTX          IN  the context, 4-byte aligned
 *    4 T_CTX_CAP      IN  its capacity in bytes
 *    5 T_ROM          IN  pages of the game: T_SLOTS0 of 1 KB
 *    6 T_ROM_CAP      IN  its capacity
 *    7 T_TAGS         IN  8 bytes a slot, 4-byte aligned. The contents are ours
 *    8 T_TAGS_CAP     IN  its capacity in bytes
 *    9 T_ROM_LEN      IN  the file's length without its 16 byte header
 *   10 T_OFF          IN  how many slots at the start of T_ROM the caller needs for
 *                         something else now. CACHE_RESET and FORGET look at it
 *   11 T_SLOTS        IN  pages there's room for: T_SLOTS0, T_SLOTS1 and four
 *                         for each piece, at most 254
 *   12 T_RAM          IN  8 KB for the cartridge's RAM if it's saved, or 0
 *   13 T_RAM_CAP      IN  its capacity in bytes
 *   14 T_LCD          IN  0 to draw on the display. Or a buffer of 256 x 240
 *                         RGB565 pixels to draw in, for the tests
 *   15 T_LCD_CAP      IN  its capacity in bytes
 *   16 T_HDR0         IN  the file's header, bytes 4 to 7
 *   17 T_LCD_X        IN  the picture's corner on the display
 *   18 T_LCD_Y        IN
 *   19 T_JOY          IN  joypad, a 0 bit is down: A 01 B 02 SELECT 04 START 08
 *                         RIGHT 10 LEFT 20 UP 40 DOWN 80
 *   20 T_WORK_SIZE    OUT op 0: what T_WORK needs
 *   22 T_FLAGS        IN  run: bit 2 draws nothing. Bits 4 and 5 are 0 to 3
 *                         frames to run, undrawn, before the one it's for
 *   23 T_HDR1         IN  the file's header, bytes 8 to 11
 *   24 T_ABI_OUT      OUT op 0
 *   25 T_STATE_SIZE   OUT op 0
 *   26 T_CTX_SIZE     OUT op 0
 *   27 T_TABLE_WORDS  OUT op 0
 *   28 T_ERR_CODE     OUT detail of the last error
 *   29 T_ERR_ADDR     OUT where
 *   30 T_WANT_PAGE    OUT the page that's missing. IN for ROM_REQUEST
 *   31 T_FRAMES       OUT frames since INIT or RESET
 *   34 T_SAVE_SIZE    OUT bytes the cartridge saves (8192 or 0)
 *   35 T_SAVE_FLAGS   OUT bit 0 it saves, bit 1 there's something to save
 *   36 T_CART_TYPE    OUT the cartridge's mapper number
 *   37 T_RAM_NEEDED   OUT as T_SAVE_SIZE
 *   38 T_STATE_FLAGS  OUT bit 0 started, 1 crashed, 5 something to save
 *   40 T_PC           OUT program counter
 *   41 T_SLOT         OUT the slot to fill
 *   42 T_HITS         OUT pages looked up that were there
 *   43 T_MISSES       OUT pages that weren't
 *   44 T_EVICTIONS    OUT pages thrown out to make room
 *   47 T_RAM_DIRTY    OUT 1 when there's something to save
 *   48 T_MAP          IN  a byte for each page of the game. Ours
 *   49 T_MAP_CAP      IN  its capacity in bytes
 *   51 T_MIN_SLOTS    OUT op 0
 *   52 T_AUD          IN  where the frame's sound goes (16-bit, mono, AUD_SAMPLES
 *                         a frame), or 0
 *   53 T_AUD_CAP      IN  its capacity in bytes
 *   54 T_AUD_N        OUT run: samples written
 *   55 T_AUD_WANT     IN  run: samples to write, AUD_SAMPLES to AUD_MAX
 *   56 T_HDR2         IN  the file's header, bytes 12 to 15
 *   57 T_IN_DIR       IN/OUT PLAY, four words: frames left on up (negative)
 *                         or down, wheel clicks waiting for their turn the
 *                         same way, then both again for left and right
 *   61 T_IN_BTN       IN/OUT PLAY, four words: frames left on A, B, SELECT
 *                         and START
 *   65 T_IN_HELD      IN  PLAY: what's held down now, as bits of T_JOY (but 1
 *                         is down)
 *   66 T_IN_HOLD      IN  PLAY: frames one wheel click holds a direction
 *   67 T_PLAY         IN/OUT PLAY: bits 0 and 1 are how readily a frame goes
 *                         undrawn (0 to 2). Bit 2 starts the clock again,
 *                         bit 3 says the display has nothing of the game on
 *                         it (and T_WORK nothing of ours) and bit 4 that the
 *                         caller found its sound queue empty in the middle of
 *                         a game. PLAY clears those three and sets bits 5 and
 *                         6 to how many times it has made that queue longer
 *   68 T_AUD1         IN  PLAY: sound buffers of one, two and three frames,
 *   69 T_AUD2             or T_AUD1 0 for no sound. PLAY points T_AUD at the
 *   70 T_AUD3             one its batch fills: T_AUD_N says how much
 *   71 T_AUD_Q        IN/OUT PLAY: samples waiting in the caller's queue
 *   72 T_DRAWN        OUT PLAY: frames drawn since INIT
 *   73 T_FILL         I/O 0, or the address of two pages read from the card: the
 *                         one that was missing and its neighbor, from the even
 *                         one of them on. ROM_LOADED takes them from there, and
 *                         so does PLAY, which saves that call. Cleared by both
 *   74 T_WORK         IN  room to draw in (op 0 says how much), 4-byte aligned.
 *                         Best in the CPU's own memory (0x10000000), which it
 *                         can read while it's writing to the display
 *   75 T_ROM1         IN  more pages: T_SLOTS1 of them, or 0
 *   76 T_PIECE        IN  seven words: more pages, in pieces of 4 KB, or 0
 *   83 T_SLOTS0       IN  how many slots are in T_ROM
 *   84 T_PIN          I/O which buffers are in the interpreter's own memory, a
 *                         bit each in the order of pin[], and bit 16 when the
 *                         caller has just looked their addresses up. The
 *                         interpreter moves them when it runs short of room,
 *                         and the memory they were in is then someone else's.
 *                         Any call answers ERR_MOVED and does nothing when
 *                         that has happened since bit 16 was last set. 0
 *                         checks nothing
 *   85 T_PIN_SUM      --- kept for that check
 *   86 T_MOVES        OUT how many times it has answered ERR_MOVED
 *   87 T_SLOTS1       IN  how many slots are in T_ROM1
 *
 * The cache. A page is 1 KB of the file after its header, the program first
 * and the pictures after it, which is the smallest piece any board swaps. The
 * console keeps a pointer for each 1 KB it can see, forgets them all at the
 * start of every call, and asks nes_rom the first time it needs one again. So
 * a page that's used is marked once a call, and the one thrown out is the one
 * that's been left alone for the longest.
 *
 * The card gives 2.5 KB as quickly as it gives 1, so every page comes with its
 * neighbor: a game switches banks of 2 to 8 KB and wants the rest of one soon.
 * It's put in as if it was last used half as long ago as the oldest page, so it
 * goes first if nothing wants it. Over 14 games that took a fifth off what's
 * read. Pages of 256 bytes, which Atomic GB and Atomic GBC have, took half as
 * much again: an NES game keeps to few pages at a time, and what it misses is
 * new to it.
 *
 * RAM on the cartridge is in the same slots, taken out of the cache for good:
 * 8 KB for pictures when there's no ROM for them, 2 KB for two more name
 * tables, and 8 KB of work RAM a page at a time as the game first writes to it.
 * They're never in the T_ROM buffer, which is the firmware's screen buffer and
 * gets drawn over by the menus. RAM that's saved has a buffer of its own.
 */

#define ATOMICNES_ABI 1
#define TABLE_WORDS 88
#define MIN_SLOTS 28
#define MAX_SLOTS 254

#include <stddef.h>
#include <stdint.h>

void *memset(void *d, int v, size_t n);
void *memcpy(void *d, const void *s, size_t n);

#include "NESIZM.h"

/* The image links with no libc, and the compiler asks for these. The build
 * has -fno-builtin, so the loops aren't turned back into calls to themselves. */
void *memset(void *d, int v, size_t n) {
  uint8_t *p = (uint8_t *)d;
  const uint32_t w = (uint32_t)(v & 255) * 0x01010101u;
  if (!((uintptr_t)p & 3u))
    for (; n >= 4u; n -= 4u, p += 4) *(uint32_t *)(void *)p = w;
  while (n--) *p++ = (uint8_t)v;
  return d;
}
void *memcpy(void *d, const void *s, size_t n) {
  uint8_t *p = (uint8_t *)d;
  const uint8_t *q = (const uint8_t *)s;
  /* This CPU reads words from anywhere. */
  if (!((uintptr_t)p & 3u))
    for (; n >= 4u; n -= 4u, p += 4, q += 4)
      *(uint32_t *)(void *)p = *(const volatile uint32_t *)(const void *)q;
  while (n--) *p++ = *q++;
  return d;
}
void __aeabi_memclr4(void *d, size_t n) { memset(d, 0, n); }
void __aeabi_memclr8(void *d, size_t n) { memset(d, 0, n); }
void __aeabi_memclr(void *d, size_t n) { memset(d, 0, n); }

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
#define T_OFF 10
#define T_SLOTS 11
#define T_RAM 12
#define T_RAM_CAP 13
#define T_LCD 14
#define T_LCD_CAP 15
#define T_HDR0 16
#define T_LCD_X 17
#define T_LCD_Y 18
#define T_JOY 19
#define T_WORK_SIZE 20
#define T_FLAGS 22
#define T_HDR1 23
#define T_ABI_OUT 24
#define T_STATE_SIZE 25
#define T_CTX_SIZE 26
#define T_TABLE_WORDS 27
#define T_ERR_CODE 28
#define T_ERR_ADDR 29
#define T_WANT_PAGE 30
#define T_FRAMES 31
#define T_SAVE_SIZE 34
#define T_SAVE_FLAGS 35
#define T_CART_TYPE 36
#define T_RAM_NEEDED 37
#define T_STATE_FLAGS 38
#define T_PC 40
#define T_SLOT 41
#define T_HITS 42
#define T_MISSES 43
#define T_EVICTIONS 44
#define T_RAM_DIRTY 47
#define T_MAP 48
#define T_MAP_CAP 49
#define T_MIN_SLOTS 51
#define T_AUD 52
#define T_AUD_CAP 53
#define T_AUD_N 54
#define T_AUD_WANT 55
#define T_HDR2 56
#define T_IN_DIR 57
#define T_IN_BTN 61
#define T_IN_HELD 65
#define T_IN_HOLD 66
#define T_PLAY 67
#define T_AUD1 68
#define T_AUD2 69
#define T_AUD3 70
#define T_AUD_Q 71
#define T_DRAWN 72
#define T_FILL 73
#define T_WORK 74
#define T_ROM1 75
#define T_PIECE 76
#define PIECES 7
#define T_SLOTS0 83
#define T_PIN 84
#define T_PIN_SUM 85
#define T_MOVES 86
#define T_SLOTS1 87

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
#define OP_CACHE_RESET 9
#define OP_ROM_REQUEST 10
#define OP_ROM_LOADED 11
#define OP_FORGET 12
#define OP_PLAY 13
#define OP_LAST 13

/* Status and error codes. */
#define ST_OK 0
#define ST_FRAME 1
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
#define ERR_OVERLAP (-12)
#define ERR_CHANGED (-13)
#define ERR_NO_FILL (-15)
#define ERR_SLOTS (-16)
#define ERR_NO_CACHE (-18)
#define ERR_PAL (-21)
#define ERR_ROM_TYPE (-22)
#define ERR_TRAINER (-23)
#define ERR_ROM_LENGTH (-24)
#define ERR_KIND (-25)
#define ERR_RAM_SMALL (-26)
#define ERR_ROM_MISS (-30)
#define ERR_ROM_RANGE (-31)
#define ERR_EMU (-33)
#define ERR_MOVED (-37)

#define CTX_MAGIC 0x3153454Eu   /* "NES1" */
#define CACHE_MAGIC 0x4353454Eu /* "NESC" */
#define ST_F_INIT 1u
#define ST_F_POISONED 2u
#define SLOT_NONE 0xFFFFFFFFu
#define SAVE_SIZE 8192u

/* The firmware plays "16 kHz" sound through I2S at 96 MHz / 256 / 23, which
 * is 16,304.35 Hz. A frame of the NES is 16.639 ms, and that is 271 samples. */
#define AUD_SAMPLES NES_SAMPLES
#define AUD_MAX (3u * NES_SAMPLES)
/* A frame of PLAY in the clocks of the CPU this runs on: the time the speaker
 * takes over those samples, 271 * 256 * 23 / 96 MHz, at 168 MHz. Both clocks
 * come from the one crystal, so a game paced by it makes sound exactly as fast
 * as it's played, and it's 60.16 frames a second against the NES's 60.10. */
#define PLAY_PERIOD 2792384u
/* How long PLAY waits inside the call for a frame that's nearly due. */
#define PLAY_WAIT 840000u

/* The picture: lines 8 to 232 (a TV never showed all 240), three at a time.
 * Three lines of 256 pixels become four rows of 384. */
#define PIC_TOP 8u
#define PIC_LINES 225u
#define GROUPS 75u
#define SEGS 8u

struct nes_line {
  uint32_t bg[32];
  uint32_t sp[32];
};

/* T_WORK. Nothing in here is kept from one frame to the next but the colors,
 * which are made again when PLAY is told the display has been used. */
struct nes_work {
  uint32_t row[2][192];  /* two lines stretched to 384 pixels */
  struct nes_line l[3];  /* the three being drawn, as nibbles */
  uint32_t pt[512];      /* for two pixels: the three they become */
  uint16_t col[32];
};

struct nes_ctx {
  /* Cache. Fixed by CACHE_RESET, checked on every later call. */
  uint32_t cache_magic;
  uint32_t rom_len;
  uint32_t slots, n0, n1;
  uint32_t clock; /* use stamp source */
  uint32_t hits, misses, evictions;
  uint32_t pend; /* a fill is outstanding, of this page in this slot */
  uint32_t pend_page;
  uint32_t pend_slot;
  uint32_t age; /* of the oldest page, when claim() last looked */
  /* Slots that are RAM of the cartridge: 8 for pictures, 8 of work RAM and 2
   * name tables. 0xFF none yet. */
  uint8_t pin[18];
  /* Emulator half. */
  uint32_t magic;
  uint32_t flags; /* ST_F_* */
  uint32_t err_code, err_addr;
  uint32_t dirty;
  uint32_t frames;
  uint32_t drawn;
  uintptr_t self; /* where the state was when its pointers were made */
  /* A run of more than one frame. */
  uint8_t b_on, b_left, b_new;
  uint16_t b_aud, b_end;
  /* PLAY */
  uint8_t p_on, p_mid, p_n, p_bf, p_dark, p_skip, p_more;
  uint32_t p_next, p_t0, p_uc, p_dc;
  /* The display: for each piece of each group a hash of what's on it, which
   * colors it was drawn with, and what those changed into. */
  uint8_t bid, bprev, palseq, palok, lsp;
  uint8_t gid[GROUPS];
  uint32_t chg;
  uint32_t hash[GROUPS * SEGS];
  uint32_t spread[256];
  /* Rebuilt each call. */
  struct nes *s;
  uint32_t npages;
  uint8_t *rom0, *rom1;
  uint8_t *piece[PIECES];
  int32_t *tags;
  uint32_t *stamps;
  uint8_t *map;
  uint8_t *ram;
  struct nes_work *z;
  uint32_t lx, ly;
  uint16_t *out;
};

#define CTX(s) ((struct nes_ctx *)(s)->host)

/* ---------- the cache ---------- */

static uint8_t *slot_ptr(const struct nes_ctx *c, uint32_t k) {
  if (k < c->n0) return c->rom0 + (k << 10);
  k -= c->n0;
  if (k < c->n1) return c->rom1 + (k << 10);
  k -= c->n1;
  return c->piece[k >> 2] + ((k & 3u) << 10);
}

/* Everything the console knows about where pages are. */
static void forget(struct nes *s) {
  uint32_t i;
  for (i = 24; i < 64u; i++) s->rd[i] = s->wr[i] = 0;
  for (i = 0; i < 8u; i++) s->ch[i] = 0;
  s->remap = 1;
}

/* A slot from `from` on for something new: an empty one, or the one nobody
 * has used for the longest. SLOT_NONE when they're all RAM. */
static NES_COLD uint32_t claim(struct nes_ctx *c, uint32_t from) {
  uint32_t i, best = SLOT_NONE, none = SLOT_NONE, age, old = 0;
  int32_t tag;
  for (i = from; i < c->slots; i++) {
    tag = c->tags[i];
    if (tag == -1 && none == SLOT_NONE) none = i;
    if (tag < 0) continue;
    age = c->clock - c->stamps[i];
    if (best == SLOT_NONE || age > old) {
      best = i;
      old = age;
    }
  }
  c->age = old;
  if (none != SLOT_NONE) best = none;
  if (best == SLOT_NONE) return best;
  tag = c->tags[best];
  if (tag >= 0) {
    if ((uint32_t)tag < c->npages) c->map[tag] = 0xFF;
    c->evictions++;
    c->tags[best] = -1;
  }
  forget(c->s);
  return best;
}

static const uint8_t *page_find(struct nes_ctx *c, uint32_t page) {
  const uint32_t k = c->map[page];
  if (k >= c->slots || (uint32_t)c->tags[k] != page) return 0;
  c->stamps[k] = ++c->clock;
  c->hits++;
  return slot_ptr(c, k);
}

static void page_miss(struct nes_ctx *c, uint32_t page) {
  const uint32_t k = claim(c, 0);
  c->pend = 1;
  c->pend_page = page;
  c->pend_slot = k;
  c->misses++;
}

static NES_OUT const uint8_t *nes_rom(struct nes *s, uint32_t page) {
  struct nes_ctx *c = CTX(s);
  const uint8_t *p;
  if (page >= c->npages) page %= c->npages;
  p = page_find(c, page);
  if (!p) page_miss(c, page);
  return p;
}

/* A slot that's RAM from now on. */
static NES_COLD uint8_t *pinned(struct nes_ctx *c, uint32_t i, int make) {
  uint32_t k = c->pin[i];
  uint8_t *p;
  if (k == 0xFFu) {
    if (!make) return 0;
    k = claim(c, c->n0);
    if (k == SLOT_NONE) return 0;
    c->tags[k] = -2;
    c->pin[i] = (uint8_t)k;
    p = slot_ptr(c, k);
    memset(p, 0, 1024);
    return p;
  }
  return slot_ptr(c, k);
}

static uint8_t *nes_cram(struct nes *s, uint32_t i) {
  return pinned(CTX(s), i, 1);
}

static uint8_t *nes_wram(struct nes *s, uint32_t i, int wr) {
  struct nes_ctx *c = CTX(s);
  if (!c->ram) return pinned(c, 8u + i, wr);
  if (wr) c->dirty = 1;
  return c->ram + (i << 10);
}

/* ---------- the display ---------- */

/*
 * The Pip-Boy's LCD is on the STM32's FSMC bus, 16 bits wide: a write to
 * 0x60000000 is a command and one to 0x60020000 is data. 0x2A and 0x2B set
 * the columns and rows of a window and 0x2C starts a run of RGB565 pixels
 * that fills it. The bus makes two writes of a word, the low half first, and
 * the CPU goes on while it does. That's where the colors are worked out, so
 * they cost nothing: all it waits for is the display. Two 16-bit writes in
 * place of each word made a whole picture 2.4 ms slower on a real device.
 *
 * How long a write takes is the bus's write timing (BWTR1, in use when BCR1
 * has EXTMOD set): address setup and data setup, in clock cycles of 5.95 ns.
 * The firmware has 9 and 8 there, 107 ns a write, and a whole picture is
 * 115,200 of them. While a group is written here it's 3 and 8: 71 ns a write,
 * with the strobe low for 48 ns as the firmware has it. Only the wait before
 * it is shorter. The firmware's own value goes back after every group, and
 * nothing is changed when its wait isn't longer than this or its strobe is
 * shorter.
 *
 * Don't make it faster by the data sheet. The display is an ILI9488, and its
 * data sheet asks for 40 ns a write, but on a real device, with the display
 * read back (command 0x2E) against the picture it should hold, 48 ns a write
 * had wrong pixels, and 54 ns was right on a still picture and not always on
 * a moving one. That was measured with Atomic GB and Atomic GBC, which have
 * the same timing. On the same Pip-Boy, pictures of noise that Atomic NES drew
 * over their opposite read back right at 3 and 8 and still at 48 ns, but not
 * at 36. How much room there is depends on how the writes come.
 */
#define LCD_CMD(v) (*(volatile uint16_t *)0x60000000u = (uint16_t)(v))
#define LCD_DAT(v) (*(volatile uint16_t *)0x60020000u = (uint16_t)(v))
#define LCD_TWO(v) (*(volatile uint32_t *)0x60020000u = (v))
#define BCR1 (*(volatile uint32_t *)0xA0000000u)
#define BWTR1 (*(volatile uint32_t *)0xA0000104u)
#define BUS_FAST 0x0803u

/*
 * The time, for PLAY: the Cortex-M4's cycle counter, which the firmware leaves
 * running and never writes. It wraps every 25 seconds, so only differences are
 * used.
 */
#define CLOCK() (*(volatile uint32_t *)0xE0001004u)
#define CLOCK_ON()                                                             \
  (*(volatile uint32_t *)0xE000EDFCu |= 1u << 24,                              \
   *(volatile uint32_t *)0xE0001000u |= 1u)

/* The colors, made from the signal the console sends. palette.py in the notes
 * prints this. */
static const uint32_t rgb_tab[64] = {
    0x585858, 0x002278, 0x0A0E9E, 0x2C009E, 0x4D0078, 0x61003B, 0x610300,
    0x4D1300, 0x2C2800, 0x0A3B00, 0x004500, 0x004300, 0x00363B, 0x000000,
    0x000000, 0x000000, 0xA4A4A4, 0x0955D3, 0x3036FF, 0x641DFF, 0x9412D3,
    0xB1137A, 0xB1231E, 0x943E00, 0x645E00, 0x317A00, 0x0A8900, 0x00871E,
    0x00737A, 0x000000, 0x000000, 0x000000, 0xFFFFFF, 0x50A9FF, 0x7F85FF,
    0xB969FF, 0xEE5AFF, 0xFF5DD1, 0xFF7069, 0xEE8F1A, 0xB9B300, 0x7FD100,
    0x50E21A, 0x36DF69, 0x36CAD1, 0x414141, 0x000000, 0x000000, 0xFFFFFF,
    0xB4DBFF, 0xC9CCFF, 0xE2BFFF, 0xF8B8FF, 0xFFBAEC, 0xFFC2BF, 0xF8D09A,
    0xE2DF85, 0xC9EC85, 0xB4F39A, 0xA8F2BF, 0xA7E9EC, 0xADADAD, 0x000000,
    0x000000};

/* Halfway between two colors, and between two pairs of them. */
#define MIX1(a, b) (((a) & (b)) + ((((a) ^ (b)) & 0xF7DEu) >> 1))
#define MIX2(a, b) (((a) & (b)) + ((((a) ^ (b)) & 0xF7DEF7DEu) >> 1))

/* Entry i of the palette (the sprites' are 16 to 31) as the display has it. */
static NES_COLD uint32_t color(const struct nes *s, uint32_t i) {
  uint32_t v = s->pal[(i & 3u) ? i : 0u], r, g, b;
  if (s->mask & 1u) v &= 0x30u;
  v = rgb_tab[v];
  r = v >> 16;
  g = (v >> 8) & 255u;
  b = v & 255u;
  /* Emphasis takes the other two colors down by about a quarter. */
  v = s->mask >> 5;
  if (v & 6u) r = r * 3u / 4u;
  if (v & 5u) g = g * 3u / 4u;
  if (v & 3u) b = b * 3u / 4u;
  return ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
}

/* The colors have changed, or the work memory was used for something else. */
static NES_COLD void colors(struct nes_ctx *c) {
  struct nes *s = c->s;
  struct nes_work *z = c->z;
  uint32_t i, k, chg = 0, v, a, b;
  for (i = 0; i < 32u; i++) {
    v = color(s, i);
    if (!c->palok || z->col[i] != v) chg |= 1u << i;
    z->col[i] = (uint16_t)v;
  }
  c->palseq = s->palseq;
  if (!chg) return;
  c->chg = chg;
  c->palok = 1;
  c->bprev = c->bid;
  if (!++c->bid) c->bid = 1;
  for (i = 0; i < 16u; i++)
    for (k = 0; k < 16u; k++) {
      a = z->col[k];
      b = z->col[i];
      z->pt[(i * 16u + k) * 2u] = a | (MIX1(a, b) << 16);
      z->pt[(i * 16u + k) * 2u + 1u] = b;
    }
}

/* One pixel: the sprite's, or the background's under it. */
#define PIX(sh)                                                                \
  (v = (q >> (sh)) & 15u, v ? z->col[16u + v] : z->col[(w >> (sh)) & 15u])

/*
 * n words (8 pixels each) of a line to the display as 12 pixels each, and to
 * o for the row after. Two pixels are three on the display, the middle one
 * half of each. With mix it's the halfway of this line and that one.
 */
NES_IN void row_put(const struct nes_work *z, const uint32_t *bg,
                    const uint32_t *sp, uint32_t n, uint32_t *o,
                    const uint32_t *mix, const int mixed) {
  const uint32_t *const pt = z->pt;
  uint32_t i, w, q, x0, x1, x2, h, v;
#define OUT3()                                                                 \
  do {                                                                         \
    o[0] = x0;                                                                 \
    if (mixed) v = mix[0], x0 = MIX2(x0, v);                                   \
    LCD_TWO(x0);                                                               \
    o[1] = x1;                                                                 \
    if (mixed) v = mix[1], x1 = MIX2(x1, v);                                   \
    LCD_TWO(x1);                                                               \
    o[2] = x2;                                                                 \
    if (mixed) v = mix[2], x2 = MIX2(x2, v), mix += 3;                         \
    LCD_TWO(x2);                                                               \
    o += 3;                                                                    \
  } while (0)
  for (i = 0; i < n; i++) {
    w = bg[i];
    q = sp ? sp[i] : 0u;
    if (!q) {
      for (h = 0; h < 2u; h++) {
        const uint32_t *e = pt + (w & 255u) * 2u;
        const uint32_t *f = pt + ((w >> 8) & 255u) * 2u;
        x0 = e[0];
        x1 = e[1];
        x2 = f[0];
        x1 |= x2 << 16;
        x2 = (x2 >> 16) | (f[1] << 16);
        w >>= 16;
        OUT3();
      }
    } else {
      for (h = 0; h < 2u; h++) {
        uint32_t a = PIX(0), b = PIX(4), d = PIX(8), e = PIX(12);
        x0 = a | (MIX1(a, b) << 16);
        x1 = b | (d << 16);
        x2 = MIX1(d, e) | (e << 16);
        w >>= 16;
        q >>= 16;
        OUT3();
      }
    }
  }
#undef OUT3
}

static NES_OUT void row_plain(const struct nes_work *z, const uint32_t *bg,
                              const uint32_t *sp, uint32_t n, uint32_t *o) {
  row_put(z, bg, sp, n, o, 0, 0);
}
static NES_OUT void row_mixed(const struct nes_work *z, const uint32_t *bg,
                              const uint32_t *sp, uint32_t n, uint32_t *o,
                              const uint32_t *mix) {
  row_put(z, bg, sp, n, o, mix, 1);
}

/* n pieces of 32 pixels of a group, from piece a, to the display: four rows
 * from its three lines. */
static void blit(struct nes_ctx *c, uint32_t g, uint32_t a, uint32_t n) {
  struct nes_work *z = c->z;
  const uint32_t w0 = a * 4u, nw = n * 4u;
  const uint32_t x = c->lx + a * 48u, e = x + n * 48u - 1u, y = c->ly + g * 4u;
  const uint32_t *sp[3];
  uint32_t i;
  for (i = 0; i < 3u; i++)
    sp[i] = (c->lsp >> i) & 1u ? z->l[i].sp + w0 : 0;
  LCD_CMD(0x2A);
  LCD_DAT(x >> 8); LCD_DAT(x & 255u);
  LCD_DAT(e >> 8); LCD_DAT(e & 255u);
  LCD_CMD(0x2B);
  LCD_DAT(y >> 8); LCD_DAT(y & 255u);
  LCD_DAT((y + 3u) >> 8); LCD_DAT((y + 3u) & 255u);
  LCD_CMD(0x2C);
  row_plain(z, z->l[0].bg + w0, sp[0], nw, z->row[0]);
  row_mixed(z, z->l[1].bg + w0, sp[1], nw, z->row[1], z->row[0]);
  row_mixed(z, z->l[2].bg + w0, sp[2], nw, z->row[0], z->row[1]);
  for (i = 0; i < nw * 6u; i++) LCD_TWO(z->row[0][i]);
}

/* Which pieces of the three lines have a pixel in a color that changed. */
static NES_COLD uint32_t uses(const struct nes_ctx *c, uint32_t chg) {
  uint32_t d = 0, e, i, j, v, w;
  for (; chg; chg &= chg - 1u) {
    e = (uint32_t)__builtin_ctz(chg);
    v = (e & 15u) * 0x11111111u;
    for (j = 0; j < 3u; j++) {
      const uint32_t *p = e < 16u ? c->z->l[j].bg : c->z->l[j].sp;
      if (e >= 16u && (!((c->lsp >> j) & 1u) || !(e & 3u))) continue;
      for (i = 0; i < 32u; i++) {
        w = p[i] ^ v;
        if ((w - 0x11111111u) & ~w & 0x88888888u) d |= 1u << (i >> 2);
      }
    }
  }
  return d;
}

/* Three lines are ready. What's different from what the display shows goes
 * to it: a group is eight pieces across, each with a hash of its pixels. Two
 * different pieces with the same one would leave the old one there, one time
 * in four thousand million. */
static NES_OUT void flush(struct nes_ctx *c, uint32_t g) {
  struct nes_work *z = c->z;
  uint32_t *hp = c->hash + g * SEGS;
  uint32_t d = 0, k, j, h, a, n, v, bw;
  if (c->palseq != c->s->palseq || !c->palok) colors(c);
  for (k = 0; k < SEGS; k++) {
    h = k;
    for (j = 0; j < 3u; j++) {
      const uint32_t *p = z->l[j].bg + k * 4u;
      h = (h ^ p[0]) * 0x9E3779B1u;
      h = (h ^ p[1]) * 0x9E3779B1u;
      h = (h ^ p[2]) * 0x9E3779B1u;
      h = (h ^ p[3]) * 0x9E3779B1u;
      if ((c->lsp >> j) & 1u) {
        p = z->l[j].sp + k * 4u;
        for (n = 0; n < 4u; n++)
          if (p[n]) h = (h + p[n] + n + (h >> 15)) * 0x85EBCA77u;
      }
      h ^= h >> 16;
    }
    if (hp[k] != h) {
      hp[k] = h;
      d |= 1u << k;
    }
  }
  if (c->gid[g] != c->bid) {
    v = c->chg;
    /* A few new colors: only what has them. A fade: everything. */
    if (c->gid[g] && c->gid[g] == c->bprev && !(v & (v - 1u) & ((v & (v - 1u)) - 1u)))
      d |= uses(c, v);
    else
      d = 255;
    c->gid[g] = c->bid;
  }
  if (!d) return;
  bw = BWTR1;
  if ((BCR1 & 0x4000u) && (bw & 15u) > (BUS_FAST & 15u) &&
      ((bw >> 8) & 255u) >= (BUS_FAST >> 8))
    BWTR1 = (bw & ~0xFF0Fu) | BUS_FAST;
  while (d) {
    a = (uint32_t)__builtin_ctz(d);
    n = (uint32_t)__builtin_ctz(~(d >> a));
    d &= ~(((1u << n) - 1u) << a);
    blit(c, g, a, n);
  }
  BWTR1 = bw;
}

static NES_COLD void line_test(struct nes_ctx *c, uint32_t ln,
                               const struct nes_line *l, int sp) {
  uint32_t i, v;
  for (i = 0; i < 256u; i++) {
    v = sp > 0 ? (l->sp[i >> 3] >> ((i & 7u) * 4u)) & 15u : 0u;
    if (v) v += 16u;
    else v = (l->bg[i >> 3] >> ((i & 7u) * 4u)) & 15u;
    c->out[ln * 256u + i] = (uint16_t)color(c->s, v);
  }
}

static NES_OUT int nes_row(struct nes *s, uint32_t ln) {
  struct nes_ctx *c = CTX(s);
  const uint32_t n = ln - PIC_TOP, g = n / 3u, k = n - g * 3u;
  struct nes_line *l = &c->z->l[c->out ? 0u : k];
  int r;
  if (n >= PIC_LINES && !c->out) return 0;
  if (s->mask & 8u) {
    r = s->latch[0] == 255u ? bg_line(s, l->bg, c->spread)
                            : bg_line_latch(s, l->bg, c->spread);
    if (r) return r;
    if (!(s->mask & 2u)) l->bg[0] = 0;
  } else {
    memset(l->bg, 0, sizeof l->bg);
  }
  r = s->mask & 16u ? spr_line(s, ln, l->bg, l->sp, c->spread) : 0;
  if (r < 0) return r;
  if (c->out) {
    line_test(c, ln, l, r);
    return 0;
  }
  c->lsp = (uint8_t)((c->lsp & ~(1u << k)) | ((uint32_t)r << k));
  if (k == 2u) flush(c, g);
  return 0;
}

/* ---------- table checks ---------- */

#define W(i) ((uint32_t)t[i])
#define PTR(i) ((void *)(uintptr_t)W(i))

static int span_ok(uint32_t a, uint32_t cap, uint32_t need, uint32_t align) {
  return a != 0 && (a & (align - 1u)) == 0 && cap >= need && cap <= 0u - a;
}

/* Is everything in the table somewhere, big enough, and apart from the rest?
 * And then every pointer put back, as any of them can be new. */
static NES_COLD int bind(const int32_t *t, int full) {
  uint32_t ra[18], rl[18], i, j, n = 0, np, left;
  struct nes *s;
  struct nes_ctx *c;
#define SPAN(w, len) (ra[n] = W(w), rl[n++] = (len))
  if (!span_ok(W(T_STATE), W(T_STATE_CAP), sizeof(struct nes), 4))
    return ERR_STATE;
  if (!span_ok(W(T_CTX), W(T_CTX_CAP), sizeof(struct nes_ctx), 4))
    return ERR_CTX;
  if (!full) return 0;
  SPAN(T_STATE, sizeof(struct nes));
  SPAN(T_CTX, sizeof(struct nes_ctx));
  np = (W(T_ROM_LEN) + 1023u) >> 10;
  if (!np || np > 2048u || W(T_SLOTS) > MAX_SLOTS) return ERR_ROM_BUF;
  if (W(T_SLOTS) < MIN_SLOTS || W(T_SLOTS0) + W(T_SLOTS1) > W(T_SLOTS))
    return ERR_SLOTS;
  if (!span_ok(W(T_ROM), W(T_ROM_CAP), W(T_SLOTS0) << 10, 4) ||
      !span_ok(W(T_TAGS), W(T_TAGS_CAP), W(T_SLOTS) * 8u, 4) ||
      !span_ok(W(T_MAP), W(T_MAP_CAP), np, 1))
    return ERR_ROM_BUF;
  SPAN(T_ROM, W(T_SLOTS0) << 10);
  SPAN(T_TAGS, W(T_SLOTS) * 8u);
  SPAN(T_MAP, np);
  if (W(T_SLOTS1)) {
    if (!span_ok(W(T_ROM1), W(T_SLOTS1) << 10, 0, 4)) return ERR_ROM_BUF;
    SPAN(T_ROM1, W(T_SLOTS1) << 10);
  }
  left = W(T_SLOTS) - W(T_SLOTS0) - W(T_SLOTS1);
  if (left > PIECES * 4u || (left & 3u)) return ERR_SLOTS;
  for (i = 0; i < left >> 2; i++) {
    if (!span_ok(W(T_PIECE + i), 4096, 0, 4)) return ERR_ROM_BUF;
    SPAN(T_PIECE + i, 4096);
  }
  if (W(T_RAM)) {
    if (!span_ok(W(T_RAM), W(T_RAM_CAP), SAVE_SIZE, 4)) return ERR_RAM_BUF;
    SPAN(T_RAM, SAVE_SIZE);
  }
  if (!span_ok(W(T_WORK), sizeof(struct nes_work), 0, 4) ||
      W(T_LCD_X) > 96u || W(T_LCD_Y) > 20u)
    return ERR_LCD;
  SPAN(T_WORK, sizeof(struct nes_work));
  if (W(T_LCD)) {
    if (!span_ok(W(T_LCD), W(T_LCD_CAP), 256u * 240u * 2u, 2)) return ERR_LCD;
    SPAN(T_LCD, 256u * 240u * 2u);
  }
#undef SPAN
  for (i = 0; i < n; i++)
    for (j = i + 1; j < n; j++)
      if (ra[i] < ra[j] + rl[j] && ra[j] < ra[i] + rl[i]) return ERR_OVERLAP;

  s = (struct nes *)PTR(T_STATE);
  c = (struct nes_ctx *)PTR(T_CTX);
  s->host = c;
  c->s = s;
  c->npages = np;
  c->rom0 = (uint8_t *)PTR(T_ROM);
  c->rom1 = (uint8_t *)PTR(T_ROM1);
  for (i = 0; i < PIECES; i++) c->piece[i] = (uint8_t *)PTR(T_PIECE + i);
  c->tags = (int32_t *)PTR(T_TAGS);
  c->stamps = (uint32_t *)PTR(T_TAGS) + W(T_SLOTS);
  c->map = (uint8_t *)PTR(T_MAP);
  c->ram = (uint8_t *)PTR(T_RAM);
  c->z = (struct nes_work *)PTR(T_WORK);
  c->lx = W(T_LCD_X);
  c->ly = W(T_LCD_Y);
  c->out = (uint16_t *)PTR(T_LCD);
  return 0;
}

/* The same cache CACHE_RESET was given? */
static int same_shape(const int32_t *t, const struct nes_ctx *c) {
  return c->rom_len == W(T_ROM_LEN) && c->slots == W(T_SLOTS) &&
         c->n0 == W(T_SLOTS0) && c->n1 == W(T_SLOTS1);
}

/* The console's own pointers, made again. */
static void relink(struct nes_ctx *c) {
  struct nes *s = c->s;
  uint32_t i;
  const uintptr_t d = (uintptr_t)s - c->self;
  forget(s);
  s->remap = 0;
  for (i = 0; i < 8u; i++)
    s->rd[i] = s->wr[i] = (uintptr_t)s->ram - ((i & ~1u) << 10);
  for (i = 0; i < 4u; i++) s->nt[i] += d;
  c->self = (uintptr_t)s;
  if (s->hmir == M_FOUR) {
    s->nt[0] = s->vram;
    s->nt[1] = s->vram + 0x400;
    if (c->pin[16] != 0xFFu) s->nt[2] = slot_ptr(c, c->pin[16]);
    if (c->pin[17] != 0xFFu) s->nt[3] = slot_ptr(c, c->pin[17]);
  }
}

static void put_stats(int32_t *t, const struct nes_ctx *c) {
  t[T_HITS] = (int32_t)c->hits;
  t[T_MISSES] = (int32_t)c->misses;
  t[T_EVICTIONS] = (int32_t)c->evictions;
  t[T_RAM_DIRTY] = c->dirty ? 1 : 0;
}

static void put_save(int32_t *t, const struct nes_ctx *c) {
  const struct nes *s = c->s;
  t[T_SAVE_SIZE] = t[T_RAM_NEEDED] = s->bat ? (int32_t)SAVE_SIZE : 0;
  t[T_SAVE_FLAGS] = (int32_t)(s->bat | (c->dirty ? 2u : 0u));
  t[T_CART_TYPE] = s->mapper;
  put_stats(t, c);
}

static int put_miss(int32_t *t, const struct nes_ctx *c) {
  t[T_WANT_PAGE] = (int32_t)c->pend_page;
  t[T_SLOT] = (int32_t)c->pend_slot;
  put_stats(t, c);
  return ERR_ROM_MISS;
}

/* ---------- ops ---------- */

/* Empties slot i, or puts it out of use when it's one the caller needs. */
static void empty(const int32_t *t, struct nes_ctx *c, uint32_t i) {
  c->tags[i] = i < W(T_OFF) && i < W(T_SLOTS0) ? -3 : -1;
}

static NES_COLD int op_cache_reset(int32_t *t) {
  struct nes_ctx *c = (struct nes_ctx *)PTR(T_CTX);
  uint32_t i, k;
  uint32_t *const sp = c->spread;
  struct nes *const s = c->s;
  memset(c->map, 0xFF, c->npages);
  for (i = 0; i < W(T_SLOTS); i++) {
    empty(t, c, i);
    c->stamps[i] = 0;
  }
  memset(c, 0, offsetof(struct nes_ctx, s));
  memset(s, 0, sizeof *s);
  memset(c->pin, 0xFF, sizeof c->pin);
  s->host = c;
  c->cache_magic = CACHE_MAGIC;
  c->rom_len = W(T_ROM_LEN);
  c->slots = W(T_SLOTS);
  c->n0 = W(T_SLOTS0);
  c->n1 = W(T_SLOTS1);
  c->self = (uintptr_t)s;
  /* A byte of a tile, its left pixel (bit 7) in the lowest nibble. */
  for (i = 0; i < 256u; i++) {
    uint32_t v = 0;
    for (k = 0; k < 8u; k++)
      if (i & (128u >> k)) v |= 1u << (k * 4u);
    sp[i] = v;
  }
  put_stats(t, c);
  return ST_OK;
}

static NES_COLD int start(int32_t *t, struct nes_ctx *c) {
  struct nes *s = c->s;
  nes_power(s);
  relink(c);
  if (nes_boot(s)) return put_miss(t, c);
  c->frames = 0;
  c->b_on = 0;
  c->err_code = c->err_addr = 0;
  c->flags = ST_F_INIT;
  c->magic = CTX_MAGIC;
  t[T_FRAMES] = 0;
  t[T_ERR_CODE] = t[T_ERR_ADDR] = 0;
  return ST_OK;
}

static NES_COLD int op_init(int32_t *t, struct nes_ctx *c) {
  static const int8_t why[] = {0,           ERR_ROM_TYPE, ERR_ROM_LENGTH,
                               ERR_PAL,     ERR_TRAINER,  ERR_KIND};
  struct nes *s = c->s;
  const uint8_t *h0 = (const uint8_t *)&t[T_HDR0];
  uint8_t h[12];
  uint32_t i;
  int r;
  for (i = 0; i < 4u; i++) {
    h[i] = h0[i];
    h[4u + i] = ((const uint8_t *)&t[T_HDR1])[i];
    h[8u + i] = ((const uint8_t *)&t[T_HDR2])[i];
  }
  c->magic = 0;
  r = nes_header(s, h, W(T_ROM_LEN));
  t[T_CART_TYPE] = (h[2] >> 4) | (h[3] & 0xF0);
  if (r) return why[r];
  if (s->bat && !c->ram) return ERR_RAM_SMALL;
  if (!s->nchr || s->mapper == 119u)
    for (i = 0; i < 8u; i++)
      if (!pinned(c, i, 1)) return ERR_SLOTS;
  if (s->hmir == M_FOUR)
    for (i = 16; i < 18u; i++)
      if (!pinned(c, i, 1)) return ERR_SLOTS;
  r = start(t, c);
  if (r) return r;
  put_save(t, c);
  return ST_OK;
}

static NES_COLD int op_reset(int32_t *t, struct nes_ctx *c) {
  uint32_t i;
  if (!(c->flags & ST_F_INIT)) return ERR_NOT_INIT;
  for (i = 0; i < 18u; i++)
    if (c->pin[i] != 0xFFu) memset(slot_ptr(c, c->pin[i]), 0, 1024);
  return start(t, c);
}

/* ---------- running ---------- */

static void set_joy(struct nes *s, uint32_t j) {
  j = ~j & 255u;
  /* Both ends of the cross at once, which no joypad can do, confuses some
   * games badly. */
  if ((j & 0x30u) == 0x30u) j &= ~0x30u;
  if ((j & 0xC0u) == 0xC0u) j &= ~0xC0u;
  s->joy = (uint8_t)((j & 15u) | ((j >> 2) & 0x30u) | ((j << 1) & 0x40u) |
                     ((j << 3) & 0x80u));
}

static int op_run(int32_t *t, struct nes_ctx *c) {
  /* Where a frame's picture ends, in its own time. */
  const int32_t end = 239 * NES_LINE + 260;
  struct nes *s = c->s;
  uint32_t ns = W(T_AUD_WANT), dup;
  int r;

  if (c->magic != CTX_MAGIC) return ERR_NOT_INIT;
  if (c->flags & ST_F_POISONED) return ERR_POISONED;
  t[T_AUD_N] = 0;
  if (ns < AUD_SAMPLES) ns = AUD_SAMPLES;
  if (ns > AUD_MAX) ns = AUD_MAX;
  /* Bits 4 and 5: frames to run before the one this call is for. A call
   * that comes back from a miss carries on with the run it was in. */
  if (!c->b_on) {
    c->b_on = c->b_new = 1;
    c->b_left = (uint8_t)((W(T_FLAGS) >> 4) & 3u);
    c->b_aud = c->b_end = 0;
  }
  do {
    if (c->b_new) {
      /* Each frame of a run gets an even share of what's left of the
       * buffer, in whole frames' worth. More than one is that many samples
       * of the chip running at a half or a third of the rate, each written
       * two or three times: the same length of sound for the work of a
       * plain frame, for a game that isn't keeping up. */
      c->b_aud = c->b_end;
      dup = (ns - c->b_aud) / ((c->b_left + 1u) * AUD_SAMPLES);
      if (!dup) dup = 1;
      s->dup = dup;
      if (c->b_aud + dup * AUD_SAMPLES <= ns) c->b_end = (uint16_t)(c->b_aud + dup * AUD_SAMPLES);
      c->b_new = 0;
    }
    s->out = W(T_AUD) && c->b_end > c->b_aud &&
                     span_ok(W(T_AUD), W(T_AUD_CAP), ns * 2u, 2)
                 ? (int16_t *)PTR(T_AUD) + c->b_aud
                 : 0;
    s->draw = !(c->b_left || (W(T_FLAGS) & 4u));
    r = nes_run(s);
    if (r != 1) break;
    snd_sync(s, end);
    snd_make(s, AUD_SAMPLES);
    s->snd0 = end;
    s->smp = 0;
    c->frames++;
    c->b_new = 1;
  } while (c->b_left--);

  t[T_FRAMES] = (int32_t)c->frames;
  t[T_PC] = s->pc;
  put_save(t, c);
  if (r == NES_MISS) return put_miss(t, c);
  c->b_on = 0;
  if (r == 1) {
    t[T_AUD_N] = W(T_AUD) ? c->b_end : 0;
    return ST_FRAME;
  }
  c->flags |= ST_F_POISONED;
  c->err_code = s->rd[s->pc >> 10] ? PB(s->rd[s->pc >> 10] + s->pc) : 0u;
  c->err_addr = s->pc;
  t[T_ERR_CODE] = (int32_t)c->err_code;
  t[T_ERR_ADDR] = (int32_t)c->err_addr;
  return ERR_EMU;
}

static int op_rom_loaded(int32_t *t, struct nes_ctx *c) {
  uint32_t page = W(T_WANT_PAGE), k = W(T_SLOT);
  const uint8_t *const f = (const uint8_t *)PTR(T_FILL);
  if (!c->pend || page != c->pend_page || k != c->pend_slot || k >= c->slots ||
      page >= c->npages)
    return ERR_NO_FILL;
  t[T_FILL] = 0;
  c->pend = 0;
  c->stamps[k] = ++c->clock;
  for (;;) {
    if (f) memcpy(slot_ptr(c, k), f + ((page & 1u) << 10), 1024);
    c->tags[k] = (int32_t)page;
    c->map[page] = (uint8_t)k;
    /* Once more for the neighbor, if it came along and isn't there yet. */
    page ^= 1u;
    if (!f || page != (W(T_WANT_PAGE) ^ 1u) || page >= c->npages ||
        c->map[page] != 0xFFu)
      return ST_OK;
    k = claim(c, 0);
    c->stamps[k] = c->clock - c->age / 2u;
  }
}

/*
 * One batch of PLAY's input, as Atomic GBC has it. The table holds the wheels
 * and the buttons as the caller's handlers leave them: a wheel click is a
 * press of its direction for T_IN_HOLD frames, clicks that come in while one
 * is down wait their turn with a frame released between them, and a button is
 * down for the frames it was given and for as long as it's held. n is the
 * frames the batch runs, which all see the same joypad.
 */
static NES_COLD uint32_t play_joy(int32_t *t, int32_t n) {
  uint32_t j = 255u & ~W(T_IN_HELD), k;
  const int32_t hf = t[T_IN_HOLD];
  int32_t d, w;
  for (k = 0; k < 4u; k += 2u) {
    int32_t *p = t + T_IN_DIR + k;
    d = p[0];
    w = p[1];
    if (d) {
      j &= k ? (d < 0 ? 223u : 239u) : (d < 0 ? 191u : 127u);
      d = d < 0 ? (d + n > 0 ? 0 : d + n) : (d - n < 0 ? 0 : d - n);
    } else if (w) {
      /* The released frame between two presses. The next click is pressed
       * from the frame after, briefly if more are waiting. */
      d = w < 0 ? (w < -1 ? -2 : -hf) : (w > 1 ? 2 : hf);
      p[1] = w - (d < 0 ? -1 : 1);
    }
    p[0] = d;
  }
  for (k = 0; k < 4u; k++) {
    d = t[T_IN_BTN + k];
    if (d > 0) {
      t[T_IN_BTN + k] = d > n ? d - n : 0;
      j &= ~(1u << k);
    }
  }
  return j;
}

/*
 * PLAY: the frames that are due, by this CPU's own clock. It is RUN with the
 * caller's half of the frame loop done here, because that half costs about as
 * much in JavaScript as a frame does here.
 *
 * A frame is due every PLAY_PERIOD. A call that comes more than PLAY_WAIT
 * early returns ST_OK and has done nothing. One that comes less early waits
 * here. Up to three frames that are due run as one batch, and only the last
 * is drawn, if at all: it is when drawing it is expected to be over by the
 * time the frame after is due (give or take, by the performance setting),
 * going by what the last frames cost, and at the latest after one, two or
 * three undrawn frames by that setting. More than four frames behind, the
 * time is let go and the game runs slow.
 *
 * Sound goes to the buffer that is as many frames long as the batch. A game
 * that keeps up makes exactly what's played, so the caller's queue stays as
 * full as it is, and how full that is is steered by the clock: with under
 * 500 samples waiting (T_AUD_Q) the frames come 0.8% sooner, with over 1,900
 * as much later, and nobody can tell. The firmware takes 1,024 at a time, so
 * between those two the queue is as short as it can be and never short of
 * a piece. Under 150 the game isn't keeping up, and the buffer is a frame
 * longer than the batch: see T_AUD_WANT. Over 3,500 the batch makes none.
 *
 * A game that reads a lot off the card can be held up for longer than that
 * queue lasts. The caller says when it found the queue empty in the middle of
 * a game (bit 4 of T_PLAY), and each time, up to three times, 542 samples are
 * added to all of the figures above but the 150: 33 ms more sound waiting, and
 * that much later heard, only in a game that needs it. Bits 5 and 6 of T_PLAY
 * say how many times that is, for the caller's silence after the next gap.
 */
static int op_play(int32_t *t, struct nes_ctx *c) {
  uint32_t f = W(T_PLAY), pm = f & 3u, now, n, q, d;
  int32_t late;
  int rc;

  if (c->magic != CTX_MAGIC) return ERR_NOT_INIT;
  if (c->flags & ST_F_POISONED) return ERR_POISONED;
  if (pm > 2u) pm = 2u;
  if (W(T_FILL)) {
    /* The page the last call missed, still where the caller read it to. */
    rc = op_rom_loaded(t, c);
    if (rc < 0) return rc;
  }
  if (c->p_mid && c->b_on) {
    /* Back from a miss. What the batch has cost so far isn't its own. */
    c->p_mid = 2;
  } else {
    now = CLOCK();
    if ((f & 4u) || !c->p_on) {
      CLOCK_ON();
      now = CLOCK();
      c->p_on = 1;
      c->p_next = now;
      c->p_uc = c->p_dc = 0;
      c->p_skip = 255;
    }
    if (f & 8u) {
      memset(c->gid, 0, sizeof c->gid);
      c->palok = 0;
    }
    if ((f & 16u) && c->p_more < 3u) c->p_more++;
    t[T_PLAY] = (int32_t)(pm | ((uint32_t)c->p_more << 5));
    late = (int32_t)(now - c->p_next);
    if (late < 0) {
      if (late < -(int32_t)PLAY_WAIT) return ST_OK;
      do {
        now = CLOCK();
      } while ((int32_t)(now - c->p_next) < 0);
      late = 0;
    }
    n = 1u + (uint32_t)late / PLAY_PERIOD;
    if (n > 3u) {
      if (n > 4u) c->p_next = now - 3u * PLAY_PERIOD;
      n = 3u;
    }
    /* When the frame after this batch is due, against when a batch that
     * ends in a drawn frame would be over. */
    d = c->p_next + n * PLAY_PERIOD + (2u - pm) * (PLAY_PERIOD / 2u);
    c->p_dark = (int32_t)(d - (now + (n - 1u) * c->p_uc + c->p_dc)) < 0 &&
                c->p_skip <= pm;
    q = W(T_AUD_Q);
    c->p_bf = 0;
    if (W(T_AUD1)) {
      /* The caller only measures its queue when it has sound to add. */
      if (q > 3500u + c->p_more * 542u)
        t[T_AUD_Q] = (int32_t)(q - n * AUD_SAMPLES);
      else
        c->p_bf = (uint8_t)(q < 150u && n < 3u ? n + 1u : n);
    }
    c->p_n = (uint8_t)n;
    c->p_mid = 1;
    c->p_t0 = now;
    c->b_on = 0;
    q = play_joy(t, (int32_t)n);
    t[T_JOY] = (int32_t)q;
    set_joy(c->s, q);
  }
  /* The batch is a RUN, and so is the rest of one after a miss. */
  n = c->p_n;
  t[T_FLAGS] = (int32_t)((c->p_dark ? 4u : 0u) | ((n - 1u) << 4));
  t[T_AUD] = c->p_bf ? t[T_AUD1 + c->p_bf - 1] : 0;
  t[T_AUD_CAP] = (int32_t)(c->p_bf * AUD_SAMPLES * 2u);
  t[T_AUD_WANT] = (int32_t)(c->p_bf * AUD_SAMPLES);
  rc = op_run(t, c);
  if (rc == ERR_ROM_MISS) return rc;
  d = CLOCK() - c->p_t0;
  if (c->p_dark) {
    if (c->p_mid == 1) c->p_uc = d / n;
    c->p_skip = (uint8_t)(c->p_skip + n > 255u ? 255u : c->p_skip + n);
  } else {
    if (c->p_mid == 1) {
      q = (n - 1u) * c->p_uc;
      c->p_dc = d > q ? d - q : 0u;
    }
    c->p_skip = 0;
    c->drawn++;
  }
  c->p_mid = 0;
  d = PLAY_PERIOD;
  if (c->p_bf) {
    q = W(T_AUD_Q);
    if (q < 500u + c->p_more * 542u) d -= PLAY_PERIOD >> 7;
    if (q > 1900u + c->p_more * 542u) d += PLAY_PERIOD >> 7;
  }
  c->p_next += n * d;
  t[T_DRAWN] = (int32_t)c->drawn;
  return rc;
}

static NES_COLD int op_status(int32_t *t, const struct nes_ctx *c) {
  uint32_t f = 0;
  if (c->cache_magic == CACHE_MAGIC) put_stats(t, c);
  if (c->magic == CTX_MAGIC) {
    f = c->flags | (c->dirty ? 32u : 0u);
    t[T_FRAMES] = (int32_t)c->frames;
    t[T_PC] = ((const struct nes *)PTR(T_STATE))->pc;
    t[T_ERR_CODE] = (int32_t)c->err_code;
    t[T_ERR_ADDR] = (int32_t)c->err_addr;
  }
  t[T_STATE_FLAGS] = (int32_t)f;
  return ST_OK;
}

/*
 * Have the caller's buffers moved? The interpreter keeps a 13 byte header right
 * in front of each one, and takes it apart when it moves the buffer. So the
 * headers are summed when the addresses are fresh and again on every call. A
 * header can also change with the buffer still in place, and then the caller
 * has only looked its addresses up once more than it had to.
 */
static int moved(int32_t *t) {
  static const uint8_t pin[15] = {
      T_STATE,     T_CTX,       T_TAGS,      T_MAP,       T_RAM,
      T_PIECE,     T_PIECE + 1, T_PIECE + 2, T_PIECE + 3, T_PIECE + 4,
      T_PIECE + 5, T_PIECE + 6, T_AUD1,      T_AUD2,      T_AUD3};
  uint32_t i, k, a, sum = 0;
  for (i = 0; i < 15u; i++) {
    a = W(pin[i]);
    if (!a || !((W(T_PIN) >> i) & 1u)) continue;
    for (k = 13; k; k--) sum = sum * 33u + *(const uint8_t *)(uintptr_t)(a - k);
  }
  if (W(T_PIN) & 0x10000u) {
    t[T_PIN] &= 0xFFFF;
    t[T_PIN_SUM] = (int32_t)sum;
  }
  if (W(T_PIN_SUM) == sum) return 0;
  t[T_MOVES]++;
  return 1;
}

/* The only public symbol. The linker script places it at offset 0. */
__attribute__((section(".text.atomicnes_entry"), used, noinline))
int atomicnes(int op, int table, int arg) {
  int32_t *t = (int32_t *)(uintptr_t)(uint32_t)table;
  struct nes_ctx *c;
  int rc, full;
  uint32_t i;

  if (op < 0 || op > OP_LAST) return ERR_OP;
  if (table == 0 || (table & 3) != 0 || arg < TABLE_WORDS) return ERR_TABLE;
  if (op == OP_QUERY) {
    t[T_ABI_OUT] = ATOMICNES_ABI;
    t[T_STATE_SIZE] = (int32_t)sizeof(struct nes);
    t[T_CTX_SIZE] = (int32_t)sizeof(struct nes_ctx);
    t[T_WORK_SIZE] = (int32_t)sizeof(struct nes_work);
    t[T_TABLE_WORDS] = TABLE_WORDS;
    t[T_MIN_SLOTS] = MIN_SLOTS;
    return ST_OK;
  }
  if (t[T_ABI_IN] != ATOMICNES_ABI) return ERR_ABI;
  if (W(T_PIN) && moved(t)) return ERR_MOVED;

  full = op == OP_INIT || op == OP_RUN || op == OP_PLAY || op == OP_RESET ||
         op == OP_CACHE_RESET || op == OP_ROM_REQUEST || op == OP_ROM_LOADED ||
         op == OP_FORGET;
  rc = bind(t, full);
  if (rc) return rc;
  if (op == OP_CACHE_RESET) return op_cache_reset(t);
  c = (struct nes_ctx *)PTR(T_CTX);
  if (full) {
    if (c->cache_magic != CACHE_MAGIC) return ERR_NO_CACHE;
    if (!same_shape(t, c)) return ERR_CHANGED;
    relink(c);
  }
  switch (op) {
  case OP_INIT:
    return op_init(t, c);
  case OP_RUN:
    return op_run(t, c);
  case OP_PLAY:
    return op_play(t, c);
  case OP_RESET:
    return op_reset(t, c);
  case OP_ROM_REQUEST:
    if (W(T_WANT_PAGE) >= c->npages) return ERR_ROM_RANGE;
    if (page_find(c, W(T_WANT_PAGE))) return ST_OK;
    page_miss(c, W(T_WANT_PAGE));
    return put_miss(t, c);
  case OP_ROM_LOADED:
    return op_rom_loaded(t, c);
  case OP_FORGET:
    for (i = 0; i < c->n0; i++) {
      if (c->tags[i] >= 0) c->map[c->tags[i]] = 0xFF;
      empty(t, c, i);
    }
    return ST_OK;
  case OP_STATUS:
    return op_status(t, c);
  case OP_SHUTDOWN:
    memset(PTR(T_STATE), 0, sizeof(struct nes));
    memset(c, 0, sizeof *c);
    return ST_OK;
  default:
    break;
  }
  if (c->magic != CTX_MAGIC) return ERR_NOT_INIT;
  c->s = (struct nes *)PTR(T_STATE);
  if (op == OP_JOYPAD) {
    set_joy(c->s, W(T_JOY));
    return ST_OK;
  }
  if (op == OP_ACK_SAVE) c->dirty = 0;
  put_save(t, c); /* and OP_SAVEINFO */
  return ST_OK;
}
