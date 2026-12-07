/**
 * Image samples for redaction: the layout of an image's decoded samples (components, bits,
 * Decode array), the sample value that paints black, and blanking the pixels a test selects.
 */
import { decodeStream } from '../filters/decode';
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfNumber,
  PdfStream,
  PdfString,
  type PdfObject,
  type PdfResolver,
} from '../objects';
import type { SampleLayout, SpaceInfo } from '../types/content-image-samples.types';
import { CONTENT_LIMITS } from '../constants/content-4.constants';

export type { SampleLayout } from '../types/content-image-samples.types';

const IMAGE_CODECS = new Set(['DCTDecode', 'JPXDecode', 'JBIG2Decode', 'CCITTFaxDecode']);

/** The image codec a stream still needs after the generic filters, or null when its samples can be decoded here. */
export function imageCodec(dict: PdfDict): string | null {
  const filter = dict.lookup('Filter');
  const names =
    filter instanceof PdfArray
      ? filter.asArray().map(f => dict.resolver.lookup(f))
      : filter
        ? [filter]
        : [];
  for (const name of names)
    if (name instanceof PdfName && IMAGE_CODECS.has(name.value)) return name.value;
  return null;
}

function luminance(rgb: number[]): number {
  return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
}

function spaceInfo(
  space: PdfObject | undefined,
  resolver: PdfResolver,
  depth = 0
): SpaceInfo | null {
  const value = resolver.lookup(space);
  if (depth > 4) return null;
  if (value instanceof PdfName) {
    switch (value.value) {
      case 'DeviceGray':
      case 'CalGray':
      case 'G':
        return { components: 1, black: [0] };
      case 'DeviceRGB':
      case 'CalRGB':
      case 'RGB':
        return { components: 3, black: [0, 0, 0] };
      case 'DeviceCMYK':
      case 'CMYK':
        return { components: 4, black: [0, 0, 0, 1] };
      default:
        return null;
    }
  }
  if (!(value instanceof PdfArray) || value.size() === 0) return null;
  const family = resolver.lookup(value.get(0));
  const familyName = family instanceof PdfName ? family.value : '';
  switch (familyName) {
    case 'CalGray':
      return { components: 1, black: [0] };
    case 'CalRGB':
      return { components: 3, black: [0, 0, 0] };
    case 'Lab':
      return { components: 3, black: [0, 0.5, 0.5] };
    case 'ICCBased': {
      const stream = resolver.lookup(value.get(1));
      const count = stream instanceof PdfStream ? (stream.dict.number('N') ?? 3) : 3;
      return count === 1
        ? { components: 1, black: [0] }
        : count === 4
          ? { components: 4, black: [0, 0, 0, 1] }
          : { components: 3, black: [0, 0, 0] };
    }
    case 'Separation':
      return { components: 1, black: [1] };
    case 'DeviceN': {
      const names = resolver.lookup(value.get(1));
      const count = names instanceof PdfArray ? names.size() : 0;
      if (count < 1 || count > 32) return null;
      return { components: count, black: new Array(count).fill(1) };
    }
    case 'Indexed':
    case 'I': {
      const base = spaceInfo(value.get(1), resolver, depth + 1);
      const hival = Math.max(
        0,
        Math.min(
          255,
          Math.trunc((resolver.lookup(value.get(2)) as PdfNumber | undefined)?.value ?? 0)
        )
      );
      const lookupObject = resolver.lookup(value.get(3));
      const table =
        lookupObject instanceof PdfStream
          ? decodeStream(lookupObject)
          : lookupObject instanceof PdfString || lookupObject instanceof PdfHexString
            ? lookupObject.bytes
            : null;
      let best = 0;
      if (base && table) {
        let bestScore = Infinity;
        for (let i = 0; i <= hival; i++) {
          const entry = Array.from(
            table.subarray(i * base.components, (i + 1) * base.components),
            v => v / 255
          );
          if (entry.length < base.components) break;
          const rgb =
            base.components === 1
              ? [entry[0], entry[0], entry[0]]
              : base.components === 4
                ? [
                    1 - Math.min(1, entry[0] + entry[3]),
                    1 - Math.min(1, entry[1] + entry[3]),
                    1 - Math.min(1, entry[2] + entry[3]),
                  ]
                : entry;
          const score = luminance(rgb);
          if (score < bestScore) {
            bestScore = score;
            best = i;
          }
        }
      }
      return {
        components: 1,
        black: [hival ? best / ((1 << 8) - 1) : 0],
        indexed: best,
      } as SpaceInfo & { indexed: number };
    }
    default:
      return null;
  }
}

/**
 * The sample layout of an image (dictionary keys spelled out); null when its colour space is not
 * understood. `colorSpaces` resolves a named colour space resource.
 */
export function sampleLayout(dict: PdfDict, colorSpaces?: PdfDict): SampleLayout | null {
  const resolver = dict.resolver;
  const width = dict.number('Width') ?? 0;
  const height = dict.number('Height') ?? 0;
  if (!(width > 0 && height > 0) || width * height > CONTENT_LIMITS.maxImagePixels) return null;
  const mask = dict.lookup('ImageMask');
  const decode = dict.lookupMaybe('Decode', PdfArray)?.asNumbers();
  if (mask instanceof PdfBool && mask.value) {
    const inverted = decode && decode[0] === 1;
    return { width, height, bpc: 1, components: 1, blank: [inverted ? 0 : 1] };
  }
  const bpc = dict.number('BitsPerComponent') ?? 8;
  if (![1, 2, 4, 8, 16].includes(bpc)) return null;
  let space = dict.get('ColorSpace');
  const resolved = resolver.lookup(space);
  if (
    resolved instanceof PdfName &&
    colorSpaces?.has(resolved.value) &&
    !['DeviceGray', 'DeviceRGB', 'DeviceCMYK', 'G', 'RGB', 'CMYK'].includes(resolved.value)
  ) {
    space = colorSpaces.get(resolved.value);
  }
  const info = spaceInfo(space, colorSpaces?.resolver ?? resolver) as
    | (SpaceInfo & { indexed?: number })
    | null;
  if (!info) return null;
  const max = (1 << bpc) - 1;
  let blank: number[];
  if (info.indexed !== undefined) blank = [Math.min(max, info.indexed)];
  else {
    blank = info.black.map((v, i) => {
      const dmin = decode?.[i * 2] ?? 0;
      const dmax = decode?.[i * 2 + 1] ?? 1;
      const t = dmax === dmin ? 0 : (v - dmin) / (dmax - dmin);
      return Math.round(Math.max(0, Math.min(1, t)) * max);
    });
  }
  return { width, height, bpc, components: info.components, blank };
}

export function rowStride(layout: SampleLayout): number {
  return Math.ceil((layout.width * layout.components * layout.bpc) / 8);
}

function setSample(
  data: Uint8Array,
  rowStart: number,
  index: number,
  bpc: number,
  value: number
): void {
  if (bpc === 8) {
    data[rowStart + index] = value;
    return;
  }
  if (bpc === 16) {
    data[rowStart + index * 2] = value >> 8;
    data[rowStart + index * 2 + 1] = value & 0xff;
    return;
  }
  const bit = index * bpc;
  const byte = rowStart + (bit >> 3);
  const shift = 8 - bpc - (bit & 7);
  const maskBits = ((1 << bpc) - 1) << shift;
  data[byte] = (data[byte] & ~maskBits) | ((value << shift) & maskBits);
}

/**
 * Sets every pixel `covered(column, row)` selects to the layout's blank value, in place.
 * Returns how many pixels changed; throws when the samples are shorter than the layout says.
 */
export function blankPixels(
  data: Uint8Array,
  layout: SampleLayout,
  covered: (column: number, row: number) => boolean
): number {
  const stride = rowStride(layout);
  if (data.length < stride * layout.height)
    throw new Error('Image data is shorter than its dimensions');
  let count = 0;
  for (let row = 0; row < layout.height; row++) {
    const rowStart = row * stride;
    for (let column = 0; column < layout.width; column++) {
      if (!covered(column, row)) continue;
      for (let c = 0; c < layout.components; c++)
        setSample(data, rowStart, column * layout.components + c, layout.bpc, layout.blank[c]);
      count++;
    }
  }
  return count;
}

/** Reads one pixel's raw samples (for tests). */
export function readPixel(
  data: Uint8Array,
  layout: SampleLayout,
  column: number,
  row: number
): number[] {
  const stride = rowStride(layout);
  const out: number[] = [];
  for (let c = 0; c < layout.components; c++) {
    const index = column * layout.components + c;
    if (layout.bpc === 8) out.push(data[row * stride + index]);
    else if (layout.bpc === 16)
      out.push((data[row * stride + index * 2] << 8) | data[row * stride + index * 2 + 1]);
    else {
      const bit = index * layout.bpc;
      out.push(
        (data[row * stride + (bit >> 3)] >> (8 - layout.bpc - (bit & 7))) & ((1 << layout.bpc) - 1)
      );
    }
  }
  return out;
}

export function hexEncode(data: Uint8Array): Uint8Array {
  const digits = '0123456789ABCDEF';
  const out = new Uint8Array(data.length * 2 + Math.floor(data.length / 32) + 1);
  let at = 0;
  data.forEach((byte, i) => {
    out[at++] = digits.charCodeAt(byte >> 4);
    out[at++] = digits.charCodeAt(byte & 15);
    if (i % 32 === 31) out[at++] = 0x0a;
  });
  out[at++] = 0x3e;
  return out.subarray(0, at);
}
