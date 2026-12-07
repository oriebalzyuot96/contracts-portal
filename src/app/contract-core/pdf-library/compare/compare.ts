/**
 * Compares two versions of a contract by their text. The words of each document form one stream
 * (so a paragraph that reflows across a page break is not a change), whole lines are aligned
 * first and the words inside the differing stretches second, and pages whose text is identical
 * but sit elsewhere are reported as moved. Pages that are structurally identical in both files
 * are paired up front and their text is never read.
 */
import { yieldToEventLoop } from '../byte-writer';
import { extractText, type PageText } from '../content/text';
import { PdfDocument } from '../document';
import { buildChanges, pageStatuses } from './changes';
import { CompareErrorCode } from '../enums/compare-error-code.enum';
import { CompareSide } from '../enums/compare-side.enum';
import { CompareWarningCode } from '../enums/compare-warning-code.enum';
import { PageChangeKind } from '../enums/compare-page-change-kind.enum';
import { PdfCompareError } from './compare.errors';
import { COMPARE_LIMITS } from '../constants/compare.constants';
import type {
  CompareOptions,
  CompareResult,
  CompareSummary,
  CompareWarning,
  DocumentTokens,
  MatchRun,
  MovedPage,
  PageAnchor,
  PageStatus,
  PlainPage,
} from '../types/compare.types';
import { diffSequences, Interner } from './myers';
import { pageFingerprints } from './page-fingerprint';
import { findMovedPages } from './page-match';
import { tokenizePages, tokenizePlainPages } from './tokenize';
import type { Stream } from '../models/compare-stream.model';
import type { Span } from '../models/compare-span.model';

const SEPARATOR = '\u0001';
function buildStream(
  doc: DocumentTokens,
  skipPages: ReadonlySet<number>,
  words: Interner,
  lines: Interner
): Stream {
  const order: number[] = [];
  doc.tokens.forEach((token, index) => {
    if (!skipPages.has(token.pageIndex)) order.push(index);
  });
  const ids = new Int32Array(order.length);
  const lineIds: number[] = [];
  const lineStarts: number[] = [];
  let key = '';
  let previous = -1;
  order.forEach((tokenIndex, position) => {
    const token = doc.tokens[tokenIndex];
    ids[position] = words.id(token.key);
    if (token.line !== previous) {
      if (position > 0) lineIds.push(lines.id(key));
      lineStarts.push(position);
      key = '';
      previous = token.line;
    }
    key += token.key + SEPARATOR;
  });
  if (order.length) lineIds.push(lines.id(key));
  lineStarts.push(order.length);
  return {
    view: { doc, order: Int32Array.from(order) },
    words: ids,
    lines: Int32Array.from(lineIds),
    lineStarts: Int32Array.from(lineStarts),
  };
}

/** Index of the first entry of a sorted array that is not below `value`. */
function lowerBound(sorted: Int32Array, value: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** First diff position of a page (pages never share a line, so it is also a line start). */
function pagePosition(stream: Stream, pageIndex: number): number {
  const { doc, order } = stream.view;
  let lo = 0;
  let hi = order.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (doc.tokens[order[mid]].pageIndex < pageIndex) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
class WordMatcher {
  readonly matches: MatchRun[] = [];
  approximate = false;

  constructor(
    private readonly a: Stream,
    private readonly b: Stream,
    private readonly maxCost: number
  ) {}

  /** Matches one span: whole lines first, then the words between the matched lines. */
  span({ aFrom, aTo, bFrom, bTo }: Span): void {
    if (aFrom === aTo || bFrom === bTo) return;
    const { a, b, maxCost } = this;
    const aLine = lowerBound(a.lineStarts, aFrom);
    const bLine = lowerBound(b.lineStarts, bFrom);
    const lineDiff = diffSequences(
      a.lines.subarray(aLine, lowerBound(a.lineStarts, aTo)),
      b.lines.subarray(bLine, lowerBound(b.lineStarts, bTo)),
      { maxCost }
    );
    this.approximate ||= lineDiff.approximate;
    let aAt = aFrom;
    let bAt = bFrom;
    for (const run of lineDiff.matches) {
      const aStart = a.lineStarts[aLine + run.aStart];
      const bStart = b.lineStarts[bLine + run.bStart];
      this.words(aAt, aStart, bAt, bStart);
      const length = a.lineStarts[aLine + run.aStart + run.length] - aStart;
      this.matches.push({ aStart, bStart, length });
      aAt = aStart + length;
      bAt = bStart + length;
    }
    this.words(aAt, aTo, bAt, bTo);
  }

  private words(aFrom: number, aTo: number, bFrom: number, bTo: number): void {
    if (aFrom === aTo || bFrom === bTo) return;
    const inner = diffSequences(
      this.a.words.subarray(aFrom, aTo),
      this.b.words.subarray(bFrom, bTo),
      {
        maxCost: this.maxCost,
      }
    );
    this.approximate ||= inner.approximate;
    for (const run of inner.matches) {
      this.matches.push({
        aStart: aFrom + run.aStart,
        bStart: bFrom + run.bStart,
        length: run.length,
      });
    }
  }
}

function validAnchors(
  anchors: readonly PageAnchor[],
  before: DocumentTokens,
  after: DocumentTokens
): PageAnchor[] {
  const out: PageAnchor[] = [];
  let lastA = -1;
  let lastB = -1;
  for (const anchor of anchors) {
    const { beforePageIndex: a, afterPageIndex: b } = anchor;
    if (!(a > lastA && b > lastB && a < before.pageCount && b < after.pageCount)) continue;
    out.push(anchor);
    lastA = a;
    lastB = b;
  }
  return out;
}

/**
 * Compares two tokenised documents. `anchors` are pairs of pages known to be identical (in
 * increasing order on both sides); words are never matched across them.
 */
export function compareTokens(
  before: DocumentTokens,
  after: DocumentTokens,
  options: CompareOptions = {},
  warnings: CompareWarning[] = [],
  anchors: readonly PageAnchor[] = []
): CompareResult {
  const detectMoves = options.detectMovedPages ?? true;
  const movedPages: MovedPage[] = detectMoves ? findMovedPages(before, after) : [];
  const words = new Interner();
  const lines = new Interner();
  const a = buildStream(before, new Set(movedPages.map(m => m.fromPageIndex)), words, lines);
  const b = buildStream(after, new Set(movedPages.map(m => m.toPageIndex)), words, lines);
  const matcher = new WordMatcher(a, b, options.maxDiffCost ?? COMPARE_LIMITS.maxDiffCost);
  const pairs = validAnchors(anchors, before, after);
  let aFrom = 0;
  let bFrom = 0;
  for (const anchor of pairs) {
    const aTo = pagePosition(a, anchor.beforePageIndex);
    const bTo = pagePosition(b, anchor.afterPageIndex);
    matcher.span({ aFrom, aTo, bFrom, bTo });
    aFrom = pagePosition(a, anchor.beforePageIndex + 1);
    bFrom = pagePosition(b, anchor.afterPageIndex + 1);
  }
  matcher.span({ aFrom, aTo: a.words.length, bFrom, bTo: b.words.length });
  matcher.matches.sort((p, q) => p.aStart - q.aStart);
  if (matcher.approximate) warnings.push({ code: CompareWarningCode.DiffBudgetExceeded });

  const built = buildChanges(a.view, b.view, matcher.matches);
  const pagesBefore = pageStatuses(
    before,
    built.countsBefore,
    CompareSide.Before,
    movedPages,
    built.touchedBefore
  );
  const pagesAfter = pageStatuses(
    after,
    built.countsAfter,
    CompareSide.After,
    movedPages,
    built.touchedAfter
  );
  let wordsAdded = 0;
  let wordsRemoved = 0;
  for (const change of built.changes) {
    wordsAdded += change.after?.wordCount ?? 0;
    wordsRemoved += change.before?.wordCount ?? 0;
  }
  const count = (pages: readonly PageStatus[], kind: PageChangeKind) =>
    pages.filter(p => p.kind === kind).length;
  const pagesAdded = count(pagesAfter, PageChangeKind.Added);
  const pagesRemoved = count(pagesBefore, PageChangeKind.Removed);
  const summary: CompareSummary = {
    pagesBefore: before.pageCount,
    pagesAfter: after.pageCount,
    pagesChanged: count(pagesAfter, PageChangeKind.Modified) + pagesAdded + pagesRemoved,
    pagesAdded,
    pagesRemoved,
    pagesMoved: movedPages.length,
    pagesIdentical: pairs.length,
    wordsBefore: before.tokens.length,
    wordsAfter: after.tokens.length,
    wordsAdded,
    wordsRemoved,
    changeCount: built.changes.length,
    identical: built.changes.length === 0 && movedPages.length === 0,
  };
  return {
    changes: built.changes,
    movedPages,
    pagesBefore,
    pagesAfter,
    summary,
    warnings: warnings.slice(0, COMPARE_LIMITS.maxWarnings),
  };
}

/** Compares plain text given page by page (no highlight boxes). */
export function comparePlainText(
  before: readonly (string | PlainPage)[],
  after: readonly (string | PlainPage)[],
  options: CompareOptions = {}
): CompareResult {
  const pages = (list: readonly (string | PlainPage)[]) =>
    list.map(page => (typeof page === 'string' ? { text: page } : page));
  return compareTokens(
    tokenizePlainPages(pages(before), options.normalize),
    tokenizePlainPages(pages(after), options.normalize),
    options
  );
}

function checkReadable(doc: PdfDocument): void {
  if (doc.isEncrypted && !doc.security) {
    throw new PdfCompareError(
      CompareErrorCode.Encrypted,
      'An encrypted document must be unlocked before it is compared'
    );
  }
  if (doc.getPageCount() > COMPARE_LIMITS.maxPages) {
    throw new PdfCompareError(
      CompareErrorCode.TooManyPages,
      `A document has more than ${COMPARE_LIMITS.maxPages} pages`
    );
  }
}

/** Pairs of structurally identical pages in the same relative order in both documents. */
export function identicalPageAnchors(before: PdfDocument, after: PdfDocument): PageAnchor[] {
  const interner = new Interner();
  let unique = -1;
  const ids = (doc: PdfDocument) =>
    Int32Array.from(pageFingerprints(doc), print =>
      print === undefined ? unique-- : interner.id(print)
    );
  const { matches } = diffSequences(ids(before), ids(after));
  const anchors: PageAnchor[] = [];
  for (const run of matches) {
    for (let i = 0; i < run.length; i++) {
      anchors.push({ beforePageIndex: run.aStart + i, afterPageIndex: run.bStart + i });
    }
  }
  return anchors;
}

/**
 * The text of every page not in `skip`; a page that cannot be read (or is skipped) is
 * `undefined`, with a warning for the unreadable ones.
 */
export async function extractPages(
  doc: PdfDocument,
  which: CompareSide,
  options: CompareOptions = {},
  warnings: CompareWarning[] = [],
  skip: ReadonlySet<number> = new Set()
): Promise<(PageText | undefined)[]> {
  checkReadable(doc);
  const count = doc.getPageCount();
  const out: (PageText | undefined)[] = [];
  let read = 0;
  for (let pageIndex = 0; pageIndex < count; pageIndex++) {
    if (skip.has(pageIndex)) {
      out.push(undefined);
      continue;
    }
    if (++read % COMPARE_LIMITS.pagesPerYield === 0) await yieldToEventLoop();
    try {
      const text = extractText(doc.getPage(pageIndex), options.extract);
      if (text.warnings.length) {
        warnings.push({
          code: CompareWarningCode.ExtractionWarning,
          side: which,
          pageIndex,
          detail: text.warnings[0],
        });
      }
      out.push(text);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      warnings.push({ code: CompareWarningCode.PageUnreadable, side: which, pageIndex, detail });
      out.push(undefined);
    }
  }
  return out;
}

/**
 * Compares two PDF documents (bytes or loaded documents). Throws the engine's load errors for a
 * file it cannot open and {@link PdfCompareError} for a locked or oversized one; everything else
 * is reported in the result's warnings.
 */
export async function compareDocuments(
  before: Uint8Array | PdfDocument,
  after: Uint8Array | PdfDocument,
  options: CompareOptions = {}
): Promise<CompareResult> {
  const open = (input: Uint8Array | PdfDocument) =>
    input instanceof PdfDocument
      ? Promise.resolve(input)
      : PdfDocument.load(input, { updateMetadata: false });
  const beforeDoc = await open(before);
  const afterDoc = await open(after);
  checkReadable(beforeDoc);
  checkReadable(afterDoc);
  const anchors =
    (options.skipIdenticalPages ?? true) ? identicalPageAnchors(beforeDoc, afterDoc) : [];
  const warnings: CompareWarning[] = [];
  const beforePages = await extractPages(
    beforeDoc,
    CompareSide.Before,
    options,
    warnings,
    new Set(anchors.map(anchor => anchor.beforePageIndex))
  );
  const afterPages = await extractPages(
    afterDoc,
    CompareSide.After,
    options,
    warnings,
    new Set(anchors.map(anchor => anchor.afterPageIndex))
  );
  return compareTokens(
    tokenizePages(beforePages, options.normalize),
    tokenizePages(afterPages, options.normalize),
    options,
    warnings,
    anchors
  );
}
