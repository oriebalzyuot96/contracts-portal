import type { OcrBox } from '../../../ocr/models/ocr-box.model';

/** A word of the read text that should be checked: what was read, where it sits on the picture, and whether it was put right. */
export interface OcrReviewWord {
  readonly text: string;
  readonly box: OcrBox;
  readonly confidence: number;
  readonly fixed: boolean;
}
