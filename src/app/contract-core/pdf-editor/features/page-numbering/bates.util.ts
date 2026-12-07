import type { PdfPageSize } from '../../types/pdf-feature-host.types';
import { parsePageRange } from '../editor-port/page-range.util';
import { BatesIssue } from '../../enums/page-numbering-bates-issue.enum';
import type { PlannedStamp } from '../../types/page-stamps.types';
import { anchorPoint, withDigits } from '../page-stamps/page-stamps.util';
import type { BatesSettings } from '../../types/page-numbering.types';
import { BATES_LIMITS } from '../../constants/page-numbering.constants';

/** The number alone: zero-padded to the width, in the chosen digits. */
export function batesNumber(settings: BatesSettings, n: number): string {
  return withDigits(String(n).padStart(settings.width, '0'), settings.digits);
}

/** The whole stamp for the number `n`, such as `AZM-000123`. */
export function batesText(settings: BatesSettings, n: number): string {
  return `${settings.prefix}${batesNumber(settings, n)}${settings.suffix}`;
}

const isWhole = (value: number, min: number, max: number): boolean =>
  Number.isInteger(value) && value >= min && value <= max;

/** The first thing wrong with the settings for a document of `pageCount` pages; null when fine. */
export function batesIssue(settings: BatesSettings, pageCount: number): BatesIssue | null {
  if (pageCount < 1) return BatesIssue.NoPages;
  if (!isWhole(settings.start, 0, BATES_LIMITS.maxStart)) return BatesIssue.Start;
  if (!isWhole(settings.width, 0, BATES_LIMITS.maxWidth)) return BatesIssue.Width;
  if (!isWhole(settings.fontSize, BATES_LIMITS.minFontSize, BATES_LIMITS.maxFontSize)) {
    return BatesIssue.FontSize;
  }
  if (!isWhole(settings.margin, 0, BATES_LIMITS.maxMargin)) return BatesIssue.Margin;
  if (
    settings.prefix.length > BATES_LIMITS.maxAffix ||
    settings.suffix.length > BATES_LIMITS.maxAffix
  ) {
    return BatesIssue.Affix;
  }
  return parsePageRange(settings.range, pageCount) ? null : BatesIssue.Range;
}

/**
 * The number on every page of the range, counting up from the start number along the range;
 * null when the settings cannot be applied.
 */
export function planBates(
  settings: BatesSettings,
  pages: readonly PdfPageSize[]
): PlannedStamp[] | null {
  if (batesIssue(settings, pages.length)) return null;
  const range = parsePageRange(settings.range, pages.length) ?? [];
  return range.map((page, position) => ({
    page,
    text: batesText(settings, settings.start + position),
    image: null,
    ...anchorPoint(settings.anchor, pages[page], settings.margin),
    size: settings.fontSize,
    rotation: 0,
    opacity: 1,
    ink: settings.ink,
  }));
}
