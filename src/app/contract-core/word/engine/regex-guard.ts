/**
 * A static check for regular expressions whose backtracking can blow up (ReDoS): a repeated group
 * that itself holds a repetition or a back-reference ("star height" above one), or whose
 * alternatives can start with the same atom, as in (a|a)*. JavaScript cannot interrupt a running
 * match, so such patterns are refused before they run.
 */

/** The largest {n,m} upper bound still treated as a fixed count rather than a repetition. */
const SMALL_REPEAT = 1;

interface Group {
  /** The group holds a repetition (*, +, {n,} or {n,m} with m > 1) or a back-reference. */
  repeats: boolean;
  /** The first atom of each alternative, as written. */
  firsts: string[];
  /** The next atom starts an alternative. */
  atStart: boolean;
}

const newGroup = (): Group => ({ repeats: false, firsts: [], atStart: true });

const QUANTIFIER = /\{(\d+)(,(\d*))?\}\??/y;
const GROUP_HEAD = /\(\?(<[=!]|<[^>]*>|[:=!])?/y;

/** Length of the quantifier at `i` and whether it repeats, or null when there is none. */
function quantifierAt(src: string, i: number): { length: number; repeats: boolean } | null {
  const c = src[i];
  if (c === '*' || c === '+') return { length: src[i + 1] === '?' ? 2 : 1, repeats: true };
  if (c === '?') return { length: src[i + 1] === '?' ? 2 : 1, repeats: false };
  if (c !== '{') return null;
  QUANTIFIER.lastIndex = i;
  const m = QUANTIFIER.exec(src);
  if (!m) return null;
  const max = m[2] === undefined ? +m[1] : m[3] === '' ? Infinity : +m[3];
  return { length: m[0].length, repeats: max > SMALL_REPEAT };
}

/** Where the atom starting at `i` ends: an escape, a character class or one character. */
function atomEnd(src: string, i: number): number {
  if (src[i] === '\\') return i + 2;
  if (src[i] !== '[') return i + 1;
  let j = i + 1;
  if (src[j] === '^') j++;
  if (src[j] === ']') j++;
  while (j < src.length && src[j] !== ']') j += src[j] === '\\' ? 2 : 1;
  return j + 1;
}

/** True when a match of the pattern may backtrack exponentially on text that almost matches. */
export function isCatastrophic(src: string): boolean {
  const stack: Group[] = [newGroup()];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const top = stack[stack.length - 1];
    if (c === '(') {
      stack.push(newGroup());
      // (?:, (?=, (?!, (?<=, (?<! and (?<name> belong to the group's opening.
      GROUP_HEAD.lastIndex = i;
      const head = GROUP_HEAD.exec(src);
      i += head ? head[0].length : 1;
      continue;
    }
    if (c === '|') {
      top.atStart = true;
      i++;
      continue;
    }
    if (c === ')' && stack.length > 1) {
      const closed = stack.pop()!;
      const parent = stack[stack.length - 1];
      const q = quantifierAt(src, i + 1);
      const ambiguous = new Set(closed.firsts).size < closed.firsts.length;
      if (q?.repeats && (closed.repeats || ambiguous)) return true;
      if (closed.repeats || q?.repeats) parent.repeats = true;
      if (parent.atStart) {
        parent.firsts.push(closed.firsts.join('|'));
        parent.atStart = false;
      }
      i += 1 + (q?.length ?? 0);
      continue;
    }
    const end = atomEnd(src, i);
    if (top.atStart) {
      top.firsts.push(src.slice(i, end));
      top.atStart = false;
    }
    const q = quantifierAt(src, end);
    if (q?.repeats || (c === '\\' && /[1-9k]/.test(src[i + 1] ?? ''))) top.repeats = true;
    i = end + (q?.length ?? 0);
  }
  return false;
}
