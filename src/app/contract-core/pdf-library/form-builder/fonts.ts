/**
 * Fonts of built fields: Helvetica (WinAnsi) by default and the caller's TrueType font for text
 * Helvetica cannot encode, each registered once in the form's /DR /Font and named in /DA.
 */
import type { PdfDocument } from '../document';
import { StandardFontName } from '../enums/fonts-standard-font-name.enum';
import { fillColorOp } from '../graphics';
import type { PdfColor } from '../types/graphics.types';
import { formatNumber, PdfDict, PdfHexString, PdfString } from '../objects';
import type { PdfFont } from '../types/page.types';
import type { FontChoice, FormFont } from '../types/form-builder-fonts.types';
import type { ShapingFont } from '../models/form-builder-shaping-font.model';

const HELVETICA_KEY = 'Helv';
const COMPLEX_KEY = 'FComplex';
/** Text as it is drawn: tabs as spaces, other control characters dropped (line breaks kept). */
export function drawableText(text: string): string {
  return text.replace(/\t/g, ' ').replace(/[^\P{Cc}\n\r]/gu, '');
}

/** A /DA string: font, size (0 for auto) and fill colour. */
export function defaultAppearance(font: FormFont, size: number, color: PdfColor): string {
  return `/${font.resourceName} ${formatNumber(size)} Tf ${fillColorOp(color)}`;
}

function metricsOf(font: PdfFont): { ascent: number; descent: number } {
  const ascent = font.heightAtSize(1000, { descender: false });
  return { ascent, descent: ascent - font.heightAtSize(1000) };
}

function standardFont(doc: PdfDocument, resourceName: string): FormFont {
  const font = doc.embedStandardFont(StandardFontName.Helvetica);
  return {
    resourceName,
    ref: font.ref,
    ...metricsOf(font),
    complex: false,
    canEncode: text => font.metrics.canEncode(text.replace(/\r|\n/g, '')),
    widthOf: (text, size) => font.widthOfTextAtSize(text, size),
    show: text => `${PdfString.fromBytes(font.encodeText(text)).toString()} Tj`,
  };
}

function complexFont(font: ShapingFont, resourceName: string): FormFont {
  const canEncode = (text: string): boolean => {
    const line = text.replace(/\r|\n/g, '');
    try {
      if (font.layout) return font.layout(line).glyphs.every(glyph => glyph.gid !== 0);
      font.encodeText(line);
      return true;
    } catch {
      return false;
    }
  };
  return {
    resourceName,
    ref: font.ref,
    ...metricsOf(font),
    complex: true,
    canEncode,
    widthOf: (text, size) => font.widthOfTextAtSize(text, size),
    show: (text, size) =>
      font.showText
        ? font.showText(text, size)
        : `${PdfHexString.fromBytes(font.encodeText(text)).toString()} Tj`,
  };
}

/** The fonts of one build, added to /DR /Font when first used. */
export class FormFonts {
  #standard: FormFont | null = null;
  #complex: FormFont | null = null;
  readonly #source: ShapingFont | undefined;

  constructor(
    private readonly doc: PdfDocument,
    /** The form's /DR /Font dictionary. */
    private readonly drFonts: PdfDict,
    complex?: PdfFont
  ) {
    this.#source = complex;
  }

  /** Embeds the caller's font (bytes or an embedded font); undefined when none was given. */
  static async resolveComplex(
    doc: PdfDocument,
    font: Uint8Array | PdfFont | undefined
  ): Promise<PdfFont | undefined> {
    if (!font) return undefined;
    return font instanceof Uint8Array ? doc.embedFont(font) : font;
  }

  get hasComplex(): boolean {
    return this.#source !== undefined;
  }

  /** The /DR key for a font: the key it already has there, /Helv when free or ours, else a new one. */
  #register(ref: PdfFont['ref'], preferred: string): string {
    for (const [key, value] of this.drFonts.rawEntries()) if (value === ref) return key;
    const key = this.drFonts.has(preferred) ? this.drFonts.uniqueKey(preferred).value : preferred;
    this.drFonts.set(key, ref);
    return key;
  }

  /** Helvetica; an existing /Helv that is plain WinAnsi Helvetica is reused as it is. */
  standard(): FormFont {
    if (this.#standard) return this.#standard;
    const existing = this.drFonts.lookupMaybe(HELVETICA_KEY, PdfDict);
    const reusable =
      existing?.name('Subtype') === 'Type1' &&
      existing.name('BaseFont') === StandardFontName.Helvetica &&
      existing.name('Encoding') === 'WinAnsiEncoding';
    const font = this.doc.embedStandardFont(StandardFontName.Helvetica);
    const key = reusable ? HELVETICA_KEY : this.#register(font.ref, HELVETICA_KEY);
    this.#standard = standardFont(this.doc, key);
    return this.#standard;
  }

  complex(): FormFont | undefined {
    if (!this.#source) return undefined;
    this.#complex ??= complexFont(this.#source, this.#register(this.#source.ref, COMPLEX_KEY));
    return this.#complex;
  }

  /**
   * The font for a field showing these texts: Helvetica when it has every character (unless the
   * field is right-to-left and a complex font is there), else the complex font, else Helvetica
   * with `drawable` false.
   */
  choose(texts: readonly string[], rtl = false): FontChoice {
    const all = texts.map(drawableText);
    const fits = (font: FormFont) => all.every(text => font.canEncode(text));
    if (rtl && this.#source) {
      const complex = this.complex()!;
      if (fits(complex)) return { font: complex, drawable: true };
    }
    const standard = this.standard();
    if (fits(standard)) return { font: standard, drawable: true };
    const complex = this.complex();
    if (complex && fits(complex)) return { font: complex, drawable: true };
    return { font: standard, drawable: false };
  }

  /** Writes the complex font's program for the glyphs used; safe to call more than once. */
  finalize(): void {
    if (this.#complex) this.#source?.finalize?.();
  }
}
