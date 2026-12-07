import type { OcrWorkerImage } from '../models/ocr-worker-image.model';
import type { OcrOptions } from '../models/ocr-options.model';

export type OcrWorkerRequest =
  | {
      readonly kind: 'recognize';
      readonly id: number;
      readonly image: OcrWorkerImage;
      readonly options: OcrOptions;
      readonly assetBase: string;
    }
  | { readonly kind: 'cancel'; readonly id: number };
