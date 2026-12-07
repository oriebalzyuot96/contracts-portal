import { OcrNetwork } from '../engine/ocr-network';
import type { OcrRecognizer } from './ocr-recognizer.model';

/** The loaded networks. `latin` is optional and only used to double-check weak non-Arabic lines. */
export interface OcrModelSet {
  readonly detector: OcrNetwork;
  readonly arabic?: OcrRecognizer;
  readonly latin?: OcrRecognizer;
}
