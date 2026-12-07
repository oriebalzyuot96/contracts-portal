import type { OcrPageSession } from './ocr-page-session.model';

export interface OcrPageSource {
  open(bytes: Uint8Array): Promise<OcrPageSession>;
}
