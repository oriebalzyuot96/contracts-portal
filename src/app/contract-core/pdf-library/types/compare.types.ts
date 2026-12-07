import type { Quad } from '../content/geometry';
import type { ExtractOptions } from '../content/text';
import type { CompareSide } from '../enums/compare-side.enum';
import type { CompareWarningCode } from '../enums/compare-warning-code.enum';
import type { PageChangeKind } from '../enums/compare-page-change-kind.enum';
import type { TextChangeKind } from '../enums/compare-text-change-kind.enum';

/** How words are made comparable. The options only affect matching, never the reported text. */
export interface NormalizeOptions {
  /** Compare without regard to letter case. Default false. */
  readonly ignoreCase?: boolean;
  /** Fold compatibility forms (Arabic presentation forms, ligatures, full-width). Default true. */
  readonly foldCompatibility?: boolean;
  /** Drop Arabic short vowels and the other tashkeel marks. Default true. */
  readonly stripTashkeel?: boolean;
  /** Drop the tatweel (kashida) elongation character. Default true. */
  readonly stripTatweel?: boolean;
  /** Treat alef with madda, hamza above or below and wasla as bare alef. Default true. */
  readonly unifyAlef?: boolean;
  /** Treat alef maksura and Farsi yeh as yeh. Default false. */
  readonly unifyYeh?: boolean;
  /** Treat teh marbuta as heh. Default false. */
  readonly unifyTehMarbuta?: boolean;
  /** Treat Arabic-Indic and extended Arabic-Indic digits as ASCII digits. Default true. */
  readonly unifyDigits?: boolean;
  /** Leave punctuation out of the comparison. Default false. */
  readonly ignorePunctuation?: boolean;
}

export interface CompareOptions {
  readonly normalize?: NormalizeOptions;
  /** Report pages with identical text that sit elsewhere as moved, not removed and added. Default true. */
  readonly detectMovedPages?: boolean;
  /**
   * Skip reading the text of pages that are structurally identical in both versions (same
   * content, resources and boxes) and in the same relative order. Default true.
   */
  readonly skipIdenticalPages?: boolean;
  /** Passed to the text extractor. */
  readonly extract?: ExtractOptions;
  /** Overrides the diff budget of the compare limits. */
  readonly maxDiffCost?: number;
}

/** One comparable word with where it sits. */
export interface CompareToken {
  /** The text as extracted. */
  readonly text: string;
  /** The normalised form words are matched on. */
  readonly key: string;
  readonly pageIndex: number;
  /** Line number within the document (not the page). */
  readonly line: number;
  /** Where the word is drawn, in PDF user space; undefined for text without geometry. */
  readonly quad?: Quad;
}

/** The words of one document, in reading order. */
export interface DocumentTokens {
  readonly pageCount: number;
  readonly tokens: readonly CompareToken[];
  /** Index of the first token of each page, plus a final entry equal to `tokens.length`. */
  readonly pageStarts: readonly number[];
}

/** A highlight box on a page. */
export interface PageQuad {
  readonly pageIndex: number;
  readonly quad: Quad;
}

/** One side of a change: the words involved in that version and where to highlight them. */
export interface ChangeSide {
  /** Page of the first word. */
  readonly pageIndex: number;
  /** Page of the last word (a run can cross a page break). */
  readonly endPageIndex: number;
  /** Index of the first word in that version's token list. */
  readonly wordStart: number;
  readonly wordCount: number;
  /** The words joined with single spaces. */
  readonly text: string;
  /** One box per line the run touches. */
  readonly quads: readonly PageQuad[];
}

export interface TextChange {
  readonly kind: TextChangeKind;
  /** Words of the earlier version (absent for an addition). */
  readonly before?: ChangeSide;
  /** Words of the later version (absent for a removal). */
  readonly after?: ChangeSide;
  /**
   * For an addition or a removal: the word just before the change on the side that has nothing,
   * so a UI can show a caret there. Absent at the very start of the document.
   */
  readonly anchor?: PageQuad;
  /** The side `anchor` is on. */
  readonly anchorSide?: CompareSide;
}

export interface MovedPage {
  readonly fromPageIndex: number;
  readonly toPageIndex: number;
}

export interface PageStatus {
  readonly pageIndex: number;
  readonly kind: PageChangeKind;
  /** For a moved page: where it is in the other version. */
  readonly otherPageIndex?: number;
  /** Words of this page that are inside a change. */
  readonly wordsChanged: number;
}

export interface CompareSummary {
  readonly pagesBefore: number;
  readonly pagesAfter: number;
  /** Later-version pages modified or added, plus earlier-version pages removed. */
  readonly pagesChanged: number;
  readonly pagesAdded: number;
  readonly pagesRemoved: number;
  readonly pagesMoved: number;
  /** Page pairs found identical without reading their text (their words are not counted below). */
  readonly pagesIdentical: number;
  /** Words read from the earlier version. */
  readonly wordsBefore: number;
  /** Words read from the later version. */
  readonly wordsAfter: number;
  readonly wordsAdded: number;
  readonly wordsRemoved: number;
  readonly changeCount: number;
  /** No textual difference and no moved page. */
  readonly identical: boolean;
}

export interface CompareWarning {
  readonly code: CompareWarningCode;
  readonly side?: CompareSide;
  readonly pageIndex?: number;
  readonly detail?: string;
}

export interface CompareResult {
  /** Changes in the order of the later version. */
  readonly changes: readonly TextChange[];
  readonly movedPages: readonly MovedPage[];
  readonly pagesBefore: readonly PageStatus[];
  readonly pagesAfter: readonly PageStatus[];
  readonly summary: CompareSummary;
  readonly warnings: readonly CompareWarning[];
}

/** A run of equal elements: `length` items from `aStart` match those from `bStart`. */
export interface MatchRun {
  readonly aStart: number;
  readonly bStart: number;
  readonly length: number;
}

export interface DiffResult {
  /** Matching runs in increasing order on both sides; everything between them differs. */
  readonly matches: readonly MatchRun[];
  /** The budget ran out, so the script is valid but may not be the shortest. */
  readonly approximate: boolean;
}

export interface DiffOptions {
  /** Diagonal steps allowed before the search splits heuristically. */
  readonly maxCost?: number;
  /** Edit distance always explored before the budget may cut in. */
  readonly minDepth?: number;
}

/** A pair of pages known to be identical; the diff never matches words across such a pair. */
export interface PageAnchor {
  readonly beforePageIndex: number;
  readonly afterPageIndex: number;
}

/** A plain-text page for comparisons made without geometry (tests, previews). */
export interface PlainPage {
  readonly text: string;
}
