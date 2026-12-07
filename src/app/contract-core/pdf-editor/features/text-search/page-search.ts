import type { Point, Quad } from '@contract-core/pdf-library/content';
import type { FallbackTextRun, PdfPageSize } from '../../types/pdf-feature-host.types';
import { findOccurrences, foldForSearch } from './search-fold.util';
import type {
  ExtractedLine,
  ExtractedPage,
  HitBox,
  SearchablePage,
  SearchHit,
  SearchOptions,
} from '../../types/text-search.types';
import type { Bounds } from '../../models/text-search-bounds.model';
import type { Joined } from '../../models/text-search-joined.model';

const RTL_TEXT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
function grow(bounds: Bounds | undefined, point: Point): Bounds {
  if (!bounds) return { minX: point.x, minY: point.y, maxX: point.x, maxY: point.y };
  bounds.minX = Math.min(bounds.minX, point.x);
  bounds.minY = Math.min(bounds.minY, point.y);
  bounds.maxX = Math.max(bounds.maxX, point.x);
  bounds.maxY = Math.max(bounds.maxY, point.y);
  return bounds;
}

function clampShare(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function box(bounds: Bounds, size: PdfPageSize): HitBox {
  const left = clampShare(bounds.minX / size.width);
  const top = clampShare(bounds.minY / size.height);
  return {
    left,
    top,
    width: clampShare(bounds.maxX / size.width) - left,
    height: clampShare(bounds.maxY / size.height) - top,
  };
}

/**
 * A line with the letters of each right-to-left ligature glyph (lam-alef, seen-reh) turned
 * round. The library returns such glyphs in typing order for files that map them in drawing
 * order (ours, and most writers); files that map them in typing order come out reversed, so the
 * turned line is kept as a second spelling for search.
 */
export function withLigaturesTurned(line: ExtractedLine): string {
  let out = '';
  let index = 0;
  while (index < line.text.length) {
    const glyph = line.charGlyphs[index] ?? -1;
    let end = index + 1;
    while (glyph >= 0 && end < line.text.length && line.charGlyphs[end] === glyph) end++;
    const piece = line.text.slice(index, end);
    out += piece.length > 1 && RTL_TEXT.test(piece) ? [...piece].reverse().join('') : piece;
    index = end;
  }
  return out;
}

/** A page as the library extracted it, ready to search. */
export function toSearchablePage(
  text: ExtractedPage,
  toView: (point: Point) => Point
): SearchablePage {
  return {
    width: text.width,
    height: text.height,
    lines: text.lines.map(line => {
      const turned = withLigaturesTurned(line);
      return {
        text: line.text,
        alternate: turned === line.text ? null : turned,
        charGlyphs: line.charGlyphs,
      };
    }),
    quadOf: glyph => text.glyphs[glyph].quad,
    toView,
  };
}
function join(page: SearchablePage, alternate: boolean): Joined {
  let text = '';
  const lineOf: number[] = [];
  const glyphOf: number[] = [];
  page.lines.forEach((line, lineIndex) => {
    if (lineIndex) {
      text += ' ';
      lineOf.push(-1);
      glyphOf.push(-1);
    }
    const lineText = alternate ? (line.alternate ?? line.text) : line.text;
    text += lineText;
    for (let index = 0; index < lineText.length; index++) {
      lineOf.push(lineIndex);
      glyphOf.push(line.charGlyphs[index] ?? -1);
    }
  });
  return { text, lineOf, glyphOf };
}

/** Matches of `query` in a page read by the PDF library, with quads and boxes to highlight. */
export function searchPage(
  page: SearchablePage,
  pageIndex: number,
  query: string,
  options: SearchOptions = {}
): SearchHit[] {
  const needle = foldForSearch(query.trim(), options).folded;
  if (!needle) return [];
  const variants = [join(page, false)];
  if (page.lines.some(line => line.alternate !== null)) variants.push(join(page, true));
  const found = new Map<number, SearchHit>();
  for (const joined of variants) {
    const { folded, map } = foldForSearch(joined.text, options);
    for (const at of findOccurrences(folded, needle, !!options.wholeWord)) {
      const start = map[at];
      const end = map[at + needle.length - 1];
      if (found.has(start)) continue;
      const userBounds = new Map<number, Bounds>();
      const viewBounds = new Map<number, Bounds>();
      for (let index = start; index <= end; index++) {
        const line = joined.lineOf[index];
        const glyph = joined.glyphOf[index];
        if (line < 0 || glyph < 0) continue;
        for (const corner of page.quadOf(glyph)) {
          userBounds.set(line, grow(userBounds.get(line), corner));
          viewBounds.set(line, grow(viewBounds.get(line), page.toView(corner)));
        }
      }
      if (!viewBounds.size) continue;
      const lines = [...viewBounds.keys()];
      found.set(start, {
        page: pageIndex,
        text: joined.text.slice(start, end + 1),
        context: lines
          .map(
            line =>
              (joined === variants[0] ? page.lines[line].text : page.lines[line].alternate) ?? ''
          )
          .join('\n'),
        quads: lines.map((line): Quad => {
          const b = userBounds.get(line)!;
          return [
            { x: b.minX, y: b.minY },
            { x: b.maxX, y: b.minY },
            { x: b.maxX, y: b.maxY },
            { x: b.minX, y: b.maxY },
          ];
        }),
        boxes: lines.map(line => box(viewBounds.get(line)!, page)),
      });
    }
  }
  return [...found.entries()].sort((a, b) => a[0] - b[0]).map(([, hit]) => hit);
}

/**
 * Matches of `query` in a page read through the viewer (pdf.js), for pages the library cannot
 * read. A hit inside a left-to-right run is boxed by its share of the run; in a right-to-left
 * run the whole run is boxed, since its letters are not laid out in typing order.
 */
export function searchFallbackRuns(
  runs: readonly FallbackTextRun[],
  size: PdfPageSize,
  pageIndex: number,
  query: string,
  options: SearchOptions = {}
): SearchHit[] {
  const needle = foldForSearch(query.trim(), options).folded;
  if (!needle) return [];
  const hits: SearchHit[] = [];
  for (const run of runs) {
    const { folded, map } = foldForSearch(run.text, options);
    for (const at of findOccurrences(folded, needle, !!options.wholeWord)) {
      const start = map[at];
      const end = map[at + needle.length - 1] + 1;
      const length = Math.max(1, run.text.length);
      const whole = RTL_TEXT.test(run.text);
      const from = whole ? 0 : start / length;
      const to = whole ? 1 : end / length;
      hits.push({
        page: pageIndex,
        text: run.text.slice(start, end),
        context: run.text,
        quads: [],
        boxes: [
          box(
            {
              minX: run.x + run.width * from,
              minY: run.y,
              maxX: run.x + run.width * to,
              maxY: run.y + run.height,
            },
            size
          ),
        ],
      });
    }
  }
  return hits;
}
