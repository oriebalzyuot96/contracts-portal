const AR_PREFIXES = ['وبال', 'وال', 'بال', 'فال', 'كال', 'لل', 'ال', 'و', 'ف', 'ب', 'ل', 'ك', 'س'];
const AR_SUFFIXES = ['هما', 'كما', 'تما', 'هم', 'هن', 'كم', 'كن', 'نا', 'ها', 'ات', 'ان', 'ين', 'ون', 'وا', 'تم', 'ية', 'ه', 'ك', 'ي', 'ة', 'ت'];
const EN_SUFFIXES: [string, string][] = [
  ["'s", ''],
  ['ies', 'y'],
  ['ied', 'y'],
  ['es', ''],
  ['s', ''],
  ['ed', ''],
  ['ed', 'e'],
  ['d', ''],
  ['ing', ''],
  ['ing', 'e'],
  ['ly', ''],
  ['er', ''],
  ['est', ''],
];

export const isArabic = (w: string) => /[؀-ۿ]/.test(w);
export const isLatin = (w: string) => /^[A-Za-z'’-]+$/.test(w);

/** One spelling for comparing: lower case, no diacritics or tatweel, one form of alef, yeh and teh marbuta. */
export function normalize(word: string): string {
  return word
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

export function wordsFromTxt(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

export interface SpellIndexData {
  words: string[];
  list: string[];
  raw: string[];
  byLength: Record<number, number[]>;
  arabic: boolean[];
}

export function buildSpellIndex(sources: string[][]): SpellIndexData {
  const words = new Set<string>();
  const list: string[] = [];
  const raw: string[] = [];
  const arabic: boolean[] = [];
  const byLength = new Map<number, number[]>();
  for (const src of sources) {
    for (const w of src) {
      const n = normalize(w);
      if (!n || words.has(n)) continue;
      const rank = list.length;
      words.add(n);
      list.push(n);
      raw.push(w);
      arabic.push(isArabic(n));
      const same = byLength.get(n.length);
      if (same) same.push(rank);
      else byLength.set(n.length, [rank]);
    }
  }
  const byLengthRec: Record<number, number[]> = {};
  for (const [k, v] of byLength) byLengthRec[k] = v;
  return { words: [...words], list, raw, byLength: byLengthRec, arabic };
}

export function judgeWord(
  word: string,
  loaded: boolean,
  known: (n: string) => boolean,
  ignored: Set<string>
): boolean {
  if (!loaded) return true;
  const arabic = isArabic(word);
  if (!arabic && !isLatin(word)) return true;
  if (!arabic && word.length > 1 && word === word.toUpperCase()) return true;
  const n = normalize(word);
  if (known(n) || ignored.has(n)) return true;
  return arabic ? arabicStems(n).some(s => known(s)) : englishStems(n).some(s => known(s));
}

export function arabicStems(n: string): string[] {
  const out: string[] = [];
  const bases = [n, ...AR_PREFIXES.filter(p => n.startsWith(p) && n.length - p.length >= 2).map(p => n.slice(p.length))];
  for (const b of bases) {
    out.push(b);
    for (const s of AR_SUFFIXES) {
      if (b.endsWith(s) && b.length - s.length >= 2) {
        out.push(b.slice(0, -s.length), b.slice(0, -s.length) + 'ه');
      }
    }
    out.push('ال' + b);
  }
  return out;
}

export function englishStems(n: string): string[] {
  const out: string[] = [];
  for (const [suffix, add] of EN_SUFFIXES) {
    if (n.endsWith(suffix) && n.length - suffix.length >= 2) {
      const stem = n.slice(0, -suffix.length);
      out.push(stem + add);
      if (/(.)\1$/.test(stem)) out.push(stem.slice(0, -1));
    }
  }
  return out;
}

export function suggestWord(word: string, max: number, data: SpellIndexData | null): string[] {
  if (!data) return [];
  const n = normalize(word);
  const arabic = isArabic(word);
  const found = near(n, arabic, data);
  if (!found.length && arabic) {
    const p = AR_PREFIXES.find(x => n.startsWith(x) && n.length - x.length >= 3);
    if (p) for (const s of near(n.slice(p.length), true, data)) found.push({ ...s, word: p + s.word });
  }
  const capital = !arabic && /^[A-Z]/.test(word);
  return found
    .sort((a, b) => a.d - b.d || a.rank - b.rank)
    .slice(0, max)
    .map(s => (capital ? s.word[0]!.toUpperCase() + s.word.slice(1) : s.word));
}

function near(n: string, arabic: boolean, data: SpellIndexData): { word: string; d: number; rank: number }[] {
  const out: { word: string; d: number; rank: number }[] = [];
  for (let len = Math.max(0, n.length - 2); len <= n.length + 2; len++) {
    for (const rank of data.byLength[len] ?? []) {
      if (data.arabic[rank] !== arabic) continue;
      const w = data.list[rank]!;
      const d = editDistance(n, w, 2);
      if (d <= 2 && d > 0) out.push({ word: w, d, rank });
    }
  }
  return out;
}

let rows: [Int32Array, Int32Array, Int32Array] = [new Int32Array(32), new Int32Array(32), new Int32Array(32)];

function editDistance(a: string, b: string, limit: number): number {
  const m = a.length;
  const n = b.length;
  if (rows[0].length < n + 1) rows = [new Int32Array(n + 1), new Int32Array(n + 1), new Int32Array(n + 1)];
  let [prev2, prev, row] = rows;
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    row[0] = i;
    let best = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      row[j] = v;
      best = Math.min(best, v);
    }
    if (best > limit) return limit + 1;
    const spare = prev2;
    prev2 = prev;
    prev = row;
    row = spare;
  }
  return prev[n]!;
}