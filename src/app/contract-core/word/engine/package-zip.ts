import type JSZip from '../lib/jszip/jszip.min.js';
import { crc32 } from './crc32';
import { DocxError, DocxErrorReason } from './errors';
import { decodeXml } from './xml-decode';

/** Zip limits: a real contract is a few MB; these stop zip bombs before anything is inflated. */
export const ZIP_LIMITS = {
  parts: 10_000,
  totalBytes: 300 * 1024 * 1024,
  partBytes: 100 * 1024 * 1024,
};

/** JSZip's per-entry sizes, checksum and raw data, read from the central directory (private fields of the library). */
export interface EntrySizes {
  _data?: {
    uncompressedSize?: number;
    crc32?: number;
    compressedContent?: unknown;
    compression?: { magic?: string };
  };
}
/** JSZip's internal stream, used to stop inflating a part once it passes the limit. */
interface PartStream {
  on(event: 'data', fn: (chunk: Uint8Array) => void): PartStream;
  on(event: 'end', fn: () => void): PartStream;
  on(event: 'error', fn: (e: Error) => void): PartStream;
  pause(): void;
  resume(): void;
}
interface StreamingEntry {
  internalStream(type: 'uint8array'): PartStream;
}

/** Zip compression method ids, as JSZip keeps them on a loaded entry. */
const STORE_MAGIC = '\x00\x00';
const DEFLATE_MAGIC = '\x08\x00';

/** Refuses archives with too many parts or a declared size over the limits. */
export function checkLimits(zip: JSZip) {
  const entries = Object.values(zip.files);
  if (entries.length > ZIP_LIMITS.parts) throw new DocxError(DocxErrorReason.TooLarge);
  let total = 0;
  for (const e of entries) {
    const size = (e as unknown as EntrySizes)._data?.uncompressedSize ?? 0;
    if (size > ZIP_LIMITS.partBytes) throw new DocxError(DocxErrorReason.TooLarge);
    total += size;
  }
  if (total > ZIP_LIMITS.totalBytes) throw new DocxError(DocxErrorReason.TooLarge);
}

/**
 * Loaded entries whose bytes already matched their CRC-32. JSZip replaces the entry object when a
 * part is written, so a written part is checked again on its next read.
 */
const verified = new WeakSet<object>();

/**
 * Inflates a part, stopping as soon as it passes the per-part limit (headers may lie), and checks
 * it against the CRC-32 of the zip entry: a damaged archive must not open as garbled text. With
 * `shared`, a stored part may come back as a view of the archive's bytes; the caller must not
 * change it. Whatever the platform's inflater refuses goes through JSZip, which reports it.
 */
export async function readPart(f: JSZip.JSZipObject, shared = false): Promise<Uint8Array> {
  const data = (f as unknown as EntrySizes)._data;
  const raw = data?.compressedContent;
  const magic = data?.compression?.magic;
  if (raw instanceof Uint8Array && data && (magic === STORE_MAGIC || magic === DEFLATE_MAGIC)) {
    let bytes: Uint8Array | null = null;
    if (magic === STORE_MAGIC) {
      if (raw.length > ZIP_LIMITS.partBytes) throw new DocxError(DocxErrorReason.TooLarge);
      bytes = raw;
    } else if (inflatesNatively()) {
      bytes = await inflateRaw(raw);
    }
    if (bytes && bytes.length === data.uncompressedSize && matchesCrc(f, bytes, data.crc32))
      return shared || bytes !== raw ? bytes : bytes.slice();
  }
  return readPartStreamed(f);
}

function matchesCrc(f: object, bytes: Uint8Array, expected: number | undefined): boolean {
  if (expected === undefined || verified.has(f)) return true;
  if (crc32(bytes) !== expected >>> 0) return false;
  verified.add(f);
  return true;
}

let nativeInflate: boolean | undefined;

function inflatesNatively(): boolean {
  if (nativeInflate === undefined) {
    try {
      new DecompressionStream('deflate-raw');
      nativeInflate = true;
    } catch {
      nativeInflate = false;
    }
  }
  return nativeInflate;
}

/** Raw DEFLATE data inflated by the platform; null when the platform refuses it. */
async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
      start(controller) {
        controller.enqueue(compressed as Uint8Array<ArrayBuffer>);
        controller.close();
      },
    });
    const reader = source.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > ZIP_LIMITS.partBytes) {
        void reader.cancel().catch(() => undefined);
        throw new DocxError(DocxErrorReason.TooLarge);
      }
      chunks.push(value);
    }
  } catch (e) {
    if (e instanceof DocxError) throw e;
    return null;
  }
  return joinChunks(chunks, size);
}

function joinChunks(chunks: Uint8Array[], size: number): Uint8Array {
  if (chunks.length === 1) return chunks[0];
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

function readPartStreamed(f: JSZip.JSZipObject): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    let crc = 0;
    const expected = verified.has(f) ? undefined : (f as unknown as EntrySizes)._data?.crc32;
    let stream: PartStream;
    try {
      stream = (f as unknown as StreamingEntry).internalStream('uint8array');
    } catch (e) {
      reject(new DocxError(DocxErrorReason.Damaged, String(e)));
      return;
    }
    stream
      .on('data', c => {
        size += c.length;
        if (size > ZIP_LIMITS.partBytes) {
          stream.pause();
          reject(new DocxError(DocxErrorReason.TooLarge));
          return;
        }
        if (expected !== undefined) crc = crc32(c, crc);
        chunks.push(c);
      })
      .on('error', e =>
        reject(e instanceof DocxError ? e : new DocxError(DocxErrorReason.Damaged, e.message))
      )
      .on('end', () => {
        if (expected !== undefined) {
          if (crc !== expected >>> 0)
            return reject(new DocxError(DocxErrorReason.Damaged, `${f.name}: checksum mismatch`));
          verified.add(f);
        }
        resolve(joinChunks(chunks, size));
      });
    stream.resume();
  });
}

export async function partText(f: JSZip.JSZipObject): Promise<string> {
  return decodeXml(await readPart(f, true));
}

/** JSZip's refusals: no zip at all is not a Word file; a zip that breaks while read is damaged. */
export function zipError(e: unknown): DocxError {
  if (e instanceof DocxError) return e;
  const message = e instanceof Error ? e.message : String(e);
  return /end of central directory|is this a zip file/i.test(message)
    ? new DocxError(DocxErrorReason.NotWord, message)
    : new DocxError(DocxErrorReason.Damaged, message);
}
