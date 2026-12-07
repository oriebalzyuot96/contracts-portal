/**
 * The translation key for `count` things: `prefix` followed by the language's plural category
 * (ZERO, ONE, TWO, FEW, MANY or OTHER). Arabic uses all six; English only ONE and OTHER, but
 * both files carry every key so the two stay in step.
 */
export function pluralKey(prefix: string, count: number, lang: string): string {
  let category: string;
  try {
    category = new Intl.PluralRules(lang).select(count);
  } catch {
    category = count === 1 ? 'one' : 'other';
  }
  return `${prefix}${category.toUpperCase()}`;
}
