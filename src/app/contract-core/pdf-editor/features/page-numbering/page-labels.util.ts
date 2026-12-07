import {
  formatPageNumber,
  PageLabelStyle,
  type PageLabelRange,
} from '@contract-core/pdf-library/interactive';
import { LabelIssue } from '../../enums/page-numbering-label-issue.enum';
import type { LabelRow } from '../../types/page-numbering.types';
import { DEFAULT_LABEL_ROW } from '../../constants/page-numbering-2.constants';

/** The rows for a document's existing ranges (one plain range when it has none). */
export function rowsFromRanges(ranges: readonly PageLabelRange[]): LabelRow[] {
  if (!ranges.length) return [DEFAULT_LABEL_ROW];
  return ranges.map((range, index) => ({
    id: index + 1,
    startPage: range.startPage + 1,
    style: range.style,
    prefix: range.prefix ?? '',
    start: range.start ?? 1,
  }));
}

export function rangesFromRows(rows: readonly LabelRow[]): PageLabelRange[] {
  return [...rows]
    .sort((a, b) => a.startPage - b.startPage)
    .map(row => {
      const range: PageLabelRange = { startPage: row.startPage - 1, style: row.style };
      if (row.prefix) range.prefix = row.prefix;
      if (row.start !== 1) range.start = row.start;
      return range;
    });
}

/** The first thing wrong with the rows for a document of `pageCount` pages; null when fine. */
export function labelIssue(rows: readonly LabelRow[], pageCount: number): LabelIssue | null {
  if (!rows.length || rows[0].startPage !== 1) return LabelIssue.FirstPage;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!Number.isInteger(row.startPage) || row.startPage < 1 || row.startPage > pageCount) {
      return LabelIssue.OutOfRange;
    }
    if (i > 0 && row.startPage <= rows[i - 1].startPage) return LabelIssue.Order;
    if (!Number.isInteger(row.start) || row.start < 1) return LabelIssue.Start;
  }
  return null;
}

/** The label every page gets from the rows, as a reader shows it. */
export function previewLabels(rows: readonly LabelRow[], pageCount: number): string[] {
  const ranges = rangesFromRows(rows);
  const labels: string[] = [];
  let r = -1;
  for (let page = 0; page < pageCount; page++) {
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

/** Lower-case roman numerals for the front matter, then decimal numbers from the page after it. */
export function frontMatterRows(frontPages: number): LabelRow[] {
  return [
    { id: 1, startPage: 1, style: PageLabelStyle.LowerRoman, prefix: '', start: 1 },
    { id: 2, startPage: frontPages + 1, style: PageLabelStyle.Decimal, prefix: '', start: 1 },
  ];
}
