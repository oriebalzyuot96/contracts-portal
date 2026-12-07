/**
 * Key derivation of security handler revision 6 (ISO 32000-2, 7.6.4.3.3 and 7.6.4.4): the
 * hardened hash of algorithm 2.B, the /U, /UE, /O, /OE and /Perms entries (algorithms 8 to 10),
 * and authentication of a password against them (algorithms 2.A, 11, 12 and 13). Revision 5, the
 * withdrawn Adobe extension with a plain SHA-256, is read but never written.
 */
import { sha } from '../security/ciphers';
import { PasswordRole } from '../enums/protect-password-role.enum';
import { ProtectErrorCode } from '../enums/protect-error-code.enum';
import { PdfProtectError } from './errors';
import { PROTECT_LIMITS } from '../constants/protect.constants';
import { permissionBytes } from './permissions';
import type { Authentication, EncryptionEntries, ModernKeys, RandomSource } from '../types/protect.types';
import { AesCbcKey } from './web-aes';

const EMPTY = new Uint8Array(0);
const ZERO_IV = new Uint8Array(16);
const SHA_BITS = [256, 384, 512] as const;

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

/** The first 16 bytes of E as a big-endian number, modulo 3. */
function mod3(e: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < 16; i++) sum += e[i];
  return sum % 3;
}

/**
 * Algorithm 2.B. `userData` is the 48-byte /U when hashing an owner password, else empty. The
 * loop runs at least 64 rounds and then until the last byte of E is at most the number of
 * rounds done minus 32.
 */
export async function hardenedHash(
  password: Uint8Array,
  salt: Uint8Array,
  userData: Uint8Array = EMPTY
): Promise<Uint8Array> {
  let k = await sha(256, concatBytes(password, salt, userData));
  for (let rounds = 1; ; rounds++) {
    if (rounds > PROTECT_LIMITS.maxHashRounds)
      throw new PdfProtectError(
        ProtectErrorCode.MalformedEncryption,
        'The password hash did not terminate'
      );
    const unit = concatBytes(password, k, userData);
    const k1 = new Uint8Array(unit.length * 64);
    for (let i = 0; i < 64; i++) k1.set(unit, i * unit.length);
    const key = await AesCbcKey.import(k.subarray(0, 16));
    const e = await key.encryptBlocks(k.subarray(16, 32), k1);
    k = await sha(SHA_BITS[mod3(e)], e);
    if (rounds >= 64 && e[e.length - 1] <= rounds - 32) break;
  }
  return k.slice(0, 32);
}

function hashFor(revision: number) {
  return revision === 5
    ? (password: Uint8Array, salt: Uint8Array, userData: Uint8Array = EMPTY) =>
        sha(256, concatBytes(password, salt, userData))
    : hardenedHash;
}

/** The 16 bytes /Perms encrypts (algorithm 10); the last four are random. */
export function permsBlock(
  bits: number,
  encryptMetadata: boolean,
  random: RandomSource
): Uint8Array {
  return concatBytes(
    permissionBytes(bits),
    Uint8Array.of(0xff, 0xff, 0xff, 0xff, encryptMetadata ? 0x54 : 0x46, 0x61, 0x64, 0x62),
    random(4)
  );
}

/** Algorithms 8, 9 and 10: the R6 entries for a file key and the two prepared passwords. */
export async function createModernKeys(
  fileKey: Uint8Array,
  userPassword: Uint8Array,
  ownerPassword: Uint8Array,
  bits: number,
  encryptMetadata: boolean,
  random: RandomSource
): Promise<ModernKeys> {
  const userValidation = random(8);
  const userKeySalt = random(8);
  const u = concatBytes(
    await hardenedHash(userPassword, userValidation),
    userValidation,
    userKeySalt
  );
  const userWrap = await AesCbcKey.import(await hardenedHash(userPassword, userKeySalt));
  const ue = await userWrap.encryptBlocks(ZERO_IV, fileKey);
  const ownerValidation = random(8);
  const ownerKeySalt = random(8);
  const o = concatBytes(
    await hardenedHash(ownerPassword, ownerValidation, u),
    ownerValidation,
    ownerKeySalt
  );
  const ownerWrap = await AesCbcKey.import(await hardenedHash(ownerPassword, ownerKeySalt, u));
  const oe = await ownerWrap.encryptBlocks(ZERO_IV, fileKey);
  const file = await AesCbcKey.import(fileKey);
  const perms = await file.encryptBlock(permsBlock(bits, encryptMetadata, random));
  return { u, ue, o, oe, perms };
}

/**
 * Algorithm 2.A: the file key a password unlocks, trying it as the owner password first, or
 * null when it is neither password.
 */
export async function authenticateModern(
  entries: EncryptionEntries,
  password: Uint8Array
): Promise<Authentication | null> {
  if (
    entries.o.length < 48 ||
    entries.u.length < 48 ||
    entries.oe.length < 32 ||
    entries.ue.length < 32
  )
    throw new PdfProtectError(
      ProtectErrorCode.MalformedEncryption,
      'The encryption dictionary entries are too short'
    );
  const hash = hashFor(entries.revision);
  const u = entries.u.subarray(0, 48);
  const o = entries.o.subarray(0, 48);
  if (sameBytes(await hash(password, o.subarray(32, 40), u), o.subarray(0, 32))) {
    const wrap = await AesCbcKey.import(await hash(password, o.subarray(40, 48), u));
    const fileKey = await wrap.decryptBlocks(ZERO_IV, entries.oe.subarray(0, 32));
    return { fileKey, role: PasswordRole.Owner };
  }
  if (sameBytes(await hash(password, u.subarray(32, 40)), u.subarray(0, 32))) {
    const wrap = await AesCbcKey.import(await hash(password, u.subarray(40, 48)));
    const fileKey = await wrap.decryptBlocks(ZERO_IV, entries.ue.subarray(0, 32));
    return { fileKey, role: PasswordRole.User };
  }
  return null;
}

/**
 * Algorithm 13: whether /Perms, decrypted with the file key, carries the marker and the same
 * permissions and metadata choice as the dictionary's own /P and /EncryptMetadata.
 */
export async function verifyPerms(
  entries: EncryptionEntries,
  fileKey: Uint8Array
): Promise<boolean> {
  if (entries.perms.length < 16) return false;
  const key = await AesCbcKey.import(fileKey);
  const block = await key.decryptBlock(entries.perms.subarray(0, 16));
  if (block[9] !== 0x61 || block[10] !== 0x64 || block[11] !== 0x62) return false;
  if (!sameBytes(block.subarray(0, 4), permissionBytes(entries.permissionBits))) return false;
  return block[8] === (entries.encryptMetadata ? 0x54 : 0x46);
}
