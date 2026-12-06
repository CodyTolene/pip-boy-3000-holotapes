// MESMETRON screensaver module: "bombs"
// Green bombs falling at a slant across a plain black background, nose
// first, from the top right toward the bottom left. Every bomb is the same
// shape and size; each falls at its own speed, so some overtake others and
// they can pass over one another. Where two bombs overlap, the shared part
// is one shade darker; where three or more overlap, two shades darker
// (never black).
//
// Variants (right wheel): 0 = a light drop, 1 = a steady drop,
// 2 = a heavy barrage (more bombs, falling faster), which it starts on.
// Right wheel press: start the drop again.
//
// Module contract: see WEB.ts. init(v) / draw(h) / remove(), with this
// module's own knob1 (brightness) and knob2 (variants) listeners.

(function (): MesmetronModule {
  const MAX = 35;
  const COUNT = new Uint8Array([20, 27, 35]);
  const SPEED = new Float32Array([0.8, 1, 1.3]);
  // Direction of fall: 50 degrees from straight down, toward the left.
  const DX = -0.766,
    DY = 0.643;
  // Sprite: one bomb drawn once at the fall angle, then stamped for every
  // bomb each frame. SW x SH pixels, centred on the bomb's middle.
  const SW = 52,
    SH = 48,
    HX = SW / 2,
    HY = SH / 2;
  // Bomb length in pixels is 20 * K
  const K = 2.3;
  // Two bombs can only touch when they are less than a bomb's length apart
  // along the fall, and less than its widest width (the tail fin) across it.
  const LEN = 20 * K + 2,
    WID = 6.6 * K + 2;
  // Bombs enter along the top edge or down the right edge. A start x across
  // 0..SPAN (at y = -HY) covers both, because the bombs drift left as they fall.
  const SPAN = 480 + Math.round(((320 + SH) * -DX) / DY);
  // Shades: a lone bomb, two overlapping, three or more overlapping
  const ONE = 3,
    TWO = 2,
    THREE = 1;
  let variant = 0,
    n = 15,
    sp = 1;
  // img: the bomb. out: 1 everywhere outside the bomb, for cutting it out.
  // S: scratch image where the shared part of overlapping bombs is worked out.
  let img: GraphicsImageObject | null = null,
    out: GraphicsImageObject | null = null,
    S: Graphics | null = null,
    simg: GraphicsImageObject | null = null;
  let brightnessStep = 20,
    lastKnob = 0;
  const bx = new Float32Array(MAX);
  const by = new Float32Array(MAX);
  const bv = new Float32Array(MAX);
  // whole-pixel top left corner of each bomb's sprite this frame
  const px = new Int16Array(MAX);
  const py = new Int16Array(MAX);
  // bombs in order of px, left to right
  const ord = new Uint8Array(MAX);

  // Draw the bomb into a small 2bpp image. Shape is given along the bomb:
  // u runs from the tail (-10) to the nose (+10), v across it, scaled by K.
  function makeSprite(): void {
    const g = Graphics.createArrayBuffer(SW, SH, 2, { msb: true });
    // nose direction is (DX, DY); across is (DY, -DX)
    function pts(a: number[]): number[] {
      const o: number[] = [];
      for (let i = 0; i < a.length; i += 2) {
        const u = a[i] * K,
          v = a[i + 1] * K;
        o.push(HX + u * DX + v * DY, HY + u * DY - v * DX);
      }
      return o;
    }
    // Cylinder body: straight sides, a rounded nose and a slightly rounded back
    const body: number[] = [];
    let k: number, t: number;
    for (k = 0; k <= 8; k++) {
      t = (k * Math.PI) / 8 - Math.PI / 2;
      body.push(6 + 4 * Math.cos(t), 3.1 * Math.sin(t));
    }
    for (k = 0; k <= 8; k++) {
      t = (k * Math.PI) / 8 + Math.PI / 2;
      body.push(-2.5 + 1.5 * Math.cos(t), 3.1 * Math.sin(t));
    }
    g.setColor(ONE)
      .fillPoly(pts(body))
      // narrow neck behind the body
      .fillPoly(pts([-3.5, -1.4, -6.5, -1.4, -6.5, 1.4, -3.5, 1.4]))
      // boxy tail fin, flaring out from the neck with a square end
      .fillPoly(
        pts([-6, -1.6, -7.4, -3.3, -10, -3.3, -10, 3.3, -7.4, 3.3, -6, 1.6]),
      );
    // a darker spot on the nose
    const b = pts([8.2, 0]);
    g.setColor(ONE - 1).setPixel(b[0], b[1]);
    img = g.asImage('object') as GraphicsImageObject;
    img.transparent = 0;
    // Draw the image's own colors 0-3 as they are. Without a palette a 2bpp
    // image is shaded between the background and the current foreground
    // color, which goes wrong when the menu has left that color at 0.
    img.palette = new Uint16Array([0, 1, 2, 3]);

    // The outside of the bomb: start all 1, then stamp the bomb on as 0
    const m = Graphics.createArrayBuffer(SW, SH, 1, { msb: true });
    m.setColor(1).fillRect(0, 0, SW - 1, SH - 1);
    const stamp: GraphicsImageObject = {
      width: SW,
      height: SH,
      bpp: 2,
      buffer: img.buffer,
      transparent: 0,
      palette: new Uint16Array([0, 0, 0, 0]),
    };
    m.drawImage(stamp, 0, 0);
    out = m.asImage('object') as GraphicsImageObject;
    // only the outside (1) is drawn, and it is drawn as 0
    out.transparent = 0;
    out.palette = new Uint16Array([0, 0]);

    S = Graphics.createArrayBuffer(SW, SH, 2, { msb: true });
    simg = S.asImage('object') as GraphicsImageObject;
    simg.transparent = 0;
    simg.palette = new Uint16Array([0, 1, 2, 3]);
  }

  // Could bombs a and b be touching?
  function near(a: number, b: number): boolean {
    const dx = px[b] - px[a],
      dy = py[b] - py[a];
    if (dy >= SH || dy <= -SH) return false;
    const u = dx * DX + dy * DY,
      v = dx * DY - dy * DX;
    return u < LEN && u > -LEN && v < WID && v > -WID;
  }

  // Paint the part that bombs a, b (and c, if c >= 0) all cover in shade col
  function shade(
    h: Graphics,
    col: number,
    a: number,
    b: number,
    c: number,
  ): void {
    let x0 = Math.max(px[a], px[b]),
      y0 = Math.max(py[a], py[b]);
    let x1 = Math.min(px[a], px[b]) + SW,
      y1 = Math.min(py[a], py[b]) + SH;
    if (c >= 0) {
      x0 = Math.max(x0, px[c]);
      y0 = Math.max(y0, py[c]);
      x1 = Math.min(x1, px[c] + SW);
      y1 = Math.min(y1, py[c] + SH);
    }
    if (x1 <= x0 || y1 <= y0) return;
    // fill the boxes' shared area, then cut away whatever is outside each bomb
    S!
      .clear()
      .setColor(col)
      .fillRect(0, 0, x1 - x0 - 1, y1 - y0 - 1);
    S!.drawImage(out!, px[a] - x0, py[a] - y0);
    S!.drawImage(out!, px[b] - x0, py[b] - y0);
    if (c >= 0) S!.drawImage(out!, px[c] - x0, py[c] - y0);
    h.drawImage(simg!, x0, y0);
  }

  // Put bomb i back in at the top / right edge with a new speed
  function drop(i: number): void {
    bx[i] = Math.randInt(SPAN);
    by[i] = -HY - Math.randInt(40);
    bv[i] = (1.2 + Math.randInt(17) / 10) * sp;
  }

  function setup(v: number): void {
    variant = v;
    n = COUNT[v];
    sp = SPEED[v];
    for (let i = 0; i < n; i++) {
      drop(i);
      // start already part of the way through the fall, spread over the screen
      const d = Math.randInt(420);
      bx[i] += DX * d;
      by[i] += DY * d;
      ord[i] = i;
    }
  }

  function onKnob1(dir: KnobDirection, long: boolean | undefined): void {
    'ram';
    if (dir) {
      const now = getTime();
      if (now - lastKnob < 0.03) return;
      lastKnob = now;
      brightnessStep = E.clip(brightnessStep + (dir > 0 ? -1 : 1), 1, 20);
      Pip.setBrightness(brightnessStep / 20.0);
      if (Pip.playSound) Pip.playSound('HIGHLIGHT');
    }
    // dir === 0 && !long -> short press, reserved for this module. A long
    // press is handled by the launcher, which returns to the menu.
  }

  function onKnob2(dir: KnobDirection): void {
    'ram';
    if (dir) {
      setup((variant + dir + 3) % 3);
      Pip.playSound('HIGHLIGHT');
    } else {
      setup(variant);
      Pip.playSound('SELECT');
    }
    h.clear();
  }

  return {
    id: 'BOMBS',
    init: function (v: number) {
      makeSprite();
      // Always start on the heavy barrage
      setup((v + 2) % 3);
      Pip.on('knob1', onKnob1);
      Pip.on('knob2', onKnob2);
    },
    draw: function (h: Graphics) {
      'ram';
      let i: number, j: number, k: number, a: number, b: number, c: number;
      let x: number, pass: number;
      h.clear();
      for (i = 0; i < n; i++) {
        bx[i] += DX * bv[i];
        by[i] += DY * bv[i];
        // Gone off the left or the bottom: drop it again
        if (bx[i] < -HX || by[i] > 320 + HY) drop(i);
        px[i] = (bx[i] - HX) | 0;
        py[i] = (by[i] - HY) | 0;
        h.drawImage(img!, px[i], py[i]);
      }
      // Keep the bombs sorted left to right. They barely change order from
      // one frame to the next, so this is quick.
      for (i = 1; i < n; i++) {
        a = ord[i];
        x = px[a];
        for (j = i - 1; j >= 0 && px[ord[j]] > x; j--) ord[j + 1] = ord[j];
        ord[j + 1] = a;
      }
      // Darken where two bombs overlap, then darker again where three do.
      // Every pair goes first, so no pair is painted over a three. Only
      // bombs less than a sprite's width apart need checking.
      for (pass = 0; pass < 2; pass++) {
        for (i = 0; i < n; i++) {
          a = ord[i];
          for (j = i + 1; j < n; j++) {
            b = ord[j];
            if (px[b] - px[a] >= SW) break;
            if (!near(a, b)) continue;
            if (!pass) {
              shade(h, TWO, a, b, -1);
              continue;
            }
            for (k = j + 1; k < n; k++) {
              c = ord[k];
              if (px[c] - px[a] >= SW) break;
              if (near(a, c) && near(b, c)) shade(h, THREE, a, b, c);
            }
          }
        }
      }
    },
    remove: function () {
      Pip.removeListener('knob1', onKnob1);
      Pip.removeListener('knob2', onKnob2);
      img = out = simg = null;
      S = null;
    },
  };
});
