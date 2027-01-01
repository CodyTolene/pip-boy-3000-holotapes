(function (): HolotapeApp {
  // Pip-Twist. It opens on a main menu, where PLAY offers two modes, Nuka-Cola
  // and Sunset Sarsaparilla, each with its own drinks and save. In a game, turn
  // the left knob to twist the cap off the bottle; when it pops you earn a cap.
  // Press the left knob for the menu. Under FIZZ OPTIONS: the mode's TWIST UPGRADES
  // (flavors that twist the cap off for you while the holotape sits
  // open, called twisters here; a flavor's twisters stay locked until you buy
  // that drink's cap), BOTTLE UPGRADES (one-time boosts) and the next drink.
  // Then SOUND, SAVE / LOAD GAME, MAIN MENU and EXIT GAME. Only SAVE
  // GAME saves.
  //
  // The game is in parts, each read straight into this function's own scope, so
  // no part is ever held twice over while it loads. SCENE.JS is for the bottle
  // screen, and MENU.JS and ACTS.JS for the menus. With memory to spare they
  // all stay in, so switching screens is instant; short of it, each screen lets
  // the other's parts go.
  eval(fs.readFileSync('HOLO/PIP_TWIST/STATE.JS') as string);
  eval(fs.readFileSync('HOLO/PIP_TWIST/NUKA.JS') as string);
  eval(fs.readFileSync('HOLO/PIP_TWIST/PLAY.JS') as string);
  eval(fs.readFileSync('HOLO/PIP_TWIST/SETUP.JS') as string);
  Pip.onExclusive('knob1', onKnob);
  // Hold the other knob too, so turning it does nothing during the game.
  Pip.onExclusive('knob2', ignore);
  tick = setInterval(onFrame, 50);

  return {
    id: 'PIPTWIST',
    notDefault: true,
    fullscreen: true,
    remove: function (): void {
      clearInterval(tick);
      // Turned but not yet pressed: keep the volume now.
      if (setting) keepVolume();
      if (leaving) clearTimeout(leaving);
      leaving = undefined;
      hush();
      loud();
      Pip.removeListener('knob1', onKnob);
      Pip.removeListener('knob2', ignore);
      h.setClipRect(0, 0, 479, 319);
      // Clearing all of h makes the OS send the whole screen again.
      h.clear();
      if (colour) {
        if (Pip.blitOptions) {
          if (wasOff === undefined) delete Pip.blitOptions.disable;
          else Pip.blitOptions.disable = wasOff;
        }
        Pip.lastFlip = 0;
      }
      // Let go of the code, menu and pictures now, not when the game is forgotten.
      colour = undefined;
      dropMenu();
      dropScene();
    },
  };
});
