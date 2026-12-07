/**
 * Whether a field's settings, delete and owner chip sit at its top-right corner. They follow the
 * app's language, not the page: PDF pages are always laid out left to right, so the CSS start edge
 * inside them is always the left. Arabic puts them on the right, every other language on the left.
 * Without a language from the translations yet, the document's own `dir` and `lang` decide.
 */
export function chromeOnRight(appLang: string | null | undefined, root: HTMLElement): boolean {
  const lang = (appLang ?? '').trim().toLowerCase();
  if (lang) return lang === 'ar' || lang.startsWith('ar-');
  return root.dir.toLowerCase() === 'rtl' || root.lang.toLowerCase().startsWith('ar');
}
