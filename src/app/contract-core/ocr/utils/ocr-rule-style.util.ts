import { RULE_STYLE_BAND, RULE_STYLE_SAMPLES } from '../constants/ocr-table.constants';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';
import type { OcrRuleStyle } from '../models/ocr-rule-style.model';

interface Sample {
  readonly thickness: number;
  readonly rgb: readonly [number, number, number];
}

const median = (values: number[]): number => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** The ink run across a rule at one place: its thickness and mean colour, or null when there is no ink near. */
function sampleAt(image: OcrImage, ink: OcrInkMask, x: number, y: number, horizontal: boolean): Sample | null {
  const centre = horizontal ? y : x;
  const limit = horizontal ? image.height : image.width;
  const on = (across: number): boolean => {
    if (across < 0 || across >= limit) return false;
    return ink.data[horizontal ? across * ink.width + x : y * ink.width + across] === 1;
  };
  let start = -1;
  for (let step = 0; step <= RULE_STYLE_BAND && start < 0; step++) {
    if (on(centre - step)) start = centre - step;
    else if (on(centre + step)) start = centre + step;
  }
  if (start < 0) return null;
  let first = start;
  let last = start;
  while (on(first - 1)) first--;
  while (on(last + 1)) last++;
  const sum = [0, 0, 0];
  for (let across = first; across <= last; across++) {
    const at = ((horizontal ? across * image.width + x : y * image.width + across) * 4);
    for (let channel = 0; channel < 3; channel++) sum[channel] += image.data[at + channel];
  }
  const count = last - first + 1;
  return { thickness: count, rgb: [sum[0] / count, sum[1] / count, sum[2] / count] };
}

function sampleEdges(image: OcrImage, ink: OcrInkMask, edges: readonly number[], across: readonly number[], horizontal: boolean): Sample[] {
  const out: Sample[] = [];
  const spans = across.length - 1;
  for (const edge of edges) {
    const stride = Math.max(1, Math.ceil(spans / RULE_STYLE_SAMPLES));
    for (let span = 0; span < spans; span += stride) {
      const middle = Math.round((across[span] + across[span + 1]) / 2);
      const found = horizontal ? sampleAt(image, ink, middle, Math.round(edge), true) : sampleAt(image, ink, Math.round(edge), middle, false);
      if (found) out.push(found);
    }
  }
  return out;
}

/**
 * Measures the rules of a ruled table: the median thickness of the ink across each rule and the
 * median colour of that ink, taken at up to a few places along every rule. Null when no ink is
 * found. Cost is rules x samples x thickness, independent of the page size.
 */
export function ruleStyle(image: OcrImage, ink: OcrInkMask, rowEdges: readonly number[], colEdges: readonly number[]): OcrRuleStyle | null {
  const samples = [...sampleEdges(image, ink, rowEdges, colEdges, true), ...sampleEdges(image, ink, colEdges, rowEdges, false)];
  if (!samples.length) return null;
  const [red, green, blue] = [0, 1, 2].map(channel => Math.round(median(samples.map(sample => sample.rgb[channel]))));
  return { width: Math.max(1, median(samples.map(sample => sample.thickness))), colour: (red << 16) | (green << 8) | blue };
}
