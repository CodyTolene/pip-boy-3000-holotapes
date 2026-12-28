(function () {
  const fs = require('fs'),
    basePath = 'HOLO/FALLOUT_SCREENSAVER/',
    configPath = basePath + 'CONFIG.JSON',
    pipquariumModePath = basePath + 'PIPQMODE.CFG',
    mesmetronPath = 'HOLO/MESMETRON/',
    pipquariumPath = 'HOLO/PIPQUARIUM/',
    pipquariumSentinel = '@PIPQUARIUM',
    // The built-in screensavers next to PIP-BOY 3000, by the number they are saved as (enabled 2 and 3):
    // 3D PIP-PIPES and 3D PIP-BALL PIPES. (A saved 4 or 5, the old maze and flower box, is read as PIP-BOY 3000.)
    builtinKinds = ['@PIPES', '@PIPESB'];

  let config: PipCoIdleAppConfig,
    idleService: PipCoIdleService | undefined,
    providerNames: string[] = [],
    providerFiles: string[] = [],
    selectedProvider = 0,
    menuPage = 0,
    mainSelection = 0,
    mainScroll = 0,
    submenuIndex = -1,
    submenuSelection = 0,
    previewSubmenu = 0,
    configDirty = 0,
    appClosed = 0,
    previewOwned = 0,
    previewTimer = 0,
    pipquariumHandoff = 0,
    inputMask = 0,
    titleImage: PipCoIdleImage | undefined;

  function ignoreError(message: string): void {}

  function loadConfig(): PipCoIdleAppConfig {
    try {
      let savedConfig = JSON.parse(
        fs.readFileSync(configPath),
      ) as PipCoIdleAppConfig;
      return {
        enabled:
          savedConfig.enabled >= 2 && savedConfig.enabled <= 3
            ? savedConfig.enabled
            : savedConfig.enabled
              ? 1
              : 0,
        mesEnabled: savedConfig.mesEnabled ? 1 : 0,
        mesFile: savedConfig.mesFile || '',
      };
    } catch (error) {
      return { enabled: 0, mesEnabled: 0, mesFile: '' };
    }
  }

  function saveConfig(currentConfig: PipCoIdleAppConfig): void {
    try {
      fs.writeFileSync(
        configPath,
        JSON.stringify({
          enabled:
            currentConfig.enabled >= 2 && currentConfig.enabled <= 3
              ? currentConfig.enabled
              : currentConfig.enabled
                ? 1
                : 0,
          mesEnabled: currentConfig.mesEnabled ? 1 : 0,
          mesFile: currentConfig.mesFile || '',
        }),
      );
    } catch (error) {
      ignoreError('config save failed: ' + error);
    }
  }

  function loadFactory(fileName: string): PipCoIdleFactory {
    let sourceCode: string | 0 = 0,
      factory: PipCoIdleFactory | 0 = 0;
    process.memory(true);
    E.defrag();
    sourceCode = fs.readFileSync(basePath + fileName);
    factory = eval(sourceCode as string) as PipCoIdleFactory;
    sourceCode = 0;
    return factory as PipCoIdleFactory;
  }

  // WAKE.JS is made with new Function, not eval: functions made by eval keep the scope they were made in, so the
  // watcher would hold this whole file in memory for as long as it waits. This way it holds only itself.
  function startWakeWatcher(): void {
    let sourceCode: string | 0 = 0,
      wakeFactory: PipCoIdleFactory | 0 = 0;
    try {
      process.memory(true);
      E.defrag();
      sourceCode = fs.readFileSync(basePath + 'WAKE.JS');
      wakeFactory = new Function(
        'return ' + (sourceCode as string).split("'use strict';").join(''),
      )() as PipCoIdleFactory;
      sourceCode = 0;
      wakeFactory();
      wakeFactory = 0;
      process.memory(true);
    } catch (error) {
      sourceCode = 0;
      wakeFactory = 0;
      ignoreError('WAKE.JS failed: ' + error);
    }
  }

  function destroyExistingRuntime(): void {
    if (global.__PipCoIdleWake && global.__PipCoIdleWake.destroy) {
      try {
        global.__PipCoIdleWake.destroy();
      } catch (error) {
        ignoreError('existing wake cleanup failed: ' + error);
      }
    }
    if (global.__PipCoIdleService && global.__PipCoIdleService.destroy) {
      try {
        global.__PipCoIdleService.destroy();
      } catch (error) {
        ignoreError('existing service cleanup failed: ' + error);
      }
    }
  }

  function discoverProviders(): void {
    let sourceCode: string | 0 = 0,
      titleFactory: PipCoIdleFactory | 0 = 0,
      mesmetronTitle:
        | { items?: Array<{ name?: string; file?: string }> }
        | 0
        | undefined,
      mesmetronItems: Array<{ name?: string; file?: string }> | 0 | undefined,
      itemIndex!: number;

    // The built-in screensavers are offered when their file is on the card.
    try {
      if (fs.statSync(basePath + 'PIPESRUN.JS')) {
        providerNames.push('3D PIP-PIPES');
        providerFiles.push(builtinKinds[0]);
        providerNames.push('3D PIP-BALL PIPES');
        providerFiles.push(builtinKinds[1]);
      }
    } catch (error) {}

    try {
      sourceCode = fs.readFileSync(mesmetronPath + 'TITLE.JS');
      titleFactory = eval(sourceCode as string) as PipCoIdleFactory;
      sourceCode = 0;
      mesmetronTitle = (titleFactory as PipCoIdleFactory)() as {
        items?: Array<{ name?: string; file?: string }>;
      };
      titleFactory = 0;
      mesmetronItems =
        mesmetronTitle && mesmetronTitle.items ? mesmetronTitle.items : [];
      for (itemIndex = 0; itemIndex < mesmetronItems.length; itemIndex++) {
        // A listed file that is missing from the card is simply skipped.
        if (
          mesmetronItems[itemIndex] &&
          mesmetronItems[itemIndex].name &&
          mesmetronItems[itemIndex].file &&
          fs.statSync(mesmetronPath + mesmetronItems[itemIndex].file)
        ) {
          providerNames.push(String(mesmetronItems[itemIndex].name));
          providerFiles.push(String(mesmetronItems[itemIndex].file));
        }
      }
    } catch (error) {
      // Mesmetron is optional; a missing provider is not an Idle Framework failure.
    }
    sourceCode = titleFactory = mesmetronTitle = mesmetronItems = 0;

    if (fs.statSync(pipquariumPath + 'APP.JS')) {
      providerNames.push('Pipquarium');
      providerFiles.push(pipquariumSentinel);
    }
  }

  function resolveSelectedProvider(): void {
    let providerIndex!: number;
    if (config.enabled >= 2) {
      // a built-in screensaver was chosen: find its row (it is dropped when its file is gone)
      providerIndex = providerFiles.indexOf(builtinKinds[config.enabled - 2]);
      if (providerIndex >= 0) {
        selectedProvider = providerIndex + 1;
        idleService!.enabled = config.enabled;
        config.enabled = 0;
        return;
      }
      config.enabled = 0;
      idleService!.enabled = 0;
      configDirty = 1;
      return;
    }
    if (!config.mesEnabled || !config.mesFile) return;
    for (
      providerIndex = 0;
      providerIndex < providerFiles.length;
      providerIndex++
    ) {
      if (providerFiles[providerIndex] === config.mesFile) {
        selectedProvider = providerIndex + 1;
        return;
      }
    }
    config.mesEnabled = 0;
    config.mesFile = '';
    idleService!.providerEnabled = 0;
    idleService!.providerFile = '';
    configDirty = 1;
  }

  // Every text of the app is drawn by this one function (Monofonto16, level 3 is the brightest).
  function put(
    x: number,
    y: number,
    text: string | number,
    color: number,
  ): void {
    h.setColor(color)
      .setFontMonofonto16()
      .setFontAlign(-1, -1)
      .drawString(text, x, y);
  }

  function mainItemCount(): number {
    return providerNames.length + 3;
  }

  function mainItemLabel(index: number): string {
    if (index === 0) return 'PIP-BOY 3000';
    if (index === mainItemCount() - 1) return '< Back';
    if (index === mainItemCount() - 2) return 'Disable Screensaver';
    return providerNames[index - 1];
  }

  // The row above Back: every screensaver is switched off. When the app is left nothing is
  // enabled, so no wake watcher is started and the memory it would hold stays free (for Zion Trail, say).
  function disableScreensaver(): void {
    config.enabled = 0;
    selectedProvider = 0;
    idleService!.enabled = 0;
    idleService!.providerEnabled = 0;
    idleService!.providerFile = '';
    configDirty = 1;
    process.memory(true);
    E.defrag();
  }

  // The row that is switched on: 0 = PIP-BOY 3000, 1 and up = a row of the list, -1 = none.
  function enabledIndex(): number {
    return config.enabled ? 0 : selectedProvider ? selectedProvider : -1;
  }

  // A row of the right side; the chosen row is a bright bar with dark text.
  function drawRow(y: number, text: string, selected: boolean): void {
    if (selected) h.setColor(3).fillRect(206, y - 4, 444, y + 22);
    put(220, y, text, selected ? 0 : 3);
  }

  // The scroll bar at the right edge: a dim track, and a bright block that shows
  // which part of the list is on the screen.
  function drawScroll(count: number, first: number, shown: number): void {
    let thumb!: number, top!: number;
    if (count <= shown) return;
    thumb = Math.max(20, Math.floor((270 * shown) / count));
    top = 16 + Math.floor(((270 - thumb) * first) / (count - shown));
    h.setColor(1).fillRect(455, 16, 459, 286);
    h.setColor(3).fillRect(453, top, 461, top + thumb - 1);
  }

  function drawMenu(): void {
    const count = mainItemCount(),
      on = enabledIndex();
    let row!: number, index!: number;
    // left side: the logo, which screensaver is enabled, the wait time
    h.clear();
    if (titleImage) h.setColor(3).drawImage(titleImage, 8, 6);
    h.setColor(2).drawLine(196, 12, 196, 308);
    put(14, 118, 'Screensaver Enabled:', 2);
    put(14, 138, on < 0 ? 'NONE' : mainItemLabel(on), 3);
    put(14, 180, 'Wait Time', 2);
    put(14, 200, '2 Minutes', 3);
    if (menuPage === 0) {
      // right side: nine rows of the list
      if (mainSelection < mainScroll) mainScroll = mainSelection;
      if (mainSelection >= mainScroll + 9) mainScroll = mainSelection - 8;
      mainScroll = E.clip(mainScroll, 0, Math.max(0, count - 9));
      for (row = 0; row < 9 && mainScroll + row < count; row++) {
        index = mainScroll + row;
        drawRow(20 + row * 30, mainItemLabel(index), index === mainSelection);
      }
      put(14, 288, mainSelection + 1 + ' of ' + count, 3);
      drawScroll(count, mainScroll, 9);
      return;
    }
    // the screen of one screensaver
    put(220, 20, mainItemLabel(submenuIndex), 3);
    h.setColor(2).drawLine(206, 46, 444, 46);
    drawRow(
      60,
      'Idle: ' + (submenuIndex === on ? 'ENABLED' : 'DISABLED'),
      submenuSelection === 0,
    );
    drawRow(100, 'Preview Screensaver', submenuSelection === 1);
    drawRow(140, '< Back', submenuSelection === 2);
    put(220, 200, 'Wait Time: 2 Minutes', 2);
  }

  function launchPipquariumPreview(): void {
    if (pipquariumHandoff || appClosed) return;
    try {
      fs.writeFileSync(pipquariumModePath, '1');
    } catch (error) {
      ignoreError('Pipquarium preview handoff failed: ' + error);
      return;
    }
    pipquariumHandoff = 1;
    previewOwned = 0;
    setTimeout(function () {
      if (appClosed && !pipquariumHandoff) return;
      try {
        Pip.loadHolotape(basePath + 'PIPQRUN.JS');
      } catch (error) {
        pipquariumHandoff = 0;
        ignoreError('PIPQRUN.JS preview load failed: ' + error);
        Pip.errorBox('PIP-CO Idle Framework\nPIPQUARIUM LOAD FAILED');
      }
    }, 0);
  }

  function leavePreview(): void {
    if (previewTimer) {
      clearTimeout(previewTimer);
      previewTimer = 0;
    }
    previewOwned = 0;
    idleService!.stop(0);
    menuPage = 1;
    submenuIndex = previewSubmenu;
    submenuSelection = 1;
    drawMenu();
  }

  function onKnob1(direction: KnobDirection): void {
    let providerIndex!: number;
    if (idleService) idleService!.last = getTime();
    if (
      previewOwned ||
      (idleService && idleService!.active && idleService!.preview)
    ) {
      leavePreview();
      return;
    }

    if (menuPage === 0) {
      if (direction) {
        mainSelection += direction > 0 ? 1 : -1;
        if (mainSelection < 0) mainSelection = mainItemCount() - 1;
        if (mainSelection >= mainItemCount()) mainSelection = 0;
        Pip.playSound('SCROLL');
        drawMenu();
        return;
      }
      Pip.playSound('SELECT');
      if (mainSelection === mainItemCount() - 1) {
        Pip.changeMenu('MISC.JS');
        return;
      }
      if (mainSelection === mainItemCount() - 2) {
        disableScreensaver();
        drawMenu();
        return;
      }
      submenuIndex = mainSelection;
      menuPage = 1;
      submenuSelection = 0;
      drawMenu();
      return;
    }

    if (direction) {
      submenuSelection += direction > 0 ? 1 : -1;
      if (submenuSelection < 0) submenuSelection = 2;
      if (submenuSelection > 2) submenuSelection = 0;
      Pip.playSound('SCROLL');
      drawMenu();
      return;
    }

    if (submenuSelection !== 1) Pip.playSound('SELECT');
    if (submenuSelection === 2) {
      menuPage = 0;
      submenuIndex = -1;
      submenuSelection = 0;
      drawMenu();
      return;
    }

    if (submenuIndex === 0) {
      if (submenuSelection === 0) {
        config.enabled = config.enabled ? 0 : 1;
        if (config.enabled) selectedProvider = 0;
        idleService!.enabled = config.enabled;
        idleService!.providerEnabled = 0;
        idleService!.providerFile = '';
        configDirty = 1;
        drawMenu();
        return;
      }
      previewSubmenu = 0;
      previewOwned = 1;
      if (previewTimer) clearTimeout(previewTimer);
      previewTimer = setTimeout(function () {
        previewTimer = 0;
        if (!appClosed && !idleService!.active) {
          idleService!.play(1);
          if (!idleService!.active) previewOwned = 0;
        } else if (appClosed) {
          previewOwned = 0;
        }
      }, 120);
      return;
    }

    if (submenuSelection === 0) {
      if (selectedProvider === submenuIndex) {
        selectedProvider = 0;
        idleService!.enabled = 0;
        idleService!.providerEnabled = 0;
        idleService!.providerFile = '';
      } else {
        selectedProvider = submenuIndex;
        config.enabled = 0;
        providerIndex = builtinKinds.indexOf(providerFiles[submenuIndex - 1]);
        if (providerIndex >= 0) {
          idleService!.enabled = providerIndex + 2;
          idleService!.providerEnabled = 0;
          idleService!.providerFile = '';
        } else {
          idleService!.enabled = 0;
          idleService!.providerEnabled = 1;
          idleService!.providerFile = providerFiles[submenuIndex - 1];
        }
      }
      configDirty = 1;
      drawMenu();
      return;
    }

    previewSubmenu = submenuIndex;
    if (providerFiles[previewSubmenu - 1] === pipquariumSentinel) {
      launchPipquariumPreview();
      return;
    }
    previewOwned = 1;
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = setTimeout(function () {
      previewTimer = 0;
      if (!appClosed && !idleService!.active) {
        providerIndex = builtinKinds.indexOf(providerFiles[previewSubmenu - 1]);
        if (providerIndex >= 0) idleService!.play(1, providerIndex + 2);
        else idleService!.playProvider(1, providerFiles[previewSubmenu - 1]);
        if (!idleService!.active) previewOwned = 0;
      } else if (appClosed) {
        previewOwned = 0;
      }
    }, 120);
  }

  function onKnob2(): void {
    if (idleService) idleService!.last = getTime();
    if (
      previewOwned ||
      (idleService && idleService!.active && idleService!.preview)
    )
      leavePreview();
  }

  function releaseInputs(): void {
    if (inputMask & 1) {
      Pip.removeListener('knob1', onKnob1);
      inputMask &= ~1;
    }
    if (inputMask & 2) {
      Pip.removeListener('knob2', onKnob2);
      inputMask &= ~2;
    }
  }

  function claimInputs(): void {
    releaseInputs();
    Pip.onExclusive('knob1', onKnob1);
    inputMask |= 1;
    try {
      Pip.onExclusive('knob2', onKnob2);
      inputMask |= 2;
    } catch (error) {
      releaseInputs();
      throw error;
    }
  }

  function removeApp(): void {
    let shouldArmWake = 0,
      providerIndex!: number;
    if (appClosed) return;
    appClosed = 1;
    previewOwned = 0;
    if (previewTimer) {
      clearTimeout(previewTimer);
      previewTimer = 0;
    }
    releaseInputs();
    if (idleService) {
      idleService!.claimInputs = undefined;
      if (idleService!.active) idleService!.stop(0);
      if (configDirty) {
        providerIndex = selectedProvider
          ? builtinKinds.indexOf(providerFiles[selectedProvider - 1])
          : -1;
        if (providerIndex >= 0) {
          // a built-in screensaver is saved by its number
          config.enabled = providerIndex + 2;
          config.mesEnabled = 0;
          config.mesFile = '';
        } else {
          config.mesEnabled = selectedProvider ? 1 : 0;
          config.mesFile = selectedProvider
            ? providerFiles[selectedProvider - 1]
            : '';
        }
        idleService!.providerEnabled = config.mesEnabled;
        idleService!.providerFile = config.mesFile;
        saveConfig(config);
      }
      shouldArmWake = idleService!.enabled || idleService!.providerEnabled;
      idleService!.destroy();
      idleService = undefined;
    }
    providerNames = undefined as never;
    providerFiles = undefined as never;
    titleImage = undefined;
    h.clear();
    process.memory(true);
    E.defrag();
    if (shouldArmWake && !pipquariumHandoff) startWakeWatcher();
  }

  let coldSession = !global.__PipCoIdleSessionV120,
    serviceFactory: PipCoIdleFactory | 0 = 0;
  global.__PipCoIdleSessionV120 = 1;
  E.defrag();
  destroyExistingRuntime();
  config = loadConfig();
  if (coldSession && (config.enabled || config.mesEnabled)) {
    config.enabled = 0;
    config.mesEnabled = 0;
    config.mesFile = '';
    saveConfig(config);
  }

  try {
    serviceFactory = loadFactory('SERVICE.JS');
    idleService = (serviceFactory as PipCoIdleFactory)() as PipCoIdleService;
    serviceFactory = 0;
  } catch (error) {
    serviceFactory = 0;
    ignoreError('SERVICE.JS failed: ' + error);
    Pip.errorBox('PIP-CO Idle Framework\nSERVICE INIT FAILED');
    return {
      id: 'PIPCOIDLEFRAMEWORK',
      notDefault: true,
      fullscreen: true,
      remove: function () {},
    };
  }

  discoverProviders();
  resolveSelectedProvider();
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

  idleService!.claimInputs = claimInputs;
  try {
    claimInputs();
    drawMenu();
  } catch (error) {
    ignoreError('input initialization failed: ' + error);
    removeApp();
    Pip.errorBox('PIP-CO Idle Framework\nINPUT INIT FAILED');
  }

  return {
    id: 'PIPCOIDLEFRAMEWORK',
    notDefault: true,
    fullscreen: true,
    remove: removeApp,
  };
});
