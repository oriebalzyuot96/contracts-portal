import { MarginChoice } from '../enums/image-tools-margin-choice.enum';

/** Most pictures in one PDF. */
export const MAX_PICTURES = 200;

export const MARGIN_POINTS: Readonly<Record<MarginChoice, number>> = {
  [MarginChoice.None]: 0,
  [MarginChoice.Small]: 18,
  [MarginChoice.Medium]: 36,
  [MarginChoice.Large]: 72,
};
