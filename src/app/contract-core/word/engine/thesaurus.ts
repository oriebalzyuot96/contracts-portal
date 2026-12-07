import { normalizeArabic } from './completion';
import { ARABIC_GROUPS, ENGLISH_GROUPS } from './thesaurus-words';

const MAX_RESULTS = 24;

const fold = (word: string): string => normalizeArabic(word.trim().toLowerCase());

let index: Map<string, number[]> | null = null;
const groups = [...ENGLISH_GROUPS, ...ARABIC_GROUPS];

function build(): Map<string, number[]> {
  const out = new Map<string, number[]>();
  groups.forEach((group, i) => {
    for (const word of group) {
      const key = fold(word);
      const list = out.get(key);
      if (list) {
        if (!list.includes(i)) list.push(i);
      } else out.set(key, [i]);
    }
  });
  return out;
}

/**
 * The synonyms of a word from the bundled list, in the order of its groups and without the word
 * itself; Arabic matches ignore diacritics and the common letter variants. Empty for a word the
 * list does not know.
 */
export function synonymsOf(word: string): string[] {
  index ??= build();
  const key = fold(word);
  const out: string[] = [];
  for (const i of index.get(key) ?? [])
    for (const candidate of groups[i])
      if (fold(candidate) !== key && !out.includes(candidate)) out.push(candidate);
  return out.slice(0, MAX_RESULTS);
}

/** The synonym in the capitalisation of the word it replaces: Title case and UPPER case carry over. */
export function matchCase(replaced: string, synonym: string): string {
  if (replaced.length > 1 && replaced === replaced.toUpperCase() && replaced !== replaced.toLowerCase())
    return synonym.toUpperCase();
  if (replaced[0] && replaced[0] !== replaced[0].toLowerCase() && replaced[0] === replaced[0].toUpperCase())
    return synonym[0].toUpperCase() + synonym.slice(1);
  return synonym;
}
