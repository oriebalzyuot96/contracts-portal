/**
 * Where an English word breaks into syllables, by spelling rules alone (no dictionary): good enough
 * to help a reader sound a word out, which is all read mode's syllable marks are for.
 */

const VOWEL = /[aeiouy]/;
/** Consonant pairs that sound as one and never split. */
const DIGRAPHS = ['ch', 'sh', 'th', 'ph', 'wh', 'gh', 'ck', 'ng', 'qu'];
/** Consonant pairs that open a syllable together. */
const BLENDS = ['bl', 'br', 'cl', 'cr', 'dr', 'fl', 'fr', 'gl', 'gr', 'pl', 'pr', 'tr'];
/** Endings whose "e" is sounded only after these letters. */
const ES_SOUNDED = /(?:[sxz]|ch|sh|[cg])es$/;
const ED_SOUNDED = /[td]ed$/;

/** The vowel groups of a word that sound as syllables, as [start, end) offsets. */
function nuclei(word: string): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < word.length; ) {
    // A "y" before a vowel opens a syllable as a consonant ("yes", "beyond").
    const consonantY = word[i] === 'y' && VOWEL.test(word[i + 1] ?? '') && word[i + 1] !== 'y';
    if (!VOWEL.test(word[i]) || consonantY) {
      i++;
      continue;
    }
    let end = i + 1;
    while (end < word.length && VOWEL.test(word[end])) end++;
    out.push([i, end]);
    i = end;
  }
  const last = out[out.length - 1];
  if (!last || out.length < 2 || last[1] - last[0] !== 1 || word[last[0]] !== 'e') return out;
  const silentE = last[1] === word.length && !/[^aeiouy]le$/.test(word);
  const silentEnding =
    last[1] === word.length - 1 &&
    ((word.endsWith('es') && !ES_SOUNDED.test(word)) ||
      (word.endsWith('ed') && !ED_SOUNDED.test(word)));
  if (silentE || silentEnding) out.pop();
  return out;
}

/** How many of the consonants between two vowel groups stay with the first syllable. */
function keep(cluster: string): number {
  if (cluster.length <= 1) return 0;
  if (cluster.length === 2) {
    if (cluster === 'ck' || cluster === 'ng') return 2;
    return DIGRAPHS.includes(cluster) || BLENDS.includes(cluster) ? 0 : 1;
  }
  if (DIGRAPHS.includes(cluster.slice(0, 2))) return 2;
  const tail = cluster.slice(-2);
  return DIGRAPHS.includes(tail) || BLENDS.includes(tail) ? cluster.length - 2 : 1;
}

/** Offsets inside `word` where a new syllable starts; empty for a word of one syllable. */
export function syllableBreaks(word: string): number[] {
  const w = word.toLowerCase();
  if (w.length < 4 || !/^[a-z]+$/.test(w)) return [];
  const groups = nuclei(w);
  const out: number[] = [];
  for (let i = 1; i < groups.length; i++) {
    const from = groups[i - 1][1];
    const at = from + keep(w.slice(from, groups[i][0]));
    if (at > 0 && at < w.length) out.push(at);
  }
  return out;
}

/** Offsets in `text` where a syllable starts inside an English word of more than one syllable. */
export function syllableMarks(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/[A-Za-z]{4,}/g))
    for (const b of syllableBreaks(m[0])) out.push(m.index + b);
  return out;
}
