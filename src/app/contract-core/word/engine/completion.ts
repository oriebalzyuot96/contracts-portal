import { CompletionSource } from './completion.enum';

export { CompletionSource };

/**
 * Word completion while typing, all from local lists: words the person accepted before, the
 * document's own words and placeholders, common contract phrases, then the dictionary in its
 * frequency order. Arabic is matched without diacritics and with a leading و ف ب ل ك or ال put aside.
 */
export interface Completion {
  /** The whole suggested word or phrase as it will read. */
  text: string;
  /** What gets inserted after the caret. */
  rest: string;
  source: CompletionSource;
}

export interface CompletionLists {
  accepted?: readonly string[];
  document?: readonly string[];
  phrases?: readonly string[];
  dictionary?: readonly string[];
}

const TASHKEEL = /[ً-ْٰـ]/g;
const MARK = /[ً-ْٰـ]/;
const AR_LETTER = /[ء-ي]/;
/** Longest first, so وال is put aside before و. */
const AR_PREFIXES = ['وبال', 'وال', 'بال', 'فال', 'كال', 'لل', 'ال', 'و', 'ف', 'ب', 'ل', 'ك'];
const SOURCE_RANK: Record<CompletionSource, number> = {
  accepted: 0,
  document: 1,
  phrase: 2,
  dictionary: 3,
};
const MIN_TYPED = 2;
const MAX_WORD = 40;

/** One spelling for comparing Arabic: no diacritics or tatweel, one alef, yeh and teh marbuta. */
export function normalizeArabic(s: string): string {
  return s
    .replace(TASHKEEL, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

const fold = (s: string) => normalizeArabic(s).toLowerCase();

/** The word typed so far with its Arabic prefix split off: بالمستأ → [بال, مستأ]. */
export function splitPrefix(word: string): [string, string] {
  if (!AR_LETTER.test(word)) return ['', word];
  const n = normalizeArabic(word);
  for (const p of AR_PREFIXES) {
    if (n.startsWith(p) && n.length - p.length >= MIN_TYPED) {
      // Diacritics may sit inside the prefix, so it is measured on the original text.
      let i = 0;
      let seen = 0;
      while (i < word.length && seen < p.length) {
        if (!MARK.test(word[i])) seen++;
        i++;
      }
      return [word.slice(0, i), word.slice(i)];
    }
  }
  return ['', word];
}

/** The part of `candidate` after the `typed` letters, counting letters without diacritics. */
function after(candidate: string, typedLength: number): string {
  let seen = 0;
  let i = 0;
  while (i < candidate.length && seen < typedLength) {
    if (!MARK.test(candidate[i])) seen++;
    i++;
  }
  return candidate.slice(i);
}

/** The word being typed at the end of `text` (letters, digits, _ and placeholder marks). */
export function typedWord(text: string): string {
  const m = /[\p{L}\p{M}\p{N}_/*{}]+$/u.exec(text);
  return m ? m[0] : '';
}

interface Entry {
  text: string;
  key: string;
  source: CompletionSource;
  rank: number;
}

export class CompletionIndex {
  private entries: Entry[] = [];
  private seen = new Set<string>();
  private phrases: Entry[] = [];
  /** The single words in list order, and every spelling a typed word can match, sorted for prefix search. */
  private words: Entry[] = [];
  private sorted: { k: string; at: number }[] = [];

  /**
   * `base` is an index of lists that rarely change (phrases, dictionary), built once and shared:
   * a word of `base` that these lists already have is left out, as when all lists are one index.
   */
  constructor(
    lists: CompletionLists,
    private readonly base?: CompletionIndex
  ) {
    const add = (list: readonly string[] | undefined, source: CompletionSource) =>
      list?.forEach((w, rank) => {
        const text = w.trim();
        const key = fold(text);
        if (
          text.length < MIN_TYPED + 1 ||
          text.length > (source === CompletionSource.Phrase ? 120 : MAX_WORD) ||
          this.seen.has(key)
        )
          return;
        this.seen.add(key);
        this.entries.push({ text, key, source, rank });
      });
    add(lists.accepted, CompletionSource.Accepted);
    add(lists.document, CompletionSource.Document);
    add(lists.phrases, CompletionSource.Phrase);
    add(lists.dictionary, CompletionSource.Dictionary);
    for (const e of this.entries) {
      if (e.source === CompletionSource.Phrase) {
        this.phrases.push(e);
        continue;
      }
      const at = this.words.push(e) - 1;
      this.sorted.push({ k: e.key, at });
      if (e.key.startsWith('ال') && e.key.length > 4) this.sorted.push({ k: e.key.slice(2), at });
    }
    this.sorted.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.at - b.at));
  }

  private allPhrases(): Entry[] {
    if (!this.base) return this.phrases;
    return [...this.phrases, ...this.base.phrases.filter(e => !this.seen.has(e.key))];
  }

  private parts(): CompletionIndex[] {
    return this.base ? [this, this.base] : [this];
  }

  /** The words one of whose spellings starts with one of the keys, in list order. */
  private candidates(keys: string[]): Entry[] {
    const out: Entry[] = [];
    for (const part of this.parts())
      for (const e of part.matching(keys)) if (part === this || !this.seen.has(e.key)) out.push(e);
    return out;
  }

  private matching(keys: string[]): Entry[] {
    const at = new Set<number>();
    for (const key of keys) {
      let lo = 0;
      let hi = this.sorted.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (this.sorted[mid].k < key) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < this.sorted.length && this.sorted[i].k.startsWith(key); i++)
        at.add(this.sorted[i].at);
    }
    return [...at].sort((a, b) => a - b).map(i => this.words[i]);
  }

  /**
   * Up to `max` completions for the text before the caret. Phrases match the last words typed
   * (several words typed outrank everything); single words match the word at the caret, an Arabic
   * prefix aside, also against list words without their article. Then by source and list order.
   */
  complete(before: string, max = 1): Completion[] {
    const word = typedWord(before);
    const out: (Completion & { prio: number; rank: number })[] = [];
    const words = fold(before.slice(-60)).replace(/\s+/g, ' ').split(' ');
    const tails: { k: number; typed: string }[] = [];
    for (let k = Math.min(words.length, 5); k >= 1; k--) tails.push({ k, typed: words.slice(-k).join(' ') });
    const foldedWord = fold(word);
    for (const e of this.allPhrases()) {
      for (const { k, typed } of tails) {
        if (
          typed.length >= 3 &&
          e.key.startsWith(typed) &&
          e.key.length > typed.length &&
          (k > 1 || typed === foldedWord)
        ) {
          out.push({
            text: e.text,
            rest: after(e.text, typed.length),
            source: CompletionSource.Phrase,
            prio: k > 1 ? -1 : SOURCE_RANK.phrase,
            rank: e.rank,
          });
          break;
        }
      }
    }
    if (word.length >= MIN_TYPED) {
      const [prefix, core] = splitPrefix(word);
      const tries = (
        prefix
          ? [
              [prefix, core],
              ['', word],
            ]
          : [['', word]]
      )
        .map(([p, c]) => ({ p, key: fold(c), typed: normalizeArabic(c).length }))
        .filter(t => t.key.length >= MIN_TYPED);
      for (const e of this.candidates(tries.map(t => t.key))) {
        const bases: [string, string][] = [[e.key, e.text]];
        if (e.key.startsWith('ال') && e.key.length > 4)
          bases.push([e.key.slice(2), after(e.text, 2)]);
        found: for (const { p, key, typed } of tries) {
          for (const [k, text] of bases) {
            if (k.startsWith(key) && k.length > key.length) {
              out.push({
                text: p + text,
                rest: after(text, typed),
                source: e.source,
                prio: SOURCE_RANK[e.source],
                rank: e.rank,
              });
              break found;
            }
          }
        }
      }
    }
    out.sort((a, b) => a.prio - b.prio || a.rank - b.rank || a.rest.length - b.rest.length);
    const unique = new Map<string, Completion>();
    for (const { text, rest, source } of out)
      if (rest && !unique.has(rest)) unique.set(rest, { text, rest, source });
    return [...unique.values()].slice(0, max);
  }
}

/** The words of a text worth offering again: three letters or more, placeholders kept whole. */
export function documentWords(texts: Iterable<string>, limit = 5000): string[] {
  const counts = new Map<string, { word: string; n: number }>();
  // Words repeat through a document: each spelling is folded once.
  const folded = new Map<string, string>();
  for (const t of texts) {
    for (const m of t.matchAll(/\/\*[^*]+\*\/|\{\{[^}]+\}\}|[\p{L}\p{M}_]{3,40}/gu)) {
      let key = folded.get(m[0]);
      if (key === undefined) folded.set(m[0], (key = fold(m[0])));
      const c = counts.get(key);
      if (c) c.n++;
      else counts.set(key, { word: m[0], n: 1 });
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, limit)
    .map(c => c.word);
}

/** Common contract phrases offered as completions. */
export const CONTRACT_PHRASES: readonly string[] = [
  'الطرف الأول',
  'الطرف الثاني',
  'بموجب هذا العقد',
  'يلتزم الطرف الأول',
  'يلتزم الطرف الثاني',
  'ما لم يتفق الطرفان على خلاف ذلك',
  'وفقاً لأحكام هذا العقد',
  'يعتبر التمهيد السابق جزءاً لا يتجزأ من هذا العقد',
  'تسري أحكام هذا العقد',
  'في حال الإخلال بأي من الالتزامات',
  'المملكة العربية السعودية',
  'يخضع هذا العقد للأنظمة المعمول بها في المملكة العربية السعودية',
  'حرر هذا العقد من نسختين أصليتين',
  'القوة القاهرة',
  'الإشعارات والمراسلات',
  'مدة العقد',
  'قيمة العقد',
  'تاريخ سريان العقد',
  'فقط لا غير',
  'the First Party',
  'the Second Party',
  'in accordance with the provisions of this Agreement',
  'unless otherwise agreed in writing',
  'This Agreement shall be governed by the laws of the Kingdom of Saudi Arabia',
  'IN WITNESS WHEREOF',
  'force majeure',
  'notwithstanding anything to the contrary',
  'the Effective Date',
  'terminate this Agreement',
  'Kingdom of Saudi Arabia',
  'shall be entitled to',
  'within thirty (30) days',
  'Confidential Information',
];
