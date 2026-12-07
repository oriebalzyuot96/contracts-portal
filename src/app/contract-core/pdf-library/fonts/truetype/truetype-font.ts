/**
 * A TrueType/OpenType font embedded as a composite font: Type0 with Identity-H over a
 * CIDFontType2 (CIDFontType0 with an OpenType FontFile3 for CFF outlines). CIDs are the font's own
 * glyph ids; on {@link TrueTypeFont.finalize} the glyphs used so far are subset, renumbered and
 * mapped back through CIDToGIDMap, and the W array, ToUnicode CMap and CIDSet are written.
 */
import type { PdfContext } from '../../context';
import { PdfDict, PdfName, PdfRef, PdfString } from '../../objects';
import type { PdfFont } from '../../types/page.types';
import { MissingGlyphPolicy } from '../../enums/fonts-missing-glyph-policy.enum';
import { TextDirection } from '../../enums/fonts-text-direction.enum';
import { ToUnicodeOrder } from '../../enums/fonts-to-unicode-order.enum';
import { buildFontDescriptor, cidSetBytes } from './font-descriptor';
import { FontParseError, MissingGlyphError } from './font-errors';
import { wrapParagraphs } from './line-breaker';
import { cidToGidMap, subsetTag, toUnicodeCMap, widthsArray } from './pdf-objects';
import { parseFont, type SfntFont } from './sfnt';
import { Shaper } from './shaper';
import type { ShapedLine, ShapeOptions } from '../../types/fonts-shaper.types';
import { subsetTrueType } from './subset';
import { cidBytes, glyphRunOperators } from './text-operators';
import type {
  EmbedTrueTypeOptions,
  FinalizableFont,
  FontHost,
  GlyphRun,
  GlyphRunOptions,
  HeightOptions,
  WrappedParagraph,
} from '../../types/fonts-truetype-font.types';

const FS_TYPE_RESTRICTED = 0x0002;
const FS_TYPE_NO_SUBSETTING = 0x0100;

export class TrueTypeFont implements PdfFont, FinalizableFont {
  readonly name: string;
  readonly ref: PdfRef;
  readonly font: SfntFont;
  readonly shaper: Shaper;
  readonly #context: PdfContext;
  readonly #options: EmbedTrueTypeOptions;
  readonly #subset: boolean;
  readonly #type0: PdfDict;
  readonly #cidFont: PdfDict;
  readonly #descriptor: PdfDict;
  readonly #fontFileRef: PdfRef;
  readonly #toUnicodeRef: PdfRef;
  readonly #cidToGidRef: PdfRef;
  readonly #cidSetRef: PdfRef;
  /** CID (original glyph id) -> text written to ToUnicode for it. */
  readonly #used = new Map<number, string>();
  #finalizedCount = -1;
  readonly #scale: number;

  private constructor(context: PdfContext, font: SfntFont, options: EmbedTrueTypeOptions) {
    this.#context = context;
    this.font = font;
    this.#options = options;
    this.shaper = new Shaper(font);
    this.name = font.postScriptName;
    this.#scale = 1000 / font.head.unitsPerEm;
    this.#subset =
      (options.subset ?? true) &&
      !font.isCff &&
      ((font.os2?.fsType ?? 0) & FS_TYPE_NO_SUBSETTING) === 0;
    this.#used.set(0, '');

    this.#fontFileRef = context.nextRef();
    this.#toUnicodeRef = context.nextRef();
    this.#cidToGidRef = context.nextRef();
    this.#cidSetRef = context.nextRef();
    this.#descriptor = buildFontDescriptor(context, font, this.name);
    this.#descriptor.set(font.isCff ? 'FontFile3' : 'FontFile2', this.#fontFileRef);
    this.#cidFont = context.obj({
      Type: 'Font',
      Subtype: font.isCff ? 'CIDFontType0' : 'CIDFontType2',
      BaseFont: this.name,
      CIDSystemInfo: {
        Registry: PdfString.of('Adobe'),
        Ordering: PdfString.of('Identity'),
        Supplement: 0,
      },
      FontDescriptor: context.register(this.#descriptor),
      DW: 1000,
    });
    this.#type0 = context.obj({
      Type: 'Font',
      Subtype: 'Type0',
      BaseFont: this.name,
      Encoding: 'Identity-H',
      DescendantFonts: [context.register(this.#cidFont)],
      ToUnicode: this.#toUnicodeRef,
    });
    this.ref = context.register(this.#type0);
    this.finalize();
  }

  /** Parses and registers a font; text drawn with it is subset into the file on {@link finalize}. */
  static embed(
    host: FontHost | PdfContext,
    bytes: Uint8Array | ArrayBuffer,
    options: EmbedTrueTypeOptions = {}
  ): TrueTypeFont {
    const context = 'context' in host ? host.context : host;
    const font = parseFont(bytes);
    if (
      ((font.os2?.fsType ?? 0) & 0x000f) === FS_TYPE_RESTRICTED &&
      !options.ignoreLicenseRestrictions
    ) {
      throw new FontParseError(
        `'${font.postScriptName}' is licensed as restricted (fsType 2) and may not be embedded`
      );
    }
    return new TrueTypeFont(context, font, options);
  }

  get unitsPerEm(): number {
    return this.font.head.unitsPerEm;
  }

  /** Characters the font has no glyph for (each once); formatting characters are ignored. */
  missingCharacters(text: string): string[] {
    return this.shaper.missingCharacters(text);
  }

  /** Whether every character of the text has a glyph. */
  canEncode(text: string): boolean {
    return this.missingCharacters(text).length === 0;
  }

  /** The direction of the paragraph's first strong character; wrap and draw all its lines with it. */
  paragraphDirection(text: string): TextDirection {
    return this.shaper.paragraphDirection(text);
  }

  /** Shapes a line (bidi, Arabic forms, ligatures, marks, kerning); glyphs in visual order, font units. */
  layout(text: string, options: ShapeOptions = {}): ShapedLine {
    const { direction, kerning, ligatures } = this.#options;
    return this.shaper.shape(text, { direction, kerning, ligatures, ...options });
  }

  /** Glyphs placed in points at a size, recorded as used so they are embedded. */
  glyphRun(text: string, size: number, options: GlyphRunOptions = {}): GlyphRun {
    const missing = this.missingCharacters(text);
    const policy = options.missingGlyphs ?? this.#options.missingGlyphs ?? MissingGlyphPolicy.Throw;
    if (missing.length && policy === MissingGlyphPolicy.Throw)
      throw new MissingGlyphError(this.name, missing);
    const line = this.layout(text, options);
    const k = size / line.unitsPerEm;
    const visual =
      (this.#options.rtlLigatureOrder ?? ToUnicodeOrder.Visual) === ToUnicodeOrder.Visual;
    const glyphs = line.glyphs.map(g => {
      this.#markUsed(g.gid, g.rtl && visual ? Array.from(g.text).reverse().join('') : g.text);
      return { cid: g.gid, x: g.x * k, y: g.y * k, text: g.text };
    });
    return { glyphs, width: line.advance * k, direction: line.direction, missing };
  }

  #markUsed(gid: number, text: string): void {
    const known = this.#used.get(gid);
    if (known === undefined || (known === '' && text)) this.#used.set(gid, text);
  }

  /** Two-byte CIDs of the shaped line in visual order, for a `Tj` (positioning beyond advances is lost: prefer {@link showText}). */
  encodeText(text: string): Uint8Array {
    return cidBytes(this.glyphRun(text, 1000));
  }

  /**
   * Content operators that show the line at the current text position with the font set at `size`:
   * a `TJ` with hex CIDs and kerning/cursive/mark adjustments, split with `Ts` where marks are raised.
   */
  showText(text: string, size: number, options: GlyphRunOptions = {}): string {
    return this.operatorsFor(this.glyphRun(text, size, options), size);
  }

  operatorsFor(run: GlyphRun, size: number): string {
    return glyphRunOperators(run, size, cid => this.#pdfWidth(cid));
  }

  /** Breaks text into lines no wider than `maxWidth` at `size`, one direction per paragraph. */
  wrap(
    text: string,
    maxWidth: number,
    size: number,
    options: ShapeOptions = {}
  ): WrappedParagraph[] {
    return wrapParagraphs(
      text,
      maxWidth,
      options.direction ?? this.#options.direction ?? TextDirection.Auto,
      paragraph => this.paragraphDirection(paragraph),
      (line, direction) =>
        (this.layout(line, { ...options, direction }).advance * size) / this.unitsPerEm
    );
  }

  #pdfWidth(gid: number): number {
    return Math.round(this.font.advance(gid) * this.#scale);
  }

  widthOfTextAtSize(text: string, size: number, options: ShapeOptions = {}): number {
    return (this.layout(text, options).advance * size) / this.unitsPerEm;
  }

  heightAtSize(size: number, options: HeightOptions = {}): number {
    const { ascender, descender } = this.font.hhea;
    const height = options.descender === false ? ascender : ascender - descender;
    return (height * size) / this.unitsPerEm;
  }

  /** Font size at which the text is `height` points tall (ascender to descender). */
  sizeAtHeight(height: number): number {
    const { ascender, descender } = this.font.hhea;
    return (height * this.unitsPerEm) / (ascender - descender);
  }

  /** Glyph ids used so far (CIDs), .notdef included. */
  usedGlyphs(): number[] {
    return [...this.#used.keys()].sort((a, b) => a - b);
  }

  /**
   * Writes the font program, widths, ToUnicode, CIDToGIDMap and CIDSet for the glyphs used so far.
   * Must run after the last text is drawn and before the document is saved; running it again after
   * more text was drawn rewrites the same objects.
   */
  finalize(): void {
    if (this.#finalizedCount === this.#used.size) return;
    this.#finalizedCount = this.#used.size;
    const ctx = this.#context;
    const font = this.font;
    const cids = this.usedGlyphs();

    const widths = new Map<number, number>();
    for (const cid of cids) widths.set(cid, this.#pdfWidth(cid));
    this.#cidFont.set('W', ctx.obj(widthsArray(widths)));
    ctx.assign(this.#toUnicodeRef, ctx.flateStream(toUnicodeCMap(this.#used)));

    let baseFont = this.name;
    if (this.#subset) {
      const cmap = new Map<number, number>();
      for (const [cid, text] of this.#used) {
        const cps = Array.from(text);
        if (cps.length === 1 && font.glyphForCodePoint(cps[0].codePointAt(0)!) === cid)
          cmap.set(cps[0].codePointAt(0)!, cid);
      }
      const result = subsetTrueType(font, cids, cmap);
      const map = new Map<number, number>();
      for (const cid of cids) map.set(cid, result.glyphMap.get(cid) ?? 0);
      ctx.assign(this.#cidToGidRef, ctx.flateStream(cidToGidMap(map)));
      this.#cidFont.set('CIDToGIDMap', this.#cidToGidRef);
      ctx.assign(
        this.#fontFileRef,
        ctx.flateStream(result.bytes, { Length1: result.bytes.length })
      );
      baseFont = `${subsetTag(cids)}+${this.name}`;
      if (this.#options.cidSet ?? true) {
        ctx.assign(this.#cidSetRef, ctx.flateStream(cidSetBytes(cids)));
        this.#descriptor.set('CIDSet', this.#cidSetRef);
      }
    } else if (font.isCff) {
      ctx.assign(this.#fontFileRef, ctx.flateStream(font.reader.bytes, { Subtype: 'OpenType' }));
      this.#cidFont.delete('CIDToGIDMap');
    } else {
      ctx.assign(
        this.#fontFileRef,
        ctx.flateStream(font.reader.bytes, { Length1: font.reader.bytes.length })
      );
      this.#cidFont.set('CIDToGIDMap', PdfName.of('Identity'));
    }
    this.#type0.set('BaseFont', PdfName.of(baseFont));
    this.#cidFont.set('BaseFont', PdfName.of(baseFont));
    this.#descriptor.set('FontName', PdfName.of(baseFont));
  }
}

/** Key under which a document remembers an embedded font, so the same bytes and options embed once. */
export function fontCacheKey(bytes: Uint8Array, options: EmbedTrueTypeOptions = {}): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    a = Math.imul(a ^ bytes[i], 0x01000193);
    b = Math.imul(b ^ bytes[i], 0x5bd1e995) ^ (b >>> 15);
  }
  const settings = [
    options.subset ?? true,
    options.direction ?? TextDirection.Auto,
    options.kerning ?? true,
    options.ligatures ?? true,
    options.cidSet ?? true,
    options.rtlLigatureOrder ?? ToUnicodeOrder.Visual,
    options.missingGlyphs ?? MissingGlyphPolicy.Throw,
    options.ignoreLicenseRestrictions ?? false,
  ].join(',');
  return `truetype:${bytes.length}:${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}:${settings}`;
}

/** Whether a font has a pending font program to write before saving. */
export function isFinalizable(font: unknown): font is FinalizableFont {
  return typeof (font as Partial<FinalizableFont> | null)?.finalize === 'function';
}
