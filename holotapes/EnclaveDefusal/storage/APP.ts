(function (): HolotapeApp {
  // ARMED! Enclave Protocol: an entirely on-screen, fictional tile-routing game.
  // TypeScript is the reviewable source; the repo builds the compact device script.
  // Keep initialization last: Espruino does not hoist function declarations.

  // --- Configuration and graphics state ---

  const APP_DIRECTORY = 'HOLO/HAMDEFUS';
  const INTRO_VIDEO = APP_DIRECTORY + '/EMERGENCY.AVI';

  const MAX_DRAW_COMMANDS = 192,
    MAX_TEXT_BYTES = 384,
    SCRATCH_WORDS = 960;
  let drawCommands: Int16Array,
    textBytes: Uint8Array,
    pixelScratch: Uint16Array,
    renderArguments: Int32Array,
    usesFirmwareBuffer = false,
    nativeRenderer: (...args: number[]) => number,
    commandCount = 0,
    textByteCount = 0,
    isClosed = false,
    hasRenderError = false,
    tickTimer = 0,
    leftInputRegistered = false,
    rightInputRegistered = false,
    firmwareBlitPaused = false,
    firmwareBlitOptions = Pip.blitOptions,
    previousBlitDisable = firmwareBlitOptions.disable,
    previousScanEffect = firmwareBlitOptions.noScanEffect;

  // Optional intro state. No native renderer or screen scratch exists while
  // the firmware video decoder has the display.
  let introPlaying = false,
    introListenerRegistered = false,
    introStartedAt = 0,
    introDrainAt = 0,
    introHadVideo = false,
    introEnded = false,
    introShowSetup = false,
    introStopRetried = false;

  const BACKGROUND = 0x0841,
    PANEL_COLOR = 0x18c3,
    BORDER_COLOR = 0x39c5,
    MUTED_TEXT = 0x94ad,
    WHITE_TEXT = 0xe75c,
    PHOSPHOR = 0x8f4c,
    FLOW_COLOR = 0x75fd,
    SELECTION_COLOR = 0xed84,
    WARNING_COLOR = 0xf945,
    CONNECTED_COLOR = 0x6e68,
    DARK_INK = 0x0841;

  let firstDrawRow = 0,
    lastDrawRow = 320;

  // --- Game state and compact board data ---

  const Screen = {
    setup: 0,
    puzzle: 1,
    won: 2,
    lost: 3,
    countdown: 4,
    boot: 5,
  };

  let configuredSeconds = 180,
    currentScreen = Screen.boot,
    sessionNumber = 1,
    puzzleIndex = 0,
    sessionDeadline = 0,
    sessionDuration = 180,
    remainingSeconds = 180,
    faultCount = 0,
    lastSoundTime = 0,
    statusMessage = '',
    statusMessageExpires = 0,
    bootStartedAt = 0,
    bootPhase = 0;

  // A cosmetic motion readout for the setup screen only. It never affects
  // countdown, puzzle outcomes or any other device functionality.
  let motionLabel = 'CHECKING MOTION',
    lastMotionDisplay = '',
    nextMotionSampleAt = 0;

  const GRID_COLUMNS = 6,
    GRID_ROWS = 4,
    TILE_COUNT = 24;
  const tileMasks = new Uint8Array(TILE_COUNT),
    solutionMasks = new Uint8Array(TILE_COUNT),
    routeTiles = new Uint8Array(TILE_COUNT);
  let entryRow = 0,
    exitRow = 0,
    cursorColumn = 0,
    cursorRow = 0,
    routeLength = 0,
    hasValidRoute = false,
    isAnimatingRoute = false,
    routeAnimationStartedAt = 0,
    animatedTileCount = 0,
    highlightedTiles = 0,
    faultTileIndex = -1;

  const tileShapes = [5, 10, 3, 6, 12, 9];

  const DIGIT_SEGMENTS = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];

  // --- Small helpers ---

  /** Keep a value within the allowed range. */
  function clamp(value: number, minimum: number, maximum: number): number {
    return Math.max(minimum, Math.min(maximum, value));
  }

  /** Pick a random array index using Espruino’s built-in RNG. */
  function randomIndex(count: number): number {
    return Math.randInt(count);
  }

  /** Format a non-negative number with leading zeroes. */
  function zeroPad(value: number, digits: number): string {
    let padded = String(Math.max(0, Math.floor(value)));
    while (padded.length < digits) padded = '0' + padded;
    return padded;
  }

  /** Convert seconds into the MM:SS display format. */
  function formatTime(seconds: number): string {
    return (
      zeroPad(Math.floor(seconds / 60), 2) + ':' + zeroPad(seconds % 60, 2)
    );
  }

  /** Play a stock Pip-Boy sound; throttle rapid scroll sounds. */
  function playUiSound(soundName: PipSoundName): void {
    let now = getTime();
    if (soundName === 'SCROLL' && now - lastSoundTime < 0.08) return;
    try {
      if (typeof Pip.playSound === 'function') {
        Pip.playSound(soundName);
        lastSoundTime = now;
      }
    } catch (e) {}
  }

  // --- Draw commands (shared with RENDER.c) ---

  /** Reset the command and text buffers, then draw the background. */
  function beginFrame(): void {
    commandCount = 0;
    textByteCount = 0;
    drawRectangle(0, 0, 480, 320, BACKGROUND);
  }

  /** Reserve one eight-word command slot; refuse buffer overflow. */
  function reserveDrawCommand(): number {
    if (commandCount >= MAX_DRAW_COMMANDS) throw new Error('UI COMMAND LIMIT');
    return commandCount++ * 8;
  }

  /** Queue a filled rectangle (native draw opcode 1). */
  function drawRectangle(
    x: number,
    y: number,
    width: number,
    height: number,
    color: number,
  ): void {
    if (width <= 0 || height <= 0) return;
    let commandOffset = reserveDrawCommand();
    drawCommands[commandOffset] = 1;
    drawCommands[commandOffset + 1] = Math.round(x);
    drawCommands[commandOffset + 2] = Math.round(y);
    drawCommands[commandOffset + 3] = Math.round(width);
    drawCommands[commandOffset + 4] = Math.round(height);
    drawCommands[commandOffset + 5] = color;
  }

  /** Draw a two-pixel outline using four rectangles. */
  function drawBorder(
    x: number,
    y: number,
    width: number,
    height: number,
    color: number,
  ): void {
    drawRectangle(x, y, width, 2, color);
    drawRectangle(x, y + height - 2, width, 2, color);
    drawRectangle(x, y, 2, height, color);
    drawRectangle(x + width - 2, y, 2, height, color);
  }

  /** Queue uppercase text (opcode 2) and append its bytes to the text buffer. */
  function drawText(
    label: string,
    x: number,
    y: number,
    scale: number,
    color: number,
  ): void {
    label = String(label).toUpperCase();
    if (label.length > 80 || textByteCount + label.length > MAX_TEXT_BYTES)
      throw new Error('UI TEXT LIMIT');
    let commandOffset = reserveDrawCommand(),
      characterIndex;
    drawCommands[commandOffset] = 2;
    drawCommands[commandOffset + 1] = Math.round(x);
    drawCommands[commandOffset + 2] = Math.round(y);
    drawCommands[commandOffset + 3] = scale;
    drawCommands[commandOffset + 4] = textByteCount;
    drawCommands[commandOffset + 5] = label.length;
    drawCommands[commandOffset + 6] = color;
    for (characterIndex = 0; characterIndex < label.length; characterIndex++)
      textBytes[textByteCount++] = label.charCodeAt(characterIndex) & 127;
  }

  /** Queue a built-in sprite (opcode 3) by its ID. */
  function drawSprite(
    spriteId: number,
    x: number,
    y: number,
    scale: number,
    color: number,
  ): void {
    let commandOffset = reserveDrawCommand();
    drawCommands[commandOffset] = 3;
    drawCommands[commandOffset + 1] = Math.round(x);
    drawCommands[commandOffset + 2] = Math.round(y);
    drawCommands[commandOffset + 3] = spriteId;
    drawCommands[commandOffset + 4] = scale;
    drawCommands[commandOffset + 5] = color;
  }

  /** Position text horizontally within a specified width. */
  function drawCenteredText(
    label: string,
    x: number,
    y: number,
    width: number,
    scale: number,
    color: number,
  ): void {
    drawText(
      label,
      x + (width - String(label).length * 6 * scale + scale) / 2,
      y,
      scale,
      color,
    );
  }

  /** Draw a framed progress meter with a clamped fill percentage. */
  function drawProgressBar(
    x: number,
    y: number,
    width: number,
    height: number,
    fraction: number,
    color: number,
  ): void {
    drawRectangle(x, y, width, height, DARK_INK);
    drawRectangle(
      x + 2,
      y + 2,
      Math.floor((width - 4) * clamp(fraction, 0, 1)),
      height - 4,
      color,
    );
    drawBorder(x, y, width, height, BORDER_COLOR);
  }

  /** Draw a recessed panel with a highlighted top and dark bottom. */
  function drawPanel(
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    drawRectangle(x, y, width, height, PANEL_COLOR);
    drawRectangle(x, y, width, 1, 0x4a48);
    drawRectangle(x, y + height - 1, width, 1, 0x0861);
    drawRectangle(x, y, 1, height, BORDER_COLOR);
    drawRectangle(x + width - 1, y, 1, height, BORDER_COLOR);
  }

  /** Draw the outlined label for a wheel-press action. */
  function drawButton(
    label: string,
    x: number,
    y: number,
    width: number,
  ): void {
    drawRectangle(x, y, width, 26, 0x2924);
    drawBorder(x, y, width, 26, SELECTION_COLOR);
    drawCenteredText(label, x, y + 6, width, 2, WHITE_TEXT);
  }

  // --- Puzzle logic and session clock ---

  // Each tile uses four bits: N=1, E=2, S=4, W=8.
  // The grid uses at most 24 bits for visited/highlighted route tracking.
  /** Rotate a fictional puzzle tile 90 degrees clockwise. */
  function rotateTileMask(mask: number): number {
    return ((mask << 1) & 15) | (mask >> 3);
  }

  /** Record matching openings on two neighboring solution tiles. */
  function connectSolutionTiles(
    firstTile: number,
    secondTile: number,
    opening: number,
  ): void {
    solutionMasks[firstTile] |= opening;
    solutionMasks[secondTile] |= ((opening << 2) & 15) | (opening >> 2);
  }

  /** Follow the fictional grid route; reject loops, invalid openings and wrong exits. */
  function traceRoute(): void {
    let column = 0,
      row = entryRow,
      entryOpening = 8,
      visitedMask = 0,
      tileIndex: number,
      mask: number,
      exitOpening: number;
    routeLength = 0;
    hasValidRoute = false;
    faultTileIndex = -1;
    while (routeLength < TILE_COUNT) {
      tileIndex = row * GRID_COLUMNS + column;
      mask = tileMasks[tileIndex];
      if (visitedMask & (1 << tileIndex) || !(mask & entryOpening)) {
        faultTileIndex = tileIndex;
        return;
      }
      visitedMask |= 1 << tileIndex;
      routeTiles[routeLength++] = tileIndex;
      exitOpening = mask ^ entryOpening;
      if (exitOpening === 1) {
        if (row === 0) {
          faultTileIndex = tileIndex;
          return;
        }
        row--;
        entryOpening = 4;
      } else if (exitOpening === 2) {
        if (column === GRID_COLUMNS - 1) {
          hasValidRoute = row === exitRow;
          if (!hasValidRoute) faultTileIndex = tileIndex;
          return;
        }
        column++;
        entryOpening = 8;
      } else if (exitOpening === 4) {
        if (row === GRID_ROWS - 1) {
          faultTileIndex = tileIndex;
          return;
        }
        row++;
        entryOpening = 1;
      } else if (exitOpening === 8) {
        if (column === 0) {
          faultTileIndex = tileIndex;
          return;
        }
        column--;
        entryOpening = 2;
      } else {
        faultTileIndex = tileIndex;
        return;
      }
    }
  }

  /** Highlight the connected portion of the route without adding a fault. */
  function refreshRoutePreview(): void {
    traceRoute();
    highlightedTiles = 0;
    for (let routeIndex = 0; routeIndex < routeLength; routeIndex++)
      highlightedTiles |= 1 << routeTiles[routeIndex];
    if (!hasValidRoute) faultTileIndex = -1;
  }

  /** Create a solvable abstract route, randomize tile orientations and reset the cursor. */
  function generatePuzzle(): void {
    let tileIndex: number,
      column: number,
      row: number,
      targetRow: number,
      rotationIndex: number,
      rotationCount: number,
      opening: number,
      nextRow: number,
      mask: number;
    for (tileIndex = 0; tileIndex < TILE_COUNT; tileIndex++) {
      solutionMasks[tileIndex] = 0;
      tileMasks[tileIndex] = tileShapes[randomIndex(6)];
    }
    entryRow = randomIndex(GRID_ROWS);
    row = entryRow;
    solutionMasks[row * GRID_COLUMNS] |= 8;
    for (column = 0; column < GRID_COLUMNS; column++) {
      // A monotonic randomized route: every board has a known solution.
      targetRow = randomIndex(GRID_ROWS);
      if (puzzleIndex === 0 && column % 2 === 0) targetRow = row;
      while (row !== targetRow) {
        tileIndex = row * GRID_COLUMNS + column;
        nextRow = row + (targetRow > row ? 1 : -1);
        opening = nextRow > row ? 4 : 1;
        connectSolutionTiles(
          tileIndex,
          nextRow * GRID_COLUMNS + column,
          opening,
        );
        row = nextRow;
      }
      tileIndex = row * GRID_COLUMNS + column;
      if (column < GRID_COLUMNS - 1)
        connectSolutionTiles(tileIndex, tileIndex + 1, 2);
      else solutionMasks[tileIndex] |= 2;
    }
    exitRow = row;
    for (tileIndex = 0; tileIndex < TILE_COUNT; tileIndex++)
      if (solutionMasks[tileIndex]) {
        mask = solutionMasks[tileIndex];
        rotationCount = randomIndex(4);
        for (rotationIndex = 0; rotationIndex < rotationCount; rotationIndex++)
          mask = rotateTileMask(mask);
        tileMasks[tileIndex] = mask;
      }
    traceRoute();
    if (hasValidRoute) {
      tileIndex = entryRow * GRID_COLUMNS;
      while (tileMasks[tileIndex] & 8)
        tileMasks[tileIndex] = rotateTileMask(tileMasks[tileIndex]);
    }
    cursorColumn = 0;
    cursorRow = entryRow;
    isAnimatingRoute = false;
    animatedTileCount = 0;
    highlightedTiles = 0;
    faultTileIndex = -1;
    statusMessage = '';
    statusMessageExpires = 0;
    refreshRoutePreview();
  }

  /** Set the in-game countdown deadline and reset session progress. */
  function startSession(now: number): void {
    currentScreen = Screen.countdown;
    sessionDuration = Math.max(
      15,
      configuredSeconds - (sessionNumber - 1) * 10,
    );
    remainingSeconds = sessionDuration;
    sessionDeadline = now + sessionDuration;
    faultCount = 0;
    puzzleIndex = 0;
    isAnimatingRoute = false;
    statusMessage = '';
    playUiSound('SELECT');
  }

  /** Show the game-over screen and stop the route animation. */
  function endFailedSession(): void {
    currentScreen = Screen.lost;
    isAnimatingRoute = false;
    playUiSound('ALARM');
  }

  /** Enter the first puzzle if the existing countdown has not expired. */
  function enterPuzzle(now: number): void {
    remainingSeconds = Math.max(0, Math.ceil(sessionDeadline - now));
    if (!remainingSeconds) {
      endFailedSession();
      return;
    }
    currentScreen = Screen.puzzle;
    generatePuzzle();
    playUiSound('MODE');
  }

  /** Start the visible pulse along the current abstract puzzle route. */
  function startRouteAnimation(now: number): void {
    if (isAnimatingRoute) return;
    traceRoute();
    isAnimatingRoute = true;
    routeAnimationStartedAt = now;
    animatedTileCount = 0;
    highlightedTiles = 0;
    statusMessage = 'SIGNAL IN TRANSIT';
    statusMessageExpires = now + 99;
    playUiSound('SELECT');
  }

  /** Advance a completed grid or apply the game’s fault/time penalty. */
  function finishRouteAnimation(now: number): void {
    isAnimatingRoute = false;
    if (hasValidRoute) {
      playUiSound('TAB');
      puzzleIndex++;
      if (puzzleIndex >= 3) {
        currentScreen = Screen.won;
        remainingSeconds = Math.max(0, Math.ceil(sessionDeadline - now));
      } else {
        generatePuzzle();
        statusMessage = 'ROUTE VERIFIED';
        statusMessageExpires = now + 1.2;
      }
    } else {
      faultCount++;
      sessionDeadline -= 5;
      remainingSeconds = Math.max(0, Math.ceil(sessionDeadline - now));
      statusMessage = 'SIGNAL INTERRUPTED / -5 SEC';
      statusMessageExpires = now + 1.8;
      if (faultCount >= 3 || !remainingSeconds) endFailedSession();
      else playUiSound('CANCELED');
    }
  }

  /** Interpret wheel movement and presses according to the current screen. */
  function handleScreenInput(
    wheel: number,
    direction: KnobDirection,
    longPress: boolean | undefined,
  ): void {
    let now = getTime();
    if (currentScreen === Screen.boot) {
      if (!direction && !longPress) {
        currentScreen = Screen.setup;
        lastMotionDisplay = '';
        nextMotionSampleAt = 0;
        updateMotionReadout(now);
      }
      return;
    }
    if (currentScreen === Screen.setup) {
      if (longPress) return;
      if (direction) {
        // A left-wheel up event is -1; increase the displayed minutes.
        // Keep the right wheel's existing seconds direction.
        configuredSeconds = clamp(
          configuredSeconds + direction * (wheel === 1 ? -60 : 1),
          15,
          5999,
        );
        playUiSound('SCROLL');
      } else {
        sessionNumber = 1;
        startSession(now);
      }
      return;
    }
    if (currentScreen === Screen.countdown) {
      if (!longPress && !direction) enterPuzzle(now);
      return;
    }
    if (currentScreen === Screen.puzzle) {
      if (isAnimatingRoute) return;
      if (longPress) {
        startRouteAnimation(now);
        return;
      }
      if (direction) {
        const previousColumn = cursorColumn,
          previousRow = cursorRow;
        if (wheel === 1)
          cursorRow = clamp(cursorRow + direction, 0, GRID_ROWS - 1);
        else
          cursorColumn = clamp(cursorColumn + direction, 0, GRID_COLUMNS - 1);
        if (previousColumn !== cursorColumn || previousRow !== cursorRow)
          playUiSound('SCROLL');
      } else {
        tileMasks[cursorRow * GRID_COLUMNS + cursorColumn] = rotateTileMask(
          tileMasks[cursorRow * GRID_COLUMNS + cursorColumn],
        );
        statusMessage = '';
        refreshRoutePreview();
        if (hasValidRoute) startRouteAnimation(now);
        else playUiSound('TAB');
      }
      return;
    }

    if (longPress) {
      currentScreen = Screen.setup;
      lastMotionDisplay = '';
      nextMotionSampleAt = 0;
      updateMotionReadout(now);
      sessionNumber = 1;
      return;
    }
    if (!direction) {
      if (currentScreen === Screen.won) sessionNumber++;
      else sessionNumber = 1;
      startSession(now);
    }
  }

  /** Refresh the local game’s motion label; do not change session state. */
  function updateMotionReadout(now: number): boolean {
    if (now < nextMotionSampleAt) return false;
    nextMotionSampleAt = now + 0.25;
    const previousLabel = motionLabel;
    motionLabel = 'NO MOTION DATA';
    try {
      if (Pip.accel) {
        const sample = Pip.accel.read();
        if (
          sample &&
          sample.length >= 3 &&
          isFinite(sample[0]) &&
          isFinite(sample[1]) &&
          isFinite(sample[2])
        ) {
          // Compare the rounded values used by this visual readout.
          const displayValue =
            Math.round(sample[0] * 10) +
            ':' +
            Math.round(sample[1] * 10) +
            ':' +
            Math.round(sample[2] * 10);
          motionLabel = !lastMotionDisplay
            ? 'CHECKING MOTION'
            : displayValue === lastMotionDisplay
              ? 'DEVICE STABLE'
              : 'DEVICE MOVING';
          lastMotionDisplay = displayValue;
        } else lastMotionDisplay = '';
      } else lastMotionDisplay = '';
    } catch (error) {
      lastMotionDisplay = '';
    }
    return motionLabel !== previousLabel;
  }

  /** Advance the intro, countdown, animation and temporary status text; report whether drawing is needed. */
  function updateGameClock(now: number): boolean {
    // A short, skippable fictional boot sequence. The game clock starts only
    // after the player confirms ARM DEVICE on the setup screen.
    if (currentScreen === Screen.boot) {
      let phase = Math.floor((now - bootStartedAt) / 0.65);
      if (phase >= 6) {
        currentScreen = Screen.setup;
        lastMotionDisplay = '';
        nextMotionSampleAt = 0;
        updateMotionReadout(now);
        playUiSound('TAB');
        return true;
      }
      if (phase !== bootPhase) {
        bootPhase = phase;
        if (phase === 1 || phase === 4) playUiSound('HIGHLIGHT');
        return true;
      }
      return false;
    }
    if (currentScreen === Screen.setup) return updateMotionReadout(now);
    if (currentScreen !== Screen.puzzle && currentScreen !== Screen.countdown)
      return false;
    let previousSeconds = remainingSeconds;
    remainingSeconds = Math.max(0, Math.ceil(sessionDeadline - now));
    if (!remainingSeconds) {
      endFailedSession();
      return true;
    }
    if (previousSeconds !== remainingSeconds && remainingSeconds <= 5)
      playUiSound('HIGHLIGHT');
    if (currentScreen === Screen.countdown)
      return previousSeconds !== remainingSeconds;
    if (isAnimatingRoute) {
      let visibleTileCount = Math.min(
          routeLength,
          Math.floor((now - routeAnimationStartedAt) * 15) + 1,
        ),
        animationChanged = visibleTileCount !== animatedTileCount;
      while (animatedTileCount < visibleTileCount)
        highlightedTiles |= 1 << routeTiles[animatedTileCount++];
      if (now - routeAnimationStartedAt > (routeLength + 1) / 15) {
        finishRouteAnimation(now);
        return true;
      }
      return animationChanged || previousSeconds !== remainingSeconds;
    }
    if (statusMessage && now >= statusMessageExpires) {
      statusMessage = '';
      return true;
    }
    return previousSeconds !== remainingSeconds;
  }

  // --- Screen rendering ---

  /** Show the session and grid on the left and fault markers on the right. */
  function drawHeaderStatus(): void {
    if (currentScreen !== Screen.puzzle && currentScreen !== Screen.countdown)
      return;
    drawText('SESSION ' + zeroPad(sessionNumber, 2), 18, 9, 1, MUTED_TEXT);
    drawText(
      'GRID ' + zeroPad(puzzleIndex + 1, 2) + '/03',
      18,
      28,
      1,
      MUTED_TEXT,
    );
    drawCenteredText('FAULTS', 365, 9, 96, 1, MUTED_TEXT);
    for (let gridMarker = 0; gridMarker < 3; gridMarker++)
      drawRectangle(
        103 + gridMarker * 17,
        27,
        13,
        8,
        gridMarker < puzzleIndex
          ? CONNECTED_COLOR
          : gridMarker === puzzleIndex
            ? SELECTION_COLOR
            : 0x39c5,
      );
    for (let faultMarker = 0; faultMarker < 3; faultMarker++)
      drawRectangle(
        389 + faultMarker * 19,
        26,
        13,
        10,
        faultMarker < faultCount ? WARNING_COLOR : 0x39c5,
      );
  }

  /** Center the wordmark on setup and the insignia during active play. */
  function drawHeader(): void {
    drawRectangle(0, 0, 480, 57, 0x0020);
    if (currentScreen === Screen.setup) {
      drawSprite(0, 138, 6, 1, PHOSPHOR);
      drawCenteredText('ENCLAVE', 191, 10, 151, 3, PHOSPHOR);
      drawCenteredText(
        'FIELD OPERATIONS DIVISION',
        191,
        36,
        151,
        1,
        MUTED_TEXT,
      );
    } else {
      drawSprite(0, 218, 6, 1, PHOSPHOR);
    }
    drawHeaderStatus();
    drawRectangle(0, 55, 480, 2, SELECTION_COLOR);
  }

  /** Render the skippable fictional startup sequence. */
  function drawBootScreen(): void {
    drawRectangle(0, 0, 480, 320, 0x0020);
    let phosphor = 0x76e9,
      dimPhosphor = 0x2b64;
    if (bootPhase < 2) {
      drawSprite(0, 196, 71, 2, phosphor);
      drawCenteredText('ENCLAVE', 0, 176, 480, 4, phosphor);
      drawCenteredText('EXECUTIVE TERMINAL', 0, 216, 480, 2, dimPhosphor);
    } else {
      drawSprite(0, 20, 18, 1, phosphor);
      drawText('ENCLAVE', 82, 24, 3, phosphor);
      drawText('EXECUTIVE TERMINAL / M-01', 83, 51, 1, dimPhosphor);
      drawRectangle(20, 78, 440, 1, dimPhosphor);
      drawText('> INITIALIZING HOLOTAPE', 24, 100, 2, phosphor);
      if (bootPhase >= 3)
        drawText('> DISPLAY MEMORY ........ OK', 24, 134, 2, phosphor);
      if (bootPhase >= 4)
        drawText('> PUZZLE MODULE ......... OK', 24, 168, 2, phosphor);
      if (bootPhase >= 5) drawText('> SESSION READY', 24, 202, 2, phosphor);
      drawProgressBar(24, 249, 432, 10, (bootPhase - 1) / 4, phosphor);
    }
    drawCenteredText('LEFT PRESS TO SKIP', 0, 290, 480, 1, dimPhosphor);
  }

  /** Render the configurable session time and start button. */
  function drawSetupScreen(): void {
    drawHeader();
    drawPanel(13, 68, 145, 230);
    drawSprite(1, 36, 100, 2, 0x7bef);
    drawText('MOTION STATUS', 178, 90, 1, MUTED_TEXT);
    drawText(
      motionLabel,
      178,
      110,
      3,
      motionLabel === 'DEVICE STABLE' ? PHOSPHOR : MUTED_TEXT,
    );
    drawRectangle(177, 167, 279, 1, BORDER_COLOR);
    drawText('CUSTOM SESSION TIME', 178, 177, 1, MUTED_TEXT);
    drawText(
      '< ' + formatTime(configuredSeconds) + ' >',
      178,
      191,
      3,
      SELECTION_COLOR,
    );
    drawText('L WHEEL: MIN  R WHEEL: SEC', 178, 221, 1, MUTED_TEXT);
    drawButton('ARM DEVICE', 178, 249, 281);
  }

  /** Render the handoff countdown and entry button. */
  function drawCountdownScreen(): void {
    drawHeader();
    drawPanel(13, 68, 454, 230);
    drawRectangle(13, 68, 454, 4, WARNING_COLOR);
    drawCenteredText('ARMED', 13, 81, 454, 3, WARNING_COLOR);
    drawCenteredText('PUZZLE SESSION ACTIVE', 13, 108, 454, 1, MUTED_TEXT);
    drawSprite(2, 20, 146, 1, PHOSPHOR);
    drawSprite(1, 411, 146, 1, 0x7bef);
    drawRectangle(72, 130, 336, 92, 0x0020);
    drawBorder(72, 130, 336, 92, BORDER_COLOR);
    let minutes = Math.floor(remainingSeconds / 60),
      seconds = remainingSeconds % 60;
    drawLargeDigit(Math.floor(minutes / 10), 123, 140, WARNING_COLOR);
    drawLargeDigit(minutes % 10, 179, 140, WARNING_COLOR);
    drawRectangle(239, 158, 8, 8, WARNING_COLOR);
    drawRectangle(239, 185, 8, 8, WARNING_COLOR);
    drawLargeDigit(Math.floor(seconds / 10), 262, 140, WARNING_COLOR);
    drawLargeDigit(seconds % 10, 318, 140, WARNING_COLOR);
    drawProgressBar(
      81,
      211,
      318,
      7,
      remainingSeconds / sessionDuration,
      remainingSeconds <= 15 ? WARNING_COLOR : SELECTION_COLOR,
    );
    drawButton('DISENGAGE', 41, 252, 398);
  }

  /** Show the result, remaining time, faults and retry/continue button. */
  function drawResultScreen(): void {
    drawHeader();
    drawPanel(13, 68, 454, 230);
    let wonSession = currentScreen === Screen.won,
      resultColor = wonSession ? CONNECTED_COLOR : WARNING_COLOR;
    drawSprite(0, 30, 93, 2, resultColor);
    drawText('SESSION REPORT', 137, 82, 1, MUTED_TEXT);
    drawText(
      wonSession ? 'SIMULATION SAFE' : 'SIMULATION FAILED',
      137,
      105,
      2,
      resultColor,
    );
    drawRectangle(137, 138, 307, 1, BORDER_COLOR);
    drawText('TIME REMAINING', 138, 153, 1, MUTED_TEXT);
    drawText(formatTime(remainingSeconds), 138, 168, 3, WHITE_TEXT);
    drawText('FAULTS', 314, 153, 1, MUTED_TEXT);
    drawText(zeroPad(faultCount, 2) + '/03', 314, 168, 3, WHITE_TEXT);
    drawButton(
      wonSession ? 'CONTINUE / NEXT SESSION' : 'RETRY SESSION',
      137,
      232,
      307,
    );
  }

  /** Draw one seven-segment digit for the puzzle timer. */
  function drawSmallDigit(
    digit: number,
    x: number,
    y: number,
    color: number,
  ): void {
    let segmentMask = DIGIT_SEGMENTS[digit];
    if (segmentMask & 1) drawRectangle(x + 3, y, 13, 3, color);
    if (segmentMask & 2) drawRectangle(x + 16, y + 3, 3, 11, color);
    if (segmentMask & 4) drawRectangle(x + 16, y + 17, 3, 11, color);
    if (segmentMask & 8) drawRectangle(x + 3, y + 28, 13, 3, color);
    if (segmentMask & 16) drawRectangle(x, y + 17, 3, 11, color);
    if (segmentMask & 32) drawRectangle(x, y + 3, 3, 11, color);
    if (segmentMask & 64) drawRectangle(x + 3, y + 14, 13, 3, color);
  }

  /** Draw one seven-segment digit for the countdown screen. */
  function drawLargeDigit(
    digit: number,
    x: number,
    y: number,
    color: number,
  ): void {
    let segmentMask = DIGIT_SEGMENTS[digit];
    if (segmentMask & 1) drawRectangle(x + 6, y, 26, 6, color);
    if (segmentMask & 2) drawRectangle(x + 32, y + 6, 6, 22, color);
    if (segmentMask & 4) drawRectangle(x + 32, y + 34, 6, 22, color);
    if (segmentMask & 8) drawRectangle(x + 6, y + 56, 26, 6, color);
    if (segmentMask & 16) drawRectangle(x, y + 34, 6, 22, color);
    if (segmentMask & 32) drawRectangle(x, y + 6, 6, 22, color);
    if (segmentMask & 64) drawRectangle(x + 6, y + 28, 26, 6, color);
  }

  /** Draw the puzzle’s timer and remaining-time progress bar. */
  function drawTimerPanel(): void {
    drawPanel(13, 65, 454, 62);
    drawCenteredText('TIME REMAINING', 13, 70, 454, 1, MUTED_TEXT);
    let minutes = Math.floor(remainingSeconds / 60),
      seconds = remainingSeconds % 60;
    drawSmallDigit(Math.floor(minutes / 10), 186, 83, WARNING_COLOR);
    drawSmallDigit(minutes % 10, 211, 83, WARNING_COLOR);
    drawRectangle(239, 91, 4, 4, WARNING_COLOR);
    drawRectangle(239, 104, 4, 4, WARNING_COLOR);
    drawSmallDigit(Math.floor(seconds / 10), 250, 83, WARNING_COLOR);
    drawSmallDigit(seconds % 10, 275, 83, WARNING_COLOR);
    drawProgressBar(
      175,
      119,
      130,
      6,
      remainingSeconds / sessionDuration,
      remainingSeconds <= 15 ? WARNING_COLOR : PHOSPHOR,
    );
  }

  /** Draw one tile, its openings, route highlight and selected cursor. */
  function drawPuzzleTile(x: number, y: number, index: number): void {
    let tileLeft = 78 + x * 54,
      tileTop = 142 + y * 33,
      tileMask = tileMasks[index],
      selected = cursorColumn === x && cursorRow === y,
      highlighted = (highlightedTiles & (1 << index)) !== 0,
      tileColor = highlighted
        ? isAnimatingRoute
          ? FLOW_COLOR
          : CONNECTED_COLOR
        : 0x9490;
    if (!isAnimatingRoute && faultTileIndex === index && statusMessage)
      tileColor = WARNING_COLOR;
    drawRectangle(tileLeft, tileTop, 52, 31, selected ? 0x3330 : 0x18c5);
    if (selected) drawBorder(tileLeft, tileTop, 52, 31, SELECTION_COLOR);
    let centerX = tileLeft + 26,
      centerY = tileTop + 16;
    if (tileMask & 1) drawRectangle(centerX - 4, tileTop, 8, 20, tileColor);
    if (tileMask & 2) drawRectangle(centerX, centerY - 4, 28, 8, tileColor);
    if (tileMask & 4) drawRectangle(centerX - 4, centerY, 8, 17, tileColor);
    if (tileMask & 8) drawRectangle(tileLeft, centerY - 4, 30, 8, tileColor);
    drawRectangle(
      centerX - 5,
      centerY - 5,
      10,
      10,
      highlighted ? (isAnimatingRoute ? PHOSPHOR : CONNECTED_COLOR) : 0x626a,
    );
    if (selected)
      drawRectangle(centerX - 2, centerY - 2, 4, 4, SELECTION_COLOR);
  }

  /** Draw only the puzzle regions intersecting the requested row strip. */
  function drawPuzzleScreen(): void {
    if (firstDrawRow < 57) drawHeader();
    if (firstDrawRow < 128 && lastDrawRow > 64) drawTimerPanel();
    if (lastDrawRow <= 132) return;
    drawPanel(13, 132, 454, 167);
    for (let y = 0; y < GRID_ROWS; y++) {
      const rowTop = 142 + y * 33;
      if (rowTop + 31 <= firstDrawRow || rowTop >= lastDrawRow) continue;
      for (let x = 0; x < GRID_COLUMNS; x++)
        drawPuzzleTile(x, y, y * GRID_COLUMNS + x);
    }
    let entryY = 158 + entryRow * 33,
      exitY = 158 + exitRow * 33;
    drawRectangle(
      25,
      entryY - 6,
      53,
      12,
      highlightedTiles ? FLOW_COLOR : PHOSPHOR,
    );
    drawRectangle(25, entryY - 12, 28, 24, DARK_INK);
    drawBorder(25, entryY - 12, 28, 24, PHOSPHOR);
    drawCenteredText('IN', 25, entryY - 4, 28, 1, PHOSPHOR);
    drawRectangle(
      402,
      exitY - 6,
      53,
      12,
      hasValidRoute && isAnimatingRoute && animatedTileCount === routeLength
        ? CONNECTED_COLOR
        : BORDER_COLOR,
    );
    drawRectangle(427, exitY - 12, 28, 24, DARK_INK);
    drawBorder(427, exitY - 12, 28, 24, PHOSPHOR);
    drawCenteredText('OUT', 427, exitY - 4, 28, 1, PHOSPHOR);
    drawRectangle(22, 289, 435, 8, DARK_INK);
    drawText(
      statusMessage || 'L: Y  R: X   L PRESS: ROTATE   L HOLD: TEST',
      27,
      289,
      1,
      statusMessage
        ? isAnimatingRoute
          ? FLOW_COLOR
          : hasValidRoute
            ? CONNECTED_COLOR
            : SELECTION_COLOR
        : MUTED_TEXT,
    );
  }

  /** Select the screen renderer based on currentScreen. */
  function drawCurrentScreen(): void {
    if (currentScreen === Screen.boot) drawBootScreen();
    else if (currentScreen === Screen.setup) drawSetupScreen();
    else if (currentScreen === Screen.countdown) drawCountdownScreen();
    else if (currentScreen === Screen.puzzle) drawPuzzleScreen();
    else drawResultScreen();
  }

  // --- Firmware display ownership and update loop ---

  /** Restore the exact display settings captured on app entry. */
  function restoreFirmwareBlit(): void {
    if (!firmwareBlitPaused) return;
    firmwareBlitPaused = false;
    if (previousBlitDisable === undefined) delete firmwareBlitOptions.disable;
    else firmwareBlitOptions.disable = previousBlitDisable;
    if (previousScanEffect === undefined)
      delete firmwareBlitOptions.noScanEffect;
    else firmwareBlitOptions.noScanEffect = previousScanEffect;
    Pip.lastFlip = 0;
  }

  /** Temporarily suppress OS auto-blitting while the native renderer owns the display. */
  function pauseFirmwareBlit(): void {
    firmwareBlitPaused = true;
    firmwareBlitOptions.disable = true;
    firmwareBlitOptions.noScanEffect = 1;
    Pip.lastFlip = getTime() + 1000000;
  }

  /** Cancel the scheduled update and clear its handle. */
  function cancelTick(): void {
    if (tickTimer) {
      clearTimeout(tickTimer);
      tickTimer = 0;
    }
  }

  /** Confirm whether the firmware decoder currently owns the display. */
  function videoActive(): boolean | undefined {
    try {
      const stream = Pip.streamPlaying();
      return stream === 'video' || stream === 'both';
    } catch (e) {
      return undefined;
    }
  }

  /** The event only signals completion; the tick handles the display handoff. */
  function onIntroVideoStopped(): void {
    if (introPlaying && !isClosed) introEnded = true;
  }

  /** Remove our video callback before stopping the stream. */
  function removeIntroListener(): void {
    if (!introListenerRegistered) return;
    introListenerRegistered = false;
    Pip.removeListener('videoStopped', onIntroVideoStopped);
  }

  /** Stop only the optional intro opened by this app. */
  function stopIntroStream(): void {
    removeIntroListener();
    try {
      Pip.videoStop();
    } catch (error) {}
  }

  /** Schedule a bounded drain phase so video and native drawing never overlap. */
  function requestIntroStop(enterSetup: boolean): void {
    if (!introPlaying || introDrainAt) return;
    introShowSetup = enterSetup;
    stopIntroStream();
    introDrainAt = getTime() + 0.2;
  }

  /** Try the optional card clip; an older firmware or missing clip keeps the original boot. */
  function startIntroVideo(): boolean {
    if (
      typeof Pip.videoStart !== 'function' ||
      typeof Pip.videoStop !== 'function' ||
      typeof Pip.streamPlaying !== 'function' ||
      typeof Pip.on !== 'function' ||
      typeof fs.statSync !== 'function'
    )
      return false;
    try {
      const file = fs.statSync(INTRO_VIDEO);
      if (!file || file.dir || !file.size) return false;
    } catch (error) {
      return false;
    }
    // Do not replace a stream belonging to something else. Leave the app
    // without drawing if the firmware still reports an older active video.
    const existingVideo = videoActive();
    if (existingVideo === undefined) return false;
    if (existingVideo) {
      hasRenderError = true;
      return true;
    }
    h.clear();
    h.flip();
    pauseFirmwareBlit();
    introPlaying = true;
    introStartedAt = getTime();
    try {
      Pip.on('videoStopped', onIntroVideoStopped);
      introListenerRegistered = true;
      Pip.videoStart(INTRO_VIDEO, { x: 40, y: 27 });
      introHadVideo = videoActive() === true;
    } catch (error) {
      requestIntroStop(false);
    }
    return true;
  }

  /** Wait for a confirmed decoder stop before allocating C draw buffers. */
  function updateIntroVideo(now: number): void {
    const active = videoActive();
    if (active === true) introHadVideo = true;
    if (!introDrainAt) {
      if (
        introEnded ||
        (now - introStartedAt > 0.45 && active === false) ||
        now - introStartedAt > 6
      )
        requestIntroStop(introHadVideo);
      return;
    }
    if (now < introDrainAt) return;
    if (active !== false) {
      if (!introStopRetried && now - introDrainAt > 0.8) {
        introStopRetried = true;
        stopIntroStream();
      }
      if (now - introDrainAt > 2) {
        // A wedged decoder must not race the native renderer. Stop our
        // update loop; the physical mode button can still close the app.
        hasRenderError = true;
      }
      return;
    }
    introPlaying = false;
    initializeRenderer(introShowSetup);
  }

  /** Stop updates, restore display ownership and show a readable error. */
  function showRenderError(cause: Error): void {
    hasRenderError = true;
    cancelTick();
    if (introPlaying) {
      stopIntroStream();
      // Never draw an error panel over an active/unknown video.
      if (videoActive() !== false) return;
      introPlaying = false;
    }
    restoreFirmwareBlit();
    try {
      h.clear()
        .setColor(3)
        .setFontMonofonto16()
        .setFontAlign(-1, -1)
        .drawString('HAMCO COLOR ERROR', 12, 20)
        .drawString(
          String((cause && cause.message) || cause).substr(0, 45),
          12,
          60,
        )
        .drawString('LEAVE APP TO RETURN', 12, 100);
      h.flip();
    } catch (displayError) {}
  }

  /** Pass the bounded command buffers and changed row range to the native C renderer. */
  function flushDrawCommands(fromRow: number, toRow: number): void {
    let argumentAddress = E.getAddressOf(renderArguments, true),
      commandAddress = 0,
      textAddress = 0,
      scratchAddress = 0,
      bufferAddress: number;
    if (usesFirmwareBuffer) {
      bufferAddress = E.getAddressOf(h.buffer, true);
      if (bufferAddress) {
        commandAddress = bufferAddress;
        textAddress = bufferAddress + MAX_DRAW_COMMANDS * 16;
        scratchAddress = textAddress + MAX_TEXT_BYTES;
      }
    } else {
      commandAddress = E.getAddressOf(drawCommands.buffer as ArrayBuffer, true);
      textAddress = E.getAddressOf(textBytes, true);
      scratchAddress = E.getAddressOf(pixelScratch, true);
    }
    if (!argumentAddress || !commandAddress || !textAddress || !scratchAddress)
      throw new Error('NATIVE RAM UNAVAILABLE');
    // Native argument table: command storage/count, text storage/count,
    // scratch storage/word capacity, first row and exclusive last row.
    renderArguments[0] = commandAddress;
    renderArguments[1] = commandCount;
    renderArguments[2] = textAddress;
    renderArguments[3] = textByteCount;
    renderArguments[4] = scratchAddress;
    renderArguments[5] = SCRATCH_WORDS;
    renderArguments[6] = fromRow;
    renderArguments[7] = toRow;
    let renderedCommands = nativeRenderer(
      fromRow === 0 && toRow === 320 ? 0 : 2,
      argumentAddress,
      0,
    );
    if (renderedCommands !== commandCount)
      throw new Error('RENDER ' + renderedCommands);
    Pip.lastFlip = getTime() + 1000000;
  }

  /** Rebuild the command list and render an even-aligned full screen or partial strip. */
  function redraw(fromRow?: number, toRow?: number): void {
    if (isClosed || hasRenderError) return;
    try {
      firstDrawRow = fromRow === undefined ? 0 : fromRow & ~1;
      lastDrawRow = toRow === undefined ? 320 : (toRow + 1) & ~1;
      beginFrame();
      drawCurrentScreen();
      flushDrawCommands(firstDrawRow, lastDrawRow);
    } catch (e) {
      showRenderError(e);
    }
  }

  /** Update the game clock and redraw only the parts that changed; schedule the next update. */
  function onTick(): void {
    tickTimer = 0;
    if (isClosed || hasRenderError) return;
    try {
      if (introPlaying) {
        updateIntroVideo(getTime());
        if (!isClosed && !hasRenderError) tickTimer = setTimeout(onTick, 80);
        return;
      }
      const previousScreen = currentScreen,
        previousPuzzle = puzzleIndex,
        previousFaults = faultCount,
        previousAnimatedCount = animatedTileCount,
        previousMessage = statusMessage,
        previousHighlights = highlightedTiles,
        previousSeconds = remainingSeconds;
      if (updateGameClock(getTime())) {
        if (
          currentScreen === Screen.puzzle &&
          previousScreen === currentScreen &&
          previousPuzzle === puzzleIndex &&
          previousFaults === faultCount
        ) {
          const boardChanged =
            previousAnimatedCount !== animatedTileCount ||
            previousMessage !== statusMessage ||
            previousHighlights !== highlightedTiles;
          const timeChanged = previousSeconds !== remainingSeconds;
          if (boardChanged && timeChanged) redraw(64, 300);
          else if (boardChanged) redraw(132, 300);
          else if (timeChanged) redraw(64, 128);
        } else redraw();
      }
      tickTimer = setTimeout(onTick, 80);
    } catch (e) {
      showRenderError(e);
    }
  }

  /** Dispatch wheel input and repaint only affected puzzle rows when possible. */
  function handleWheel(
    wheel: number,
    direction: KnobDirection,
    longPress?: boolean,
  ): void {
    const previousScreen = currentScreen,
      previousRow = cursorRow,
      previousColumn = cursorColumn;
    if (currentScreen === Screen.puzzle && isAnimatingRoute) return;
    handleScreenInput(wheel, direction, longPress);
    if (currentScreen === Screen.puzzle && previousScreen === currentScreen) {
      if (direction && !longPress) {
        if (previousRow === cursorRow && previousColumn === cursorColumn)
          return;
        redraw(
          142 + Math.min(previousRow, cursorRow) * 33,
          174 + Math.max(previousRow, cursorRow) * 33,
        );
      } else redraw(132, 300);
    } else redraw();
  }

  /** Handle left-wheel rotation, press and hold events. */
  function onLeftWheel(direction: KnobDirection, longPress?: boolean): void {
    if (isClosed || hasRenderError) return;
    try {
      if (introPlaying) {
        if (!direction && !longPress) requestIntroStop(true);
        return;
      }
      handleWheel(1, direction, longPress);
    } catch (e) {
      showRenderError(e);
    }
  }

  /** The right wheel rotates only; ignore simulated press or hold events. */
  function onRightWheel(direction: KnobDirection, longPress?: boolean): void {
    if (isClosed || hasRenderError || introPlaying || !direction || longPress)
      return;
    try {
      handleWheel(2, direction);
    } catch (e) {
      showRenderError(e);
    }
  }

  /** Release native buffers, stop audio, remove listeners and return display control to the firmware. */
  function removeApp(): void {
    if (isClosed) return;
    isClosed = true;
    cancelTick();
    let safeToFlip =
      typeof Pip.streamPlaying !== 'function' || videoActive() !== true;
    if (introPlaying) {
      stopIntroStream();
      safeToFlip = videoActive() === false;
      introPlaying = false;
    }
    restoreFirmwareBlit();
    if (leftInputRegistered) {
      Pip.removeListener('knob1', onLeftWheel);
      leftInputRegistered = false;
    }
    if (rightInputRegistered) {
      Pip.removeListener('knob2', onRightWheel);
      rightInputRegistered = false;
    }

    nativeRenderer = undefined as never;
    drawCommands = undefined as never;
    textBytes = undefined as never;
    pixelScratch = undefined as never;
    renderArguments = undefined as never;

    try {
      Pip.audioStop();
    } catch (e) {}
    if (safeToFlip) {
      try {
        h.clear();
        Pip.lastFlip = 0;
        h.flip();
      } catch (e) {}
    }
  }

  /** Allocate the existing native buffers only after the decoder is stopped. */
  function initializeRenderer(enterSetup: boolean): void {
    if (!E.nativeCall || !E.getAddressOf)
      throw new Error('NATIVE API REQUIRED');
    try {
      E.defrag();
    } catch (e) {}
    let rendererBinary = fs.readFileSync(APP_DIRECTORY + '/RENDER.BIN');
    if (
      !rendererBinary ||
      rendererBinary.length < 32 ||
      rendererBinary.length > 16384
    )
      throw new Error('RENDER.BIN MISSING');
    nativeRenderer = E.nativeCall(1, 'int(int,int,int)', rendererBinary);
    rendererBinary = undefined as never;
    let requiredBytes =
      MAX_DRAW_COMMANDS * 16 + MAX_TEXT_BYTES + SCRATCH_WORDS * 2;
    try {
      if (
        h.buffer &&
        h.buffer.byteLength >= requiredBytes &&
        E.getAddressOf(h.buffer, true)
      ) {
        drawCommands = new Int16Array(h.buffer, 0, MAX_DRAW_COMMANDS * 8);
        textBytes = new Uint8Array(
          h.buffer,
          MAX_DRAW_COMMANDS * 16,
          MAX_TEXT_BYTES,
        );
        if (
          drawCommands.length === MAX_DRAW_COMMANDS * 8 &&
          textBytes.length === MAX_TEXT_BYTES
        )
          usesFirmwareBuffer = true;
      }
    } catch (e) {
      usesFirmwareBuffer = false;
    }
    if (!usesFirmwareBuffer) {
      drawCommands = new Int16Array(MAX_DRAW_COMMANDS * 8);
      textBytes = new Uint8Array(MAX_TEXT_BYTES);
      pixelScratch = new Uint16Array(SCRATCH_WORDS);
    }
    renderArguments = new Int32Array(8);
    pauseFirmwareBlit();
    if (enterSetup) {
      currentScreen = Screen.setup;
      lastMotionDisplay = '';
      nextMotionSampleAt = 0;
      updateMotionReadout(getTime());
    }
    bootStartedAt = getTime();
    redraw();
  }

  /** Register input before starting the optional skippable video. */
  function initializeApp(): void {
    tickTimer = 0;
    if (isClosed) return;
    try {
      Pip.onExclusive('knob1', onLeftWheel);
      leftInputRegistered = true;
      Pip.onExclusive('knob2', onRightWheel);
      rightInputRegistered = true;
      if (!startIntroVideo()) initializeRenderer(false);
      if (!hasRenderError) tickTimer = setTimeout(onTick, 80);
    } catch (e) {
      showRenderError(e);
    }
  }

  // Start only after every helper and handler has been declared.
  tickTimer = setTimeout(initializeApp, 0);
  return {
    id: 'HAMDEFUS',
    notDefault: true,
    fullscreen: true,
    remove: removeApp,
  };
});
