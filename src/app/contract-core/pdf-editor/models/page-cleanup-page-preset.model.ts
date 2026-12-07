import type { PageSizePoints } from '../types/page-cleanup.types';
import type { PagePresetId } from '../types/page-cleanup-page-preset-id.types';

export interface PagePreset {
  readonly id: PagePresetId;
  readonly labelKey: string;
  /** Portrait size in points; null for the custom size. */
  readonly size: PageSizePoints | null;
}
