import type { OcrBox } from './ocr-box.model';

export interface OcrTableCell {
  readonly row: number;
  readonly col: number;
  readonly rowSpan: number;
  readonly colSpan: number;
  /** Where the cell sits on the page, in pixels of the image that was read. */
  readonly box: OcrBox;
  /** Background colour as 0xRRGGBB when the cell is shaded, absent on plain paper. */
  readonly fill?: number;
}
