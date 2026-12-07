import type { Adjust, CropRect } from '../models/insert-picture.model';
import { FilterPreset } from '../enums/filter-preset.enum';

export const MAX_PICTURE_MB = 20;

export const FULL_CROP: CropRect = { x: 0, y: 0, w: 1, h: 1 };

/** The crop keeps at least this share of each side of the picture. */
export const MIN_CROP = 0.05;

export const NEUTRAL_ADJUST: Adjust = {
  brightness: 1,
  contrast: 1,
  saturate: 1,
  grayscale: 0,
  sepia: 0,
};

export const DEFAULT_QUALITY = 0.9;

export const PX_PER_CM = 96 / 2.54;

/**
 * A re-encoded picture keeps up to twice the pixels of its size on the page, so it still prints
 * sharply, and never more than the source has.
 */
export const RASTER_DENSITY = 2;

export const FILTER_PRESETS: Record<FilterPreset, Adjust> = {
  [FilterPreset.None]: NEUTRAL_ADJUST,
  [FilterPreset.Greyscale]: { ...NEUTRAL_ADJUST, grayscale: 1 },
  [FilterPreset.Sepia]: { ...NEUTRAL_ADJUST, sepia: 1 },
  [FilterPreset.Vivid]: { ...NEUTRAL_ADJUST, saturate: 1.4, contrast: 1.1 },
  [FilterPreset.Soft]: { ...NEUTRAL_ADJUST, brightness: 1.05, contrast: 0.9, saturate: 0.85 },
  [FilterPreset.Mono]: { ...NEUTRAL_ADJUST, grayscale: 1, contrast: 1.4 },
};
