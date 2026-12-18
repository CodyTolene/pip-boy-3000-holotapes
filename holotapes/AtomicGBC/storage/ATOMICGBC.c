/*
 * Atomic GBC native core for the Pip-Boy 3000.
 *
 * Peanut-GB (MIT, Mahyar Koshkouei, pinned to v1.3.0), which is an original
 * Game Boy, with a Game Boy Color added in PEANUT_GB.h (every change there is
 * marked ATOMICGBC) and wrapped in a platform layer that is built into one raw, position
 * independent Cortex-M4 image, storage/ATOMICGBC.bin
 * (HOLO/ATOMICGBC/ATOMICGBC.BIN on the device), and run with
 *   E.nativeCall(1, 'int(int,int,int)', fs.readFileSync(...))
 * Single entry point first in the image, no globals, no libc, no heap.
 *
 * Build: `npm run build` compiles this file (.scripts/build/native.ts), with
 * the common flags and the ones asked for here:
 *
 *   pipboy-build: -std=c99 -O2 -fropi -ffunction-sections -fdata-sections
 *   pipboy-build: -Wno-return-type -Wall -Wextra -Wno-unused-parameter
 *   pipboy-build-max-bytes: 32768
 *
 * -fropi forms every table and function address PC-relative, and the build
 * fails if anything unresolved or writable is left or the image depends on
 * where it's loaded. The size limit is what fits in the Pip-Boy's internal
 * flash. Building with -DHOST swaps the device bits for plain buffers so tests
 * can run the same code on a PC.
 *
 * Everything that changes lives in buffers the caller owns. The image keeps no
 * state between calls. Because JavaScript can move or free any of those
 * buffers (and the image itself) between calls, every call re-reads every
 * address from the table, validates it, and re-installs every callback and
 * buffer pointer. Nothing from an earlier call is trusted.
 *
 *   int atomicgbc(int op, int table, int arg)
 *     table  address of an Int32Array of at least TABLE_WORDS words
 *     arg    the length of that table in words (must be >= TABLE_WORDS)
 *
 * Return value: >= 0 is a status, < 0 is an error. Details for errors are in
 * the table (T_ERR_CODE, T_ERR_ADDR, T_WANT_PAGE, T_SLOT, T_RAM_WANT, ...).
 *
 * ABI 10. It is Atomic GB's ABI 7 with Work RAM and Video RAM in buffers of
 * their own (words 74 to 82), the picture in colour and nothing left of the
 * 2bpp screen buffer. ABI 10 made the pages of the ROM cache 256 bytes.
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
 *   -3 ERR_ABI         T_ABI_IN is not ATOMICGBC_ABI
 *   -4 ERR_STATE       state buffer null, misaligned or too small
 *   -5 ERR_CTX         context buffer null, misaligned or too small
 *   -6 ERR_ROM_BUF     ROM cache buffers null, misaligned, too small, or a
 *                      page size, slot count or ROM length out of range
 *   -7 ERR_RAM_BUF     cart RAM buffer null or wraps the address space
 *   -8 ERR_LCD         screen buffer null, row bytes or origin invalid, or
 *                      the test buffer is too small for 160x144 RGB565
 *   -9 ERR_NOT_INIT    op needs an initialised emulator
 *  -10 ERR_POISONED    an earlier run hit a real fault (ERR_ROM_RANGE,
 *                      ERR_RAM_RANGE or ERR_EMU). The emulator state is not
 *                      usable. Run RESET or INIT. A cache or RAM miss does not
 *                      do this any more
 *  -11 ERR_BUDGET      run with both budgets zero (it must be bounded)
 *  -12 ERR_OVERLAP     two of the caller's buffers overlap
 *  -13 ERR_CHANGED     ROM length, page size, slot count or RAM capacity
 *                      differs from what INIT was given
 *  -14 ERR_INTERNAL    cross-check against Peanut-GB failed
 *  -15 ERR_NO_FILL     ROM_LOADED or RAM_LOADED with nothing matching to
 *                      confirm (no outstanding fill, or the page/slot words in
 *                      the table are not the ones the miss reported, or the
 *                      cart RAM is not paged)
 *  -16 ERR_SLOTS       fewer than ATOMICGBC_MIN_SLOTS (20) cache slots
 *  -17 ERR_RAM_DIRTY   RAM_LOADED while the resident bank is dirty. Write it
 *                      out and run ACK_SAVE first
 *  -18 ERR_NO_CACHE    the op needs CACHE_RESET first
 *  -20 ERR_ROM_SHORT   fewer than 0x150 bytes, no complete header
 *  -21 ERR_ROM_CHECKSUM header checksum (0x14D) is wrong
 *  -22 ERR_ROM_TYPE    cartridge type not supported
 *  -23 ERR_ROM_SIZE    ROM size code (0x148) not 0..8
 *  -24 ERR_ROM_LENGTH  ROM length differs from the size the header declares
 *  -25 ERR_RAM_CODE    RAM size code (0x149) invalid or unsupported for the type
 *  -26 ERR_RAM_SMALL   cart RAM capacity can neither hold the whole save nor
 *                      one 8 KiB bank of a save bigger than that
 *  -30 ERR_ROM_MISS    the ROM page the CPU needed is not in the cache. The
 *                      page is in T_WANT_PAGE and the slot to fill is in
 *                      T_SLOT. The state is exactly what it was before the
 *                      instruction that missed. Fill the slot, call ROM_LOADED
 *                      and call the same op again
 *  -31 ERR_ROM_RANGE   ROM read past the ROM length
 *  -32 ERR_RAM_RANGE   cart RAM access past the RAM the cartridge has
 *  -33 ERR_EMU         Peanut-GB reported an error, code in T_ERR_CODE
 *  -34 ERR_RAM_MISS    paged cart RAM: the access is to a bank that is not the
 *                      resident one. T_RAM_WANT is the bank needed, T_RAM_RES
 *                      the bank in the buffer (-1 for none), T_RAM_DIRTY says
 *                      whether the buffer holds changes not saved yet. State is
 *                      exactly what it was before the instruction. Save the
 *                      resident bank if dirty and ACK_SAVE, load the wanted
 *                      bank into the buffer, call RAM_LOADED, run again
 *
 * Ops
 *   0 OP_QUERY     Writes T_ABI_OUT, T_STATE_SIZE, T_CTX_SIZE, T_TABLE_WORDS,
 *                  T_MIN_SLOTS. Needs only a valid table
 *   1 OP_INIT      Needs CACHE_RESET first. Validates every buffer, then the
 *                  ROM header (checksum, type, size code against the real
 *                  length, RAM code against the RAM capacity), then clears
 *                  state and the emulator half of the context and starts
 *                  Peanut-GB. The page holding 0x100..0x14F (page 0) must be
 *                  in the cache, otherwise it returns ERR_ROM_MISS for it.
 *                  Picks resident or paged cart RAM (see below). Outputs
 *                  T_CART_TYPE, T_RAM_NEEDED, T_SAVE_SIZE, T_SAVE_FLAGS
 *   2 OP_RUN       Runs until a frame completes, a budget is used or an error.
 *                  Never calls gb_run_frame. Outputs T_INSNS, T_CYCLES,
 *                  T_FRAMES, T_PC. Resumable on ERR_ROM_MISS and ERR_RAM_MISS
 *   3 OP_RESET     Hardware-style restart (clears WRAM, VRAM, OAM and I/O,
 *                  then gb_reset). Keeps cart RAM and the cache. Clears an
 *                  earlier fault. Returns ERR_ROM_MISS if page 0 is missing
 *   4 OP_JOYPAD    Sets the joypad from T_JOY (low 8 bits, active low)
 *   5 OP_STATUS    Writes T_STATE_FLAGS, T_FRAMES, T_PC, T_HALT_STALLS, the
 *                  cache counters and the last error words. Works before INIT
 *   6 OP_SAVEINFO  Writes T_SAVE_SIZE and T_SAVE_FLAGS
 *   7 OP_SHUTDOWN  Detaches every pointer and wipes the context, so the
 *                  buffers can be freed. Reports dirty in T_SAVE_FLAGS
 *   8 OP_ACK_SAVE  Clears the dirty flag once the caller has saved cart RAM
 *                  (the whole buffer, or in paged mode the resident bank)
 *   9 OP_CACHE_RESET  Wipes the context, empties the ROM cache (every tag -1,
 *                  the page table empty, counters zero) and records the cache
 *                  shape. Call before INIT and whenever a new ROM starts. The
 *                  caller does not need to clear any of its buffers first
 *  10 OP_ROM_REQUEST  Ask for the page in T_WANT_PAGE ahead of time. ST_OK if
 *                  it is already in the cache (T_SLOT says where), otherwise
 *                  the same ERR_ROM_MISS answer a run gives. Use it to load
 *                  page 0 before INIT. Do not use it between a miss and the
 *                  retry of that instruction, it may pick a slot the retry
 *                  needs
 *  11 OP_ROM_LOADED  Confirms the outstanding fill: the data for T_WANT_PAGE is
 *                  now in the data buffer at slot T_SLOT. Both words must be
 *                  the ones the miss reported
 *  12 OP_RAM_LOADED  Paged cart RAM only. Confirms the 8 KiB bank in T_RAM_WANT
 *                  is now in the RAM buffer. It is also how a bank is loaded
 *                  before the first run. Refused with ERR_RAM_DIRTY if the
 *                  resident bank is dirty
 *  13 OP_PLAY      The frame loop: call it as often as there is time to. It
 *                  runs the frames that are due by the CPU's cycle counter
 *                  (one every 16.74 ms, up to three a call), works the
 *                  joypad out of the T_IN_ words, draws the last frame
 *                  when there is time to and makes the sound for all of
 *                  them. ST_OK is nothing due yet, otherwise as RUN, misses
 *                  included: with T_FILL set to where the sector of the
 *                  missed page was read to, the next PLAY copies it into
 *                  its slot and is ROM_LOADED as well. See op_play
 *
 * Table (Int32Array, TABLE_WORDS words). IN is set by the caller, OUT by us.
 *    0 T_ABI_IN       IN  ABI the caller was written for (every op but QUERY)
 *    1 T_STATE        IN  struct gb_s buffer address (4-byte aligned)
 *    2 T_STATE_CAP    IN  its capacity in bytes
 *    3 T_CTX          IN  context buffer address (4-byte aligned)
 *    4 T_CTX_CAP      IN  its capacity in bytes
 *    5 T_ROM          IN  ROM page cache data buffer
 *    6 T_ROM_CAP      IN  its capacity (must be >= slots << page shift)
 *    7 T_TAGS         IN  slot table (4-byte aligned): slots int32 tags (the
 *                         page in each slot, or -1) followed by slots uint32
 *                         use stamps. We own the contents, the caller only has
 *                         to give us the memory
 *    8 T_TAGS_CAP     IN  its capacity in bytes (>= 8 * slots)
 *    9 T_ROM_LEN      IN  ROM length in bytes (at most 8 MiB)
 *   10 T_PAGE_SHIFT   IN  log2 of the page size, which has to be 8
 *   11 T_SLOTS        IN  slot count, 20..254
 *   12 T_RAM          IN  cart RAM buffer (may be 0 when the cartridge has none)
 *   13 T_RAM_CAP      IN  its capacity in bytes
 *   14 T_LCD          IN  0 to draw on the display. Or the address (2-byte
 *                         aligned) of a buffer for 160 x 144 RGB565 pixels
 *                         to draw there instead, which the tests use
 *   15 T_LCD_CAP      IN  its capacity in bytes (>= 46080)
 *   16 T_LCD_RB       reserved, 0
 *   17 T_LCD_X        IN  window origin x on the display (80, at most 160)
 *   18 T_LCD_Y        IN  window origin y on the display (16, at most 32)
 *   19 T_JOY          IN  joypad, active low: A 01 B 02 SELECT 04 START 08
 *                         RIGHT 10 LEFT 20 UP 40 DOWN 80. 0xFF is released
 *   20 T_MAX_INSNS    IN  run: instruction budget, 0 = no instruction limit
 *   21 T_MAX_CYCLES   IN  run: cycle budget (4.19 MHz clocks), 0 = no limit
 *   22 T_FLAGS        IN  bit 0 frame skip, bit 1 interlace (Peanut-GB's own).
 *                         Bit 2, read by every run: draw nothing in this call.
 *                         The caller sets it for the frames it won't show.
 *                         With bit 1 too, the interlace field only changes
 *                         on a frame that was drawn. Bits 4 and 5, read by
 *                         a run that isn't carrying on from a miss: 0 to 3
 *                         frames to run, undrawn, before the frame the call
 *                         is for. The call returns ST_FRAME once, when the
 *                         last one ends, and the sound of all of them fills
 *                         T_AUD_WANT samples between them
 *   23 T_HALT_BUDGET  IN  run: halt loop iterations per instruction, 0 = 4096
 *   24 T_ABI_OUT      OUT op 0: ABI version
 *   25 T_STATE_SIZE   OUT op 0: sizeof(struct gb_s) in this build
 *   26 T_CTX_SIZE     OUT op 0: sizeof(context) in this build
 *   27 T_TABLE_WORDS  OUT op 0: TABLE_WORDS
 *   28 T_ERR_CODE     OUT detail of the last error (Peanut-GB enum gb_error_e
 *                         for ERR_EMU, else 0)
 *   29 T_ERR_ADDR     OUT address of the last error (ROM or RAM offset, or the
 *                         Game Boy address for ERR_EMU)
 *   30 T_WANT_PAGE    OUT page index the CPU needed (ERR_ROM_MISS). IN for
 *                         ROM_REQUEST and ROM_LOADED
 *   31 T_FRAMES       OUT frames completed since INIT or RESET
 *   32 T_INSNS        OUT run: instructions completed this call (an aborted
 *                         one is not counted)
 *   33 T_CYCLES       OUT run: cycles consumed this call
 *   34 T_SAVE_SIZE    OUT cart RAM bytes the cartridge needs and saves
 *   35 T_SAVE_FLAGS   OUT bit 0 battery, 1 dirty, 2 RTC chip, 3 has cart RAM,
 *                         4 paged
 *   36 T_CART_TYPE    OUT cartridge type byte (0x147)
 *   37 T_RAM_NEEDED   OUT cart RAM bytes that must be resident (the save size,
 *                         or 8192 in paged mode)
 *   38 T_STATE_FLAGS  OUT bit 0 initialised, 1 poisoned, 2 halted, 3 LCD on,
 *                         4 IME, 5 dirty
 *   39 T_HALT_STALLS  OUT times a run ended in ST_HALT_STALL
 *   40 T_PC           OUT program counter
 *   41 T_SLOT         OUT slot to fill (ERR_ROM_MISS) or where the page is
 *                         (ROM_REQUEST). IN for ROM_LOADED, leave it as it was
 *   42 T_HITS         OUT ROM reads served from the cache (a retried
 *                         instruction counts again)
 *   43 T_MISSES       OUT ROM misses reported
 *   44 T_EVICTIONS   OUT pages thrown out to make room
 *   45 T_RAM_WANT     OUT bank needed (ERR_RAM_MISS). IN for RAM_LOADED
 *   46 T_RAM_RES      OUT resident bank in paged mode, -1 if none or not paged
 *   47 T_RAM_DIRTY    OUT 1 if cart RAM has changes not acknowledged yet
 *   48 T_MAP          IN  page table, MAP_SIZE (1,024) bytes whatever the
 *                         size of the ROM. We own the contents
 *   49 T_MAP_CAP      IN  its capacity in bytes
 *   50 T_RAM_MISSES   OUT RAM bank misses reported
 *   51 T_MIN_SLOTS    OUT op 0: the smallest slot count INIT accepts (20)
 *   52 T_AUD          IN  sound buffer address (2-byte aligned), or 0 for no
 *                         sound. When it's set and a run completes a frame,
 *                         that frame's sound is written to it: AUD_SAMPLES
 *                         signed 16-bit mono samples at 16 kHz
 *   53 T_AUD_CAP      IN  its capacity in bytes (>= 2 * AUD_SAMPLES)
 *   54 T_AUD_N        OUT run: samples written by this call, or 0
 *   55 T_AUD_WANT     IN  run: samples to write for the frame, AUD_SAMPLES to
 *                         AUD_MAX (anything else is brought into that range).
 *                         More than AUD_SAMPLES stretches the frame's sound
 *                         in time at the same pitch, for a game that's
 *                         running slower than a real one
 *   56 T_CGB          OUT 1 for a Game Boy Color game, 2 as well while it's in
 *                         double speed
 *   57 T_IN_DIR       IN/OUT PLAY, four words: frames left on up (negative)
 *                         or down, wheel clicks waiting for their turn the
 *                         same way, then both again for left (negative)
 *                         and right. The caller's wheel handlers add to
 *                         them and PLAY counts them down
 *   61 T_IN_BTN       IN/OUT PLAY, four words: frames left on A, B, SELECT
 *                         and START
 *   65 T_IN_HELD      IN  PLAY: buttons held down now, as joypad bits 0 to 3
 *   66 T_IN_HOLD      IN  PLAY: frames one wheel click holds a direction
 *   67 T_PLAY         IN/OUT PLAY: bits 0 and 1 are how readily a frame goes
 *                         undrawn (0 to 2). Bit 2 starts the clock again,
 *                         bit 3 says the display has nothing of the game on
 *                         it and bit 4 that the caller found its sound
 *                         queue empty in the middle of a game. PLAY clears
 *                         those three and sets bits 5 and 6 to how many
 *                         times it has made that queue longer (0 to 3)
 *   68 T_AUD1         IN  PLAY: sound buffers of one, two and three frames
 *   69 T_AUD2             (AUD_SAMPLES, twice and three times that, 16-bit),
 *   70 T_AUD3             or T_AUD1 0 for no sound. PLAY points T_AUD at
 *                         the one its batch fills: T_AUD_N says how much
 *   71 T_AUD_Q        IN/OUT PLAY: samples waiting in the caller's queue
 *                         after its last push. PLAY takes off what it
 *                         chose not to make
 *   72 T_DRAWN        OUT PLAY: frames drawn since INIT
 *   73 T_FILL         IN  PLAY: 0, or the address of the 512 bytes of the
 *                         ROM that the page the last PLAY missed is in (the
 *                         two pages from T_WANT_PAGE & ~1), read from the
 *                         card. PLAY clears it
 *   74 T_VRAM         IN  Video RAM, 16 KiB (4-byte aligned)
 *   75 T_WRAM         IN  Work RAM, eight words: the addresses of eight
 *                         buffers of 4 KiB (4-byte aligned), banks 0 to 7.
 *                         They needn't be next to each other: a game has to
 *                         fit in whatever memory is free
 *   83 T_SLOTS0       IN  how many of T_SLOTS are in the T_ROM buffer. The
 *                         rest are in Work RAM the game hasn't used: banks 2
 *                         to 7 in order, 4 KiB each. A bank stops being cache for good the first
 *                         time the game selects it. Many games never do, and
 *                         Pokemon Pinball misses less than half as often for
 *                         it
 *   84 T_PIN          I/O which buffers are in the interpreter's own memory, a
 *                         bit each in the order of pin[], and bit 16 when the
 *                         caller has just looked their addresses up. The
 *                         interpreter moves them when it runs short of room,
 *                         and the memory they were in is then someone else's.
 *                         Any call answers ERR_MOVED (-37) and does nothing
 *                         when that has happened since bit 16 was last set. 0
 *                         checks nothing
 *   85 T_PIN_SUM      --- kept for that check
 *   86 T_MOVES        OUT how many times it has answered ERR_MOVED
 *
 * Sound. The four Game Boy channels are emulated in the platform layer (no
 * external library). Register writes take effect at once, and the samples for
 * a frame are made in one go when the frame completes, so a note can start up
 * to one frame late. A frame is 70224 clocks and gets 273 samples, which is
 * what the firmware plays in that time: its "16 kHz" is 96 MHz / (256 * 23),
 * 16,304 Hz, measured on a real device. With T_AUD zero the registers are
 * still kept, so sound can be switched on in the middle of a game.
 *
 * Caller loop (JavaScript side, pseudo-code):
 *
 *   call(CACHE_RESET)
 *   while ((rc = call(ROM_REQUEST, T_WANT_PAGE = 0)) == ERR_ROM_MISS)
 *       fillRom()                      // see below
 *   call(INIT)
 *   [paged only: loadBank(0); call(RAM_LOADED)]   // needs INIT first. INIT clears
 *       // the resident bank, so skipping this just makes the first access miss
 *   each frame:
 *       rc = call(RUN)
 *       if rc == ERR_ROM_MISS:  fillRom();  continue
 *       if rc == ERR_RAM_MISS:  swapRamBank();  continue
 *       if rc < 0: report and stop
 *       // ST_FRAME: draw, read input, call(JOYPAD), loop
 *   or, with PLAY, on a timer a few milliseconds apart:
 *       rc = call(PLAY)
 *       if rc == ERR_ROM_MISS:  read its sector; t[T_FILL] = the address; again
 *       if rc == ERR_RAM_MISS:  swapRamBank();  again
 *       if rc > 0 and t[T_AUD_N]: queue the buffer T_AUD names, then
 *                                 t[T_AUD_Q] = samples now waiting
 *   fillRom():
 *       page = t[T_WANT_PAGE]; slot = t[T_SLOT]
 *       read 256 bytes of the ROM file at page << 8 into the data buffer at
 *       slot << 8
 *       call(ROM_LOADED)               // T_WANT_PAGE, T_SLOT left as they were
 *   swapRamBank():
 *       if t[T_RAM_DIRTY]: write the RAM buffer to the save file at
 *                          t[T_RAM_RES] * 8192;  call(ACK_SAVE)
 *       read t[T_RAM_WANT] * 8192 of the save file into the RAM buffer
 *       (zeros if the file does not reach that far);  call(RAM_LOADED)
 *
 * ROM cache. Every ROM read goes through rom_fetch(): the linear offset maps
 * to page = offset >> 8 and the page to a slot through a hash table (slot_of),
 * with the last page used remembered so straight-line code costs one compare.
 *
 * Pages are 256 bytes because some games read a few bytes each from all over
 * the cartridge. Some big ones with large scrolling maps touch 180 pages of
 * 1 KiB in play and use a third of each. At 1 KiB a 4 MiB game like that
 * missed 18 times a frame with 57 KiB of cache and ran at 15 frames a second.
 * At 256 bytes, with the same memory, it misses once in four frames. The card
 * gives 512 bytes as quickly as 256, so PLAY takes both halves of the sector.
 * The half that wasn't asked for is put in as if it was last used half as long
 * ago as the oldest page in the cache: near enough for code that runs on into
 * it, and soon gone when nothing does. Without it, loading a level took up to
 * twice as many reads as 512 byte pages did, and with it as the newest page it
 * pushed out pages that were in use.
 *
 * Native code picks the slot to fill. It prefers an empty slot, then
 * the least recently used one, and never picks page 0 (the interrupt and RST
 * vectors, the header), the page the CPU is reading right now, or any page the
 * instruction being retried has already touched. One instruction can touch three pages besides page 0 (an opcode
 * and its operand across a page boundary plus a data page, or POP/RET across
 * one). A VRAM DMA reads up to 2 KiB, which is nine pages more. A retry needs
 * all of them at once to make progress, which is 12 slots, and one for the
 * other half of a sector. INIT and CACHE_RESET refuse fewer than 20 with
 * ERR_SLOTS. The victim is taken out of the page table when the miss is
 * reported, so a slot that is half overwritten is
 * never a hit. The caller writes the data, then confirms with ROM_LOADED.
 *
 * Resuming. Before every instruction run() saves the registers, the halt and
 * IME flags and IF and IE. A miss leaves __gb_step_cpu through a non-local exit
 * (a few lines of Thumb on the device, the compiler's setjmp on a PC), so the
 * timer, LCD and serial section never runs for that instruction and no byte
 * that was never read is ever used. The registers are put back and the call
 * returns. Everything else one instruction can have written before the miss is
 * written again with the same values when it is run again.
 *
 * Cart RAM. Two modes, picked by INIT from the capacity in T_RAM_CAP. If it
 * holds the whole save the RAM is resident: reads and writes go straight to
 * the buffer and the dirty flag covers the whole buffer. If it does not, but
 * it holds at least one 8 KiB bank and the save is bigger than that, the RAM is
 * paged: the buffer holds one bank (the first 8 KiB of it), an access to any
 * other bank is ERR_RAM_MISS before anything is read or written, and dirty
 * covers that one bank. Bank numbers come from Peanut-GB (offset / 8192), the
 * RAM enable and MBC bank registers are Peanut-GB's own. Every access is
 * bounds checked against the save size, and a write that changes a byte sets
 * dirty. MBC3 RTC registers (bank 8 to 12) live in the emulator state, not in
 * cart RAM, so they never miss.
 *
 * LCD. The line callback turns the 160 colour indexes of a line into RGB565
 * and writes them to the display itself, 2x scale, so one Game Boy line is two
 * screen rows. No frame buffer. The firmware's screen buffer isn't touched and
 * is free to be the ROM cache.
 *
 * Halting. Peanut-GB loops inside one CPU step while the CPU is halted, and
 * with nothing able to wake it that loop never ends. The vendored header has
 * three small hooks: the halt loop counts iterations
 * against T_HALT_BUDGET, long idle stretches advance in 4096 cycle pieces,
 * and every step's cycles are counted for T_MAX_CYCLES.
 */

#define ATOMICGBC_ABI 10
#define ATOMICGBC_TABLE_WORDS 87
#define ATOMICGBC_HALT_DEFAULT 4096
#define ATOMICGBC_HALT_STEP 4096
/* A VRAM DMA of 2 KiB reads nine pages, its instruction two, and page 0. */
#define ATOMICGBC_MIN_SLOTS 20
#define ATOMICGBC_MAX_SLOTS 254
/* A page of the ROM cache. Two of them are a sector of the card. */
#define PAGE_SHIFT 8
#define PAGE_SIZE (1u << PAGE_SHIFT)
#define PAGE_MASK (PAGE_SIZE - 1u)
/* The page table: a power of two. */
#define MAP_SIZE 1024u
#define ATOMICGBC_RAM_BANK 0x2000u
#define ATOMICGBC_MAX_ROM 0x800000u

/* Peanut-GB configuration. */
#define ENABLE_LCD 1
#define ENABLE_SOUND 1

#include <stddef.h>
#include <stdint.h>
#include <stdbool.h>
#ifdef HOST
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <setjmp.h>
#else
/*
 * The image builds with -nostdlibinc: only the compiler's own freestanding
 * headers are there. This is all of libc that Peanut-GB names. memset and
 * memcpy are defined after the header; tm is
 * only the shape gb_set_rtc reads, and nothing calls gb_set_rtc.
 */
#define PEANUT_GB_NO_LIBC 1
void *memset(void *d, int v, size_t n);
void *memcpy(void *d, const void *s, size_t n);
struct tm {
  int tm_sec, tm_min, tm_hour, tm_mday, tm_mon, tm_year, tm_wday, tm_yday,
      tm_isdst;
};
#endif

#if defined(HOST) || defined(_MSC_VER)
#define AGB_ENTRY_ATTR
#else
#define AGB_ENTRY_ATTR \
  __attribute__((section(".text.atomicgbc_entry"), used, noinline))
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
#define T_SLOT 41
#define T_HITS 42
#define T_MISSES 43
#define T_EVICTIONS 44
#define T_RAM_WANT 45
#define T_RAM_RES 46
#define T_RAM_DIRTY 47
#define T_MAP 48
#define T_MAP_CAP 49
#define T_RAM_MISSES 50
#define T_MIN_SLOTS 51
#define T_AUD 52
#define T_AUD_CAP 53
#define T_AUD_N 54
#define T_AUD_WANT 55
#define T_CGB 56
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
#define T_VRAM 74
#define T_WRAM 75
#define T_SLOTS0 83
#define T_PIN 84
#define T_PIN_SUM 85
#define T_MOVES 86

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
#define OP_RAM_LOADED 12
#define OP_PLAY 13
#define OP_LAST 13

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
#define ERR_NO_FILL (-15)
#define ERR_SLOTS (-16)
#define ERR_RAM_DIRTY (-17)
#define ERR_NO_CACHE (-18)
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
#define ERR_RAM_MISS (-34)
#define ERR_MOVED (-37)

#define CTX_MAGIC 0x38424741u   /* "AGB8" */
#define CACHE_MAGIC 0x43424741u /* "AGBC" */
#define ST_F_INIT 1u
#define ST_F_POISONED 2u
#define SLOT_NONE 0xFFFFFFFFu
#define BIT(n) (1u << (n))
#define BANK_NONE 0xFFFFFFFFu

/* Samples per frame, and 4.19 MHz clocks per sample as 24.8 fixed point. */
/* The firmware plays "16 kHz" sound through I2S at 96 MHz / 256 / 23, which
 * is 16,304.35 Hz (its clock registers say so, and a full queue drained at
 * 16,304 samples a second on a real device). A Game Boy frame is 16.742 ms,
 * and that is 273 samples. It used to be 268, the figure for a true 16 kHz:
 * a game at full speed then made sound 1.9% slower than it was played, and
 * the queue ran dry about once a second. */
#define AUD_SAMPLES 273u
#define AUD_MAX 819u
#define AUD_STEP ((70224u << 8) / AUD_SAMPLES)
/* A frame of PLAY in the clocks of the CPU this runs on: the time the
 * speaker takes over AUD_SAMPLES samples, 273 * 256 * 23 / 96 MHz, at
 * 168 MHz. Both clocks come from the one crystal, so a game paced by it
 * makes sound exactly as fast as it's played, and it is 59.72 frames a
 * second against a Game Boy's 59.73. */
#define PLAY_PERIOD 2812992u
/* How long PLAY waits inside the call for a frame that's nearly due. */
#define PLAY_WAIT 840000u

/* One sound channel. 0 and 1 are the squares, 2 is the wave, 3 is noise. */
struct agb_ch {
  uint32_t ph;   /* clocks since the last step of the waveform, 24.8 */
  uint16_t len;  /* length counter */
  uint8_t on;
  uint8_t vol;   /* envelope volume, 0..15 */
  uint8_t env_t; /* envelope timer */
  uint8_t pos;   /* duty step, or wave sample index */
};
struct agb_apu {
  struct agb_ch ch[4];
  uint32_t seq_ph;  /* clocks towards the next 512 Hz sequencer step, 24.8 */
  uint16_t lfsr;
  uint16_t sw_freq; /* sweep shadow frequency */
  uint8_t sw_t;
  uint8_t sw_on;
  uint8_t step;     /* sequencer step, 0..7 */
};

/*
 * Platform context. It lives in the caller's buffer. The first block (the
 * cache) is wiped by CACHE_RESET and kept by INIT. Everything from `magic` on
 * is the emulator half that INIT clears. The pointer members are rebuilt from
 * the table on every call and mean nothing between calls.
 */
struct atomicgbc_ctx {
  /* Cache. Fixed by CACHE_RESET, checked on every later call. */
  uint32_t cache_magic;
  uint32_t rom_len;
  uint32_t slots;
  uint32_t clock; /* use stamp source, one tick per page change */
  uint32_t hits;
  uint32_t misses;
  uint32_t evictions;
  uint32_t pend;      /* a ROM fill is outstanding */
  uint32_t pend_page; /* its page and slot */
  uint32_t pend_slot;
  /* Emulator half. */
  uint32_t magic;
  uint32_t flags; /* ST_F_* */
  int32_t fault;  /* first ERR_* seen since the last clear, or 0 */
  uint32_t fault_detail; /* gb_error_e for ERR_EMU */
  uint32_t fault_addr;
  uint32_t want_page;
  uint32_t want_slot;
  uint32_t want_bank;
  uint32_t dirty;
  uint32_t frames;
  uint32_t halt_stalls;
  uint32_t ram_misses;
  uint32_t cart_type;
  uint32_t ram_size;  /* bytes the cartridge needs and saves */
  uint32_t ram_need;  /* bytes that must be resident: ram_size, or one bank */
  uint32_t ram_paged;
  uint32_t ram_bank;  /* resident bank in paged mode, BANK_NONE for none */
  uint32_t live;      /* a bit for each bank of Work RAM the game has used */
  struct agb_apu apu;
  /* Rebuilt each call. */
  uint32_t npages;
  uint32_t mru_page;
  uint32_t mru_slot;
  uint8_t *mru_base;
  uint8_t *rom_data;
  /* The first n0 slots are at rom_data, the rest in these, 4 KiB each. */
  uint32_t n0;
  uint8_t *xb[6];
  int32_t *tags;
  uint32_t *stamps;
  uint8_t *map;
  uint8_t *ram;
  /* Where the picture's top left corner is on the display, and the buffer
   * lines go to instead when a test gives one. */
  uint16_t lx, ly;
  uint16_t *out;
  void *jb;         /* the jump buffer on op_run's frame, only while it runs */
  /* Per run. */
  uint32_t cycles;
  uint32_t insns;
  uint32_t halt_iters;
  uint32_t halt_budget;
  uint32_t halt_stalled;
  /* What one instruction may change before it can miss. See README. */
  uint32_t sn_reg[3];
  uint8_t sn_bits, sn_if, sn_ie;
  /* 1 when the step took them. 2 when the fast loop is running, which keeps
   * the registers as they were when the instruction began and has nothing
   * to put back: see agb_rollback. */
  uint8_t sn_full;
  /* Instructions the fast loop has finished and not yet added to insns. It
   * is only read when a miss jumps out of the loop. */
  uint32_t fn;
  /* Cycles the timers and the screen haven't been told about yet. slack0
   * is how many could pass, when it was last worked out, before the next
   * thing one of them does (0 is not worked out), and slack is how many of
   * those are left. See PEANUT_GB_TICK. */
  int32_t slack0, slack;
  /* The two limits of a call, which agb_slack keeps the fast loop inside:
   * all ones for no limit. A fault sets lim_c to 0. */
  uint32_t lim_i, lim_c;
  /* The program counters whose opcodes are in the page rom_fetch used
   * last: the first of them, how many, and where the first one's byte is.
   * f_len 0 is none. slowf counts the opcodes of this call that were
   * fetched the long way. See agb_fetch. */
  uint32_t f_lo, f_len, f_slot;
  const uint8_t *f_ptr;
  /* For each page of the cartridge's 32 KiB that a window has been on in
   * this call, where address 0 would be in the cache if the page went
   * that far, so the fast loop can go back to it without looking it up. wm
   * has a bit for each one that's known. The half above 0x4000 is forgotten
   * when the cartridge's bank registers are written, which some games do
   * hundreds of times a frame. */
  uintptr_t wp[128];
  uint8_t ws[128]; /* and the slot it's in */
  uint32_t wm[4];
  uint32_t slowf;
  /* A run of more than one frame: set while one is part way through (a
   * miss came back in the middle), the frames still to run after the one
   * in hand, and the samples of sound already written for it. */
  uint8_t b_on, b_left;
  uint16_t b_aud;
  /* 1 while the fast loop reads or writes an I/O register that has nothing
   * to do with the timers: PEANUT_GB_IO leaves the cycles held back. */
  uint8_t quiet;
  /* PLAY. 1 once its clock is running, 1 while a batch is part way through
   * (a miss), its frames, 1 when its last frame isn't drawn, the frames of
   * sound its buffer holds (0 is no sound), and the frames since one was
   * drawn. */
  uint8_t p_on, p_mid, p_n, p_dark, p_bf, p_skip, p_more;
  /* The cycle counter when the next frame is due and when the batch in hand
   * began, and what a frame last cost undrawn and drawn. */
  uint32_t p_next, p_t0, p_uc, p_dc;
  /* Frames drawn since INIT. */
  uint32_t drawn;
  /* What's on the display, for lines that go straight to it: a bit for each
   * line that has been written since the display was last someone else's,
   * and a hash of each quarter of each line as it was last written. */
  uint8_t lv[18];
  uint32_t lh[144 * 4];
  /* The cache again, which INIT keeps: the next slot with the same place in
   * the page table, or NO_NEXT. See slot_of. */
  uint8_t nxt[256];
};

/* Hooks the vendored header calls. */
static __inline int atomicgbc_halt_continue(struct atomicgbc_ctx *c) {
  if (++c->halt_iters > c->halt_budget) {
    c->halt_stalled = 1;
    return 0;
  }
  return 1;
}
/*
 * This sits at the top of the loop that ends every instruction, the one that
 * moves the divider, the timer, the serial port, the clock and the screen on
 * by the instruction's cycles. That loop was 60 ARM instructions for every
 * Game Boy one, and nearly all of the time it finds nothing to do: the
 * screen changes mode three times a line and a line is about fifty
 * instructions long.
 *
 * So the cycles are held back instead. agb_slack() works out how many can
 * pass before any of those five does something a game could see, and until
 * that many have gone the `break` below leaves the loop at once. When they
 * have, or when the game reads or writes an I/O register, writes a clock
 * register or halts (PEANUT_GB_IO), agb_sync() hands over the cycles held
 * back, which by then is plain adding up, and the loop runs as upstream
 * wrote it. A halted CPU always takes the loop.
 *
 * It is not wrapped in do/while(0): the `break` has to be the loop's own.
 */
/* The image is built with -fno-builtin, which turns a plain memcpy of 12
 * bytes into a loop of single bytes. The host build has no such thing. */
#if defined(__clang__) || defined(__GNUC__)
#define AGB_COPY __builtin_memcpy
#else
#define AGB_COPY memcpy
#endif
struct gb_s;
#define PEANUT_GB_PUT4(d, w)                                                   \
  do {                                                                         \
    const uint32_t atomicgbc_w = (w);                                          \
    AGB_COPY((d), &atomicgbc_w, 4);                                            \
  } while (0)
static int agb_copy16(struct gb_s *gb, uint8_t *d, uint32_t a);
#define PEANUT_GB_COPY16(gb, d, src) agb_copy16((gb), (d), (src))
static void agb_bank(struct gb_s *gb, uint32_t b);
#define PEANUT_GB_BANK(gb, b) agb_bank((gb), (b))
static void agb_slack(struct gb_s *gb, struct atomicgbc_ctx *c);
static void agb_sync(struct gb_s *gb, struct atomicgbc_ctx *c);
#define PEANUT_GB_TICK(gb, cyc)                                                \
  {                                                                            \
    struct atomicgbc_ctx *atomicgbc_c = (struct atomicgbc_ctx *)(gb)->direct.priv; \
    int32_t atomicgbc_s = atomicgbc_c->slack - (int32_t)(cyc);                   \
    /* Slack left over is never with the CPU halted: HALT hands it over    */  \
    /* first (PEANUT_GB_IO), and it stays at 0 for as long as the halt     */  \
    /* lasts.                                                              */  \
    if (atomicgbc_s <= 0) {                                                     \
      if ((gb)->gb_halt) {                                                     \
        if ((cyc) > ATOMICGBC_HALT_STEP) (cyc) = ATOMICGBC_HALT_STEP;            \
        atomicgbc_s = 0;                                                        \
      } else if (!atomicgbc_c->slack0) {                                        \
        agb_slack((gb), atomicgbc_c);                                           \
        atomicgbc_s = atomicgbc_c->slack - (int32_t)(cyc);                       \
      }                                                                        \
    }                                                                          \
    if (atomicgbc_s > 0 && !(gb)->stall) {                                      \
      /* Held back: agb_sync counts them when it hands them over. */           \
      atomicgbc_c->slack = atomicgbc_s;                                          \
      break;                                                                   \
    }                                                                          \
    atomicgbc_c->cycles += (cyc);                                               \
    agb_sync((gb), atomicgbc_c);                                                \
  }
/* The opcode itself, which is one read in two. Out of the cartridge it
 * skips the address decoding and the two calls every other read makes. */
static __inline uint8_t agb_fetch(struct gb_s *gb);
static __inline void agb_unwin(struct atomicgbc_ctx *c, uint32_t from);
#define PEANUT_GB_FETCH(gb, op) (op) = agb_fetch(gb)
/* A write below 0x8000 is to the cartridge's bank registers, and the
 * program counters agb_fetch knows about may be another bank's now. */
#define PEANUT_GB_WRITE(gb, addr)                                              \
  do {                                                                         \
    if ((addr) < 0x8000u)                                                      \
      agb_unwin((struct atomicgbc_ctx *)(gb)->direct.priv, 0x4000u);            \
  } while (0)
#define PEANUT_GB_IO(gb, addr)                                                 \
  do {                                                                         \
    struct atomicgbc_ctx *atomicgbc_q =                                          \
        (struct atomicgbc_ctx *)(gb)->direct.priv;                              \
    if ((addr) < 0xFF80u && !atomicgbc_q->quiet) agb_sync((gb), atomicgbc_q);    \
  } while (0)
#define PEANUT_GB_HALT_CONTINUE(gb)                                            \
  atomicgbc_halt_continue((struct atomicgbc_ctx *)(gb)->direct.priv)
#define PEANUT_GB_HALT_MAX_CYCLES ATOMICGBC_HALT_STEP

/*
 * Peanut-GB calls gb_error and then PGB_UNREACHABLE(), which assumes the error
 * callback never returns. Ours does return (it records the error), so make it
 * a plain no-op and let the step finish normally.
 */
static __inline void atomicgbc_unreachable(void) {}
#define PGB_UNREACHABLE() atomicgbc_unreachable()

/*
 * Peanut-GB calls audio_read(addr) and audio_write(addr, val) with no
 * emulator pointer. Both calls sit in functions that have `gb` in scope, so
 * the macros pass it on.
 */
static uint8_t agb_apu_read(struct gb_s *gb, uint16_t addr);
static void agb_apu_write(struct gb_s *gb, uint16_t addr, uint8_t val);
#define audio_read(addr) agb_apu_read(gb, (uint16_t)(addr))
#define audio_write(addr, val) agb_apu_write(gb, (uint16_t)(addr), (uint8_t)(val))

/*
 * The step is what the fast loop leaves, about one instruction in ten, and
 * the reset is once a game. Built for size they give the image the room the
 * fast loop takes, inside the 28 KiB it has in flash. Nothing else changes:
 * these only say how to compile what the header defines.
 */
#if defined(__clang__) && !defined(HOST)
#define AGB_SMALL __attribute__((minsize))
#define AGB_SMALL_NI __attribute__((minsize, noinline))
struct gb_s;
void __gb_step_cpu(struct gb_s *gb) AGB_SMALL;
uint8_t __gb_execute_cb(struct gb_s *gb) AGB_SMALL;
void gb_reset(struct gb_s *gb) AGB_SMALL;
static void __gb_cgb_write(struct gb_s *gb, uint_fast8_t r, uint8_t val) AGB_SMALL_NI;
#else
#define AGB_SMALL
#define AGB_SMALL_NI
#endif

#include "PEANUT_GB.h"

#ifndef HOST
/*
 * The image links with no libc. Peanut-GB and the compiler need these. The
 * build uses -fno-builtin so the loops are not turned back into calls to
 * themselves, and the build fails if llvm-nm -u lists anything else.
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

/* ---------- non-local exit ---------- */

/*
 * A miss has to leave the middle of __gb_step_cpu. The host build uses the
 * compiler's setjmp. On the device this is the smallest pair that does the job:
 * save r4 to r11, sp and lr, and later put them back and return 1 from the
 * setjmp. No libc, no data, no literal pool, so it stays position independent.
 * There is no FPU state to keep (soft float).
 */
#ifdef HOST
typedef jmp_buf agb_jb;
#define AGB_SETJMP(jb) setjmp(jb)
#define AGB_LONGJMP(jb) longjmp((jb), 1)
#else
typedef uint32_t agb_jb[10];
__attribute__((naked, noinline, used, returns_twice)) static int
agb_setjmp(uint32_t *jb) {
  __asm__ volatile("stmia r0!, {r4-r11}\n\t"
                   "mov r1, sp\n\t"
                   "stmia r0!, {r1, lr}\n\t"
                   "movs r0, #0\n\t"
                   "bx lr\n\t");
}
__attribute__((naked, noinline, used, noreturn)) static void
agb_longjmp(uint32_t *jb) {
  __asm__ volatile("ldmia r0!, {r4-r11}\n\t"
                   "ldmia r0!, {r1, r2}\n\t"
                   "mov sp, r1\n\t"
                   "movs r0, #1\n\t"
                   "bx r2\n\t");
}
#define AGB_SETJMP(jb) agb_setjmp(jb)
#define AGB_LONGJMP(jb) agb_longjmp((uint32_t *)(jb))
#endif

/* ---------- ROM cache, cart RAM, error and LCD callbacks ---------- */

static void fault(struct atomicgbc_ctx *c, int32_t code, uint32_t addr) {
  if (c->fault == 0) {
    c->fault = code;
    c->fault_addr = addr;
    c->lim_c = 0;
  }
}

/* The tag of a slot in a bank of Work RAM the game has taken. */
#define TAG_GONE (-2)

/*
 * The page table. A byte for every page of the ROM would be 16 KiB for a 4 MiB
 * game, more than a quarter of what the cache itself has. So it's a hash table:
 * the byte at map[map_at(page)] is a slot, nxt[] of that slot is the next one
 * with the same place in the table, and NO_NEXT ends the chain. With at most
 * 254 slots in 1,024 places nearly every chain is one long. A bank is 64
 * pages, and the ones 16 banks apart are kept apart by the 37.
 */
#define NO_NEXT 0xFFu
static __inline uint32_t map_at(uint32_t page) {
  return (page + (page >> 10) * 37u) & (MAP_SIZE - 1u);
}

/* Is this page in a slot? Returns the slot or SLOT_NONE. The count is for a
 * table something else has written over: it ends whatever is in there. */
static __inline uint32_t slot_of(struct atomicgbc_ctx *c, uint32_t page) {
  uint32_t s = c->map[map_at(page)], n = c->slots;
  for (; s < c->slots && n; n--) {
    if ((uint32_t)c->tags[s] == page) return s;
    s = c->nxt[s];
  }
  return SLOT_NONE;
}

/* Puts a page in the table, in a slot that has none. */
AGB_SMALL_NI static void map_put(struct atomicgbc_ctx *c, uint32_t s,
                                 uint32_t page) {
  uint8_t *p = &c->map[map_at(page)];
  c->tags[s] = (int32_t)page;
  c->nxt[s] = *p;
  *p = (uint8_t)s;
}

/* Takes the page in a slot out of the table, if it has one, and marks the
 * slot with what it's given. */
AGB_SMALL_NI static uint32_t map_drop(struct atomicgbc_ctx *c, uint32_t s,
                                      int32_t tag) {
  uint32_t page = (uint32_t)c->tags[s], n = c->slots;
  uint8_t *p;
  c->tags[s] = tag;
  if (page >= c->npages) return 0;
  for (p = &c->map[map_at(page)]; *p < c->slots && n; p = &c->nxt[*p], n--)
    if (*p == s) {
      *p = c->nxt[s];
      break;
    }
  return 1;
}

/* Where a slot's page is. */
static uint8_t *slot_ptr(struct atomicgbc_ctx *c, uint32_t s) {
  if (s < c->n0) return c->rom_data + (s << PAGE_SHIFT);
  s = (s - c->n0) << PAGE_SHIFT;
  return c->xb[s >> 12] + (s & 0xFFFu);
}

/*
 * Pick a slot for a page and empty it. Order: an empty slot, then the one
 * unused for longest, and *age is for how long. Never page 0, never the slot
 * the CPU is reading from now (mru_slot) or running from (f_slot). Slots the
 * retried instruction touched earlier are the most recently left ones, so the
 * oldest stamp is never one of them as long as there are the minimum number
 * of slots.
 */
AGB_SMALL_NI static uint32_t rom_victim(struct atomicgbc_ctx *c,
                                        uint32_t *age) {
  uint32_t i, best = SLOT_NONE, a;
  *age = 0;
  for (i = 0; i < c->slots; i++)
    if (c->tags[i] != TAG_GONE && (uint32_t)c->tags[i] >= c->npages) return i;
  for (i = 0; i < c->slots; i++) {
    if (c->tags[i] <= 0 || i == c->mru_slot || i == c->f_slot) continue;
    a = c->clock - c->stamps[i];
    if (best == SLOT_NONE || a > *age) {
      best = i;
      *age = a;
    }
  }
  if (best == SLOT_NONE) best = (c->mru_slot == 0) ? 1 : 0; /* not reachable */
  c->evictions += map_drop(c, best, -1);
  return best;
}

/* The slot a missing page goes into, and the answer the caller gets. */
AGB_SMALL_NI static void rom_claim(struct atomicgbc_ctx *c, uint32_t page) {
  uint32_t age;
  c->want_slot = c->pend_slot = rom_victim(c, &age);
  c->want_page = c->pend_page = page;
  c->pend = 1;
  c->misses++;
  /* The call ends here, and the next one doesn't know which two pages were in
   * use. They'd look as old as the last time they were left. */
  if (c->mru_slot < c->slots) c->stamps[c->mru_slot] = ++c->clock;
  if (c->f_slot < c->slots) c->stamps[c->f_slot] = ++c->clock;
}

/* A page the CPU needs is not there. Report it and leave the step. */
static void rom_miss(struct atomicgbc_ctx *c, uint32_t page, uint32_t off) {
  if (c->fault) return; /* a real fault came first, keep that one */
  rom_claim(c, page);
  fault(c, ERR_ROM_MISS, off);
  if (c->jb) AGB_LONGJMP(c->jb);
}

static uint8_t rom_slow(struct atomicgbc_ctx *c, uint32_t off) {
  uint32_t page = off >> PAGE_SHIFT, s;
  if (page >= c->npages) {
    fault(c, ERR_ROM_RANGE, off);
    return 0xFF;
  }
  s = slot_of(c, page);
  if (s != SLOT_NONE) {
    /* Leaving a page stamps it. The pages an instruction touched are
     * therefore the newest stamps (plus the one being read). */
    if (c->mru_slot < c->slots) c->stamps[c->mru_slot] = ++c->clock;
    c->mru_slot = s;
    c->mru_page = page;
    c->mru_base = slot_ptr(c, s);
    c->hits++;
    return c->mru_base[off & PAGE_MASK];
  }
  rom_miss(c, page, off);
  return 0xFF; /* only reached with no jump buffer. The fault is recorded */
}

/* The one path every ROM read takes. */
static __inline uint8_t rom_fetch(struct atomicgbc_ctx *c, uint32_t off) {
  if ((off >> PAGE_SHIFT) == c->mru_page) {
    c->hits++;
    return c->mru_base[off & PAGE_MASK];
  }
  return rom_slow(c, off);
}

static uint8_t cb_rom_read(struct gb_s *gb, const uint_fast32_t addr) {
  return rom_fetch((struct atomicgbc_ctx *)gb->direct.priv, (uint32_t)addr);
}

static void ram_miss(struct atomicgbc_ctx *c, uint32_t bank, uint32_t addr) {
  if (c->fault) return;
  c->ram_misses++;
  c->want_bank = bank;
  fault(c, ERR_RAM_MISS, addr);
  if (c->jb) AGB_LONGJMP(c->jb);
}

static uint8_t cb_ram_read(struct gb_s *gb, const uint_fast32_t addr) {
  struct atomicgbc_ctx *c = (struct atomicgbc_ctx *)gb->direct.priv;
  uint32_t a = (uint32_t)addr;
  if (addr >= c->ram_size) {
    fault(c, ERR_RAM_RANGE, a);
    return 0xFF;
  }
  if (c->ram_paged) {
    if ((a >> 13) != c->ram_bank) {
      ram_miss(c, a >> 13, a);
      return 0xFF;
    }
    a &= ATOMICGBC_RAM_BANK - 1u;
  }
  return c->ram[a];
}

static void cb_ram_write(struct gb_s *gb, const uint_fast32_t addr,
                         const uint8_t val) {
  struct atomicgbc_ctx *c = (struct atomicgbc_ctx *)gb->direct.priv;
  uint32_t a = (uint32_t)addr;
  if (addr >= c->ram_size) {
    fault(c, ERR_RAM_RANGE, a);
    return;
  }
  if (c->ram_paged) {
    if ((a >> 13) != c->ram_bank) {
      ram_miss(c, a >> 13, a);
      return;
    }
    a &= ATOMICGBC_RAM_BANK - 1u;
  }
  if (c->ram[a] != val) {
    c->ram[a] = val;
    c->dirty = 1;
  }
}

static void cb_error(struct gb_s *gb, const enum gb_error_e e,
                     const uint16_t addr) {
  struct atomicgbc_ctx *c = (struct atomicgbc_ctx *)gb->direct.priv;
  if (c->fault == 0) c->fault_detail = (uint32_t)e;
  fault(c, ERR_EMU, addr);
}

/*
 * 16 bytes of a VRAM DMA from the cartridge or Work RAM, which is all of them
 * but the odd one. Neither can cross a page or a bank inside 16 bytes. 0
 * leaves it to be read a byte at a time.
 */
static int agb_copy16(struct gb_s *gb, uint8_t *d, uint32_t a) {
  const uint8_t *p;
  if (a < 0x8000u) {
    struct atomicgbc_ctx *c = (struct atomicgbc_ctx *)gb->direct.priv;
    /* The first byte brings the page in, or misses. */
    __gb_read(gb, (uint16_t)a);
    if (c->fault || !c->mru_base) return 0;
    p = c->mru_base + (a & PAGE_MASK);
  } else if (a - 0xC000u < 0x2000u) {
    p = gb->w[(a >> 12) & 1u] + (a & 0xFFFu);
  } else {
    return 0;
  }
  AGB_COPY(d, p, 16);
  return 1;
}

/*
 * The display itself. The Pip-Boy's LCD is on the STM32's FSMC bus, 16 bits
 * wide: a write to 0x60000000 is a command and one to 0x60020000 is data
 * (Espruino's lcd_fsmc.c, with RS on PD11). The display's controller is an
 * ILI9488, not the ILI9341 or ST7796 that file names, but it takes the same
 * three commands: 0x2A and 0x2B set the columns and rows of a window and 0x2C
 * starts a run of RGB565 pixels that fills it. PipStream's PIPDEC.c draws this
 * way on a real device. A host build has no display, so there the writes go
 * nowhere.
 */
#if defined(HOST) || defined(_MSC_VER)
static volatile uint16_t agb_host_lcd;
static volatile uint32_t agb_host_bus;
#define AGB_CMDW(v) (agb_host_lcd = (uint16_t)(v))
#define AGB_DATW(v) (agb_host_lcd = (uint16_t)(v))
#define AGB_BCR1 agb_host_bus
#define AGB_BWTR1 agb_host_bus
#else
#define AGB_CMDW(v) (*(volatile uint16_t *)0x60000000u = (uint16_t)(v))
#define AGB_DATW(v) (*(volatile uint16_t *)0x60020000u = (uint16_t)(v))
#define AGB_BCR1 (*(volatile uint32_t *)0xA0000000u)
#define AGB_BWTR1 (*(volatile uint32_t *)0xA0000104u)
#endif

/*
 * How long a write to the display takes is the bus's write timing (FSMC
 * BWTR1, in use when BCR1 has EXTMOD set): address setup and data setup, in
 * clock cycles of 5.95 ns. The firmware has 9 and 8 there, 107 ns a write,
 * and the picture is 92,160 of them. While a line is written here it's 3 and
 * 8: 71 ns a write, with the strobe low for 48 ns as the firmware has it. Only
 * the wait before it is shorter. 5 and 6 is as fast, but its strobe is 36 ns.
 * The firmware's own value goes back before the line is done, and nothing is
 * changed when its wait isn't longer than this or its strobe is shorter.
 *
 * Don't make it faster by the data sheet. The ILI9488's asks for 40 ns a
 * write with the strobe 15 ns low and 15 ns high, but on a real device, with
 * the display read back (command 0x2E) against the picture it should hold,
 * 48 ns a write had wrong pixels, and 54 ns was right on a still picture and
 * not always on a moving one. At 3 and 8, pictures of noise drawn over their
 * opposite had every pixel right. A whole picture takes 8.0 ms, and 11.0 at
 * the firmware's timing.
 */
#define AGB_BUS_FAST 0x0803u

/*
 * The time, for PLAY: the Cortex-M4's cycle counter (DWT CYCCNT), which the
 * firmware leaves running and never writes. Over 30 seconds of a game with
 * sound on a real device it kept to 168 MHz against getTime() without a
 * step. It wraps every 25 seconds, so only differences are used. A host
 * build has a counter that moves on every time it's read.
 */
#if defined(HOST) || defined(_MSC_VER)
static uint32_t agb_host_now;
#define AGB_NOW() (agb_host_now += 20000u)
#define AGB_CLOCK_ON() ((void)0)
#else
#define AGB_NOW() (*(volatile uint32_t *)0xE0001004u)
#define AGB_CLOCK_ON()                                                         \
  (*(volatile uint32_t *)0xE000EDFCu |= 1u << 24,                              \
   *(volatile uint32_t *)0xE0001000u |= 1u)
#endif

/*
 * One Game Boy line straight to the display: a window of two screen rows,
 * then each pixel twice across, for the one row and again for the other. That
 * is 11 writes for the window and 640 pixels, 8 ms for a whole picture.
 *
 * So only what changed is written. A line is four quarters of 40 pixels, a
 * hash of each is kept from the last time it went to the display, and the
 * window is the quarters from the first that differs to the last. The hash is
 * of the colours and not of their indexes: a fade changes every pixel and no
 * index. Two different quarters with the same hash would leave the old one on
 * the display, one time in four thousand million.
 */
static void cb_lcd_line(struct gb_s *gb, const uint8_t *px,
                        const uint_fast8_t line) {
  struct atomicgbc_ctx *c = (struct atomicgbc_ctx *)gb->direct.priv;
  const uint16_t *const rgb = gb->rgb;
  uint32_t b[80], *hp, all, s, s0 = 4, s1 = 0, x, y, r, i, n, bw;
  if (line >= 144) return;
  if (c->out) {
    uint16_t *o = c->out + line * 160u;
    for (i = 0; i < 160; i++) o[i] = rgb[px[i] & 63u];
    return;
  }
  hp = c->lh + line * 4u;
  all = !(c->lv[line >> 3] & (1u << (line & 7u)));
  for (s = 0; s < 4; s++) {
    uint32_t k = 0, w, v, *o = b + s * 20u;
    for (i = 0; i < 40; i += 4) {
      AGB_COPY(&w, px + s * 40u + i, 4);
      v = rgb[w & 63u] | ((uint32_t)rgb[(w >> 8) & 63u] << 16);
      k = (k + v) * 0x9E3779B1u;
      *o++ = v;
      v = rgb[(w >> 16) & 63u] | ((uint32_t)rgb[(w >> 24) & 63u] << 16);
      k = (k + v) * 0x9E3779B1u;
      *o++ = v;
    }
    if (k != hp[s] || all) {
      hp[s] = k;
      if (s0 > s) s0 = s;
      s1 = s;
    }
  }
  c->lv[line >> 3] |= (uint8_t)(1u << (line & 7u));
  if (s0 > s1) return;
  n = (s1 - s0 + 1u) * 20u;
  x = c->lx + s0 * 80u;
  y = c->ly + line * 2u;
  bw = AGB_BWTR1;
  if ((AGB_BCR1 & 0x4000u) && (bw & 15u) > (AGB_BUS_FAST & 15u) &&
      ((bw >> 8) & 255u) >= (AGB_BUS_FAST >> 8))
    AGB_BWTR1 = (bw & ~0xFF0Fu) | AGB_BUS_FAST;
  AGB_CMDW(0x2A);
  AGB_DATW(x >> 8); AGB_DATW(x & 255u);
  x += n * 4u - 1u;
  AGB_DATW(x >> 8); AGB_DATW(x & 255u);
  AGB_CMDW(0x2B);
  AGB_DATW(y >> 8); AGB_DATW(y & 255u);
  AGB_DATW((y + 1u) >> 8); AGB_DATW((y + 1u) & 255u);
  AGB_CMDW(0x2C);
  for (r = 0; r < 2; r++) {
    const uint32_t *p = b + s0 * 20u, *const e = p + n;
    /* A 32-bit write for each pixel, as Atomic GB has, was slower here: 8.5 ms
     * a picture. There's next to nothing between these writes to save. */
    while (p < e) {
      uint32_t v = *p++;
      AGB_DATW(v);
      AGB_DATW(v);
      v >>= 16;
      AGB_DATW(v);
      AGB_DATW(v);
    }
  }
  AGB_BWTR1 = bw;
}

/* ---------- cartridge header ---------- */

/* ---------- sound ---------- */

/* The registers stay in hram_io, where Peanut-GB kept them without sound. */
#define AIO(gb, a) ((gb)->hram_io[(a) - 0xFF00u])

static uint8_t agb_apu_read(struct gb_s *gb, uint16_t addr) {
  /* Bits that always read as 1, FF10 to FF3F. */
  static const uint8_t ortab[] = {
      0x80, 0x3f, 0x00, 0xff, 0xbf, 0xff, 0x3f, 0x00, 0xff, 0xbf, 0x7f, 0xff,
      0x9f, 0xff, 0xbf, 0xff, 0xff, 0x00, 0x00, 0xbf, 0x00, 0x00, 0x70, 0xff,
      0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x00, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00};
  struct atomicgbc_ctx *c = (struct atomicgbc_ctx *)gb->direct.priv;
  uint8_t v = AIO(gb, addr) | ortab[addr - 0xFF10u];
  if (addr == 0xFF26u)
    v = (uint8_t)((v & 0xF0u) | c->apu.ch[0].on | (c->apu.ch[1].on << 1) |
                  (c->apu.ch[2].on << 2) | (c->apu.ch[3].on << 3));
  return v;
}

static void agb_apu_write(struct gb_s *gb, uint16_t addr, uint8_t val) {
  struct atomicgbc_ctx *c = (struct atomicgbc_ctx *)gb->direct.priv;
  struct agb_apu *a = &c->apu;
  struct agb_ch *ch;
  uint8_t *r;
  uint32_t n, k;

  if (addr == 0xFF26u) {
    /* Power. Off clears every register below it and stops every channel. */
    AIO(gb, addr) = val & 0x80u;
    if (!(val & 0x80u)) {
      for (k = 0xFF10u; k < 0xFF26u; k++) AIO(gb, k) = 0;
      memset(a, 0, sizeof *a);
    }
    return;
  }
  if (addr >= 0xFF30u) {
    AIO(gb, addr) = val;
    return;
  }
  if (!(AIO(gb, 0xFF26u) & 0x80u)) return;
  AIO(gb, addr) = val;
  n = (addr - 0xFF10u) / 5u;
  if (n > 3u) return; /* NR50 and NR51 are read when the samples are made */
  ch = &a->ch[n];
  r = &AIO(gb, 0xFF10u + n * 5u); /* NRn0 .. NRn4 */
  switch ((addr - 0xFF10u) % 5u) {
  case 0:
    if (n == 2u && !(val & 0x80u)) ch->on = 0;
    break;
  case 1:
    ch->len = (uint16_t)(n == 2u ? 256u - val : 64u - (val & 63u));
    break;
  case 2:
    if (n != 2u && !(val & 0xF8u)) ch->on = 0;
    break;
  case 4:
    if (!(val & 0x80u)) break;
    /* Trigger. The channel only starts if its DAC is on. */
    ch->on = n == 2u ? (r[0] & 0x80u) != 0 : (r[2] & 0xF8u) != 0;
    if (!ch->len) ch->len = n == 2u ? 256u : 64u;
    ch->ph = 0;
    ch->vol = r[2] >> 4;
    ch->env_t = r[2] & 7u;
    if (n == 2u) ch->pos = 0;
    if (n == 3u) a->lfsr = 0x7FFFu;
    if (n == 0u) {
      a->sw_freq = (uint16_t)(r[3] | ((r[4] & 7u) << 8));
      a->sw_t = (r[0] >> 4) & 7u;
      if (!a->sw_t) a->sw_t = 8;
      a->sw_on = (r[0] & 0x77u) != 0;
    }
    break;
  default:
    break;
  }
}

/* One step of the 512 Hz sequencer: lengths, the sweep and the envelopes. */
static void agb_apu_seq(struct gb_s *gb, struct agb_apu *a) {
  uint32_t n, d, f;
  uint8_t *r;
  a->step = (a->step + 1u) & 7u;
  if (!(a->step & 1u))
    for (n = 0; n < 4u; n++)
      if ((AIO(gb, 0xFF14u + n * 5u) & 0x40u) && a->ch[n].len &&
          --a->ch[n].len == 0)
        a->ch[n].on = 0;
  if ((a->step & 3u) == 2u && a->sw_on) {
    r = &AIO(gb, 0xFF10u);
    if (a->sw_t) a->sw_t--;
    if (!a->sw_t) {
      a->sw_t = (r[0] >> 4) & 7u;
      if (!a->sw_t) {
        a->sw_t = 8;
      } else {
        d = (uint32_t)a->sw_freq >> (r[0] & 7u);
        f = (r[0] & 8u) ? a->sw_freq - d : a->sw_freq + d;
        if (f > 2047u) {
          a->ch[0].on = 0;
        } else if (r[0] & 7u) {
          a->sw_freq = (uint16_t)f;
          r[3] = (uint8_t)f;
          r[4] = (uint8_t)((r[4] & 0xF8u) | (f >> 8));
        }
      }
    }
  }
  if (a->step == 7u)
    for (n = 0; n < 4u; n++) {
      struct agb_ch *ch = &a->ch[n];
      d = AIO(gb, 0xFF12u + n * 5u);
      if (n == 2u || !(d & 7u)) continue;
      if (ch->env_t) ch->env_t--;
      if (!ch->env_t) {
        ch->env_t = d & 7u;
        if (d & 8u) {
          if (ch->vol < 15u) ch->vol++;
        } else if (ch->vol) {
          ch->vol--;
        }
      }
    }
}

/* The length of one step of each channel's waveform in 1/256 cycles, from
 * the registers as they are now. The sweep is the only thing that changes
 * one while a frame's sound is being made. */
static void agb_apu_periods(struct gb_s *gb, uint32_t *per) {
  uint32_t n, p;
  uint8_t *r;
  for (n = 0; n < 3u; n++) {
    r = &AIO(gb, 0xFF10u + n * 5u);
    per[n] = ((2048u - (r[3] | ((r[4] & 7u) << 8))) << (n == 2u ? 1 : 2)) << 8;
  }
  r = &AIO(gb, 0xFF1Fu);
  p = (r[3] & 7u) ? (r[3] & 7u) << 4 : 8u;
  per[3] = (p << (r[3] >> 4)) << 8;
}

/* One frame of sound: cnt signed 16-bit samples, all four channels, each
 * one made dup times over. A sample is dup/16304 s of the sound chip, so the
 * buffer holds cnt/16304 s of it whatever dup is, and a bigger cnt makes the
 * frame's sound last longer and leaves its pitch alone.
 *
 * On a real device this was most of a frame: 23 ms a call on Pokemon Red's
 * title screen with all four channels going, against 5 ms with sound off.
 * It went a sample at a time through all four channels, with every counter
 * in memory. Now the samples between two steps of the 512 Hz sequencer are
 * one run (nothing but the waveform positions changes inside it), and each
 * channel that's sounding goes over the run in a loop of its own with its
 * counters in registers. A stretched frame used to cost two or three times
 * a plain one, which slowed the game further, which stretched the sound
 * further. It now makes the same number of samples as a plain one and
 * repeats them. */
AGB_SMALL_NI static void agb_apu_render(struct gb_s *gb, struct agb_apu *a,
                                        int16_t *out, uint32_t cnt,
                                        uint32_t dup) {
  const uint32_t st = AUD_STEP * dup, th = 8192u << 8;
  uint32_t i, j, m, n, pan, master, per[4];
  int32_t sp;
  uint8_t *r;

  for (i = 0; i < cnt * dup; i++) out[i] = 0;
  if (!(AIO(gb, 0xFF26u) & 0x80u)) return;
  /* Mono: a channel sounds if it's routed to either side, and the master
   * volume is the two sides added, 2..16. */
  pan = AIO(gb, 0xFF25u);
  pan |= pan >> 4;
  master = ((AIO(gb, 0xFF24u) & 7u) + ((AIO(gb, 0xFF24u) >> 4) & 7u) + 2u) * 16u;
  agb_apu_periods(gb, per);
  sp = (int32_t)a->seq_ph;
  for (i = 0; i < cnt; i += m) {
    /* The sequencer steps before the sample that takes it past a step. */
    if (sp + (int32_t)st >= (int32_t)th) {
      sp -= (int32_t)th;
      agb_apu_seq(gb, a);
      agb_apu_periods(gb, per);
    }
    /* The samples from here to the one before its next step. */
    m = ((uint32_t)((int32_t)th - sp) + st - 1u) / st - 1u;
    if (m > cnt - i) m = cnt - i;
    sp += (int32_t)(m * st);
    for (n = 0; n < 4u; n++) {
      struct agb_ch *ch = &a->ch[n];
      int16_t *o = out + i;
      uint32_t ph, pos, p = per[n], q;
      if (!ch->on || !(pan & (1u << n))) continue;
      r = &AIO(gb, 0xFF10u + n * 5u);
      /* A channel whose envelope has run down to nothing is still on. So
       * is a wave channel set to mute. Neither makes a sound. */
      if (n == 2u ? !(r[2] & 0x60u) : !ch->vol) continue;
      ph = ch->ph;
      pos = ch->pos;
      if (n < 2u) {
        /* The four duty patterns, one byte each. */
        const uint32_t duty = 0x7E878101u >> ((r[1] >> 6) * 8u);
        const int32_t amp = (int32_t)(ch->vol * master);
        for (j = 0; j < m; j++) {
          ph += st;
          if (ph >= p) {
            /* Most samples of a low note are one step or none. */
            if (ph < p * 2u) {
              ph -= p;
              pos++;
            } else {
              q = ph / p;
              ph -= q * p;
              pos += q;
            }
          }
          o[j] = (int16_t)(o[j] + (((duty >> (pos & 7u)) & 1u) ? amp : -amp));
        }
        ch->pos = (uint8_t)(pos & 7u);
      } else if (n == 2u) {
        const uint8_t *w = &AIO(gb, 0xFF30u);
        const uint32_t sh = ((r[2] >> 5) & 3u) - 1u;
        const int32_t mid = (int32_t)(15u >> sh);
        uint32_t b;
        for (j = 0; j < m; j++) {
          ph += st;
          if (ph >= p) {
            if (ph < p * 2u) {
              ph -= p;
              pos++;
            } else {
              q = ph / p;
              ph -= q * p;
              pos += q;
            }
          }
          b = w[(pos >> 1) & 15u];
          b = (pos & 1u) ? b & 15u : b >> 4;
          o[j] = (int16_t)(o[j] +
                           ((int32_t)((b >> sh) * 2u) - mid) * (int32_t)master);
        }
        ch->pos = (uint8_t)(pos & 31u);
      } else {
        const int32_t amp = (int32_t)(ch->vol * master);
        const uint32_t narrow = r[3] & 8u;
        uint32_t l = a->lfsr, x;
        for (j = 0; j < m; j++) {
          ph += st;
          if (ph >= p) {
            q = ph / p;
            ph -= q * p;
            /* The short register repeats every 127 steps, so only what's
             * left over matters. The long one is noise at any speed, and
             * past a few steps a sample it sounds the same: 16 kHz can't
             * carry the difference. */
            if (narrow) {
              q %= 127u;
              while (q--) {
                x = (l ^ (l >> 1)) & 1u;
                l = ((l >> 1) & ~0x40u) | (x << 14) | (x << 6);
              }
            } else {
              if (q > 4u) q = 4u;
              while (q--) l = (l >> 1) | (((l ^ (l >> 1)) & 1u) << 14);
            }
          }
          o[j] = (int16_t)(o[j] + ((l & 1u) ? -amp : amp));
        }
        a->lfsr = (uint16_t)l;
      }
      ch->ph = ph;
    }
  }
  a->seq_ph = (uint32_t)sp;
  /* Each sample dup times, from the end so nothing is read after it's
   * been written over. */
  if (dup > 1u)
    for (i = cnt; i--;)
      for (j = 0; j < dup; j++) out[i * dup + j] = out[i];
}

/* Types Peanut-GB runs and this layer accepts, the MBC5 ones with a rumble
 * motor (0x1C to 0x1E) included: the Pip-Boy has no motor, so its switch is
 * ignored. MMM01, MBC6, MBC7, Pocket Camera, TAMA5 and HuC are left out. */
#define TYPES_OK                                                               \
  (BIT(0x00) | BIT(0x01) | BIT(0x02) | BIT(0x03) | BIT(0x05) | BIT(0x06) |     \
   BIT(0x08) | BIT(0x09) | BIT(0x0F) | BIT(0x10) | BIT(0x11) | BIT(0x12) |     \
   BIT(0x13) | BIT(0x19) | BIT(0x1A) | BIT(0x1B) | BIT(0x1C) | BIT(0x1D) |     \
   BIT(0x1E))
/* Same RAM table Peanut-GB uses (cart_ram[]), so the two agree. */
#define TYPES_RAM                                                              \
  (BIT(0x02) | BIT(0x03) | BIT(0x05) | BIT(0x06) | BIT(0x08) | BIT(0x09) |     \
   BIT(0x10) | BIT(0x12) | BIT(0x13) | BIT(0x1A) | BIT(0x1B) | BIT(0x1D) |     \
   BIT(0x1E))
#define TYPES_BATTERY                                                          \
  (BIT(0x03) | BIT(0x06) | BIT(0x09) | BIT(0x0F) | BIT(0x10) | BIT(0x13) |     \
   BIT(0x1B) | BIT(0x1E))
#define TYPES_RTC (BIT(0x0F) | BIT(0x10))
#define TYPES_MBC2 (BIT(0x05) | BIT(0x06))

/* ---------- table checks ---------- */

struct geom {
  struct gb_s *gb;
  struct atomicgbc_ctx *c;
  uint8_t *rom;
  int32_t *tags;
  uint8_t *map;
  uint8_t *ram;
  uint32_t rom_len, slots, n0, npages, ram_cap, lcd_x, lcd_y;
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
  uint32_t ra[17], rl[17], i, j, n = 0;
  const uint32_t al = (uint32_t)sizeof(void *);
  g->rom_len = g->slots = g->npages = g->ram_cap = 0;
  g->rom = 0;
  g->tags = 0;
  g->map = 0;
  g->ram = 0;
  if (!span_ok(W(T_STATE), W(T_STATE_CAP), (uint32_t)sizeof(struct gb_s), al))
    return ERR_STATE;
  if (!span_ok(W(T_CTX), W(T_CTX_CAP), (uint32_t)sizeof(struct atomicgbc_ctx),
               al))
    return ERR_CTX;
  g->gb = (struct gb_s *)(uintptr_t)W(T_STATE);
  g->c = (struct atomicgbc_ctx *)(uintptr_t)W(T_CTX);
  ra[n] = W(T_STATE); rl[n++] = (uint32_t)sizeof(struct gb_s);
  ra[n] = W(T_CTX); rl[n++] = (uint32_t)sizeof(struct atomicgbc_ctx);
  if (needs & NEED_ROM) {
    uint32_t slots = W(T_SLOTS), len = W(T_ROM_LEN), n0 = W(T_SLOTS0);
    if (W(T_PAGE_SHIFT) != PAGE_SHIFT || len == 0 || len > ATOMICGBC_MAX_ROM ||
        slots > ATOMICGBC_MAX_SLOTS)
      return ERR_ROM_BUF;
    if (n0 < ATOMICGBC_MIN_SLOTS || n0 > slots ||
        slots - n0 > 0x6000u >> PAGE_SHIFT)
      return ERR_SLOTS;
    if (!span_ok(W(T_ROM), W(T_ROM_CAP), n0 << PAGE_SHIFT, 1) ||
        !span_ok(W(T_TAGS), W(T_TAGS_CAP), slots * 8u, al) ||
        !span_ok(W(T_MAP), W(T_MAP_CAP), MAP_SIZE, 1))
      return ERR_ROM_BUF;
    g->rom = (uint8_t *)(uintptr_t)W(T_ROM);
    g->tags = (int32_t *)(uintptr_t)W(T_TAGS);
    g->map = (uint8_t *)(uintptr_t)W(T_MAP);
    g->rom_len = len;
    g->slots = slots;
    g->n0 = n0;
    g->npages = (len + PAGE_MASK) >> PAGE_SHIFT;
    ra[n] = W(T_ROM); rl[n++] = n0 << PAGE_SHIFT;
    ra[n] = W(T_TAGS); rl[n++] = slots * 8u;
    ra[n] = W(T_MAP); rl[n++] = MAP_SIZE;
    if (W(T_RAM) != 0 || W(T_RAM_CAP) != 0) {
      if (!span_ok(W(T_RAM), W(T_RAM_CAP), 1, 1)) return ERR_RAM_BUF;
      g->ram = (uint8_t *)(uintptr_t)W(T_RAM);
      ra[n] = W(T_RAM); rl[n++] = W(T_RAM_CAP);
    }
    g->ram_cap = W(T_RAM_CAP);
  }
  if (needs & NEED_LCD) {
    if (!span_ok(W(T_VRAM), 0x4000u, 0x4000u, 4)) return ERR_STATE;
    ra[n] = W(T_VRAM); rl[n++] = 0x4000u;
    for (i = 0; i < 8; i++) {
      if (!span_ok(W(T_WRAM + i), 0x1000u, 0x1000u, 4)) return ERR_STATE;
      ra[n] = W(T_WRAM + i); rl[n++] = 0x1000u;
    }
    g->lcd_x = W(T_LCD_X);
    g->lcd_y = W(T_LCD_Y);
    if (g->lcd_x > 160u || g->lcd_y > 32u) return ERR_LCD;
    if (W(T_LCD)) {
      if (!span_ok(W(T_LCD), W(T_LCD_CAP), 160u * 144u * 2u, 2)) return ERR_LCD;
      ra[n] = W(T_LCD); rl[n++] = 160u * 144u * 2u;
    }
  }
  for (i = 0; i < n; i++)
    for (j = i + 1; j < n; j++)
      if (overlap(ra[i], rl[i], ra[j], rl[j])) return ERR_OVERLAP;
  return 0;
}

/* Put every pointer and callback back, from this call's table. */
AGB_SMALL static void install(struct geom *g, const int32_t *t, unsigned needs) {
  struct gb_s *gb = g->gb;
  struct atomicgbc_ctx *c = g->c;
  if (needs & NEED_ROM) {
    c->rom_data = g->rom;
    c->tags = g->tags;
    c->stamps = (uint32_t *)(g->tags + g->slots);
    c->map = g->map;
    c->ram = g->ram;
    c->slots = g->slots;
    c->n0 = g->n0;
    c->npages = g->npages;
    c->mru_page = 0xFFFFFFFFu;
    c->mru_slot = SLOT_NONE;
    c->f_slot = SLOT_NONE;
    agb_unwin(c, 0);
    c->mru_base = 0;
    c->jb = 0;
  }
  if (needs & NEED_LCD) {
    uint32_t i;
    for (i = 0; i < 8; i++) gb->wb[i] = (uint8_t *)(uintptr_t)W(T_WRAM + i);
    gb->vram = (uint8_t *)(uintptr_t)W(T_VRAM);
    for (i = 0; i < 6; i++) c->xb[i] = gb->wb[i + 2u];
    i = gb->cgb ? gb->hram_io[IO_SVBK] & 7u : 1u;
    gb->w[0] = gb->wb[0];
    gb->w[1] = gb->wb[i ? i : 1u];
    gb->vb = gb->vram + (gb->cgb ? (gb->hram_io[IO_VBK] & 1u) << 13 : 0u);
    c->out = (uint16_t *)(uintptr_t)W(T_LCD);
    c->lx = (uint16_t)g->lcd_x;
    c->ly = (uint16_t)g->lcd_y;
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

/* After CACHE_RESET and INIT the geometry must not change under us. */
static int same_geometry(struct geom *g) {
  struct atomicgbc_ctx *c = g->c;
  if (c->rom_len != g->rom_len || c->slots != g->slots || c->n0 != g->n0)
    return 0;
  if (c->magic == CTX_MAGIC && c->ram_need &&
      (g->ram == 0 || g->ram_cap < c->ram_need))
    return 0;
  return 1;
}

static void put_error(int32_t *t, struct atomicgbc_ctx *c) {
  t[T_ERR_CODE] = (int32_t)c->fault_detail;
  t[T_ERR_ADDR] = (int32_t)c->fault_addr;
  t[T_WANT_PAGE] = (int32_t)c->want_page;
  t[T_SLOT] = (int32_t)c->want_slot;
  t[T_RAM_WANT] = (int32_t)c->want_bank;
}

static void put_stats(int32_t *t, struct atomicgbc_ctx *c) {
  t[T_HITS] = (int32_t)c->hits;
  t[T_MISSES] = (int32_t)c->misses;
  t[T_EVICTIONS] = (int32_t)c->evictions;
  t[T_RAM_MISSES] = (int32_t)c->ram_misses;
  t[T_RAM_RES] = c->ram_paged ? (int32_t)c->ram_bank : -1;
  t[T_RAM_DIRTY] = c->dirty ? 1 : 0;
}

AGB_SMALL static void put_save(int32_t *t, struct atomicgbc_ctx *c) {
  uint32_t type = c->cart_type, f = 0;
  if (BIT(type & 31) & TYPES_BATTERY) f |= 1;
  if (c->dirty) f |= 2;
  if (BIT(type & 31) & TYPES_RTC) f |= 4;
  if (c->ram_size) f |= 8;
  if (c->ram_paged) f |= 16;
  t[T_SAVE_SIZE] = (int32_t)c->ram_size;
  t[T_SAVE_FLAGS] = (int32_t)f;
  t[T_CART_TYPE] = (int32_t)type;
  t[T_RAM_NEEDED] = (int32_t)c->ram_need;
  put_stats(t, c);
}

/*
 * Is the page there? If not, claim a slot for it and fill in the answer the
 * caller needs. Used by INIT, RESET and ROM_REQUEST, which have no instruction
 * to roll back.
 */
AGB_SMALL_NI static int rom_ensure(int32_t *t, struct atomicgbc_ctx *c,
                                   uint32_t page) {
  uint32_t s = slot_of(c, page);
  if (s != SLOT_NONE) {
    t[T_SLOT] = (int32_t)s;
    return ST_OK;
  }
  rom_claim(c, page);
  t[T_WANT_PAGE] = (int32_t)page;
  t[T_SLOT] = (int32_t)c->want_slot;
  t[T_ERR_ADDR] = (int32_t)(page << PAGE_SHIFT);
  put_stats(t, c);
  return ERR_ROM_MISS;
}

/* ---------- ops ---------- */

/* Work RAM, without the banks that are ROM cache. Peanut-GB's reset does
 * Video RAM. */
AGB_SMALL_NI static void clear_ram(int32_t *t, uint32_t live) {
  uint32_t i;
  for (i = 0; i < 8; i++)
    if ((live | 3u) & BIT(i))
      memset((void *)(uintptr_t)W(T_WRAM + i), 0, 0x1000u);
}

AGB_SMALL static int op_cache_reset(int32_t *t, struct geom *g) {
  struct atomicgbc_ctx *c = g->c;
  uint32_t i;
  memset(g->gb, 0, sizeof *g->gb);
  memset(c, 0, sizeof *c);
  c->cache_magic = CACHE_MAGIC;
  c->rom_len = g->rom_len;
  install(g, t, NEED_ROM | NEED_LCD);
  for (i = 0; i < g->slots; i++) {
    g->tags[i] = -1;
    c->stamps[i] = 0;
  }
  memset(g->map, NO_NEXT, MAP_SIZE);
  c->cache_magic = CACHE_MAGIC;
  put_stats(t, c);
  return ST_OK;
}

AGB_SMALL static int op_init(int32_t *t, struct geom *g) {
  struct gb_s *gb = g->gb;
  struct atomicgbc_ctx *c = g->c;
  uint32_t len = g->rom_len, type, code, need, declared, sum, i, rc;

  memset(gb, 0, sizeof *gb);
  clear_ram(t, 0);
  memset(&c->magic, 0, offsetof(struct atomicgbc_ctx, nxt) -
                           offsetof(struct atomicgbc_ctx, magic));
  install(g, t, NEED_ROM | NEED_LCD);
  c->ram_bank = BANK_NONE;

  if (len < 0x150u) return ERR_ROM_SHORT;
  /* The header is 0x100..0x14F, which is page 1. The page the reset starts
   * from has to stay, so both are asked for. */
  rc = (uint32_t)rom_ensure(t, c, 0);
  if (!rc) rc = (uint32_t)rom_ensure(t, c, 1);
  if (rc) return (int)rc;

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
    if (code < 1u || code > 5u) return ERR_RAM_CODE;
    need = code == 1u ? 0x800u : code == 2u ? 0x2000u
         : code == 3u ? 0x8000u : code == 4u ? 0x20000u : 0x10000u;
  }
  c->ram_need = need;
  c->ram_paged = 0;
  if (need) {
    if (g->ram == 0) return ERR_RAM_SMALL;
    if (g->ram_cap < need) {
      /* Does not fit whole. One bank of a bigger save can still be resident. */
      if (need > ATOMICGBC_RAM_BANK && g->ram_cap >= ATOMICGBC_RAM_BANK) {
        c->ram_paged = 1;
        c->ram_need = ATOMICGBC_RAM_BANK;
      } else {
        return ERR_RAM_SMALL;
      }
    }
  }
  if (c->fault) {
    int frc = c->fault;
    c->fault = 0;
    return frc;
  }

  if (gb_init(gb, cb_rom_read, cb_ram_read, cb_ram_write, cb_error, c) !=
      GB_INIT_NO_ERROR)
    return ERR_ROM_TYPE;
  gb_init_lcd(gb, cb_lcd_line);
  install(g, t, NEED_ROM | NEED_LCD); /* gb_init cleared what install set */
  if (need && gb_get_save_size(gb) != need) return ERR_INTERNAL;
  if (c->fault) {
    int frc = c->fault;
    c->fault = 0;
    return frc;
  }

  c->cart_type = type;
  c->ram_size = need;
  t[T_CGB] = gb->cgb;
  c->magic = CTX_MAGIC;
  c->flags = ST_F_INIT;
  put_save(t, c);
  t[T_FRAMES] = 0;
  return ST_OK;
}

/* ---------- running ---------- */

/*
 * The long way to an opcode, and the only one that looks anything up. When
 * it comes out of the cartridge it also notes which program counters share
 * that page (f_lo, f_len) and where the page is (f_ptr), and agb_fetch reads
 * the opcodes after it from there, until the cartridge's bank registers are
 * written (PEANUT_GB_WRITE) or the call ends (install). Work RAM and high RAM
 * get a window too, which no page has to be loaded for.
 *
 * The page the opcodes come from (f_slot) is kept apart from the one data
 * was last read from (mru_slot). They used to be the same one, and a loop
 * that reads a table in another page looked both pages up again on every
 * pass. Like mru_slot it's stamped when it's left, and rom_claim never
 * gives it away.
 */
/* Points the window at pc's page, or at the Work RAM or high RAM pc is in:
 * some games copy code there and run most of a frame from it. The bytes are
 * read where they are, so code that changes itself is seen as it changes.
 * agb_bank forgets a window on a bank of Work RAM when the bank is changed.
 * 0: pc is somewhere else. 1: done. 2: the page isn't in the cache, or is
 * past the end of the ROM, and *offp is where in the ROM it is. */
static int agb_window(struct gb_s *gb, struct atomicgbc_ctx *c, uint32_t pc,
                      uint32_t *offp) {
  uint32_t off, lo, hi, b;
  /* Work RAM and its echo, up to the sprites, and high RAM without IE.
   * Nothing is changed for what's between them: the window still stands. */
  if (pc >= 0xC000u) {
    const uint8_t *p = gb->w[(pc >> 12) & 1u];
    lo = pc & 0xF000u;
    hi = lo == 0xF000u ? 0xE00u : 0x1000u;
    if (pc >= 0xFF80u) {
      p = gb->hram_io + 0x80u;
      lo = 0xFF80u;
      hi = 0x7Fu;
    }
    if (pc - lo >= hi) return 0;
    c->f_ptr = p;
    c->f_lo = lo;
    c->f_len = hi;
    return 1;
  }
  /* The cartridge is 0x0000 to 0x7FFF, less the first 0x100 while the boot
   * ROM is mapped over them (it's never mapped again once it's gone). The
   * offset is the one __gb_read works out. */
  b = gb->hram_io[IO_BOOT] ? 0u : 0x0100u;
  if (pc >= 0x8000u || pc < b) return 0;
  off = pc;
  if (pc >= 0x4000u)
    off += ((gb->mbc == 1 && gb->cart_mode_select
                 ? (uint32_t)(gb->selected_rom_bank & 0x1F)
                 : (uint32_t)gb->selected_rom_bank) -
            1u) *
           ROM_BANK_SIZE;
  *offp = off;
  hi = off >> PAGE_SHIFT;
  lo = hi < c->npages ? slot_of(c, hi) : SLOT_NONE;
  if (lo == SLOT_NONE) return 2;
  /* Leaving a page stamps it, as it does in rom_slow. */
  if (c->f_slot < c->slots && c->f_slot != lo) c->stamps[c->f_slot] = ++c->clock;
  c->f_slot = lo;
  c->hits++;
  c->f_ptr = slot_ptr(c, lo);
  lo = pc - (off & PAGE_MASK);
  hi = lo + PAGE_SIZE;
  if (pc >= 0x4000u) b = 0x4000u;
  if ((int32_t)lo < (int32_t)b) lo = b;
  b = pc >= 0x4000u ? 0x8000u : 0x4000u;
  if (hi > b) hi = b;
  c->f_lo = lo;
  c->f_len = hi - lo;
  c->f_ptr += (off & PAGE_MASK) - (pc - lo);
  /* A whole page: agb_page can come back to it. */
  if (c->f_len == PAGE_SIZE) {
    pc >>= PAGE_SHIFT;
    c->wp[pc] = (uintptr_t)c->f_ptr - lo;
    c->ws[pc] = (uint8_t)c->f_slot;
    c->wm[pc >> 5] |= BIT(pc & 31u);
  }
  return 1;
}

/* Forgets the window and the pages from this address up: 0 or 0x4000. */
static __inline void agb_unwin(struct atomicgbc_ctx *c, uint32_t from) {
  c->f_len = 0;
  if (!from) c->wm[0] = c->wm[1] = 0;
  c->wm[2] = c->wm[3] = 0;
}

/* The game has selected a bank of Work RAM. The first time it's one that has
 * been ROM cache until now: its pages are forgotten and it's cleared. Nothing
 * of the instruction that did it is left to read from the cartridge. */
AGB_SMALL_NI static void agb_bank(struct gb_s *gb, uint32_t b) {
  struct atomicgbc_ctx *c = (struct atomicgbc_ctx *)gb->direct.priv;
  uint32_t i, e;
  if (c->f_lo >= 0xD000u) c->f_len = 0;
  if (b < 2u || (c->live & BIT(b))) return;
  c->live |= BIT(b);
  i = c->n0 + (((b - 2u) << 12) >> PAGE_SHIFT);
  e = i + (0x1000u >> PAGE_SHIFT);
  for (; i < e && i < c->slots; i++) map_drop(c, i, TAG_GONE);
  c->mru_page = 0xFFFFFFFFu;
  c->mru_slot = SLOT_NONE;
  c->f_slot = SLOT_NONE;
  agb_unwin(c, 0);
  memset(gb->wb[b], 0, 0x1000u);
}

/* The window onto a page it has been on before in this call: 0 if it
 * hasn't. Everything agb_window worked out then still holds. */
static int agb_page(struct atomicgbc_ctx *c, uint32_t pc) {
  uint32_t p = pc >> PAGE_SHIFT;
  if (pc >= 0x8000u || !(c->wm[p >> 5] & BIT(p & 31u))) return 0;
  if (c->f_slot < c->slots) c->stamps[c->f_slot] = ++c->clock;
  c->f_lo = p << PAGE_SHIFT;
  c->f_len = PAGE_SIZE;
  c->f_ptr = (const uint8_t *)(c->wp[p] + c->f_lo);
  c->f_slot = c->ws[p];
  return 1;
}

static uint8_t agb_fetch_slow(struct gb_s *gb, struct atomicgbc_ctx *c,
                              uint32_t pc) {
  uint32_t off = 0;
  int k;
  c->slowf++;
  k = agb_window(gb, c, pc, &off);
  if (k == 1) return c->f_ptr[pc - c->f_lo];
  /* Video RAM, cart RAM and the rest go through __gb_read. Not in the cache, or
   * past the end of the ROM: rom_fetch deals with both, and doesn't come
   * back from the first. */
  if (k == 0) return __gb_read(gb, (uint16_t)pc);
  return rom_fetch(c, off);
}

static __inline uint8_t agb_fetch(struct gb_s *gb) {
  struct atomicgbc_ctx *c = (struct atomicgbc_ctx *)gb->direct.priv;
  uint32_t pc = gb->cpu_reg.pc.reg++, d = pc - c->f_lo;
  if (d < c->f_len) return c->f_ptr[d];
  return agb_fetch_slow(gb, c, pc);
}

/* How many cycles can pass before the divider aside (agb_sync keeps that
 * right by itself) anything is due: the screen's next change of mode or
 * line, a serial byte finishing, the timer overflowing, the clock's next
 * second. Nothing is 0, which also means "work it out again next time". */
static void agb_slack(struct gb_s *gb, struct atomicgbc_ctx *c) {
  static const uint16_t tac[4] = {1024, 16, 64, 256};
  int32_t s, k;
  if (!(gb->hram_io[IO_LCDC] & LCDC_ENABLE)) {
    s = (int32_t)LCD_FRAME_CYCLES - (int32_t)gb->counter.lcd_off_count;
    if (s > 0x7800) s = 0x7800; /* it's doubled below in double speed */
  } else {
    /* Two of a line's three changes of mode can be ones nothing sees
     * happen: drawing starts and no line is being drawn, drawing ends and
     * the game hasn't asked for that interrupt. Those aren't waited for.
     * agb_sync makes them, late, before anything can read the mode. */
    k = gb->hram_io[IO_STAT] & STAT_MODE;
    if (k == IO_STAT_MODE_OAM_SCAN && !gb->display.lcd_draw_line)
      k = IO_STAT_MODE_LCD_DRAW;
    if (k == IO_STAT_MODE_LCD_DRAW &&
        !(gb->hram_io[IO_STAT] & STAT_MODE_0_INTR) && !gb->hd_on)
      k = IO_STAT_MODE_HBLANK;
    s = (k == IO_STAT_MODE_OAM_SCAN   ? (int32_t)LCD_MODE2_OAM_SCAN_END
         : k == IO_STAT_MODE_LCD_DRAW ? (int32_t)LCD_MODE3_LCD_DRAW_END
                                      : (int32_t)LCD_LINE_CYCLES) -
        (int32_t)gb->counter.lcd_count;
  }
  /* The screen keeps its pace in double speed. Everything else but the
   * cartridge's clock goes with the CPU. */
  s = s < 0 ? 0 : s << gb->ds;
  if (gb->hram_io[IO_SC] & SERIAL_SC_TX_START) {
    /* A transfer that hasn't started is announced by the loop itself. */
    k = gb->counter.serial_count
            ? (int32_t)SERIAL_CYCLES - (int32_t)gb->counter.serial_count
            : 0;
    if (k < s) s = k;
  }
  if (gb->hram_io[IO_TAC] & IO_TAC_ENABLE_MASK) {
    k = (int32_t)(256u - gb->hram_io[IO_TIMA]) *
            (int32_t)tac[gb->hram_io[IO_TAC] & IO_TAC_RATE_MASK] -
        (int32_t)gb->counter.tima_count;
    if (k < s) s = k;
  }
  if (gb->mbc == 3 && (gb->rtc_real.reg.high & 0x40) == 0) {
    k = ((int32_t)RTC_CYCLES - (int32_t)gb->counter.rtc_count) << gb->ds;
    if (k < s) s = k;
  }
  if (s < 0) s = 0;
  /* Peanut-GB's counters are uint_fast16_t, which is 16 bits here: with the
   * screen off and the slowest timer, more than they hold could be due. */
  if (s > 0xF000) s = 0xF000;
  /* The call's two limits. No instruction is shorter than four cycles, so
   * this many cycles can't hold more instructions than are left less one,
   * and the last one of a call is always the step's. */
  if (c->lim_c != ~0u) {
    uint32_t r = c->lim_c > c->cycles ? c->lim_c - c->cycles : 0u;
    if (r < (uint32_t)s) s = (int32_t)r;
  }
  if (c->lim_i != ~0u) {
    uint32_t r = c->lim_i > c->insns + 1u ? c->lim_i - c->insns - 1u : 0u;
    if (r < ((uint32_t)s >> 2)) s = (int32_t)(r << 2);
  }
  c->slack0 = c->slack = s;
}

/* Hands the cycles held back to the counters. None of them reaches the
 * point where it does something (that's what the slack was), so this is
 * the same adding up the loop would have done an instruction at a time. */
static void agb_sync(struct gb_s *gb, struct atomicgbc_ctx *c) {
  static const uint16_t tac[4] = {1024, 16, 64, 256};
  uint32_t d = (uint32_t)(c->slack0 - c->slack), p;
  c->slack0 = c->slack = 0;
  if (!d) return;
  c->cycles += d;
  gb->counter.div_count += d;
  while (gb->counter.div_count >= DIV_CYCLES) {
    gb->hram_io[IO_DIV]++;
    gb->counter.div_count -= DIV_CYCLES;
  }
  if (gb->mbc == 3 && (gb->rtc_real.reg.high & 0x40) == 0)
    gb->counter.rtc_count += d >> gb->ds;
  if (gb->hram_io[IO_SC] & SERIAL_SC_TX_START) gb->counter.serial_count += d;
  if (gb->hram_io[IO_TAC] & IO_TAC_ENABLE_MASK) {
    p = tac[gb->hram_io[IO_TAC] & IO_TAC_RATE_MASK];
    gb->counter.tima_count += d;
    while (gb->counter.tima_count >= p) {
      gb->counter.tima_count -= p;
      if (++gb->hram_io[IO_TIMA] == 0) {
        gb->hram_io[IO_IF] |= TIMER_INTR;
        gb->hram_io[IO_TIMA] = gb->hram_io[IO_TMA];
      }
    }
  }
  d >>= gb->ds;
  if (gb->hram_io[IO_LCDC] & LCDC_ENABLE) {
    gb->counter.lcd_count += d;
    /* The changes of mode agb_slack didn't wait for. Had it waited, the
     * count would still be short of them here. */
    p = gb->hram_io[IO_STAT];
    if ((p & STAT_MODE) == IO_STAT_MODE_OAM_SCAN &&
        gb->counter.lcd_count >= LCD_MODE2_OAM_SCAN_END)
      p = (p & ~(uint32_t)STAT_MODE) | IO_STAT_MODE_LCD_DRAW;
    if ((p & STAT_MODE) == IO_STAT_MODE_LCD_DRAW &&
        gb->counter.lcd_count >= LCD_MODE3_LCD_DRAW_END)
      p = (p & ~(uint32_t)STAT_MODE) | IO_STAT_MODE_HBLANK;
    gb->hram_io[IO_STAT] = (uint8_t)p;
  } else {
    gb->counter.lcd_off_count += d;
  }
}

/*
 * What one __gb_step_cpu can change before its last possible ROM or cart RAM
 * access, and that its second run would then read. It comes down to the CPU registers, halt, IME, and IF and IE (an
 * interrupt dispatch clears a bit of IF, and a push can land on IF or IE).
 */
typedef char agb_reg_fits[sizeof(((struct gb_s *)0)->cpu_reg) <= 12 ? 1 : -1];
static __inline void agb_snapshot(struct gb_s *gb, struct atomicgbc_ctx *c) {
  /* All the registers at once: this runs before every instruction. */
  AGB_COPY(c->sn_reg, &gb->cpu_reg, sizeof gb->cpu_reg);
  c->sn_bits = (uint8_t)(gb->gb_halt | (gb->gb_ime << 1));
  c->sn_if = gb->hram_io[IO_IF];
  c->sn_ie = gb->hram_io[IO_IE];
  c->sn_full = 1;
}

static void agb_rollback(struct gb_s *gb, struct atomicgbc_ctx *c) {
  if (c->sn_full == 2) return;
  AGB_COPY(&gb->cpu_reg, c->sn_reg, sizeof gb->cpu_reg);
  gb->gb_halt = c->sn_bits & 1u;
  gb->gb_ime = (c->sn_bits >> 1) & 1u;
  gb->hram_io[IO_IF] = c->sn_if;
  gb->hram_io[IO_IE] = c->sn_ie;
}

/*
 * The fast loop. Peanut-GB's step spends more on the bookkeeping around an
 * instruction than on the instruction: about ninety ARM instructions of the
 * hundred and twenty a Game Boy one cost went on finding the opcode, the
 * registers in memory, the address decoding of every read and write, and
 * leaving and entering the step. This runs the ordinary instructions with
 * the program counter, the cycles left and the window of opcodes in
 * registers, and with RAM and high RAM read and written where they are.
 *
 * It is an accelerator in front of the step and not a replacement for it.
 * It leaves an instruction to the step, untouched, when
 *   - the cycles held back wouldn't outlast it (the timers or the screen
 *     are due, or one of the call's limits is),
 *   - it reads or writes an I/O register, IE or the cartridge's clock, which
 *     bring the timers up to date first,
 *   - it is HALT, STOP, DI, EI, RETI, DAA, LD (nn),SP or not an instruction,
 *   - its bytes aren't all in the window (the program counter is in video or
 *     cart RAM, or within two bytes of the end of a page, or the page isn't
 *     loaded).
 * So nothing here halts, enters an interrupt, changes IME, IF or IE or moves
 * a timer, and the CPU isn't halted and has no interrupt to enter when it
 * starts. The step then runs that one instruction as it always has.
 *
 * A read or a write that can miss (the cartridge, cart RAM) jumps out of
 * here as it does out of the step. Nothing is put back when it does, so an
 * instruction changes no register before its last read or write, and the
 * program counter in memory is the instruction's own until it is over.
 * Running it again from the top is then the same as running it once.
 */
#define AGB_FZ 0x80u
#define AGB_FN 0x40u
#define AGB_FH 0x20u
#define AGB_FC 0x10u
/* Where each register is in Peanut-GB's cpu_reg. */
#define AGB_RF 0
#define AGB_RA 1
#define AGB_RC 2
#define AGB_RB 3
#define AGB_RE 4
#define AGB_RD_ 5
#define AGB_RL 6
#define AGB_RH 7
typedef char agb_reg_layout[
    (offsetof(struct cpu_registers_s, a) == 1 &&
     offsetof(struct cpu_registers_s, bc) == 2 &&
     offsetof(struct cpu_registers_s, de) == 4 &&
     offsetof(struct cpu_registers_s, hl) == 6 &&
     offsetof(struct cpu_registers_s, sp) == 8 &&
     offsetof(struct cpu_registers_s, pc) == 10 && PEANUT_GB_IS_LITTLE_ENDIAN)
        ? 1
        : -1];

/* A read the loop can't do in place. -1 leaves the instruction to the
 * step. Nothing below 0xFF00 brings the timers up to date when it's read.
 *
 * An I/O register used to leave it to the step every time, which hands the
 * cycles held back to the timers first, and a game that polls one in a loop
 * (the joypad, the screen's mode before every write to video memory) ran at
 * half speed for it. All but one of them read the same whenever they're
 * read between two of the things the slack waits for. The line number only
 * changes at the end of one. The divider and the screen's mode do move, and
 * are worked out here from the cycles held back, the way agb_sync would
 * leave them. The timer's counter is left to the step. */
static int32_t agb_rd_slow(struct gb_s *gb, uint32_t a) {
  if (a >= 0xFF00u) {
    struct atomicgbc_ctx *c = (struct atomicgbc_ctx *)gb->direct.priv;
    uint32_t d = (uint32_t)(c->slack0 - c->slack), p;
    a -= 0xFF00u;
    if (a - 0x10u < 0x30u) return (int32_t)agb_apu_read(gb, (uint16_t)(a + 0xFF00u));
    if (a == IO_TIMA) return -1;
    p = gb->hram_io[a];
    if (a == IO_DIV) {
      p = (p + ((gb->counter.div_count + d) >> 8)) & 0xFFu;
    } else if (a == IO_STAT && (gb->hram_io[IO_LCDC] & LCDC_ENABLE)) {
      d = (d >> gb->ds) + gb->counter.lcd_count;
      if ((p & STAT_MODE) == IO_STAT_MODE_OAM_SCAN &&
          d >= LCD_MODE2_OAM_SCAN_END)
        p |= IO_STAT_MODE_LCD_DRAW;
      if ((p & STAT_MODE) == IO_STAT_MODE_LCD_DRAW &&
          d >= LCD_MODE3_LCD_DRAW_END)
        p &= ~(uint32_t)STAT_MODE;
    }
    return (int32_t)p;
  }
  return (int32_t)__gb_read(gb, (uint16_t)a);
}

/* The same for a write. 1 leaves the instruction to the step. The joypad's
 * select lines, the sound chip, the scroll and window positions and the
 * palettes, and a Game Boy Color's bank registers, are written here: none of them is anything the slack waits for,
 * and a line is drawn when the slack runs out, so a write lands on the same
 * side of it as it would have. */
static int agb_wr_slow(struct gb_s *gb, uint32_t a, uint32_t v) {
  if (a >= 0xFF00u) {
    struct atomicgbc_ctx *c = (struct atomicgbc_ctx *)gb->direct.priv;
    uint32_t r = a - 0xFF00u;
    if (r && r - 0x10u >= 0x30u && r - IO_SCY >= 2u && r - IO_BGP >= 5u &&
        r - IO_BCPS >= 4u && r != IO_VBK &&
        /* Not the first time for a bank: see agb_bank. */
        (r != IO_SVBK || !gb->cgb || ((v & 6u) && !(c->live & BIT(v & 7u)))))
      return 1;
    c->quiet = 1;
    __gb_write(gb, a, (uint8_t)v);
    c->quiet = 0;
    return 0;
  }
  if (a - 0xA000u < 0x2000u && gb->mbc == 3) return 1;
  __gb_write(gb, a, (uint8_t)v);
  return 0;
}

/* The cycles left and the instructions done share a word, cycles on top:
 * the loop has few registers to itself, and one subtraction ends an
 * instruction. No slack is over 17 bits and no instruction is under four
 * cycles, so neither runs into the other. */
#define AGB_SN 15
/* The same opcode for each of the eight operations or registers. */
#define AGB_R8(x)                                                              \
  case (x):                                                                    \
  case (x) + 0x08:                                                             \
  case (x) + 0x10:                                                             \
  case (x) + 0x18:                                                             \
  case (x) + 0x20:                                                             \
  case (x) + 0x28:                                                             \
  case (x) + 0x30:                                                             \
  case (x) + 0x38
/* The end of an instruction L bytes long that took C cycles, and of one
 * that carries on at T. Not do/while: the continue is the loop's. */
#define AGB_NEXT(L, C)                                                         \
  {                                                                            \
    ip += (L);                                                                 \
    sn -= ((uint32_t)(C) << AGB_SN) - 1u;                                      \
    continue;                                                                  \
  }
#define AGB_JUMP(T, C)                                                         \
  {                                                                            \
    ip = AGB_BASE() + (T);                                                        \
    sn -= ((uint32_t)(C) << AGB_SN) - 1u;                                      \
    continue;                                                                  \
  }
/* Where address 0 would be in the cache, if the window went that far. */
#define AGB_BASE() (ilo - c->f_lo)
#define AGB_PC() ((uint32_t)(ip - AGB_BASE()) & 0xFFFFu)
/* What a miss finds in memory: see above. */
#define AGB_COMMIT()                                                           \
  (gb->cpu_reg.pc.reg = (uint16_t)(ip - AGB_BASE()),                           \
   c->slack = (int32_t)(sn >> AGB_SN),                                         \
   c->fn = sn & ((1u << AGB_SN) - 1u))
#define AGB_WIN()                                                              \
  (ilo = (uintptr_t)c->f_ptr, ilen = c->f_len > 2u ? c->f_len - 2u : 0u)
#define AGB_RD(dst, addr)                                                      \
  do {                                                                         \
    uint32_t a_ = (addr);                                                      \
    if (a_ - 0xC000u < 0x3E00u)                                                \
      (dst) = gb->w[(a_ >> 12) & 1u][a_ & 0xFFFu];                             \
    else if (a_ >= 0xFF80u)                                                    \
      (dst) = hram[a_ - 0xFF00u];                                              \
    else {                                                                     \
      int32_t r_;                                                              \
      AGB_COMMIT();                                                            \
      r_ = agb_rd_slow(gb, a_);                                                \
      if (r_ < 0) goto out;                                                    \
      (dst) = (uint32_t)r_;                                                    \
    }                                                                          \
  } while (0)
/* A write below 0x8000 can change the bank the window is in. */
#define AGB_WR(addr, val)                                                      \
  do {                                                                         \
    uint32_t a_ = (addr);                                                      \
    if (a_ - 0xC000u < 0x3E00u)                                                \
      gb->w[(a_ >> 12) & 1u][a_ & 0xFFFu] = (uint8_t)(val);                    \
    else if (a_ - 0xFF80u < 0x7Fu)                                             \
      hram[a_ - 0xFF00u] = (uint8_t)(val);                                     \
    else {                                                                     \
      uint32_t p_ = AGB_PC();                                                  \
      AGB_COMMIT();                                                            \
      if (agb_wr_slow(gb, a_, (val)) || c->fault) goto out;                    \
      AGB_WIN();                                                               \
      ip = AGB_BASE() + p_;                                                       \
    }                                                                          \
  } while (0)
/* NZ, Z, NC, C. */
#define AGB_CC(k) ((((uint32_t)R[AGB_RF] >> ((k) & 2u ? 4 : 7)) ^ ~(k)) & 1u)
/* INC r and, at the next opcode, DEC r. */
#define AGB_INC(o, r)                                                          \
  case (o):                                                                    \
    v = (R[r] + 1u) & 0xFFu;                                                   \
    R[r] = (uint8_t)v;                                                         \
    R[AGB_RF] = (uint8_t)((R[AGB_RF] & AGB_FC) | (v & 0xFu ? 0u : AGB_FH) |    \
                          (v ? 0u : AGB_FZ));                                  \
    AGB_NEXT(1, 4)                                                             \
  case (o) + 1:                                                                \
    v = (R[r] - 1u) & 0xFFu;                                                   \
    R[r] = (uint8_t)v;                                                         \
    R[AGB_RF] = (uint8_t)((R[AGB_RF] & AGB_FC) | AGB_FN |                      \
                          ((v & 0xFu) == 0xFu ? AGB_FH : 0u) |                 \
                          (v ? 0u : AGB_FZ));                                  \
    AGB_NEXT(1, 4)
#define AGB_LD(o, d)                                                           \
  case (o) + 0: R[d] = R[AGB_RB]; AGB_NEXT(1, 4)                               \
  case (o) + 1: R[d] = R[AGB_RC]; AGB_NEXT(1, 4)                               \
  case (o) + 2: R[d] = R[AGB_RD_]; AGB_NEXT(1, 4)                              \
  case (o) + 3: R[d] = R[AGB_RE]; AGB_NEXT(1, 4)                               \
  case (o) + 4: R[d] = R[AGB_RH]; AGB_NEXT(1, 4)                               \
  case (o) + 5: R[d] = R[AGB_RL]; AGB_NEXT(1, 4)                               \
  case (o) + 7: R[d] = R[AGB_RA]; AGB_NEXT(1, 4)

static void agb_fast(struct gb_s *gb, struct atomicgbc_ctx *c) {
  /* The most cycles each opcode can take. */
  static const uint8_t cmax[0x100] = {
      4,  12, 8,  8,  4,  4,  8,  4,  20, 8,  8,  8, 4,  4,  8, 4,
      4,  12, 8,  8,  4,  4,  8,  4,  12, 8,  8,  8, 4,  4,  8, 4,
      12, 12, 8,  8,  4,  4,  8,  4,  12, 8,  8,  8, 4,  4,  8, 4,
      12, 12, 8,  8,  12, 12, 12, 4,  12, 8,  8,  8, 4,  4,  8, 4,
      4,  4,  4,  4,  4,  4,  8,  4,  4,  4,  4,  4, 4,  4,  8, 4,
      4,  4,  4,  4,  4,  4,  8,  4,  4,  4,  4,  4, 4,  4,  8, 4,
      4,  4,  4,  4,  4,  4,  8,  4,  4,  4,  4,  4, 4,  4,  8, 4,
      8,  8,  8,  8,  8,  8,  4,  8,  4,  4,  4,  4, 4,  4,  8, 4,
      4,  4,  4,  4,  4,  4,  8,  4,  4,  4,  4,  4, 4,  4,  8, 4,
      4,  4,  4,  4,  4,  4,  8,  4,  4,  4,  4,  4, 4,  4,  8, 4,
      4,  4,  4,  4,  4,  4,  8,  4,  4,  4,  4,  4, 4,  4,  8, 4,
      4,  4,  4,  4,  4,  4,  8,  4,  4,  4,  4,  4, 4,  4,  8, 4,
      20, 12, 16, 16, 24, 16, 8,  16, 20, 16, 16, 16, 24, 24, 8, 16,
      20, 12, 16, 0,  24, 16, 8,  16, 20, 16, 16, 0,  24, 0,  8, 16,
      12, 12, 8,  0,  0,  16, 8,  16, 16, 4,  16, 0,  0,  0,  8, 16,
      12, 12, 8,  4,  0,  16, 8,  16, 12, 8,  16, 4,  0,  0,  8, 16};
  /* B C D E H L (HL) A to where each is in the registers. */
  static const uint8_t rm[8] = {AGB_RB, AGB_RC, AGB_RD_, AGB_RE,
                                AGB_RH, AGB_RL, 0,       AGB_RA};
  /* F A C B E D L H, and BC DE HL SP. */
  uint8_t *const R = (uint8_t *)&gb->cpu_reg;
  uint16_t *const W = &gb->cpu_reg.bc.reg;
  uint8_t *const hram = gb->hram_io;
  /* The program counter as an address in the cache: ilo is the window's
   * first byte and ilen its length less two. */
  uintptr_t ip, ilo;
  uint32_t ilen, sn;

  if (gb->gb_halt ||
      (gb->gb_ime && (hram[IO_IF] & hram[IO_IE] & ANY_INTR)))
    return;
  if (!c->slack0) agb_slack(gb, c);
  if ((uint32_t)c->slack >> 17) return;
  sn = (uint32_t)c->slack << AGB_SN;
  AGB_WIN();
  ip = AGB_BASE() + gb->cpu_reg.pc.reg;

  for (;;) {
    uint32_t op, a, v, t, k, x;
    t = (uint32_t)(ip - ilo);
    if (t >= ilen) {
      /* In the window but too near its end, or in another page. */
      uint32_t off;
      a = AGB_PC();
      if (t < c->f_len) goto out;
      if (!agb_page(c, a)) {
        if (agb_window(gb, c, a, &off) != 1) goto out;
        c->slowf++;
      }
      AGB_WIN();
      ip = AGB_BASE() + a;
      if ((uint32_t)(ip - ilo) >= ilen) goto out;
    }
#define ip8 ((const uint8_t *)ip)
#define AGB_NN() (ip8[1] | ((uint32_t)ip8[2] << 8))
    op = ip8[0];
    /* 24 is the longest instruction. Nearer the end than that, look. */
    if (sn < (25u << AGB_SN) && (sn >> AGB_SN) <= cmax[op]) goto out;

    switch (op) {
    case 0x00:
      AGB_NEXT(1, 4)

    case 0x01: case 0x11: case 0x21: case 0x31: /* LD rr, nn */
      W[op >> 4] = (uint16_t)AGB_NN();
      AGB_NEXT(3, 12)

    case 0x02: case 0x12: case 0x22: case 0x32: /* LD (BC/DE/HL+/HL-), A */
      k = op >> 4;
      a = W[k < 2u ? k : 2u];
      AGB_WR(a, R[AGB_RA]);
      if (k == 2u) W[2] = (uint16_t)(a + 1u);
      if (k == 3u) W[2] = (uint16_t)(a - 1u);
      AGB_NEXT(1, 8)

    case 0x0A: case 0x1A: case 0x2A: case 0x3A: /* LD A, (BC/DE/HL+/HL-) */
      k = op >> 4;
      a = W[k < 2u ? k : 2u];
      AGB_RD(v, a);
      R[AGB_RA] = (uint8_t)v;
      if (k == 2u) W[2] = (uint16_t)(a + 1u);
      if (k == 3u) W[2] = (uint16_t)(a - 1u);
      AGB_NEXT(1, 8)

    case 0x03: case 0x13: case 0x23: case 0x33: /* INC rr */
      W[op >> 4]++;
      AGB_NEXT(1, 8)

    case 0x0B: case 0x1B: case 0x2B: case 0x3B: /* DEC rr */
      W[op >> 4]--;
      AGB_NEXT(1, 8)

    case 0x09: case 0x19: case 0x29: case 0x39: /* ADD HL, rr */
      x = W[2];
      v = W[op >> 4];
      t = x + v;
      R[AGB_RF] = (uint8_t)((R[AGB_RF] & AGB_FZ) |
                            (((t ^ x ^ v) >> 7) & AGB_FH) |
                            ((t >> 12) & AGB_FC));
      W[2] = (uint16_t)t;
      AGB_NEXT(1, 8)

    AGB_INC(0x04, AGB_RB)
    AGB_INC(0x0C, AGB_RC)
    AGB_INC(0x14, AGB_RD_)
    AGB_INC(0x1C, AGB_RE)
    AGB_INC(0x24, AGB_RH)
    AGB_INC(0x2C, AGB_RL)
    AGB_INC(0x3C, AGB_RA)

    case 0x34: /* INC (HL) */
      a = W[2];
      AGB_RD(v, a);
      v = (v + 1u) & 0xFFu;
      x = (R[AGB_RF] & AGB_FC) | (v & 0xFu ? 0u : AGB_FH) | (v ? 0u : AGB_FZ);
      AGB_WR(a, v);
      R[AGB_RF] = (uint8_t)x;
      AGB_NEXT(1, 12)

    case 0x35: /* DEC (HL) */
      a = W[2];
      AGB_RD(v, a);
      v = (v - 1u) & 0xFFu;
      x = (R[AGB_RF] & AGB_FC) | AGB_FN | ((v & 0xFu) == 0xFu ? AGB_FH : 0u) |
          (v ? 0u : AGB_FZ);
      AGB_WR(a, v);
      R[AGB_RF] = (uint8_t)x;
      AGB_NEXT(1, 12)

    case 0x06: R[AGB_RB] = ip8[1]; AGB_NEXT(2, 8) /* LD r, n */
    case 0x0E: R[AGB_RC] = ip8[1]; AGB_NEXT(2, 8)
    case 0x16: R[AGB_RD_] = ip8[1]; AGB_NEXT(2, 8)
    case 0x1E: R[AGB_RE] = ip8[1]; AGB_NEXT(2, 8)
    case 0x26: R[AGB_RH] = ip8[1]; AGB_NEXT(2, 8)
    case 0x2E: R[AGB_RL] = ip8[1]; AGB_NEXT(2, 8)
    case 0x3E: R[AGB_RA] = ip8[1]; AGB_NEXT(2, 8)

    case 0x36: /* LD (HL), n */
      a = W[2];
      v = ip8[1];
      AGB_WR(a, v);
      AGB_NEXT(2, 12)

    case 0x07: /* RLCA */
      v = R[AGB_RA];
      v = ((v << 1) | (v >> 7)) & 0xFFu;
      R[AGB_RA] = (uint8_t)v;
      R[AGB_RF] = (uint8_t)((v & 1u) << 4);
      AGB_NEXT(1, 4)

    case 0x0F: /* RRCA */
      v = R[AGB_RA];
      R[AGB_RF] = (uint8_t)((v & 1u) << 4);
      R[AGB_RA] = (uint8_t)((v >> 1) | (v << 7));
      AGB_NEXT(1, 4)

    case 0x17: /* RLA */
      v = R[AGB_RA];
      R[AGB_RA] = (uint8_t)((v << 1) | ((R[AGB_RF] >> 4) & 1u));
      R[AGB_RF] = (uint8_t)((v >> 3) & AGB_FC);
      AGB_NEXT(1, 4)

    case 0x1F: /* RRA */
      v = R[AGB_RA];
      R[AGB_RA] = (uint8_t)((v >> 1) | ((R[AGB_RF] & AGB_FC) << 3));
      R[AGB_RF] = (uint8_t)((v & 1u) << 4);
      AGB_NEXT(1, 4)

    case 0x20: case 0x28: case 0x30: case 0x38: /* JR cc, e */
      k = (op >> 3) & 3u;
      if (!AGB_CC(k)) AGB_NEXT(2, 8)
      /* Fallthrough */
    case 0x18: /* JR e */
      ip += 2u + (uintptr_t)(intptr_t)(int8_t)ip8[1];
      AGB_NEXT(0, 12)

    case 0x2F: /* CPL */
      R[AGB_RA] = (uint8_t)~R[AGB_RA];
      R[AGB_RF] |= AGB_FN | AGB_FH;
      AGB_NEXT(1, 4)

    case 0x37: /* SCF */
      R[AGB_RF] = (uint8_t)((R[AGB_RF] & AGB_FZ) | AGB_FC);
      AGB_NEXT(1, 4)

    case 0x3F: /* CCF */
      R[AGB_RF] = (uint8_t)((R[AGB_RF] & (AGB_FZ | AGB_FC)) ^ AGB_FC);
      AGB_NEXT(1, 4)

    /* LD r, r' and LD r, (HL) */
    AGB_LD(0x40, AGB_RB)
    AGB_LD(0x48, AGB_RC)
    AGB_LD(0x50, AGB_RD_)
    AGB_LD(0x58, AGB_RE)
    AGB_LD(0x60, AGB_RH)
    AGB_LD(0x68, AGB_RL)
    AGB_LD(0x78, AGB_RA)
    case 0x46: case 0x4E: case 0x56: case 0x5E: /* LD r, (HL) */
    case 0x66: case 0x6E: case 0x7E:
      a = W[2];
      AGB_RD(v, a);
      R[rm[(op >> 3) & 7u]] = (uint8_t)v;
      AGB_NEXT(1, 8)

    case 0x70: case 0x71: case 0x72: case 0x73: /* LD (HL), r */
    case 0x74: case 0x75: case 0x77:
      a = W[2];
      AGB_WR(a, R[rm[op & 7u]]);
      AGB_NEXT(1, 8)

    /* ADD ADC SUB SBC AND XOR OR CP, with a register, (HL) or a byte. The
     * instruction is counted first: nothing after this reads or writes. */
    AGB_R8(0x80): v = R[AGB_RB]; goto alu_r;
    AGB_R8(0x81): v = R[AGB_RC]; goto alu_r;
    AGB_R8(0x82): v = R[AGB_RD_]; goto alu_r;
    AGB_R8(0x83): v = R[AGB_RE]; goto alu_r;
    AGB_R8(0x84): v = R[AGB_RH]; goto alu_r;
    AGB_R8(0x85): v = R[AGB_RL]; goto alu_r;
    AGB_R8(0x87): v = R[AGB_RA];
    alu_r:
      ip += 1u;
      sn -= (4u << AGB_SN) - 1u;
      goto alu;
    AGB_R8(0x86):
      a = W[2];
      AGB_RD(v, a);
      ip += 1u;
      sn -= (8u << AGB_SN) - 1u;
      goto alu;
    AGB_R8(0xC6):
      v = ip8[1];
      ip += 2u;
      sn -= (8u << AGB_SN) - 1u;
    alu:
      x = R[AGB_RA];
      switch ((op >> 3) & 7u) {
      case 0: /* ADD */
        t = x + v;
        goto alu_add;
      case 1: /* ADC */
        t = x + v + (((uint32_t)R[AGB_RF] >> 4) & 1u);
      alu_add:
        R[AGB_RA] = (uint8_t)t;
        R[AGB_RF] = (uint8_t)((((x ^ v ^ t) & 0x10u) << 1) |
                              ((t >> 4) & AGB_FC) | (t & 0xFFu ? 0u : AGB_FZ));
        continue;
      case 2: /* SUB */
        t = x - v;
        R[AGB_RA] = (uint8_t)t;
        goto alu_sub;
      case 3: /* SBC */
        t = x - v - (((uint32_t)R[AGB_RF] >> 4) & 1u);
        R[AGB_RA] = (uint8_t)t;
        goto alu_sub;
      case 7: /* CP */
        t = x - v;
      alu_sub:
        R[AGB_RF] = (uint8_t)(AGB_FN | (((x ^ v ^ t) & 0x10u) << 1) |
                              ((t >> 4) & AGB_FC) | (t & 0xFFu ? 0u : AGB_FZ));
        continue;
      case 4: /* AND */
        x &= v;
        R[AGB_RA] = (uint8_t)x;
        R[AGB_RF] = (uint8_t)(AGB_FH | (x ? 0u : AGB_FZ));
        continue;
      case 5: /* XOR */
        x ^= v;
        break;
      default: /* OR */
        x |= v;
        break;
      }
      R[AGB_RA] = (uint8_t)x;
      R[AGB_RF] = (uint8_t)(x ? 0u : AGB_FZ);
      continue;

    case 0xC0: case 0xC8: case 0xD0: case 0xD8: /* RET cc */
      k = (op >> 3) & 3u;
      if (!AGB_CC(k)) AGB_NEXT(1, 8)
      /* Fallthrough */
    case 0xC9: /* RET */
      a = W[3];
      AGB_RD(v, a);
      AGB_RD(t, (a + 1u) & 0xFFFFu);
      W[3] = (uint16_t)(a + 2u);
      if (op != 0xC9) sn -= 4u << AGB_SN; /* 20 for RET cc */
      AGB_JUMP(v | (t << 8), 16)

    case 0xC1: case 0xD1: case 0xE1: case 0xF1: /* POP rr */
      a = W[3];
      AGB_RD(v, a);
      AGB_RD(t, (a + 1u) & 0xFFFFu);
      W[3] = (uint16_t)(a + 2u);
      if (op == 0xF1) {
        R[AGB_RF] = (uint8_t)(v & 0xF0u);
        R[AGB_RA] = (uint8_t)t;
      } else {
        W[(op >> 4) & 3u] = (uint16_t)(v | (t << 8));
      }
      AGB_NEXT(1, 12)

    case 0xC2: case 0xCA: case 0xD2: case 0xDA: /* JP cc, nn */
      k = (op >> 3) & 3u;
      if (!AGB_CC(k)) AGB_NEXT(3, 12)
      /* Fallthrough */
    case 0xC3: /* JP nn */
      AGB_JUMP(AGB_NN(), 16)

    case 0xC4: case 0xCC: case 0xD4: case 0xDC: /* CALL cc, nn */
      k = (op >> 3) & 3u;
      if (!AGB_CC(k)) AGB_NEXT(3, 12)
      /* Fallthrough */
    case 0xCD: /* CALL nn */
      v = AGB_PC() + 3u;
      t = AGB_NN();
      goto push;

    AGB_R8(0xC7): /* RST */
      v = AGB_PC() + 1u;
      t = op & 0x38u;
      goto push;

    case 0xC5: case 0xD5: case 0xE5: /* PUSH rr */
      v = W[(op >> 4) & 3u];
      t = AGB_PC() + 1u;
      goto push;

    case 0xF5: /* PUSH AF */
      v = ((uint32_t)R[AGB_RA] << 8) | (R[AGB_RF] & 0xF0u);
      t = AGB_PC() + 1u;
    push:
      /* v goes on the stack and t is where to carry on. */
      a = W[3];
      AGB_WR((a - 1u) & 0xFFFFu, v >> 8);
      AGB_WR((a - 2u) & 0xFFFFu, v);
      W[3] = (uint16_t)(a - 2u);
      /* A call is 24, a push or a restart 16: a call's low three bits are
       * 100 or 101, and the others' are 101 only for a push. */
      if ((op & 6u) == 4u && (op & 0xCFu) != 0xC5u) sn -= 8u << AGB_SN;
      AGB_JUMP(t, 16)

    case 0xCB: {
      uint32_t o2 = ip8[1], b = (o2 >> 3) & 7u;
      k = o2 & 7u;
      a = W[2];
      if (k == 6u)
        AGB_RD(v, a);
      else
        v = R[rm[k]];
      x = R[AGB_RF];
      if (o2 < 0x40u) {
        switch (b) {
        case 0: /* RLC */
          t = v >> 7;
          v = (v << 1) | t;
          break;
        case 1: /* RRC */
          t = v & 1u;
          v = (v >> 1) | (v << 7);
          break;
        case 2: /* RL */
          t = v >> 7;
          v = (v << 1) | ((x >> 4) & 1u);
          break;
        case 3: /* RR */
          t = v & 1u;
          v = (v >> 1) | ((x & AGB_FC) << 3);
          break;
        case 4: /* SLA */
          t = v >> 7;
          v <<= 1;
          break;
        case 5: /* SRA */
          t = v & 1u;
          v = (v >> 1) | (v & 0x80u);
          break;
        case 6: /* SWAP */
          t = 0;
          v = (v >> 4) | (v << 4);
          break;
        default: /* SRL */
          t = v & 1u;
          v >>= 1;
          break;
        }
        v &= 0xFFu;
        x = (t << 4) | (v ? 0u : AGB_FZ);
      } else if (o2 < 0x80u) { /* BIT */
        R[AGB_RF] = (uint8_t)((x & AGB_FC) | AGB_FH |
                              ((v >> b) & 1u ? 0u : AGB_FZ));
        if (k == 6u) AGB_NEXT(2, 12)
        AGB_NEXT(2, 8)
      } else if (o2 < 0xC0u) { /* RES */
        v &= ~(1u << b);
      } else { /* SET */
        v |= 1u << b;
      }
      if (k == 6u) {
        AGB_WR(a, v);
        R[AGB_RF] = (uint8_t)x;
        AGB_NEXT(2, 16)
      }
      R[rm[k]] = (uint8_t)v;
      R[AGB_RF] = (uint8_t)x;
      AGB_NEXT(2, 8)
    }

    case 0xE0: /* LD (FF00+n), A */
      AGB_WR(0xFF00u | ip8[1], R[AGB_RA]);
      AGB_NEXT(2, 12)

    case 0xE2: /* LD (FF00+C), A */
      AGB_WR(0xFF00u | R[AGB_RC], R[AGB_RA]);
      AGB_NEXT(1, 8)

    case 0xEA: /* LD (nn), A */
      a = AGB_NN();
      AGB_WR(a, R[AGB_RA]);
      AGB_NEXT(3, 16)

    case 0xF0: /* LD A, (FF00+n) */
      AGB_RD(v, 0xFF00u | ip8[1]);
      R[AGB_RA] = (uint8_t)v;
      AGB_NEXT(2, 12)

    case 0xF2: /* LD A, (FF00+C) */
      AGB_RD(v, 0xFF00u | R[AGB_RC]);
      R[AGB_RA] = (uint8_t)v;
      AGB_NEXT(1, 8)

    case 0xFA: /* LD A, (nn) */
      a = AGB_NN();
      AGB_RD(v, a);
      R[AGB_RA] = (uint8_t)v;
      AGB_NEXT(3, 16)

    case 0xE9: /* JP HL */
      AGB_JUMP(W[2], 4)

    case 0xF9: /* LD SP, HL */
      W[3] = W[2];
      AGB_NEXT(1, 8)

    case 0xE8: /* ADD SP, e */
    case 0xF8: /* LD HL, SP+e */
      x = W[3];
      t = ip8[1];
      R[AGB_RF] = (uint8_t)(((x & 0xFu) + (t & 0xFu) > 0xFu ? AGB_FH : 0u) |
                            ((x & 0xFFu) + t > 0xFFu ? AGB_FC : 0u));
      x += (uint32_t)(int32_t)(int8_t)t;
      if (op == 0xE8) {
        W[3] = (uint16_t)x;
        AGB_NEXT(2, 16)
      }
      W[2] = (uint16_t)x;
      AGB_NEXT(2, 12)

    default:
      goto out;
    }
  }

out:
  gb->cpu_reg.pc.reg = (uint16_t)(ip - AGB_BASE());
  c->slack = (int32_t)(sn >> AGB_SN);
  c->insns += sn & ((1u << AGB_SN) - 1u);
  c->fn = 0;
#undef ip8
}

/*
 * The step loop. The setjmp is here, once per call, and the buffer lives in
 * op_run's frame. Nothing local is read after the jump comes back (everything
 * that survives is in the context), which is what keeps the register
 * restore of setjmp from mattering.
 */
static int agb_loop(struct gb_s *gb, struct atomicgbc_ctx *c, agb_jb jb,
                    uint32_t max_i, uint32_t max_c) {
  if (AGB_SETJMP(jb)) {
    /* The instruction that was cut short had fetched its opcode. */
    c->hits++;
    c->insns += c->fn;
    c->fn = 0;
    agb_rollback(gb, c);
    return c->fault;
  }
  c->jb = jb;
  c->fn = 0;
  for (;;) {
    /* 16 bytes of an HBlank DMA are due. The instruction they came after is
     * over, so a miss in here has nothing to put back, and the next call
     * starts with them again. */
    if (gb->hd_pend) {
      c->sn_full = 2;
      __gb_hblank_dma(gb);
      if (c->fault) return c->fault;
    }
    c->halt_iters = 0;
    c->halt_stalled = 0;
    /* As many instructions as the fast loop will take, then one in the
     * step: the one it left, with whatever was due. A stall is the clocks
     * an HBlank DMA took that nobody has counted yet. The step counts them
     * with its instruction. Running on first counted them some instructions
     * late, and a line that ended in between lasted too long. */
    c->sn_full = 2;
    if (!gb->stall) agb_fast(gb, c);
    if (c->fault) return c->fault;
    agb_snapshot(gb, c);
    __gb_step_cpu(gb);
    c->insns++;

    if (c->fault) return c->fault;
    /* Halted with nothing pending: finish the HALT, no interrupt entry. */
    if (gb->gb_halt && (gb->hram_io[IO_IF] & gb->hram_io[IO_IE]) == 0)
      gb->gb_halt = false;
    if (c->halt_stalled) c->halt_stalls++;
    if (gb->gb_frame) {
      c->frames++;
      return ST_FRAME;
    }
    if (c->halt_stalled) return ST_HALT_STALL;
    if ((max_i && c->insns >= max_i) ||
        (max_c && c->cycles + (uint32_t)(c->slack0 - c->slack) >= max_c))
      return ST_BUDGET;
  }
}

static int op_run(int32_t *t, struct geom *g) {
  struct gb_s *gb = g->gb;
  struct atomicgbc_ctx *c = g->c;
  uint32_t max_i = W(T_MAX_INSNS), max_c = W(T_MAX_CYCLES);
  uint32_t hb = W(T_HALT_BUDGET), ns = W(T_AUD_WANT);
  agb_jb jb;
  int rc;

  if (c->magic != CTX_MAGIC || !(c->flags & ST_F_INIT)) return ERR_NOT_INIT;
  if (c->flags & ST_F_POISONED) return ERR_POISONED;
  if (max_i == 0 && max_c == 0) return ERR_BUDGET;
  c->halt_budget = hb ? hb : ATOMICGBC_HALT_DEFAULT;
  c->insns = 0;
  c->fault = 0;
  c->lim_i = max_i ? max_i : ~0u;
  c->lim_c = max_c ? max_c : ~0u;
  /* Cycles held back are the last call's: hand them over, so that they
   * aren't counted here and the next lot is worked out inside this call's
   * limits. */
  agb_sync(gb, c);
  c->cycles = 0;
  agb_unwin(c, 0);
  c->slowf = 0;
  t[T_AUD_N] = 0;
  if (ns < AUD_SAMPLES) ns = AUD_SAMPLES;
  if (ns > AUD_MAX) ns = AUD_MAX;
  /* Bits 4 and 5: frames to run before the one this call is for. A call
   * that comes back from a miss carries on with the run it was in. */
  if (!c->b_on) {
    c->b_on = 1;
    c->b_left = (uint8_t)((W(T_FLAGS) >> 4) & 3u);
    c->b_aud = 0;
  }

  for (;;) {
    /* Only the last frame of a run is ever drawn, and not with bit 2 set.
     * Without the line callback Peanut-GB draws nothing, and drawing is two
     * thirds of a frame's work. */
    uint32_t dark = c->b_left || (W(T_FLAGS) & 4u);
    /* What is waited for depends on whether lines are drawn. */
    agb_sync(gb, c);
    gb->display.lcd_draw_line = dark ? 0 : cb_lcd_line;
    gb->gb_frame = false;
    rc = agb_loop(gb, c, jb, max_i, max_c);
    c->jb = 0;
    if (rc != ST_FRAME) break;
    /* Peanut-GB changed field at the end of the frame. An undrawn frame
     * changes it back, or drawing one frame in an even number would only
     * ever show the same half of the lines. */
    if (dark && (W(T_FLAGS) & 2u))
      gb->display.interlace_count = !gb->display.interlace_count;
    /* The frame's sound, if the caller gave somewhere to put it. Each
     * frame of a run gets an even share of what's left of the buffer, in
     * whole frames' worth. More than one frame's worth is that many
     * samples of the chip running at a half or a third of the rate, each
     * one written two or three times: the same length of sound for the
     * work of a plain frame. */
    if (W(T_AUD) && c->b_aud < ns &&
        span_ok(W(T_AUD), W(T_AUD_CAP), ns * 2u, 2)) {
      uint32_t dup = (ns - c->b_aud) / ((c->b_left + 1u) * AUD_SAMPLES);
      if (!dup) dup = 1;
      if (c->b_aud + dup * AUD_SAMPLES <= ns) {
        agb_apu_render(gb, &c->apu,
                       (int16_t *)(uintptr_t)W(T_AUD) + c->b_aud, AUD_SAMPLES,
                       dup);
        c->b_aud = (uint16_t)(c->b_aud + dup * AUD_SAMPLES);
      }
    } else if (AIO(gb, 0xFF26u) & 0x80u) {
      /* No sound wanted. The notes still have to end: a game can wait for
       * NR52 to say so. 512 Hz is 8.6 steps a frame. */
      uint32_t k = 8u + (c->frames & 1u);
      while (k--) agb_apu_seq(gb, &c->apu);
    }
    if (!c->b_left) break;
    c->b_left--;
  }
  /* Nothing is held back between calls: what the caller can see, and what
   * a state is saved from, is what Peanut-GB itself would have. */
  agb_sync(gb, c);
  /* The opcodes agb_fetch read without rom_fetch: every instruction has
   * one, and slowf of them went the long way. */
  c->hits += c->insns - c->slowf;
  /* Only a miss leaves a run open. */
  if (rc != ERR_ROM_MISS && rc != ERR_RAM_MISS) c->b_on = 0;
  if (rc == ST_FRAME) t[T_AUD_N] = (int32_t)c->b_aud;

  if (rc < 0) {
    /* A miss is not a fault: the state is the one before the instruction. */
    if (rc != ERR_ROM_MISS && rc != ERR_RAM_MISS) c->flags |= ST_F_POISONED;
    put_error(t, c);
  }
  t[T_INSNS] = (int32_t)c->insns;
  t[T_CYCLES] = (int32_t)(c->cycles + (uint32_t)(c->slack0 - c->slack));
  t[T_FRAMES] = (int32_t)c->frames;
  t[T_HALT_STALLS] = (int32_t)c->halt_stalls;
  t[T_PC] = (int32_t)gb->cpu_reg.pc.reg;
  t[T_CGB] = gb->cgb | (gb->ds << 1);
  put_save(t, c);
  return rc;
}

static int op_rom_loaded(int32_t *t, struct geom *g);

/*
 * The page the last PLAY missed is still where the caller read it to, with the
 * other half of its sector. It goes into its slot here, and that is
 * ROM_LOADED: copying it there in JavaScript took longer than reading it from
 * the card. Then the other half goes in, as if it was last used half as long
 * ago as the page that makes room for it.
 */
AGB_SMALL_NI static int rom_fill(int32_t *t, struct geom *g) {
  struct atomicgbc_ctx *c = g->c;
  const uint8_t *p = (const uint8_t *)(uintptr_t)W(T_FILL);
  uint32_t page = c->pend_page, s = c->pend_slot, age;
  int rc;
  t[T_FILL] = 0;
  if (!c->pend || s >= c->slots) return ERR_NO_FILL;
  memcpy(slot_ptr(c, s), p + ((page & 1u) << PAGE_SHIFT), PAGE_SIZE);
  rc = op_rom_loaded(t, g);
  page ^= 1u;
  if (rc >= 0 && page < c->npages && slot_of(c, page) == SLOT_NONE) {
    s = rom_victim(c, &age);
    memcpy(slot_ptr(c, s), p + ((page & 1u) << PAGE_SHIFT), PAGE_SIZE);
    map_put(c, s, page);
    c->stamps[s] = c->clock - age / 2u;
  }
  return rc;
}

/*
 * One batch of PLAY's input. The table holds the wheels and the buttons as
 * the caller's handlers leave them, and this is what GAME.ts did with them
 * in JavaScript for every frame: a wheel click is a press of its direction
 * for T_IN_HOLD frames, clicks that come in while one is down wait their
 * turn with a frame released between them, and a button is down for the
 * frames it was given and for as long as it's held. n is the frames the
 * batch runs, which all see the same joypad.
 */
static uint32_t play_joy(int32_t *t, int32_t n) {
  uint32_t j = 255u, k;
  int32_t hf = t[T_IN_HOLD], d, w;
  for (k = 0; k < 4; k += 2) {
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
  for (k = 0; k < 4; k++) {
    d = t[T_IN_BTN + k];
    if (d > 0 || ((W(T_IN_HELD) >> k) & 1u)) {
      t[T_IN_BTN + k] = d > n ? d - n : 0;
      j &= ~(1u << k);
    }
  }
  return j;
}

/*
 * PLAY: the frames that are due, by this CPU's own clock. It is RUN with the
 * caller's half of the frame loop done here, because that half cost more
 * than the frames did: about 9 ms of JavaScript a call on a real device
 * (every step of its interpreter is 0.1 ms) against 3.5 ms for a frame.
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
 * A game that reads a lot of ROM off the card can be held up for longer than
 * that queue lasts. The caller says when it found the queue empty in the
 * middle of a game (bit 4 of T_PLAY), and each time, up to three times, 546
 * samples are added to all of the figures above but the 150: 33 ms more
 * sound waiting, and that much later heard, only in a game that needs it.
 * Bits 5 and 6 of T_PLAY say how many times that is, for the caller's
 * silence after the next gap.
 */
static int op_play(int32_t *t, struct geom *g) {
  struct gb_s *gb = g->gb;
  struct atomicgbc_ctx *c = g->c;
  uint32_t f = W(T_PLAY), pm = f & 3u, now, n, q, d;
  int32_t late;
  int rc;

  if (c->magic != CTX_MAGIC || !(c->flags & ST_F_INIT)) return ERR_NOT_INIT;
  if (c->flags & ST_F_POISONED) return ERR_POISONED;
  if (pm > 2u) pm = 2u;
  if (W(T_FILL)) {
    rc = rom_fill(t, g);
    if (rc < 0) return rc;
  }
  if (c->p_mid && c->b_on) {
    /* Back from a miss. What the batch has cost so far isn't its own. */
    c->p_mid = 2;
  } else {
    now = AGB_NOW();
    if ((f & 4u) || !c->p_on) {
      AGB_CLOCK_ON();
      now = AGB_NOW();
      c->p_on = 1;
      c->p_next = now;
      c->p_uc = c->p_dc = 0;
      c->p_skip = 255;
    }
    if (f & 8u) memset(c->lv, 0, sizeof c->lv);
    if ((f & 16u) && c->p_more < 3u) c->p_more++;
    t[T_PLAY] = (int32_t)(pm | ((uint32_t)c->p_more << 5));
    late = (int32_t)(now - c->p_next);
    if (late < 0) {
      if (late < -(int32_t)PLAY_WAIT) return ST_OK;
      do {
        now = AGB_NOW();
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
      if (q > 3500u + c->p_more * 546u)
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
    gb->direct.joypad = (uint8_t)q;
  }
  /* The batch is a RUN, and so is the rest of one after a miss. */
  n = c->p_n;
  t[T_FLAGS] = (int32_t)((W(T_FLAGS) & 3u) | (c->p_dark ? 4u : 0u) |
                         ((n - 1u) << 4));
  t[T_MAX_INSNS] = 0;
  t[T_MAX_CYCLES] = 561792;
  t[T_AUD] = c->p_bf ? t[T_AUD1 + c->p_bf - 1] : 0;
  t[T_AUD_CAP] = (int32_t)(c->p_bf * AUD_SAMPLES * 2u);
  t[T_AUD_WANT] = (int32_t)(c->p_bf * AUD_SAMPLES);
  rc = op_run(t, g);
  if (rc == ERR_ROM_MISS || rc == ERR_RAM_MISS) return rc;
  d = AGB_NOW() - c->p_t0;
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
    if (q < 500u + c->p_more * 546u) d -= PLAY_PERIOD >> 7;
    if (q > 1900u + c->p_more * 546u) d += PLAY_PERIOD >> 7;
  }
  c->p_next += n * d;
  t[T_DRAWN] = (int32_t)c->drawn;
  return rc;
}

AGB_SMALL static int op_reset(int32_t *t, struct geom *g) {
  struct gb_s *gb = g->gb;
  struct atomicgbc_ctx *c = g->c;
  int rc;
  if (c->magic != CTX_MAGIC || !(c->flags & ST_F_INIT)) return ERR_NOT_INIT;
  rc = rom_ensure(t, c, 0);
  if (rc) return rc;
  clear_ram(t, c->live);
  memset(gb->oam, 0, sizeof gb->oam);
  memset(gb->hram_io, 0, sizeof gb->hram_io);
  gb_reset(gb);
  c->slack0 = c->slack = 0;
  memset(&c->apu, 0, sizeof c->apu);
  c->fault = 0;
  c->fault_detail = 0;
  c->fault_addr = 0;
  c->flags = ST_F_INIT;
  c->frames = 0;
  c->b_on = 0;
  t[T_FRAMES] = 0;
  t[T_ERR_CODE] = 0;
  t[T_ERR_ADDR] = 0;
  return ST_OK;
}

AGB_SMALL static int op_rom_request(int32_t *t, struct geom *g) {
  struct atomicgbc_ctx *c = g->c;
  uint32_t page = W(T_WANT_PAGE);
  int rc;
  if (page >= c->npages) return ERR_ROM_RANGE;
  rc = rom_ensure(t, c, page);
  put_stats(t, c);
  return rc;
}

AGB_SMALL_NI static int op_rom_loaded(int32_t *t, struct geom *g) {
  struct atomicgbc_ctx *c = g->c;
  uint32_t page = W(T_WANT_PAGE), slot = W(T_SLOT);
  if (!c->pend || page != c->pend_page || slot != c->pend_slot ||
      slot >= c->slots || page >= c->npages)
    return ERR_NO_FILL;
  map_put(c, slot, page); /* data first (the caller did), then the tag */
  c->stamps[slot] = ++c->clock;
  c->pend = 0;
  put_stats(t, c);
  return ST_OK;
}

AGB_SMALL static int op_ram_loaded(int32_t *t, struct geom *g) {
  struct atomicgbc_ctx *c = g->c;
  uint32_t bank = W(T_RAM_WANT);
  if (c->magic != CTX_MAGIC) return ERR_NOT_INIT;
  if (!c->ram_paged) return ERR_NO_FILL;
  if (bank >= (c->ram_size >> 13)) return ERR_RAM_RANGE;
  if (bank != c->ram_bank) {
    if (c->dirty) return ERR_RAM_DIRTY;
    c->ram_bank = bank;
  }
  put_save(t, c);
  return ST_OK;
}

AGB_SMALL static int op_status(int32_t *t, struct geom *g) {
  struct gb_s *gb = g->gb;
  struct atomicgbc_ctx *c = g->c;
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
    put_stats(t, c);
  } else if (c->cache_magic == CACHE_MAGIC) {
    put_stats(t, c);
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
  static const uint8_t pin[15] = {T_STATE,    T_TAGS,     T_RAM,      T_MAP,
                                  T_WRAM,     T_WRAM + 1, T_WRAM + 2, T_WRAM + 3,
                                  T_WRAM + 4, T_WRAM + 5, T_WRAM + 6, T_WRAM + 7,
                                  T_AUD1,     T_AUD2,     T_AUD3};
  uint32_t i, k, a, sum = 0;
  for (i = 0; i < 15; i++) {
    a = W(pin[i]);
    if (!a || !(W(T_PIN) & BIT(i))) continue;
    for (k = 13; k; k--) sum = sum * 33u + *(const uint8_t *)(uintptr_t)(a - k);
  }
  if (W(T_PIN) & BIT(16)) {
    t[T_PIN] &= 0xFFFF;
    t[T_PIN_SUM] = (int32_t)sum;
  }
  if (W(T_PIN_SUM) == sum) return 0;
  t[T_MOVES]++;
  return 1;
}

/* The only public symbol. The linker script places it at offset 0. */
AGB_ENTRY_ATTR
int atomicgbc(int op, int table, int arg) {
  int32_t *t = (int32_t *)(uintptr_t)(uint32_t)table;
  struct geom g;
  unsigned needs;
  int rc;

  if (op < 0 || op > OP_LAST) return ERR_OP;
  if (table == 0 || (table & 3) != 0 || arg < ATOMICGBC_TABLE_WORDS)
    return ERR_TABLE;
  if (op == OP_QUERY) {
    t[T_ABI_OUT] = ATOMICGBC_ABI;
    t[T_STATE_SIZE] = (int32_t)sizeof(struct gb_s);
    t[T_CTX_SIZE] = (int32_t)sizeof(struct atomicgbc_ctx);
    t[T_TABLE_WORDS] = ATOMICGBC_TABLE_WORDS;
    t[T_MIN_SLOTS] = ATOMICGBC_MIN_SLOTS;
    return ST_OK;
  }
  if (t[T_ABI_IN] != ATOMICGBC_ABI) return ERR_ABI;
  if (W(T_PIN) && moved(t)) return ERR_MOVED;

  needs = (op == OP_INIT || op == OP_RUN || op == OP_PLAY || op == OP_RESET ||
           op == OP_CACHE_RESET || op == OP_ROM_REQUEST ||
           op == OP_ROM_LOADED)
              ? (NEED_ROM | NEED_LCD)
              : 0;
  if (op == OP_RAM_LOADED) needs = 0;
  rc = bind(t, &g, needs);
  if (rc) return rc;

  if (op == OP_CACHE_RESET) return op_cache_reset(t, &g);

  if (needs) {
    /* Everything below needs the cache CACHE_RESET set up, with the same shape. */
    if (g.c->cache_magic != CACHE_MAGIC)
      return (op == OP_INIT || op == OP_ROM_REQUEST || op == OP_ROM_LOADED)
                 ? ERR_NO_CACHE
                 : ERR_NOT_INIT;
    if (!same_geometry(&g)) return ERR_CHANGED;
    install(&g, t, needs);
  }
  switch (op) {
  case OP_INIT:
    return op_init(t, &g);
  case OP_RUN:
    return op_run(t, &g);
  case OP_PLAY:
    return op_play(t, &g);
  case OP_RESET:
    return op_reset(t, &g);
  case OP_ROM_REQUEST:
    return op_rom_request(t, &g);
  case OP_ROM_LOADED:
    return op_rom_loaded(t, &g);
  case OP_RAM_LOADED:
    return op_ram_loaded(t, &g);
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
