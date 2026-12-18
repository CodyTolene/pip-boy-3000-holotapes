(function (app: AtomicGBCApp): AtomicGBCScene {
  // The About screen: what this is, who wrote the parts I didn't, and the
  // controls. It's only loaded from the main menu.

  // Every line of the screen. The text is wrapped once, when the scene loads.
  const L: string[] = [];
  // First line on screen.
  let top = 0;

  // Adds a paragraph. A short one is a single line and keeps its spacing.
  function add(s: string): void {
    let w!: string[];
    let k = 0;
    if (s.length < 45) L.push(s);
    else {
      w = h.wrapString(s, 448);
      for (k = 0; k < w.length; k++) L.push(w[k]);
    }
  }

  function draw(): void {
    let r = 0;
    h.clear()
      .setColor(3)
      .setFontMonofonto23()
      .setFontAlign(0, -1)
      .drawString('ABOUT', 240, 8)
      .setFontMonofonto16()
      .setFontAlign(-1, -1);
    for (r = 0; r < 13 && top + r < L.length; r++)
      h.drawString(L[top + r], 16, 42 + r * 19);
    h.setColor(2)
      .setFontAlign(0, -1)
      .drawString(
        'TURN A WHEEL TO SCROLL. PRESS THE LEFT WHEEL TO GO BACK.',
        240,
        298,
      );
  }

  // Either wheel scrolls. A press goes back to the menu.
  function onKnob(dir: KnobDirection): void {
    const t = E.clip(top + dir * 4, 0, Math.max(0, L.length - 13));
    if (!dir) app.go('LIB');
    else if (t != top) {
      top = t;
      draw();
    }
  }

  function remove(): void {
    Pip.removeListener('knob1', onKnob);
    Pip.removeListener('knob2', onKnob);
  }

  h.setFontMonofonto16();
  add('ATOMIC GBC 1.0.2');
  add('');
  add(
    'A GAME BOY COLOR EMULATOR FOR THE PIP-BOY 3000. IT RUNS YOUR OWN .GBC FILES FROM THE SD CARD. SOUND IS OFF UNTIL YOU TURN IT ON IN SETTINGS.',
  );
  add('');
  add(
    'THE EMULATOR CORE IS PEANUT-GB V1.3.0 BY MAHYAR KOSHKOUEI AND CONTRIBUTORS, MIT LICENSE, WITH GAME BOY COLOR SUPPORT ADDED.',
  );
  add('');
  add('CONTROLS IN A GAME, UNLESS YOU CHANGE THEM');
  add('LEFT WHEEL TURN        UP / DOWN');
  add('RIGHT WHEEL TURN       LEFT / RIGHT');
  add('LEFT WHEEL PRESS       A');
  add('LEFT WHEEL LONG PRESS  START');
  add('STATS                  B');
  add('ITEMS                  SELECT');
  add('DATA                   PAUSE MENU');
  add('');
  add(
    'TO CHANGE THEM FOR ONE GAME, PRESS DATA IN THAT GAME AND PICK SETTINGS, THEN BUTTON MAPPING.',
  );
  add('');
  add(
    'THE MODE BUTTONS ARE GAME BUTTONS WHILE A GAME IS LOADED. TO LEAVE, PICK EXIT IN THE PAUSE MENU OR PRESS POWER. THE SAVE IS WRITTEN FIRST.',
  );
  Pip.onExclusive('knob1', onKnob);
  Pip.onExclusive('knob2', onKnob);
  draw();

  return { remove: remove };
});
