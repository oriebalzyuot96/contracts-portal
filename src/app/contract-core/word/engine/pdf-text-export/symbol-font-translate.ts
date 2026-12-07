/**
 * Picture fonts (Wingdings, Symbol, Webdings) store glyphs at private or legacy code points. Bundled
 * OFL faces cannot draw those bytes, which used to force whole pages to rasterize. This maps contract
 * symbols to Unicode (or vector-drawn marks) before export.
 */
import { fontClassOf, primaryFamily } from './font-map';
import { FontClass } from './pdf-text-export.enum';

/** Wingdings private-use glyphs Word puts in list labels and check-box runs (U+F020–F0FF). */
export const WINGDINGS_PUA: Record<number, string> = {
  0xf020: ' ',
  0xf021: '✎',
  0xf022: '✂',
  0xf023: '✌',
  0xf024: '✔',
  0xf025: '✗',
  0xf026: '✘',
  0xf027: '☺',
  0xf028: '☻',
  0xf029: '●',
  0xf02a: '■',
  0xf02b: '□',
  0xf02c: '○',
  0xf02d: '◦',
  0xf06a: '●',
  0xf06b: '○',
  0xf06c: '■',
  0xf06d: '□',
  0xf06e: '❑',
  0xf06f: '□',
  0xf075: '◆',
  0xf076: '❖',
  0xf0e1: '✉',
  0xf0e2: '✆',
  0xf0a3: '›',
  0xf0a4: '‹',
  0xf0a7: '▪',
  0xf0a8: '◦',
  0xf0b7: '•',
  0xf0d8: '➢',
  0xf0e0: '➔',
  0xf0e7: '☑',
  0xf0e8: '☒',
  0xf0f0: '►',
  0xf0f1: '◄',
  0xf0f2: '▼',
  0xf0f3: '▲',
  0xf0f4: '→',
  0xf0f5: '←',
  0xf0f6: '↑',
  0xf0f7: '↓',
  0xf0fb: '✗',
  0xf0fc: '✓',
  0xf0fd: '✗',
  0xf0fe: '■',
};

/** Legacy Wingdings bytes (w:sym F0xx → char &lt; 256, or Lucida/Wingdings runs). */
const WINGDINGS_BYTE: Record<number, string> = {
  0x6c: '✓',
  0x6e: '✗',
  0x71: '□',
  0x72: '☑',
  0x73: '☒',
  0xa8: '■',
  0xfc: '✓',
  0xfd: '✗',
  0xfe: '■',
  0xff: '■',
};

const WEBDINGS_PUA: Record<number, string> = {
  0xf0fc: '✓',
  0xf0fd: '✗',
  0xf0fe: '■',
  0xf0b7: '•',
};

/** Greek/math bytes in the Symbol font (subset for contracts). */
const SYMBOL_BYTE: Record<number, string> = {
  0xb1: '±',
  0xb2: '²',
  0xb3: '³',
  0xb4: '´',
  0xd7: '×',
  0xf7: '÷',
  0xb5: 'µ',
  0xb6: '¶',
  0xa7: '§',
  0xa9: '©',
  0xae: '®',
  0xaa: 'ª',
  0xba: 'º',
  0x22: '°',
};

const PUA_LO = 0xf020;
const PUA_HI = 0xf0ff;

function tableFor(family: string): Record<number, string> | null {
  const name = family.trim().toLowerCase();
  if (name === 'wingdings' || name === 'marlett') {
    return { ...WINGDINGS_BYTE, ...WINGDINGS_PUA };
  }
  if (name === 'wingdings 2' || name === 'wingdings 3') return { ...WINGDINGS_PUA };
  if (name === 'webdings') return { ...WEBDINGS_PUA, ...WINGDINGS_PUA };
  if (name === 'symbol' || name === 'mt extra') return SYMBOL_BYTE;
  return null;
}

const mapChar = (table: Record<number, string>, code: number): string | null =>
  table[code] ?? null;

/** Whether the document font is a picture font that should be normalized before PDF export. */
export function isSymbolFontFamily(family: string): boolean {
  return fontClassOf(family) === FontClass.Symbol;
}

/**
 * Replaces picture-font code points with Unicode equivalents. Unknown codes are left unchanged so
 * the export report can still fall back to the API path.
 */
export function translateSymbolFontText(family: string, text: string): string {
  if (!isSymbolFontFamily(family)) return text;
  const table = tableFor(primaryFamily(family));
  if (!table) return text;
  return Array.from(text)
    .map(c => {
      const cp = c.codePointAt(0)!;
      if (cp >= PUA_LO && cp <= PUA_HI) return mapChar(table, cp) ?? c;
      if (cp < 0x100) return mapChar(table, cp) ?? c;
      return c;
    })
    .join('');
}

/** Code points still unknown for export (for `/convert` and preflight hints). */
export function unmappedSymbolCodePoints(family: string, text: string): string[] {
  if (!text.trim() || !isSymbolFontFamily(family)) return [];
  const table = tableFor(primaryFamily(family));
  if (!table) return Array.from(text);
  const out: string[] = [];
  for (const c of Array.from(text)) {
    const cp = c.codePointAt(0)!;
    if (cp >= PUA_LO && cp <= PUA_HI) {
      if (mapChar(table, cp) === null) out.push(`U+${cp.toString(16).toUpperCase().padStart(4, '0')}`);
    } else if (cp < 0x100) {
      if (mapChar(table, cp) === null) out.push(`U+${cp.toString(16).toUpperCase().padStart(4, '0')}`);
    }
  }
  return out;
}

/** True when every character has a known Unicode (or vector) mapping for export. */
export function symbolFontFullyMapped(family: string, text: string): boolean {
  if (!text.trim() || !isSymbolFontFamily(family)) return false;
  const table = tableFor(primaryFamily(family));
  if (!table) return false;
  return Array.from(text).every(c => {
    const cp = c.codePointAt(0)!;
    if (cp >= PUA_LO && cp <= PUA_HI) return mapChar(table, cp) !== null;
    if (cp < 0x100) return mapChar(table, cp) !== null;
    return false;
  });
}

/** Sans family used after translation so metric twins measure the same widths as the PDF draw. */
export const SYMBOL_EXPORT_FAMILY = 'Calibri';