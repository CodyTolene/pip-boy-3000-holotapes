(function (app: AtomicNESApp, p?: AtomicNESSceneParam): AtomicNESScene {
  // The one error screen. Everything that goes wrong ends up here with a
  // code, and the user picks between the library and leaving. It's its own
  // scene so these strings aren't in memory while a game runs.

  const f = p as AtomicNESFault;
  // Positive codes are the app's own, negative ones come from the native core
  // (the names are in TYPES.d.ts).
  const M: Record<string, string | undefined> = {
    1: 'ATOMICNES.BIN IS MISSING FROM THE SD CARD. REINSTALL THE HOLOTAPE.',
    2: "ATOMICNES.BIN DOESN'T MATCH THIS VERSION OF THE APP. REINSTALL THE HOLOTAPE SO BOTH ARE THE SAME VERSION.",
    3: "THERE ISN'T ENOUGH FREE MEMORY IN ONE PIECE FOR THE EMULATOR. RESTART THE PIP-BOY AND TRY AGAIN.",
    4: "I COULDN'T READ THE GAME FROM THE SD CARD.",
    5: 'THE SD CARD GAVE AN ERROR WHILE I WAS SAVING. YOUR LATEST PROGRESS MAY NOT BE SAVED.',
    6: 'THE SAVE FILE FOR THIS GAME IS THE WRONG SIZE, SO I LEFT IT ALONE. MOVE OR DELETE IT TO START A NEW SAVE.',
    7: "I COULDN'T OPEN THE GAME FILE ON THE SD CARD.",
    8: "PART OF THE APP DIDN'T LOAD. REINSTALL THE HOLOTAPE.",
    9: "THIS FIRMWARE CAN'T RUN NATIVE CODE OR SHARE ITS SCREEN BUFFER, SO THE EMULATOR CAN'T START.",
    10: "THE EMULATOR COULDN'T START.",
    11: "THE PIP-BOY'S INTERNAL FLASH HAS NO ROOM FOR THE EMULATOR, AND WITHOUT IT THERE ISN'T ENOUGH MEMORY TO RUN A GAME. REINSTALLING THE PIP-BOY'S FIRMWARE CLEARS THE FLASH.",
    '-1': "THE NATIVE CORE DIDN'T KNOW THAT OP.",
    '-2': 'THE NATIVE CORE REJECTED THE PARAMETER TABLE.',
    '-3': 'THE NATIVE CORE EXPECTS A DIFFERENT ABI. REINSTALL THE HOLOTAPE.',
    '-4': 'THE EMULATOR STATE BUFFER WAS REJECTED.',
    '-5': 'THE EMULATOR CONTEXT BUFFER WAS REJECTED.',
    '-6': 'THE ROM CACHE BUFFERS WERE REJECTED.',
    '-7': 'THE CARTRIDGE RAM BUFFER WAS REJECTED.',
    '-8': 'THE SCREEN BUFFER WAS REJECTED.',
    '-9': "THE EMULATOR WASN'T STARTED BEFORE IT WAS USED.",
    '-10': 'THE EMULATOR STOPPED AFTER AN EARLIER FAULT.',
    '-12': 'TWO EMULATOR BUFFERS OVERLAP.',
    '-13': 'THE ROM CACHE CHANGED WHILE THE GAME WAS RUNNING.',
    '-15': "THE NATIVE CORE WASN'T WAITING FOR THE DATA IT WAS GIVEN.",
    '-16': 'THE ROM CACHE IS TOO SMALL FOR THIS GAME.',
    '-18': "THE ROM CACHE WASN'T SET UP BEFORE IT WAS USED.",
    '-21': 'THIS GAME IS FOR PAL CONSOLES ONLY, WHICH RUN AT ANOTHER SPEED.',
    '-22': "THIS CARTRIDGE BOARD (MAPPER) ISN'T SUPPORTED.",
    '-23':
      "THIS FILE HAS A TRAINER, WHICH IS EXTRA CODE, AND THAT ISN'T SUPPORTED.",
    '-24':
      'THE FILE IS SHORTER THAN ITS HEADER SAYS, OR BIGGER THAN I CAN RUN.',
    '-25': 'THIS GAME IS FOR AN ARCADE MACHINE OR ANOTHER CONSOLE.',
    '-26': "THERE ISN'T ENOUGH MEMORY FOR THIS CARTRIDGE'S RAM.",
    '-30': "A ROM PAGE WAS MISSING AND COULDN'T BE LOADED.",
    '-31': 'THE GAME READ PAST THE END OF ITS ROM.',
    '-33': "THE GAME STOPPED THE CONSOLE'S CPU. THE FILE MAY BE DAMAGED.",
  };
  // Message wrapped once for the screen.
  const L = h
    .setFontMonofonto18()
    .wrapString(M[f.c] || 'SOMETHING WENT WRONG.', 440);
  // 0 is BACK TO LIBRARY, 1 is EXIT.
  let sel = 0;

  function draw(): void {
    let i = 0;
    h.clear()
      .setColor(3)
      .setFontMonofonto28()
      .setFontAlign(0, -1)
      .drawString('ATOMIC NES ERROR', 240, 14)
      .setFontMonofonto18();
    for (i = 0; i < L.length && i < 6; i++)
      h.drawString(L[i], 240, 62 + i * 22);
    h.setColor(2)
      .setFontMonofonto16()
      .drawString(
        'CODE ' + f.c + (f.d ? '  ' + f.d.slice(0, 44) : ''),
        240,
        200,
      )
      .setFontMonofonto23();
    for (i = 0; i < 2; i++)
      h.setColor(i == sel ? 3 : 2).drawString(
        (i == sel ? '> ' : '  ') + (i ? 'EXIT' : 'BACK TO LIBRARY') + '  ',
        240,
        236 + i * 34,
      );
  }

  function onKnob(dir: KnobDirection): void {
    if (dir) {
      sel = 1 - sel;
      draw();
    } else if (sel) app.quit();
    else app.go('LIB');
  }

  function remove(): void {
    Pip.removeListener('knob1', onKnob);
    Pip.removeListener('knob2', onKnob);
  }

  Pip.onExclusive('knob1', onKnob);
  Pip.onExclusive('knob2', onKnob);
  draw();

  return { remove: remove };
});
