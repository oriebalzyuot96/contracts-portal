import { DigitSystem } from '../../enums/page-stamps-digit-system.enum';
import { PageNumberFormat } from '../../enums/page-stamps-page-number-format.enum';
import { PageNumberPreset } from '../../enums/page-stamps-page-number-preset.enum';
import { StampAnchor } from '../../enums/page-stamps-stamp-anchor.enum';
import type { PageNumberSettings } from '../../types/page-stamps.types';
import { PAGE_NUMBER_WORDS } from '../../constants/page-stamps-3.constants';
/** The settings that write "Page X of Y" or "صفحة X من Y" (in Arabic-Indic digits). */
export function pageNumberPreset(preset: PageNumberPreset): Partial<PageNumberSettings> {
  return {
    format: PageNumberFormat.PageNumberOfTotal,
    digits: preset === PageNumberPreset.Arabic ? DigitSystem.ArabicIndic : DigitSystem.Latin,
    words: PAGE_NUMBER_WORDS[preset],
  };
}

const MIRRORED: Readonly<Partial<Record<StampAnchor, StampAnchor>>> = {
  [StampAnchor.TopLeft]: StampAnchor.TopRight,
  [StampAnchor.TopRight]: StampAnchor.TopLeft,
  [StampAnchor.MiddleLeft]: StampAnchor.MiddleRight,
  [StampAnchor.MiddleRight]: StampAnchor.MiddleLeft,
  [StampAnchor.BottomLeft]: StampAnchor.BottomRight,
  [StampAnchor.BottomRight]: StampAnchor.BottomLeft,
};

/** The anchor on the other side of the page when the document reads right to left. */
export function mirrorAnchor(anchor: StampAnchor, mirror: boolean | undefined): StampAnchor {
  return (mirror && MIRRORED[anchor]) || anchor;
}
