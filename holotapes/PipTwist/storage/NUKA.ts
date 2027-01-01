// The Nuka-Cola drinks: their words and pictures. Another set, like SUNSET.ts, is
// a file like this one. Only the set being played is ever read, so more sets take
// no more memory.
MODE = {
  // The cap pictures: CAPS.IMG and CAPS.COL, each holding all eight one after
  // another in the drinks' order.
  ART: 'HOLO/PIP_TWIST/CAPS',
  // The bottle picture: packed for the compiled code to unpack onto the screen,
  // and unpacked for a Pip-Boy that cannot run it.
  PACK: 'HOLO/PIP_TWIST/BOTTLE.BIN',
  // How long that file is.
  PACK_BYTES: 4351,
  BOTTLE: 'HOLO/PIP_TWIST/BOTTLE.RAW',
  // The middle of its cap, down the screen.
  CY: 166,
  // The sound of a cap coming off.
  // POP.WAV, and POP1.WAV to POP14.WAV for the lower volumes.
  POP: 'HOLO/PIP_TWIST/POP',
  // What this mode calls its list of twisters.
  TWIST: 'NUKA-TWIST UPGRADES',
  // Twisters: price, a line of flavor text, and how many caps each one adds
  // to every pop. The prices make it a long game, but not a crawl.
  HELP: [
    'NUKA-COLA CLASSIC',
    'NUKA-COLA VICTORY',
    'NUKA-COLA QUARTZ',
    'NUKA-ORANGE',
    'NUKA-GRAPE',
    'NUKA-COLA CRANBERRY',
    'NUKA-CHERRY',
    'NUKA-COLA QUANTUM',
  ],
  HELPA: [
    'WARM, FLAT AND A LITTLE RADIOACTIVE.',
    'ORANGE, PATRIOTIC, A WESTERN FAVORITE.',
    'CLEAR WITH A SOFT GLOW. VERY CLASSY.',
    'TANGY, SUNNY AND FULL OF ZEST.',
    'PURPLE, FRUITY AND EAST COAST PROUD.',
    'TART, RUBY RED AND A LITTLE FANCY.',
    'SWEET, RED AND EASY TO LIKE.',
    'GLOWING BLUE. TAKE THE LEAP.',
  ],
  BASE: new Float32Array([
    15, 200, 3000, 40000, 600000, 1500000, 3600000, 9000000,
  ]),
  ADDS: new Float32Array([1, 3, 8, 20, 50, 70, 95, 125]),
  GROW: 1.22,
  // The drinks are also the stages: the price of each one in caps.
  PRICE: new Float32Array([
    0, 1000, 15000, 200000, 3000000, 8000000, 20000000, 50000000,
  ]),
  // Upgrades, bought once: name, a joke, what it really does, price.
  UP: [
    'POP THE TOP, NEVER STOP',
    'BUBBLE TROUBLE, CAPS GALORE',
    'SLEEP TIGHT, CAPS ALL NIGHT',
    'BULK AND BUCK, DOUBLE LUCK',
    'GLITZ AND FIZZ',
    'QUANTUM LEAP, CAPS HEAP',
  ],
  UPA: [
    'A STURDY OPENER. YOUR WRIST WILL SURVIVE.',
    'SHAKE WELL BEFORE OPENING. THEN RUN.',
    'A BRAHMIN GUARDS THE STASH. BADLY.',
    'VAULT-TEC BULK DEAL. FINE PRINT: DOOM.',
    'BUYS NOTHING. LOOKS AMAZING.',
    'GLOWS IN THE DARK. SO DO YOUR POCKETS.',
  ],
  UPB: [
    'YOUR OWN POPS PAY X2',
    'EVERY 10TH POP PAYS X10',
    'TWISTER POPS PAY +50%',
    'TWISTER POPS PAY X2',
    'SPARKLES AROUND THE CAP.',
    'ALL CAPS YOU EARN +25%',
  ],
  UPCOST: new Float32Array([1000, 5000, 30000, 300000, 1000000, 25000000]),
};
