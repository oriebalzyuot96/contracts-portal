/** Arabic short vowels, shadda, sukun, dagger alef and the tatweel stretch: none of them change the word. */
const MARKS = /[ً-ٰٟـ]/g;

/**
 * Text folded for search: lower case, Arabic diacritics dropped, and the letter forms people type
 * interchangeably (alef with hamza or madda, alef maqsura, teh marbuta) made one.
 */
export function foldSearchText(text: string): string {
  return text
    .normalize('NFC')
    .replace(MARKS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** The folded words of a search query; none means everything matches. */
export function searchWords(query: string): string[] {
  return foldSearchText(query).split(' ').filter(Boolean);
}

/** Whether every word of the query appears in the text, both folded. */
export function matchesSearch(text: string, query: string): boolean {
  const words = searchWords(query);
  if (!words.length) return true;
  const hay = foldSearchText(text);
  return words.every((w) => hay.includes(w));
}

const foldedTexts = new WeakMap<object, string>();

/**
 * The items whose text holds every word, as `matchesSearch` decides. Each item's folded text is
 * kept for the item's lifetime, so `text` must give the same text for the same object.
 */
export function filterBySearch<T extends object>(
  items: readonly T[],
  query: string,
  text: (item: T) => string
): T[] {
  const words = searchWords(query);
  if (!words.length) return items.slice();
  return items.filter((item) => {
    const cached = foldedTexts.get(item);
    const hay = cached ?? foldSearchText(text(item));
    if (cached === undefined) foldedTexts.set(item, hay);
    return words.every((w) => hay.includes(w));
  });
}
