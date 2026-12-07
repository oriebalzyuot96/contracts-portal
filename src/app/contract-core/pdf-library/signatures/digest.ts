/**
 * Digests over one or more byte ranges. WebCrypto hashes a single buffer, so ranges that are
 * small are joined for it (the copy is dropped as soon as the digest is back), and large ones are
 * fed as views to an incremental hasher, a few megabytes per turn of the event loop, so a big
 * file is never held twice.
 */
import { yieldToEventLoop } from '../byte-writer';
import type { HashName } from '../enums/signatures-hash-name.enum';
import { SIGNATURE_LIMITS } from '../constants/signatures.constants';
import { createIncrementalHash } from './sha2';

export function subtle(): SubtleCrypto {
  const crypto = globalThis.crypto?.subtle;
  if (!crypto)
    throw new Error('WebCrypto is not available in this context (it needs a secure origin)');
  return crypto;
}

/** WebCrypto wants an ArrayBuffer-backed view; a view of a shared buffer is copied. */
export function buffer(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return bytes.buffer instanceof ArrayBuffer
    ? (bytes as Uint8Array<ArrayBuffer>)
    : new Uint8Array(bytes);
}

/**
 * The digest of the parts in order, as if joined. `streamAbove` is the total size past which the
 * parts are hashed incrementally instead of being joined for WebCrypto.
 */
export async function digest(
  hash: HashName,
  parts: readonly Uint8Array[],
  streamAbove: number = SIGNATURE_LIMITS.joinedDigestBytes
): Promise<Uint8Array> {
  if (parts.length === 1) return new Uint8Array(await subtle().digest(hash, buffer(parts[0])));
  const total = parts.reduce((n, p) => n + p.length, 0);
  const incremental = total > streamAbove ? createIncrementalHash(hash) : null;
  if (!incremental) {
    const joined = new Uint8Array(total);
    let at = 0;
    for (const part of parts) {
      joined.set(part, at);
      at += part.length;
    }
    return new Uint8Array(await subtle().digest(hash, joined));
  }
  const step = SIGNATURE_LIMITS.digestChunkBytes;
  for (const part of parts) {
    for (let at = 0; at < part.length; at += step) {
      incremental.update(part.subarray(at, Math.min(part.length, at + step)));
      if (at + step < part.length) await yieldToEventLoop();
    }
  }
  return incremental.digest();
}
