/**
 * The codes that carry a score to the scoreboard. The core calls `qr` to show
 * a square code for a link and `code` to show the score as a code to type in.
 */
(function (): ZionTrailNetqScene {
  /** The text that goes before the score's bytes when they are checked. */
  const checkPrefix = 'ZION-TRAIL|SCORE|1|';
  /** The 64 characters of the score in a link (URL-safe Base64). */
  const linkAlphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  /** The 32 characters of the typed code; it leaves out I, L, O and U. */
  const typedAlphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  /** Works out the check number (CRC-32) of a string of bytes. */
  function crc32(text: string): number {
    'ram';
    let crc = -1;
    for (let i = 0; i < text.length; i++) {
      crc ^= text.charCodeAt(i);
      // 3988292384 is 0xEDB88320, the reversed CRC-32 polynomial.
      for (let bit = 0; bit < 8; bit++)
        crc = (crc >>> 1) ^ (3988292384 & -(1 & crc));
    }
    return ~crc >>> 0;
  }
  /**
   * Packs a score into 18 bytes: the run's details, a number chosen once a
   * run, then the check number of the prefix and the 14 bytes before it.
   */
  function packScore(score: ZionTrailScore): Uint8Array {
    'ram';
    if (!Z.nc) Z.nc = (4294967296 * Math.random()) >>> 0;
    const bytes = new Uint8Array(18);
    bytes[0] = 1; // format version
    bytes[1] = score.s >> 8; // points before the multiplier, high byte first
    bytes[2] = 255 & score.s;
    bytes[3] = score.m; // multiplier
    bytes[4] = Z.q[0]; // the leader's character number
    bytes[5] = Z.bg; // background
    bytes[6] = (score.v << 4) | Z.q.length; // survivors and party size
    bytes[7] = Z.d >> 8; // days travelled, high byte first
    bytes[8] = 255 & Z.d;
    bytes[9] = score.b; // low radiation bonus
    let checkedText = checkPrefix;
    // Bytes 10 to 13: the run's random number, high byte first.
    for (let i = 0; i < 4; i++) bytes[10 + i] = (Z.nc >>> (24 - 8 * i)) & 255;
    for (let j = 0; j < 14; j++) checkedText += String.fromCharCode(bytes[j]);
    const checkNumber = crc32(checkedText);
    // Bytes 14 to 17: the check number, high byte first.
    for (let k = 0; k < 4; k++)
      bytes[14 + k] = (checkNumber >>> (24 - 8 * k)) & 255;
    return bytes;
  }
  /** Writes bytes as text that is safe in a link, 4 characters for 3 bytes. */
  function encodeForLink(bytes: Uint8Array): string {
    'ram';
    let encoded = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const triple = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      encoded +=
        linkAlphabet.charAt(triple >> 18) +
        linkAlphabet.charAt((triple >> 12) & 63) +
        linkAlphabet.charAt((triple >> 6) & 63) +
        linkAlphabet.charAt(63 & triple);
    }
    return encoded;
  }
  /** Writes bytes as groups of 5 characters that are easy to type. */
  function encodeForTyping(bytes: Uint8Array): string[] {
    'ram';
    let encoded = '';
    /** The bits not written yet, and how many of them there are. */
    let pendingBits = 0;
    let pendingCount = 0;
    for (let i = 0; i < bytes.length; i++) {
      pendingBits = (pendingBits << 8) | bytes[i];
      pendingCount += 8;
      // Each character carries 5 bits.
      while (pendingCount >= 5) {
        encoded += typedAlphabet.charAt(
          (pendingBits >> (pendingCount - 5)) & 31,
        );
        pendingCount -= 5;
      }
      pendingBits &= (1 << pendingCount) - 1;
    }
    if (pendingCount)
      encoded += typedAlphabet.charAt((pendingBits << (5 - pendingCount)) & 31);
    const groups: string[] = [];
    for (let groupStart = 0; groupStart < encoded.length; groupStart += 5)
      groups.push(encoded.substr(groupStart, 5));
    return groups;
  }
  /**
   * Makes the QR code for a text: version 5 (37 by 37 modules), error
   * correction level L, byte mode, mask pattern 0. Gives the modules row by
   * row, one byte each, 1 for a dark module, or 0 when the text is too long.
   */
  function makeQrCode(text: string): Uint8Array | 0 {
    'ram';
    /** Modules along one side of a version 5 code. */
    const size = 37;
    if (text.length > 106) return 0;
    /** The 134 codewords: 108 of data, then 26 of error correction. */
    const codewords = new Uint8Array(134);
    /** Bits written to the codewords so far. */
    let bitCount = 0;
    /** Appends the low `length` bits of `value`, highest bit first. */
    const appendBits = (value: number, length: number): void => {
      'ram';
      for (let bit = length - 1; bit >= 0; bit--, bitCount++)
        codewords[bitCount >> 3] |=
          ((value >> bit) & 1) << (7 - (7 & bitCount));
    };
    // Mode indicator 4 (byte mode), then the length in 8 bits.
    appendBits(4, 4);
    appendBits(text.length, 8);
    for (let charIndex = 0; charIndex < text.length; charIndex++)
      appendBits(text.charCodeAt(charIndex), 8);
    // The terminator of up to 4 zero bits, then zero bits to a whole byte.
    // 864 is the data capacity in bits (108 codewords).
    bitCount += Math.min(4, 864 - bitCount);
    bitCount = (bitCount + 7) & -8;
    // Pad codewords 236 and 17 in turn (236 ^ 253 is 17) fill the rest.
    for (let padCodeword = 236; bitCount < 864; padCodeword ^= 253)
      appendBits(padCodeword, 8);
    /**
     * The tables of the field GF(256) that Reed-Solomon works in: the powers
     * of 2 (twice over, so two logarithms can be added without a modulo) and
     * the logarithms. 285 is the field's polynomial, 0x11D.
     */
    const gfExp = new Uint8Array(512);
    const gfLog = new Uint8Array(256);
    for (let exponent = 0, power = 1; exponent < 255; exponent++) {
      gfExp[exponent] = gfExp[exponent + 255] = power;
      gfLog[power] = exponent;
      power <<= 1;
      if (power > 255) power ^= 285;
    }
    /** Multiplies two numbers in GF(256). */
    const gfMultiply = (first: number, second: number): number =>
      first && second ? gfExp[gfLog[first] + gfLog[second]] : 0;
    /** The Reed-Solomon generator polynomial of degree 26, without its lead. */
    const generator = new Uint8Array(26);
    /** The remainder of the data divided by the generator. */
    const remainder = new Uint8Array(26);
    generator[25] = 1;
    // Multiplies the generator by (x - 2^degree) for each of the 26 degrees.
    for (
      let degree = 0, root = 1;
      degree < 26;
      degree++, root = gfMultiply(root, 2)
    )
      for (let term = 0; term < 26; term++) {
        generator[term] = gfMultiply(generator[term], root);
        if (term < 25) generator[term] ^= generator[term + 1];
      }
    // Divides the 108 data codewords by the generator.
    for (let dataIndex = 0; dataIndex < 108; dataIndex++) {
      const factor = codewords[dataIndex] ^ remainder[0];
      for (let shiftIndex = 0; shiftIndex < 25; shiftIndex++)
        remainder[shiftIndex] = remainder[shiftIndex + 1];
      remainder[25] = 0;
      for (let tapIndex = 0; tapIndex < 26; tapIndex++)
        remainder[tapIndex] ^= gfMultiply(generator[tapIndex], factor);
    }
    // The remainder is the 26 error correction codewords.
    for (let ecIndex = 0; ecIndex < 26; ecIndex++)
      codewords[108 + ecIndex] = remainder[ecIndex];
    /** The modules, row by row: 1 for dark. 1369 is 37 by 37. */
    const modules = new Uint8Array(1369);
    /** 1 for each module of a function pattern, which holds no data. */
    const reserved = new Uint8Array(1369);
    /** Sets a function pattern module; outside the code it does nothing. */
    const setFunctionModule = (
      moduleX: number,
      moduleY: number,
      dark: number | boolean,
    ): void => {
      'ram';
      if (moduleX >= 0 && moduleY >= 0 && moduleX < size && moduleY < size) {
        modules[moduleY * size + moduleX] = dark ? 1 : 0;
        reserved[moduleY * size + moduleX] = 1;
      }
    };
    // The timing patterns: column 6 and row 6, dark on the even modules.
    for (let timingIndex = 0; timingIndex < size; timingIndex++) {
      setFunctionModule(6, timingIndex, !(1 & timingIndex));
      setFunctionModule(timingIndex, 6, !(1 & timingIndex));
    }
    /**
     * Draws a finder pattern centred on a module, with its light separator:
     * rings 2 and 4 from the centre are light, the rest is dark.
     */
    const drawFinderPattern = (centerX: number, centerY: number): void => {
      'ram';
      for (let offsetY = -4; offsetY <= 4; offsetY++)
        for (let offsetX = -4; offsetX <= 4; offsetX++) {
          const ring = Math.max(Math.abs(offsetX), Math.abs(offsetY));
          setFunctionModule(
            centerX + offsetX,
            centerY + offsetY,
            ring != 2 && ring != 4,
          );
        }
    };
    drawFinderPattern(3, 3);
    drawFinderPattern(size - 4, 3);
    drawFinderPattern(3, size - 4);
    // The alignment pattern, centred on module (30, 30): ring 1 is light.
    for (let alignY = -2; alignY <= 2; alignY++)
      for (let alignX = -2; alignX <= 2; alignX++)
        setFunctionModule(
          30 + alignX,
          30 + alignY,
          Math.max(Math.abs(alignX), Math.abs(alignY)) != 1,
        );
    // The format information. Its 5 data bits are 01000: level L, mask 0.
    // Ten steps of division by 1335 (0x537) leave the BCH check bits.
    let formatCheck = 8;
    for (let bchStep = 0; bchStep < 10; bchStep++)
      formatCheck = (formatCheck << 1) ^ (1335 * (formatCheck >> 9));
    // 8192 is the data bits moved up 10 places; 21522 (0x5412) is the mask
    // every format information is XORed with.
    const formatBits = 21522 ^ (8192 | formatCheck);
    // The first copy, around the top left finder pattern.
    for (let lowBit = 0; lowBit < 6; lowBit++)
      setFunctionModule(8, lowBit, (formatBits >> lowBit) & 1);
    setFunctionModule(8, 7, (formatBits >> 6) & 1);
    setFunctionModule(8, 8, (formatBits >> 7) & 1);
    setFunctionModule(7, 8, (formatBits >> 8) & 1);
    for (let highBit = 9; highBit < 15; highBit++)
      setFunctionModule(14 - highBit, 8, (formatBits >> highBit) & 1);
    // The second copy, beside the other two finder patterns.
    for (let copyLowBit = 0; copyLowBit < 8; copyLowBit++)
      setFunctionModule(
        size - 1 - copyLowBit,
        8,
        (formatBits >> copyLowBit) & 1,
      );
    for (let copyHighBit = 8; copyHighBit < 15; copyHighBit++)
      setFunctionModule(
        8,
        size - 15 + copyHighBit,
        (formatBits >> copyHighBit) & 1,
      );
    // The module that is always dark.
    setFunctionModule(8, size - 8, 1);
    /** Bits of the codewords placed so far. */
    let placedBits = 0;
    // Places the codewords in pairs of columns from the right, going up and
    // down in turn and skipping the function patterns. 1072 is 134 * 8 bits.
    for (let pairColumn = size - 1; pairColumn >= 1; pairColumn -= 2) {
      // Column 6 is the timing pattern: the pairs left of it move one over.
      if (pairColumn == 6) pairColumn = 5;
      for (let step = 0; step < size; step++)
        for (let side = 0; side < 2; side++) {
          const cellX = pairColumn - side;
          const cellY = (pairColumn + 1) & 2 ? step : size - 1 - step;
          const cell = cellY * size + cellX;
          if (!reserved[cell] && placedBits < 1072) {
            modules[cell] =
              (codewords[placedBits >> 3] >> (7 - (7 & placedBits))) & 1;
            placedBits++;
          }
        }
    }
    // Mask pattern 0: flips every data module where row + column is even.
    for (let maskY = 0; maskY < size; maskY++)
      for (let maskX = 0; maskX < size; maskX++)
        if (!reserved[maskY * size + maskX] && !((maskX + maskY) & 1))
          modules[maskY * size + maskX] ^= 1;
    return modules;
  }
  /** The site name of a link, with a break after its first dot when too wide. */
  function siteName(link: string): string {
    'ram';
    const site = link.split('/')[2];
    h.setFont('Monofonto16');
    return h.stringWidth(site) > 300 ? site.replace('.', '. ') : site;
  }
  /**
   * Shows the QR code for `link` under the title `title`; a press of the left
   * wheel calls `onPress`.
   */
  function showQrCode(title: string, link: string, onPress: () => void): void {
    'ram';
    /** The code's modules; 0 when the link is too long, -1 when it failed. */
    let modules: Uint8Array | 0 | -1;
    try {
      modules = makeQrCode(link);
    } catch (error) {
      modules = -1;
    }
    cur = {
      d() {
        'ram';
        G.clear();
        if (!modules || (modules as number) < 0) {
          T(
            modules
              ? 'Not enough memory for the code.'
              : 'This link is too long.',
            200,
            150,
            18,
            3,
            0,
          );
          return T('Press left wheel to go back', 200, 276, 16, 2, 0);
        }
        T(title, 200, 18, 16, 3, 0);
        // A white square, then the dark modules on it, 5 pixels each, drawn
        // as one rectangle for each run of dark modules in a row.
        G.setColor(3).fillRect(87, 30, 311, 254).setColor(0);
        for (let row = 0; row < 37; row++)
          for (let column = 0; column < 37;) {
            if (!(modules as Uint8Array)[37 * row + column]) {
              column++;
              continue;
            }
            let runEnd = column;
            while (runEnd < 37 && (modules as Uint8Array)[37 * row + runEnd])
              runEnd++;
            G.fillRect(
              107 + 5 * column,
              50 + 5 * row,
              106 + 5 * runEnd,
              54 + 5 * row,
            );
            column = runEnd;
          }
        T(link.split('/')[2], 200, 265, 16, 2, 0);
        T('Press left wheel to go back', 200, 280, 16, 2, 0);
      },
      a(turn) {
        if (!turn) onPress();
      },
      b() {
        // no top wheel on this screen
      },
    };
    draw();
  }
  /**
   * Shows the QR code for a link, with the score added when `upload` is set.
   * A press goes back to the scoreboard menu.
   */
  function showLinkCode(
    title: string,
    link: string,
    score: ZionTrailScore,
    upload?: number,
  ): void {
    'ram';
    try {
      showQrCode(
        title,
        upload ? link + '#' + encodeForLink(packScore(score)) : link,
        () => ld('net', 'uMenu', [score as never, upload ? 0 : 2]),
      );
    } catch (error) {
      oops(error);
    }
  }
  /** Shows the score as a code to type in on the scoreboard page. */
  function showTypedCode(score: ZionTrailScore, link: string): void {
    'ram';
    try {
      const groups = encodeForTyping(packScore(score));
      page(
        'Your code',
        'On your phone open\n' +
          siteName(link) +
          '\nand choose Type a code. Enter:\n\n' +
          groups.slice(0, 3).join('-') +
          '\n' +
          groups.slice(3).join('-'),
        () => ld('net', 'uMenu', [score as never, 1]),
      );
    } catch (error) {
      oops(error);
    }
  }
  return { qr: showLinkCode, code: showTypedCode };
});
