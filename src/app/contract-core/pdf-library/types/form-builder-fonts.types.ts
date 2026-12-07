import type { PdfRef } from '../objects';

/** A font as appearance streams use it: its /DR name, metrics and text-showing operators. */
export interface FormFont {
  /** The key under the form's /DR /Font, as named in /DA and in appearance resources. */
  readonly resourceName: string;
  readonly ref: PdfRef;
  /** Ascender and descender (negative) in thousandths of the font size. */
  readonly ascent: number;
  readonly descent: number;
  /** True for the supplied TrueType font (shaped, bidirectional text). */
  readonly complex: boolean;
  canEncode(text: string): boolean;
  widthOf(text: string, size: number): number;
  /** Operators showing one line at the current text position. */
  show(text: string, size: number): string;
}

/** The font chosen for a field and whether its text can be drawn at all. */
export interface FontChoice {
  readonly font: FormFont;
  /** False when no available font has the glyphs: the viewer must draw the value. */
  readonly drawable: boolean;
}
