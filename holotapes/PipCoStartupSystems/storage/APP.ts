// PIP-CO Startup Systems: the starter. The Pip-Boy keeps the text of a running app's functions in RAM, so this small file only reads the real menu (APPMAIN.JS) from the SD card and hands over to it.
(function (): HolotapeApp {
  var source: string | 0 | undefined, main!: () => HolotapeApp;
  try {
    source = require('fs').readFileSync('HOLO/STARTUP_ANIMATIONS/APPMAIN.JS');
  } catch (error) {
    // handled below: the menu cannot start without APPMAIN.JS
  }
  if (!source) {
    Pip.errorBox('PIP-CO Startup Systems\nAPPMAIN.JS MISSING');
    return {
      id: 'STARTUPANIMATIONS',
      notDefault: true,
      fullscreen: true,
      remove: function (): void {
        // nothing was started
      },
    };
  }
  main = eval(source) as () => HolotapeApp;
  source = 0;
  return main();
});
