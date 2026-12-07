import { MarginPreset, PaperSize } from '../../core/enums/page-setup.enum';

/** Portrait paper sizes in centimetres. */
export const PAPER_CM: Record<Exclude<PaperSize, PaperSize.Custom>, { width: number; height: number }> = {
  [PaperSize.A3]: { width: 29.7, height: 42 },
  [PaperSize.A4]: { width: 21, height: 29.7 },
  [PaperSize.A5]: { width: 14.8, height: 21 },
  [PaperSize.B4]: { width: 25, height: 35.3 },
  [PaperSize.B5]: { width: 17.6, height: 25 },
  [PaperSize.Letter]: { width: 21.59, height: 27.94 },
  [PaperSize.Legal]: { width: 21.59, height: 35.56 },
  [PaperSize.Tabloid]: { width: 27.94, height: 43.18 },
  [PaperSize.Executive]: { width: 18.42, height: 26.67 },
};

/** Margin presets in centimetres: top, bottom, start, end. */
export const MARGINS_CM: Record<Exclude<MarginPreset, MarginPreset.Custom>, [number, number, number, number]> = {
  [MarginPreset.Normal]: [2.54, 2.54, 2.54, 2.54],
  [MarginPreset.Narrow]: [1.27, 1.27, 1.27, 1.27],
  [MarginPreset.Wide]: [2.54, 2.54, 5.08, 5.08],
  [MarginPreset.Moderate]: [2.54, 2.54, 1.91, 1.91],
  [MarginPreset.Mirrored]: [2.54, 2.54, 3.18, 2.54],
};

/** Word's limits: paper from 0.26 cm to 55.87 cm, and at least this much text width and height. */
export const MIN_PAPER_CM = 0.26;
export const MAX_PAPER_CM = 55.87;
export const MIN_TEXT_CM = 1;
