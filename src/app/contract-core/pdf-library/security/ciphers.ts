/**
 * The ciphers of the PDF standard security handler, synchronous because objects are decrypted as
 * they are first read: MD5 (key derivation, which WebCrypto does not offer), RC4, and AES in CBC
 * mode for 128- and 256-bit keys. Hashing of the SHA-2 family goes through WebCrypto.
 */

// ---- MD5 (RFC 1321) ---------------------------------------------------------------------------

const MD5_SHIFT = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14,
  20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6,
  10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const MD5_K = Array.from(
  { length: 64 },
  (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0
);

export function md5(data: Uint8Array): Uint8Array {
  const length = data.length;
  const padded = new Uint8Array(((length + 72) >> 6) << 6);
  padded.set(data);
  padded[length] = 0x80;
  const bits = length * 8;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, bits >>> 0, true);
  view.setUint32(padded.length - 4, Math.floor(bits / 2 ** 32), true);
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const m = new Uint32Array(16);
  for (let block = 0; block < padded.length; block += 64) {
    for (let i = 0; i < 16; i++) m[i] = view.getUint32(block + i * 4, true);
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i++) {
      let f: number;
      let g: number;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) & 15;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) & 15;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) & 15;
      }
      const temp = d;
      d = c;
      c = b;
      const sum = (a + f + MD5_K[i] + m[g]) >>> 0;
      b = (b + ((sum << MD5_SHIFT[i]) | (sum >>> (32 - MD5_SHIFT[i])))) >>> 0;
      a = temp;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }
  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  [a0, b0, c0, d0].forEach((v, i) => outView.setUint32(i * 4, v, true));
  return out;
}

// ---- RC4 --------------------------------------------------------------------------------------

export function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 0xff;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = new Uint8Array(data.length);
  for (let k = 0, i = 0, j = 0; k < data.length; k++) {
    i = (i + 1) & 0xff;
    j = (j + s[i]) & 0xff;
    [s[i], s[j]] = [s[j], s[i]];
    out[k] = data[k] ^ s[(s[i] + s[j]) & 0xff];
  }
  return out;
}

// ---- AES (FIPS 197) ---------------------------------------------------------------------------

const SBOX = new Uint8Array(256);
const INV_SBOX = new Uint8Array(256);
(() => {
  let p = 1;
  let q = 1;
  do {
    p = p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0);
    q ^= q << 1;
    q ^= q << 2;
    q ^= q << 4;
    q &= 0xff;
    if (q & 0x80) q ^= 0x09;
    const x =
      q ^
      ((q << 1) | (q >> 7)) ^
      ((q << 2) | (q >> 6)) ^
      ((q << 3) | (q >> 5)) ^
      ((q << 4) | (q >> 4));
    SBOX[p] = (x ^ 0x63) & 0xff;
  } while (p !== 1);
  SBOX[0] = 0x63;
  for (let i = 0; i < 256; i++) INV_SBOX[SBOX[i]] = i;
})();

const xtime = (b: number) => ((b << 1) ^ (b & 0x80 ? 0x1b : 0)) & 0xff;
const mul = (a: number, b: number) => {
  let result = 0;
  for (; b; b >>= 1, a = xtime(a)) if (b & 1) result ^= a;
  return result;
};

function expandKey(key: Uint8Array): Uint8Array[] {
  const nk = key.length / 4;
  const rounds = nk + 6;
  const words: number[][] = [];
  for (let i = 0; i < nk; i++)
    words.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
  let rcon = 1;
  for (let i = nk; i < 4 * (rounds + 1); i++) {
    let t = words[i - 1].slice();
    if (i % nk === 0) {
      t = [SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]];
      rcon = xtime(rcon);
    } else if (nk > 6 && i % nk === 4) {
      t = t.map(b => SBOX[b]);
    }
    words.push(words[i - nk].map((b, k) => b ^ t[k]));
  }
  const roundKeys: Uint8Array[] = [];
  for (let r = 0; r <= rounds; r++)
    roundKeys.push(Uint8Array.from(words.slice(r * 4, r * 4 + 4).flat()));
  return roundKeys;
}

function encryptBlock(block: Uint8Array, keys: Uint8Array[]): Uint8Array {
  const s = block.slice();
  const rounds = keys.length - 1;
  for (let i = 0; i < 16; i++) s[i] ^= keys[0][i];
  for (let r = 1; r <= rounds; r++) {
    for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
    const t = s.slice();
    for (let c = 0; c < 4; c++)
      for (let row = 0; row < 4; row++) s[c * 4 + row] = t[((c + row) % 4) * 4 + row];
    if (r < rounds) {
      for (let c = 0; c < 4; c++) {
        const [a0, a1, a2, a3] = [s[c * 4], s[c * 4 + 1], s[c * 4 + 2], s[c * 4 + 3]];
        s[c * 4] = xtime(a0) ^ (xtime(a1) ^ a1) ^ a2 ^ a3;
        s[c * 4 + 1] = a0 ^ xtime(a1) ^ (xtime(a2) ^ a2) ^ a3;
        s[c * 4 + 2] = a0 ^ a1 ^ xtime(a2) ^ (xtime(a3) ^ a3);
        s[c * 4 + 3] = xtime(a0) ^ a0 ^ a1 ^ a2 ^ xtime(a3);
      }
    }
    for (let i = 0; i < 16; i++) s[i] ^= keys[r][i];
  }
  return s;
}

function decryptBlock(block: Uint8Array, keys: Uint8Array[]): Uint8Array {
  const s = block.slice();
  const rounds = keys.length - 1;
  for (let i = 0; i < 16; i++) s[i] ^= keys[rounds][i];
  for (let r = rounds - 1; r >= 0; r--) {
    const t = s.slice();
    for (let c = 0; c < 4; c++)
      for (let row = 0; row < 4; row++) s[((c + row) % 4) * 4 + row] = t[c * 4 + row];
    for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]];
    for (let i = 0; i < 16; i++) s[i] ^= keys[r][i];
    if (r > 0) {
      for (let c = 0; c < 4; c++) {
        const [a0, a1, a2, a3] = [s[c * 4], s[c * 4 + 1], s[c * 4 + 2], s[c * 4 + 3]];
        s[c * 4] = mul(a0, 14) ^ mul(a1, 11) ^ mul(a2, 13) ^ mul(a3, 9);
        s[c * 4 + 1] = mul(a0, 9) ^ mul(a1, 14) ^ mul(a2, 11) ^ mul(a3, 13);
        s[c * 4 + 2] = mul(a0, 13) ^ mul(a1, 9) ^ mul(a2, 14) ^ mul(a3, 11);
        s[c * 4 + 3] = mul(a0, 11) ^ mul(a1, 13) ^ mul(a2, 9) ^ mul(a3, 14);
      }
    }
  }
  return s;
}

/** AES-CBC encryption; with `pad`, PKCS#7 padding is added (else the data must be whole blocks). */
export function aesCbcEncrypt(
  key: Uint8Array,
  iv: Uint8Array,
  data: Uint8Array,
  pad = true
): Uint8Array {
  const keys = expandKey(key);
  const padLength = pad ? 16 - (data.length % 16) : 0;
  const input = new Uint8Array(data.length + padLength);
  input.set(data);
  input.fill(padLength, data.length);
  const out = new Uint8Array(input.length);
  let previous = iv;
  for (let i = 0; i + 16 <= input.length; i += 16) {
    const block = input.slice(i, i + 16);
    for (let k = 0; k < 16; k++) block[k] ^= previous[k];
    previous = encryptBlock(block, keys);
    out.set(previous, i);
  }
  return out;
}

/** AES-CBC decryption; with `unpad`, valid PKCS#7 padding is removed (invalid padding is left as is). */
export function aesCbcDecrypt(
  key: Uint8Array,
  iv: Uint8Array,
  data: Uint8Array,
  unpad = true
): Uint8Array {
  const keys = expandKey(key);
  const usable = data.length - (data.length % 16);
  const out = new Uint8Array(usable);
  let previous = iv;
  for (let i = 0; i < usable; i += 16) {
    const block = data.subarray(i, i + 16);
    const plain = decryptBlock(block, keys);
    for (let k = 0; k < 16; k++) out[i + k] = plain[k] ^ previous[k];
    previous = block;
  }
  if (!unpad || !usable) return out;
  const padLength = out[usable - 1];
  if (padLength < 1 || padLength > 16) return out;
  for (let k = usable - padLength; k < usable; k++) if (out[k] !== padLength) return out;
  return out.subarray(0, usable - padLength);
}

/** SHA-256, SHA-384 or SHA-512 through WebCrypto. */
export async function sha(bits: 256 | 384 | 512, data: Uint8Array): Promise<Uint8Array> {
  const digest = await globalThis.crypto.subtle.digest(`SHA-${bits}`, data as BufferSource);
  return new Uint8Array(digest);
}

export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}
