// The runtime of PIP-CO Startup Systems: a very small hook that replaces the Pip-Boy's own boot animation (Pip.bootAnimation) while a startup is chosen in the menu, and puts the Pip-Boy's own back when the choice is Default.
// It keeps almost nothing in memory (the games need the memory): the real player (STARTUP_PLAYER.JS) is read from the SD card each time the Pip-Boy wakes up and dropped when it is done.
// Every startup is an AVI video file in the folder, played by the Pip-Boy itself, in its own display colour. The earlier versions that drew a startup by code are in the backup (src/STARTUP_RUNTIME.with-code-support.js).
(function (): PipCoRuntimeHook | 0 {
  if (global.__PipCoStartupRuntimeV220)
    return global.__PipCoStartupRuntimeV220 as PipCoRuntimeHook;

  var fs = require('fs'),
    base = 'HOLO/STARTUP_ANIMATIONS/',
    sel = base + 'SELECT.JSON';

  if (!global.__PipCoStartupSessionV220) {
    try {
      fs.writeFileSync(sel, '{"startup":-1}');
    } catch (error) {
      // A cold session must still fall back to stock even if the SD write fails.
    }
    global.__PipCoStartupSessionV220 = 1;
    return 0;
  }

  // b the Pip-Boy's own boot animation, a its own sound call, m 1 while the player owns the video, c 1 to swallow the screen-on sound once (the player sets m and c)
  var S: PipCoRuntimeState = {
    b:
      typeof Pip.bootAnimation === 'function'
        ? (Pip.bootAnimation as PipCoBootAnimation)
        : undefined,
    a: typeof Pip.audioStart === 'function' ? Pip.audioStart : undefined,
    m: 0,
    c: 0,
  };

  function restoreRuntime(): void {
    if (S.m) {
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
    S.m = 0;
    if (S.a) Pip.audioStart = S.a;
    if (S.b) Pip.bootAnimation = S.b;
    if (global.__PipCoStartupRuntimeV220 === api)
      global.__PipCoStartupRuntimeV220 = undefined;
    process.memory(true);
    E.defrag();
  }

  var api = { restore: restoreRuntime };
  if (S.a) {
    Pip.audioStart = function (
      path: string,
      options?: PipAudioStartOptions,
    ): void {
      if (S.c && path === 'SOUND/FX/CRT_ON2.WAV') {
        S.c = 0;
        return;
      }
      return (S.a as PipAudioStartFunction).call(Pip, path, options);
    };
  }
  Pip.bootAnimation = function () {
    try {
      // not eval(): the player must not hold on to anything of this function's scope
      return (
        new Function(
          'return ' + fs.readFileSync(base + 'STARTUP_PLAYER.JS'),
        )() as PipCoPlayerFactory
      )(S, base);
    } catch (error) {
      return S.b ? S.b.call(Pip) : Promise.resolve();
    }
  };
  global.__PipCoStartupRuntimeV220 = api;
  return api;
});
