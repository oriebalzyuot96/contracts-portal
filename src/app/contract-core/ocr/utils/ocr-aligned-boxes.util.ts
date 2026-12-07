import { ALIGN_BOTTOM_TOLERANCE, ALIGN_GAP_WIDTHS, ALIGN_WIDTH_RATIO } from '../constants/ocr-layout.constants';
import type { OcrBox } from '../models/ocr-box.model';
import { union } from './ocr-box.util';

/**
 * Joins boxes that stand side by side on one baseline: about as wide as each other (within a ratio
 * of two), bottoms level, and the gap between them under one and a half widths. The bars of a
 * column chart are such boxes: each is a blob of its own (the gaps are wider than any closing step),
 * and none is large enough alone to be tried as a chart. Union-find over boxes sorted by x, each
 * compared with its near neighbours: O(n log n) for the sort plus the neighbours.
 */
export function joinAlignedBoxes(boxes: readonly OcrBox[]): OcrBox[] {
  const sorted = boxes.slice().sort((a, b) => a.x - b.x);
  const parent = sorted.map((_, index) => index);
  const find = (item: number): number => {
    let node = item;
    while (parent[node] !== node) {
      parent[node] = parent[parent[node]];
      node = parent[node];
    }
    return node;
  };
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      const gap = b.x - (a.x + a.width);
      if (gap > ALIGN_GAP_WIDTHS * Math.max(a.width, 2 * a.width)) break;
      const wide = Math.max(a.width, b.width);
      const ratio = Math.min(a.width, b.width) / wide;
      const level = Math.abs(a.y + a.height - (b.y + b.height)) <= ALIGN_BOTTOM_TOLERANCE;
      if (level && ratio >= ALIGN_WIDTH_RATIO && gap <= ALIGN_GAP_WIDTHS * wide) parent[find(j)] = find(i);
    }
  }
  const groups = new Map<number, OcrBox[]>();
  sorted.forEach((box, index) => {
    const root = find(index);
    groups.set(root, [...(groups.get(root) ?? []), box]);
  });
  return [...groups.values()].map(group => (group.length === 1 ? group[0] : union(group)));
}
