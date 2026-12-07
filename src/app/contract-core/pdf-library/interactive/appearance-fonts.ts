/**
 * Fonts for generated appearances: the font a field's /DA names, found in the form's /DR (or a
 * standard font when /DR lacks it), or a font the caller embedded. Simple fonts are measured
 * with their /Widths (or the standard metrics) and encoded through their encoding and
 * /Differences; composite (Type0) fonts are not encoded here.
 */
import type { PdfContext } from '../context';
import { encodingFor, StandardFontMetrics, winAnsiEncoding } from '../fonts/standard-fonts';
import { StandardFontName } from '../enums/fonts-standard-font-name.enum';
import { PdfArray, PdfDict, PdfHexString, PdfName, PdfNumber, type PdfObject } from '../objects';
import { TextDirection } from '../enums/fonts-text-direction.enum';
import { TrueTypeFont } from '../fonts/truetype';
import type { PdfFont } from '../page';
import { glyphToUnicode, standardFontFor } from './glyph-names';
import type { AppearanceFont, FontResolution } from '../types/interactive-appearance.types';

/** Unicode to character code for a simple font dictionary. */
function simpleEncoding(
  context: PdfContext,
  font: PdfDict,
  standard: StandardFontName | undefined
): Map<number, number> {
  const symbolic =
    standard === StandardFontName.Symbol || standard === StandardFontName.ZapfDingbats;
  const encoding = context.lookup(font.get('Encoding'));
  const base =
    symbolic && !(encoding instanceof PdfDict)
      ? symbolicEncoding(standard!)
      : new Map<number, number>(winAnsiEncoding());
  if (!(encoding instanceof PdfDict)) return base;
  const differences = encoding.lookupMaybe('Differences', PdfArray);
  if (!differences) return base;
  const byCode = new Map<number, number>();
  for (const [unicode, code] of base) byCode.set(code, unicode);
  let code = 0;
  for (let i = 0; i < differences.size() && i < 4096; i++) {
    const item = differences.lookup(i);
    if (item instanceof PdfNumber) code = item.value;
    else if (item instanceof PdfName) {
      const unicode = glyphToUnicode(item.value);
      if (unicode === undefined) byCode.delete(code);
      else byCode.set(code, unicode);
      code++;
    }
  }
  const out = new Map<number, number>();
  for (const [c, unicode] of byCode) if (!out.has(unicode)) out.set(unicode, c);
  return out;
}

class SimpleFont implements AppearanceFont {
  readonly #metrics: StandardFontMetrics;
  readonly #widths: number[] | undefined;
  readonly #firstChar: number;
  readonly #missingWidth: number;

  constructor(
    readonly resourceName: string,
    readonly resource: PdfObject,
    readonly encoding: Map<number, number>,
    standard: StandardFontName | undefined,
    font: PdfDict | undefined
  ) {
    this.#metrics = StandardFontMetrics.of(standard ?? StandardFontName.Helvetica);
    const widths = font?.lookupMaybe('Widths', PdfArray)?.asNumbers();
    this.#widths = !standard && widths?.length ? widths : undefined;
    this.#firstChar = font?.number('FirstChar') ?? 0;
    const descriptor = font?.lookupMaybe('FontDescriptor', PdfDict);
    this.#missingWidth = descriptor?.number('MissingWidth') ?? 0;
    const ascent = !standard ? descriptor?.number('Ascent') : undefined;
    const descent = !standard ? descriptor?.number('Descent') : undefined;
    this.ascent = ascent && ascent > 0 ? ascent : this.#metrics.record.ascender;
    this.descent = descent && descent < 0 ? descent : this.#metrics.record.descender;
  }

  readonly ascent: number;
  readonly descent: number;

  canEncode(text: string): boolean {
    for (const ch of text) if (!this.encoding.has(ch.codePointAt(0)!)) return false;
    return true;
  }

  encode(text: string): Uint8Array {
    const codes: number[] = [];
    for (const ch of text) {
      const code = this.encoding.get(ch.codePointAt(0)!);
      if (code === undefined)
        throw new Error(`The font ${this.resourceName} cannot encode "${ch}"`);
      codes.push(code);
    }
    return Uint8Array.from(codes);
  }

  widthOfTextAtSize(text: string, size: number): number {
    const codes = this.encode(text);
    let total = 0;
    if (this.#widths) {
      for (const code of codes) {
        const w = this.#widths[code - this.#firstChar];
        total += Number.isFinite(w) ? w : this.#missingWidth;
      }
    } else {
      total = this.#metrics.advance(Array.from(codes));
    }
    return (total * size) / 1000;
  }

  show(text: string): string {
    return `${hexString(this.encode(text))} Tj`;
  }

  isRightToLeft(): boolean {
    return false;
  }
}

/** A font the caller embedded (a TrueType font that has the glyphs, Arabic shaping included). */
export class CallerFont implements AppearanceFont {
  readonly ascent: number;
  readonly descent: number;

  constructor(
    readonly resourceName: string,
    readonly font: PdfFont
  ) {
    this.ascent = font.heightAtSize(1000, { descender: false });
    this.descent = this.ascent - font.heightAtSize(1000);
  }

  get resource(): PdfObject {
    return this.font.ref;
  }

  canEncode(text: string): boolean {
    try {
      this.font.encodeText(text);
      this.font.widthOfTextAtSize(text, 10);
      return true;
    } catch {
      return false;
    }
  }

  widthOfTextAtSize(text: string, size: number): number {
    return this.font.widthOfTextAtSize(text, size);
  }

  show(text: string, size: number): string {
    if (this.font.showText) return this.font.showText(text, size);
    return `${hexString(this.font.encodeText(text))} Tj`;
  }

  isRightToLeft(text: string): boolean {
    return RTL.test(text);
  }
}

/**
 * An embedded TrueType font: lines are shaped (Arabic joining forms, ligatures, marks) and
 * laid out in visual order by the font's shaper, then shown with positioned glyphs.
 */
export class EmbeddedFont implements AppearanceFont {
  readonly ascent: number;
  readonly descent: number;

  constructor(
    readonly resourceName: string,
    readonly font: TrueTypeFont
  ) {
    this.ascent = font.heightAtSize(1000, { descender: false });
    this.descent = this.ascent - font.heightAtSize(1000);
  }

  get resource(): PdfObject {
    return this.font.ref;
  }

  canEncode(text: string): boolean {
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      if (cp < 0x20 || (cp >= 0x200b && cp <= 0x200f)) continue;
      if (this.font.font.glyphForCodePoint(cp) === 0) return false;
    }
    return true;
  }

  widthOfTextAtSize(text: string, size: number): number {
    return this.font.widthOfTextAtSize(text, size);
  }

  show(text: string, size: number, rightToLeft?: boolean): string {
    return this.font.showText(text, size, {
      direction: rightToLeft ? TextDirection.Rtl : TextDirection.Auto,
    });
  }

  isRightToLeft(text: string): boolean {
    return this.font.layout(text).direction === TextDirection.Rtl;
  }

  finalize(): void {
    this.font.finalize();
  }
}

const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;

function hexString(bytes: Uint8Array): string {
  return PdfHexString.fromBytes(bytes).toString();
}

/**
 * The appearance font for a /DA font name, looked up in /DR. When /DR has no such font, a
 * standard font of that name (or Helvetica) is added to /DR so viewers that regenerate agree.
 */
export function resolveAppearanceFont(
  context: PdfContext,
  dr: PdfDict | undefined,
  name: string,
  addToDr?: () => PdfDict
): FontResolution {
  const fonts = dr?.lookupMaybe('Font', PdfDict);
  const entry = fonts?.get(name);
  const dict = context.lookupMaybe(entry, PdfDict);
  if (dict && entry) {
    const subtype = dict.name('Subtype');
    if (subtype === 'Type0' || subtype === 'Type3') {
      return {
        font: undefined,
        reason: `The form font /${name} is a ${subtype} font, which generated appearances do not support`,
      };
    }
    const standard =
      standardFontFor(dict.name('BaseFont')) ??
      (dict.has('Widths') ? undefined : standardFontFor(name));
    return {
      font: new SimpleFont(name, entry, simpleEncoding(context, dict, standard), standard, dict),
    };
  }
  const standard = standardFontFor(name) ?? StandardFontName.Helvetica;
  const symbolic =
    standard === StandardFontName.Symbol || standard === StandardFontName.ZapfDingbats;
  const created = context.obj({
    Type: 'Font',
    Subtype: 'Type1',
    BaseFont: standard,
    Encoding: symbolic ? undefined : 'WinAnsiEncoding',
  });
  const ref = context.register(created);
  if (addToDr) {
    const target = addToDr();
    let fontDict = target.lookupMaybe('Font', PdfDict);
    if (!fontDict) {
      fontDict = context.obj({});
      target.set('Font', fontDict);
    }
    fontDict.set(name, ref);
  }
  return {
    font: new SimpleFont(
      name,
      ref,
      symbolic ? symbolicEncoding(standard) : new Map(encodingFor(standard)),
      standard,
      undefined
    ),
  };
}

/**
 * Symbol and ZapfDingbats by Unicode, plus their codes as characters: /MK /CA captions name the
 * glyph by its code ("4" is the check mark), as the format specifies.
 */
function symbolicEncoding(font: StandardFontName): Map<number, number> {
  const map = new Map<number, number>(encodingFor(font));
  const metrics = StandardFontMetrics.of(font);
  for (let code = 0x20; code < 0x100; code++)
    if (metrics.encoded[code] && !map.has(code)) map.set(code, code);
  return map;
}

/** The appearance font for a font the caller supplies; embedded TrueType fonts are shaped. */
export function appearanceFontFor(resourceName: string, font: PdfFont): AppearanceFont {
  return font instanceof TrueTypeFont
    ? new EmbeddedFont(resourceName, font)
    : new CallerFont(resourceName, font);
}
