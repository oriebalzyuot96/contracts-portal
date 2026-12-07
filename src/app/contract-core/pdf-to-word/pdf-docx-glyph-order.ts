import type { GlyphCluster, StyledSpan } from '@contract-core/pdf-library/models/content-styled-span.model';
import { standardArabic } from '../pdf-editor/pdf-text-edit';
import { type PageTextItem } from '../pdf-editor/models/text-edit-page-text-item.model';

export const ARABIC_CLUSTER = /^[؀-ۿݐ-ݿ]{2,}$/;
/** A letter that never joins the one after it, so no ligature can start with it in reading order. */
const STARTS_UNJOINED = /^[اأإآٱدذرزوؤة]./;

/**
 * The fonts whose ligature glyphs carry their letters in drawing order rather than reading order:
 * some producers write "ال" for the lam-alef glyph, which no reading order can start with. Told
 * font by font, since an edited PDF mixes the original producer's text with the editor's own.
 */
export function drawingOrderFonts(styles: readonly ({ spans: readonly StyledSpan[] } | undefined)[]): Set<string> {
  const fonts = new Set<string>();
  for (const page of styles)
    for (const span of page?.spans ?? [])
      if (
        !fonts.has(span.look.family) &&
        span.clusters?.some(c => {
          const text = standardArabic(c.text);
          return ARABIC_CLUSTER.test(text) && STARTS_UNJOINED.test(text);
        })
      )
        fonts.add(span.look.family);
  return fonts;
}

export const NO_FONTS: ReadonlySet<string> = new Set();

const reversed = (text: string): string => [...text].reverse().join('');

/**
 * The ligature glyphs under an item spelled in reading order. pdf.js reverses a right-to-left run
 * letter by letter, which turns a glyph that stands for several letters backwards ("يب" for "بي").
 */
export function withClustersInOrder(item: PageTextItem, clusters: readonly GlyphCluster[]): PageTextItem {
  if (item.dir !== 'rtl') return item;
  let text = item.text;
  for (const cluster of clusters) {
    const cx = cluster.box.x + cluster.box.width / 2;
    const cy = cluster.box.y + cluster.box.height / 2;
    if (cx < item.x || cx > item.x + item.width || cy < item.y - 1 || cy > item.y + item.height + 1) continue;
    const from = reversed(cluster.text);
    const to = cluster.text;
    const at = occurrenceNear(text, from, ((item.x + item.width - cx) / Math.max(item.width, 1)) * [...text].length);
    if (at >= 0) text = text.slice(0, at) + to + text.slice(at + from.length);
  }
  return text === item.text ? item : { ...item, text };
}

/**
 * Where in the text the occurrence of `wanted` closest to `index` starts, or -1. The same two
 * letters often stand both as a ligature glyph and as two plain glyphs in one run ("الصلاحيات"
 * read as "الصالحيات"), so only the occurrence under the glyph may be turned round.
 */
function occurrenceNear(text: string, wanted: string, index: number): number {
  let best = -1;
  for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1))
    if (best < 0 || Math.abs(at - index) < Math.abs(best - index)) best = at;
  return best;
}
