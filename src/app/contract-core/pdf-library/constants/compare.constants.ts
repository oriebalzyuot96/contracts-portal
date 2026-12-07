/**
 * Ceilings for comparing two documents. They sit well above a real contract (a few hundred pages)
 * and keep a hostile or enormous pair from freezing the tab.
 */
export const COMPARE_LIMITS = {
  /** Pages read from one document. */
  maxPages: 5000,
  /** Words read from one document. */
  maxWords: 4_000_000,
  /** Characters kept of one word (longer runs are cut; nothing real is this long). */
  maxWordLength: 256,
  /**
   * Diagonal steps one diff may spend before it stops looking for the minimal edit script and
   * splits the problem at the best point reached. Bounds the time on unrelated documents.
   */
  maxDiffCost: 40_000_000,
  /** Edit distance always explored before the budget may cut in. */
  minDiffDepth: 256,
  /** Pages between turns given to the event loop while extracting text. */
  pagesPerYield: 25,
  /** Objects visited while fingerprinting the pages of one document. */
  maxFingerprintObjects: 2_000_000,
  /** Warnings kept in one result. */
  maxWarnings: 200,
} as const;
