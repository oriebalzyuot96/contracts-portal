/**
 * Line fitting helpers: kashida justification for Arabic and hyphenation points for English.
 * Written from ECMA-376 Part 1 (17.3.1.13 jc, 17.15.1.10 autoHyphenation, 17.3.3.29 softHyphen)
 * and the visible behaviour of Word.
 */

/** Arabic letters that join on both sides; a kashida may follow them. */
const DUAL = /[بتثجحخسشصضطظعغفقكلمنهيئىپچڤکگیـ]/;
/** Letters that join to the letter before them, so a kashida may precede them. */
const JOINS_BEFORE = /[بتثجحخسشصضطظعغفقكلمنهيئىپچڤکگیاأإآٱدذرزژوؤة]/;
const ALEF = /[اأإآٱ]/;
const MARK = /[ً-ٰٟۖ-ۭ]/;
/** Letters Word prefers to stretch after: seen, sheen, sad and dad. */
const PREFERRED = /[سشصض]/;

/** Share of the free space each jc value hands to kashidas; the rest widens spaces. */
const SHARE: Record<string, number> = { both: 1, distribute: 1, highKashida: 1, mediumKashida: 2 / 3, lowKashida: 1 / 3 };

export const TATWEEL = 'ـ';

export function kashidaShare(jc: string | undefined): number {
  return SHARE[jc ?? ''] ?? 0;
}

/**
 * Offsets inside `text` after which one kashida may be inserted, one per word: after a seen or sad
 * when possible, otherwise the last joining point of the word.
 */
export function kashidaSlots(text: string): number[] {
  const out: number[] = [];
  let best = -1;
  let preferred = false;
  const flush = () => {
    if (best >= 0) out.push(best);
    best = -1;
    preferred = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === ' ' || c === ' ') {
      flush();
      continue;
    }
    if (!DUAL.test(c)) continue;
    let j = i + 1;
    while (j < text.length && MARK.test(text[j])) j++;
    const next = text[j];
    if (!next || !JOINS_BEFORE.test(next) || (c === 'ل' && ALEF.test(next))) continue;
    if (preferred) continue;
    best = j;
    preferred = PREFERRED.test(c);
  }
  flush();
  return out;
}

const VOWEL = /[aeiouy]/i;
const DIGRAPH = /^(th|ch|sh|ph|wh|gh|ck|qu|ng)$/i;
const SUFFIX = /(tion|sion|ment|ness|less|able|ible|ing|ful)$/i;

/**
 * Hyphenation points of an English word (offsets where a hyphen may go), keeping two letters
 * before and three after a break: between two consonants, before a single consonant between
 * vowels, and before common suffixes.
 */
export function hyphenPoints(word: string): number[] {
  if (word.length < 6 || !/^[A-Za-z]+$/.test(word)) return [];
  let found = hyphenMemo.get(word);
  if (!found) {
    if (hyphenMemo.size >= HYPHEN_MEMO_LIMIT) hyphenMemo.clear();
    hyphenMemo.set(word, (found = findHyphenPoints(word)));
  }
  return found.slice();
}

const HYPHEN_MEMO_LIMIT = 5000;
const hyphenMemo = new Map<string, number[]>();

function findHyphenPoints(word: string): number[] {
  const points = new Set<number>();
  const suffix = SUFFIX.exec(word);
  if (suffix && suffix.index >= 2) points.add(suffix.index);
  for (let i = 1; i < word.length - 1; i++) {
    const a = word[i - 1];
    const b = word[i];
    const c = word[i + 1];
    if (VOWEL.test(a) && !VOWEL.test(b) && VOWEL.test(c)) points.add(i);
    else if (!VOWEL.test(a) && !VOWEL.test(b) && VOWEL.test(c) && i >= 2 && VOWEL.test(word[i - 2]) && !DIGRAPH.test(a + b)) points.add(i);
  }
  return [...points].filter((p) => p >= 2 && p <= word.length - 3 && !(suffix && p > suffix.index)).sort((x, y) => x - y);
}
