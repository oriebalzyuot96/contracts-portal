import type { Searchable } from './models/command-search.model';
/** Arabic letters that people type interchangeably, and the marks they leave out. */
const FOLD: [RegExp, string][] = [
  [/[ً-ْٰـ]/g, ''],
  [/[أإآٱ]/g, 'ا'],
  [/ى/g, 'ي'],
  [/ة/g, 'ه'],
  [/ؤ/g, 'و'],
  [/ئ/g, 'ي'],
];

export function foldText(text: string): string {
  let out = text.toLocaleLowerCase();
  for (const [re, to] of FOLD) out = out.replace(re, to);
  return out.trim();
}

/** Folded command texts; the texts are labels, keywords and shortcuts, so the set stays small. */
const folded = new Map<string, string>();
const FOLDED_MAX = 4000;

function foldCached(text: string): string {
  let out = folded.get(text);
  if (out === undefined) {
    if (folded.size >= FOLDED_MAX) folded.clear();
    out = foldText(text);
    folded.set(text, out);
  }
  return out;
}

/**
 * How well `query` matches `text`, higher is better, or 0 for no match: a whole-word or prefix match
 * beats a match inside a word, which beats the letters appearing in order (a fuzzy match).
 */
export function fuzzyScore(query: string, text: string): number {
  return foldedScore(foldText(query), foldText(text));
}

function foldedScore(q: string, t: string): number {
  if (!q) return 1;
  if (!t) return 0;
  if (t.startsWith(q)) return 100 - Math.min(t.length - q.length, 40) * 0.1;
  const at = t.indexOf(q);
  if (at >= 0) return (/\s/.test(t[at - 1] ?? ' ') ? 80 : 60) - at * 0.1;
  let i = 0;
  let gaps = 0;
  let last = -1;
  for (let j = 0; j < t.length && i < q.length; j++) {
    if (t[j] !== q[i]) continue;
    if (last >= 0 && j > last + 1) gaps++;
    last = j;
    i++;
  }
  return i === q.length ? Math.max(1, 40 - gaps * 4) : 0;
}

/**
 * The items matching the query, best first. With no query, recently used items lead in the order
 * they were used and the rest keep their place.
 */
export function searchCommands<T extends Searchable>(items: readonly T[], query: string, recent: readonly string[] = []): T[] {
  const rank = (id: string) => {
    const i = recent.indexOf(id);
    return i < 0 ? recent.length : i;
  };
  if (!query.trim()) return [...items].sort((a, b) => rank(a.id) - rank(b.id));
  const q = foldText(query);
  return items
    .map((item, order) => ({ item, order, score: Math.max(...item.texts.map((t) => foldedScore(q, foldCached(t)))) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || rank(a.item.id) - rank(b.item.id) || a.order - b.order)
    .map((x) => x.item);
}
