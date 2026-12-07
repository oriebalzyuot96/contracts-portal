/** Turns the matching runs of a word diff into typed changes with highlight boxes and page statuses. */
import type { Point, Quad } from '../content/geometry';
import { CompareSide } from '../enums/compare-side.enum';
import { PageChangeKind } from '../enums/compare-page-change-kind.enum';
import { TextChangeKind } from '../enums/compare-text-change-kind.enum';
import type {
  ChangeSide,
  CompareToken,
  DocumentTokens,
  MatchRun,
  MovedPage,
  PageQuad,
  PageStatus,
  TextChange,
} from '../types/compare.types';
import type { DiffView } from '../models/compare-diff-view.model';
import type { PageCounts } from '../models/compare-page-counts.model';
import type { BuiltChanges } from '../models/compare-built-changes.model';
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;

/** The smallest box, oriented like the first quad, that holds every quad. */
export function unionQuads(quads: readonly Quad[]): Quad | undefined {
  if (!quads.length) return undefined;
  if (quads.length === 1) return quads[0];
  const first = quads[0];
  let dir = sub(first[1], first[0]);
  const length = Math.hypot(dir.x, dir.y);
  dir = length > 1e-9 ? { x: dir.x / length, y: dir.y / length } : { x: 1, y: 0 };
  const normal = { x: -dir.y, y: dir.x };
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const quad of quads) {
    for (const point of quad) {
      const u = dot(point, dir);
      const v = dot(point, normal);
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
  }
  const at = (u: number, v: number): Point => ({
    x: u * dir.x + v * normal.x,
    y: u * dir.y + v * normal.y,
  });
  return [at(minU, minV), at(maxU, minV), at(maxU, maxV), at(minU, maxV)];
}

function lineQuads(tokens: readonly CompareToken[]): PageQuad[] {
  const out: PageQuad[] = [];
  let group: Quad[] = [];
  let current: CompareToken | undefined;
  const flush = () => {
    const quad = unionQuads(group);
    if (quad && current) out.push({ pageIndex: current.pageIndex, quad });
    group = [];
  };
  for (const token of tokens) {
    if (current && (token.line !== current.line || token.pageIndex !== current.pageIndex)) flush();
    current = token;
    if (token.quad) group.push(token.quad);
  }
  flush();
  return out;
}
const emptyCounts = (pages: number): PageCounts => ({
  changed: new Int32Array(pages),
  whole: new Int32Array(pages),
});

function side(view: DiffView, from: number, to: number): ChangeSide | undefined {
  if (to <= from) return undefined;
  const tokens: CompareToken[] = [];
  for (let i = from; i < to; i++) tokens.push(view.doc.tokens[view.order[i]]);
  return {
    pageIndex: tokens[0].pageIndex,
    endPageIndex: tokens[tokens.length - 1].pageIndex,
    wordStart: view.order[from],
    wordCount: tokens.length,
    text: tokens.map(t => t.text).join(' '),
    quads: lineQuads(tokens),
  };
}

function anchorAt(view: DiffView, position: number): PageQuad | undefined {
  if (position <= 0) return undefined;
  const token = view.doc.tokens[view.order[position - 1]];
  return token.quad ? { pageIndex: token.pageIndex, quad: token.quad } : undefined;
}

/** The page a gap at diff position `position` falls on (the previous word's page, else the next). */
function pageAt(view: DiffView, position: number): number | undefined {
  if (position > 0) return view.doc.tokens[view.order[position - 1]].pageIndex;
  if (position < view.order.length) return view.doc.tokens[view.order[position]].pageIndex;
  return view.doc.pageCount > 0 ? 0 : undefined;
}
function tally(counts: PageCounts, view: DiffView, from: number, to: number, whole: boolean): void {
  for (let i = from; i < to; i++) {
    const page = view.doc.tokens[view.order[i]].pageIndex;
    counts.changed[page]++;
    if (whole) counts.whole[page]++;
  }
}

/** Changes between the matching runs, in the order of the later version. */
export function buildChanges(
  before: DiffView,
  after: DiffView,
  matches: readonly MatchRun[]
): BuiltChanges {
  const changes: TextChange[] = [];
  const touchedBefore = new Set<number>();
  const touchedAfter = new Set<number>();
  const countsBefore = emptyCounts(before.doc.pageCount);
  const countsAfter = emptyCounts(after.doc.pageCount);
  let a = 0;
  let b = 0;
  const emit = (aEnd: number, bEnd: number) => {
    const removed = side(before, a, aEnd);
    const added = side(after, b, bEnd);
    tally(countsBefore, before, a, aEnd, !added);
    tally(countsAfter, after, b, bEnd, !removed);
    if (removed && added) {
      changes.push({ kind: TextChangeKind.Changed, before: removed, after: added });
    } else if (removed) {
      const page = pageAt(after, b);
      if (page !== undefined) touchedAfter.add(page);
      changes.push({
        kind: TextChangeKind.Removed,
        before: removed,
        anchor: anchorAt(after, b),
        anchorSide: CompareSide.After,
      });
    } else if (added) {
      const page = pageAt(before, a);
      if (page !== undefined) touchedBefore.add(page);
      changes.push({
        kind: TextChangeKind.Added,
        after: added,
        anchor: anchorAt(before, a),
        anchorSide: CompareSide.Before,
      });
    }
  };
  for (const run of matches) {
    emit(run.aStart, run.bStart);
    a = run.aStart + run.length;
    b = run.bStart + run.length;
  }
  emit(before.order.length, after.order.length);
  return { changes, touchedBefore, touchedAfter, countsBefore, countsAfter };
}

/** The status of every page of one version. */
export function pageStatuses(
  doc: DocumentTokens,
  counts: PageCounts,
  which: CompareSide,
  moved: readonly MovedPage[],
  touched: ReadonlySet<number>
): PageStatus[] {
  const movedTo = new Map<number, number>();
  for (const move of moved) {
    if (which === CompareSide.Before) movedTo.set(move.fromPageIndex, move.toPageIndex);
    else movedTo.set(move.toPageIndex, move.fromPageIndex);
  }
  const wholeKind = which === CompareSide.Before ? PageChangeKind.Removed : PageChangeKind.Added;
  const out: PageStatus[] = [];
  for (let pageIndex = 0; pageIndex < doc.pageCount; pageIndex++) {
    const words = doc.pageStarts[pageIndex + 1] - doc.pageStarts[pageIndex];
    const wordsChanged = counts.changed[pageIndex];
    const other = movedTo.get(pageIndex);
    let kind = PageChangeKind.Unchanged;
    if (other !== undefined) kind = PageChangeKind.Moved;
    else if (words > 0 && counts.whole[pageIndex] === words) kind = wholeKind;
    else if (wordsChanged > 0 || (words > 0 && touched.has(pageIndex))) kind = PageChangeKind.Modified;
    out.push({ pageIndex, kind, otherPageIndex: other, wordsChanged });
  }
  return out;
}
