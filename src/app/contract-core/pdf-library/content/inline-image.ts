/** Inline images: abbreviations spelled out, the byte length of unfiltered data, and telling data from content. */
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNumber,
  type PdfObject,
  type PdfResolver,
} from '../objects';
import { isDigit } from './syntax';
import { CLASS, WS } from '../constants/content-5.constants';
import { DIRECT } from '../constants/content-3.constants';
const INLINE_ABBREVIATIONS: Readonly<Record<string, string>> = {
  BPC: 'BitsPerComponent',
  CS: 'ColorSpace',
  D: 'Decode',
  DP: 'DecodeParms',
  F: 'Filter',
  H: 'Height',
  W: 'Width',
  IM: 'ImageMask',
  I: 'Interpolate',
  L: 'Length',
};

const FILTER_ABBREVIATIONS: Readonly<Record<string, string>> = {
  AHx: 'ASCIIHexDecode',
  A85: 'ASCII85Decode',
  LZW: 'LZWDecode',
  Fl: 'FlateDecode',
  RL: 'RunLengthDecode',
  CCF: 'CCITTFaxDecode',
  DCT: 'DCTDecode',
};

const COLOR_SPACE_ABBREVIATIONS: Readonly<Record<string, string>> = {
  G: 'DeviceGray',
  RGB: 'DeviceRGB',
  CMYK: 'DeviceCMYK',
  I: 'Indexed',
};

/** The inline image dictionary as an image XObject dictionary: keys, filters and colour spaces spelled out. */
export function expandInlineDict(dict: PdfDict, resolver: PdfResolver = DIRECT): PdfDict {
  const out = new PdfDict(resolver);
  const expandName = (value: PdfObject, table: Readonly<Record<string, string>>): PdfObject =>
    value instanceof PdfName && table[value.value] ? PdfName.of(table[value.value]) : value;
  for (const [key, value] of dict.rawEntries()) {
    const full = INLINE_ABBREVIATIONS[key] ?? key;
    let expanded = value;
    if (full === 'Filter') {
      expanded =
        value instanceof PdfArray
          ? new PdfArray(
              resolver,
              value.asArray().map(item => expandName(item, FILTER_ABBREVIATIONS))
            )
          : expandName(value, FILTER_ABBREVIATIONS);
    } else if (full === 'ColorSpace') {
      if (value instanceof PdfArray) {
        const items = value.asArray();
        if (items.length) items[0] = expandName(items[0], COLOR_SPACE_ABBREVIATIONS);
        expanded = new PdfArray(resolver, items);
      } else {
        expanded = expandName(value, COLOR_SPACE_ABBREVIATIONS);
      }
    }
    out.set(full, expanded);
  }
  return out;
}

/** Bytes of an unfiltered inline image, or null when its colour space is a named resource. */
export function inlineRawLength(dict: PdfDict): number | null {
  const width = dict.get('Width');
  const height = dict.get('Height');
  if (!(width instanceof PdfNumber) || !(height instanceof PdfNumber)) return null;
  if (
    !(
      width.value > 0 &&
      height.value > 0 &&
      Number.isInteger(width.value) &&
      Number.isInteger(height.value)
    )
  )
    return null;
  const mask = dict.get('ImageMask');
  const isMask = mask instanceof PdfBool && mask.value;
  const bpcEntry = dict.get('BitsPerComponent');
  const bpc = isMask ? 1 : bpcEntry instanceof PdfNumber ? bpcEntry.value : 8;
  if (![1, 2, 4, 8, 16].includes(bpc)) return null;
  let components = 1;
  if (!isMask) {
    const cs = dict.get('ColorSpace');
    const name =
      cs instanceof PdfName
        ? cs.value
        : cs instanceof PdfArray && cs.get(0) instanceof PdfName
          ? (cs.get(0) as PdfName).value
          : '';
    if (name === 'DeviceRGB' || name === 'CalRGB' || name === 'Lab') components = 3;
    else if (name === 'DeviceCMYK') components = 4;
    else if (name === 'DeviceGray' || name === 'CalGray' || name === 'Indexed') components = 1;
    else return null;
  }
  return Math.ceil((width.value * bpc * components) / 8) * height.value;
}

const KNOWN_OPERATORS = new Set(
  'b B b* B* BDC BI BMC BT BX c cm CS cs d d0 d1 Do DP EI EMC ET EX f F f* G g gs h i ID j J K k l m M MP n q Q re RG rg ri s S SC sc SCN scn sh T* Tc Td TD Tf Tj TJ TL Tm Tr Ts Tw Tz v w W W* y \' "'.split(
    ' '
  )
);

/** Whether the bytes after a candidate `EI` read as content operators rather than binary samples. */
export function looksLikeContent(bytes: Uint8Array, from: number): boolean {
  const end = Math.min(bytes.length, from + 96);
  let words = 0;
  let i = from;
  while (i < end) {
    const c = bytes[i];
    if (c < 0x20 && CLASS[c] !== WS) return false;
    if (c > 0x7e) return false;
    if (CLASS[c] === 0 && !isDigit(c) && c !== 0x2d && c !== 0x2e && c !== 0x2b) {
      let word = '';
      while (i < end && CLASS[bytes[i]] === 0) word += String.fromCharCode(bytes[i++]);
      if (
        i < end &&
        !KNOWN_OPERATORS.has(word) &&
        word !== 'true' &&
        word !== 'false' &&
        word !== 'null'
      )
        return false;
      words++;
      if (words >= 2) return true;
      continue;
    }
    i++;
  }
  return true;
}
