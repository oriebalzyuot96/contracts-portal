import type { FontPart, ThemeTab } from '../models/theme-dialog.model';

export const THEME_TABS: readonly { tab: ThemeTab; key: string }[] = [
  { tab: 'themes', key: 'WORD_EDITOR_THEME_TAB_THEMES' },
  { tab: 'colors', key: 'WORD_EDITOR_THEME_COLORS' },
  { tab: 'fonts', key: 'WORD_EDITOR_THEME_FONTS' },
];

export const FONT_PARTS: readonly { part: FontPart; key: string }[] = [
  { part: 'majorLatin', key: 'WORD_EDITOR_THEME_HEADING_LATIN' },
  { part: 'minorLatin', key: 'WORD_EDITOR_THEME_BODY_LATIN' },
  { part: 'majorCs', key: 'WORD_EDITOR_THEME_HEADING_ARABIC' },
  { part: 'minorCs', key: 'WORD_EDITOR_THEME_BODY_ARABIC' },
];

/** Specimen text of the sample: it shows the Latin and the Arabic face side by side, so it is not translated. */
export const THEME_SAMPLE = {
  titleLatin: 'Service Agreement',
  titleArabic: 'اتفاقية خدمات',
  bodyLatin: 'The parties agree to the terms below.',
  bodyArabic: 'اتفق الطرفان على البنود الآتية.',
  short: 'Aa أب',
} as const;
