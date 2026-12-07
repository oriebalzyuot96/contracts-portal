import type { PdfRect } from '../models/geometry-pdf-rect.model';
import type { Signal, WritableSignal } from '@angular/core';
import type { Point, Quad } from '@contract-core/pdf-library/content';
import type { PdfFindOptions } from '../models/find-pdf-find-options.model';
import type { PdfFindStatus } from '../models/find-pdf-find-status.model';
import type { PdfPageMatches } from '../models/find-pdf-page-matches.model';

export interface FoldOptions {
  readonly matchCase?: boolean;
  /** Keep harakat and accents significant. */
  readonly matchDiacritics?: boolean;
}

export interface FoldedText {
  readonly folded: string;
  /** For each character of `folded`, its index in the original text. */
  readonly map: readonly number[];
}

export interface SearchOptions extends FoldOptions {
  readonly wholeWord?: boolean;
}

/** A box on the shown page, as shares of its width and height from the top-left corner. */
export interface HitBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface SearchHit {
  /** 0-based page. */
  readonly page: number;
  /** The text matched, as the page has it. */
  readonly text: string;
  /** The line (or lines) the match is on, for copying. */
  readonly context: string;
  /** One quad per line the match spans, in PDF user space; empty for a hit read through pdf.js. */
  readonly quads: readonly Quad[];
  /** The same areas on the shown page, to draw the highlight. */
  readonly boxes: readonly HitBox[];
}

/** A page's text and how to place a point of it on the shown page. */
export interface SearchablePage {
  readonly width: number;
  readonly height: number;
  /** The lines of the page in reading order. */
  readonly lines: readonly SearchableLine[];
  /** A glyph's quad by its index. */
  quadOf(glyph: number): Quad;
  toView(point: Point): Point;
}

export interface SearchableLine {
  readonly text: string;
  /** The same line with its ligature glyphs' letters the other way round; null when none. */
  readonly alternate: string | null;
  /** For each character of `text`, the glyph it came from (-1 for an inserted space). */
  readonly charGlyphs: readonly number[];
}

export interface PdfSearchRequest {
  readonly again?: boolean;
  readonly previous?: boolean;
  readonly refresh?: boolean;
}

/**
 * What the editor's search bar reads and drives. The viewer's own search and the library-backed
 * one both have this shape, so either can sit behind the bar.
 */
export interface PdfSearchSource {
  readonly find: Signal<PdfFindStatus>;
  readonly findOptions: WritableSignal<PdfFindOptions>;
  readonly pageMatches: Signal<readonly PdfPageMatches[]>;
  readonly findProgress: Signal<number>;
  /** The page in view, 0-based. */
  readonly currentPage: Signal<number>;
  /**
   * `again` steps to the next (or, with `previous`, the previous) hit; `refresh` searches the same
   * query again after the text changed, keeping the place in the list.
   */
  search(query: string, options?: PdfSearchRequest): void;
  clearSearch(): void;
  goToPage(pageIndex: number): void;
}

/** A glyph, a line and a page as the library's extraction gives them (the parts used here). */
export interface ExtractedGlyph {
  readonly text: string;
  readonly quad: Quad;
}

export interface ExtractedLine {
  readonly text: string;
  readonly charGlyphs: readonly number[];
}

export interface ExtractedPage {
  readonly width: number;
  readonly height: number;
  readonly lines: readonly ExtractedLine[];
  readonly glyphs: readonly ExtractedGlyph[];
}

/** Part of a page, in points from its top-left corner. */
export interface CoveredArea {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** One area to redact: the page and the rectangle on the shown page, in points. */
export interface HitRedaction {
  readonly page: number;
  readonly rect: PdfRect;
}
