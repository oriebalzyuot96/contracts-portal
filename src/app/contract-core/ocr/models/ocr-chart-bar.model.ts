import type { OcrBox } from './ocr-box.model';

/** One bar as it is drawn on the picture: where it is and its measured colour (0xRRGGBB). */
export interface OcrChartBar {
  readonly box: OcrBox;
  readonly colour: number;
}
