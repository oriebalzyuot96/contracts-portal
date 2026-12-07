/**
 * Simple-font encodings as character code to Unicode tables (Standard, WinAnsi, MacRoman and the
 * built-in encodings of Symbol and ZapfDingbats), and glyph names to Unicode for `/Differences`
 * (the Adobe Glyph List names a Latin text font uses, `uniXXXX`, `uXXXX[XX]` and ligatures `a_b`).
 */
import type { CodeTable } from '../types/content-encodings.types';
import { encodingFor, winAnsiEncoding } from '../fonts/standard-fonts';
import { StandardFontName } from '../enums/fonts-standard-font-name.enum';

function ascii(overrides: Record<number, number> = {}): (number | undefined)[] {
  const table: (number | undefined)[] = new Array(256).fill(undefined);
  for (let c = 0x20; c <= 0x7e; c++) table[c] = c;
  for (const [code, unicode] of Object.entries(overrides)) table[Number(code)] = unicode;
  return table;
}

function fromPairs(table: (number | undefined)[], pairs: string): (number | undefined)[] {
  for (const pair of pairs.trim().split(/\s+/)) {
    const [code, unicode] = pair.split(':');
    table[parseInt(code, 16)] = parseInt(unicode, 16);
  }
  return table;
}

export type { CodeTable } from '../types/content-encodings.types';

let standard: CodeTable | null = null;
let macRoman: CodeTable | null = null;
let winAnsi: CodeTable | null = null;
const symbolic = new Map<StandardFontName, CodeTable>();

export function standardEncoding(): CodeTable {
  return (standard ??= fromPairs(
    ascii({ 0x27: 0x2019, 0x60: 0x2018 }),
    `a1:a1 a2:a2 a3:a3 a4:2044 a5:a5 a6:192 a7:a7 a8:a4 a9:27 aa:201c ab:ab ac:2039 ad:203a ae:fb01 af:fb02
     b1:2013 b2:2020 b3:2021 b4:b7 b6:b6 b7:2022 b8:201a b9:201e ba:201d bb:bb bc:2026 bd:2030 bf:bf
     c1:60 c2:b4 c3:2c6 c4:2dc c5:af c6:2d8 c7:2d9 c8:a8 ca:2da cb:b8 cd:2dd ce:2db cf:2c7 d0:2014
     e1:c6 e3:aa e8:141 e9:d8 ea:152 eb:ba f1:e6 f5:131 f8:142 f9:f8 fa:153 fb:df`
  ));
}

export function macRomanEncoding(): CodeTable {
  return (macRoman ??= fromPairs(
    ascii(),
    `80:c4 81:c5 82:c7 83:c9 84:d1 85:d6 86:dc 87:e1 88:e0 89:e2 8a:e4 8b:e3 8c:e5 8d:e7 8e:e9 8f:e8
     90:ea 91:eb 92:ed 93:ec 94:ee 95:ef 96:f1 97:f3 98:f2 99:f4 9a:f6 9b:f5 9c:fa 9d:f9 9e:fb 9f:fc
     a0:2020 a1:b0 a2:a2 a3:a3 a4:a7 a5:2022 a6:b6 a7:df a8:ae a9:a9 aa:2122 ab:b4 ac:a8 ad:2260 ae:c6 af:d8
     b0:221e b1:b1 b2:2264 b3:2265 b4:a5 b5:b5 b6:2202 b7:2211 b8:220f b9:3c0 ba:222b bb:aa bc:ba bd:3a9 be:e6 bf:f8
     c0:bf c1:a1 c2:ac c3:221a c4:192 c5:2248 c6:2206 c7:ab c8:bb c9:2026 ca:a0 cb:c0 cc:c3 cd:d5 ce:152 cf:153
     d0:2013 d1:2014 d2:201c d3:201d d4:2018 d5:2019 d6:f7 d7:25ca d8:ff d9:178 da:2044 db:a4 dc:2039 dd:203a de:fb01 df:fb02
     e0:2021 e1:b7 e2:201a e3:201e e4:2030 e5:c2 e6:ca e7:c1 e8:cb e9:c8 ea:cd eb:ce ec:cf ed:cc ee:d3 ef:d4
     f1:d2 f2:da f3:db f4:d9 f5:131 f6:2c6 f7:2dc f8:af f9:2d8 fa:2d9 fb:2da fc:b8 fd:2dd fe:2db ff:2c7`
  ));
}

export function winAnsiTable(): CodeTable {
  if (!winAnsi) {
    const table: (number | undefined)[] = new Array(256).fill(undefined);
    for (const [unicode, code] of winAnsiEncoding()) table[code] = unicode;
    table[0x7f] = 0x2022;
    table[0x81] = table[0x8d] = table[0x8f] = table[0x90] = table[0x9d] = 0x2022;
    table[0xad] = 0x2d;
    winAnsi = table;
  }
  return winAnsi;
}

export function builtInSymbolic(
  font: StandardFontName.Symbol | StandardFontName.ZapfDingbats
): CodeTable {
  let table = symbolic.get(font);
  if (!table) {
    const out: (number | undefined)[] = new Array(256).fill(undefined);
    for (const [unicode, code] of encodingFor(font))
      if (out[code] === undefined) out[code] = unicode;
    symbolic.set(font, (table = out));
  }
  return table;
}

export function namedEncoding(name: string): CodeTable | null {
  switch (name) {
    case 'WinAnsiEncoding':
      return winAnsiTable();
    case 'MacRomanEncoding':
      return macRomanEncoding();
    case 'StandardEncoding':
      return standardEncoding();
    case 'PDFDocEncoding':
      return winAnsiTable();
    default:
      return null;
  }
}

const LATIN1_UPPER =
  'Agrave Aacute Acircumflex Atilde Adieresis Aring AE Ccedilla Egrave Eacute Ecircumflex Edieresis Igrave Iacute Icircumflex Idieresis ' +
  'Eth Ntilde Ograve Oacute Ocircumflex Otilde Odieresis multiply Oslash Ugrave Uacute Ucircumflex Udieresis Yacute Thorn germandbls ' +
  'agrave aacute acircumflex atilde adieresis aring ae ccedilla egrave eacute ecircumflex edieresis igrave iacute icircumflex idieresis ' +
  'eth ntilde ograve oacute ocircumflex otilde odieresis divide oslash ugrave uacute ucircumflex udieresis yacute thorn ydieresis';
const LATIN1_SYMBOLS =
  'nbspace exclamdown cent sterling currency yen brokenbar section dieresis copyright ordfeminine guillemotleft logicalnot sfthyphen registered macron ' +
  'degree plusminus twosuperior threesuperior acute mu paragraph periodcentered cedilla onesuperior ordmasculine guillemotright onequarter onehalf threequarters questiondown';
const ASCII_NAMES =
  'space exclam quotedbl numbersign dollar percent ampersand quotesingle parenleft parenright asterisk plus comma hyphen period slash ' +
  'zero one two three four five six seven eight nine colon semicolon less equal greater question at';
const EXTRA_NAMES = `Euro:20ac quotesinglbase:201a florin:192 quotedblbase:201e ellipsis:2026 dagger:2020 daggerdbl:2021 circumflex:2c6
  perthousand:2030 Scaron:160 guilsinglleft:2039 OE:152 Zcaron:17d quoteleft:2018 quoteright:2019 quotedblleft:201c quotedblright:201d
  bullet:2022 endash:2013 emdash:2014 tilde:2dc trademark:2122 scaron:161 guilsinglright:203a oe:153 zcaron:17e Ydieresis:178
  fi:fb01 fl:fb02 ff:fb00 ffi:fb03 ffl:fb04 fraction:2044 dotlessi:131 Lslash:141 lslash:142 breve:2d8 dotaccent:2d9 ring:2da
  hungarumlaut:2dd ogonek:2db caron:2c7 minus:2212 notequal:2260 infinity:221e lessequal:2264 greaterequal:2265 partialdiff:2202
  summation:2211 product:220f pi:3c0 integral:222b Omega:3a9 radical:221a approxequal:2248 Delta:2206 lozenge:25ca
  bracketleft:5b backslash:5c bracketright:5d asciicircum:5e underscore:5f grave:60 braceleft:7b bar:7c braceright:7d asciitilde:7e
  hyphen:2d middot:b7 Gbreve:11e gbreve:11f Idotaccent:130 Scedilla:15e scedilla:15f Cacute:106 cacute:107 Ccaron:10c ccaron:10d
  Dcroat:110 dcroat:111 Ecaron:11a ecaron:11b Nacute:143 nacute:144 Ncaron:147 ncaron:148 Rcaron:158 rcaron:159 Sacute:15a sacute:15b
  Tcaron:164 tcaron:165 Uring:16e uring:16f Zacute:179 zacute:17a Zdotaccent:17b zdotaccent:17c Aogonek:104 aogonek:105
  Eogonek:118 eogonek:119 Odblacute:150 odblacute:151 Udblacute:170 udblacute:171 dotlessj:237 commaaccent:326 periodcentered:b7
  afii61664:200c afii301:200d afii299:200e afii300:200f nonbreakingspace:a0 figurespace:2007 enspace:2002 emspace:2003 thinspace:2009`;

let glyphNames: Map<string, number> | null = null;

function names(): Map<string, number> {
  if (glyphNames) return glyphNames;
  const map = new Map<string, number>();
  ASCII_NAMES.split(' ').forEach((name, i) => map.set(name, 0x20 + i));
  for (let c = 0; c < 26; c++) {
    map.set(String.fromCharCode(0x41 + c), 0x41 + c);
    map.set(String.fromCharCode(0x61 + c), 0x61 + c);
  }
  LATIN1_SYMBOLS.split(' ').forEach((name, i) => map.set(name, 0xa0 + i));
  LATIN1_UPPER.split(' ').forEach((name, i) => map.set(name, 0xc0 + i));
  for (const pair of EXTRA_NAMES.trim().split(/\s+/)) {
    const [name, hex] = pair.split(':');
    map.set(name, parseInt(hex, 16));
  }
  return (glyphNames = map);
}

/** The text a glyph name stands for, or undefined when the name is not a known one. */
export function glyphNameToUnicode(name: string): string | undefined {
  const known = names().get(name);
  if (known !== undefined) return String.fromCodePoint(known);
  let match = /^uni((?:[0-9A-Fa-f]{4})+)$/.exec(name);
  if (match) {
    let text = '';
    for (let i = 0; i < match[1].length; i += 4) {
      const unit = parseInt(match[1].slice(i, i + 4), 16);
      if (unit >= 0xd800 && unit <= 0xdfff && match[1].length === 4) return undefined;
      text += String.fromCharCode(unit);
    }
    return text;
  }
  match = /^u([0-9A-Fa-f]{4,6})$/.exec(name);
  if (match) {
    const cp = parseInt(match[1], 16);
    return cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff) ? String.fromCodePoint(cp) : undefined;
  }
  const dot = name.indexOf('.');
  if (dot > 0) return glyphNameToUnicode(name.slice(0, dot));
  if (name.includes('_')) {
    const parts = name.split('_').map(part => glyphNameToUnicode(part));
    return parts.every(p => p !== undefined) ? parts.join('') : undefined;
  }
  return undefined;
}

/** The Unicode code point to WinAnsi code table, for looking up standard-14 widths by text. */
export function winAnsiCodeOf(text: string): number | undefined {
  const cp = text.codePointAt(0);
  return cp === undefined ? undefined : winAnsiEncoding().get(cp);
}
