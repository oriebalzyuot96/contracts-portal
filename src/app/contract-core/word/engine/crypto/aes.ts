/**
 * Raw AES block modes on top of WebCrypto. WebCrypto only offers AES-CBC with PKCS#7 padding;
 * Office encryption pads its own data, so these helpers add and remove the padding block that
 * WebCrypto expects. ECB is CBC with each block's input chain removed again.
 */
import { concat } from '../cfb/write';

const BLOCK = 16;

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('WebCrypto is not available');
  return s;
}

export function aesKey(raw: Uint8Array, usage: KeyUsage[] = ['encrypt', 'decrypt']): Promise<CryptoKey> {
  return subtle().importKey('raw', raw as BufferSource, { name: 'AES-CBC' }, false, usage);
}

/** CBC encryption of data whose length is a whole number of blocks, without padding. */
export async function cbcEncrypt(key: CryptoKey, iv: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const out = new Uint8Array(await subtle().encrypt({ name: 'AES-CBC', iv: iv as BufferSource }, key, data as BufferSource));
  return out.subarray(0, data.length);
}

/** CBC decryption of whole blocks without padding: a valid padding block is appended first. */
export async function cbcDecrypt(key: CryptoKey, iv: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  if (!data.length) return data;
  if (data.length % BLOCK) throw new Error('not whole blocks');
  const last = data.subarray(data.length - BLOCK);
  // E(pad XOR last) decrypts, after the chain, to sixteen 0x10 bytes: a full padding block.
  const pad = await cbcEncrypt(key, last, new Uint8Array(BLOCK).fill(BLOCK));
  const out = await subtle().decrypt({ name: 'AES-CBC', iv: iv as BufferSource }, key, concat([data, pad]) as BufferSource);
  return new Uint8Array(out);
}

/** ECB decryption: CBC with a zero vector, then each block XORed with the cipher block before it. */
export async function ecbDecrypt(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  const out = await cbcDecrypt(key, new Uint8Array(BLOCK), data);
  for (let i = data.length - 1; i >= BLOCK; i--) out[i] ^= data[i - BLOCK];
  return out;
}

/** Data padded with zeros to whole blocks. */
export function padBlocks(data: Uint8Array, block = BLOCK): Uint8Array {
  const n = Math.ceil(data.length / block) * block;
  if (n === data.length) return data;
  const out = new Uint8Array(n);
  out.set(data);
  return out;
}
