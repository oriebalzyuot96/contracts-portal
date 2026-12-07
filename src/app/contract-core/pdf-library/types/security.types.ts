import type { CryptMethod } from '../enums/crypt-method.enum';
import type { EncryptionAlgorithm } from '../enums/encryption-algorithm.enum';

/** What the encryption dictionary and trailer say about how the file is protected. */
export interface SecurityParams {
  revision: number;
  version: number;
  lengthBytes: number;
  owner: Uint8Array;
  user: Uint8Array;
  ownerKey: Uint8Array;
  userKey: Uint8Array;
  permissions: number;
  id: Uint8Array;
  encryptMetadata: boolean;
  stringCipher: CryptMethod;
  streamCipher: CryptMethod;
}

export interface EncryptOptions {
  userPassword?: string;
  ownerPassword: string;
  algorithm?: EncryptionAlgorithm;
  /** The /P permission bits (ISO 32000-2, table 22); all allowed by default. */
  permissions?: number;
  encryptMetadata?: boolean;
}
