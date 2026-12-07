/**
 * Digest and signature checks on WebCrypto: RSA PKCS#1 v1.5, RSA-PSS and ECDSA (P-256, P-384,
 * P-521). Only public keys are ever imported here.
 */
import {
  child,
  encoding,
  isContext,
  isUniversal,
  parseDer,
  readOid,
  readSmallInteger,
  readUnsignedIntegerBytes,
  Tag,
} from './der';
import type { DerNode } from '../types/signatures-der.types';
import { buffer, subtle } from './digest';
import { HashName } from '../enums/signatures-hash-name.enum';
import { PublicKeyKind } from '../enums/signatures-public-key-kind.enum';
import { SignatureCheckOutcome } from '../enums/signatures-signature-check-outcome.enum';
import { Asn1Error } from './errors';
import { CURVE_BY_OID, HASH_BY_OID, OID, SIGNATURE_ALGORITHMS } from '../constants/signatures-2.constants';
import type { PssParams, PublicKeyInfo, SignatureCheck } from '../types/signatures-webcrypto.types';
import type { AlgorithmIdentifier } from '../types/signatures-x509.types';

const RSA_ENCRYPTION_ALGID = Uint8Array.of(
  0x30,
  0x0d,
  0x06,
  0x09,
  0x2a,
  0x86,
  0x48,
  0x86,
  0xf7,
  0x0d,
  0x01,
  0x01,
  0x01,
  0x05,
  0x00
);

function derLength(length: number): number[] {
  if (length < 0x80) return [length];
  const bytes: number[] = [];
  for (let n = length; n > 0; n = Math.floor(n / 256)) bytes.unshift(n & 0xff);
  return [0x80 | bytes.length, ...bytes];
}

/** An id-RSASSA-PSS key re-labelled as rsaEncryption, which every WebCrypto implementation imports. */
function asRsaEncryptionSpki(spki: Uint8Array): Uint8Array {
  const node = parseDer(spki);
  const bitString = encoding(child(node, 1, 'subjectPublicKey'));
  const body = new Uint8Array(RSA_ENCRYPTION_ALGID.length + bitString.length);
  body.set(RSA_ENCRYPTION_ALGID);
  body.set(bitString, RSA_ENCRYPTION_ALGID.length);
  return Uint8Array.from([0x30, ...derLength(body.length), ...body]);
}

/** An ECDSA-Sig-Value (DER SEQUENCE of r and s) as the fixed-width r||s WebCrypto expects. */
export function ecdsaDerToRaw(signature: Uint8Array, size: number): Uint8Array | undefined {
  try {
    const node = parseDer(signature);
    if (!isUniversal(node, Tag.Sequence) || node.children.length !== 2) return undefined;
    const r = readUnsignedIntegerBytes(node.children[0]);
    const s = readUnsignedIntegerBytes(node.children[1]);
    if (r.length > size || s.length > size) return undefined;
    const raw = new Uint8Array(size * 2);
    raw.set(r, size - r.length);
    raw.set(s, size * 2 - s.length);
    return raw;
  } catch (error) {
    if (error instanceof Asn1Error) return undefined;
    throw error;
  }
}

function readPssParams(params: DerNode | undefined): PssParams | string {
  let hash: HashName = HashName.Sha1;
  let mgfHash: HashName = HashName.Sha1;
  let saltLength = 20;
  if (!params) return { hash, saltLength };
  for (const item of params.children) {
    const inner = item.children[0];
    if (!inner) continue;
    if (isContext(item, 0)) {
      const h = HASH_BY_OID[readOid(child(inner, 0, 'PSS hash'))];
      if (!h) return 'PSS hash algorithm not supported';
      hash = h;
    } else if (isContext(item, 1)) {
      if (readOid(child(inner, 0, 'MGF')) !== OID.mgf1)
        return 'PSS mask generation function not supported';
      const mgfParams = inner.children[1];
      const h = mgfParams ? HASH_BY_OID[readOid(child(mgfParams, 0, 'MGF1 hash'))] : HashName.Sha1;
      if (!h) return 'MGF1 hash algorithm not supported';
      mgfHash = h;
    } else if (isContext(item, 2)) {
      saltLength = readSmallInteger(inner);
    } else if (isContext(item, 3)) {
      if (readSmallInteger(inner) !== 1) return 'PSS trailer field not supported';
    }
  }
  if (mgfHash !== hash)
    return 'PSS with an MGF1 hash different from the message hash is not supported by WebCrypto';
  return { hash, saltLength };
}

/**
 * Verifies `signature` over `data` with the public key. `fallbackHash` is the hash to use when the
 * signature algorithm does not name one (plain rsaEncryption or id-ecPublicKey in a SignerInfo).
 */
export async function verifySignature(
  key: PublicKeyInfo,
  signatureAlgorithm: AlgorithmIdentifier,
  fallbackHash: HashName | undefined,
  signature: Uint8Array,
  data: Uint8Array
): Promise<SignatureCheck> {
  const crypto = subtle();
  try {
    if (signatureAlgorithm.oid === OID.rsassaPss) {
      const params = readPssParams(signatureAlgorithm.parameters);
      if (typeof params === 'string')
        return { outcome: SignatureCheckOutcome.Unsupported, algorithm: 'RSA-PSS', reason: params };
      const spki =
        key.publicKeyAlgorithm.oid === OID.rsassaPss ? asRsaEncryptionSpki(key.spki) : key.spki;
      const imported = await crypto.importKey(
        'spki',
        buffer(spki),
        { name: 'RSA-PSS', hash: params.hash },
        false,
        ['verify']
      );
      const ok = await crypto.verify(
        { name: 'RSA-PSS', saltLength: params.saltLength },
        imported,
        buffer(signature),
        buffer(data)
      );
      return {
        outcome: ok ? SignatureCheckOutcome.Valid : SignatureCheckOutcome.Invalid,
        algorithm: `RSA-PSS with ${params.hash}`,
        hash: params.hash,
      };
    }
    const known = SIGNATURE_ALGORITHMS[signatureAlgorithm.oid];
    if (!known)
      return {
        outcome: SignatureCheckOutcome.Unsupported,
        algorithm: signatureAlgorithm.oid,
        reason: 'Unknown signature algorithm',
      };
    const hash = known.hash ?? fallbackHash;
    if (!hash)
      return {
        outcome: SignatureCheckOutcome.Unsupported,
        algorithm: known.label,
        reason: 'No supported hash algorithm',
      };
    const label = known.hash ? known.label : `${known.label} with ${hash}`;
    if (known.kind === PublicKeyKind.Rsa) {
      if (
        key.publicKeyAlgorithm.oid !== OID.rsaEncryption &&
        key.publicKeyAlgorithm.oid !== OID.rsassaPss
      ) {
        return {
          outcome: SignatureCheckOutcome.Unsupported,
          algorithm: label,
          reason: 'The certificate key is not an RSA key',
        };
      }
      const spki =
        key.publicKeyAlgorithm.oid === OID.rsassaPss ? asRsaEncryptionSpki(key.spki) : key.spki;
      const imported = await crypto.importKey(
        'spki',
        buffer(spki),
        { name: 'RSASSA-PKCS1-v1_5', hash },
        false,
        ['verify']
      );
      const ok = await crypto.verify(
        'RSASSA-PKCS1-v1_5',
        imported,
        buffer(signature),
        buffer(data)
      );
      return {
        outcome: ok ? SignatureCheckOutcome.Valid : SignatureCheckOutcome.Invalid,
        algorithm: label,
        hash,
      };
    }
    const curve = key.namedCurve ? CURVE_BY_OID[key.namedCurve] : undefined;
    if (key.publicKeyAlgorithm.oid !== OID.ecPublicKey || !curve) {
      return {
        outcome: SignatureCheckOutcome.Unsupported,
        algorithm: label,
        reason: 'The certificate key is not an EC key on a supported curve',
      };
    }
    const raw = ecdsaDerToRaw(signature, curve.size);
    if (!raw) return { outcome: SignatureCheckOutcome.Invalid, algorithm: label, hash };
    const imported = await crypto.importKey(
      'spki',
      buffer(key.spki),
      { name: 'ECDSA', namedCurve: curve.name },
      false,
      ['verify']
    );
    const ok = await crypto.verify({ name: 'ECDSA', hash }, imported, buffer(raw), buffer(data));
    return {
      outcome: ok ? SignatureCheckOutcome.Valid : SignatureCheckOutcome.Invalid,
      algorithm: `${label} (${curve.name})`,
      hash,
    };
  } catch (error) {
    if (error instanceof Asn1Error)
      return {
        outcome: SignatureCheckOutcome.Unsupported,
        algorithm: signatureAlgorithm.oid,
        reason: error.message,
      };
    if (
      error instanceof Error &&
      (error.name === 'DataError' ||
        error.name === 'NotSupportedError' ||
        error.name === 'OperationError' ||
        error.name === 'InvalidAccessError')
    ) {
      return {
        outcome: SignatureCheckOutcome.Unsupported,
        algorithm: signatureAlgorithm.oid,
        reason: `The public key could not be used: ${error.message}`,
      };
    }
    throw error;
  }
}

/** Byte equality; undefined never equals anything. */
export function bytesEqual(a: Uint8Array | undefined, b: Uint8Array | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
