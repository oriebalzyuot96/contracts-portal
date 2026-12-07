/** CRC-32 (IEEE 802.3, the zip checksum), computed over chunks as they arrive. */
let tables: Uint32Array | null = null;

/** Eight 256-entry tables back to back: table k advances the CRC over a byte followed by k zero bytes. */
function crcTables(): Uint32Array {
  if (tables) return tables;
  tables = new Uint32Array(8 * 256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tables[n] = c >>> 0;
  }
  for (let n = 0; n < 256; n++) {
    let c = tables[n];
    for (let k = 1; k < 8; k++) {
      c = tables[c & 0xff] ^ (c >>> 8);
      tables[k * 256 + n] = c >>> 0;
    }
  }
  return tables;
}

/** Folds `bytes` into a running CRC; start with 0 and pass the result of the previous chunk. */
export function crc32(bytes: Uint8Array, previous = 0): number {
  const t = crcTables();
  let c = ~previous >>> 0;
  const n = bytes.length;
  let i = 0;
  for (const end = n - (n & 7); i < end; i += 8) {
    const one = (bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) ^ c;
    c =
      t[1792 + (one & 0xff)] ^
      t[1536 + ((one >>> 8) & 0xff)] ^
      t[1280 + ((one >>> 16) & 0xff)] ^
      t[1024 + (one >>> 24)] ^
      t[768 + bytes[i + 4]] ^
      t[512 + bytes[i + 5]] ^
      t[256 + bytes[i + 6]] ^
      t[bytes[i + 7]];
  }
  for (; i < n; i++) c = t[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}
