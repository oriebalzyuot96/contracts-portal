import { spinDigest, ShaName } from './sha';
import { TaskSlicer } from '../../core/utils/schedule.util';

/**
 * The password hash of w:documentProtection (ECMA-376 Part 1 17.15.1.29 and Part 4), as
 * Word computes it ([MS-OI29500], documentProtection): the password first becomes Word's legacy 32-bit key,
 * whose four little-endian bytes are written as upper-case hex and hashed as UTF-16 text with
 * the salt; the hash is then hashed again spinCount times with the iteration number after it.
 */

/** Initial high words by password length, and the key matrix, of the legacy key in ECMA-376 Part 4. */
const INITIAL = [0xe1f0, 0x1d0f, 0xcc9c, 0x84c0, 0x110c, 0x0e10, 0xf1ce, 0x313e, 0x1872, 0xe139, 0xd40f, 0x84f9, 0x280c, 0xa96a, 0x4ec3];
const MATRIX = [
  [0xaefc, 0x4dd9, 0x9bb2, 0x2745, 0x4e8a, 0x9d14, 0x2a09],
  [0x7b61, 0xf6c2, 0xfda5, 0xeb6b, 0xc6f7, 0x9dcf, 0x2bbf],
  [0x4563, 0x8ac6, 0x05ad, 0x0b5a, 0x16b4, 0x2d68, 0x5ad0],
  [0x0375, 0x06ea, 0x0dd4, 0x1ba8, 0x3750, 0x6ea0, 0xdd40],
  [0xd849, 0xa0b3, 0x5147, 0xa28e, 0x553d, 0xaa7a, 0x44d5],
  [0x6f45, 0xde8a, 0xad35, 0x4a4b, 0x9496, 0x390d, 0x721a],
  [0xeb23, 0xc667, 0x9cef, 0x29ff, 0x53fe, 0xa7fc, 0x5fd9],
  [0x47d3, 0x8fa6, 0x0f6d, 0x1eda, 0x3db4, 0x7b68, 0xf6d0],
  [0xb861, 0x60e3, 0xc1c6, 0x93ad, 0x377b, 0x6ef6, 0xddec],
  [0x45a0, 0x8b40, 0x06a1, 0x0d42, 0x1a84, 0x3508, 0x6a10],
  [0xaa51, 0x4483, 0x8906, 0x022d, 0x045a, 0x08b4, 0x1168],
  [0x76b4, 0xed68, 0xcaf1, 0x85c3, 0x1ba7, 0x374e, 0x6e9c],
  [0x3730, 0x6e60, 0xdcc0, 0xa9a1, 0x4363, 0x86c6, 0x1dad],
  [0x3331, 0x6662, 0xccc4, 0x89a9, 0x0373, 0x06e6, 0x0dcc],
  [0x1021, 0x2042, 0x4084, 0x8108, 0x1231, 0x2462, 0x48c4],
];
const MAX_LENGTH = 15;

/** Word's legacy password key: high word from the matrix, low word from the rotating XOR. */
export function legacyKey(password: string): number {
  const bytes = Array.from(password.slice(0, MAX_LENGTH), (c) => {
    const u = c.charCodeAt(0);
    return u & 0xff || u >> 8;
  });
  if (!bytes.length) return 0;
  let high = INITIAL[bytes.length - 1];
  bytes.forEach((b, i) => {
    const row = MATRIX[MAX_LENGTH - bytes.length + i];
    for (let bit = 0; bit < 7; bit++) if (b & (1 << bit)) high ^= row[bit];
  });
  const rotate = (v: number) => ((v >> 14) & 1) | ((v << 1) & 0x7fff);
  let low = 0;
  for (let i = bytes.length - 1; i >= 0; i--) low = rotate(low) ^ bytes[i];
  low = rotate(low) ^ bytes.length ^ 0xce4b;
  return ((high << 16) | low) >>> 0;
}

/** w:cryptAlgorithmSid values and the WebCrypto names they stand for. */
export const ALGORITHM_SIDS: Record<string, string> = { '4': 'SHA-1', '12': 'SHA-256', '13': 'SHA-384', '14': 'SHA-512' };

/** A WebCrypto digest name for w:algorithmName or w:cryptAlgorithmSid; null when unsupported (MD5...). */
export function digestName(algorithmName: string | null, sid: string | null): string | null {
  if (algorithmName) {
    const n = algorithmName.toUpperCase().replace(/^SHA-?/, 'SHA-');
    return ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'].includes(n) ? n : null;
  }
  return ALGORITHM_SIDS[sid ?? '4'] ?? null;
}

export async function protectionHash(password: string, salt: Uint8Array, spin: number, digest = 'SHA-512'): Promise<Uint8Array> {
  const le = new Uint8Array(4);
  new DataView(le.buffer).setUint32(0, legacyKey(password), true);
  const hex = Array.from(le, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const input = new Uint8Array(salt.length + hex.length * 2);
  input.set(salt);
  for (let i = 0; i < hex.length; i++) input[salt.length + i * 2] = hex.charCodeAt(i);
  const h = new Uint8Array(await crypto.subtle.digest(digest, input));
  return spinDigest(digest as ShaName, h, spin, false, new TaskSlicer());
}
