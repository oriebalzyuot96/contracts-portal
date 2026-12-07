import type { LengthUnit } from '../types/page-cleanup-length-unit.types';
import type { PagePreset } from '../models/page-cleanup-page-preset.model';

export const LENGTH_UNITS: readonly LengthUnit[] = ['mm', 'pt', 'in'];

export const PAGE_PRESETS: readonly PagePreset[] = [
  { id: 'a4', labelKey: 'PDF_EDITOR_RESIZE_SIZE_A4', size: { width: 595.28, height: 841.89 } },
  { id: 'a3', labelKey: 'PDF_EDITOR_RESIZE_SIZE_A3', size: { width: 841.89, height: 1190.55 } },
  { id: 'a5', labelKey: 'PDF_EDITOR_RESIZE_SIZE_A5', size: { width: 419.53, height: 595.28 } },
  { id: 'letter', labelKey: 'PDF_EDITOR_RESIZE_SIZE_LETTER', size: { width: 612, height: 792 } },
  { id: 'legal', labelKey: 'PDF_EDITOR_RESIZE_SIZE_LEGAL', size: { width: 612, height: 1008 } },
  { id: 'custom', labelKey: 'PDF_EDITOR_RESIZE_SIZE_CUSTOM', size: null },
];
