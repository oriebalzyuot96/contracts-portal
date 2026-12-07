/**
 * AES-CBC through WebCrypto. WebCrypto always applies PKCS#7 padding, while the security handler
 * also needs raw blocks (the R6 hash, /UE, /OE, /Perms); the unpadded forms here get them by
 * dropping the padding block WebCrypto adds, or by forging one before decrypting.
 */
import { ProtectErrorCode } from '../enums/protect-error-code.enum';
import { PdfProtectError } from './errors';

const BLOCK = 16;
const ZERO_IV = new Uint8Array(BLOCK);

function invalid(message: string): PdfProtectError {
  return new PdfProtectError(ProtectErrorCode.InvalidCipherInput, message);
}

function checkBlocks(data: Uint8Array, iv: Uint8Array): void {
  if (data.length % BLOCK !== 0 || iv.length !== BLOCK)
    throw invalid('Unpadded AES-CBC takes whole 16-byte blocks and a 16-byte IV');
}

/** A key imported once and used for many objects. */
export class AesCbcKey {
  private constructor(private readonly key: CryptoKey) {}

  static async import(raw: Uint8Array): Promise<AesCbcKey> {
    if (raw.length !== 16 && raw.length !== 32) throw invalid('AES keys are 16 or 32 bytes');
    const key = await globalThis.crypto.subtle.importKey(
      'raw',
      raw as BufferSource,
      { name: 'AES-CBC' },
      false,
      ['encrypt', 'decrypt']
    );
    return new AesCbcKey(key);
  }

  /** Encrypts with PKCS#7 padding: the result is one to sixteen bytes longer, in whole blocks. */
  async encrypt(iv: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
    if (iv.length !== BLOCK) throw invalid('The IV is 16 bytes');
    const out = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-CBC', iv: iv as BufferSource },
      this.key,
      data as BufferSource
    );
    return new Uint8Array(out);
  }

  /** Decrypts and removes PKCS#7 padding; throws when the padding is not valid. */
  async decrypt(iv: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
    checkBlocks(data, iv);
    if (data.length === 0) throw invalid('AES padding is not valid');
    try {
      const out = await globalThis.crypto.subtle.decrypt(
        { name: 'AES-CBC', iv: iv as BufferSource },
        this.key,
        data as BufferSource
      );
      return new Uint8Array(out);
    } catch {
      throw invalid('AES padding is not valid');
    }
  }

  /** Encrypts whole blocks with no padding: the result is as long as the data. */
  async encryptBlocks(iv: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
    checkBlocks(data, iv);
    return (await this.encrypt(iv, data)).subarray(0, data.length);
  }

  /** Decrypts whole blocks that carry no padding: the result is as long as the data. */
  async decryptBlocks(iv: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
    checkBlocks(data, iv);
    if (data.length === 0) return new Uint8Array(0);
    // The block WebCrypto expects at the end: a full block of padding, chained to the last one.
    const padding = new Uint8Array(BLOCK).fill(BLOCK);
    const last = data.subarray(data.length - BLOCK);
    const tail = (await this.encrypt(last, padding)).subarray(0, BLOCK);
    const padded = new Uint8Array(data.length + BLOCK);
    padded.set(data);
    padded.set(tail, data.length);
    return this.decrypt(iv, padded);
  }

  /** One block through the cipher itself (ECB), as /Perms is stored. */
  encryptBlock(block: Uint8Array): Promise<Uint8Array> {
    return this.encryptBlocks(ZERO_IV, block);
  }

  decryptBlock(block: Uint8Array): Promise<Uint8Array> {
    return this.decryptBlocks(ZERO_IV, block);
  }
}
