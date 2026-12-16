// =============================================================================
//  Name: Hanafuda (Koi-Koi)
//  Author: Theeohn Megistus
//  License: MIT
//  Repository: https://github.com/Theeohn/Hanafuda-3000a
// =============================================================================
//  File: APP.JS (main, scene manager)
//  Description: Keeps only one scene (title, table or help) in RAM at a time
//  and owns the card art. All 48 cards live in CARDS.BIN as ready-to-draw
//  2bpp Espruino image strings (428 bytes each); a card is read from the SD
//  card at the moment it is drawn, so no card art is ever held in memory.
//  The file stays open while a scene runs and is closed on every scene
//  change. Each read checks the image header and, if it is wrong, reopens
//  the file and tries again; a card that still reads wrong is drawn as a
//  numbered placeholder until its next redraw.
//  A 2bpp image is drawn through the foreground colour on the Pip-Boy, so
//  cards are always drawn in colour 3.
// =============================================================================

(function (): HolotapeApp {
  let scene: HanaScene | null = null; // Current scene
  let pending: string | null = null; // Next scene file queued
  let loadTimer: number | null = null; // Timer for the deferred scene switch
  let noArt = false; // CARDS.BIN missing: fall back to drawn placeholders
  let checked = false; // CARDS.BIN existence checked
  let cards: EspruinoFile | null = null; // CARDS.BIN, open while in use
  const CARDS = 'HOLO/HANAFUDA/CARDS.BIN';

  /** Closes CARDS.BIN if it is open. */
  function closeCards(): void {
    if (cards) cards.close();
    cards = null;
  }

  const app: HanaApp = {
    scenes: { TITLE: 'TITLE.JS', GAME: 'GAME.JS', HELP: 'HELP.JS' },
    months: 6,

    go: function (file: string): void {
      pending = file;
      if (!loadTimer) loadTimer = setTimeout(loadScene, 0);
    },

    img: function (id) {
      let s,
        tries = 0;
      if (!checked) {
        // statSync returns undefined for a missing file; it never throws.
        checked = true;
        noArt = !fs.statSync(CARDS);
      }
      if (noArt) return undefined;
      // The header check catches a bad read so a garbled card is never
      // drawn; a second try starts from a freshly opened file.
      while (tries < 2) {
        tries++;
        if (!cards) cards = E.openFile(CARDS, 'r') || null;
        if (!cards) continue;
        cards.seek(id * 428);
        s = cards.read(428) as string | undefined;
        if (
          s &&
          s.length === 428 &&
          s.charCodeAt(0) === 34 &&
          s.charCodeAt(1) === 50 &&
          s.charCodeAt(2) === 2
        ) {
          return s;
        }
        closeCards();
      }
      return undefined;
    },

    card: function (id: number, x: number, y: number): void {
      const s = app.img(id);
      if (s) {
        // The Pip-Boy draws a 2bpp image through the foreground colour, so
        // it must be 3 or the card comes out dim or black.
        h.setColor(3).drawImage(s, x, y);
      } else {
        // No art, or a bad read: a plain card showing its month number.
        h.setColor(0).fillRect(x, y, x + 33, y + 49);
        h.setColor(3)
          .drawRect(x, y, x + 33, y + 49)
          .setFontMonofonto23()
          .setFontAlign(0, 0)
          .drawString('' + ((id >> 2) + 1), x + 17, y + 25);
      }
      h.setColor(0).drawRect(x - 1, y - 1, x + 34, y + 50);
    },

    back: function (x: number, y: number, w: number, hh: number): void {
      h.setColor(1)
        .fillRect(x, y, x + w - 1, y + hh - 1)
        .setColor(3)
        .drawRect(x, y, x + w - 1, y + hh - 1)
        .setColor(2)
        .drawRect(x + 3, y + 3, x + w - 4, y + hh - 4);
    },
  };

  /**
   * Shows a scene load failure instead of crashing.
   * @param file The scene file that could not be loaded.
   */
  function drawError(file: string): void {
    h.clear(0);
    h.setColor(3)
      .setFontMonofonto23()
      .setFontAlign(0, 0)
      .drawString('UNABLE TO LOAD', 240, 140)
      .setColor(2)
      .setFontMonofonto16()
      .drawString('HOLO/HANAFUDA/' + file, 240, 172)
      .setColor(1)
      .setFontMonofonto14()
      .drawString('Try reinstalling the holotape.', 240, 204);
    h.flip();
    Pip.lastFlip = getTime();
  }

  /** Removes the current scene, collects garbage, then loads the next. */
  function loadScene(): void {
    loadTimer = null;
    const file = pending;
    pending = null;
    if (!file) return;
    if (scene) {
      scene.remove();
      scene = null;
    }
    closeCards();
    process.memory(true);
    E.defrag();
    // A missing file gets a friendly screen; a script error inside a scene
    // reaches the OS error handler as usual.
    if (!fs.statSync('HOLO/HANAFUDA/' + file)) {
      drawError(file);
      return;
    }
    scene = (
      eval(fs.readFileSync('HOLO/HANAFUDA/' + file)) as HanaSceneFactory
    )(app);
  }

  /** Tears down the scene, timers and the open card file. */
  function remove(): void {
    if (loadTimer) clearTimeout(loadTimer);
    loadTimer = null;
    pending = null;
    if (scene) scene.remove();
    scene = null;
    closeCards();
    h.clear();
  }

  app.go(app.scenes.TITLE);

  return {
    id: 'HANAFUDA',
    notDefault: true,
    fullscreen: true,
    remove: remove,
  };
});
