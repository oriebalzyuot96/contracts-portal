import type { OcrGraphNode } from './ocr-graph-node.model';
import type { OcrTensor } from './ocr-tensor.model';

export interface OcrGraph {
  readonly nodes: OcrGraphNode[];
  readonly initializers: Map<string, OcrTensor>;
  readonly inputs: string[];
  readonly outputs: string[];
}
