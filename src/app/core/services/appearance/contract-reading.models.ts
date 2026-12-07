/** A band that follows the pointer down the contract, to keep the eye on one line. */
export enum ReadingRuler {
  Off = 'off',
  Line = 'line',
  Focus = 'focus',
}

export type ReaderFont = 'document' | 'readable' | 'arabic';
export type ReaderWidth = 'narrow' | 'medium' | 'wide';

/** How the contract reads as plain text ("Read as text"). */
export interface ReaderSettings {
  size: number;
  spacing: number;
  font: ReaderFont;
  /** A little letter and word spacing, as the accessibility panel's relaxed reading. */
  relaxed: boolean;
  width: ReaderWidth;
}

export interface ContractReadingSettings {
  ruler: ReadingRuler;
  underlineLinks: boolean;
  /** Null until the reader picks their own; the accessibility panel's choices apply until then. */
  reader: ReaderSettings | null;
}

/** The text sizes offered, as `--fs-*` steps. */
export const READER_SIZES: readonly number[] = [14, 16, 18, 20, 24, 28, 32];
export const READER_SPACINGS: readonly number[] = [1.5, 1.8, 2.2];
export const READER_FONTS: readonly ReaderFont[] = ['document', 'readable', 'arabic'];
export const READER_WIDTHS: readonly ReaderWidth[] = ['narrow', 'medium', 'wide'];
export const READING_RULERS: readonly ReadingRuler[] = [
  ReadingRuler.Off,
  ReadingRuler.Line,
  ReadingRuler.Focus,
];
export const READER_DEFAULTS: ReaderSettings = {
  size: 18,
  spacing: 1.8,
  font: 'document',
  relaxed: false,
  width: 'medium',
};
export const CONTRACT_READING_STORAGE_KEY = 'dc-contract-reading';

/**
 * Saved settings over the defaults, where the defaults may come from the accessibility panel;
 * anything missing or no longer offered takes the default.
 */
export function readerSettingsFrom(
  saved: Partial<ReaderSettings> | null | undefined,
  defaults: ReaderSettings = READER_DEFAULTS
): ReaderSettings {
  const pick = <T>(value: T | undefined, offered: readonly T[], fallback: T): T =>
    value !== undefined && offered.includes(value) ? value : fallback;
  return {
    size: pick(saved?.size, READER_SIZES, defaults.size),
    spacing: pick(saved?.spacing, READER_SPACINGS, defaults.spacing),
    font: pick(saved?.font, READER_FONTS, defaults.font),
    relaxed: typeof saved?.relaxed === 'boolean' ? saved.relaxed : defaults.relaxed,
    width: pick(saved?.width, READER_WIDTHS, defaults.width),
  };
}

/** The next size up (+1) or down (-1), staying within the offered sizes. */
export function stepSize(size: number, step: 1 | -1): number {
  const index = READER_SIZES.indexOf(size);
  const next = Math.min(READER_SIZES.length - 1, Math.max(0, (index < 0 ? 2 : index) + step));
  return READER_SIZES[next];
}
