/**
 * The 14 standard fonts every PDF reader has built in: their metrics (widths, kerning, ascent and
 * descent) and the encodings text is written in, WinAnsi for the text fonts and the built-in
 * encodings of Symbol and ZapfDingbats.
 */
import { STANDARD_FONT_RECORDS } from './standard-font-data';
import { SYMBOL_UNICODE, ZAPF_DINGBATS_UNICODE } from '../constants/fonts.constants';
import { type StandardFontRecord } from '../models/fonts-standard-font-record.model';
import { StandardFontName } from '../enums/fonts-standard-font-name.enum';
import type { FontEncoding } from '../types/fonts-font-encoding.types';
/** WinAnsi codes 0x80-0x9F that are not the same Unicode code point. */
const WIN_ANSI_SPECIALS: readonly [number, number][] = [
  [0x20ac, 0x80],
  [0x201a, 0x82],
  [0x0192, 0x83],
  [0x201e, 0x84],
  [0x2026, 0x85],
  [0x2020, 0x86],
  [0x2021, 0x87],
  [0x02c6, 0x88],
  [0x2030, 0x89],
  [0x0160, 0x8a],
  [0x2039, 0x8b],
  [0x0152, 0x8c],
  [0x017d, 0x8e],
  [0x2018, 0x91],
  [0x2019, 0x92],
  [0x201c, 0x93],
  [0x201d, 0x94],
  [0x2022, 0x95],
  [0x2013, 0x96],
  [0x2014, 0x97],
  [0x02dc, 0x98],
  [0x2122, 0x99],
  [0x0161, 0x9a],
  [0x203a, 0x9b],
  [0x0153, 0x9c],
  [0x017e, 0x9e],
  [0x0178, 0x9f],
];
let winAnsi: Map<number, number> | null = null;
let symbol: Map<number, number> | null = null;
let zapf: Map<number, number> | null = null;

export function winAnsiEncoding(): FontEncoding {
  if (!winAnsi) {
    winAnsi = new Map(WIN_ANSI_SPECIALS);
    for (let c = 0x20; c <= 0x7e; c++) winAnsi.set(c, c);
    for (let c = 0xa0; c <= 0xff; c++) winAnsi.set(c, c);
  }
  return winAnsi;
}

function parseUnicodeTable(table: string): Map<number, number> {
  const map = new Map<number, number>();
  for (const pair of table.split(' ')) {
    const [u, c] = pair.split(':');
    map.set(parseInt(u, 16), parseInt(c, 16));
  }
  return map;
}

export function encodingFor(font: StandardFontName): FontEncoding {
  if (font === StandardFontName.Symbol) return (symbol ??= parseUnicodeTable(SYMBOL_UNICODE));
  if (font === StandardFontName.ZapfDingbats)
    return (zapf ??= parseUnicodeTable(ZAPF_DINGBATS_UNICODE));
  return winAnsiEncoding();
}

export function isStandardFontName(name: string): name is StandardFontName {
  return Object.prototype.hasOwnProperty.call(STANDARD_FONT_RECORDS, name);
}

/** Metrics of one standard font, decoded once from the compact table. */
export class StandardFontMetrics {
  static readonly #cache = new Map<StandardFontName, StandardFontMetrics>();
  readonly widths = new Int16Array(256);
  readonly encoded = new Uint8Array(256);
  readonly #kerning = new Map<number, number>();
  readonly record: StandardFontRecord;

  private constructor(readonly name: StandardFontName) {
    this.record = STANDARD_FONT_RECORDS[name];
    this.record.widths.split(',').forEach((value, code) => {
      if (value) {
        this.widths[code] = parseInt(value, 36);
        this.encoded[code] = 1;
      }
    });
    if (this.record.kerns) {
      for (const entry of this.record.kerns.split(' ')) {
        this.#kerning.set(parseInt(entry.slice(0, 4), 16), parseInt(entry.slice(4), 36));
      }
    }
  }

  static of(name: StandardFontName): StandardFontMetrics {
    let metrics = StandardFontMetrics.#cache.get(name);
    if (!metrics) {
      metrics = new StandardFontMetrics(name);
      StandardFontMetrics.#cache.set(name, metrics);
    }
    return metrics;
  }

  get encoding(): FontEncoding {
    return encodingFor(this.name);
  }

  /** Character codes for text; throws when a character has no code in the font's encoding. */
  encode(text: string): number[] {
    const encoding = this.encoding;
    const codes: number[] = [];
    for (const ch of text) {
      const code = encoding.get(ch.codePointAt(0)!);
      if (code === undefined) {
        const label =
          this.name === StandardFontName.Symbol || this.name === StandardFontName.ZapfDingbats
            ? this.name
            : 'WinAnsi';
        throw new Error(`${label} cannot encode "${ch}" (0x${ch.codePointAt(0)!.toString(16)})`);
      }
      codes.push(code);
    }
    return codes;
  }

  /** Whether every character of the text has a code in the font's encoding. */
  canEncode(text: string): boolean {
    const encoding = this.encoding;
    for (const ch of text) if (!encoding.has(ch.codePointAt(0)!)) return false;
    return true;
  }

  kerning(left: number, right: number): number {
    return this.#kerning.get((left << 8) | right) ?? 0;
  }

  /** Advance of the codes in thousandths of the font size, kerning included. */
  advance(codes: readonly number[], kern = true): number {
    let total = 0;
    for (let i = 0; i < codes.length; i++) {
      total += this.widths[codes[i]];
      if (kern && i + 1 < codes.length) total += this.kerning(codes[i], codes[i + 1]);
    }
    return total;
  }

  widthOfTextAtSize(text: string, size: number, kern = true): number {
    return (this.advance(this.encode(text), kern) * size) / 1000;
  }

  /** Height from descender to ascender at a size; without the descender, from the baseline. */
  heightAtSize(size: number, options: { descender?: boolean } = {}): number {
    const { ascender, descender, rawDescender } = this.record;
    let height = ascender - descender;
    if (options.descender === false) height += rawDescender;
    return (height * size) / 1000;
  }
}
