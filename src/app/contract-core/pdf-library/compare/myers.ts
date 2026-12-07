/**
 * The O(ND) difference algorithm of Myers in its linear-space form: the middle snake of each box
 * is found by searching from both ends, and the two halves are solved the same way, so memory
 * stays proportional to the edit distance explored, not to the product of the lengths. A cost
 * budget turns the search into a heuristic split (the furthest point reached) on unrelated
 * inputs, which keeps the result a valid edit script while bounding the time.
 */
import { COMPARE_LIMITS } from '../constants/compare.constants';
import type { DiffOptions, DiffResult, MatchRun } from '../types/compare.types';
import type { Split } from '../models/compare-split.model';
/**
 * The furthest x reachable on diagonal `k` at depth `d` from the neighbours of depth `d - 1`
 * (before following the snake), or -1 when every move would leave the box.
 */
function step(v: Int32Array, off: number, k: number, d: number, n: number, m: number): number {
  if (d === 0) return 0;
  const down = k < d ? v[off + k + 1] : -1;
  const right = k > -d ? v[off + k - 1] : -1;
  let x = -1;
  if (down >= 0 && down - (k + 1) < m) x = down;
  if (right >= 0 && right < n && right + 1 > x) x = right + 1;
  return x;
}

class Differ {
  readonly matches: MatchRun[] = [];
  approximate = false;
  #cost = 0;
  readonly #forward: Int32Array;
  readonly #backward: Int32Array;
  readonly #offset: number;
  readonly #maxDepth: number;

  constructor(
    private readonly a: Int32Array,
    private readonly b: Int32Array,
    private readonly maxCost: number,
    private readonly minDepth: number
  ) {
    const half = Math.ceil((a.length + b.length) / 2) + 1;
    const affordable = Math.max(minDepth, Math.ceil(Math.sqrt(Math.max(0, maxCost))) + 1);
    this.#maxDepth = Math.min(half, affordable);
    this.#offset = this.#maxDepth + 2;
    this.#forward = new Int32Array(2 * this.#offset + 1);
    this.#backward = new Int32Array(2 * this.#offset + 1);
  }

  run(): void {
    const stack: number[] = [0, this.a.length, 0, this.b.length];
    const { a, b } = this;
    while (stack.length) {
      let bHi = stack.pop()!;
      let bLo = stack.pop()!;
      let aHi = stack.pop()!;
      let aLo = stack.pop()!;
      let prefix = 0;
      while (aLo + prefix < aHi && bLo + prefix < bHi && a[aLo + prefix] === b[bLo + prefix]) {
        prefix++;
      }
      if (prefix) this.matches.push({ aStart: aLo, bStart: bLo, length: prefix });
      aLo += prefix;
      bLo += prefix;
      let suffix = 0;
      while (
        aHi - suffix > aLo &&
        bHi - suffix > bLo &&
        a[aHi - suffix - 1] === b[bHi - suffix - 1]
      ) {
        suffix++;
      }
      if (suffix) this.matches.push({ aStart: aHi - suffix, bStart: bHi - suffix, length: suffix });
      aHi -= suffix;
      bHi -= suffix;
      const n = aHi - aLo;
      const m = bHi - bLo;
      if (n === 0 || m === 0) continue;
      const split = this.middle(aLo, aHi, bLo, bHi);
      if (!split) continue;
      if (split.u > split.x) {
        this.matches.push({
          aStart: aLo + split.x,
          bStart: bLo + split.y,
          length: split.u - split.x,
        });
      }
      const leftWhole = split.x === n && split.y === m;
      const rightWhole = split.u === 0 && split.v === 0;
      if (leftWhole || rightWhole) continue;
      stack.push(aLo + split.u, aHi, bLo + split.v, bHi);
      stack.push(aLo, aLo + split.x, bLo, bLo + split.y);
    }
    this.matches.sort((p, q) => p.aStart - q.aStart);
  }

  /** The middle snake of a box; undefined to leave the box unmatched. */
  private middle(aLo: number, aHi: number, bLo: number, bHi: number): Split | undefined {
    const { a, b } = this;
    const n = aHi - aLo;
    const m = bHi - bLo;
    const delta = n - m;
    const odd = (delta & 1) !== 0;
    const vf = this.#forward;
    const vb = this.#backward;
    const off = this.#offset;
    const limit = Math.min(Math.ceil((n + m) / 2), this.#maxDepth);
    for (let d = 0; d <= limit; d++) {
      if (this.#cost > this.maxCost && d >= this.minDepth) return this.heuristicSplit(n, m, d - 1);
      for (let k = -d; k <= d; k += 2) {
        let x = step(vf, off, k, d, n, m);
        if (x < 0) {
          vf[off + k] = -1;
          continue;
        }
        let y = x - k;
        const x0 = x;
        const y0 = y;
        while (x < n && y < m && a[aLo + x] === b[bLo + y]) {
          x++;
          y++;
        }
        vf[off + k] = x;
        const kr = delta - k;
        if (odd && kr >= -(d - 1) && kr <= d - 1 && vb[off + kr] >= 0 && x + vb[off + kr] >= n) {
          return { x: x0, y: y0, u: x, v: y };
        }
      }
      for (let k = -d; k <= d; k += 2) {
        let x = step(vb, off, k, d, n, m);
        if (x < 0) {
          vb[off + k] = -1;
          continue;
        }
        let y = x - k;
        const x0 = x;
        const y0 = y;
        while (x < n && y < m && a[aHi - 1 - x] === b[bHi - 1 - y]) {
          x++;
          y++;
        }
        vb[off + k] = x;
        const kf = delta - k;
        if (!odd && kf >= -d && kf <= d && vf[off + kf] >= 0 && x + vf[off + kf] >= n) {
          return { x: n - x, y: m - y, u: n - x0, v: m - y0 };
        }
      }
      this.#cost += 2 * (d + 1);
    }
    return this.heuristicSplit(n, m, limit);
  }

  /** Splits at the furthest point the forward search reached at depth `d`. */
  private heuristicSplit(n: number, m: number, d: number): Split | undefined {
    this.approximate = true;
    const vf = this.#forward;
    const off = this.#offset;
    let best = 0;
    let bestX = 0;
    let bestY = 0;
    for (let k = -d; k <= d; k += 2) {
      const x = vf[off + k];
      const y = x - k;
      if (x < 0 || x > n || y < 0 || y > m) continue;
      if (x + y > best) {
        best = x + y;
        bestX = x;
        bestY = y;
      }
    }
    if (best === 0 || (bestX === n && bestY === m)) return undefined;
    return { x: bestX, y: bestY, u: bestX, v: bestY };
  }
}

/**
 * The matching runs between two sequences of integers (interned words or lines). Everything
 * outside the runs is deleted from `a` or inserted from `b`.
 */
export function diffSequences(a: Int32Array, b: Int32Array, options: DiffOptions = {}): DiffResult {
  const differ = new Differ(
    a,
    b,
    options.maxCost ?? COMPARE_LIMITS.maxDiffCost,
    options.minDepth ?? COMPARE_LIMITS.minDiffDepth
  );
  differ.run();
  const merged: MatchRun[] = [];
  for (const run of differ.matches) {
    const last = merged[merged.length - 1];
    if (
      last &&
      last.aStart + last.length === run.aStart &&
      last.bStart + last.length === run.bStart
    ) {
      merged[merged.length - 1] = {
        aStart: last.aStart,
        bStart: last.bStart,
        length: last.length + run.length,
      };
    } else {
      merged.push(run);
    }
  }
  return { matches: merged, approximate: differ.approximate };
}

/** Maps distinct strings to small integers, shared between the two sides of a diff. */
export class Interner {
  readonly #ids = new Map<string, number>();

  id(key: string): number {
    let id = this.#ids.get(key);
    if (id === undefined) {
      id = this.#ids.size;
      this.#ids.set(key, id);
    }
    return id;
  }

  get size(): number {
    return this.#ids.size;
  }
}
