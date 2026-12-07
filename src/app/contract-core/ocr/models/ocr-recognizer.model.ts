import { OcrNetwork } from '../engine/ocr-network';

export interface OcrRecognizer {
  readonly network: OcrNetwork;
  readonly alphabet: readonly string[];
}
