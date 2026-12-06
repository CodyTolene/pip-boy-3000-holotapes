/*
 * Copyright (c) 2026 Cody Tolene
 * Part of Pip-Boy 3000 Holotapes. Licensed under the PolyForm Noncommercial
 * License 1.0.0; see LICENSE in the repository root.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 *
 * Linker script for every native holotape image (see native.ts).
 *
 * One output section, .text, holds the code and then the read-only data. A
 * function the image has to start with goes in a section named .text.entry or
 * .text.<name>_entry; without one, the first function in the source is first.
 * Nothing writable is allowed: an image keeps no state of its own, so .data
 * and .bss must be empty. The base address comes from
 * --defsym=__image_base=<n>: the build links at two bases to prove the image
 * is position independent.
 */
SECTIONS
{
  . = __image_base;

  .text : ALIGN(4)
  {
    KEEP(*(.text.entry .text.*_entry))
    KEEP(*(.text))
    *(.text.*)
    *(.rodata .rodata.* .rodata1)
  }

  .data : { *(.data .data.* .sdata .sdata.*) }
  .bss : { *(.bss .bss.* COMMON .sbss .sbss.*) }

  /DISCARD/ : {
    *(.ARM.exidx*)
    *(.ARM.extab*)
    *(.comment)
    *(.note*)
    *(.eh_frame*)
  }
}

ASSERT(SIZEOF(.data) == 0, "the image must have no .data")
ASSERT(SIZEOF(.bss) == 0, "the image must have no .bss")
ASSERT(ALIGNOF(.text) <= 4, "image needs more than 4 byte alignment")
