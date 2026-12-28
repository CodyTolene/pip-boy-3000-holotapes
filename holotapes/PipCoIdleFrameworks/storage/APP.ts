// PIP-CO Idle Frameworks: the starter. The Pip-Boy keeps the text of a running app's functions in RAM, so this small file only reads the real app (APPMAIN.JS) from the SD card and hands over to it.
(function (): HolotapeApp {
  var source: string | 0 | undefined, main!: () => HolotapeApp;
  try {
    source = require('fs').readFileSync('HOLO/FALLOUT_SCREENSAVER/APPMAIN.JS');
  } catch (error) {
    // handled below: the app cannot start without APPMAIN.JS
  }
  if (!source) {
    Pip.errorBox('PIP-CO Idle Framework\nAPPMAIN.JS MISSING');
    return {
      id: 'PIPCOIDLEFRAMEWORK',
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
