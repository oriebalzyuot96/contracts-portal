/**
 * Splits a document at its bookmarks: one part per bookmark of the chosen outline level, covering
 * the pages from its destination up to the next one's. Pages before the first bookmark form a
 * front matter part. Bookmarks of that level that start on the same page share one part (named
 * after the first); bookmarks without a usable destination start no part and are reported.
 * Each part keeps its bookmark's sub-bookmarks (pointed at the part's pages), the page labels of
 * its pages and the form fields on them (through `copyPages`).
 */
import { PdfDocument } from '../document';
import { removeSignatureFields } from './remove-signature-fields';
import { readOutline, setOutline } from '../interactive/outlines';
import type { OutlineInput, OutlineItem } from '../types/interactive-outlines.types';
import { readPageLabelRanges, setPageLabels } from '../interactive/page-labels';
import type { PageLabelRange } from '../types/interactive-page-labels.types';
import { PageLabelStyle } from '../enums/interactive-page-label-style.enum';
import { sanitizeFileName, uniqueNames } from './file-name';
import { PartNameSource } from '../enums/split-part-name-source.enum';
import { SplitSkipReason } from '../enums/split-skip-reason.enum';
import type { SplitByBookmarksOptions, SplitPart, SplitResult, SplitSkipped } from '../types/split.types';
import type { Range } from '../models/split-range.model';
function itemsAtLevel(items: readonly OutlineItem[], level: number): OutlineItem[] {
  if (level <= 1) return [...items];
  return items.flatMap(item => itemsAtLevel(item.children, level - 1));
}

/** The item for a part's outline, its destination moved into the part; null when nothing is left. */
function retarget(item: OutlineItem, start: number, end: number): OutlineInput | null {
  const children = item.children
    .map(child => retarget(child, start, end))
    .filter((child): child is OutlineInput => child !== null);
  const input: OutlineInput = {
    title: item.title,
    bold: item.bold,
    italic: item.italic,
    open: item.open,
    children,
  };
  if (item.color) input.color = item.color;
  const destination = item.destination;
  if (destination && !('unresolved' in destination)) {
    if (destination.pageIndex >= start && destination.pageIndex < end)
      input.destination = {
        pageIndex: destination.pageIndex - start,
        fit: destination.fit,
        args: destination.args,
      };
  } else if (item.url && !item.unsafeUrl) input.url = item.url;
  return input.destination || input.url || children.length ? input : null;
}

/** The label ranges of pages `start` to `end - 1`, renumbered from the part's first page. */
function partLabels(
  ranges: readonly PageLabelRange[],
  start: number,
  end: number
): PageLabelRange[] {
  if (!ranges.length) return [];
  const active = [...ranges].reverse().find(range => range.startPage <= start);
  const out: PageLabelRange[] = [
    active
      ? { ...active, startPage: 0, start: (active.start ?? 1) + start - active.startPage }
      : { startPage: 0, style: PageLabelStyle.Decimal, start: start + 1 },
  ];
  for (const range of ranges)
    if (range.startPage > start && range.startPage < end)
      out.push({ ...range, startPage: range.startPage - start });
  return out;
}

function ranges(doc: PdfDocument, items: OutlineItem[], skipped: SplitSkipped[]): Range[] {
  const starts: { page: number; item: OutlineItem }[] = [];
  for (const item of items) {
    const destination = item.destination;
    if (!destination) skipped.push({ title: item.title, reason: SplitSkipReason.NoDestination });
    else if ('unresolved' in destination)
      skipped.push({ title: item.title, reason: SplitSkipReason.UnresolvedDestination });
    else starts.push({ page: destination.pageIndex, item });
  }
  starts.sort((a, b) => a.page - b.page);
  const out: Range[] = [];
  for (const { page, item } of starts) {
    const last = out[out.length - 1];
    if (last && last.start === page) last.items.push(item);
    else out.push({ start: page, end: 0, items: [item] });
  }
  const count = doc.getPageCount();
  if (!out.length || out[0].start > 0) out.unshift({ start: 0, end: 0, items: [] });
  out.forEach((range, i) => (range.end = out[i + 1]?.start ?? count));
  return out;
}

/** Splits `doc` at its bookmarks; see the file comment for how pages and bookmarks are shared out. */
export async function splitByBookmarks(
  doc: PdfDocument,
  options: SplitByBookmarksOptions = {}
): Promise<SplitResult> {
  const level = Math.max(1, Math.floor(options.level ?? 1));
  const frontName = options.frontMatterName ?? 'Front matter';
  const skipped: SplitSkipped[] = [];
  await doc.flush();
  const pieces = ranges(doc, itemsAtLevel(readOutline(doc).items, level), skipped);
  const labels = readPageLabelRanges(doc).ranges;
  const width = Math.max(2, String(pieces.length).length);
  const parts: SplitPart[] = [];
  for (const [index, range] of pieces.entries()) {
    const part = await PdfDocument.create();
    const indices = Array.from({ length: range.end - range.start }, (_, i) => range.start + i);
    for (const page of await part.copyPages(doc, indices)) part.addPage(page);
    removeSignatureFields(part);
    const [lead, ...rest] = range.items;
    const outline = [...(lead?.children ?? []), ...rest]
      .map(item => retarget(item, range.start, range.end))
      .filter((item): item is OutlineInput => item !== null);
    setOutline(part, outline);
    setPageLabels(part, partLabels(labels, range.start, range.end));
    const title = lead?.title ?? frontName;
    part.setTitle(title);
    const fallback = `part-${index + 1}`;
    const base = sanitizeFileName(title, fallback);
    const name =
      (options.nameFrom ?? PartNameSource.Title) === PartNameSource.NumberedTitle
        ? `${String(index + 1).padStart(width, '0')} - ${base}`
        : base;
    parts.push({
      name,
      fileName: '',
      title,
      titles: range.items.map(item => item.title),
      firstPage: range.start,
      lastPage: range.end - 1,
      frontMatter: !lead,
      doc: part,
    });
  }
  uniqueNames(parts.map(p => p.name)).forEach((name, i) => {
    parts[i].name = name;
    parts[i].fileName = `${name}.pdf`;
  });
  return { parts, skipped };
}
