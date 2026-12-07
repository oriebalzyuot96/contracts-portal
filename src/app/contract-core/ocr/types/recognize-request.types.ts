import type { OcrWorkerRequest } from './ocr-worker-request.types';

export type RecognizeRequest = Extract<OcrWorkerRequest, { kind: 'recognize' }>;
