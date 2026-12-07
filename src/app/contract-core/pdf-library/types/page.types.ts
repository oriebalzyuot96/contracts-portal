import type { PdfContext } from '../context';
import type { Degrees, PdfColor } from './graphics.types';
import type { PdfRef } from '../objects';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A font that can be drawn with: its resource and how text is written and measured in it. */
export interface PdfFont {
  readonly name: string;
  readonly ref: PdfRef;
  /** The bytes of a text string in this font, ready for `Tj`; may reorder and shape text (Arabic). */
  encodeText(text: string): Uint8Array;
  widthOfTextAtSize(text: string, size: number): number;
  heightAtSize(size: number, options?: { descender?: boolean }): number;
  /** Text-showing operators for one line (shaped, with kerning and mark positioning); `Tj` of encodeText when absent. */
  showText?(text: string, size: number): string;
}

/** What a page needs from its document. */
export interface PageHost {
  readonly context: PdfContext;
  /** The shared `q` and `Q` streams that wrap a page's existing content before drawing on it. */
  graphicsStateWrappers(): [PdfRef, PdfRef];
  /** Helvetica, for text drawn without a font. */
  defaultFont(): PdfFont;
}

export interface DrawTextOptions {
  /** Helvetica when left out. */
  font?: PdfFont;
  size?: number;
  x?: number;
  y?: number;
  color?: PdfColor;
  lineHeight?: number;
  rotate?: Degrees;
  xSkew?: Degrees;
  ySkew?: Degrees;
  opacity?: number;
}

export interface DrawImageOptions {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotate?: Degrees;
  xSkew?: Degrees;
  ySkew?: Degrees;
  opacity?: number;
}

export interface DrawLineOptions {
  start: { x: number; y: number };
  end: { x: number; y: number };
  thickness?: number;
  color?: PdfColor;
  dashArray?: number[];
  dashPhase?: number;
  lineCap?: 0 | 1 | 2;
  opacity?: number;
}

export interface DrawRectangleOptions {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotate?: Degrees;
  xSkew?: Degrees;
  ySkew?: Degrees;
  borderWidth?: number;
  color?: PdfColor;
  borderColor?: PdfColor;
  borderDashArray?: number[];
  borderDashPhase?: number;
  opacity?: number;
  borderOpacity?: number;
}
