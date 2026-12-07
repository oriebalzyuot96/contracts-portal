/**
 * Encrypts the strings and streams of each object as it is written (ISO 32000-2, 7.6.3 and
 * 7.6.5), and decrypts them as a protected file is read back to remove its protection. Left in
 * the clear, as the format requires: the encryption dictionary, cross-reference streams, the
 * /Contents of signature dictionaries, the metadata stream when /EncryptMetadata is false, and
 * streams that name the Identity crypt filter themselves.
 */
import type { ObjectDecryptor } from '../types/context.types';
import { PdfLimitError } from '../errors';
import {
  PdfArray,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfStream,
  PdfString,
  type PdfObject,
} from '../objects';
import { aesCbcDecrypt, md5, rc4 } from '../security/ciphers';
import type { ObjectEncryptor } from '../types/writer.types';
import { PROTECT_LIMITS } from '../constants/protect.constants';
import { concatBytes } from './modern-keys';
import type { ObjectCipherParams } from '../types/protect.types';
import { AesCbcKey } from './web-aes';

const AES_SALT = Uint8Array.of(0x73, 0x41, 0x6c, 0x54);
const IV_BYTES = 16;

/** Algorithm 1: the key of one object for RC4 and AES-128; AES-256 uses the file key itself. */
export function objectKey(
  fileKey: Uint8Array,
  objectNumber: number,
  generation: number,
  aes: boolean
): Uint8Array {
  if (fileKey.length === 32) return fileKey;
  const extra = Uint8Array.of(
    objectNumber & 0xff,
    (objectNumber >> 8) & 0xff,
    (objectNumber >> 16) & 0xff,
    generation & 0xff,
    (generation >> 8) & 0xff
  );
  const digest = md5(concatBytes(fileKey, extra, aes ? AES_SALT : new Uint8Array(0)));
  return digest.slice(0, Math.min(16, fileKey.length + 5));
}

/** A signature or document time stamp dictionary, whose /Contents is never encrypted. */
export function isSignatureDict(dict: PdfDict): boolean {
  if (!dict.has('Contents')) return false;
  if (dict.has('ByteRange')) return true;
  const type = dict.get('Type');
  return type instanceof PdfName && (type.value === 'Sig' || type.value === 'DocTimeStamp');
}

/** Whether a stream's bytes stay as they are. */
export function isClearStream(stream: PdfStream, encryptMetadata: boolean): boolean {
  const type = stream.dict.get('Type');
  const typeName = type instanceof PdfName ? type.value : undefined;
  if (typeName === 'XRef') return true;
  if (typeName === 'Metadata' && !encryptMetadata) return true;
  const filter = stream.dict.get('Filter');
  const first = filter instanceof PdfArray ? filter.get(0) : filter;
  return first instanceof PdfName && first.value === 'Crypt';
}

function checkDepth(depth: number): void {
  if (depth > PROTECT_LIMITS.maxNesting)
    throw new PdfLimitError('An object is nested too deeply to encrypt or decrypt');
}

const isString = (object: PdfObject): object is PdfString | PdfHexString =>
  object instanceof PdfString || object instanceof PdfHexString;

const rewrap = (original: PdfString | PdfHexString, bytes: Uint8Array): PdfObject =>
  original instanceof PdfString ? PdfString.fromBytes(bytes) : PdfHexString.fromBytes(bytes);

/** Encrypts objects with AES-128 (V4) or AES-256 (V5), each string and stream under a fresh IV. */
export class ObjectCipher implements ObjectEncryptor {
  #sharedKey: AesCbcKey | null = null;

  constructor(private readonly params: ObjectCipherParams) {}

  async #key(objectNumber: number, generation: number): Promise<AesCbcKey> {
    if (this.params.fileKey.length !== 32)
      return AesCbcKey.import(objectKey(this.params.fileKey, objectNumber, generation, true));
    this.#sharedKey ??= await AesCbcKey.import(this.params.fileKey);
    return this.#sharedKey;
  }

  async #bytes(key: AesCbcKey, data: Uint8Array): Promise<Uint8Array> {
    const iv = this.params.random(IV_BYTES);
    return concatBytes(iv, await key.encrypt(iv, data));
  }

  async #map(object: PdfObject, key: AesCbcKey, depth: number): Promise<PdfObject> {
    checkDepth(depth);
    if (isString(object)) return rewrap(object, await this.#bytes(key, object.bytes));
    if (object instanceof PdfArray) {
      const items: PdfObject[] = [];
      for (const item of object.asArray()) items.push(await this.#map(item, key, depth + 1));
      return new PdfArray(object.resolver, items);
    }
    if (object instanceof PdfDict) {
      const copy = new PdfDict(object.resolver);
      const signature = isSignatureDict(object);
      for (const [name, value] of object.rawEntries()) {
        const clear = signature && name === 'Contents';
        copy.set(name, clear ? value : await this.#map(value, key, depth + 1));
      }
      return copy;
    }
    if (object instanceof PdfStream) {
      const dict = (await this.#map(object.dict, key, depth + 1)) as PdfDict;
      const clear = isClearStream(object, this.params.encryptMetadata);
      return PdfStream.encoded(
        dict,
        clear ? object.contents : await this.#bytes(key, object.contents)
      );
    }
    return object;
  }

  async encryptObject(
    object: PdfObject,
    objectNumber: number,
    generation: number
  ): Promise<PdfObject> {
    if (objectNumber === this.params.encryptObjectNumber) return object;
    return this.#map(object, await this.#key(objectNumber, generation), 0);
  }
}

/**
 * Decrypts objects as the reader parses them. Synchronous, as the reader is, so it runs on the
 * ciphers of `security/` (RC4, AES-128, AES-256) rather than on WebCrypto.
 */
export class ObjectDecipher implements ObjectDecryptor {
  constructor(private readonly params: ObjectCipherParams) {}

  #bytes(key: Uint8Array, data: Uint8Array): Uint8Array {
    if (!this.params.aes) return rc4(key, data);
    if (data.length < IV_BYTES) return new Uint8Array(0);
    return aesCbcDecrypt(key, data.subarray(0, IV_BYTES), data.subarray(IV_BYTES), true);
  }

  #map(object: PdfObject, key: Uint8Array, depth: number): PdfObject {
    checkDepth(depth);
    if (isString(object)) return rewrap(object, this.#bytes(key, object.bytes));
    if (object instanceof PdfArray)
      return new PdfArray(
        object.resolver,
        object.asArray().map(item => this.#map(item, key, depth + 1))
      );
    if (object instanceof PdfDict) {
      const copy = new PdfDict(object.resolver);
      const signature = isSignatureDict(object);
      for (const [name, value] of object.rawEntries()) {
        const clear = signature && name === 'Contents';
        copy.set(name, clear ? value : this.#map(value, key, depth + 1));
      }
      return copy;
    }
    if (object instanceof PdfStream) {
      const dict = this.#map(object.dict, key, depth + 1) as PdfDict;
      const clear = isClearStream(object, this.params.encryptMetadata);
      return PdfStream.encoded(dict, clear ? object.contents : this.#bytes(key, object.contents));
    }
    return object;
  }

  decryptObject(object: PdfObject, objectNumber: number, generation: number): PdfObject {
    if (objectNumber === this.params.encryptObjectNumber) return object;
    const key = objectKey(this.params.fileKey, objectNumber, generation, this.params.aes);
    return this.#map(object, key, 0);
  }
}
