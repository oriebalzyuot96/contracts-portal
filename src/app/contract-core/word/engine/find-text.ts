import { FindPatternError } from './find-text.enum';
import type { FindFormat } from './find-format';
import { isCatastrophic } from './regex-guard';

export { FindPatternError };

/** Longest a regex search of the whole document runs before it stops taking hits, in milliseconds. */
export const REGEX_BUDGET_MS = 1500;

/** How find compares the query with the document text. */
export interface FindOptions {
  /** Upper and lower case must match. */
  matchCase?: boolean;
  /** A hit must not run into a letter or digit on either side. */
  wholeWord?: boolean;
  /**
   * Arabic diacritics and the tatweel are skipped, and the letter variants Word users type
   * interchangeably are folded (أ إ آ ٱ to ا, ى and ئ to ي, ة to ه, ؤ to و).
   */
  ignoreDiacritics?: boolean;
  /** The query is a JavaScript regular expression; the replacement may use $1, $2... */
  regex?: boolean;
  /** Only text in this format; with an empty query, all text in it. */
  format?: FindFormat;
}

/** One hit in a text, as offsets into that text. */
export interface TextHit {
  start: number;
  end: number;
}

const DIACRITIC = /[ؐ-ًؚ-ٰٟـۖ-ۜ۟-۪ۨ-ۭ]/;
const FOLD: Readonly<Record<string, string>> = {
  أ: 'ا',
  إ: 'ا',
  آ: 'ا',
  ٱ: 'ا',
  ى: 'ي',
  ئ: 'ي',
  ة: 'ه',
  ؤ: 'و',
};
const WORD_CHAR = /[\p{L}\p{N}_]/u;

const lowered = new Map<string, string>();

/** One code unit lower-cased the way `toLocaleLowerCase` does it, remembered per code unit. */
function lower(c: string): string {
  let l = lowered.get(c);
  if (l === undefined) {
    l = c.toLocaleLowerCase();
    lowered.set(c, l);
  }
  return l;
}

/**
 * The text as compared, with the original offset of every code unit kept. `map` is null when the
 * offsets are unchanged, every code unit standing where it was.
 */
function prepare(text: string, opts: FindOptions): { s: string; map: number[] | null } {
  let s = '';
  let map: number[] | null = null;
  for (let i = 0; i < text.length; i++) {
    let c = text[i];
    if (opts.ignoreDiacritics) {
      if (DIACRITIC.test(c)) {
        map ??= identity(s.length);
        continue;
      }
      c = FOLD[c] ?? c;
    }
    if (!opts.matchCase) c = lower(c);
    s += c;
    if (c.length !== 1) map ??= identity(s.length - c.length);
    if (map) for (let k = 0; k < c.length; k++) map.push(i);
  }
  return { s, map };
}

const identity = (n: number): number[] => {
  const map = new Array<number>(n);
  for (let i = 0; i < n; i++) map[i] = i;
  return map;
};

interface CompiledQuery {
  problem: FindPatternError | null;
  re: RegExp | null;
  single: RegExp | null;
}

const compiled = new Map<string, CompiledQuery>();

/** A regex query checked and compiled once; the cached RegExp objects are only read, never run in place. */
function compile(query: string, matchCase: boolean): CompiledQuery {
  const flags = matchCase ? 'gu' : 'giu';
  const key = `${flags}\u0000${query}`;
  let hit = compiled.get(key);
  if (hit) return hit;
  let re: RegExp | null = null;
  let problem: FindPatternError | null = null;
  try {
    re = new RegExp(query, flags);
  } catch {
    problem = FindPatternError.Invalid;
  }
  if (re && isCatastrophic(query)) {
    problem = FindPatternError.TooSlow;
    re = null;
  }
  hit = { problem, re, single: re ? new RegExp(re.source, re.flags.replace('g', '')) : null };
  if (compiled.size >= 32) compiled.clear();
  compiled.set(key, hit);
  return hit;
}

/** Why a regex query is not searched, or null when it can be; null too for a plain query. */
export function queryProblem(query: string, opts: FindOptions): FindPatternError | null {
  if (!opts.regex || !query) return null;
  return compile(query, !!opts.matchCase).problem;
}

/** The regular expression a regex query makes, or null when it is not valid or could freeze the page. */
export function queryRegex(query: string, opts: FindOptions): RegExp | null {
  if (!query) return new RegExp(query, opts.matchCase ? 'gu' : 'giu');
  const re = compile(query, !!opts.matchCase).re;
  return re && new RegExp(re.source, re.flags);
}

/** The text a hit is replaced with: a regex replacement fills in its groups from the matched text. */
export function replacementFor(
  matched: string,
  query: string,
  value: string,
  opts: FindOptions
): string {
  if (!opts.regex) return value;
  const single = query
    ? compile(query, !!opts.matchCase).single
    : new RegExp(query, opts.matchCase ? 'u' : 'iu');
  return single ? matched.replace(single, value) : value;
}

function findRegex(text: string, query: string, opts: FindOptions, deadline: number): TextHit[] {
  const re = query ? compile(query, !!opts.matchCase).re : queryRegex(query, opts);
  if (!re) return [];
  // Case is left to the i flag, so the pattern sees the text as written.
  const { s, map } = prepare(text, { ...opts, matchCase: true });
  const out: TextHit[] = [];
  for (const m of s.matchAll(re)) {
    if (performance.now() > deadline) break;
    if (!m[0].length) continue;
    const from = m.index!;
    const last = from + m[0].length - 1;
    const start = map ? map[from] : from;
    const end = (map ? map[last] : last) + 1;
    if (
      opts.wholeWord &&
      (WORD_CHAR.test(text[start - 1] ?? '') || WORD_CHAR.test(text[end] ?? ''))
    )
      continue;
    out.push({ start, end });
  }
  return out;
}

let lastQuery: { query: string; matchCase: boolean; ignoreDiacritics: boolean; q: string } | null =
  null;

function preparedQuery(query: string, opts: FindOptions): string {
  const matchCase = !!opts.matchCase;
  const ignoreDiacritics = !!opts.ignoreDiacritics;
  if (
    lastQuery &&
    lastQuery.query === query &&
    lastQuery.matchCase === matchCase &&
    lastQuery.ignoreDiacritics === ignoreDiacritics
  )
    return lastQuery.q;
  const q = prepare(query, opts).s;
  lastQuery = { query, matchCase, ignoreDiacritics, q };
  return q;
}

/**
 * Every non-overlapping hit of `query` in `text`, as offsets into `text`. A regex search stops
 * taking further hits once `deadline` (a performance.now() time) has passed.
 */
export function findInText(
  text: string,
  query: string,
  opts: FindOptions = {},
  deadline = Infinity
): TextHit[] {
  if (!query) return [];
  if (opts.regex) return findRegex(text, query, opts, deadline);
  const q = preparedQuery(query, opts);
  if (!q) return [];
  const { s, map } = prepare(text, opts);
  const out: TextHit[] = [];
  for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + q.length)) {
    const last = i + q.length - 1;
    const start = map ? map[i] : i;
    let end = (map ? map[last] : last) + 1;
    // Marks written on the last letter belong to the hit, so replacing it leaves none behind.
    if (opts.ignoreDiacritics) while (end < text.length && DIACRITIC.test(text[end])) end++;
    if (
      opts.wholeWord &&
      (WORD_CHAR.test(text[start - 1] ?? '') || WORD_CHAR.test(text[end] ?? ''))
    )
      continue;
    out.push({ start, end });
  }
  return out;
}
