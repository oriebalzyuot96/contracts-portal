/**
 * Tab order of the widgets added to a page. The page's /Annots array is the order: widgets with
 * an explicit tab index first (ascending), the rest in reading order. /Tabs is set to /R (row
 * order) when the reading order alone decides and is left to right, which every viewer honours;
 * otherwise to /A (annotation array order, PDF 2.0), which older viewers treat as unspecified
 * and so also follow the array.
 */
import { PdfArray, PdfName, PdfRef } from '../objects';
import type { PdfPage } from '../page';
import { ReadingDirection } from '../enums/form-builder-reading-direction.enum';
import type { TabStop } from '../types/form-builder-tab-order.types';

/** Reading order: rows from the top, each row from its leading edge. */
export function readingOrder<T extends TabStop>(
  stops: readonly T[],
  direction: ReadingDirection
): T[] {
  const byTop = [...stops].sort((a, b) => a.rect.y - b.rect.y || a.sequence - b.sequence);
  const rows: T[][] = [];
  let rowTop = 0;
  let rowHeight = 0;
  for (const stop of byTop) {
    const row = rows[rows.length - 1];
    if (row && stop.rect.y < rowTop + rowHeight / 2) {
      row.push(stop);
      continue;
    }
    rows.push([stop]);
    rowTop = stop.rect.y;
    rowHeight = stop.rect.height;
  }
  const rtl = direction === ReadingDirection.Rtl;
  const lead = (stop: T) => (rtl ? -(stop.rect.x + stop.rect.width) : stop.rect.x);
  return rows.flatMap(row => row.sort((a, b) => lead(a) - lead(b) || a.sequence - b.sequence));
}

/** Explicit tab indices first (ties in the order given), then the rest in reading order. */
export function tabOrder<T extends TabStop>(stops: readonly T[], direction: ReadingDirection): T[] {
  const explicit = stops
    .filter(stop => stop.tabIndex !== undefined)
    .sort((a, b) => a.tabIndex! - b.tabIndex! || a.sequence - b.sequence);
  const implicit = stops.filter(stop => stop.tabIndex === undefined);
  return [...explicit, ...readingOrder(implicit, direction)];
}

/** The /Tabs value for a page whose new widgets are these stops. */
export function tabsEntry(stops: readonly TabStop[], direction: ReadingDirection): string {
  const explicit = stops.some(stop => stop.tabIndex !== undefined);
  return explicit || direction === ReadingDirection.Rtl ? 'A' : 'R';
}

/** Appends the widgets to the page's /Annots in tab order and sets /Tabs. */
export function applyTabOrder<T extends TabStop & { readonly ref: PdfRef }>(
  page: PdfPage,
  stops: readonly T[],
  direction: ReadingDirection
): void {
  if (!stops.length) return;
  let annots = page.node.lookupMaybe('Annots', PdfArray);
  if (!annots) {
    annots = new PdfArray(page.context);
    page.node.set('Annots', annots);
  }
  for (const stop of tabOrder(stops, direction)) annots.push(stop.ref);
  const wanted = tabsEntry(stops, direction);
  if (!page.node.has('Tabs') || wanted === 'A') page.node.set('Tabs', PdfName.of(wanted));
  const raw = page.node.get('Annots');
  if (raw instanceof PdfRef) page.context.markDirty(raw.objectNumber);
  page.context.markDirty(page.ref.objectNumber);
}
