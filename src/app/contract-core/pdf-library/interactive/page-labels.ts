/** Page labels (ISO 32000-1 12.4.2): the /PageLabels number tree, read and written. */
import type { PdfDocument } from '../document';
import { PdfDict, PdfName, PdfNumber, PdfString } from '../objects';
import { textOf } from './shared';
import { readNumberTree, writeNumberTree } from './trees';
import { PageLabelStyle } from '../enums/interactive-page-label-style.enum';
import type { PageLabelRange, PageLabelReadResult } from '../types/interactive-page-labels.types';

/** Above this, roman numerals and letters fall back to decimal (they would grow without bound). */
const MAX_SYMBOLIC = 100_000;
const STYLES: readonly string[] = Object.values(PageLabelStyle).filter(
  s => s !== PageLabelStyle.None
);

export function readPageLabelRanges(doc: PdfDocument): PageLabelReadResult {
  const root = doc.catalog.get('PageLabels');
  if (!root) return { ranges: [], truncated: false };
  const { entries, truncated } = readNumberTree(doc.context, root);
  const ranges: PageLabelRange[] = [];
  for (const [startPage, value] of entries) {
    const dict = doc.context.lookupMaybe(value, PdfDict);
    if (!dict) continue;
    const s = dict.name('S');
    const style = STYLES.includes(s ?? '') ? (s as PageLabelStyle) : PageLabelStyle.None;
    const range: PageLabelRange = { startPage, style };
    const prefix = textOf(dict.lookup('P'));
    if (prefix !== undefined) range.prefix = prefix;
    const st = dict.number('St');
    if (st !== undefined && Number.isInteger(st) && st >= 1) range.start = st;
    ranges.push(range);
  }
  ranges.sort((a, b) => a.startPage - b.startPage);
  return { ranges, truncated };
}

export function formatPageNumber(value: number, style: PageLabelStyle): string {
  if (style === PageLabelStyle.None) return '';
  if (style === PageLabelStyle.Decimal || value > MAX_SYMBOLIC || value < 1) return String(value);
  if (style === PageLabelStyle.UpperRoman || style === PageLabelStyle.LowerRoman) {
    const table: [number, string][] = [
      [1000, 'M'],
      [900, 'CM'],
      [500, 'D'],
      [400, 'CD'],
      [100, 'C'],
      [90, 'XC'],
      [50, 'L'],
      [40, 'XL'],
      [10, 'X'],
      [9, 'IX'],
      [5, 'V'],
      [4, 'IV'],
      [1, 'I'],
    ];
    let n = value;
    let out = '';
    for (const [amount, symbol] of table) {
      while (n >= amount) {
        out += symbol;
        n -= amount;
      }
    }
    return style === PageLabelStyle.LowerRoman ? out.toLowerCase() : out;
  }
  const letter = String.fromCharCode(65 + ((value - 1) % 26));
  const out = letter.repeat(Math.floor((value - 1) / 26) + 1);
  return style === PageLabelStyle.LowerLetters ? out.toLowerCase() : out;
}

/** The label of every page (1, 2, 3, ... where the document has no labels). */
export function getPageLabels(doc: PdfDocument): string[] {
  const count = doc.getPageCount();
  const { ranges } = readPageLabelRanges(doc);
  const labels: string[] = [];
  let r = -1;
  for (let page = 0; page < count; page++) {
    while (r + 1 < ranges.length && ranges[r + 1].startPage <= page) r++;
    if (r < 0) {
      labels.push(String(page + 1));
      continue;
    }
    const range = ranges[r];
    labels.push(
      (range.prefix ?? '') +
        formatPageNumber((range.start ?? 1) + page - range.startPage, range.style)
    );
  }
  return labels;
}

/** Replaces the page labels (an empty list removes them). The first range should start at page 0. */
export function setPageLabels(doc: PdfDocument, ranges: readonly PageLabelRange[]): void {
  if (!ranges.length) {
    doc.catalog.delete('PageLabels');
    return;
  }
  if (!ranges.some(range => range.startPage === 0))
    throw new RangeError('Page labels need a range that starts at page 0');
  const context = doc.context;
  const entries = ranges.map(range => {
    if (!Number.isInteger(range.startPage) || range.startPage < 0)
      throw new RangeError(`Invalid page label start page ${range.startPage}`);
    const dict = context.obj({ Type: 'PageLabel' });
    if (range.style !== PageLabelStyle.None) dict.set('S', PdfName.of(range.style));
    if (range.prefix) dict.set('P', PdfString.of(range.prefix));
    if (range.start !== undefined && range.start !== 1) {
      if (!Number.isInteger(range.start) || range.start < 1)
        throw new RangeError(`Invalid page label start number ${range.start}`);
      dict.set('St', PdfNumber.of(range.start));
    }
    return [range.startPage, dict] as [number, PdfDict];
  });
  doc.catalog.set('PageLabels', context.register(writeNumberTree(context, entries)));
}
