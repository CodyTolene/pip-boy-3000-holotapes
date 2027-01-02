// PIP-CO Startup Systems: the menu. Pick a startup (Special, Faction, NPC, Fallout OS and Custom Bootup categories); the choice is saved in SELECT.JSON and the runtime (STARTUP_RUNTIME.JS) plays it when the Pip-Boy wakes.
// Pressing the wheel on a startup opens its own small screen: Preview (plays the startup now; any turn or press of the wheel stops it), Select (makes it the startup) and Back.
// Every startup is a video the Pip-Boy plays itself, in its own display colour: 0 VAULTGIRL.AVI, 1 ENCLAVE_PHASE_2.AVI, 2 ROBCO_INDUSTRIES.AVI, 3 VAULT_TEC_INDUSTRIES.AVI, 4 WEST_TEK.AVI, 5 GENERAL_ATOMICS_INTERNATIONAL.AVI, 6 HALLUCIGEN.AVI, 7 DEATHCLAW_GIRL.AVI, 8 MISTER_HANDY.AVI, 9 MISTER_UHHH_HANDY.AVI, 10 SEXY_VAULT_GIRL.AVI, 11 YES_MAN.AVI, 12 BROTHERHOOD_OF_STEEL.AVI, 13 MINUTEMEN.AVI, 14 INSTITUTE.AVI, 15 MOTHMAN.AVI, 16 VAULT_TEC.AVI, 17 NCR.AVI, 18 CAESARS_LEGION.AVI, 19 RAILROAD.AVI, 20 GREAT_KHANS.AVI, 21 GUNNERS.AVI, 22 KINGS.AVI, 23 TUNNEL_SNAKES.AVI, 24 CLASSIC_MRHOUSE.AVI, 25 CLASSIC_MRHOUSE_ANIMATED.AVI, 26 CLASSIC_MRHOUSE_FULLY_ANIMATED.AVI, 27 DOGMEAT.AVI, 28 MRHOUSE_TV.AVI, 29 POSEIDON_ENERGY.AVI, 30 MASS_FUSION.AVI, 31 RED_ROCKET.AVI, 32 CHRYSLUS_MOTORS.AVI, 33 NUKA_COLA.AVI, 34 ABRAXODYNE.AVI, 35 SUPER_DUPER_MART.AVI, 36 PULOWSKI_PRESERVATION_SERVICES.AVI; no slot is left unused. Any other AVI file in the folder is a custom bootup: the menu finds them itself, lists them (sorted by name) under Custom Bootups and gives them the numbers 37, 38, 39 ... (at most 30); a custom one is saved in SELECT.JSON as {"startup":N,"file":"NAME.AVI"}.
// bootupSeconds is the length of each built-in video in seconds (every slot from 0 to 36 is used); it has to be updated when a video changes length. A custom video's length is read from its AVI header when its screen is opened.
(function (): HolotapeApp {
  var fs = require('fs'),
    basePath = 'HOLO/STARTUP_ANIMATIONS/',
    selectionPath = basePath + 'SELECT.JSON',
    COUNT = 37,
    MAXCUSTOM = 30,
    ROWS = 8,
    bootupFiles = [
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
    ],
    bootupLabels = [
      'Vault Girl',
      'Enclave Phase 2',
      'RobCo Industries',
      'Vault-Tec Industries',
      'West Tek',
      'General Atomics International',
      'Hallucigen',
      'Deathclaw Girl',
      'Mister Handy',
      'Mister uhhh Handy?',
      'Sexy Vault Girl',
      'Yes Man',
      'Brotherhood of Steel',
      'The Minutemen',
      'The Institute',
      'Mothman',
      'Vault-Tec',
      'NCR',
      "Caesar's Legion",
      'The Railroad',
      'Great Khans',
      'Gunners',
      'The Kings',
      'Tunnel Snakes',
      'Classic Mr. House',
      'Classic Mr. House Animated',
      'Classic Mr. House Fully Animated',
      'Dogmeat',
      'Mr. House (TV Show)',
      'Poseidon Energy',
      'Mass Fusion',
      'Red Rocket',
      'Chryslus Motors',
      'Nuka-Cola',
      'Abraxodyne',
      'Super-Duper Mart',
      'Pulowski Preservation Services',
    ],
    bootupSeconds = new Uint8Array([
      11, 40, 23, 23, 23, 23, 23, 17, 20, 21, 12, 17, 19, 16, 15, 18, 17, 16,
      14, 15, 14, 14, 16, 15, 19, 21, 20, 18, 18, 23, 23, 23, 23, 23, 23, 23,
      23,
    ]),
    categoryMembers = [
      [0, 7, 8, 9, 10],
      [1, 12, 13, 14, 17, 18, 19, 20, 21, 22, 23, 15, 16],
      [24, 25, 26, 27, 28, 11],
      [2, 3, 4, 5, 6, 29, 30, 31, 32, 33, 34, 35, 36],
      [],
    ];

  var installedBootups = new Uint8Array(COUNT + MAXCUSTOM),
    activeStartup = -1,
    currentCategory = 0,
    selectedRow = 0,
    firstVisibleRow = 0,
    panelStartup = -1, // the startup whose own screen (Preview / Select / Back) is open, or -1
    panelRow = 0,
    panelInfo!: PipCoVideoInfo, // [x, y, seconds] of the video on that screen
    previewing = 0,
    previewTimer = 0,
    settleTimer = 0,
    holdTimer = 0,
    closed = 0,
    inputAttached = 0,
    titleImage: GraphicsImageObject | undefined;

  function stopLegacyRuntime(): void {
    var names = [
        '__PipCoStartupRuntimeV210',
        '__PipCoStartupRuntimeV202',
        '__PipCoStartupRuntimeV2',
        '__PIPCO_RT',
      ],
      i!: number;
    for (i = 0; i < names.length; i++) {
      try {
        if (global[names[i]]) (global[names[i]] as PipCoRuntimeHook).restore();
      } catch (error) {
        // an older runtime that cannot restore itself is left alone
      }
    }
  }

  function cancelWakeWatcher(): void {
    var names = ['__PipCoStartupWakeV220', '__PipCoStartupWakeV210'],
      i!: number;
    for (i = 0; i < names.length; i++) {
      try {
        if (global[names[i]]) (global[names[i]] as PipCoWakeHook).cancel();
      } catch (error) {
        // nothing to cancel
      }
    }
  }

  function readSelection(): number {
    var data!: PipCoSelection, startupIndex!: number;
    try {
      data = JSON.parse(fs.readFileSync(selectionPath));
      startupIndex = data.startup | 0;
      startupIndex =
        typeof data.file === 'string'
          ? bootupFiles.indexOf(data.file, COUNT)
          : startupIndex >= COUNT
            ? -1
            : startupIndex; // a custom bootup is found again by its file name (whatever number it was saved with)
      return startupIndex >= -1 && startupIndex < COUNT + MAXCUSTOM
        ? startupIndex
        : -1;
    } catch (error) {
      return -1;
    }
  }

  function saveSelection(startupIndex: number): 0 | 1 {
    try {
      fs.writeFileSync(
        selectionPath,
        startupIndex >= COUNT
          ? '{"startup":' +
              startupIndex +
              ',"file":' +
              JSON.stringify(bootupFiles[startupIndex]) +
              '}'
          : '{"startup":' + startupIndex + '}',
      );
      activeStartup = startupIndex;
      return 1;
    } catch (error) {
      return 0;
    }
  }

  function hasFile(name: string): 0 | 1 {
    return fs.statSync(basePath + name) ? 1 : 0;
  }

  // the folder's file names: written without the closing slash first (the way the other Pip-Boy apps read a folder), then with it; empty if neither works
  function listFolder(): string[] {
    var spellings = [basePath.slice(0, -1), basePath],
      spellingIndex!: number,
      list!: string[];
    for (spellingIndex = 0; spellingIndex < spellings.length; spellingIndex++) {
      try {
        list = fs.readdir(spellings[spellingIndex]);
        if (list && list.length) return list;
      } catch (error) {
        // try the next spelling
      }
    }
    return [];
  }

  function scanInstalledBootups(): void {
    var startupIndex!: number,
      names: number[] | string[] = [],
      known: Record<string, number> = {},
      custom!: string[],
      name!: string;
    for (startupIndex = 0; startupIndex < COUNT; startupIndex++) {
      installedBootups[startupIndex] = bootupFiles[startupIndex]
        ? hasFile(bootupFiles[startupIndex])
        : 0;
      known[bootupFiles[startupIndex].toUpperCase()] = 1;
    }
    // every other AVI in the folder is a custom bootup: sorted by name, at most MAXCUSTOM, named after its file
    names = listFolder();
    custom = names
      .filter(function (fileName: string): boolean {
        var upper = fileName.toUpperCase();
        return (
          upper.slice(-4) === '.AVI' &&
          !known[upper] &&
          fileName.charAt(0) !== '.'
        );
      })
      .sort(function (a: string, b: string): number {
        a = a.toUpperCase();
        b = b.toUpperCase();
        return a < b ? -1 : a > b ? 1 : 0;
      })
      .slice(0, MAXCUSTOM);
    names = [];
    for (startupIndex = 0; startupIndex < custom.length; startupIndex++) {
      name = custom[startupIndex];
      bootupFiles[COUNT + startupIndex] = name;
      bootupLabels[COUNT + startupIndex] = name
        .slice(0, -4)
        .split('_')
        .join(' ')
        .slice(0, 30);
      installedBootups[COUNT + startupIndex] = 1;
      (names as number[]).push(COUNT + startupIndex);
    }
    categoryMembers[4] = names as number[];
  }

  // a custom video's own size and length, from its AVI header (the size at 64 and 68, the frame count at 48, microseconds a frame at 32): [x, y, seconds] with the picture centred on the screen; undefined if the header cannot be read
  function u24(text: string, offset: number): number {
    return (
      text.charCodeAt(offset) |
      (text.charCodeAt(offset + 1) << 8) |
      (text.charCodeAt(offset + 2) << 16)
    );
  }

  function readVideoInfo(name: string): PipCoVideoInfo | undefined {
    var file!: EspruinoFile, header!: string, width!: number, height!: number;
    try {
      file = E.openFile(basePath + name, 'r');
      header = file.read(72) as string;
    } catch (error) {
      // a file that cannot be read has no info
    }
    try {
      if (file) file.close();
    } catch (error) {
      // already closed
    }
    if (
      !header ||
      header.length < 72 ||
      header.substr(0, 4) !== 'RIFF' ||
      header.substr(8, 4) !== 'AVI ' ||
      header.substr(24, 4) !== 'avih'
    )
      return;
    width = u24(header, 64);
    height = u24(header, 68);
    if (!width || !height || width > 480 || height > 320) return;
    return [
      (480 - width) >> 1,
      (320 - height) >> 1,
      Math.round((u24(header, 48) * u24(header, 32)) / 1e6),
    ];
  }

  function countInstalledInCategory(categoryNumber: number): number {
    var members = categoryMembers[categoryNumber - 1],
      memberIndex!: number,
      count = 0;
    for (memberIndex = 0; memberIndex < members.length; memberIndex++) {
      if (installedBootups[members[memberIndex]]) count++;
    }
    return count;
  }

  function startupIndexAt(
    categoryNumber: number,
    visibleIndex: number,
  ): number {
    var members = categoryMembers[categoryNumber - 1],
      memberIndex!: number,
      installedIndex = 0;
    for (memberIndex = 0; memberIndex < members.length; memberIndex++) {
      if (installedBootups[members[memberIndex]]) {
        if (installedIndex === visibleIndex) return members[memberIndex];
        installedIndex++;
      }
    }
    return -1;
  }

  function mainMenuCount(): number {
    var count = 2,
      categoryNumber!: number;
    for (categoryNumber = 1; categoryNumber < 6; categoryNumber++) {
      if (countInstalledInCategory(categoryNumber)) count++;
    }
    return count;
  }

  function mainMenuCategoryAt(rowIndex: number): number {
    var cursor = 0;
    if (rowIndex === cursor++) return -1;
    if (countInstalledInCategory(1) && rowIndex === cursor++) return 1;
    if (countInstalledInCategory(2) && rowIndex === cursor++) return 2;
    if (countInstalledInCategory(3) && rowIndex === cursor++) return 3;
    if (countInstalledInCategory(4) && rowIndex === cursor++) return 4;
    if (countInstalledInCategory(5) && rowIndex === cursor++) return 5;
    return 0;
  }

  function mainMenuLabel(categoryNumber: number): string {
    if (categoryNumber === -1) return 'Default Bootup';
    if (categoryNumber === 1) return 'Special Bootups';
    if (categoryNumber === 2) return 'Faction Bootups';
    if (categoryNumber === 3) return 'NPC Bootups';
    if (categoryNumber === 4) return 'Fallout OS';
    if (categoryNumber === 5) return 'Custom Bootups';
    return '< Back';
  }

  // ---------------------------------------------------------------- drawing
  // The look of PIP-CO Idle Frameworks: the logo and what is enabled on the left, the list on the right, a scroll bar at the edge.
  // All text is Monofonto16 (colour 3 is the brightest, 2 and 1 are dimmer).

  function put(
    x: number,
    y: number,
    text: string,
    color: number,
    align?: number,
  ): void {
    h.setColor(color)
      .setFontMonofonto16()
      .setFontAlign(align || -1, -1)
      .drawString(text, x, y);
  }

  function mmss(seconds: number): string {
    return Math.floor(seconds / 60) + ':' + ('0' + (seconds % 60)).slice(-2);
  }

  // a row of the right side: the chosen row gets the Pip-Boy's own shaded box and keeps its bright text; "right" is a dim count at the end of the row
  function drawRow(
    y: number,
    text: string,
    selected: boolean,
    right?: string,
  ): void {
    if (selected) Pip.shadeBox(194, y - 4, 460, y + 22);
    put(200, y, text, 3);
    if (right) put(452, y, right, selected ? 3 : 2, 1);
  }

  // the scroll bar at the right edge: a dim track and a bright block that shows which part of the list is on the screen
  function drawScroll(
    totalRows: number,
    firstRow: number,
    visibleRows: number,
  ): void {
    var thumb!: number, top!: number;
    if (totalRows <= visibleRows) return;
    thumb = Math.max(20, Math.floor((270 * visibleRows) / totalRows));
    top =
      16 + Math.floor(((270 - thumb) * firstRow) / (totalRows - visibleRows));
    h.setColor(1).fillRect(467, 16, 471, 286);
    h.setColor(3).fillRect(465, top, 473, top + thumb - 1);
  }

  // the left side: the logo, which bootup is enabled (a long name takes two lines), the length of the startup in view, and where you are in the list
  function drawLeft(length: string, counter: string): void {
    var name =
        activeStartup < 0 ? 'Default Bootup' : bootupLabels[activeStartup],
      cut!: number;
    h.clear();
    if (titleImage) h.setColor(3).drawImage(titleImage, 6, 6);
    h.setColor(2).drawLine(188, 12, 188, 308);
    put(12, 118, 'Bootup Enabled:', 2);
    if (name.length > 21) {
      cut = name.lastIndexOf(' ', 21);
      if (cut < 1) cut = 21;
      put(12, 138, name.slice(0, cut), 3);
      put(
        12,
        156,
        name.slice(name.charAt(cut) === ' ' ? cut + 1 : cut).slice(0, 21),
        3,
      );
    } else {
      put(12, 138, name, 3);
    }
    if (length) {
      put(12, 196, 'Length', 2);
      put(12, 216, length, 3);
    }
    if (counter) put(12, 288, counter, 3);
  }

  function drawMain(): void {
    var totalRows = mainMenuCount(),
      rowIndex!: number,
      categoryNumber!: number;
    drawLeft('', selectedRow + 1 + ' of ' + totalRows);
    for (rowIndex = 0; rowIndex < totalRows; rowIndex++) {
      categoryNumber = mainMenuCategoryAt(rowIndex);
      drawRow(
        20 + rowIndex * 30,
        mainMenuLabel(categoryNumber),
        selectedRow === rowIndex,
        categoryNumber > 0 ? '' + countInstalledInCategory(categoryNumber) : '',
      );
    }
  }

  function drawList(): void {
    var itemCount = countInstalledInCategory(currentCategory),
      totalRows = itemCount + 1,
      visibleRow!: number,
      rowIndex!: number,
      startupIndex!: number;

    startupIndex =
      selectedRow < itemCount
        ? startupIndexAt(currentCategory, selectedRow)
        : -1;
    drawLeft(
      startupIndex >= 0 && startupIndex < COUNT && bootupSeconds[startupIndex]
        ? mmss(bootupSeconds[startupIndex])
        : '',
      selectedRow + 1 + ' of ' + totalRows,
    );
    put(200, 20, mainMenuLabel(currentCategory), 3);
    h.setColor(2).drawLine(194, 46, 460, 46);
    if (selectedRow < firstVisibleRow) firstVisibleRow = selectedRow;
    if (selectedRow >= firstVisibleRow + ROWS)
      firstVisibleRow = selectedRow - ROWS + 1;
    firstVisibleRow = E.clip(firstVisibleRow, 0, Math.max(0, totalRows - ROWS));

    for (
      visibleRow = 0;
      visibleRow < ROWS && firstVisibleRow + visibleRow < totalRows;
      visibleRow++
    ) {
      rowIndex = firstVisibleRow + visibleRow;
      drawRow(
        60 + visibleRow * 30,
        rowIndex < itemCount
          ? bootupLabels[startupIndexAt(currentCategory, rowIndex)]
          : '< Back',
        selectedRow === rowIndex,
      );
    }
    drawScroll(totalRows, firstVisibleRow, ROWS);
  }

  // the screen of one startup: its name, and Preview / Select / Back (its length is on the left)
  function drawPanel(): void {
    var seconds = panelInfo[2],
      rowIndex!: number;

    drawLeft(seconds ? mmss(seconds) : '-:--', '');
    put(200, 20, bootupLabels[panelStartup], 3);
    h.setColor(2).drawLine(194, 46, 460, 46);
    for (rowIndex = 0; rowIndex < 3; rowIndex++) {
      drawRow(
        60 + rowIndex * 40,
        rowIndex === 0 ? 'Preview' : rowIndex === 1 ? 'Select' : '< Back',
        panelRow === rowIndex,
      );
    }
    put(200, 200, 'Turn or press the wheel', 2);
    put(200, 218, 'to stop a preview', 2);
  }

  function drawMenu(): void {
    if (panelStartup >= 0) drawPanel();
    else if (currentCategory) drawList();
    else drawMain();
  }

  // ---------------------------------------------------------------- preview

  // While a video plays, the Pip-Boy's own screen refresh (it blits the screen every 50 ms) is held back: otherwise it can draw the blank screen over the video (flicker, or a black picture with the sound playing).
  // This is the same hold that the Pip-Boy's other video apps use. The video's own drawing is not touched.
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
    if (holdTimer) {
      clearInterval(holdTimer);
      holdTimer = 0;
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

  function dropPreviewHooks(): void {
    if (previewTimer) {
      clearTimeout(previewTimer);
      previewTimer = 0;
    }
    try {
      Pip.removeListener('videoStopped', endPreview);
    } catch (error) {
      // it was never attached
    }
  }

  // the video is over, or the wheel was used: stop it, give the video layer a moment, then show the startup's screen again with the cursor on Select
  function endPreview(): void {
    if (!previewing) return;
    previewing = 0;
    dropPreviewHooks();
    stopMedia();
    h.reset().setClipRect(0, 0, 479, 319);
    panelRow = 1;
    settleTimer = setTimeout(function (): void {
      settleTimer = 0;
      if (closed) return;
      drawMenu();
      h.flip();
    }, 160);
  }

  function startPreview(): void {
    var seconds = panelInfo[2];
    stopMedia();
    h.clear();
    h.flip();
    holdScreen();
    holdTimer = setInterval(holdScreen, 50);
    try {
      Pip.videoStart(basePath + bootupFiles[panelStartup], {
        x: panelInfo[0],
        y: panelInfo[1],
      });
    } catch (error) {
      releaseScreen();
      drawMenu();
      h.flip();
      return;
    }
    previewing = 1;
    try {
      Pip.on('videoStopped', endPreview);
    } catch (error) {
      // the timer below ends the preview instead
    }
    previewTimer = setTimeout(endPreview, (seconds ? seconds + 3 : 60) * 1000);
  }

  // ---------------------------------------------------------------- leaving

  function loadWakeWatcher(): void {
    var sourceCode: string | 0 = 0,
      wakeFactory: (() => void) | 0 = 0;
    if (activeStartup < 0 || global.__PipCoStartupRuntimeV220) return;
    try {
      process.memory(true);
      E.defrag(); // one clean-up here, as the menu goes away: the loader is read from a tidy memory
      sourceCode = fs.readFileSync(basePath + 'STARTUP_WAKE.JS');
      wakeFactory = new Function('return ' + sourceCode)() as () => void; // not eval(): an eval inside this function would keep the whole menu's code alive for the rest of the session
      sourceCode = 0;
      wakeFactory();
      wakeFactory = 0;
      process.memory(true);
    } catch (error) {
      sourceCode = wakeFactory = 0;
    }
  }

  // ---------------------------------------------------------------- the wheel

  function onKnob1(direction: number): void {
    var lastRow!: number,
      categoryNumber!: number,
      categoryItemCount!: number,
      previousCategory!: number,
      rowIndex!: number,
      startupIndex!: number;

    if (previewing) {
      endPreview(); // any use of the wheel stops the preview
      return;
    }
    if (settleTimer) return;

    if (direction) {
      if (panelStartup >= 0) {
        panelRow = (panelRow + (direction > 0 ? 1 : 2)) % 3;
      } else {
        lastRow = currentCategory
          ? countInstalledInCategory(currentCategory)
          : mainMenuCount() - 1;
        selectedRow += direction > 0 ? 1 : -1;
        if (selectedRow < 0) selectedRow = lastRow;
        if (selectedRow > lastRow) selectedRow = 0;
      }
      Pip.playSound('SCROLL');
      drawMenu();
      return;
    }

    Pip.playSound('SELECT');

    if (panelStartup >= 0) {
      if (panelRow === 0) {
        startPreview();
        return;
      }
      if (panelRow === 1 && !saveSelection(panelStartup)) return;
      panelStartup = -1; // Select goes back to the list, where the left side now shows this startup as enabled
      drawMenu();
      return;
    }

    if (!currentCategory) {
      categoryNumber = mainMenuCategoryAt(selectedRow);
      if (!categoryNumber) {
        Pip.changeMenu('MISC.JS');
        return;
      }
      if (categoryNumber === -1) {
        if (saveSelection(-1)) {
          cancelWakeWatcher();
          if (global.__PipCoStartupRuntimeV220) {
            global.__PipCoStartupRuntimeV220.restore();
          }
          drawMenu();
        }
        return;
      }
      currentCategory = categoryNumber;
      selectedRow = 0;
      firstVisibleRow = 0;
      drawMenu();
      return;
    }

    categoryItemCount = countInstalledInCategory(currentCategory);
    if (selectedRow === categoryItemCount) {
      previousCategory = currentCategory;
      currentCategory = 0;
      selectedRow = 0;
      for (rowIndex = 0; rowIndex < mainMenuCount(); rowIndex++) {
        if (mainMenuCategoryAt(rowIndex) === previousCategory) {
          selectedRow = rowIndex;
          break;
        }
      }
      firstVisibleRow = 0;
      drawMenu();
      return;
    }

    startupIndex = startupIndexAt(currentCategory, selectedRow);
    if (startupIndex >= 0) {
      panelStartup = startupIndex;
      panelRow = 0;
      panelInfo =
        startupIndex < COUNT
          ? [0, 0, bootupSeconds[startupIndex]]
          : readVideoInfo(bootupFiles[startupIndex]) || [0, 0, 0];
      drawMenu();
    }
  }

  function removeApp(): void {
    if (closed) return;
    closed = 1;
    if (previewing) {
      previewing = 0;
      dropPreviewHooks();
      stopMedia();
    }
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = 0;
    }
    if (inputAttached) {
      Pip.removeListener('knob1', onKnob1);
      inputAttached = 0;
    }
    h.clear();
    installedBootups = undefined as never; // let go of the list: nothing reads it again
    titleImage = undefined;
    if (activeStartup >= 0 && !global.__PipCoStartupRuntimeV220)
      loadWakeWatcher(); // that does the clean-up
    else process.memory(true);
  }

  var coldSession = !(
    global.__PipCoStartupSessionV220 ||
    global.__PipCoStartupRuntimeV220 ||
    global.__PipCoStartupWakeV220
  );

  global.__PipCoStartupSessionV220 = 1;
  cancelWakeWatcher();
  stopLegacyRuntime();
  scanInstalledBootups();
  activeStartup = readSelection();
  if (coldSession && activeStartup !== -1) saveSelection(-1);
  if (activeStartup >= 0 && !installedBootups[activeStartup]) saveSelection(-1);

  try {
    titleImage = {
      width: 176,
      height: 98,
      bpp: 1,
      transparent: 0,
      buffer: fs.readFileSync(basePath + 'TITLE.BIN'),
    };
  } catch (error) {
    titleImage = undefined;
  }

  try {
    Pip.onExclusive('knob1', onKnob1);
    inputAttached = 1;
    drawMenu();
  } catch (error) {
    if (inputAttached) {
      Pip.removeListener('knob1', onKnob1);
      inputAttached = 0;
    }
    Pip.errorBox('PIP-CO Startup Systems\nUI INIT FAILED');
  }

  return {
    id: 'STARTUPANIMATIONS',
    notDefault: true,
    fullscreen: true,
    remove: removeApp,
  };
});
