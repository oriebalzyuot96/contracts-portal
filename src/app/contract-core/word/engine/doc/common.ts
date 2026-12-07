import { Bytes } from './bytes';

/** The 17 colours of the Ico index ([MS-DOC] 2.9.119); 0 is automatic. */
const ICO = ['auto', '000000', '0000FF', '00FFFF', '00FF00', 'FF00FF', 'FF0000', 'FFFF00', 'FFFFFF', '000080', '008080', '008000', '800080', '800000', '808000', '808080', 'C0C0C0'];
const HIGHLIGHT = ['none', 'black', 'blue', 'cyan', 'green', 'magenta', 'red', 'yellow', 'white', 'darkBlue', 'darkCyan', 'darkGreen', 'darkMagenta', 'darkRed', 'darkYellow', 'darkGray', 'lightGray'];

export const icoColor = (ico: number) => ICO[ico] ?? 'auto';
export const highlightName = (ico: number) => HIGHLIGHT[ico] ?? 'none';

/** A COLORREF ([MS-DOC] 2.9.43): red, green, blue and an automatic flag. */
export function colorRef(b: Bytes, o: number): string {
  if (b.u8(o + 3) === 0xff) return 'auto';
  const hex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return hex(b.u8(o)) + hex(b.u8(o + 1)) + hex(b.u8(o + 2));
}

/** A border in the units of w:top and its siblings. */
export interface Border {
  val: string;
  sz: number;
  space: number;
  color: string;
  shadow: boolean;
}

const BORDER_TYPES: Record<number, string> = {
  0: 'nil', 1: 'single', 2: 'thick', 3: 'double', 5: 'single', 6: 'dotted', 7: 'dashed', 8: 'dotDash', 9: 'dotDotDash',
  10: 'triple', 11: 'thinThickSmallGap', 12: 'thickThinSmallGap', 13: 'thinThickThinSmallGap', 14: 'thinThickMediumGap',
  15: 'thickThinMediumGap', 16: 'thinThickThinMediumGap', 17: 'thinThickLargeGap', 18: 'thickThinLargeGap',
  19: 'thinThickThinLargeGap', 20: 'wave', 21: 'doubleWave', 22: 'dashSmallGap', 23: 'dashDotStroked',
  24: 'threeDEmboss', 25: 'threeDEngrave', 26: 'outset', 27: 'inset', 255: 'nil',
};

/** Brc80 ([MS-DOC] 2.9.17): four bytes. */
export function brc80(b: Bytes, o: number): Border | null {
  // All ones is nil and all zeros is unset; either way the cell or paragraph takes no border of its own.
  if (b.u32(o) === 0xffffffff || b.u32(o) === 0) return null;
  const type = b.u8(o + 1);
  return {
    val: BORDER_TYPES[type] ?? 'single',
    sz: b.u8(o),
    color: icoColor(b.u8(o + 2)),
    space: b.u8(o + 3) & 0x1f,
    shadow: !!(b.u8(o + 3) & 0x20),
  };
}

/** Brc ([MS-DOC] 2.9.16): a COLORREF, width, type and spacing in eight bytes. */
export function brc(b: Bytes, o: number): Border | null {
  if (b.u32(o + 4) === 0xffffffff) return null;
  const type = b.u8(o + 5);
  return {
    val: BORDER_TYPES[type] ?? 'single',
    sz: b.u8(o + 4),
    color: colorRef(b, o),
    space: b.u8(o + 6) & 0x1f,
    shadow: !!(b.u8(o + 6) & 0x20),
  };
}

export function borderXml(name: string, br: Border | null | undefined): string {
  if (!br) return '';
  if (br.val === 'nil') return `<w:${name} w:val="nil"/>`;
  return `<w:${name} w:val="${br.val}" w:sz="${br.sz}" w:space="${br.space}" w:color="${br.color}"${br.shadow ? ' w:shadow="1"' : ''}/>`;
}

/** Cell or paragraph shading. */
export interface Shading {
  val: string;
  color: string;
  fill: string;
}

const PATTERNS = ['clear', 'solid', 'pct5', 'pct10', 'pct20', 'pct25', 'pct30', 'pct40', 'pct50', 'pct60', 'pct70', 'pct75', 'pct80', 'pct90', 'horzStripe', 'vertStripe', 'reverseDiagStripe', 'diagStripe', 'horzCross', 'diagCross', 'thinHorzStripe', 'thinVertStripe', 'thinReverseDiagStripe', 'thinDiagStripe', 'thinHorzCross', 'thinDiagCross'];

function shading(fore: string, back: string, ipat: number): Shading | null {
  if (ipat === 0xffff || ipat === 0x3f) return null;
  // A solid pattern shows the foreground colour; it is written as a fill so every reader shows it.
  if (ipat === 1) return { val: 'clear', color: 'auto', fill: fore === 'auto' ? '000000' : fore };
  if (ipat === 0 && back === 'auto') return null;
  return { val: PATTERNS[ipat] ?? 'clear', color: fore, fill: back };
}

/** Shd80 ([MS-DOC] 2.9.245): two bytes of colour indexes and a pattern. */
export function shd80(b: Bytes, o: number): Shading | null {
  const v = b.u16(o);
  if (v === 0xffff) return null;
  return shading(icoColor(v & 0x1f), icoColor((v >> 5) & 0x1f), v >> 10);
}

/** Shd ([MS-DOC] 2.9.244): foreground and background COLORREFs and a pattern. */
export function shd(b: Bytes, o: number): Shading | null {
  return shading(colorRef(b, o), colorRef(b, o + 4), b.u16(o + 8));
}

export function shdXml(s: Shading | null | undefined): string {
  return s ? `<w:shd w:val="${s.val}" w:color="${s.color}" w:fill="${s.fill}"/>` : '';
}

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Removes characters XML 1.0 cannot carry. */
export function xmlSafe(s: string): string {
  return esc(s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, ''));
}

const LANGS: Record<number, string> = {
  0x0401: 'ar-SA', 0x0801: 'ar-IQ', 0x0c01: 'ar-EG', 0x1001: 'ar-LY', 0x1401: 'ar-DZ', 0x1801: 'ar-MA', 0x1c01: 'ar-TN',
  0x2001: 'ar-OM', 0x2401: 'ar-YE', 0x2801: 'ar-SY', 0x2c01: 'ar-JO', 0x3001: 'ar-LB', 0x3401: 'ar-KW', 0x3801: 'ar-AE',
  0x3c01: 'ar-BH', 0x4001: 'ar-QA', 0x0409: 'en-US', 0x0809: 'en-GB', 0x0c09: 'en-AU', 0x1009: 'en-CA', 0x0407: 'de-DE',
  0x040c: 'fr-FR', 0x0410: 'it-IT', 0x0c0a: 'es-ES', 0x040a: 'es-ES', 0x0413: 'nl-NL', 0x0416: 'pt-BR', 0x0816: 'pt-PT',
  0x0419: 'ru-RU', 0x041f: 'tr-TR', 0x0429: 'fa-IR', 0x0420: 'ur-PK', 0x040d: 'he-IL', 0x0411: 'ja-JP', 0x0804: 'zh-CN',
  0x0404: 'zh-TW', 0x0412: 'ko-KR', 0x0415: 'pl-PL', 0x0405: 'cs-CZ', 0x040e: 'hu-HU', 0x0408: 'el-GR', 0x041d: 'sv-SE',
  0x0406: 'da-DK', 0x0414: 'nb-NO', 0x040b: 'fi-FI', 0x0421: 'id-ID', 0x041e: 'th-TH', 0x042a: 'vi-VN', 0x0439: 'hi-IN',
};

/** A language id as a BCP 47 tag, or null when it is unknown or means no proofing. */
export const langTag = (lid: number) => LANGS[lid] ?? null;
