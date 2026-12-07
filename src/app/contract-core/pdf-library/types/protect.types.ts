import type { PasswordRole } from '../enums/protect-password-role.enum';
import type { PdfPermission } from '../enums/protect-pdf-permission.enum';
import type { ProtectionAlgorithm } from '../enums/protection-algorithm.enum';

/** A source of random bytes; `crypto.getRandomValues` unless a test supplies its own. */
export type RandomSource = (length: number) => Uint8Array;

export interface ProtectOptions {
  /** Opens the file with every right. Required, and best different from the user password. */
  ownerPassword: string;
  /** Opens the file under `permissions`. Empty (the default) lets anyone open it, restricted. */
  userPassword?: string;
  /** AES-256 unless set. */
  algorithm?: ProtectionAlgorithm;
  /** What the user password allows; everything when left out, nothing for an empty list. */
  permissions?: readonly PdfPermission[];
  /** Encrypt the XMP metadata stream too. Default true; false keeps it readable by indexers. */
  encryptMetadata?: boolean;
  /** Refuse passwords that break the SASLprep bidirectional rule (RFC 4013, 2.5). Default false. */
  strictBidi?: boolean;
  /** Protect a signed document although the rewrite invalidates its signatures. Default false. */
  allowSigned?: boolean;
}

export interface UnprotectOptions {
  /** Accept the user password too; by default only the owner password removes protection. */
  allowUserPassword?: boolean;
}

/** What a file's encryption dictionary says, and what a password is to it. */
export interface ProtectionInfo {
  encrypted: boolean;
  /** The cipher, when it is one this module writes; undefined for RC4 files. */
  algorithm?: ProtectionAlgorithm;
  version: number;
  revision: number;
  /** Key length in bits. */
  keyBits: number;
  permissions: PdfPermission[];
  /** The raw /P value. */
  permissionBits: number;
  encryptMetadata: boolean;
  /** What the password given is; null when it opens nothing (or none was given and it is needed). */
  role: PasswordRole | null;
  /** R6 only: whether /Perms decrypts to the same permissions as /P (false means tampering). */
  permissionsVerified?: boolean;
}

/** The entries of an encryption dictionary the key derivation reads. */
export interface EncryptionEntries {
  version: number;
  revision: number;
  /** File key length in bytes. */
  keyBytes: number;
  o: Uint8Array;
  u: Uint8Array;
  oe: Uint8Array;
  ue: Uint8Array;
  perms: Uint8Array;
  permissionBits: number;
  encryptMetadata: boolean;
  /** First element of the trailer /ID. */
  id: Uint8Array;
  /** Whether strings and streams use AES (else RC4). */
  aes: boolean;
}

export interface Authentication {
  fileKey: Uint8Array;
  role: PasswordRole;
}

/** The password-dependent entries of an R6 encryption dictionary. */
export interface ModernKeys {
  u: Uint8Array;
  ue: Uint8Array;
  o: Uint8Array;
  oe: Uint8Array;
  perms: Uint8Array;
}

/** The password-dependent entries of an R2-R4 encryption dictionary, and the key they give. */
export interface LegacyKeys {
  o: Uint8Array;
  u: Uint8Array;
  fileKey: Uint8Array;
}

export interface PasswordPrepOptions {
  /** Refuse passwords that break the SASLprep bidirectional rule. Default false. */
  strictBidi?: boolean;
}

/** What the per-object ciphers need to know about a file's encryption. */
export interface ObjectCipherParams {
  fileKey: Uint8Array;
  /** AES (CBC, an IV before each string and stream) rather than RC4. */
  aes: boolean;
  encryptMetadata: boolean;
  /** Object number of the encryption dictionary, which stays in the clear; -1 when it is direct. */
  encryptObjectNumber: number;
  random: RandomSource;
}

/** A new encryption dictionary's contents and the key its objects are encrypted with. */
export interface NewEncryption {
  entries: EncryptionEntries;
  fileKey: Uint8Array;
}
