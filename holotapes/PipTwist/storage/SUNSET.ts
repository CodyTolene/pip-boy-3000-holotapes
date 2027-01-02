// The Sunset Sarsaparilla drinks: the same game as NUKA.ts, in other words and
// with other caps.
MODE = {
  // The cap pictures: SUNSET.IMG and SUNSET.COL, each holding all eight one after
  // another in the drinks' order.
  ART: 'HOLO/PIP_TWIST/SUNSET',
  // The bottle picture: packed for the compiled code to unpack onto the screen,
  // and unpacked for a Pip-Boy that cannot run it.
  PACK: 'HOLO/PIP_TWIST/BOTTLE2.BIN',
  // How long that file is.
  PACK_BYTES: 3241,
  BOTTLE: 'HOLO/PIP_TWIST/BOTTLE2.RAW',
  // The middle of its cap, down the screen. This bottle is round all the way, so
  // it sits lower than Nuka-Cola's to be in the middle.
  CY: 184,
  // The sound of a cap coming off.
  // POP.WAV, and POP1.WAV to POP14.WAV for the lower volumes.
  POP: 'HOLO/PIP_TWIST/POP',
  // What this mode calls its list of twisters.
  TWIST: 'SUNSET-TWIST UPGRADES',
  // Twisters: price, a line of flavor text, and how many caps each one adds
  // to every pop. The prices make it a long game, but not a crawl.
  HELP: [
    'SUNSET SARSAPARILLA',
    'HIGH NOON',
    'MOONLIGHT',
    'PRICKLY PEAR',
    'HONEY GINGER',
    'BUTTERSCOTCH',
    'PEACH COBBLER',
    'BLACKBERRY',
  ],
  HELPA: [
    'THE ORIGINAL. ROOTY, SMOOTH AND BOLD.',
    'BRIGHT LEMON FOR A HOT SHOWDOWN.',
    'COOL VANILLA CREAM UNDER THE STARS.',
    'SWEET DESERT FRUIT, SPINES REMOVED.',
    'WARM GINGER WITH A SPOONFUL OF HONEY.',
    'RICH, BUTTERY AND WORTH UNWRAPPING.',
    'PIE IN A BOTTLE. CRUST NOT INCLUDED.',
    'DARK, JUICY AND WORTH THE THORNS.',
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
    'DRAW QUICK, POP SLICK',
    "TENTH TIME'S A GOLD MINE",
    'CAMPFIRE BRIGHT, ALL NIGHT',
    'HAUL AND TRADE, DOUBLE PAID',
    'SPURS AND SPARKLE',
    'SUNSET GOLD, CAPS UNTOLD',
  ],
  UPA: [
    'FASTER THAN A GUNSLINGER ON THE DRAW.',
    'SHAKEN BY A VERY NERVOUS PROSPECTOR.',
    'A RANCH HAND TWISTS. HE NEVER ASKS WHY.',
    'TWO BRAHMIN, ONE CART, NO REFUNDS.',
    'BUYS NOTHING. LOOKS MIGHTY FINE.',
    'THE WHOLE MOJAVE TIPS ITS HAT.',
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
