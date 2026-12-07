import { OcrGraphNode } from '../models/ocr-graph-node.model';
import { OcrTensor } from '../models/ocr-tensor.model';
import { floatTensor } from '../utils/ocr-tensor.util';

function countConsumers(nodes: OcrGraphNode[], outputs: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  const bump = (name: string) => counts.set(name, (counts.get(name) ?? 0) + 1);
  nodes.forEach((node) => node.inputs.forEach(bump));
  outputs.forEach(bump);
  return counts;
}

function channelBias(tensor: OcrTensor | undefined): Float32Array | null {
  if (!tensor || tensor.isInt || tensor.dims.length !== 4) {
    return null;
  }
  const [batch, , height, width] = tensor.dims;
  return batch === 1 && height === 1 && width === 1 ? (tensor.data as Float32Array) : null;
}

/**
 * Merges two exporter patterns into single nodes: a convolution followed by a constant per-channel
 * Add becomes a convolution with a bias, and HardSigmoid(x) * x becomes one HardSwish node. Both
 * remove a full pass over a feature map.
 */
export function fuseOcrGraph(
  nodes: OcrGraphNode[],
  constants: Map<string, OcrTensor>,
  graphOutputs: string[]
): OcrGraphNode[] {
  const consumers = countConsumers(nodes, graphOutputs);
  const producer = new Map<string, number>();
  nodes.forEach((node, index) => producer.set(node.outputs[0], index));
  const replaced: (OcrGraphNode | null)[] = nodes.slice();

  nodes.forEach((node, index) => {
    if (node.op === 'Add') {
      const constantSide = node.inputs.findIndex((name) => constants.has(name));
      const convIndex = constantSide < 0 ? undefined : producer.get(node.inputs[1 - constantSide]);
      const conv = convIndex === undefined ? null : replaced[convIndex];
      const bias = constantSide < 0 ? null : channelBias(constants.get(node.inputs[constantSide]));
      if (!conv || !bias || (conv.op !== 'Conv' && conv.op !== 'ConvTranspose')) {
        return;
      }
      if (consumers.get(conv.outputs[0]) !== 1 || (conv.inputs[2] ?? '') !== '') {
        return;
      }
      const biasName = `${node.outputs[0]}:bias`;
      constants.set(biasName, floatTensor([bias.length], bias));
      replaced[convIndex as number] = { ...conv, inputs: [conv.inputs[0], conv.inputs[1], biasName], outputs: node.outputs };
      replaced[index] = null;
      return;
    }
    if (node.op === 'Mul') {
      const gateSide = node.inputs.findIndex((name) => {
        const gateIndex = producer.get(name);
        return gateIndex !== undefined && replaced[gateIndex]?.op === 'HardSigmoid' && consumers.get(name) === 1;
      });
      if (gateSide < 0) {
        return;
      }
      const gateIndex = producer.get(node.inputs[gateSide]) as number;
      const gate = replaced[gateIndex] as OcrGraphNode;
      if (gate.inputs[0] !== node.inputs[1 - gateSide]) {
        return;
      }
      replaced[gateIndex] = null;
      replaced[index] = { op: 'HardSwish', inputs: [gate.inputs[0]], outputs: node.outputs, attributes: gate.attributes };
    }
  });
  return replaced.filter((node): node is OcrGraphNode => node !== null);
}
