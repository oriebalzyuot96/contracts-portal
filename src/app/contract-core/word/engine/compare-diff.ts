import { Op, Token } from './compare.types';
import { Table } from './model';
import { R_NS } from './xml';
import { shortestMatches } from './myers';

/**
 * Most steps (items times edit distance) the shortest-edit search spends on one run of unmatched
 * items before the run is split at unique anchors instead.
 */
const SEARCH_LIMIT = 40_000_000;

export const WORD = /[\p{L}\p{M}\p{N}_‌‍]+|\s+|[^\s\p{L}\p{M}\p{N}_‌‍]/gu;
export const SPACE = /^\s+$/;

export const OP_EQ = 0;
export const OP_DEL = 1;
export const OP_INS = 2;

export const clone = (el: Element): Element => el.cloneNode(true) as Element;
export const cloneOrNull = (el: Element | null): Element | null => (el ? clone(el) : null);

/** A copy of a picture run pointing at another relationship. */
export function rebind(run: Element, relId: string): Element {
  const copy = clone(run);
  for (const el of Array.from(copy.getElementsByTagName('*'))) {
    if (el.hasAttributeNS(R_NS, 'embed')) el.setAttributeNS(R_NS, 'r:embed', relId);
    if (el.localName === 'imagedata' && el.hasAttributeNS(R_NS, 'id'))
      el.setAttributeNS(R_NS, 'r:id', relId);
  }
  return copy;
}

export function sameGrid(a: Table, b: Table): boolean {
  return (
    a.rows.length === b.rows.length &&
    a.rows.every((r, i) => r.cells.length === b.rows[i].cells.length)
  );
}

/** How many times each word (not space) occurs in a token list, and how many words it has. */
export interface WordCounts {
  total: number;
  counts: Map<string, number>;
}

export function wordCounts(list: Token[]): WordCounts {
  const counts = new Map<string, number>();
  let total = 0;
  for (const t of list) {
    if (SPACE.test(t.key)) continue;
    total++;
    counts.set(t.key, (counts.get(t.key) ?? 0) + 1);
  }
  return { total, counts };
}

/** Share of words two paragraphs have in common (Dice coefficient over word counts). */
export function similarity(a: Token[], b: Token[]): number {
  return countsSimilarity(wordCounts(a), wordCounts(b));
}

export function countsSimilarity(a: WordCounts, b: WordCounts): number {
  if (!a.total && !b.total) return 1;
  if (!a.total || !b.total) return 0;
  const [small, large] = a.counts.size <= b.counts.size ? [a, b] : [b, a];
  let common = 0;
  for (const [key, n] of small.counts) {
    const m = large.counts.get(key);
    if (m) common += Math.min(n, m);
  }
  return (2 * common) / (a.total + b.total);
}

/** The highest similarity two lists of these sizes could reach, from their word totals alone. */
export function similarityBound(a: WordCounts, b: WordCounts): number {
  if (!a.total && !b.total) return 1;
  return (2 * Math.min(a.total, b.total)) / (a.total + b.total);
}

/**
 * Edit script between two sequences: a shortest edit script (Myers) after trimming the common start
 * and end. Within a change, deletions come before insertions. A change whose edit distance is too
 * large to search is first split at items that occur exactly once on each side, kept in order
 * (patience diff).
 */
export function diff(a: ArrayLike<number>, b: ArrayLike<number>): Op[] {
  const ops: Op[] = [];
  span(a, 0, a.length, b, 0, b.length, ops);
  return ops;
}

function span(
  a: ArrayLike<number>,
  sa: number,
  ea: number,
  b: ArrayLike<number>,
  sb: number,
  eb: number,
  ops: Op[]
) {
  while (sa < ea && sb < eb && a[sa] === b[sb]) ops.push([OP_EQ, sa++, sb++]);
  let ta = ea;
  let tb = eb;
  while (ta > sa && tb > sb && a[ta - 1] === b[tb - 1]) {
    ta--;
    tb--;
  }
  const matches = ta > sa && tb > sb ? shortestMatches(a, sa, ta, b, sb, tb, SEARCH_LIMIT) : [];
  if (matches) {
    let pa = sa;
    let pb = sb;
    for (let k = 0; k < matches.length; k += 2) {
      replaced(pa, matches[k], pb, matches[k + 1], ops);
      ops.push([OP_EQ, matches[k], matches[k + 1]]);
      pa = matches[k] + 1;
      pb = matches[k + 1] + 1;
    }
    replaced(pa, ta, pb, tb, ops);
  } else {
    const anchors = uniqueAnchors(a, sa, ta, b, sb, tb);
    if (!anchors.length) replaced(sa, ta, sb, tb, ops);
    else {
      let pa = sa;
      let pb = sb;
      for (const [i, j] of anchors) {
        span(a, pa, i, b, pb, j, ops);
        ops.push([OP_EQ, i, j]);
        pa = i + 1;
        pb = j + 1;
      }
      span(a, pa, ta, b, pb, tb, ops);
    }
  }
  for (let i = ta, j = tb; i < ea; ) ops.push([OP_EQ, i++, j++]);
}

function replaced(sa: number, ea: number, sb: number, eb: number, ops: Op[]) {
  for (let i = sa; i < ea; i++) ops.push([OP_DEL, i, -1]);
  for (let j = sb; j < eb; j++) ops.push([OP_INS, -1, j]);
}

/**
 * Pairs [i, j] of items that occur exactly once in a[sa..ea) and once in b[sb..eb), the longest
 * chain of them increasing on both sides.
 */
function uniqueAnchors(
  a: ArrayLike<number>,
  sa: number,
  ea: number,
  b: ArrayLike<number>,
  sb: number,
  eb: number
): [number, number][] {
  const inA = new Map<number, number>();
  for (let i = sa; i < ea; i++) inA.set(a[i], inA.has(a[i]) ? -1 : i);
  const inB = new Map<number, number>();
  for (let j = sb; j < eb; j++) if (inA.has(b[j])) inB.set(b[j], inB.has(b[j]) ? -1 : j);
  const pairs: [number, number][] = [];
  for (let i = sa; i < ea; i++) {
    const j = inA.get(a[i]) === i ? (inB.get(a[i]) ?? -1) : -1;
    if (j >= 0) pairs.push([i, j]);
  }
  if (!pairs.length) return pairs;
  // Longest increasing run of b positions, by patience sorting.
  const tails: number[] = [];
  const prev = new Int32Array(pairs.length).fill(-1);
  for (let k = 0; k < pairs.length; k++) {
    const j = pairs[k][1];
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pairs[tails[mid]][1] < j) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[k] = tails[lo - 1];
    tails[lo] = k;
  }
  const chain: [number, number][] = [];
  for (let k = tails[tails.length - 1]; k >= 0; k = prev[k]) chain.push(pairs[k]);
  return chain.reverse();
}
/**
 * Readable word changes: spaces left over between two changes join them into one, and every
 * change lists its deleted words before its inserted ones.
 */
export function regroup(ops: Op[], b: Token[]): Op[] {
  const out: Op[] = [];
  let k = 0;
  while (k < ops.length) {
    if (ops[k][0] === OP_EQ) {
      out.push(ops[k++]);
      continue;
    }
    const dels: Op[] = [];
    const inss: Op[] = [];
    for (;;) {
      while (k < ops.length && ops[k][0] !== OP_EQ)
        (ops[k][0] === OP_DEL ? dels : inss).push(ops[k++]);
      // An equal run of spaces only, followed by another change, becomes part of this change.
      let e = k;
      while (e < ops.length && ops[e][0] === OP_EQ && SPACE.test(b[ops[e][2]].key)) e++;
      if (e === k || e >= ops.length || ops[e][0] === OP_EQ) break;
      for (; k < e; k++) {
        dels.push([OP_DEL, ops[k][1], -1]);
        inss.push([OP_INS, -1, ops[k][2]]);
      }
    }
    out.push(...dels, ...inss);
  }
  return out;
}
