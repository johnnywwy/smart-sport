/**
 * 零依赖标准 QR 码（ISO/IEC 18004）Byte 模式、ECC-L 编码器（Version 1–4，支持 1–78 字节 UTF-8）。
 * 生成的矩阵可被手机微信 / 相机直接扫码识别。
 */

const VERSIONS = [
  {
    version: 1,
    size: 21,
    dataCodewords: 19,
    ecCodewords: 7,
    align: [] as number[],
  },
  { version: 2, size: 25, dataCodewords: 34, ecCodewords: 10, align: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, ecCodewords: 15, align: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, ecCodewords: 20, align: [6, 26] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255] ?? 0;
}

function gfMul(a: number, b: number) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[(GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0)] ?? 0;
}

function rsGenerator(degree: number) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const factor = GF_EXP[i] ?? 1;
    for (let j = 0; j < poly.length; j++) {
      next[j] = (next[j] ?? 0) ^ (poly[j] ?? 0);
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(poly[j] ?? 0, factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: number[], ecLen: number) {
  const gen = rsGenerator(ecLen);
  const res = new Array<number>(ecLen).fill(0);
  for (const byte of data) {
    const factor = byte ^ (res[0] ?? 0);
    res.shift();
    res.push(0);
    for (let i = 0; i < ecLen; i++) {
      res[i] = (res[i] ?? 0) ^ gfMul(gen[i + 1] ?? 0, factor);
    }
  }
  return res;
}

function formatBits(mask: number) {
  // ECC-L = 01
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text));
  const spec =
    VERSIONS.find((v) => bytes.length + 2 <= v.dataCodewords) ??
    VERSIONS[VERSIONS.length - 1];
  if (!spec) return [[true]];

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(Math.min(bytes.length, spec.dataCodewords - 2), 8);
  for (const b of bytes.slice(0, spec.dataCodewords - 2)) pushBits(b, 8);
  const capacityBits = spec.dataCodewords * 8;
  for (let i = 0; i < 4 && bits.length < capacityBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) byte = (byte << 1) | (bits[i + b] ?? 0);
    dataCodewords.push(byte);
  }
  const pads = [0xec, 0x11];
  for (let i = 0; dataCodewords.length < spec.dataCodewords; i++) {
    dataCodewords.push(pads[i % 2] ?? 0xec);
  }
  const codewords = [
    ...dataCodewords,
    ...rsEncode(dataCodewords, spec.ecCodewords),
  ];

  const n = spec.size;
  const grid = Array.from({ length: n }, () =>
    new Array<boolean>(n).fill(false),
  );
  const reserved = Array.from({ length: n }, () =>
    new Array<boolean>(n).fill(false),
  );
  const set = (r: number, c: number, val: boolean) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      const row = grid[r];
      const resRow = reserved[r];
      if (row && resRow) {
        row[c] = val;
        resRow[c] = true;
      }
    }
  };

  const placeFinder = (tr: number, tc: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const core = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        set(tr + dr, tc + dc, inside && (border || core));
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  // Alignment pattern (Version 2+)
  if (spec.align.length >= 2) {
    const center = spec.align[spec.align.length - 1] ?? 18;
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const on =
          Math.max(Math.abs(dr), Math.abs(dc)) === 2 || (dr === 0 && dc === 0);
        set(center + dr, center + dc, on);
      }
    }
  }

  // Dark module & reserve format info
  set(n - 8, 8, true);
  const resRow8 = reserved[8];
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      if (resRow8) resRow8[i] = true;
      const ri = reserved[i];
      if (ri) ri[8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    if (resRow8) resRow8[n - 1 - i] = true;
    const rn = reserved[n - 1 - i];
    if (rn) rn[8] = true;
  }

  // Place data bits with mask 0 ((r + c) % 2 === 0)
  const bitStream: number[] = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) bitStream.push((cw >> i) & 1);
  }
  let bi = 0;
  let up = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < n; step++) {
      const r = up ? n - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (!reserved[r]?.[c]) {
          const bit = (bitStream[bi++] ?? 0) === 1;
          const masked = (r + c) % 2 === 0 ? !bit : bit;
          const row = grid[r];
          if (row) row[c] = masked;
        }
      }
    }
    up = !up;
  }

  // Write format info for mask 0
  const fmt = formatBits(0);
  const fbit = (i: number) => ((fmt >> i) & 1) === 1;
  const coords1: [number, number][] = [
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [8, 7],
    [8, 8],
    [7, 8],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
  ];
  const coords2: [number, number][] = [
    [n - 1, 8],
    [n - 2, 8],
    [n - 3, 8],
    [n - 4, 8],
    [n - 5, 8],
    [n - 6, 8],
    [n - 7, 8],
    [8, n - 8],
    [8, n - 7],
    [8, n - 6],
    [8, n - 5],
    [8, n - 4],
    [8, n - 3],
    [8, n - 2],
    [8, n - 1],
  ];
  for (let i = 0; i < 15; i++) {
    const bit = fbit(14 - i);
    const c1 = coords1[i];
    const c2 = coords2[i];
    if (c1) {
      const r1 = grid[c1[0]];
      if (r1) r1[c1[1]] = bit;
    }
    if (c2) {
      const r2 = grid[c2[0]];
      if (r2) r2[c2[1]] = bit;
    }
  }

  return grid;
}
