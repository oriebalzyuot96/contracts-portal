import { ocrError } from '../constants/ocr-product.constants';
import { fuseOcrGraph } from './ocr-graph-fusion';
import { OcrGraph } from '../models/ocr-graph.model';
import { OcrGraphNode } from '../models/ocr-graph-node.model';
import { OcrNodeInputs } from '../types/ocr-node-inputs.types';
import { runOcrNode } from './ocr-node-runner';
import { OcrSimdKernel } from './ocr-simd-kernel';
import { OcrTensor } from '../models/ocr-tensor.model';
import { OcrTensorData } from '../types/ocr-tensor-data.types';

/**
 * Executes a model graph with typed arrays (and the SIMD routine when one is given). Nodes that
 * depend on nothing but constants are evaluated once at construction; intermediate tensors are
 * dropped as soon as their last reader has run, and a node that is the last reader of a tensor may
 * overwrite it, so peak memory stays near the largest pair of feature maps.
 */
export class OcrNetwork {
  readonly inputName: string;
  readonly outputName: string;
  private readonly constants = new Map<string, OcrTensor>();
  private readonly constantBuffers = new Set<OcrTensorData>();
  private readonly nodes: OcrGraphNode[];
  private readonly readers = new Map<string, number>();

  constructor(
    graph: OcrGraph,
    private readonly kernel: OcrSimdKernel | null = null
  ) {
    this.inputName = graph.inputs[0];
    this.outputName = graph.outputs[0];
    graph.initializers.forEach((tensor, name) => this.constants.set(name, tensor));
    const dynamic: OcrGraphNode[] = [];
    for (const node of graph.nodes) {
      const foldable = node.inputs.every((name) => name === '' || this.constants.has(name));
      if (foldable) {
        const inputs = node.inputs.map((name) => this.constants.get(name) ?? null);
        this.constants.set(node.outputs[0], runOcrNode(node, inputs));
      } else {
        dynamic.push(node);
      }
    }
    this.nodes = fuseOcrGraph(dynamic, this.constants, graph.outputs);
    const used = new Set<string>(graph.outputs);
    for (const node of this.nodes) {
      for (const name of node.inputs) {
        used.add(name);
        if (name !== '' && !this.constants.has(name)) {
          this.readers.set(name, (this.readers.get(name) ?? 0) + 1);
        }
      }
    }
    for (const name of Array.from(this.constants.keys())) {
      if (used.has(name)) {
        this.constantBuffers.add((this.constants.get(name) as OcrTensor).data);
      } else {
        this.constants.delete(name);
      }
    }
  }

  run(input: OcrTensor): OcrTensor {
    const values = new Map<string, OcrTensor>([[this.inputName, input]]);
    const remaining = new Map(this.readers);
    // Counts how many live values share one buffer (Reshape, Squeeze and Identity alias their input).
    const sharing = new Map<OcrTensorData, number>([[input.data, 2]]);
    for (const node of this.nodes) {
      const inputs: OcrNodeInputs = [];
      const owned: boolean[] = [];
      const constant: boolean[] = [];
      node.inputs.forEach((name, index) => {
        const live = name === '' ? undefined : values.get(name);
        const tensor = live ?? (name === '' ? null : (this.constants.get(name) ?? null));
        inputs.push(tensor);
        constant.push(!live && !!tensor);
        owned.push(
          !!live &&
            !live.isInt &&
            remaining.get(name) === 1 &&
            sharing.get(live.data) === 1 &&
            !this.constantBuffers.has(live.data) &&
            node.inputs.indexOf(name) === index &&
            node.inputs.lastIndexOf(name) === index
        );
      });
      const output = runOcrNode(node, inputs, { kernel: this.kernel, owned, constant });
      values.set(node.outputs[0], output);
      sharing.set(output.data, (sharing.get(output.data) ?? 0) + 1);
      for (const name of node.inputs) {
        const left = remaining.get(name);
        if (left === undefined) {
          continue;
        }
        remaining.set(name, left - 1);
        const stale = left <= 1 ? values.get(name) : undefined;
        if (stale && name !== this.outputName) {
          values.delete(name);
          sharing.set(stale.data, (sharing.get(stale.data) ?? 1) - 1);
        }
      }
    }
    const output = values.get(this.outputName) ?? this.constants.get(this.outputName);
    if (!output) {
      throw new Error(ocrError('weight graph produced no output for this page'));
    }
    return output;
  }
}
