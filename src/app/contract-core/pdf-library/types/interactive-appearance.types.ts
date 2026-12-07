import type { PdfObject } from '../objects';
import type { BorderStyle } from '../enums/interactive-border-style.enum';
import type { TextAlignment } from '../enums/interactive-text-alignment.enum';
import type { WidgetRotation } from '../enums/interactive-widget-rotation.enum';

export interface DefaultAppearance {
  fontName?: string;
  /** 0 means auto size. */
  fontSize: number;
  /** Colour components of the text (1 gray, 3 RGB, 4 CMYK). */
  color: number[];
}

/** The widget's box in its own (rotated) space, with background, border and rotation. */
export interface WidgetGeometry {
  width: number;
  height: number;
  rotation: WidgetRotation;
  borderWidth: number;
  borderStyle: BorderStyle | string;
  background?: number[];
  border?: number[];
}

export interface TextAppearanceOptions {
  multiline?: boolean;
  /** Comb fields: the number of cells (/MaxLen). */
  comb?: number;
  password?: boolean;
  alignment?: TextAlignment;
}

/** A font generated appearances draw with. */
export interface AppearanceFont {
  /** The key the appearance stream's /Font resources use for it. */
  readonly resourceName: string;
  /** The font dictionary (or a reference to it) for those resources. */
  readonly resource: PdfObject;
  /** Thousandths of the size above the baseline (ascent) and below it (descent, negative). */
  readonly ascent: number;
  readonly descent: number;
  canEncode(text: string): boolean;
  widthOfTextAtSize(text: string, size: number): number;
  /** Operators that show one line at the current text position, the font already set at `size`. */
  show(text: string, size: number, rightToLeft?: boolean): string;
  /** Whether the line runs right to left (Arabic, Hebrew). */
  isRightToLeft(text: string): boolean;
  /** Writes the font program for the glyphs used so far (embedded fonts). */
  finalize?(): void;
}

export interface ResolvedFont {
  font: AppearanceFont;
}

export interface UnresolvedFont {
  font: undefined;
  reason: string;
}

export type FontResolution = ResolvedFont | UnresolvedFont;
