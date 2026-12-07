/**
 * Key derivation of security handler revisions 2 to 4 (ISO 32000-2, 7.6.4.3.2 and 7.6.4.4,
 * algorithms 2 to 7). This module writes revision 4 with AES-128 only; revisions 2 and 3 are
 * derived here so that their protection can be removed. MD5 and RC4 come from `security/`.
 */
import { md5, rc4 } from '../security/ciphers';
import { PasswordRole } from '../enums/protect-password-role.enum';
import { PROTECT_LIMITS } from '../constants/protect.constants';
import { concatBytes, sameBytes } from './modern-keys';
import { permissionBytes } from './permissions';
import type { Authentication, EncryptionEntries, LegacyKeys } from '../types/protect.types';

const PADDING = Uint8Array.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);
const UNENCRYPTED_METADATA = Uint8Array.of(0xff, 0xff, 0xff, 0xff);
const EMPTY = new Uint8Array(0);

/** A password cut or padded to 32 bytes. */
export function padPassword(password: Uint8Array): Uint8Array {
  const size = PROTECT_LIMITS.maxLegacyPasswordBytes;
  const out = new Uint8Array(size);
  const kept = password.subarray(0, size);
  out.set(kept);
  out.set(PADDING.subarray(0, size - kept.length), kept.length);
  return out;
}

const xorKey = (key: Uint8Array, value: number) => key.map(byte => byte ^ value);

/** The RC4 key made from the owner password (algorithm 3, steps a to d). */
function ownerRc4Key(ownerPassword: Uint8Array, revision: number, keyBytes: number): Uint8Array {
  let digest = md5(padPassword(ownerPassword));
  if (revision >= 3) for (let i = 0; i < 50; i++) digest = md5(digest);
  return digest.slice(0, keyBytes);
}

/** Algorithm 3: the /O entry. */
export function legacyOwnerEntry(
  ownerPassword: Uint8Array,
  userPassword: Uint8Array,
  revision: number,
  keyBytes: number
): Uint8Array {
  const key = ownerRc4Key(ownerPassword, revision, keyBytes);
  let value = rc4(key, padPassword(userPassword));
  if (revision >= 3) for (let i = 1; i <= 19; i++) value = rc4(xorKey(key, i), value);
  return value;
}

/** Algorithm 2: the file key from the user password and the dictionary's entries. */
export function legacyFileKey(entries: EncryptionEntries, userPassword: Uint8Array): Uint8Array {
  const plainMetadata = entries.revision >= 4 && !entries.encryptMetadata;
  let digest = md5(
    concatBytes(
      padPassword(userPassword),
      entries.o.subarray(0, 32),
      permissionBytes(entries.permissionBits),
      entries.id,
      plainMetadata ? UNENCRYPTED_METADATA : EMPTY
    )
  );
  if (entries.revision >= 3)
    for (let i = 0; i < 50; i++) digest = md5(digest.subarray(0, entries.keyBytes));
  return digest.slice(0, entries.keyBytes);
}

/** Algorithms 4 and 5: the /U entry (the last 16 bytes are arbitrary from revision 3 on). */
export function legacyUserEntry(fileKey: Uint8Array, id: Uint8Array, revision: number): Uint8Array {
  if (revision === 2) return rc4(fileKey, PADDING);
  let value = rc4(fileKey, md5(concatBytes(PADDING, id)));
  for (let i = 1; i <= 19; i++) value = rc4(xorKey(fileKey, i), value);
  return concatBytes(value, new Uint8Array(16));
}

/** The entries and file key for a new revision 2 to 4 dictionary. */
export function createLegacyKeys(
  base: EncryptionEntries,
  userPassword: Uint8Array,
  ownerPassword: Uint8Array
): LegacyKeys {
  const o = legacyOwnerEntry(ownerPassword, userPassword, base.revision, base.keyBytes);
  const fileKey = legacyFileKey({ ...base, o }, userPassword);
  return { o, u: legacyUserEntry(fileKey, base.id, base.revision), fileKey };
}

/** Algorithm 6: whether the file key a user password gives matches /U. */
function userKeyMatches(entries: EncryptionEntries, fileKey: Uint8Array): boolean {
  const expected = legacyUserEntry(fileKey, entries.id, entries.revision);
  const compared = entries.revision === 2 ? 32 : 16;
  if (entries.u.length < compared) return false;
  return sameBytes(expected.subarray(0, compared), entries.u.subarray(0, compared));
}

/** Algorithm 7, first half: the padded user password that /O hides behind the owner password. */
function userPasswordFromOwner(entries: EncryptionEntries, ownerPassword: Uint8Array): Uint8Array {
  const key = ownerRc4Key(ownerPassword, entries.revision, entries.keyBytes);
  let value: Uint8Array = entries.o.subarray(0, 32);
  if (entries.revision === 2) return rc4(key, value);
  for (let i = 19; i >= 0; i--) value = rc4(xorKey(key, i), value);
  return value;
}

/**
 * The file key a password unlocks and what the password is, or null. The user password is tried
 * first: with these revisions an owner password equal to the user password is the user password.
 */
export function authenticateLegacy(
  entries: EncryptionEntries,
  password: Uint8Array
): Authentication | null {
  const asUser = legacyFileKey(entries, password);
  if (userKeyMatches(entries, asUser)) {
    const ownerToo = sameBytes(
      padPassword(userPasswordFromOwner(entries, password)),
      padPassword(password)
    );
    return { fileKey: asUser, role: ownerToo ? PasswordRole.Owner : PasswordRole.User };
  }
  const asOwner = legacyFileKey(entries, userPasswordFromOwner(entries, password));
  if (userKeyMatches(entries, asOwner)) return { fileKey: asOwner, role: PasswordRole.Owner };
  return null;
}
