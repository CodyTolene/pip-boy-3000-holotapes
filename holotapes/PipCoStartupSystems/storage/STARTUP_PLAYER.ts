// The player of PIP-CO Startup Systems: it plays the startup chosen in the menu. It is read from the SD card each time the Pip-Boy wakes up and dropped when it is done, so it holds no memory in between
// (the small hook in STARTUP_RUNTIME.js is all that stays). Every startup is an AVI video file in the folder, played by the Pip-Boy itself, in its own display colour.
// Index 0 VAULTGIRL.AVI, 1 ENCLAVE_PHASE_2.AVI, 2 ROBCO_INDUSTRIES.AVI, 3 VAULT_TEC_INDUSTRIES.AVI, 4 WEST_TEK.AVI, 5 GENERAL_ATOMICS_INTERNATIONAL.AVI, 6 HALLUCIGEN.AVI, 7 DEATHCLAW_GIRL.AVI, 8 MISTER_HANDY.AVI, 9 MISTER_UHHH_HANDY.AVI, 10 SEXY_VAULT_GIRL.AVI, 11 YES_MAN.AVI, 12 BROTHERHOOD_OF_STEEL.AVI, 13 MINUTEMEN.AVI, 14 INSTITUTE.AVI, 15 MOTHMAN.AVI, 16 VAULT_TEC.AVI, 17 NCR.AVI, 18 CAESARS_LEGION.AVI, 19 RAILROAD.AVI, 20 GREAT_KHANS.AVI, 21 GUNNERS.AVI, 22 KINGS.AVI, 23 TUNNEL_SNAKES.AVI, 24 CLASSIC_MRHOUSE.AVI, 25 CLASSIC_MRHOUSE_ANIMATED.AVI, 26 CLASSIC_MRHOUSE_FULLY_ANIMATED.AVI, 27 DOGMEAT.AVI, 28 MRHOUSE_TV.AVI, 29 POSEIDON_ENERGY.AVI, 30 MASS_FUSION.AVI, 31 RED_ROCKET.AVI, 32 CHRYSLUS_MOTORS.AVI, 33 NUKA_COLA.AVI, 34 ABRAXODYNE.AVI, 35 SUPER_DUPER_MART.AVI, 36 PULOWSKI_PRESERVATION_SERVICES.AVI (the same numbers as in APP.js). A custom bootup (any other AVI in the folder) is saved as {"startup":N,"file":"NAME.AVI"} with N from 37: when there is a file name it is the file name that tells which one (whatever N is); it is shown in the middle of the screen from the size in its AVI header.
// S is the state the hook keeps: S.b the Pip-Boy's own boot animation, S.m 1 while this player owns the video, S.c 1 to swallow the Pip-Boy's screen-on sound once.
(function (S: PipCoRuntimeState, base: string): Promise<void> | undefined {
  var fs = require('fs'),
    sel = base + 'SELECT.JSON',
    files = [
      'VAULTGIRL.AVI',
      'ENCLAVE_PHASE_2.AVI',
      'ROBCO_INDUSTRIES.AVI',
      'VAULT_TEC_INDUSTRIES.AVI',
      'WEST_TEK.AVI',
      'GENERAL_ATOMICS_INTERNATIONAL.AVI',
      'HALLUCIGEN.AVI',
      'DEATHCLAW_GIRL.AVI',
      'MISTER_HANDY.AVI',
      'MISTER_UHHH_HANDY.AVI',
      'SEXY_VAULT_GIRL.AVI',
      'YES_MAN.AVI',
      'BROTHERHOOD_OF_STEEL.AVI',
      'MINUTEMEN.AVI',
      'INSTITUTE.AVI',
      'MOTHMAN.AVI',
      'VAULT_TEC.AVI',
      'NCR.AVI',
      'CAESARS_LEGION.AVI',
      'RAILROAD.AVI',
      'GREAT_KHANS.AVI',
      'GUNNERS.AVI',
      'KINGS.AVI',
      'TUNNEL_SNAKES.AVI',
      'CLASSIC_MRHOUSE.AVI',
      'CLASSIC_MRHOUSE_ANIMATED.AVI',
      'CLASSIC_MRHOUSE_FULLY_ANIMATED.AVI',
      'DOGMEAT.AVI',
      'MRHOUSE_TV.AVI',
      'POSEIDON_ENERGY.AVI',
      'MASS_FUSION.AVI',
      'RED_ROCKET.AVI',
      'CHRYSLUS_MOTORS.AVI',
      'NUKA_COLA.AVI',
      'ABRAXODYNE.AVI',
      'SUPER_DUPER_MART.AVI',
      'PULOWSKI_PRESERVATION_SERVICES.AVI',
    ];

  // the file of the chosen startup, or '' when it is Default or the file is not there
  function chosenFile(): string {
    var data!: PipCoSelection, i!: number, name!: string;
    try {
      data = JSON.parse(fs.readFileSync(sel));
      i = data.startup | 0;
      name =
        typeof data.file === 'string'
          ? i >= 0 && data.file.indexOf('/') < 0
            ? data.file
            : ''
          : i >= 0 && i < files.length
            ? files[i]
            : '';
      return name && fs.statSync(base + name) ? name : '';
    } catch (error) {
      return '';
    }
  }

  // where to put the video so that it is in the middle of the screen: its size is in its AVI header (width at 64, height at 68); the startups of the pack are 480x320, so 0, 0
  function position(name: string): PipCoVideoPosition {
    var file!: EspruinoFile, header!: string, width!: number, height!: number;
    try {
      file = E.openFile(base + name, 'r');
      header = file.read(72) as string;
      file.close();
      if (
        header &&
        header.length === 72 &&
        header.substr(0, 4) === 'RIFF' &&
        header.substr(24, 4) === 'avih'
      ) {
        width =
          header.charCodeAt(64) |
          (header.charCodeAt(65) << 8) |
          (header.charCodeAt(66) << 16);
        height =
          header.charCodeAt(68) |
          (header.charCodeAt(69) << 8) |
          (header.charCodeAt(70) << 16);
        if (width > 0 && height > 0 && width <= 480 && height <= 320)
          return { x: (480 - width) >> 1, y: (320 - height) >> 1 };
      }
    } catch (error) {
      // the video then starts in the corner, as before
    }
    return { x: 0, y: 0 };
  }

  // While the video plays, the Pip-Boy's own screen refresh (it blits the screen every 50 ms) is held back: otherwise it can draw the blank screen over the video, which shows as a black screen while the sound plays.
  // This is the same hold that the Pip-Boy's other video apps use (and that the code-drawn startups already used).
  var hold = 0;

  function holdScreen(): void {
    try {
      Pip.lastFlip = getTime() + 1e6;
      if (Pip.blitOptions) {
        Pip.blitOptions.anim = [];
        Pip.blitOptions.y =
          Pip.settings && typeof Pip.settings.vShift === 'number'
            ? Pip.settings.vShift
            : 0;
        Pip.blitOptions.ydiff = 1;
        delete Pip.blitOptions.disable;
      }
    } catch (error) {
      // best effort
    }
  }

  function releaseScreen(): void {
    if (hold) {
      clearInterval(hold);
      hold = 0;
    }
    try {
      Pip.lastFlip = 0;
    } catch (error) {
      // best effort
    }
  }

  function stopMedia(): void {
    releaseScreen();
    try {
      Pip.videoStop();
    } catch (error) {
      // best effort: playback may already be over
    }
    try {
      Pip.audioStop();
    } catch (error) {
      // best effort: the sound of the video may already be over
    }
  }

  function runStock(done: () => void): void {
    try {
      var result = S.b ? S.b.call(Pip) : undefined;
      if (result && typeof result.then === 'function') result.then(done);
      else done();
    } catch (error) {
      done();
    }
  }

  var file = chosenFile();
  if (!file) return S.b ? S.b.call(Pip) : Promise.resolve();

  return new Promise(function (done: () => void): void {
    var launch = 0,
      safety = 0,
      fallback = 0,
      onStopped: (() => void) | undefined,
      finished = 0;

    function finish(): void {
      if (finished) return;
      finished = 1;
      if (launch) clearTimeout(launch);
      if (safety) clearTimeout(safety);
      if (fallback) clearTimeout(fallback);
      launch = safety = fallback = 0;
      if (onStopped) {
        Pip.removeListener('videoStopped', onStopped);
        onStopped = undefined;
      }
      // Always stop the video and its sound before handing the screen back to Pip-OS (the proven handoff). The screen hold is let go in every case.
      releaseScreen();
      if (S.m) stopMedia();
      S.m = 0;
      h.reset().setClipRect(0, 0, 479, 319);
      S.c = 1;
      // The proven delay lets the video layer release before the firmware redraws its normal screen.
      setTimeout(done, 160);
    }

    function play(): void {
      if (finished) return;
      stopMedia();
      h.clear();
      h.flip();
      holdScreen();
      hold = setInterval(holdScreen, 50);
      try {
        Pip.videoStart(base + file, position(file));
        S.m = 1;
        safety = setTimeout(finish, 120000);
      } catch (error) {
        finished = 1;
        S.m = 0;
        releaseScreen();
        runStock(done);
        return;
      }
      onStopped = finish;
      try {
        Pip.on('videoStopped', onStopped);
      } catch (error) {
        onStopped = undefined;
        fallback = setTimeout(finish, 30500);
      }
    }

    launch = setTimeout(play, 1895);
  });
});
