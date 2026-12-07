import { type LengthUnit } from '../types/page-cleanup-length-unit.types';

export const UNIT_KEYS: Readonly<Record<LengthUnit, string>> = {
  mm: 'PDF_EDITOR_UNIT_MM',
  pt: 'PDF_EDITOR_UNIT_PT',
  in: 'PDF_EDITOR_UNIT_IN',
};

export const UNIT_STEPS: Readonly<Record<LengthUnit, number>> = { mm: 0.5, pt: 1, in: 0.05 };
