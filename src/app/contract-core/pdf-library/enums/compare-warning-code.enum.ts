/** Non-fatal notes attached to a comparison result. */
export enum CompareWarningCode {
  /** The diff ran out of budget and fell back to a coarser (still valid, not minimal) alignment. */
  DiffBudgetExceeded = 'diff-budget-exceeded',
  /** A page's text could not be extracted; it was compared as empty. */
  PageUnreadable = 'page-unreadable',
  /** The extractor reported a problem on a page (the text may be incomplete). */
  ExtractionWarning = 'extraction-warning',
}
