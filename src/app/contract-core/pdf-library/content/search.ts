/** Search with quads to highlight, and conversions between user space and the displayed page. */
import type { PdfDocument } from '../document';
import type { PdfPage } from '../page';
import { storeOf } from './extract';
import { apply, invert, quadBounds, viewMatrix, type Point, type Quad } from './geometry';
import { storeUnion } from './layout';
import { cachedPageText } from './text-cache';
import type { FindOptions, PageText, TextMatch } from '../types/content-text.types';

const DIACRITIC = /[̀-ًͯ-ٰٟـۖ-ۭ]/;

function foldChar(ch: string, options: FindOptions): string {
  let out = ch;
  if (options.ignoreDiacritics ?? true) {
    out = out.normalize('NFD');
    let kept = '';
    for (const c of out) if (!DIACRITIC.test(c)) kept += c;
    out = kept;
  }
  if (/\s/.test(out)) out = ' ';
  return options.caseSensitive ? out : out.toLowerCase();
}

/** A searchable form of text, with each folded character's index in the original. */
export function foldText(
  text: string,
  options: FindOptions = {}
): { folded: string; map: number[] } {
  let folded = '';
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const f = foldChar(text[i], options);
    for (const c of f) {
      if (c === ' ' && folded.endsWith(' ')) continue;
      folded += c;
      map.push(i);
    }
  }
  return { folded, map };
}

/** QuadPoints order (top-left, top-right, bottom-left, bottom-right) of a quad. */
export function toQuadPoints(quad: Quad): number[] {
  const [bl, br, tr, tl] = quad;
  return [tl.x, tl.y, tr.x, tr.y, bl.x, bl.y, br.x, br.y];
}

/** Matches of `query` in one page's text. */
export function findInPage(
  pageText: PageText,
  query: string,
  pageIndex: number,
  options: FindOptions = {}
): TextMatch[] {
  const needle = foldText(query.trim(), options).folded;
  if (!needle) return [];
  const store = storeOf(pageText);
  const chars: { line: number; glyph: number }[] = [];
  let joined = '';
  pageText.lines.forEach((line, li) => {
    if (li) {
      joined += ' ';
      chars.push({ line: -1, glyph: -1 });
    }
    joined += line.text;
    for (let k = 0; k < line.text.length; k++) chars.push({ line: li, glyph: line.charGlyphs[k] });
  });
  const { folded, map } = foldText(joined, options);
  const matches: TextMatch[] = [];
  const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  for (let at = folded.indexOf(needle); at >= 0; at = folded.indexOf(needle, at + 1)) {
    if (options.wholeWord && (isWordChar(folded[at - 1]) || isWordChar(folded[at + needle.length])))
      continue;
    const startChar = map[at];
    const endChar = map[at + needle.length - 1];
    const perLine = new Map<number, Set<number>>();
    for (let c = startChar; c <= endChar; c++) {
      const { line, glyph } = chars[c];
      if (line < 0 || glyph < 0) continue;
      let set = perLine.get(line);
      if (!set) perLine.set(line, (set = new Set()));
      set.add(glyph);
    }
    const quads: Quad[] = [];
    for (const [line, set] of perLine)
      quads.push(storeUnion(store, [...set], 0, set.size, pageText.lines[line].angle));
    if (!quads.length) continue;
    matches.push({
      pageIndex,
      text: joined.slice(startChar, endChar + 1),
      quads,
      rects: quads.map(q => quadBounds(q)),
      quadPoints: quads.flatMap(toQuadPoints),
    });
  }
  return matches;
}

/**
 * Every match of `query` in the document, page by page, with quads to highlight. Page text is
 * cached per document (see `text-cache.ts`) and read again when a page's content changes.
 */
export function findText(doc: PdfDocument, query: string, options: FindOptions = {}): TextMatch[] {
  const pages = options.pages ?? doc.getPageIndices();
  const out: TextMatch[] = [];
  for (const index of pages)
    out.push(...findInPage(cachedPageText(doc, doc.getPage(index)), query, index, options));
  return out;
}

/** Maps a point of PDF user space to the page as displayed (top-left origin, rotation applied, in points). */
export function toViewSpace(page: PdfPage, point: Point): Point {
  return apply(viewMatrix(page.getCropBox(), page.getRotation().angle), point.x, point.y);
}

/** Maps a point of the displayed page back to PDF user space. */
export function fromViewSpace(page: PdfPage, point: Point): Point {
  const inverse = invert(viewMatrix(page.getCropBox(), page.getRotation().angle))!;
  return apply(inverse, point.x, point.y);
}
