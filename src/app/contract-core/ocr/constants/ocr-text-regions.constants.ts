import type { OcrRegionRules } from '../models/ocr-region-rules.model';

export const DEFAULT_REGION_RULES: OcrRegionRules = {
  pixelThreshold: 0.3,
  regionThreshold: 0.6,
  growRatio: 1.5,
  minSide: 3,
};
