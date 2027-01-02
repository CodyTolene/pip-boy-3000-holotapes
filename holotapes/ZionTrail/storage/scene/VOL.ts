/**
 * The volume menu: the master volume and each track's volume, on/off switch
 * and preview. The core calls `volMenu` to show it and `stopV` to stop a
 * preview when the scene is left.
 */
(function (): ZionTrailVolScene {
  /** The name of each track, by track number. */
  const trackNames = [
    'Lazy Morning Coffee',
    'Prairie Dogs',
    'Hot Pursuit',
    'Stimpak',
    'RadAway',
    'Eyebot repair',
    'Reached Zion',
    'Mysterious Stranger',
    'Game over',
    'Caps received',
  ];
  /** The note shown under each track's screen, by track number. */
  const trackNotes = [
    'Music by Geoff Harvey from Pixabay',
    'Music by Geoff Harvey from Pixabay',
    'Music by Geoff Harvey from Pixabay',
    'Plays when you use a Stimpak.',
    'Plays when you use RadAway.',
    'Plays when scrap fixes Eyebot.',
    'Plays when you reach Zion.',
    'Plays when the Stranger steps in.',
    'Plays when you die or lose.',
    'Plays whenever you get caps.',
  ];
  /**
   * Saves the sound settings to the card and keeps them as the live ones.
   * `settings` holds one pair per track: 1 when it is on, and its volume from
   * 0 to 15. They are stored as two characters per track, the volume as a
   * hexadecimal digit.
   */
  const saveSoundSettings = (settings: number[][]): void => {
    'ram';
    sst = settings
      .map((track) => track[0] + '0123456789ABCDEF'.charAt(track[1]))
      .join('');
    try {
      fs.writeFileSync(SND, sst);
    } catch (e) {}
  };
  /** The timer that ends a preview. */
  let previewTimer: number | undefined;
  /** 1 while a preview plays. */
  let previewPlaying = 0;
  /** Stops a preview; starts the menu music again when `restartMusic` is set. */
  function stopPreview(restartMusic?: number): void {
    'ram';
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = undefined;
    if (previewPlaying) {
      previewPlaying = 0;
      try {
        Pip.audioStop();
      } catch (e) {}
      resv();
      if (restartMusic) musicPlay(0);
    }
  }
  /** Plays track `track` once at volume `volume` as a preview. */
  function startPreview(track: number, volume: number): void {
    'ram';
    musicStop();
    setv(volume);
    try {
      Pip.audioStart(wv(track));
      previewPlaying = 1;
      previewTimer = setTimeout(() => {
        'ram';
        previewTimer = undefined;
        stopPreview(1);
        draw();
      }, dur(track));
    } catch (e) {
      resv();
    }
  }
  /**
   * The menu entry of track `track`: what it is used for and its name. `MG`
   * holds one digit per track, its use, which picks the prefix.
   */
  const trackLabel = (track: number): string =>
    [
      'Menu: ',
      'Travel: ',
      'Battle: ',
      'Medicine: ',
      'Win: ',
      'Fight: ',
      'Lose: ',
      'Loot: ',
    ][+MG[track]] + trackNames[track];
  /** Shows the volume menu with entry `chosenRow` chosen. */
  function showVolumeMenu(chosenRow?: number): void {
    'ram';
    stopPreview(1);
    const installedTracks = tks();
    /** The entries above the tracks: the master volume, when there are tracks. */
    const leadingRows: string[] = installedTracks.length
      ? ['Master volume']
      : [];
    menu(
      'Volume Adjustment',
      leadingRows.concat(installedTracks.map(trackLabel), 'Back'),
      (row) =>
        row < leadingRows.length
          ? showMasterVolume()
          : row < installedTracks.length + leadingRows.length
            ? showTrackVolume(installedTracks[row - leadingRows.length], row)
            : ld('start', 'mainMenu'),
      {
        c: 0 | chosenRow!,
        n: installedTracks.length
          ? 'Music and sound effects.'
          : 'No music is installed yet.',
      },
    );
  }
  /** Shows the master volume screen, which sets every track at once. */
  function showMasterVolume(): void {
    'ram';
    const settings = sset();
    /** 1 while the wheels change the volume instead of moving the cursor. */
    let adjusting = 0;
    /** The master volume: the loudest of the installed tracks. */
    let masterVolume = Math.max.apply(
      null,
      tks().map((track) => settings[track][1]),
    );
    /** Sets the note under the menu to match what the wheels do. */
    const updateNote = (): void => {
      'ram';
      cur.n = adjusting
        ? 'Turn a wheel. Press to finish.'
        : 'Sets the volume of every sound.';
    };
    /** Changes the master volume by `step` and gives it to every track. */
    const changeVolume = (step: number): void => {
      'ram';
      masterVolume = E.clip(masterVolume + step, 0, 15);
      settings.forEach((track) => (track[1] = masterVolume));
      saveSoundSettings(settings);
      musicPlay(0);
      draw();
    };
    menu(
      '',
      () => [
        'Volume: ' + (adjusting ? '< ' + masterVolume + ' >' : masterVolume),
        'Back',
      ],
      (row) => {
        'ram';
        if (row) return showVolumeMenu(0);
        adjusting = 1;
        updateNote();
        draw();
      },
      {
        hd() {
          'ram';
          (H as never as ZionTrailTitle)('Volume Adjustment');
          T('Master volume', 200, 66, 18, 3, 0);
        },
        y0: 100,
        rw: 2,
        n: 'Sets the volume of every sound.',
        a(turn) {
          'ram';
          if (!adjusting) return mA(turn);
          if (turn) changeVolume(turn);
          else {
            // A press finishes the adjustment.
            adjusting = 0;
            updateNote();
            draw();
          }
        },
        b(turn) {
          'ram';
          if (adjusting) changeVolume(turn);
          else mA(turn);
        },
      },
    );
  }
  /**
   * Shows the screen of track `track`; Back returns to entry `menuRow` of
   * the volume menu.
   */
  function showTrackVolume(track: number, menuRow: number): void {
    'ram';
    const settings = sset();
    /** This track's pair: 1 when it is on, and its volume. */
    const trackSetting = settings[track];
    /** 1 while the wheels change the volume instead of moving the cursor. */
    let adjusting = 0;
    /** Sets the note under the menu to match what the wheels do. */
    const updateNote = (): void => {
      'ram';
      cur.n = adjusting
        ? 'Turn a wheel. Press to finish.'
        : trackNotes[track] || '';
    };
    /**
     * Makes a change audible when the track is music (use 0 in `MG`): sets
     * the live volume when it is the track playing, else restarts the music.
     */
    const applyToMusic = (): void => {
      'ram';
      if (!+MG[track]) {
        if (mq === track && trackSetting[0] && trackSetting[1] > 0)
          setv(trackSetting[1]);
        else musicPlay(0);
      }
    };
    /** Changes the track's volume by `step`. */
    const changeVolume = (step: number): void => {
      'ram';
      trackSetting[1] = E.clip(trackSetting[1] + step, 0, 15);
      saveSoundSettings(settings);
      applyToMusic();
      draw();
    };
    menu(
      '',
      () => [
        (+MG[track] > 2 ? 'Sound: ' : 'Music: ') +
          (trackSetting[0] ? 'ON' : 'OFF'),
        'Volume: ' +
          (adjusting ? '< ' + trackSetting[1] + ' >' : trackSetting[1]),
        'Preview: ' + (previewPlaying ? 'PLAYING' : 'PLAY'),
        'Back',
      ],
      (row) => {
        'ram';
        if (row == 0) {
          // The on/off switch.
          trackSetting[0] ^= 1;
          saveSoundSettings(settings);
          applyToMusic();
        } else if (row == 1) {
          stopPreview(1);
          adjusting = 1;
          updateNote();
        } else {
          if (row != 2) return showVolumeMenu(menuRow);
          if (previewPlaying) stopPreview(1);
          else if (trackSetting[1] > 0) startPreview(track, trackSetting[1]);
        }
        draw();
      },
      {
        hd() {
          'ram';
          (H as never as ZionTrailTitle)('Volume Adjustment');
          T(trackLabel(track), 200, 66, 18, 3, 0);
        },
        y0: 100,
        rw: 4,
        n: trackNotes[track] || '',
        a(turn) {
          'ram';
          if (!adjusting) {
            if (turn) stopPreview(1);
            return mA(turn);
          }
          if (turn) changeVolume(turn);
          else {
            // A press finishes the adjustment.
            adjusting = 0;
            updateNote();
            draw();
          }
        },
        b(turn) {
          'ram';
          if (adjusting) changeVolume(turn);
          else {
            stopPreview(1);
            mA(turn);
          }
        },
      },
    );
  }
  return { volMenu: showVolumeMenu, stopV: stopPreview };
});
