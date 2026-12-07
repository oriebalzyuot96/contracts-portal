/**
 * The standard security handler (ISO 32000-2, 7.6.4): RC4 40/128-bit (R2-R4), AES-128 (R4) and
 * AES-256 (R5, R6). Opening derives the file key from the user or owner password; objects are
 * then decrypted as they are read. Saving an encrypted file re-encrypts what it writes with the
 * same key, so the file keeps its protection.
 */
import type { ObjectDecryptor, PdfContext } from '../context';
import {
  PdfArray,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfRef,
  PdfStream,
  PdfString,
  type PdfObject,
} from '../objects';
import { CryptMethod } from '../enums/crypt-method.enum';
import { EncryptionAlgorithm } from '../enums/encryption-algorithm.enum';
import type { ObjectEncryptor } from '../writer';
import { modernPasswordBytes } from '../protect/saslprep';
import { PERMISSIONS } from '../constants/security.constants';
import type { EncryptOptions, SecurityParams } from '../types/security.types';
import { aesCbcDecrypt, aesCbcEncrypt, md5, randomBytes, rc4, sha } from './ciphers';

const PADDING = Uint8Array.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

const padPassword = (password: Uint8Array) =>
  concat(password.subarray(0, 32), PADDING.subarray(0, Math.max(0, 32 - password.length)));
const equal = (a: Uint8Array, b: Uint8Array, n: number) => {
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
};

function latin1Password(password: string): Uint8Array {
  return Uint8Array.from(password, c => c.charCodeAt(0) & 0xff);
}

function bytesOf(object: PdfObject | undefined): Uint8Array {
  return object instanceof PdfString || object instanceof PdfHexString
    ? object.bytes
    : new Uint8Array(0);
}

function cipherOf(dict: PdfDict, filterKey: string, version: number): CryptMethod {
  if (version < 4) return CryptMethod.Rc4;
  const name = dict.name(filterKey) ?? 'Identity';
  if (name === 'Identity') return CryptMethod.None;
  const filter = dict.lookupMaybe('CF', PdfDict)?.lookupMaybe(name, PdfDict);
  const method = filter?.name('CFM');
  if (method === 'AESV2') return CryptMethod.Aes128;
  if (method === 'AESV3') return CryptMethod.Aes256;
  if (method === 'None') return CryptMethod.None;
  return CryptMethod.Rc4;
}

function readSecurityParams(context: PdfContext, dict: PdfDict): SecurityParams | null {
  if (dict.name('Filter') !== 'Standard') return null;
  const version = dict.number('V') ?? 0;
  const revision = dict.number('R') ?? 2;
  const id = context.lookupMaybe(context.trailerInfo.ID, PdfArray);
  return {
    revision,
    version,
    lengthBytes:
      revision === 2
        ? 5
        : Math.max(
            5,
            Math.min(16, Math.floor((dict.number('Length') ?? (version >= 4 ? 128 : 40)) / 8))
          ),
    owner: bytesOf(dict.lookup('O')),
    user: bytesOf(dict.lookup('U')),
    ownerKey: bytesOf(dict.lookup('OE')),
    userKey: bytesOf(dict.lookup('UE')),
    permissions: dict.number('P') ?? -1,
    id: bytesOf(id ? context.lookup(id.get(0)) : undefined),
    encryptMetadata: dict.lookup('EncryptMetadata')?.toString() !== 'false',
    stringCipher: cipherOf(dict, 'StrF', version),
    streamCipher: cipherOf(dict, 'StmF', version),
  };
}

// ---- R2-R4 ------------------------------------------------------------------------------------

function legacyFileKey(p: SecurityParams, password: Uint8Array): Uint8Array {
  const permissions = Uint8Array.of(
    p.permissions & 0xff,
    (p.permissions >> 8) & 0xff,
    (p.permissions >> 16) & 0xff,
    (p.permissions >>> 24) & 0xff
  );
  const metadata =
    p.revision >= 4 && !p.encryptMetadata
      ? Uint8Array.of(0xff, 0xff, 0xff, 0xff)
      : new Uint8Array(0);
  let key = md5(
    concat(padPassword(password), p.owner.subarray(0, 32), permissions, p.id, metadata)
  );
  if (p.revision >= 3) for (let i = 0; i < 50; i++) key = md5(key.subarray(0, p.lengthBytes));
  return key.slice(0, p.lengthBytes);
}

function legacyUserCheck(p: SecurityParams, key: Uint8Array): boolean {
  if (p.revision === 2) return equal(rc4(key, PADDING), p.user, 32);
  let value = rc4(key, md5(concat(PADDING, p.id)));
  for (let i = 1; i <= 19; i++)
    value = rc4(
      key.map(b => b ^ i),
      value
    );
  return equal(value, p.user, 16);
}

function legacyOwnerToUser(p: SecurityParams, ownerPassword: Uint8Array): Uint8Array {
  let key = md5(padPassword(ownerPassword));
  if (p.revision >= 3) for (let i = 0; i < 50; i++) key = md5(key);
  key = key.slice(0, p.lengthBytes);
  let value = p.owner.subarray(0, 32);
  if (p.revision === 2) return rc4(key, value);
  for (let i = 19; i >= 0; i--)
    value = rc4(
      key.map(b => b ^ i),
      value
    );
  return value;
}

// ---- R5-R6 ------------------------------------------------------------------------------------

export async function hash2B(
  password: Uint8Array,
  salt: Uint8Array,
  userData: Uint8Array
): Promise<Uint8Array> {
  let k = await sha(256, concat(password, salt, userData));
  for (let round = 0; ; round++) {
    const k1 = concat(password, k, userData);
    const repeated = new Uint8Array(k1.length * 64);
    for (let i = 0; i < 64; i++) repeated.set(k1, i * k1.length);
    const e = aesCbcEncrypt(k.subarray(0, 16), k.subarray(16, 32), repeated, false);
    let sum = 0;
    for (let i = 0; i < 16; i++) sum += e[i];
    const bits = ([256, 384, 512] as const)[sum % 3];
    k = await sha(bits, e);
    // The standard counts rounds from 1: stop once round 64 or later ends with E's last byte <= round - 32.
    if (round >= 63 && e[e.length - 1] <= round - 31) break;
    if (round > 2048) break;
  }
  return k.subarray(0, 32);
}

async function modernHash(
  p: SecurityParams,
  password: Uint8Array,
  salt: Uint8Array,
  userData: Uint8Array
): Promise<Uint8Array> {
  return p.revision === 5
    ? sha(256, concat(password, salt, userData))
    : hash2B(password, salt, userData);
}

async function modernFileKey(p: SecurityParams, password: string): Promise<Uint8Array | null> {
  const pw = modernPasswordBytes(password);
  const user48 = p.user.subarray(0, 48);
  if (equal(await modernHash(p, pw, p.owner.subarray(32, 40), user48), p.owner, 32)) {
    const key = await modernHash(p, pw, p.owner.subarray(40, 48), user48);
    return aesCbcDecrypt(key, new Uint8Array(16), p.ownerKey, false).subarray(0, 32);
  }
  if (equal(await modernHash(p, pw, p.user.subarray(32, 40), new Uint8Array(0)), p.user, 32)) {
    const key = await modernHash(p, pw, p.user.subarray(40, 48), new Uint8Array(0));
    return aesCbcDecrypt(key, new Uint8Array(16), p.userKey, false).subarray(0, 32);
  }
  return null;
}

// ---- handler ----------------------------------------------------------------------------------

export class SecurityHandler implements ObjectDecryptor, ObjectEncryptor {
  constructor(
    private readonly params: SecurityParams,
    private readonly fileKey: Uint8Array,
    private readonly encryptRef: number,
    private readonly context: PdfContext
  ) {}

  get revision(): number {
    return this.params.revision;
  }

  get permissions(): number {
    return this.params.permissions;
  }

  #objectKey(objectNumber: number, generation: number, cipher: CryptMethod): Uint8Array {
    if (cipher === CryptMethod.Aes256) return this.fileKey;
    const salt =
      cipher === CryptMethod.Aes128 ? Uint8Array.of(0x73, 0x41, 0x6c, 0x54) : new Uint8Array(0);
    const extra = Uint8Array.of(
      objectNumber & 0xff,
      (objectNumber >> 8) & 0xff,
      (objectNumber >> 16) & 0xff,
      generation & 0xff,
      (generation >> 8) & 0xff
    );
    return md5(concat(this.fileKey, extra, salt)).slice(0, Math.min(16, this.fileKey.length + 5));
  }

  #crypt(
    data: Uint8Array,
    objectNumber: number,
    generation: number,
    cipher: CryptMethod,
    encrypt: boolean
  ): Uint8Array {
    if (cipher === CryptMethod.None) return data;
    const key = this.#objectKey(objectNumber, generation, cipher);
    if (cipher === CryptMethod.Rc4) return rc4(key, data);
    if (encrypt) {
      const iv = randomBytes(16);
      return concat(iv, aesCbcEncrypt(key, iv, data, true));
    }
    if (data.length < 16) return new Uint8Array(0);
    return aesCbcDecrypt(key, data.subarray(0, 16), data.subarray(16), true);
  }

  #skipStream(stream: PdfStream): boolean {
    const type = stream.dict.name('Type');
    if (type === 'XRef') return true;
    if (type === 'Metadata' && !this.params.encryptMetadata) return true;
    const filter = stream.dict.lookup('Filter');
    return filter instanceof PdfName
      ? filter.value === 'Crypt'
      : filter instanceof PdfArray && filter.lookupMaybe(0, PdfName)?.value === 'Crypt';
  }

  #map(
    object: PdfObject,
    objectNumber: number,
    generation: number,
    encrypt: boolean,
    depth: number
  ): PdfObject {
    if (depth > 256) return object;
    if (object instanceof PdfString)
      return PdfString.fromBytes(
        this.#crypt(object.bytes, objectNumber, generation, this.params.stringCipher, encrypt)
      );
    if (object instanceof PdfHexString)
      return PdfHexString.fromBytes(
        this.#crypt(object.bytes, objectNumber, generation, this.params.stringCipher, encrypt)
      );
    if (object instanceof PdfArray)
      return new PdfArray(
        object.resolver,
        object.asArray().map(item => this.#map(item, objectNumber, generation, encrypt, depth + 1))
      );
    if (object instanceof PdfDict) {
      const copy = new PdfDict(object.resolver);
      const type = object.name('Type');
      const signature = type === 'Sig' || type === 'DocTimeStamp' || object.has('ByteRange');
      for (const [key, value] of object.rawEntries())
        if (signature && key === 'Contents') copy.set(key, value);
        else copy.set(key, this.#map(value, objectNumber, generation, encrypt, depth + 1));
      return copy;
    }
    if (object instanceof PdfStream) {
      const dict = this.#map(object.dict, objectNumber, generation, encrypt, depth + 1) as PdfDict;
      if (this.#skipStream(object)) return PdfStream.encoded(dict, object.contents);
      return PdfStream.encoded(
        dict,
        this.#crypt(object.contents, objectNumber, generation, this.params.streamCipher, encrypt)
      );
    }
    return object;
  }

  decryptObject(object: PdfObject, objectNumber: number, generation: number): PdfObject {
    if (objectNumber === this.encryptRef) return object;
    return this.#map(object, objectNumber, generation, false, 0);
  }

  async encryptObject(
    object: PdfObject,
    objectNumber: number,
    generation: number
  ): Promise<PdfObject> {
    if (objectNumber === this.encryptRef) return object;
    return this.#map(object, objectNumber, generation, true, 0);
  }

  /** The context the handler belongs to. */
  get owner(): PdfContext {
    return this.context;
  }
}

/**
 * Opens the file's security: returns a handler when the password (user or owner, empty by
 * default) unlocks it, or null when it does not or the handler is not the standard one.
 */
export async function openSecurity(
  context: PdfContext,
  password: string
): Promise<SecurityHandler | null> {
  const encrypt = context.trailerInfo.Encrypt;
  const dict = context.lookupMaybe(encrypt, PdfDict);
  if (!dict) return null;
  const params = readSecurityParams(context, dict);
  if (!params) return null;
  const encryptRef = encrypt instanceof PdfRef ? encrypt.objectNumber : -1;
  if (params.revision >= 5) {
    const key = await modernFileKey(params, password);
    return key ? new SecurityHandler(params, key, encryptRef, context) : null;
  }
  const pw = latin1Password(password);
  const asUser = legacyFileKey(params, pw);
  if (legacyUserCheck(params, asUser))
    return new SecurityHandler(params, objectKeyBase(params, asUser), encryptRef, context);
  const recovered = legacyOwnerToUser(params, pw);
  const asOwner = legacyFileKey(params, recovered);
  if (legacyUserCheck(params, asOwner))
    return new SecurityHandler(params, objectKeyBase(params, asOwner), encryptRef, context);
  return null;
}

/**
 * Crypt filters (V4) always work with a 128-bit key: a shorter /Length only shortens the key
 * used to check the password, and the object keys are made from it padded with zeros to 16
 * bytes, as Acrobat writes them and pdf.js reads them.
 */
function objectKeyBase(p: SecurityParams, fileKey: Uint8Array): Uint8Array {
  if (p.version !== 4 || fileKey.length >= 16) return fileKey;
  const padded = new Uint8Array(16);
  padded.set(fileKey);
  return padded;
}

/**
 * Sets up encryption for a document that is not encrypted yet: builds the encryption dictionary
 * (and a file identifier when there is none) and returns the handler that encrypts on save.
 */
export async function createSecurity(
  context: PdfContext,
  options: EncryptOptions
): Promise<SecurityHandler> {
  const algorithm = options.algorithm ?? EncryptionAlgorithm.Aes256;
  const permissions = (options.permissions ?? PERMISSIONS.all) | 0xfffff0c0 | 0;
  const encryptMetadata = options.encryptMetadata ?? true;
  const user = options.userPassword ?? '';
  let idArray = context.lookupMaybe(context.trailerInfo.ID, PdfArray);
  if (!idArray || idArray.size() < 2) {
    const id = PdfHexString.fromBytes(randomBytes(16));
    idArray = new PdfArray(context, [id, id]);
    context.trailerInfo.ID = idArray;
  }
  const id = bytesOf(context.lookup(idArray.get(0)));
  const dict = new PdfDict(context);
  dict.set('Filter', PdfName.of('Standard'));
  let params: SecurityParams;
  let fileKey: Uint8Array;
  if (algorithm === EncryptionAlgorithm.Aes256) {
    fileKey = randomBytes(32);
    const enc = (s: string) => modernPasswordBytes(s);
    const [uValidation, uKey, oValidation, oKey] = [
      randomBytes(8),
      randomBytes(8),
      randomBytes(8),
      randomBytes(8),
    ];
    const u = concat(await hash2B(enc(user), uValidation, new Uint8Array(0)), uValidation, uKey);
    const ue = aesCbcEncrypt(
      await hash2B(enc(user), uKey, new Uint8Array(0)),
      new Uint8Array(16),
      fileKey,
      false
    );
    const o = concat(await hash2B(enc(options.ownerPassword), oValidation, u), oValidation, oKey);
    const oe = aesCbcEncrypt(
      await hash2B(enc(options.ownerPassword), oKey, u),
      new Uint8Array(16),
      fileKey,
      false
    );
    const permsBlock = Uint8Array.of(
      permissions & 0xff,
      (permissions >> 8) & 0xff,
      (permissions >> 16) & 0xff,
      (permissions >>> 24) & 0xff,
      0xff,
      0xff,
      0xff,
      0xff,
      encryptMetadata ? 0x54 : 0x46,
      0x61,
      0x64,
      0x62,
      ...randomBytes(4)
    );
    const perms = aesCbcEncrypt(fileKey, new Uint8Array(16), permsBlock, false);
    params = {
      revision: 6,
      version: 5,
      lengthBytes: 32,
      owner: o,
      user: u,
      ownerKey: oe,
      userKey: ue,
      permissions,
      id,
      encryptMetadata,
      stringCipher: CryptMethod.Aes256,
      streamCipher: CryptMethod.Aes256,
    };
    dict.set('V', context.obj(5));
    dict.set('R', context.obj(6));
    dict.set('Length', context.obj(256));
    dict.set('CF', context.obj({ StdCF: { CFM: 'AESV3', AuthEvent: 'DocOpen', Length: 32 } }));
    dict.set('StmF', PdfName.of('StdCF'));
    dict.set('StrF', PdfName.of('StdCF'));
    dict.set('OE', PdfString.fromBytes(oe));
    dict.set('UE', PdfString.fromBytes(ue));
    dict.set('Perms', PdfString.fromBytes(perms));
  } else {
    const revision =
      algorithm === EncryptionAlgorithm.Rc4Bits40
        ? 2
        : algorithm === EncryptionAlgorithm.Rc4Bits128
          ? 3
          : 4;
    const lengthBytes = algorithm === EncryptionAlgorithm.Rc4Bits40 ? 5 : 16;
    const cipher: CryptMethod =
      algorithm === EncryptionAlgorithm.Aes128 ? CryptMethod.Aes128 : CryptMethod.Rc4;
    const base = {
      revision,
      version: revision === 2 ? 1 : revision === 3 ? 2 : 4,
      lengthBytes,
      ownerKey: new Uint8Array(0),
      userKey: new Uint8Array(0),
      permissions,
      id,
      encryptMetadata,
      stringCipher: cipher,
      streamCipher: cipher,
    };
    let ownerKey = md5(padPassword(latin1Password(options.ownerPassword || user)));
    if (revision >= 3) for (let i = 0; i < 50; i++) ownerKey = md5(ownerKey);
    ownerKey = ownerKey.slice(0, lengthBytes);
    let o = rc4(ownerKey, padPassword(latin1Password(user)));
    if (revision >= 3)
      for (let i = 1; i <= 19; i++)
        o = rc4(
          ownerKey.map(b => b ^ i),
          o
        );
    const partial: SecurityParams = { ...base, owner: o, user: new Uint8Array(32) };
    fileKey = legacyFileKey(partial, latin1Password(user));
    let u: Uint8Array;
    if (revision === 2) {
      u = rc4(fileKey, PADDING);
    } else {
      let value = rc4(fileKey, md5(concat(PADDING, id)));
      for (let i = 1; i <= 19; i++)
        value = rc4(
          fileKey.map(b => b ^ i),
          value
        );
      u = concat(value, new Uint8Array(16));
    }
    params = { ...partial, user: u };
    dict.set('V', context.obj(params.version));
    dict.set('R', context.obj(revision));
    dict.set('Length', context.obj(lengthBytes * 8));
    if (revision === 4) {
      dict.set(
        'CF',
        context.obj({
          StdCF: {
            CFM: cipher === CryptMethod.Aes128 ? 'AESV2' : 'V2',
            AuthEvent: 'DocOpen',
            Length: 16,
          },
        })
      );
      dict.set('StmF', PdfName.of('StdCF'));
      dict.set('StrF', PdfName.of('StdCF'));
      if (!encryptMetadata) dict.set('EncryptMetadata', context.obj(false));
    }
  }
  dict.set('O', PdfString.fromBytes(params.owner));
  dict.set('U', PdfString.fromBytes(params.user));
  dict.set('P', context.obj(permissions));
  const ref = context.register(dict);
  context.trailerInfo.Encrypt = ref;
  return new SecurityHandler(params, fileKey, ref.objectNumber, context);
}

export { PERMISSIONS };
