import type { PageSizePoints } from '../../types/page-cleanup.types';
import type { LengthUnit } from '../../types/page-cleanup-length-unit.types';
import { PAGE_PRESETS } from '../../constants/page-cleanup-5.constants';
import type { PagePresetId } from '../../types/page-cleanup-page-preset-id.types';

const POINTS_PER_UNIT: Readonly<Record<LengthUnit, number>> = { mm: 72 / 25.4, pt: 1, in: 72 };

export function toPoints(value: number, unit: LengthUnit): number {
  return value * POINTS_PER_UNIT[unit];
}

/** `points` in `unit`, rounded to what an input shows (two decimals; whole points). */
export function fromPoints(points: number, unit: LengthUnit): number {
  const places = unit === 'pt' ? 0 : 2;
  const factor = 10 ** places;
  return Math.round((points / POINTS_PER_UNIT[unit]) * factor) / factor;
}

/** The preset a size matches, in either orientation, to a point. */
export function presetOf(size: PageSizePoints): PagePresetId {
  const short = Math.min(size.width, size.height);
  const long = Math.max(size.width, size.height);
  const found = PAGE_PRESETS.find(
    preset =>
      preset.size &&
      Math.abs(preset.size.width - short) < 1 &&
      Math.abs(preset.size.height - long) < 1
  );
  return found?.id ?? 'custom';
}
