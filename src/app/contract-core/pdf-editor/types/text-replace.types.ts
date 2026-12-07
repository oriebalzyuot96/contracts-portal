import type { StandardFontName } from '@contract-core/pdf-library';
import type { TextAlign } from '../enums/text-align.enum';
import type { PdfRect } from '../models/geometry-pdf-rect.model';
import type { OverlayTextMode } from '../enums/text-replace-overlay-text-mode.enum';
import type { TextFontFile } from '../enums/text-replace-text-font-file.enum';

/**
 * A box's text written into the page as text, so it can be selected, searched and read out.
 * `rect` is in PDF points from the shown page's top-left corner, like the box.
 */
export interface OverlayText {
  readonly mode: OverlayTextMode;
  /** The TrueType font file the text is embedded with; unused when `standardFont` is set. */
  readonly font: Uint8Array;
  /** Draws the text with this PDF standard font (nothing embedded) instead of `font`. */
  readonly standardFont?: StandardFontName;
  readonly text: string;
  readonly rect: PdfRect;
  readonly size: number;
  readonly lineHeight: number;
  readonly color: { readonly r: number; readonly g: number; readonly b: number };
  readonly rtl: boolean;
  readonly align: TextAlign;
  readonly indent: number;
  /** Shown text wraps inside the rect instead of falling back to a picture when a line is too long. */
  readonly wrap?: boolean;
  /** Shown text that is wider than the rect is made smaller to fit, instead of falling back to a picture or wrapping. */
  readonly fit?: boolean;
  /** The text turns with its shape: degrees clockwise about (cx, cy), in the same shown-page points as `rect`. */
  readonly turn?: { readonly degrees: number; readonly cx: number; readonly cy: number };
}

/** Filled in while an overlay edit is written: how many lines kept their old text in the file. */
export interface TextEraseReport {
  notRemoved: number;
}

/** Loads a font file edited text is written in. */
export type TextFontLoader = (file: TextFontFile) => Promise<Uint8Array>;
