/**
 * Turns the bytes of a text-showing operator into glyphs: character codes, their Unicode text and
 * their advance widths. Simple fonts (Type1, TrueType, Type3) read one byte per code through their
 * encoding and `/Differences`; composite (Type0) fonts read codes through their CMap. ToUnicode,
 * when present, wins over everything else.
 */
import { StandardFontMetrics } from '../fonts/standard-fonts';
import { StandardFontName } from '../enums/fonts-standard-font-name.enum';
import { PdfArray, PdfDict, PdfName, PdfNumber, type PdfResolver } from '../objects';
import { CMap } from './cmap';
import { FontKind } from '../enums/content-font-kind.enum';
import { embeddedCidText, num, readCMap, standardFontFor } from './font-support';
import { SUBSET_PREFIX } from '../constants/content.constants';
import type { DecodedGlyph } from '../types/content-font.types';

export { standardFontFor } from './font-support';
export { FontKind } from '../enums/content-font-kind.enum';
export type { DecodedGlyph } from '../types/content-font.types';
import {
  builtInSymbolic,
  glyphNameToUnicode,
  namedEncoding,
  standardEncoding,
  winAnsiCodeOf,
  type CodeTable,
} from './encodings';

const cache = new WeakMap<PdfDict, FontDecoder>();

export class FontDecoder {
  readonly warnings: string[] = [];
  readonly kind: FontKind;
  readonly baseFont: string;
  readonly vertical: boolean;
  /** Ascent and descent per unit font size, for glyph boxes. */
  readonly ascent: number;
  readonly descent: number;
  readonly #toUnicode: CMap | null;
  readonly #cmap: CMap | null;
  readonly #encoding: (string | undefined)[] = [];
  readonly #widths = new Map<number, number>();
  readonly #widthRanges: { low: number; high: number; width: number }[] = [];
  readonly #vMetrics = new Map<number, [number, number, number]>();
  #defaultWidth = 0;
  #defaultV: [number, number] = [0.88, -1];
  #standard: StandardFontMetrics | null = null;
  #widthScale = 0.001;
  readonly #glyphCache = new Map<number, DecodedGlyph>();
  readonly #byteGlyphs: (DecodedGlyph | undefined)[] = new Array<DecodedGlyph | undefined>(256);
  #recover: ((cid: number) => string | undefined) | null = null;
  /** Glyph positions or codes are guesses (unsupported CMap, missing font, no widths): redaction treats its text conservatively. */
  approximate = false;

  static of(dict: PdfDict): FontDecoder {
    let decoder = cache.get(dict);
    if (!decoder) {
      decoder = new FontDecoder(dict);
      cache.set(dict, decoder);
    }
    return decoder;
  }

  /** A fallback for text shown before any font was set or with a font that is missing. */
  static fallback(resolver: PdfResolver): FontDecoder {
    const dict = new PdfDict(resolver);
    dict.set('Type', PdfName.of('Font'));
    dict.set('Subtype', PdfName.of('Type1'));
    dict.set('BaseFont', PdfName.of('Helvetica'));
    const decoder = new FontDecoder(dict);
    decoder.approximate = true;
    return decoder;
  }

  private constructor(readonly dict: PdfDict) {
    const resolver = dict.resolver;
    const subtype = dict.name('Subtype') ?? '';
    this.kind =
      subtype === 'Type0'
        ? FontKind.Type0
        : subtype === 'Type3'
          ? FontKind.Type3
          : subtype === 'TrueType'
            ? FontKind.TrueType
            : subtype === 'Type1' || subtype === 'MMType1'
              ? FontKind.Type1
              : FontKind.Unknown;
    this.baseFont = (dict.name('BaseFont') ?? dict.name('Name') ?? '').replace(SUBSET_PREFIX, '');
    this.#toUnicode = readCMap(dict.get('ToUnicode'), resolver, this.warnings)?.map ?? null;
    let descriptor: PdfDict | undefined;
    if (this.kind === FontKind.Type0) {
      const encoding = readCMap(dict.get('Encoding'), resolver, this.warnings);
      this.#cmap = encoding?.map ?? null;
      if (encoding?.approximate) this.approximate = true;
      if (!this.#cmap) {
        this.approximate = true;
        this.warnings.push(
          `CMap ${dict.name('Encoding') ?? '(stream)'} is not supported; read as Identity-H`
        );
        this.#cmap = CMap.identity(false);
      }
      this.vertical = this.#cmap.vertical;
      const descendants = dict.lookupMaybe('DescendantFonts', PdfArray);
      const cidFont = descendants?.lookupMaybe(0, PdfDict);
      descriptor = cidFont?.lookupMaybe('FontDescriptor', PdfDict);
      if (cidFont) {
        this.#readCidWidths(cidFont);
        if (!this.#toUnicode && cidFont.name('Subtype') === 'CIDFontType2')
          this.#recover = embeddedCidText(cidFont, this.warnings);
      } else this.#defaultWidth = 1;
    } else {
      this.#cmap = null;
      this.vertical = false;
      descriptor = dict.lookupMaybe('FontDescriptor', PdfDict);
      this.#readSimple(descriptor);
    }
    const [ascent, descent] = this.#verticalExtent(descriptor);
    this.ascent = ascent;
    this.descent = descent;
  }

  #verticalExtent(descriptor: PdfDict | undefined): [number, number] {
    if (this.kind === FontKind.Type3) {
      const bbox = this.dict.lookupMaybe('FontBBox', PdfArray)?.asNumbers();
      const matrix = this.dict.lookupMaybe('FontMatrix', PdfArray)?.asNumbers() ?? [
        0.001, 0, 0, 0.001, 0, 0,
      ];
      if (bbox && bbox.length === 4 && bbox.every(Number.isFinite) && bbox[3] !== bbox[1]) {
        const a = bbox[3] * matrix[3];
        const d = bbox[1] * matrix[3];
        if (Math.abs(a - d) > 0.05) return [Math.max(a, d), Math.min(a, d)];
      }
      return [0.8, -0.2];
    }
    let ascent = num(descriptor?.lookup('Ascent'), 0) / 1000;
    let descent = num(descriptor?.lookup('Descent'), 0) / 1000;
    if (!ascent && !descent) {
      const bbox = descriptor?.lookupMaybe('FontBBox', PdfArray)?.asNumbers();
      if (bbox && bbox.length === 4 && bbox.every(Number.isFinite)) {
        ascent = bbox[3] / 1000;
        descent = bbox[1] / 1000;
      }
    }
    if ((!ascent && !descent) || ascent - descent < 0.3 || ascent - descent > 3) {
      const standard = standardFontFor(this.baseFont);
      if (standard) {
        const record = StandardFontMetrics.of(standard).record;
        return [record.ascender / 1000, record.descender / 1000];
      }
      return [0.8, -0.2];
    }
    if (descent > 0) descent = -descent;
    return [ascent, descent];
  }

  #readSimple(descriptor: PdfDict | undefined): void {
    const dict = this.dict;
    const standardName = standardFontFor(this.baseFont);
    const hasEmbedded =
      !!descriptor &&
      (descriptor.has('FontFile') || descriptor.has('FontFile2') || descriptor.has('FontFile3'));
    if (standardName) this.#standard = StandardFontMetrics.of(standardName);

    let base: CodeTable = standardEncoding();
    if (
      standardName === StandardFontName.Symbol ||
      standardName === StandardFontName.ZapfDingbats
    ) {
      if (!hasEmbedded || /symbol|dingbat/i.test(this.baseFont))
        base = builtInSymbolic(standardName);
    }
    const encoding = dict.lookup('Encoding');
    let differences: PdfArray | undefined;
    if (encoding instanceof PdfName) {
      base = namedEncoding(encoding.value) ?? base;
    } else if (encoding instanceof PdfDict) {
      const baseName = encoding.name('BaseEncoding');
      if (baseName) base = namedEncoding(baseName) ?? base;
      differences = encoding.lookupMaybe('Differences', PdfArray);
    }
    for (let code = 0; code < 256; code++) {
      const unicode = base[code];
      this.#encoding[code] = unicode === undefined ? undefined : String.fromCodePoint(unicode);
    }
    if (differences) {
      let code = 0;
      for (const item of differences.asArray()) {
        const value = dict.resolver.lookup(item);
        if (value instanceof PdfNumber) code = Math.trunc(value.value);
        else if (value instanceof PdfName) {
          if (code >= 0 && code < 256) this.#encoding[code] = glyphNameToUnicode(value.value) ?? '';
          code++;
        }
      }
    }

    if (this.kind === FontKind.Type3) {
      const matrix = dict.lookupMaybe('FontMatrix', PdfArray)?.asNumbers() ?? [0.001];
      this.#widthScale =
        Number.isFinite(matrix[0]) && matrix[0] !== 0 ? Math.abs(matrix[0]) : 0.001;
    }
    const widths = dict.lookupMaybe('Widths', PdfArray);
    const first = dict.number('FirstChar') ?? 0;
    this.#defaultWidth = num(descriptor?.lookup('MissingWidth'), 0);
    if (widths) {
      const values = widths.asNumbers();
      values.forEach((w, i) => {
        if (Number.isFinite(w)) this.#widths.set(first + i, w);
      });
    }
    if (!this.#widths.size && !this.#standard && this.kind !== FontKind.Type3) {
      this.#standard = StandardFontMetrics.of(StandardFontName.Helvetica);
      this.approximate = true;
      this.warnings.push(
        'No /Widths and not a standard font; Helvetica widths used, positions are approximate'
      );
    }
  }

  #readCidWidths(cidFont: PdfDict): void {
    this.#defaultWidth = num(cidFont.lookup('DW'), 1000);
    const w = cidFont.lookupMaybe('W', PdfArray);
    if (w) {
      const items = w.asArray().map(item => cidFont.resolver.lookup(item));
      for (let i = 0; i < items.length; ) {
        const first = items[i];
        const next = items[i + 1];
        if (!(first instanceof PdfNumber)) {
          i++;
          continue;
        }
        if (next instanceof PdfArray) {
          next.asNumbers().forEach((width, k) => {
            if (Number.isFinite(width) && this.#widths.size < 1_000_000)
              this.#widths.set(first.value + k, width);
          });
          i += 2;
        } else if (next instanceof PdfNumber && items[i + 2] instanceof PdfNumber) {
          this.#widthRanges.push({
            low: first.value,
            high: next.value,
            width: (items[i + 2] as PdfNumber).value,
          });
          i += 3;
        } else {
          i++;
        }
      }
    }
    const dw2 = cidFont.lookupMaybe('DW2', PdfArray)?.asNumbers();
    if (dw2 && dw2.length >= 2 && dw2.every(Number.isFinite))
      this.#defaultV = [dw2[0] / 1000, dw2[1] / 1000];
    const w2 = cidFont.lookupMaybe('W2', PdfArray);
    if (w2) {
      const items = w2.asArray().map(item => cidFont.resolver.lookup(item));
      for (let i = 0; i < items.length; ) {
        const first = items[i];
        const next = items[i + 1];
        if (!(first instanceof PdfNumber)) {
          i++;
          continue;
        }
        if (next instanceof PdfArray) {
          const values = next.asNumbers();
          for (let k = 0; k + 2 < values.length; k += 3)
            this.#vMetrics.set(first.value + k / 3, [
              values[k] / 1000,
              values[k + 1] / 1000,
              values[k + 2] / 1000,
            ]);
          i += 2;
        } else if (next instanceof PdfNumber && items.length > i + 4) {
          const [w1, vx, vy] = [items[i + 2], items[i + 3], items[i + 4]].map(
            v => num(v, 0) / 1000
          );
          for (let c = first.value; c <= next.value && c - first.value < 65536; c++)
            this.#vMetrics.set(c, [w1, vx, vy]);
          i += 5;
        } else {
          i++;
        }
      }
    }
  }

  #simpleWidth(code: number, unicode: string): number {
    const explicit = this.#widths.get(code);
    if (explicit !== undefined) return explicit;
    if (this.#widths.size === 0 && this.#standard) {
      const symbolic =
        this.#standard.name === StandardFontName.Symbol ||
        this.#standard.name === StandardFontName.ZapfDingbats;
      const index = symbolic ? code : (winAnsiCodeOf(unicode) ?? code);
      const width = this.#standard.widths[index & 0xff];
      if (width) return width;
    }
    return this.#defaultWidth;
  }

  #cidWidth(cid: number): number {
    const explicit = this.#widths.get(cid);
    if (explicit !== undefined) return explicit;
    for (const range of this.#widthRanges)
      if (cid >= range.low && cid <= range.high) return range.width;
    return this.#defaultWidth;
  }

  #glyph(code: number, length: number): DecodedGlyph {
    const key = code * 8 + length;
    const cached = this.#glyphCache.get(key);
    if (cached) return cached;
    let glyph: DecodedGlyph;
    if (this.#cmap) {
      const cid = this.#cmap.cid(code);
      let unicode = this.#toUnicode?.unicode(code);
      const recovered = unicode === undefined && this.#recover ? this.#recover(cid) : undefined;
      if (recovered !== undefined) unicode = recovered;
      const width = this.#cidWidth(cid) / 1000;
      const v = this.#vMetrics.get(cid);
      glyph = {
        code,
        length,
        unicode: unicode ?? '',
        width,
        vAdvance: v ? v[0] : this.#defaultV[1],
        vOrigin: v ? [v[1], v[2]] : [width / 2, this.#defaultV[0]],
        isSpace: length === 1 && code === 32,
        recovered: recovered !== undefined,
      };
    } else {
      let unicode = this.#toUnicode?.unicode(code);
      if (unicode === undefined) unicode = this.#encoding[code];
      if (unicode === undefined)
        unicode = code >= 0x20 && code !== 0x7f ? String.fromCharCode(code) : '';
      const width = this.#simpleWidth(code, unicode) * this.#widthScale;
      glyph = {
        code,
        length: 1,
        unicode,
        width,
        vAdvance: -1,
        vOrigin: [width / 2, 0.88],
        isSpace: code === 32,
      };
    }
    if (this.#glyphCache.size < 65536) this.#glyphCache.set(key, glyph);
    return glyph;
  }

  /** The glyphs of a string's bytes. */
  decode(bytes: Uint8Array): DecodedGlyph[] {
    const glyphs: DecodedGlyph[] = [];
    if (!this.#cmap) {
      const table = this.#byteGlyphs;
      for (let i = 0; i < bytes.length; i++)
        glyphs.push((table[bytes[i]] ??= this.#glyph(bytes[i], 1)));
      return glyphs;
    }
    for (let i = 0; i < bytes.length; ) {
      const { code, length } = this.#cmap.readCode(bytes, i);
      glyphs.push(this.#glyph(code, length));
      i += length;
    }
    return glyphs;
  }
}
