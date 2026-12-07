import type { Rect } from '../page';
import type { TextDirection } from '../enums/content-text-direction.enum';
import type { Point, Quad } from './content-geometry.types';

export interface TextGlyph {
  /** The glyph's text after normalization (ligatures and Arabic presentation forms expanded). */
  readonly text: string;
  readonly quad: Quad;
  readonly origin: Point;
  /** Font size as seen on the page. */
  readonly size: number;
  /** Baseline angle on the page, in degrees (0 = left to right). */
  readonly angle: number;
  readonly fontName: string;
  /** Index of the text item (the showing operator) the glyph belongs to. */
  readonly item: number;
  readonly isSpace: boolean;
  /** The text came from the embedded font program, not from a ToUnicode map or an encoding. */
  readonly recovered?: boolean;
  /**
   * The glyph stands for several right-to-left characters written in visual order (a ligature in
   * a font made for pdf.js); `text` keeps that order and lines and items reverse it.
   */
  readonly visualOrder?: boolean;
}

export interface TextItem {
  /** The item's text in logical order. */
  readonly text: string;
  readonly dir: TextDirection;
  /** Origin of the first glyph shown (the item's start on the baseline, as pdf.js reports it). */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fontSize: number;
  readonly fontName: string;
  readonly angle: number;
  readonly bbox: Rect;
}

export interface TextWord {
  readonly text: string;
  readonly quad: Quad;
  readonly bbox: Rect;
  /** Indices of the glyphs the word is made of. */
  readonly glyphs: readonly number[];
}

export interface TextLine {
  /** The line in logical order. */
  readonly text: string;
  readonly dir: TextDirection;
  readonly angle: number;
  readonly quad: Quad;
  readonly bbox: Rect;
  readonly words: TextWord[];
  /** For each character of `text`, the glyph it came from (-1 for spaces inserted for gaps). */
  readonly charGlyphs: readonly number[];
}

export interface FontSizeStats {
  readonly min: number;
  readonly max: number;
  readonly median: number;
}

export interface FontWeightStats {
  /** Share of characters set in a bold font (by font name). */
  readonly boldRatio: number;
  readonly bold: boolean;
}

/** A paragraph-like block in reading order: lines of one column with uniform spacing and size. */
export interface TextBlock {
  /** The block's lines joined with newlines, each in logical order. */
  readonly text: string;
  readonly dir: TextDirection;
  readonly angle: number;
  readonly bbox: Rect;
  readonly lines: TextLine[];
  readonly fontSize: FontSizeStats;
  readonly fontWeight: FontWeightStats;
  readonly fontNames: string[];
}

export interface PageText {
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  readonly items: TextItem[];
  readonly glyphs: TextGlyph[];
  /** Lines in top-to-bottom order of the displayed page. */
  readonly lines: TextLine[];
  /** Blocks in reading order (columns detected, right-to-left column order for Arabic pages). */
  readonly blocks: TextBlock[];
  /**
   * The page's text in reading order: block by block (a column or a table cell before the next),
   * each block's lines joined with newlines.
   */
  readonly text: string;
  /** Raw baseline lines joined with newlines (cells and columns sharing a baseline are one line). */
  readonly lineText: string;
  readonly warnings: string[];
}

export interface ExtractOptions {
  /** Gap that becomes a space, as a fraction of the font size. */
  spaceThreshold?: number;
}

export interface FindOptions {
  caseSensitive?: boolean;
  /** Ignore Arabic harakat, tatweel and Latin accents (default true). */
  ignoreDiacritics?: boolean;
  wholeWord?: boolean;
  /** Pages to search (all by default). */
  pages?: readonly number[];
}

export interface TextMatch {
  readonly pageIndex: number;
  readonly text: string;
  /** One quad per line the match spans, in PDF user space. */
  readonly quads: Quad[];
  readonly rects: Rect[];
  /** The quads as a /QuadPoints array for a highlight annotation. */
  readonly quadPoints: number[];
}
