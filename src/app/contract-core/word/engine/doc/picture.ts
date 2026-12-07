import { Bytes } from './bytes';

/** An inline picture taken from the Data stream. */
export interface DocPicture {
  /** Null when the picture format is not one the converter can carry. */
  bytes: Uint8Array | null;
  ext: string;
  contentType: string;
  /** Displayed size in twips. */
  width: number;
  height: number;
}

/** Mapping modes MM_TEXT to MM_ANISOTROPIC: the PICF is followed by a Windows metafile. */
const MM_TEXT = 1;
const MM_ANISOTROPIC = 8;
const MM_SHAPE = 0x64;
/** Largest metafile inflated, so a crafted stream cannot exhaust memory. */
const MAX_METAFILE = 64 * 1024 * 1024;
const MM_SHAPEFILE = 0x66;
const FBSE = 0xf007;
const BLIP_FIRST = 0xf018;
const BLIP_LAST = 0xf117;

/** Kinds of BLIP records ([MS-ODRAW] 2.2.23) with their header size for one and two UIDs. */
const BLIPS: Record<number, { ext: string; type: string; single: number; meta: boolean }> = {
  0xf01a: { ext: 'emf', type: 'image/x-emf', single: 0x3d4, meta: true },
  0xf01b: { ext: 'wmf', type: 'image/x-wmf', single: 0x216, meta: true },
  0xf01d: { ext: 'jpeg', type: 'image/jpeg', single: 0x46a, meta: false },
  0xf02a: { ext: 'jpeg', type: 'image/jpeg', single: 0x6e2, meta: false },
  0xf01e: { ext: 'png', type: 'image/png', single: 0x6e0, meta: false },
  0xf01f: { ext: 'bmp', type: 'image/bmp', single: 0x7a8, meta: false },
  0xf029: { ext: 'tiff', type: 'image/tiff', single: 0x6e4, meta: false },
};

/**
 * Reads PICFAndOfficeArtData ([MS-DOC] 2.9.192) at `offset` in the Data stream. The size comes from
 * PICMID; the picture is the first BLIP found in the OfficeArt records, inline or in the
 * WordDocument stream (delay stream). Metafiles may be deflate-compressed.
 */
export async function readPicture(
  data: Bytes,
  word: Bytes,
  offset: number
): Promise<DocPicture | null> {
  const lcb = data.i32(offset);
  const cbHeader = data.u16(offset + 4);
  if (lcb <= cbHeader || cbHeader < 0x44 || offset + lcb > data.length) return null;
  const mm = data.i16(offset + 6);
  const mid = offset + 6 + 8 + 14;
  const width = Math.round((data.i16(mid) * (data.u16(mid + 4) || 1000)) / 1000);
  const height = Math.round((data.i16(mid + 2) * (data.u16(mid + 6) || 1000)) / 1000);
  const box = { width: Math.max(1, width), height: Math.max(1, height) };
  const none: DocPicture = { bytes: null, ext: '', contentType: '', ...box };
  const end = offset + lcb;
  if (mm >= MM_TEXT && mm <= MM_ANISOTROPIC) {
    // An older picture: a Windows metafile (without its placeable header) right after the PICF.
    const wmf = data.slice(offset + cbHeader, lcb - cbHeader);
    const v = new DataView(wmf.buffer, wmf.byteOffset, wmf.byteLength);
    return wmf.length >= 18 && isWmfHeader(v)
      ? { bytes: wmf, ext: 'wmf', contentType: 'image/x-wmf', ...box }
      : none;
  }
  if (mm !== MM_SHAPE && mm !== MM_SHAPEFILE) return none;
  let o = offset + cbHeader;
  if (mm === MM_SHAPEFILE) o += 1 + data.u8(o);
  const blip = await readBlip(data, word, o, end);
  return blip ? { ...blip, ...box } : none;
}

/** A picture's bytes and type, from the first BLIP in OfficeArt records [start, end); null when none can be carried. */
export async function readBlip(
  b: Bytes,
  word: Bytes,
  start: number,
  end: number
): Promise<Pick<DocPicture, 'bytes' | 'ext' | 'contentType'> | null> {
  const found = findBlip(b, word, start, end);
  if (!found) return null;
  const bytes = await blipBytes(found.bytes, found.recType, found.instance);
  if (!bytes) return null;
  const kind = BLIPS[found.recType];
  return { bytes, ext: kind.ext, contentType: kind.type };
}

/** METAHEADER ([MS-WMF] 2.3.2.2): type 1 or 2, a header of nine words. */
function isWmfHeader(v: DataView): boolean {
  const type = v.getUint16(0, true);
  return (type === 1 || type === 2) && v.getUint16(2, true) === 9;
}

interface FoundBlip {
  bytes: Bytes;
  recType: number;
  instance: number;
}

function findBlip(b: Bytes, word: Bytes, start: number, end: number): FoundBlip | null {
  let o = start;
  while (o + 8 <= end) {
    const verInst = b.u16(o);
    const recType = b.u16(o + 2);
    const len = b.u32(o + 4);
    const body = o + 8;
    if ((verInst & 0xf) === 0xf && recType !== FBSE) {
      // A container: look inside it.
      const inner = findBlip(b, word, body, Math.min(end, body + len));
      if (inner) return inner;
    } else if (recType === FBSE) {
      const cbName = b.u8(body + 33);
      const blipAt = body + 36 + cbName;
      if (blipAt + 8 <= body + len) {
        const inner = findBlip(b, word, blipAt, body + len);
        if (inner) return inner;
      } else {
        // The BLIP lives in the WordDocument stream at foDelay.
        const delay = b.u32(body + 28);
        const size = b.u32(body + 20);
        if (delay < word.length) {
          const inner = findBlip(word, word, delay, Math.min(word.length, delay + size));
          if (inner) return inner;
        }
      }
    } else if (recType >= BLIP_FIRST && recType <= BLIP_LAST && BLIPS[recType]) {
      return { bytes: new Bytes(b.slice(body, len)), recType, instance: verInst >> 4 };
    }
    o = body + len;
  }
  return null;
}

async function blipBytes(b: Bytes, recType: number, instance: number): Promise<Uint8Array | null> {
  const kind = BLIPS[recType];
  const uids = instance === kind.single ? 1 : 2;
  if (kind.meta) {
    const head = uids * 16;
    const compressed = b.u8(head + 32) === 0;
    const raw = b.slice(head + 34, b.length);
    const size = b.u32(head);
    const bytes = compressed
      ? await inflate(raw, size > 0 ? Math.min(size, MAX_METAFILE) : MAX_METAFILE)
      : raw;
    return bytes && recType === 0xf01b ? placeable(bytes, b, head) : bytes;
  }
  const raw = b.slice(uids * 16 + 1, b.length);
  return recType === 0xf01f ? bmpFile(raw) : raw;
}

/** Inflates a zlib stream, stopping at `limit` bytes; null when it is not valid or the runtime cannot inflate. */
export async function inflate(raw: Uint8Array, limit: number): Promise<Uint8Array | null> {
  try {
    // Blob.stream is missing in some runtimes (jsdom); a Response body is the same byte stream.
    const source =
      typeof Blob.prototype.stream === 'function'
        ? new Blob([raw as BlobPart]).stream()
        : new Response(raw as BodyInit).body;
    if (!source) return null;
    const reader = source.pipeThrough(new DecompressionStream('deflate')).getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const take = Math.min(value.length, limit - total);
      chunks.push(value.subarray(0, take));
      total += take;
      if (total >= limit) {
        void reader.cancel().catch(() => undefined);
        break;
      }
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.length;
    }
    return total ? out : null;
  } catch {
    return null;
  }
}

/** A WMF BLIP holds the metafile without its placeable header; readers expect one. */
function placeable(wmf: Uint8Array, b: Bytes, head: number): Uint8Array {
  if (wmf[0] === 0xd7 && wmf[1] === 0xcd) return wmf;
  const out = new Uint8Array(22 + wmf.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x9ac6cdd7, true);
  // rcBounds of the metafile header, in its own units.
  const left = b.i32(head + 4);
  const top = b.i32(head + 8);
  const right = b.i32(head + 12);
  const bottom = b.i32(head + 16);
  v.setInt16(6, left, true);
  v.setInt16(8, top, true);
  v.setInt16(10, right, true);
  v.setInt16(12, bottom, true);
  v.setUint16(14, 1440, true);
  let sum = 0;
  for (let i = 0; i < 20; i += 2) sum ^= v.getUint16(i, true);
  v.setUint16(20, sum, true);
  out.set(wmf, 22);
  return out;
}

/** A DIB BLIP is a BITMAPINFO and pixels; a file header makes it a .bmp. */
function bmpFile(dib: Uint8Array): Uint8Array {
  const d = new Bytes(dib);
  const headerSize = d.u32(0);
  const bits = d.u16(14);
  const compression = d.u32(16);
  let colors = d.u32(32);
  if (!colors && bits <= 8) colors = 1 << bits;
  const masks = headerSize === 40 && compression === 3 ? 12 : 0;
  const offset = 14 + headerSize + masks + colors * 4;
  const out = new Uint8Array(14 + dib.length);
  const v = new DataView(out.buffer);
  out[0] = 0x42;
  out[1] = 0x4d;
  v.setUint32(2, out.length, true);
  v.setUint32(10, offset, true);
  out.set(dib, 14);
  return out;
}
