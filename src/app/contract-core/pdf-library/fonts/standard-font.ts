import type { PdfRef } from '../objects';
import type { PdfFont } from '../types/page.types';
import { encodingFor, StandardFontMetrics } from './standard-fonts';
import { StandardFontName } from '../enums/fonts-standard-font-name.enum';

/** A standard font as a drawing font: WinAnsi (or its built-in encoding) and AFM metrics. */
export class StandardFont implements PdfFont {
  constructor(
    readonly name: StandardFontName,
    readonly ref: PdfRef,
    readonly metrics: StandardFontMetrics
  ) {}

  encodeText(text: string): Uint8Array {
    return Uint8Array.from(this.metrics.encode(text));
  }

  widthOfTextAtSize(text: string, size: number): number {
    return this.metrics.widthOfTextAtSize(text, size);
  }

  heightAtSize(size: number, options?: { descender?: boolean }): number {
    return this.metrics.heightAtSize(size, options);
  }

  /** The code the font draws a Unicode character with, or undefined. */
  codeFor(char: string): number | undefined {
    return encodingFor(this.name).get(char.codePointAt(0)!);
  }
}
