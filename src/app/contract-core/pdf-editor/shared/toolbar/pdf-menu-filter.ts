import { MENU_HIDDEN } from '../../constants/toolbar.constants';

const MENU_ITEM = '.mat-mdc-menu-item';

/**
 * Text as the search compares it: lower case, Arabic without its vowel marks and with the
 * spellings people mix up (أ إ آ ا, ى ي, ة ه) made one, spaces collapsed.
 */
export function searchable(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Whether a row's label holds every word of the query, in any order. */
export function menuItemMatches(label: string, query: string): boolean {
  const words = searchable(query).split(' ').filter(Boolean);
  const text = searchable(label);
  return words.every(word => text.includes(word));
}

/** Hides the rows of `body` that do not match `query` (none when it is empty); returns how many show. */
export function filterMenuItems(body: HTMLElement, query: string): number {
  let shown = 0;
  for (const item of body.querySelectorAll<HTMLElement>(MENU_ITEM)) {
    const match = !query.trim() || menuItemMatches(item.textContent ?? '', query);
    item.classList.toggle(MENU_HIDDEN, !match);
    if (match) shown++;
  }
  return shown;
}

/** The rows of `body` that show and can be used, in order. */
export function usableMenuItems(body: HTMLElement): HTMLElement[] {
  return [...body.querySelectorAll<HTMLElement>(MENU_ITEM)].filter(
    item =>
      !item.classList.contains(MENU_HIDDEN) &&
      !(item as HTMLButtonElement).disabled &&
      item.getAttribute('aria-disabled') !== 'true'
  );
}

/** The row `step` rows from `current` among `items`, wrapping around; the first or last from outside. */
export function stepMenuItem(
  items: readonly HTMLElement[],
  current: Element | null,
  step: 1 | -1
): HTMLElement | null {
  if (!items.length) return null;
  const at = items.findIndex(item => item === current);
  if (at < 0) return step > 0 ? items[0] : items[items.length - 1];
  return items[(at + step + items.length) % items.length];
}
