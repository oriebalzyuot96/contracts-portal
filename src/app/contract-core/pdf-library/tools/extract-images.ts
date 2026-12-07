/**
 * The pictures inside a PDF: found through the pages' XObject resources (forms followed), and
 * saved as files. A JPEG stream is saved byte for byte; picture samples (Flate, LZW, ...) in a
 * gray, RGB, CMYK or palette colour space are written as a PNG, with the soft mask as alpha.
 * Stencil masks, JPEG 2000, JBIG2, CCITT and the special colour spaces are counted as skipped.
 */
import type { PdfDocument } from '../document';
import { decodeStreamAsync, streamFilters } from '../filters/decode';
import { encodePng } from '../images/png-encode';
import { parseContent } from '../content/lexer';
import { contentBytes } from '../content/run-context';
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfRef,
  PdfStream,
  PdfString,
  type PdfObject,
  type PdfResolver,
} from '../objects';
import {
  EmbeddedImageKind,
  type EmbeddedImage,
  type EmbeddedImageListing,
  type ExtractedImageFile,
} from '../types/tools-extract-images.types';
import { MAX_LISTED_IMAGES } from '../constants/tools.constants';
import type { BaseSpace } from '../types/tools-base-space.types';
import type { Space } from '../types/tools-space.types';
import type { Found } from '../models/tools-found.model';

export { EmbeddedImageKind } from '../types/tools-extract-images.types';
export type {
  EmbeddedImage,
  EmbeddedImageListing,
  ExtractedImageFile,
} from '../types/tools-extract-images.types';

const MAX_PIXELS = 64 * 1024 * 1024;
const MAX_FORM_DEPTH = 6;
const UNSUPPORTED_CODECS = new Set(['JPXDecode', 'JBIG2Decode', 'CCITTFaxDecode']);

const COMPONENTS: Record<BaseSpace, number> = { gray: 1, rgb: 3, cmyk: 4 };

function deviceSpace(name: string | undefined): BaseSpace | null {
  switch (name) {
    case 'DeviceGray':
    case 'G':
    case 'CalGray':
      return 'gray';
    case 'DeviceRGB':
    case 'RGB':
    case 'CalRGB':
      return 'rgb';
    case 'DeviceCMYK':
    case 'CMYK':
      return 'cmyk';
    default:
      return null;
  }
}

function readSpace(value: PdfObject | undefined, resolver: PdfResolver, depth = 0): Space | null {
  const space = resolver.lookup(value);
  if (depth > 3 || space === undefined) return null;
  if (space instanceof PdfName) {
    const type = deviceSpace(space.value);
    return type ? { type } : null;
  }
  if (!(space instanceof PdfArray) || space.size() === 0) return null;
  const head = resolver.lookup(space.get(0));
  const family = head instanceof PdfName ? head.value : undefined;
  const simple = deviceSpace(family);
  if (simple) return { type: simple };
  if (family === 'ICCBased') {
    const profile = resolver.lookup(space.get(1));
    const n = profile instanceof PdfStream ? profile.dict.number('N') : undefined;
    if (n === 1) return { type: 'gray' };
    if (n === 3) return { type: 'rgb' };
    return n === 4 ? { type: 'cmyk' } : null;
  }
  if (family === 'Indexed' || family === 'I') {
    const base = readSpace(space.get(1), resolver, depth + 1);
    const table = resolver.lookup(space.get(3));
    const bytes =
      table instanceof PdfString || table instanceof PdfHexString ? table.asBytes() : null;
    if (!base || base.type === 'indexed' || !bytes) return null;
    return { type: 'indexed', base: base.type, table: bytes };
  }
  return null;
}

function filterNames(stream: PdfStream): string[] {
  try {
    return streamFilters(stream).map(step => step.name);
  } catch {
    return ['?'];
  }
}

function classify(stream: PdfStream): EmbeddedImageKind {
  const dict = stream.dict;
  const mask = dict.lookup('ImageMask');
  if (mask instanceof PdfBool && mask.value) return EmbeddedImageKind.Unsupported;
  const names = filterNames(stream);
  if (names[names.length - 1] === 'DCTDecode') return EmbeddedImageKind.Jpeg;
  if (names.some(name => UNSUPPORTED_CODECS.has(name) || name === '?'))
    return EmbeddedImageKind.Unsupported;
  const bits = dict.number('BitsPerComponent') ?? 8;
  const space = readSpace(dict.get('ColorSpace'), dict.resolver);
  const pixels = (dict.number('Width') ?? 0) * (dict.number('Height') ?? 0);
  const ok = space && [1, 2, 4, 8, 16].includes(bits) && pixels > 0 && pixels <= MAX_PIXELS;
  return ok ? EmbeddedImageKind.Samples : EmbeddedImageKind.Unsupported;
}
/**
 * The XObject names a content stream draws with `Do`; null when it cannot be read whole, so the
 * caller falls back to everything its resources list.
 */
function drawnNames(contents: PdfObject | undefined, resolver: PdfResolver): Set<string> | null {
  try {
    const parsed = parseContent(contentBytes(contents, o => resolver.lookup(o)));
    if (parsed.truncated) return null;
    const names = new Set<string>();
    for (const op of parsed.ops) {
      const name = op.operands[0];
      if (op.op === 'Do' && name instanceof PdfName) names.add(name.value);
    }
    return names;
  } catch {
    return null;
  }
}

/**
 * The pictures a page or form draws, following the forms it draws. Resources are often shared
 * between pages (a logo listed for every page but drawn on one), so only names the content
 * actually invokes count.
 */
function collect(
  resources: PdfDict | undefined,
  contents: PdfObject | undefined,
  into: Map<number, Found>,
  forms: Set<number>,
  depth: number
): void {
  const xobjects = resources?.lookupMaybe('XObject', PdfDict);
  if (!xobjects) return;
  const drawn = drawnNames(contents, xobjects.resolver);
  for (const [name, raw] of xobjects.rawEntries()) {
    if (!(raw instanceof PdfRef)) continue;
    if (drawn && !drawn.has(name)) continue;
    const stream = xobjects.resolver.lookup(raw);
    if (!(stream instanceof PdfStream)) continue;
    const subtype = stream.dict.name('Subtype');
    if (subtype === 'Image') {
      into.set(raw.objectNumber, { ref: raw, stream });
    } else if (subtype === 'Form' && depth < MAX_FORM_DEPTH && !forms.has(raw.objectNumber)) {
      forms.add(raw.objectNumber);
      collect(stream.dict.lookupMaybe('Resources', PdfDict), raw, into, forms, depth + 1);
    }
  }
}

/**
 * The pictures the pages draw, once each however many pages use them, in the order the pages first
 * use them. Stops at `max` pictures.
 */
export function listEmbeddedImages(
  doc: PdfDocument,
  options: { max?: number; shouldStop?: () => boolean } = {}
): EmbeddedImageListing {
  const max = options.max ?? MAX_LISTED_IMAGES;
  const known = new Map<number, { found: Found; kind: EmbeddedImageKind; pages: number[] }>();
  const skipped = new Set<number>();
  let truncated = false;
  for (const [pageIndex, page] of doc.getPages().entries()) {
    if (options.shouldStop?.()) break;
    const found = new Map<number, Found>();
    try {
      collect(page.resources(), page.node.get('Contents'), found, new Set(), 0);
    } catch {
      continue;
    }
    for (const [number, item] of found) {
      const seen = known.get(number);
      if (seen) {
        seen.pages.push(pageIndex);
        continue;
      }
      if (skipped.has(number)) continue;
      const kind = classify(item.stream);
      if (kind === EmbeddedImageKind.Unsupported) skipped.add(number);
      else if (known.size >= max) truncated = true;
      else known.set(number, { found: item, kind, pages: [pageIndex] });
    }
  }
  const images = [...known.values()].map(({ found, kind, pages }): EmbeddedImage => {
    const dict = found.stream.dict;
    return {
      id: String(found.ref.objectNumber),
      ref: found.ref,
      width: dict.number('Width') ?? 0,
      height: dict.number('Height') ?? 0,
      kind,
      format: kind === EmbeddedImageKind.Jpeg ? 'jpeg' : 'png',
      storedBytes: found.stream.contents.length,
      pages,
      hasSoftMask: dict.lookup('SMask') instanceof PdfStream,
    };
  });
  return { images, skipped: skipped.size, truncated };
}

/** One picture object described as a listing would, for {@link extractEmbeddedImage}; null when it cannot be saved as a file. */
export function describeEmbeddedImage(doc: PdfDocument, ref: PdfRef): EmbeddedImage | null {
  const stream = doc.context.lookupMaybe(ref, PdfStream);
  if (stream?.dict.name('Subtype') !== 'Image') return null;
  const kind = classify(stream);
  if (kind === EmbeddedImageKind.Unsupported) return null;
  return {
    id: String(ref.objectNumber),
    ref,
    width: stream.dict.number('Width') ?? 0,
    height: stream.dict.number('Height') ?? 0,
    kind,
    format: kind === EmbeddedImageKind.Jpeg ? 'jpeg' : 'png',
    storedBytes: stream.contents.length,
    pages: [],
    hasSoftMask: stream.dict.lookup('SMask') instanceof PdfStream,
  };
}

/** Sample `index` of a row (`bits` wide), scaled to 0..max of its width (16-bit: the high byte). */
function sampleAt(row: Uint8Array, index: number, bits: number): number {
  if (bits === 8) return row[index] ?? 0;
  if (bits === 16) return row[index * 2] ?? 0;
  const bit = index * bits;
  const byte = row[bit >> 3] ?? 0;
  return (byte >> (8 - bits - (bit & 7))) & ((1 << bits) - 1);
}

function clampByte(unit: number): number {
  return Math.round(255 * Math.min(1, Math.max(0, unit)));
}

async function softMask(dict: PdfDict, width: number, height: number): Promise<Uint8Array | null> {
  const mask = dict.lookup('SMask');
  if (!(mask instanceof PdfStream)) return null;
  const maskWidth = mask.dict.number('Width') ?? 0;
  const maskHeight = mask.dict.number('Height') ?? 0;
  const bits = mask.dict.number('BitsPerComponent') ?? 8;
  if (!maskWidth || !maskHeight || maskWidth * maskHeight > MAX_PIXELS) return null;
  if (![1, 2, 4, 8, 16].includes(bits)) return null;
  const data = await decodeStreamAsync(mask);
  const stride = Math.ceil((maskWidth * bits) / 8);
  if (data.length < stride * maskHeight) return null;
  const max = (1 << Math.min(bits, 8)) - 1;
  const alpha = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const maskY = Math.min(maskHeight - 1, Math.floor((y * maskHeight) / height));
    const row = data.subarray(maskY * stride, (maskY + 1) * stride);
    for (let x = 0; x < width; x++) {
      const maskX = Math.min(maskWidth - 1, Math.floor((x * maskWidth) / width));
      alpha[y * width + x] = Math.round((sampleAt(row, maskX, bits) * 255) / max);
    }
  }
  return alpha;
}

function paletteColour(space: Extract<Space, { type: 'indexed' }>, index: number): number[] {
  const n = COMPONENTS[space.base];
  const entry = space.table.subarray(index * n, index * n + n);
  if (space.base === 'gray') return [entry[0] ?? 0, entry[0] ?? 0, entry[0] ?? 0];
  if (space.base === 'rgb') return [entry[0] ?? 0, entry[1] ?? 0, entry[2] ?? 0];
  return cmykColour(
    (entry[0] ?? 0) / 255,
    (entry[1] ?? 0) / 255,
    (entry[2] ?? 0) / 255,
    (entry[3] ?? 0) / 255
  );
}

function cmykColour(c: number, m: number, y: number, k: number): number[] {
  return [
    clampByte(1 - Math.min(1, c + k)),
    clampByte(1 - Math.min(1, m + k)),
    clampByte(1 - Math.min(1, y + k)),
  ];
}

async function samplesToPng(stream: PdfStream): Promise<ExtractedImageFile | null> {
  const dict = stream.dict;
  const width = dict.number('Width') ?? 0;
  const height = dict.number('Height') ?? 0;
  const bits = dict.number('BitsPerComponent') ?? 8;
  const space = readSpace(dict.get('ColorSpace'), dict.resolver);
  if (!space || !width || !height || width * height > MAX_PIXELS) return null;
  const components = space.type === 'indexed' ? 1 : COMPONENTS[space.type];
  const data = await decodeStreamAsync(stream);
  const stride = Math.ceil((width * components * bits) / 8);
  if (data.length < stride * height) return null;
  const decode = dict.lookupMaybe('Decode', PdfArray)?.asNumbers();
  const max = (1 << Math.min(bits, 8)) - 1;
  const alpha = await softMask(dict, width, height);
  const channels = space.type === 'gray' && !alpha ? 1 : alpha ? 4 : 3;
  const out = new Uint8Array(width * height * channels);
  const unit = (row: Uint8Array, x: number, c: number): number => {
    const low = decode?.[c * 2] ?? 0;
    const high = decode?.[c * 2 + 1] ?? 1;
    return low + (sampleAt(row, x * components + c, bits) / max) * (high - low);
  };
  for (let y = 0; y < height; y++) {
    const row = data.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * channels;
      let colour: number[];
      if (space.type === 'indexed') {
        const raw = sampleAt(row, x, bits);
        colour = paletteColour(
          space,
          decode ? Math.round(decode[0] + (raw / max) * (decode[1] - decode[0])) : raw
        );
      } else if (space.type === 'gray') {
        const level = clampByte(unit(row, x, 0));
        colour = [level, level, level];
      } else if (space.type === 'rgb') {
        colour = [
          clampByte(unit(row, x, 0)),
          clampByte(unit(row, x, 1)),
          clampByte(unit(row, x, 2)),
        ];
      } else {
        colour = cmykColour(unit(row, x, 0), unit(row, x, 1), unit(row, x, 2), unit(row, x, 3));
      }
      if (channels === 1) {
        out[at] = colour[0];
      } else {
        out[at] = colour[0];
        out[at + 1] = colour[1];
        out[at + 2] = colour[2];
        if (alpha) out[at + 3] = alpha[y * width + x];
      }
    }
  }
  return {
    bytes: await encodePng(width, height, out, channels),
    mime: 'image/png',
    extension: 'png',
    width,
    height,
  };
}

/** The picture as a file; null when it cannot be turned into one after all. */
export async function extractEmbeddedImage(
  doc: PdfDocument,
  image: EmbeddedImage
): Promise<ExtractedImageFile | null> {
  const stream = doc.context.lookupMaybe(image.ref, PdfStream);
  if (!stream) return null;
  if (image.kind === EmbeddedImageKind.Jpeg) {
    const bytes = await decodeStreamAsync(stream);
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    return {
      bytes,
      mime: 'image/jpeg',
      extension: 'jpg',
      width: image.width,
      height: image.height,
    };
  }
  return image.kind === EmbeddedImageKind.Samples ? samplesToPng(stream) : null;
}
