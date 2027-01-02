// The small loader that stays in memory after the menu is left: it waits until the Pip-Boy shows its own screens again, then loads the runtime (STARTUP_RUNTIME.JS) that plays the chosen startup.
(function (): PipCoWakeHook | 0 {
  var fs = require('fs'),
    basePath = 'HOLO/STARTUP_ANIMATIONS/',
    selectionPath = basePath + 'SELECT.JSON';

  if (!global.__PipCoStartupSessionV220) {
    try {
      fs.writeFileSync(selectionPath, '{"startup":-1}');
    } catch (error) {
      // Cold-session safety still falls back to stock if the SD write fails.
    }
    global.__PipCoStartupSessionV220 = 1;
    return 0;
  }
  if (global.__PipCoStartupRuntimeV220 || global.__PipCoStartupWakeV220)
    return 0;

  var retryTimer = 0,
    cancelled = 0;

  function cancelWake(): void {
    if (cancelled) return;
    cancelled = 1;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = 0;
    }
    if (global.__PipCoStartupWakeV220 === wakeApi) {
      global.__PipCoStartupWakeV220 = undefined;
    }
  }

  function loadRuntime(): void {
    var sourceCode: string | 0 = 0,
      runtimeFactory: (() => void) | 0 = 0;
    if (cancelled) return;
    try {
      if (Pip.CURRENT && Pip.CURRENT.notDefault) {
        retryTimer = setTimeout(loadRuntime, 800);
        return;
      }
    } catch (error) {
      retryTimer = setTimeout(loadRuntime, 800);
      return;
    }

    try {
      process.memory(true);
      E.defrag();
      sourceCode = fs.readFileSync(basePath + 'STARTUP_RUNTIME.JS');
      runtimeFactory = new Function('return ' + sourceCode)() as () => void; // not eval(): an eval here would keep the menu's code alive for the rest of the session
      sourceCode = 0;
      runtimeFactory();
      runtimeFactory = 0;
      process.memory(true);
    } catch (error) {
      sourceCode = runtimeFactory = 0;
    }
    cancelWake();
  }

  var wakeApi = { cancel: cancelWake };
  global.__PipCoStartupWakeV220 = wakeApi;
  retryTimer = setTimeout(loadRuntime, 800);
  return wakeApi;
});
