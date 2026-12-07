import type { OcrDirection } from '../enums/ocr-direction.enum';
import type { OcrRegion } from './ocr-region.model';

/** A page split into regions, in reading order. */
export interface OcrLayout {
  readonly width: number;
  readonly height: number;
  readonly direction: OcrDirection;
  readonly regions: readonly OcrRegion[];
}
