/**
 * The Unicode Bidirectional Algorithm (UAX #9): paragraph level (P2-P3, isolates skipped),
 * explicit embeddings, overrides and isolates (X1-X10, depth 125), weak types (W1-W7), bracket
 * pairs (BD16, N0), neutrals (N1-N2), implicit levels (I1-I2), line levels (L1), reordering (L2)
 * and mirroring (L4). Each paragraph (ended by a paragraph separator) is resolved on its own as one
 * line.
 */
import { bidiClass, bracketType, canonicalBracket, closingBracketOf, mirror } from './bidi-data';
import type {
  BidiParagraph,
  BracketOpener,
  BracketPair,
  DirectionalStatus,
  IsolatingRunSequence,
} from '../../types/fonts-bidi.types';
import { BidiClass } from '../../enums/fonts-bidi-class.enum';
import { BracketType } from '../../enums/fonts-bracket-type.enum';
import { TextDirection } from '../../enums/fonts-text-direction.enum';

export { bidiClass, mirror };

const MAX_DEPTH = 125;
const MAX_BRACKET_STACK = 63;

const isIsolateInitiator = (t: BidiClass) =>
  t === BidiClass.LRI || t === BidiClass.RLI || t === BidiClass.FSI;
const isIsolateControl = (t: BidiClass) => isIsolateInitiator(t) || t === BidiClass.PDI;
const isRemovedByX9 = (t: BidiClass) =>
  t === BidiClass.RLE ||
  t === BidiClass.LRE ||
  t === BidiClass.RLO ||
  t === BidiClass.LRO ||
  t === BidiClass.PDF ||
  t === BidiClass.BN;
const isNeutralOrIsolate = (t: BidiClass) =>
  t === BidiClass.B ||
  t === BidiClass.S ||
  t === BidiClass.WS ||
  t === BidiClass.ON ||
  isIsolateControl(t);
const directionOfLevel = (level: number) => (level & 1 ? BidiClass.R : BidiClass.L);
const leastOddAbove = (level: number) => (level + 1) | 1;
const leastEvenAbove = (level: number) => (level + 2) & ~1;

/** L for L; R for R, AL, EN and AN (as N0 and N1 count them); null for anything else. */
function strongForNeutrals(t: BidiClass): BidiClass | null {
  if (t === BidiClass.L) return BidiClass.L;
  if (t === BidiClass.R || t === BidiClass.AL || t === BidiClass.EN || t === BidiClass.AN)
    return BidiClass.R;
  return null;
}

/** BD9: the matching PDI of each isolate initiator (-1 when unmatched). */
function matchIsolates(types: readonly BidiClass[]): Int32Array {
  const pdiOf = new Int32Array(types.length).fill(-1);
  const open: number[] = [];
  types.forEach((t, i) => {
    if (isIsolateInitiator(t)) open.push(i);
    else if (t === BidiClass.PDI && open.length) {
      pdiOf[open.pop()!] = i;
    }
  });
  return pdiOf;
}

/** P2-P3 over [start, end): 0 or 1 for the first strong character outside isolates, null when none. */
function firstStrongLevel(
  types: readonly BidiClass[],
  pdiOf: Int32Array,
  start: number,
  end: number
): 0 | 1 | null {
  for (let i = start; i < end; i++) {
    const t = types[i];
    if (t === BidiClass.L) return 0;
    if (t === BidiClass.R || t === BidiClass.AL) return 1;
    if (isIsolateInitiator(t)) {
      if (pdiOf[i] < 0) return null;
      i = pdiOf[i];
    }
  }
  return null;
}

/** P2-P3: the level of the first strong character, isolates skipped (0 when there is none). */
export function paragraphLevel(cps: readonly number[]): 0 | 1 {
  const types = cps.map(bidiClass);
  return firstStrongLevel(types, matchIsolates(types), 0, types.length) ?? 0;
}

/** X1-X8: explicit levels, and types changed by overrides. */
function explicitLevels(
  original: readonly BidiClass[],
  types: BidiClass[],
  pdiOf: Int32Array,
  base: number
): Uint8Array {
  const levels = new Uint8Array(original.length);
  const stack: DirectionalStatus[] = [{ level: base, override: null, isolate: false }];
  let overflowIsolates = 0;
  let overflowEmbeddings = 0;
  let validIsolates = 0;
  const top = () => stack[stack.length - 1];
  for (let i = 0; i < original.length; i++) {
    const t = original[i];
    const current = top();
    switch (t) {
      case BidiClass.RLE:
      case BidiClass.LRE:
      case BidiClass.RLO:
      case BidiClass.LRO: {
        const rtl = t === BidiClass.RLE || t === BidiClass.RLO;
        const level = rtl ? leastOddAbove(current.level) : leastEvenAbove(current.level);
        if (level <= MAX_DEPTH && overflowIsolates === 0 && overflowEmbeddings === 0) {
          const override =
            t === BidiClass.RLO ? BidiClass.R : t === BidiClass.LRO ? BidiClass.L : null;
          stack.push({ level, override, isolate: false });
        } else if (overflowIsolates === 0) overflowEmbeddings++;
        levels[i] = current.level;
        break;
      }
      case BidiClass.RLI:
      case BidiClass.LRI:
      case BidiClass.FSI: {
        levels[i] = current.level;
        if (current.override) types[i] = current.override;
        let rtl = t === BidiClass.RLI;
        if (t === BidiClass.FSI)
          rtl =
            firstStrongLevel(original, pdiOf, i + 1, pdiOf[i] >= 0 ? pdiOf[i] : original.length) ===
            1;
        const level = rtl ? leastOddAbove(current.level) : leastEvenAbove(current.level);
        if (level <= MAX_DEPTH && overflowIsolates === 0 && overflowEmbeddings === 0) {
          validIsolates++;
          stack.push({ level, override: null, isolate: true });
        } else overflowIsolates++;
        break;
      }
      case BidiClass.PDI: {
        if (overflowIsolates > 0) overflowIsolates--;
        else if (validIsolates > 0) {
          overflowEmbeddings = 0;
          while (!top().isolate) stack.pop();
          stack.pop();
          validIsolates--;
        }
        const after = top();
        levels[i] = after.level;
        if (after.override) types[i] = after.override;
        break;
      }
      case BidiClass.PDF:
        if (overflowIsolates === 0) {
          if (overflowEmbeddings > 0) overflowEmbeddings--;
          else if (!current.isolate && stack.length >= 2) stack.pop();
        }
        levels[i] = current.level;
        break;
      case BidiClass.B:
        levels[i] = base;
        break;
      case BidiClass.BN:
        levels[i] = current.level;
        break;
      default:
        levels[i] = current.level;
        if (current.override) types[i] = current.override;
    }
  }
  return levels;
}

/** X10: isolating run sequences, with their sos and eos. */
function isolatingRunSequences(
  original: readonly BidiClass[],
  levels: Uint8Array,
  pdiOf: Int32Array,
  base: number
): IsolatingRunSequence[] {
  const runs: number[][] = [];
  let previousLevel = -1;
  for (let i = 0; i < original.length; i++) {
    if (isRemovedByX9(original[i])) continue;
    if (levels[i] !== previousLevel || !runs.length) runs.push([]);
    runs[runs.length - 1].push(i);
    previousLevel = levels[i];
  }
  const runByStart = new Map<number, number[]>(runs.map(run => [run[0], run]));
  const consumed = new Set<number[]>();
  const sequences: IsolatingRunSequence[] = [];
  const neighbourLevel = (from: number, step: 1 | -1) => {
    for (let i = from + step; i >= 0 && i < original.length; i += step)
      if (!isRemovedByX9(original[i])) return levels[i];
    return base;
  };
  for (const run of runs) {
    if (consumed.has(run)) continue;
    const indices = [...run];
    let tail = run;
    for (;;) {
      const last = tail[tail.length - 1];
      const next =
        isIsolateInitiator(original[last]) && pdiOf[last] >= 0
          ? runByStart.get(pdiOf[last])
          : undefined;
      if (!next || consumed.has(next)) break;
      consumed.add(next);
      indices.push(...next);
      tail = next;
    }
    const level = levels[indices[0]];
    const last = indices[indices.length - 1];
    const before = neighbourLevel(indices[0], -1);
    const after = isIsolateInitiator(original[last]) ? base : neighbourLevel(last, 1);
    sequences.push({
      indices,
      level,
      sos: directionOfLevel(Math.max(level, before)),
      eos: directionOfLevel(Math.max(level, after)),
    });
  }
  return sequences;
}

function resolveWeakTypes(t: BidiClass[], sos: BidiClass): void {
  const m = t.length;
  for (let k = 0; k < m; k++) {
    if (t[k] !== BidiClass.NSM) continue;
    t[k] = k === 0 ? sos : isIsolateControl(t[k - 1]) ? BidiClass.ON : t[k - 1];
  }
  let lastStrong = sos;
  for (let k = 0; k < m; k++) {
    if (t[k] === BidiClass.L || t[k] === BidiClass.R || t[k] === BidiClass.AL) lastStrong = t[k];
    else if (t[k] === BidiClass.EN && lastStrong === BidiClass.AL) t[k] = BidiClass.AN;
  }
  for (let k = 0; k < m; k++) if (t[k] === BidiClass.AL) t[k] = BidiClass.R;
  for (let k = 1; k < m - 1; k++) {
    const [a, b] = [t[k - 1], t[k + 1]];
    if (t[k] === BidiClass.ES && a === BidiClass.EN && b === BidiClass.EN) t[k] = BidiClass.EN;
    else if (t[k] === BidiClass.CS && a === b && (a === BidiClass.EN || a === BidiClass.AN))
      t[k] = a;
  }
  for (let k = 0; k < m; k++) {
    if (t[k] !== BidiClass.ET) continue;
    let end = k;
    while (end < m && t[end] === BidiClass.ET) end++;
    if ((k > 0 && t[k - 1] === BidiClass.EN) || (end < m && t[end] === BidiClass.EN))
      t.fill(BidiClass.EN, k, end);
    k = end - 1;
  }
  for (let k = 0; k < m; k++)
    if (t[k] === BidiClass.ES || t[k] === BidiClass.ET || t[k] === BidiClass.CS)
      t[k] = BidiClass.ON;
  lastStrong = sos;
  for (let k = 0; k < m; k++) {
    if (t[k] === BidiClass.L || t[k] === BidiClass.R) lastStrong = t[k];
    else if (t[k] === BidiClass.EN && lastStrong === BidiClass.L) t[k] = BidiClass.L;
  }
}

/** BD16: bracket pairs of a sequence, by position of the opening bracket. */
function bracketPairs(
  cps: readonly number[],
  indices: readonly number[],
  t: readonly BidiClass[]
): BracketPair[] {
  const stack: BracketOpener[] = [];
  const pairs: BracketPair[] = [];
  for (let k = 0; k < indices.length; k++) {
    if (t[k] !== BidiClass.ON) continue;
    const cp = cps[indices[k]];
    const type = bracketType(cp);
    if (type === BracketType.Open) {
      if (stack.length === MAX_BRACKET_STACK) break;
      stack.push({ close: closingBracketOf(cp), position: k });
    } else if (type === BracketType.Close) {
      const close = canonicalBracket(cp);
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].close !== close) continue;
        pairs.push({ open: stack[s].position, close: k });
        stack.length = s;
        break;
      }
    }
  }
  return pairs.sort((a, b) => a.open - b.open);
}

/** N0: brackets take the direction of what they enclose, or of the context before them. */
function resolveBrackets(
  cps: readonly number[],
  seq: IsolatingRunSequence,
  t: BidiClass[],
  initial: readonly BidiClass[]
): void {
  const e = directionOfLevel(seq.level);
  const opposite = e === BidiClass.L ? BidiClass.R : BidiClass.L;
  for (const { open, close } of bracketPairs(cps, seq.indices, t)) {
    let foundE = false;
    let foundOpposite = false;
    for (let k = open + 1; k < close; k++) {
      const s = strongForNeutrals(t[k]);
      if (s === e) foundE = true;
      else if (s === opposite) foundOpposite = true;
    }
    let direction: BidiClass;
    if (foundE) direction = e;
    else if (foundOpposite) {
      let context = seq.sos;
      for (let k = open - 1; k >= 0; k--) {
        const s = strongForNeutrals(t[k]);
        if (s) {
          context = s;
          break;
        }
      }
      direction = context === opposite ? opposite : e;
    } else continue;
    for (const at of [open, close]) {
      t[at] = direction;
      for (let k = at + 1; k < t.length && initial[k] === BidiClass.NSM; k++) t[k] = direction;
    }
  }
}

function resolveNeutrals(t: BidiClass[], seq: IsolatingRunSequence): void {
  const m = t.length;
  const e = directionOfLevel(seq.level);
  for (let k = 0; k < m; k++) {
    if (!isNeutralOrIsolate(t[k])) continue;
    let end = k;
    while (end < m && isNeutralOrIsolate(t[end])) end++;
    const before = k === 0 ? seq.sos : (strongForNeutrals(t[k - 1]) ?? e);
    const after = end === m ? seq.eos : (strongForNeutrals(t[end]) ?? e);
    t.fill(before === after ? before : e, k, end);
    k = end - 1;
  }
}

function resolveParagraph(cps: readonly number[], direction: TextDirection): BidiParagraph {
  const original = cps.map(bidiClass);
  const types = original.slice();
  const pdiOf = matchIsolates(original);
  const base =
    direction === TextDirection.Ltr
      ? 0
      : direction === TextDirection.Rtl
        ? 1
        : (firstStrongLevel(original, pdiOf, 0, original.length) ?? 0);
  const levels = explicitLevels(original, types, pdiOf, base);

  for (const seq of isolatingRunSequences(original, levels, pdiOf, base)) {
    const t = seq.indices.map(i => types[i]);
    const initial = t.slice();
    resolveWeakTypes(t, seq.sos);
    resolveBrackets(cps, seq, t, initial);
    resolveNeutrals(t, seq);
    seq.indices.forEach((i, k) => {
      const even = seq.level % 2 === 0;
      if (even)
        levels[i] =
          seq.level +
          (t[k] === BidiClass.R ? 1 : t[k] === BidiClass.AN || t[k] === BidiClass.EN ? 2 : 0);
      else
        levels[i] =
          seq.level +
          (t[k] === BidiClass.L || t[k] === BidiClass.EN || t[k] === BidiClass.AN ? 1 : 0);
    });
  }
  for (let i = 0; i < original.length; i++)
    if (isRemovedByX9(original[i])) levels[i] = i > 0 ? levels[i - 1] : base;

  let trailing = true;
  for (let i = original.length - 1; i >= 0; i--) {
    const c = original[i];
    if (c === BidiClass.B || c === BidiClass.S) {
      levels[i] = base;
      trailing = true;
    } else if (c === BidiClass.WS || isIsolateControl(c) || isRemovedByX9(c)) {
      if (trailing) levels[i] = base;
    } else trailing = false;
  }
  return { levels, paragraphLevel: base };
}

/** Resolved embedding level of every code point; each paragraph is treated as one line. */
export function resolveLevels(
  cps: readonly number[],
  direction: TextDirection = TextDirection.Auto
): BidiParagraph {
  const levels = new Uint8Array(cps.length);
  let first = direction === TextDirection.Rtl ? 1 : 0;
  for (let start = 0; start < cps.length; ) {
    let end = start;
    while (end < cps.length && bidiClass(cps[end]) !== BidiClass.B) end++;
    end = Math.min(end + 1, cps.length);
    const paragraph = resolveParagraph(cps.slice(start, end), direction);
    levels.set(paragraph.levels, start);
    if (start === 0) first = paragraph.paragraphLevel;
    start = end;
  }
  return { levels, paragraphLevel: first };
}

/** L2: the visual order of items with these levels (indices in logical order, left to right). */
export function reorder(levels: ArrayLike<number>): number[] {
  const order = Array.from({ length: levels.length }, (_, i) => i);
  let max = 0;
  let minOdd = 255;
  for (let i = 0; i < levels.length; i++) {
    max = Math.max(max, levels[i]);
    if (levels[i] & 1) minOdd = Math.min(minOdd, levels[i]);
  }
  for (let level = max; level >= minOdd && level > 0; level--) {
    for (let i = 0; i < order.length; i++) {
      if (levels[order[i]] < level) continue;
      let end = i;
      while (end < order.length && levels[order[end]] >= level) end++;
      const slice = order.slice(i, end).reverse();
      for (let k = 0; k < slice.length; k++) order[i + k] = slice[k];
      i = end;
    }
  }
  return order;
}

/** Bidi formatting characters, which have no visible form. */
export function isBidiControl(cp: number): boolean {
  if (cp === 0x200e || cp === 0x200f || cp === 0x061c) return true;
  const t = bidiClass(cp);
  return isIsolateControl(t) || (isRemovedByX9(t) && t !== BidiClass.BN);
}

/** Text in visual order (bidi controls dropped, mirrored where drawn right to left). */
export function visualString(text: string, direction: TextDirection = TextDirection.Auto): string {
  const cps = Array.from(text, c => c.codePointAt(0)!);
  const { levels } = resolveLevels(cps, direction);
  return reorder(levels)
    .filter(i => !isBidiControl(cps[i]))
    .map(i => String.fromCodePoint(levels[i] & 1 ? mirror(cps[i]) : cps[i]))
    .join('');
}
