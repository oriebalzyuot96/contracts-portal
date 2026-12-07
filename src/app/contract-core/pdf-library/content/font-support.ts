/**
 * What font decoding needs besides the font itself: standard-font aliases, CMaps (embedded,
 * predefined, or approximated from a predefined name's byte structure) and text recovered from an
 * embedded TrueType program when a composite font has no ToUnicode map.
 */
import { decodeStream } from '../filters/decode';
import { isStandardFontName } from '../fonts/standard-fonts';
import { StandardFontName } from '../enums/fonts-standard-font-name.enum';
import { parseFont } from '../fonts/truetype';
import {
  PdfDict,
  PdfName,
  PdfNumber,
  PdfStream,
  type PdfObject,
  type PdfResolver,
} from '../objects';
import { CMap } from './cmap';
import { SUBSET_PREFIX } from '../constants/content.constants';
export function num(object: PdfObject | undefined, fallback: number): number {
  return object instanceof PdfNumber && Number.isFinite(object.value) ? object.value : fallback;
}

/** The standard font a font name stands for (Arial is Helvetica, Times New Roman is Times), or null. */
export function standardFontFor(baseFont: string): StandardFontName | null {
  const name = baseFont.replace(SUBSET_PREFIX, '');
  if (isStandardFontName(name)) return name;
  const bold = /bold|black|heavy|semibold|demi/i.test(name);
  const italic = /italic|oblique|it$/i.test(name);
  const pick = (
    regular: StandardFontName,
    b: StandardFontName,
    i: StandardFontName,
    bi: StandardFontName
  ) => (bold && italic ? bi : bold ? b : italic ? i : regular);
  if (/symbol/i.test(name)) return StandardFontName.Symbol;
  if (/dingbat|zapf/i.test(name)) return StandardFontName.ZapfDingbats;
  if (/courier|mono/i.test(name)) {
    return pick(
      StandardFontName.Courier,
      StandardFontName.CourierBold,
      StandardFontName.CourierOblique,
      StandardFontName.CourierBoldOblique
    );
  }
  if (/times|serif|georgia|cambria|garamond/i.test(name) && !/sans/i.test(name)) {
    return pick(
      StandardFontName.TimesRoman,
      StandardFontName.TimesRomanBold,
      StandardFontName.TimesRomanItalic,
      StandardFontName.TimesRomanBoldItalic
    );
  }
  if (/helvetica|arial|sans|calibri|verdana|tahoma|segoe/i.test(name)) {
    return pick(
      StandardFontName.Helvetica,
      StandardFontName.HelveticaBold,
      StandardFontName.HelveticaOblique,
      StandardFontName.HelveticaBoldOblique
    );
  }
  return null;
}

/**
 * A predefined CJK CMap this engine does not carry, approximated by its byte structure so codes
 * split correctly (Shift-JIS, EUC, Big5, UHC, UCS-2). CIDs are taken as the codes, so widths and
 * text are unreliable: such fonts are flagged approximate.
 */
export function approximatePredefined(name: string): CMap | null {
  const map = CMap.identity(/-V$/.test(name));
  map.name = name;
  map.codespaces.forEach(list => (list.length = 0));
  const one = (lo: number, hi: number) => map.codespaces[0].push({ low: lo, high: hi });
  const two = (lo: number, hi: number) => map.codespaces[1].push({ low: lo, high: hi });
  if (/RKSJ/.test(name)) {
    one(0x00, 0x80);
    one(0xa0, 0xdf);
    two(0x8140, 0x9ffc);
    two(0xe040, 0xfcfc);
  } else if (/EUC|GB-|GBpc|GBK|GBT/.test(name)) {
    one(0x00, 0x80);
    two(0x8140, 0xfefe);
  } else if (/B5|HKscs|ETen|CNS/.test(name)) {
    one(0x00, 0x80);
    two(0xa140, 0xfefe);
  } else if (/KSC|UHC/.test(name)) {
    one(0x00, 0x80);
    two(0x8141, 0xfefe);
  } else if (/UCS2|UTF16|-H$|-V$/.test(name)) {
    two(0x0000, 0xffff);
  } else {
    return null;
  }
  return map;
}

/** A font's CMap; `approximate` is set when it had to be guessed from a predefined name. */
export function readCMap(
  object: PdfObject | undefined,
  resolver: PdfResolver,
  warnings: string[]
): { map: CMap; approximate: boolean } | null {
  const value = resolver.lookup(object);
  if (value instanceof PdfName) {
    const known = CMap.predefined(value.value);
    if (known) return { map: known, approximate: false };
    const guessed = approximatePredefined(value.value);
    if (guessed) {
      warnings.push(
        `CMap ${value.value} is not built in; codes are split by its byte structure and positions are approximate`
      );
      return { map: guessed, approximate: true };
    }
    return null;
  }
  if (value instanceof PdfStream) {
    try {
      const map = CMap.parse(decodeStream(value));
      let approximate = false;
      if (!map.parent) {
        const use = resolver.lookup(value.dict.get('UseCMap'));
        if (use instanceof PdfName) {
          map.parent = CMap.predefined(use.value) ?? approximatePredefined(use.value);
          approximate = !CMap.predefined(use.value);
        } else if (use instanceof PdfStream && use !== value)
          map.parent = CMap.parse(decodeStream(use));
      }
      warnings.push(...map.warnings);
      return { map, approximate };
    } catch (error) {
      warnings.push(`Unreadable CMap: ${(error as Error).message}`);
    }
  }
  return null;
}

/**
 * Text for the CIDs of a CIDFontType2 whose program is embedded: CID to glyph through
 * /CIDToGIDMap, glyph to code point through the font's own cmap read backwards. Null when there is
 * no usable program.
 */
export function embeddedCidText(
  cidFont: PdfDict,
  warnings: string[]
): ((cid: number) => string | undefined) | null {
  const descriptor = cidFont.lookupMaybe('FontDescriptor', PdfDict);
  const file = descriptor?.lookupMaybe('FontFile2', PdfStream);
  if (!file) return null;
  let reverse: Map<number, number>;
  try {
    const font = parseFont(decodeStream(file));
    reverse = new Map<number, number>();
    for (let cp = 0x20; cp <= 0xffff; cp++) {
      if (cp >= 0xd800 && cp <= 0xdfff) continue;
      const gid = font.glyphForCodePoint(cp);
      if (gid > 0 && !reverse.has(gid)) reverse.set(gid, cp);
    }
  } catch (error) {
    warnings.push(`Embedded font program unreadable: ${(error as Error).message}`);
    return null;
  }
  if (!reverse.size) return null;
  const map = cidFont.lookup('CIDToGIDMap');
  const table = map instanceof PdfStream ? decodeStream(map) : null;
  warnings.push('No ToUnicode map; text recovered from the embedded font program');
  return cid => {
    const gid = table
      ? cid * 2 + 1 < table.length
        ? (table[cid * 2] << 8) | table[cid * 2 + 1]
        : 0
      : cid;
    const cp = reverse.get(gid);
    return cp === undefined ? undefined : String.fromCodePoint(cp);
  };
}
