/**
 * Flate through the browser's native CompressionStream / DecompressionStream ('deflate' is the
 * zlib format PDF uses). Decoding falls back to the tolerant synchronous decoder when the native
 * one is missing or rejects damaged data; encoding falls back to storing the bytes uncompressed.
 */
import { PdfLimitError } from '../errors';
import { inflateSync } from './inflate';
import type { StreamCtor } from '../types/filters-stream-ctor.types';
function nativeCtor(name: string): StreamCtor | null {
  const ctor = (globalThis as unknown as Record<string, unknown>)[name];
  return typeof ctor === 'function' ? (ctor as StreamCtor) : null;
}

/** Whether this runtime compresses natively. */
export function hasNativeDeflate(): boolean {
  return nativeCtor('CompressionStream') !== null;
}

async function pump(ctor: StreamCtor, data: Uint8Array, cap: number): Promise<Uint8Array> {
  const transform = new ctor('deflate');
  const writer = transform.writable.getWriter();
  const written = writer.write(data).then(() => writer.close());
  written.catch(() => undefined);
  const reader = transform.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) {
      await reader.cancel().catch(() => undefined);
      throw new PdfLimitError(`Decompressed stream exceeds ${cap} bytes`);
    }
    chunks.push(value);
  }
  await written;
  if (chunks.length === 1) return chunks[0];
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** Inflates zlib data, natively when possible; damaged data is decoded as far as it goes. */
export async function inflate(data: Uint8Array, cap: number): Promise<Uint8Array> {
  const ctor = nativeCtor('DecompressionStream');
  if (ctor) {
    try {
      return await pump(ctor, data, cap);
    } catch (error) {
      if (error instanceof PdfLimitError) throw error;
    }
  }
  return inflateSync(data, cap);
}

/** Deflates bytes in zlib format; null when this runtime cannot compress (store the bytes as they are). */
export async function deflate(data: Uint8Array): Promise<Uint8Array | null> {
  const ctor = nativeCtor('CompressionStream');
  if (!ctor) return null;
  return pump(ctor, data, Number.MAX_SAFE_INTEGER);
}
