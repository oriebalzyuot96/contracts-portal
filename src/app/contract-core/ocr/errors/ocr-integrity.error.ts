import { ocrError } from '../constants/ocr-product.constants';

export class OcrIntegrityError extends Error {
  constructor(readonly modelId: string) {
    super(ocrError(`weight slot "${modelId}" failed integrity check (see manifest.json)`));
    this.name = 'OcrIntegrityError';
  }
}
