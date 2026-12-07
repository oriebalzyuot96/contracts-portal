import { RECENT_SEARCHES_KEY } from '../../constants/search-bar-2.constants';
const MAX_RECENT = 6;

export function readRecentSearches(): string[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(RECENT_SEARCHES_KEY) ?? '[]');
    return Array.isArray(value)
      ? value.filter((v): v is string => typeof v === 'string').slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

export function writeRecentSearches(list: readonly string[]): void {
  try {
    sessionStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch {
    // Storage can be unavailable (private mode); recent searches then last for this page.
  }
}