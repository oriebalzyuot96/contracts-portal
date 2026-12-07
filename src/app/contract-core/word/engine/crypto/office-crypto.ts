/**
 * Password-encrypted Office documents ([MS-OFFCRYPTO] 2.3.4): a compound file with an
 * EncryptionInfo stream and an EncryptedPackage stream that holds the zip package.
 * Opens Agile (2.3.4.10) and Standard (2.3.4.5) encryption; writes Agile encryption with
 * AES-256 and SHA-512, as current Word does. Every cryptographic step runs on WebCrypto.
 */
import { DocxError, DocxErrorReason } from '../errors';
import { aesKey, cbcDecrypt, cbcEncrypt, ecbDecrypt, padBlocks } from './aes';
import { readCompoundFile } from '../cfb/cfb';
import { concat, writeCfb } from '../cfb/write';
import { dataSpaceStreams } from './data-spaces';
import { spinDigest, ShaName } from './sha';
import { TaskSlicer } from '../../core/utils/schedule.util';

const ENC_NS = 'http://schemas.microsoft.com/office/2006/encryption';
const PASSWORD_NS = 'http://schemas.microsoft.com/office/2006/keyEncryptor/password';
const PASSWORD_URI = PASSWORD_NS;
/** Block keys of 2.3.4.11 to 2.3.4.14. */
const BLOCK_VERIFIER_INPUT = [0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79];
const BLOCK_VERIFIER_HASH = [0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e];
const BLOCK_KEY = [0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6];
const BLOCK_HMAC_KEY = [0x5f, 0xb2, 0xad, 0x01, 0x0c, 0xb9, 0xe1, 0xf6];
const BLOCK_HMAC_VALUE = [0xa0, 0x67, 0x7f, 0x02, 0xb2, 0x2c, 0x84, 0x33];
const SEGMENT = 4096;
const SEGMENT_BATCH = 256;
const STANDARD_SPIN = 50000;
const WRITE_SPIN = 100000;
const HASHES: Record<string, { name: string; size: number }> = {
  SHA1: { name: 'SHA-1', size: 20 },
  SHA256: { name: 'SHA-256', size: 32 },
  SHA384: { name: 'SHA-384', size: 48 },
  SHA512: { name: 'SHA-512', size: 64 },
};

interface AgileParams {
  salt: Uint8Array;
  blockSize: number;
  keyBits: number;
  hash: string;
}
interface AgileInfo {
  kind: 'agile';
  keyData: AgileParams;
  password: AgileParams & { spin: number; verifierInput: Uint8Array; verifierHash: Uint8Array; keyValue: Uint8Array };
  hmacKey: Uint8Array | null;
  hmacValue: Uint8Array | null;
}
interface StandardInfo {
  kind: 'standard';
  keyBits: number;
  salt: Uint8Array;
  verifier: Uint8Array;
  verifierHash: Uint8Array;
}
/** A recognised encrypted package, ready for a password. */
export interface EncryptedFile {
  info: AgileInfo | StandardInfo;
  pkg: Uint8Array;
}

/**
 * Reads the encryption of a compound file. Null when it holds no encrypted package, as in a
 * Word 97-2003 document, which the .doc importer converts or refuses with its own reason.
 */
export function readEncrypted(data: Uint8Array): EncryptedFile | null {
  let cfb;
  try {
    cfb = readCompoundFile(data);
  } catch {
    throw new DocxError(DocxErrorReason.Protected);
  }
  const info = cfb.stream('EncryptionInfo');
  const pkg = cfb.stream('EncryptedPackage');
  if (!info || !pkg) return null;
  const dv = new DataView(info.buffer, info.byteOffset, info.byteLength);
  const major = dv.getUint16(0, true);
  const minor = dv.getUint16(2, true);
  if (major === 4 && minor === 4) return { info: readAgile(info), pkg };
  if ((major === 3 || major === 4) && minor === 2) return { info: readStandard(info), pkg };
  throw new DocxError(DocxErrorReason.EncryptionUnsupported);
}

/** The zip package inside, or a WrongPassword error. */
export async function decryptFile(file: EncryptedFile, password: string): Promise<Uint8Array> {
  return file.info.kind === 'agile' ? decryptAgile(file.info, file.pkg, password) : decryptStandard(file.info, file.pkg, password);
}

// ---- hashing ----

function hashOf(name: string): { name: string; size: number } {
  const h = HASHES[name.replace(/-/g, '').toUpperCase()];
  if (!h) throw new DocxError(DocxErrorReason.EncryptionUnsupported);
  return h;
}

async function digest(hash: string, ...parts: Uint8Array[]): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest(hashOf(hash).name, concat(parts) as BufferSource));
}

function le32(n: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, n, true);
  return out;
}

const utf16 = (s: string) => {
  const out = new Uint8Array(s.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < s.length; i++) view.setUint16(i * 2, s.charCodeAt(i), true);
  return out;
};

/** H0 = H(salt + password), Hn = H(iterator + Hn-1): the password hash of 2.3.4.7 and 2.3.4.11. */
async function spunHash(hash: string, salt: Uint8Array, password: string, spin: number): Promise<Uint8Array> {
  const start = await digest(hash, salt, utf16(password));
  return spinDigest(hashOf(hash).name as ShaName, start, spin, true, new TaskSlicer());
}

/** Truncated, or padded with 0x36, to the wanted length (2.3.4.11). */
function fit(bytes: Uint8Array, length: number, fill = 0x36): Uint8Array {
  if (bytes.length >= length) return bytes.slice(0, length);
  const out = new Uint8Array(length).fill(fill);
  out.set(bytes);
  return out;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

const b64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64 = (b: Uint8Array): string => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''));

// ---- Agile ----

/** Attributes of the first element with this local name, read without a DOM so this runs anywhere. */
function tag(xml: string, name: string): Map<string, string> | null {
  const m = new RegExp(String.raw`<(?:[\w.-]+:)?${name}\b([^>]*)>`).exec(xml);
  if (!m) return null;
  const out = new Map<string, string>();
  for (const a of m[1].matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) out.set(a[1].replace(/^.*:/, ''), a[2]);
  return out;
}

function params(el: Map<string, string>): AgileParams {
  if ((el.get('cipherAlgorithm') ?? 'AES') !== 'AES' || (el.get('cipherChaining') ?? 'ChainingModeCBC') !== 'ChainingModeCBC') {
    throw new DocxError(DocxErrorReason.EncryptionUnsupported);
  }
  const keyBits = Number(el.get('keyBits'));
  if (keyBits !== 128 && keyBits !== 256) throw new DocxError(DocxErrorReason.EncryptionUnsupported);
  const hash = el.get('hashAlgorithm') ?? 'SHA1';
  hashOf(hash);
  return { salt: b64(el.get('saltValue') ?? ''), blockSize: Number(el.get('blockSize')) || 16, keyBits, hash };
}

function readAgile(info: Uint8Array): AgileInfo {
  const xml = new TextDecoder().decode(info.subarray(8));
  const keyData = tag(xml, 'keyData');
  const encryptor = [...xml.matchAll(/<(?:[\w.-]+:)?keyEncryptor\b[^>]*uri="([^"]*)"[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?keyEncryptor>/g)]
    .find((m) => m[1] === PASSWORD_URI);
  const enc = encryptor ? tag(encryptor[2], 'encryptedKey') : null;
  if (!keyData || !enc) throw new DocxError(DocxErrorReason.EncryptionUnsupported);
  const integrity = tag(xml, 'dataIntegrity');
  const get = (m: Map<string, string> | null, k: string) => b64(m?.get(k) ?? '');
  return {
    kind: 'agile',
    keyData: params(keyData),
    password: {
      ...params(enc),
      spin: Number(enc.get('spinCount')) || 0,
      verifierInput: get(enc, 'encryptedVerifierHashInput'),
      verifierHash: get(enc, 'encryptedVerifierHashValue'),
      keyValue: get(enc, 'encryptedKeyValue'),
    },
    hmacKey: integrity ? get(integrity, 'encryptedHmacKey') : null,
    hmacValue: integrity ? get(integrity, 'encryptedHmacValue') : null,
  };
}

async function derived(p: AgileParams, base: Uint8Array, block: number[]): Promise<CryptoKey> {
  return aesKey(fit(await digest(p.hash, base, new Uint8Array(block)), p.keyBits / 8));
}

async function decryptAgile(info: AgileInfo, pkg: Uint8Array, password: string): Promise<Uint8Array> {
  const p = info.password;
  const base = await spunHash(p.hash, p.salt, password, p.spin);
  const iv = fit(p.salt, p.blockSize);
  const input = (await cbcDecrypt(await derived(p, base, BLOCK_VERIFIER_INPUT), iv, p.verifierInput)).subarray(0, p.salt.length);
  const expected = (await cbcDecrypt(await derived(p, base, BLOCK_VERIFIER_HASH), iv, p.verifierHash)).subarray(0, hashOf(p.hash).size);
  if (!sameBytes(await digest(p.hash, input), expected)) throw new DocxError(DocxErrorReason.WrongPassword);
  const secret = (await cbcDecrypt(await derived(p, base, BLOCK_KEY), iv, p.keyValue)).subarray(0, info.keyData.keyBits / 8);
  const key = await aesKey(secret);
  const k = info.keyData;
  if (info.hmacKey && info.hmacValue) await checkIntegrity(info, key, pkg);
  const size = Number(new DataView(pkg.buffer, pkg.byteOffset).getBigUint64(0, true));
  const body = pkg.subarray(8);
  const parts: Uint8Array[] = [];
  const count = Math.ceil(body.length / SEGMENT);
  for (let first = 0; first < count; first += SEGMENT_BATCH) {
    const jobs: Promise<Uint8Array>[] = [];
    for (let i = first; i < Math.min(count, first + SEGMENT_BATCH); i++) {
      const at = i * SEGMENT;
      jobs.push(
        digest(k.hash, k.salt, le32(i)).then(h =>
          cbcDecrypt(key, fit(h, k.blockSize), body.subarray(at, Math.min(at + SEGMENT, body.length)))
        )
      );
    }
    parts.push(...(await Promise.all(jobs)));
  }
  return concat(parts).subarray(0, size);
}

/** The HMAC of 2.3.4.14 over the whole EncryptedPackage stream; a mismatch means a damaged file. */
async function checkIntegrity(info: AgileInfo, key: CryptoKey, pkg: Uint8Array) {
  const k = info.keyData;
  const size = hashOf(k.hash).size;
  const ivKey = fit(await digest(k.hash, k.salt, new Uint8Array(BLOCK_HMAC_KEY)), k.blockSize);
  const ivValue = fit(await digest(k.hash, k.salt, new Uint8Array(BLOCK_HMAC_VALUE)), k.blockSize);
  const salt = (await cbcDecrypt(key, ivKey, info.hmacKey!)).subarray(0, size);
  const want = (await cbcDecrypt(key, ivValue, info.hmacValue!)).subarray(0, size);
  if (!sameBytes(await hmac(k.hash, salt, pkg), want)) throw new DocxError(DocxErrorReason.Damaged);
}

async function hmac(hash: string, keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', keyBytes as BufferSource, { name: 'HMAC', hash: hashOf(hash).name }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, data as BufferSource));
}

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

let lastKeyEncryptor: { password: string; salt: Uint8Array; base: Uint8Array } | null = null;

/**
 * The key-encryptor salt and the spun password hash for writing. They are derived once per password and
 * reused by every save; the package key, segment salt and verifier stay fresh for each file.
 */
async function keyEncryptorFor(password: string): Promise<{ salt: Uint8Array; base: Uint8Array }> {
  if (lastKeyEncryptor?.password === password) return lastKeyEncryptor;
  const salt = random(16);
  const base = await spunHash('SHA512', salt, password, WRITE_SPIN);
  lastKeyEncryptor = { password, salt, base };
  return lastKeyEncryptor;
}

/** Encrypts a zip package with a password: Agile encryption, AES-256-CBC, SHA-512, 100000 spins. */
export async function encryptPackage(plain: Uint8Array, password: string): Promise<Uint8Array> {
  const k: AgileParams = { salt: random(16), blockSize: 16, keyBits: 256, hash: 'SHA512' };
  const keyEncryptor = await keyEncryptorFor(password);
  const p: AgileParams = { salt: keyEncryptor.salt, blockSize: 16, keyBits: 256, hash: 'SHA512' };
  const secret = random(32);
  const key = await aesKey(secret);
  const parts: Uint8Array[] = [];
  const header = new Uint8Array(8);
  new DataView(header.buffer).setBigUint64(0, BigInt(plain.length), true);
  parts.push(header);
  const segments = Math.ceil(plain.length / SEGMENT);
  for (let first = 0; first < segments; first += SEGMENT_BATCH) {
    const jobs: Promise<Uint8Array>[] = [];
    for (let i = first; i < Math.min(segments, first + SEGMENT_BATCH); i++) {
      const at = i * SEGMENT;
      jobs.push(
        digest(k.hash, k.salt, le32(i)).then(h =>
          cbcEncrypt(key, fit(h, k.blockSize), padBlocks(plain.subarray(at, Math.min(at + SEGMENT, plain.length))))
        )
      );
    }
    parts.push(...(await Promise.all(jobs)));
  }
  const pkg = concat(parts);

  const base = keyEncryptor.base;
  const iv = fit(p.salt, p.blockSize);
  const verifier = random(16);
  const encInput = await cbcEncrypt(await derived(p, base, BLOCK_VERIFIER_INPUT), iv, padBlocks(verifier));
  const encHash = await cbcEncrypt(await derived(p, base, BLOCK_VERIFIER_HASH), iv, padBlocks(await digest(p.hash, verifier)));
  const encKey = await cbcEncrypt(await derived(p, base, BLOCK_KEY), iv, padBlocks(secret));

  const hmacSalt = random(64);
  const ivKey = fit(await digest(k.hash, k.salt, new Uint8Array(BLOCK_HMAC_KEY)), k.blockSize);
  const ivValue = fit(await digest(k.hash, k.salt, new Uint8Array(BLOCK_HMAC_VALUE)), k.blockSize);
  const encHmacKey = await cbcEncrypt(key, ivKey, padBlocks(hmacSalt));
  const encHmacValue = await cbcEncrypt(key, ivValue, padBlocks(await hmac(k.hash, hmacSalt, pkg)));

  const common = (x: AgileParams) =>
    `saltSize="16" blockSize="16" keyBits="256" hashSize="64" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="SHA512" saltValue="${toB64(x.salt)}"`;
  const xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n` +
    `<encryption xmlns="${ENC_NS}" xmlns:p="${PASSWORD_NS}">` +
    `<keyData ${common(k)}/>` +
    `<dataIntegrity encryptedHmacKey="${toB64(encHmacKey)}" encryptedHmacValue="${toB64(encHmacValue)}"/>` +
    `<keyEncryptors><keyEncryptor uri="${PASSWORD_URI}"><p:encryptedKey spinCount="${WRITE_SPIN}" ${common(p)} ` +
    `encryptedVerifierHashInput="${toB64(encInput)}" encryptedVerifierHashValue="${toB64(encHash)}" encryptedKeyValue="${toB64(encKey)}"/>` +
    `</keyEncryptor></keyEncryptors></encryption>`;
  const version = new Uint8Array(8);
  const vv = new DataView(version.buffer);
  vv.setUint16(0, 4, true);
  vv.setUint16(2, 4, true);
  vv.setUint32(4, 0x40, true);
  const streams = new Map<string, Uint8Array>([
    ...dataSpaceStreams(),
    ['EncryptionInfo', concat([version, new TextEncoder().encode(xml)])],
    ['EncryptedPackage', pkg],
  ]);
  return writeCfb(streams);
}

// ---- Standard ----

function readStandard(info: Uint8Array): StandardInfo {
  const dv = new DataView(info.buffer, info.byteOffset, info.byteLength);
  const headerSize = dv.getUint32(8, true);
  const h = 12;
  const algId = dv.getUint32(h + 8, true);
  const keyBits = dv.getUint32(h + 16, true);
  // 0x660E, 0x660F and 0x6610 are AES-128, -192 and -256; RC4 and AES-192 are not offered by WebCrypto.
  if ((algId !== 0x660e && algId !== 0x6610) || (keyBits !== 128 && keyBits !== 256)) throw new DocxError(DocxErrorReason.EncryptionUnsupported);
  const v = h + headerSize;
  const saltSize = dv.getUint32(v, true);
  const salt = info.slice(v + 4, v + 4 + saltSize);
  const verifier = info.slice(v + 4 + saltSize, v + 20 + saltSize);
  const verifierHash = info.slice(v + 24 + saltSize, v + 24 + saltSize + 32);
  return { kind: 'standard', keyBits, salt, verifier, verifierHash };
}

async function decryptStandard(info: StandardInfo, pkg: Uint8Array, password: string): Promise<Uint8Array> {
  const h = await digest('SHA1', await spunHash('SHA1', info.salt, password, STANDARD_SPIN), le32(0));
  // The key derivation of 2.3.4.7: two hashes of the 64-byte padded value, joined and cut.
  const x = async (fill: number) => {
    const buf = new Uint8Array(64).fill(fill);
    for (let i = 0; i < h.length; i++) buf[i] ^= h[i];
    return digest('SHA1', buf);
  };
  const raw = concat([await x(0x36), await x(0x5c)]).subarray(0, info.keyBits / 8);
  const key = await aesKey(raw);
  const verifier = await ecbDecrypt(key, info.verifier);
  const hash = (await ecbDecrypt(key, info.verifierHash)).subarray(0, 20);
  if (!sameBytes(await digest('SHA1', verifier), hash)) throw new DocxError(DocxErrorReason.WrongPassword);
  const size = Number(new DataView(pkg.buffer, pkg.byteOffset).getBigUint64(0, true));
  const body = pkg.subarray(8, 8 + Math.floor((pkg.length - 8) / 16) * 16);
  return (await ecbDecrypt(key, body)).subarray(0, size);
}
