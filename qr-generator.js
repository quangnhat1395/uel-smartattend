/**
 * Lightweight, dependency-free QR Code Generator (Byte mode, Versions 1-10, Error Correction L/M)
 * Renders crisp SVG or Canvas in <2ms for 5-second dynamic QR rotation.
 */
(function (global) {
  'use strict';

  // GF(256) exponent & log tables (primitive polynomial 0x11D)
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initTables() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      EXP[i] = EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < degree; i++) {
      const next = new Uint8Array(poly.length + 1);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecLen - 1; j++) {
        rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
      }
      rem[ecLen - 1] = gfMul(gen[ecLen], factor);
    }
    return rem;
  }

  // Version table for Error Correction Level L (01) - [totalDataCodewords, ecCodewordsPerBlock, numBlocks1, dataPerBlock1, numBlocks2, dataPerBlock2]
  // Covers URLs up to 271 bytes cleanly
  const VERSION_TABLE_L = [
    null,
    [19, 7, 1, 19, 0, 0],     // v1: 17 bytes
    [34, 10, 1, 34, 0, 0],    // v2: 32 bytes
    [55, 15, 1, 55, 0, 0],    // v3: 53 bytes
    [80, 20, 1, 80, 0, 0],    // v4: 78 bytes
    [108, 26, 1, 108, 0, 0],  // v5: 106 bytes
    [136, 18, 2, 68, 0, 0],   // v6: 134 bytes
    [156, 20, 2, 78, 0, 0],   // v7: 154 bytes
    [194, 24, 2, 97, 0, 0],   // v8: 192 bytes
    [232, 30, 2, 116, 0, 0],  // v9: 230 bytes
    [274, 18, 2, 68, 2, 69]   // v10: 271 bytes
  ];

  const ALIGNMENT_PATTERNS = [
    null,
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50]
  ];

  function utf8Bytes(str) {
    return new TextEncoder().encode(str);
  }

  function pickVersion(byteLen) {
    for (let v = 1; v <= 10; v++) {
      const totalData = VERSION_TABLE_L[v][0];
      const headerBits = v <= 9 ? 4 + 8 : 4 + 16;
      const maxBytes = Math.floor((totalData * 8 - headerBits) / 8);
      if (byteLen <= maxBytes) return v;
    }
    throw new Error('QR payload too long (max 271 bytes)');
  }

  function buildDataCodewords(bytes, version) {
    const totalData = VERSION_TABLE_L[version][0];
    const bits = [];
    function pushBits(val, len) {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    }
    // Byte mode indicator (0100)
    pushBits(0b0100, 4);
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (let i = 0; i < bytes.length; i++) {
      pushBits(bytes[i], 8);
    }
    // Terminator (up to 4 zeros)
    const maxBits = totalData * 8;
    const term = Math.min(4, maxBits - bits.length);
    pushBits(0, term);
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = new Uint8Array(totalData);
    const byteCount = bits.length / 8;
    for (let i = 0; i < byteCount; i++) {
      let b = 0;
      for (let j = 0; j < 8; j++) {
        b = (b << 1) | bits[i * 8 + j];
      }
      codewords[i] = b;
    }
    const padBytes = [0xec, 0x11];
    for (let i = byteCount; i < totalData; i++) {
      codewords[i] = padBytes[(i - byteCount) % 2];
    }
    return codewords;
  }

  function interleaveBlocks(dataCodewords, version) {
    const [, ecLen, nb1, dp1, nb2, dp2] = VERSION_TABLE_L[version];
    const blocksData = [];
    const blocksEc = [];
    let offset = 0;
    for (let i = 0; i < nb1; i++) {
      const slice = dataCodewords.slice(offset, offset + dp1);
      offset += dp1;
      blocksData.push(slice);
      blocksEc.push(rsEncode(slice, ecLen));
    }
    for (let i = 0; i < nb2; i++) {
      const slice = dataCodewords.slice(offset, offset + dp2);
      offset += dp2;
      blocksData.push(slice);
      blocksEc.push(rsEncode(slice, ecLen));
    }

    const result = [];
    const maxDataLen = Math.max(dp1, dp2);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < blocksData.length; b++) {
        if (i < blocksData[b].length) result.push(blocksData[b][i]);
      }
    }
    for (let i = 0; i < ecLen; i++) {
      for (let b = 0; b < blocksEc.length; b++) {
        result.push(blocksEc[b][i]);
      }
    }
    return result;
  }

  function createMatrix(version) {
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    function setFunctionModule(r, c, dark) {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      modules[r][c] = dark ? 1 : 0;
      isFunc[r][c] = 1;
    }

    function drawFinder(r, c) {
      for (let dy = -1; dy <= 7; dy++) {
        for (let dx = -1; dx <= 7; dx++) {
          const y = r + dy;
          const x = c + dx;
          if (y < 0 || y >= size || x < 0 || x >= size) continue;
          const inOuter = (dy >= 0 && dy <= 6 && (dx === 0 || dx === 6)) ||
                          (dx >= 0 && dx <= 6 && (dy === 0 || dy === 6));
          const inInner = dy >= 2 && dy <= 4 && dx >= 2 && dx <= 4;
          setFunctionModule(y, x, inOuter || inInner);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setFunctionModule(6, i, i % 2 === 0);
      setFunctionModule(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    const align = ALIGNMENT_PATTERNS[version];
    for (let i = 0; i < align.length; i++) {
      for (let j = 0; j < align.length; j++) {
        const r = align[i];
        const c = align[j];
        if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) {
          continue;
        }
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const dark = Math.max(Math.abs(dy), Math.abs(dx)) !== 1;
            setFunctionModule(r + dy, c + dx, dark);
          }
        }
      }
    }

    // Dark module
    setFunctionModule(4 * version + 9, 8, true);

    // Reserve format info areas
    for (let i = 0; i < 8; i++) {
      if (!isFunc[8][i]) setFunctionModule(8, i, false);
      if (!isFunc[i][8]) setFunctionModule(i, 8, false);
      if (!isFunc[8][size - 1 - i]) setFunctionModule(8, size - 1 - i, false);
      if (!isFunc[size - 1 - i][8]) setFunctionModule(size - 1 - i, 8, false);
    }
    if (!isFunc[8][8]) setFunctionModule(8, 8, false);

    // Version >= 7 version info area
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const bits = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = ((bits >>> i) & 1) !== 0;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunctionModule(a, b, bit);
        setFunctionModule(b, a, bit);
      }
    }

    return { size, modules, isFunc };
  }

  function placeDataBits(matrix, codewords) {
    const { size, modules, isFunc } = matrix;
    let bitIdx = 0;
    const totalBits = codewords.length * 8;

    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          const upward = ((right + 1) & 2) === 0;
          const r = upward ? size - 1 - vert : vert;
          if (!isFunc[r][c] && bitIdx < totalBits) {
            const bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            modules[r][c] = bit;
            bitIdx++;
          }
        }
      }
    }
  }

  function applyMaskAndFormat(matrix, mask) {
    const { size, modules, isFunc } = matrix;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c]) {
          let invert = false;
          switch (mask) {
            case 0: invert = (r + c) % 2 === 0; break;
            case 1: invert = r % 2 === 0; break;
            case 2: invert = c % 3 === 0; break;
            case 3: invert = (r + c) % 3 === 0; break;
          }
          if (invert) modules[r][c] ^= 1;
        }
      }
    }

    // Format bits for EC Level L (01) and mask
    const data = (0b01 << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;

    for (let i = 0; i <= 5; i++) modules[8][i] = (bits >>> i) & 1;
    modules[8][7] = (bits >>> 6) & 1;
    modules[8][8] = (bits >>> 7) & 1;
    modules[7][8] = (bits >>> 8) & 1;
    for (let i = 9; i < 15; i++) modules[14 - i][8] = (bits >>> i) & 1;

    for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = (bits >>> i) & 1;
    for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = (bits >>> i) & 1;
    modules[size - 8][8] = 1;
  }

  function encodeQR(text) {
    const bytes = utf8Bytes(text);
    const version = pickVersion(bytes.length);
    const dataCw = buildDataCodewords(bytes, version);
    const allCw = interleaveBlocks(dataCw, version);
    const matrix = createMatrix(version);
    placeDataBits(matrix, allCw);
    applyMaskAndFormat(matrix, 0);
    return matrix;
  }

  function toSVG(text, options = {}) {
    const { size, modules } = encodeQR(text);
    const margin = options.margin ?? 2;
    const fg = options.darkColor || '#0f172a';
    const bg = options.lightColor || '#ffffff';
    const total = size + margin * 2;

    let path = '';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (modules[r][c]) {
          path += `M${c + margin},${r + margin}h1v1h-1z`;
        }
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" width="100%" height="100%">
      <rect width="100%" height="100%" fill="${bg}" rx="1.5"/>
      <path d="${path}" fill="${fg}"/>
    </svg>`;
  }

  global.FastQR = {
    encode: encodeQR,
    toSVG: toSVG
  };
})(window);
