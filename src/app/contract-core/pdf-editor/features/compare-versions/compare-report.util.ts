import type { VersionSummary } from '../../types/compare-versions.types';

/** The summary lines of a report as translation keys with their counts; page moves and the like only when there are some. */
export function reportCounts(summary: VersionSummary): [string, number][] {
  const lines: [string, number][] = [
    ['PDF_EDITOR_CMP_SUMMARY_CHANGES', summary.changeCount],
    ['PDF_EDITOR_CMP_SUMMARY_ADDED', summary.wordsAdded],
    ['PDF_EDITOR_CMP_SUMMARY_REMOVED', summary.wordsRemoved],
    ['PDF_EDITOR_CMP_SUMMARY_PAGES', summary.pagesChanged],
  ];
  if (summary.pagesAdded) lines.push(['PDF_EDITOR_CMP_SUMMARY_PAGES_ADDED', summary.pagesAdded]);
  if (summary.pagesRemoved)
    lines.push(['PDF_EDITOR_CMP_SUMMARY_PAGES_REMOVED', summary.pagesRemoved]);
  if (summary.pagesMoved) lines.push(['PDF_EDITOR_CMP_SUMMARY_PAGES_MOVED', summary.pagesMoved]);
  return lines;
}
