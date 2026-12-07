import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfStream,
  type PdfDocument,
  type PdfRef,
} from '@contract-core/pdf-library';
import type { ImageRecoder, RecodedImage, ShrinkReport } from '../../types/export-options.types';
import { RECODE_MAX_SIDE } from '../../constants/export-options-2.constants';

/** Streams smaller than this are left uncompressed: the filter entry would cost more than it saves. */
const MIN_PLAIN_STREAM = 256;
/** Pictures below this are not worth re-encoding. */
const MIN_RECODE_BYTES = 60_000;
/** A re-encoded picture is kept only when it is at least this much smaller. */
const RECODE_GAIN = 0.9;

const RECODE_QUALITY = 0.72;

const filterNames = (dict: PdfDict): string[] => {
  const filter = dict.lookup('Filter');
  if (filter instanceof PdfName) return [filter.value];
  if (filter instanceof PdfArray) {
    return Array.from({ length: filter.size() }, (_, i) => filter.lookup(i)).flatMap(item =>
      item instanceof PdfName ? [item.value] : []
    );
  }
  return [];
};

const numberOf = (dict: PdfDict, key: string): number | null => {
  const value = dict.lookup(key);
  return value instanceof PdfNumber ? value.asNumber() : null;
};

/** RGB or grey 8-bit JPEG without a decode array or mask: what a canvas can re-encode faithfully. */
function recodableJpeg(dict: PdfDict): boolean {
  const subtype = dict.lookup('Subtype');
  if (!(subtype instanceof PdfName) || subtype.value !== 'Image') return false;
  const filters = filterNames(dict);
  if (filters.length !== 1 || filters[0] !== 'DCTDecode') return false;
  if (dict.has('Decode') || dict.has('ImageMask') || dict.has('Mask')) return false;
  if ((numberOf(dict, 'BitsPerComponent') ?? 8) !== 8) return false;
  const space = dict.lookup('ColorSpace');
  if (space instanceof PdfName) return space.value === 'DeviceRGB' || space.value === 'DeviceGray';
  if (space instanceof PdfArray && space.size() === 2) {
    const kind = space.lookup(0);
    const profile = space.lookup(1);
    const components = profile instanceof PdfStream ? numberOf(profile.dict, 'N') : null;
    return (
      kind instanceof PdfName && kind.value === 'ICCBased' && (components === 1 || components === 3)
    );
  }
  return false;
}

function keepsRgbProfile(dict: PdfDict): boolean {
  const space = dict.lookup('ColorSpace');
  if (space instanceof PdfName) return space.value === 'DeviceRGB';
  const profile = space instanceof PdfArray ? space.lookup(1) : undefined;
  return profile instanceof PdfStream && numberOf(profile.dict, 'N') === 3;
}

/**
 * Makes an open document smaller before it is saved: streams written without a filter are
 * compressed, and large JPEG pictures are re-encoded at a lower resolution and quality by
 * `recode` (a browser canvas; none in tests or where it is unavailable). A picture is replaced
 * only when the result is clearly smaller.
 */
export async function shrinkDocument(
  doc: PdfDocument,
  recode: ImageRecoder | null
): Promise<ShrinkReport> {
  const context = doc.context;
  let compressedStreams = 0;
  let recodedImages = 0;
  const objects: [PdfRef, unknown][] = context.enumerateIndirectObjects();
  for (const [ref, object] of objects) {
    if (!(object instanceof PdfStream)) continue;
    const dict = object.dict;
    if (!dict.has('Filter') && !object.pendingCompression) {
      const plain = object.contents;
      const type = dict.lookup('Type');
      const structural =
        type instanceof PdfName && ['XRef', 'ObjStm', 'Metadata'].includes(type.value);
      if (plain.length >= MIN_PLAIN_STREAM && !structural) {
        dict.delete('DecodeParms');
        context.assign(ref, PdfStream.plain(dict, plain.slice(), true));
        compressedStreams++;
      }
      continue;
    }
    if (!recode || !recodableJpeg(dict)) continue;
    const bytes = object.contents;
    const width = numberOf(dict, 'Width');
    const height = numberOf(dict, 'Height');
    if (!width || !height) continue;
    if (bytes.length < MIN_RECODE_BYTES && Math.max(width, height) <= RECODE_MAX_SIDE) continue;
    let recoded: RecodedImage | null = null;
    try {
      recoded = await recode(bytes, width, height, RECODE_MAX_SIDE, RECODE_QUALITY);
    } catch {
      recoded = null;
    }
    if (!recoded || recoded.bytes.length >= bytes.length * RECODE_GAIN) continue;
    const next = PdfStream.encoded(dict, recoded.bytes);
    dict.set('Width', PdfNumber.of(recoded.width));
    dict.set('Height', PdfNumber.of(recoded.height));
    dict.set('BitsPerComponent', PdfNumber.of(8));
    if (!keepsRgbProfile(dict)) dict.set('ColorSpace', PdfName.of('DeviceRGB'));
    dict.delete('DecodeParms');
    context.assign(ref, next);
    recodedImages++;
  }
  return { compressedStreams, recodedImages };
}

/**
 * Re-encodes a JPEG with a canvas, its longest side at most `maxSide`. The picture's own EXIF
 * orientation is ignored, as PDF viewers ignore it. Null where the browser cannot do it.
 */
export async function canvasRecodeJpeg(
  bytes: Uint8Array,
  width: number,
  height: number,
  maxSide: number,
  quality: number
): Promise<RecodedImage | null> {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') {
    return null;
  }
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: 'image/jpeg' }), {
    imageOrientation: 'none',
  });
  try {
    const canvas = new OffscreenCanvas(targetWidth, targetHeight);
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      width: targetWidth,
      height: targetHeight,
    };
  } finally {
    bitmap.close();
  }
}
