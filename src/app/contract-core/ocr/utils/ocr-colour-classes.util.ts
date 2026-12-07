import { COLOUR_MERGE_DISTANCE, GREY_HIGH, GREY_LOW, MIN_COLOUR_SHARE, MIN_SATURATION } from '../constants/ocr-chart.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrColourClass } from '../models/ocr-colour-class.model';
import type { OcrImage } from '../models/ocr-image.model';

const key = (r: number, g: number, b: number) => ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);

function isSeriesColour(r: number, g: number, b: number): boolean {
  const spread = Math.max(r, g, b) - Math.min(r, g, b);
  if (spread >= MIN_SATURATION) return true;
  const grey = (r + g + b) / 3;
  return grey >= GREY_LOW && grey <= GREY_HIGH;
}

interface Bin {
  count: number;
  r: number;
  g: number;
  b: number;
}

/**
 * Joins bins of nearly the same colour (the bins of one noisy bar), largest first, so the number of
 * clusters stays small. Returns the clusters and which cluster each bin key went to.
 */
function mergeBins(bins: ReadonlyMap<number, Bin>): { clusters: Bin[]; of: Map<number, number> } {
  const clusters: Bin[] = [];
  const of = new Map<number, number>();
  for (const [k, bin] of [...bins.entries()].sort((a, b) => b[1].count - a[1].count)) {
    const at = clusters.findIndex(
      cluster =>
        Math.abs(cluster.r / cluster.count - bin.r / bin.count) +
          Math.abs(cluster.g / cluster.count - bin.g / bin.count) +
          Math.abs(cluster.b / cluster.count - bin.b / bin.count) <
        COLOUR_MERGE_DISTANCE
    );
    if (at < 0) {
      of.set(k, clusters.length);
      clusters.push({ ...bin });
    } else {
      const cluster = clusters[at];
      cluster.count += bin.count;
      cluster.r += bin.r;
      cluster.g += bin.g;
      cluster.b += bin.b;
      of.set(k, at);
    }
  }
  return { clusters, of };
}

/**
 * The colours that make up the marks of a chart: coloured or mid-grey pixels, grouped by a coarse
 * colour bin, largest first. Black text and axes and white paper are not series colours. Two passes
 * over the region.
 */
export function colourClasses(image: OcrImage, region: OcrBox): OcrColourClass[] {
  const bins = new Map<number, Bin>();
  const x1 = Math.min(image.width, region.x + region.width);
  const y1 = Math.min(image.height, region.y + region.height);
  for (let y = Math.max(0, region.y); y < y1; y++) {
    for (let x = Math.max(0, region.x); x < x1; x++) {
      const p = (y * image.width + x) * 4;
      const r = image.data[p];
      const g = image.data[p + 1];
      const b = image.data[p + 2];
      if (!isSeriesColour(r, g, b)) continue;
      const k = key(r, g, b);
      const bin = bins.get(k);
      if (bin) {
        bin.count++;
        bin.r += r;
        bin.g += g;
        bin.b += b;
      } else bins.set(k, { count: 1, r, g, b });
    }
  }
  const minimum = region.width * region.height * MIN_COLOUR_SHARE;
  const { clusters, of } = mergeBins(bins);
  const kept = clusters.map((bin, index) => ({ bin, index })).filter(item => item.bin.count >= minimum).sort((a, b) => b.bin.count - a.bin.count);
  const rank = new Map(kept.map((item, index) => [item.index, index]));
  const slot = new Map<number, number>();
  for (const [k, cluster] of of) {
    const position = rank.get(cluster);
    if (position !== undefined) slot.set(k, position);
  }
  const masks = kept.map(() => new Uint8Array(image.width * image.height));
  for (let y = Math.max(0, region.y); y < y1; y++) {
    for (let x = Math.max(0, region.x); x < x1; x++) {
      const p = (y * image.width + x) * 4;
      const index = slot.get(key(image.data[p], image.data[p + 1], image.data[p + 2]));
      if (index !== undefined) masks[index][y * image.width + x] = 1;
    }
  }
  return kept.map(({ bin }, index) => ({
    colour: (Math.round(bin.r / bin.count) << 16) | (Math.round(bin.g / bin.count) << 8) | Math.round(bin.b / bin.count),
    mask: { width: image.width, height: image.height, data: masks[index] },
    count: bin.count,
  }));
}
