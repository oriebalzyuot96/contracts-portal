import type { OcrRegionFrame } from './ocr-region-frame.model';

/** One box drawn over the picture: the part's position in the list, its place and its state. */
export interface OcrRegionMark {
  readonly index: number;
  readonly frame: OcrRegionFrame;
  readonly label: string;
  readonly picked: boolean;
  readonly excluded: boolean;
}
