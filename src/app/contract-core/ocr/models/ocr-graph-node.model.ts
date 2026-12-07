import type { OcrAttribute } from '../types/ocr-attribute.types';

export interface OcrGraphNode {
  readonly op: string;
  readonly inputs: string[];
  readonly outputs: string[];
  readonly attributes: Record<string, OcrAttribute>;
}
