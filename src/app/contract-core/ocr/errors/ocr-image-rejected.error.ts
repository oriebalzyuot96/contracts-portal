import type { OcrImageRejection } from '../enums/ocr-image-rejection.enum';

export class OcrImageRejectedError extends Error {
  constructor(readonly reason: OcrImageRejection) {
    super(`The picture was refused: ${reason}`);
    this.name = 'OcrImageRejectedError';
  }
}
