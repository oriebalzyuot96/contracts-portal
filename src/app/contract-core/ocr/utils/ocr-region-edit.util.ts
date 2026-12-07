import { OcrDirection } from '../enums/ocr-direction.enum';
import { OcrRegionKind } from '../enums/ocr-region-kind.enum';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrRegion } from '../models/ocr-region.model';
import { union } from './ocr-box.util';
import { regionTextLines } from './ocr-region-choices.util';

/** Lines top to bottom; lines on the same row go from the start side of the script. */
function inReadingOrder(lines: readonly OcrLine[], rightToLeft: boolean): OcrLine[] {
  return lines.slice().sort((a, b) => {
    const rowGap = Math.min(a.box.height, b.box.height) / 2;
    if (Math.abs(a.box.y - b.box.y) > rowGap) return a.box.y - b.box.y;
    return rightToLeft ? b.box.x + b.box.width - (a.box.x + a.box.width) : a.box.x - b.box.x;
  });
}

function textRegion(lines: readonly OcrLine[], rightToLeft: boolean): OcrRegion {
  const ordered = inReadingOrder(lines, rightToLeft);
  return { kind: OcrRegionKind.Text, box: union(ordered.map(line => line.box)), lines: ordered };
}

/**
 * Joins several regions into one text region: a table, chart or shape contributes its text, so the
 * person can fix a page that was cut where it should not have been. The result takes the place of
 * the first of the joined regions. Fewer than two usable regions leave the list as it was.
 * O(n + lines log lines).
 */
export function mergeRegions(regions: readonly OcrRegion[], indexes: readonly number[], rightToLeft: boolean): OcrRegion[] {
  const chosen = [...new Set(indexes)].filter(index => index >= 0 && index < regions.length).sort((a, b) => a - b);
  const lines = chosen.flatMap(index => regionTextLines(regions[index]));
  if (chosen.length < 2 || !lines.length) return regions.slice();
  const merged = textRegion(lines, rightToLeft);
  const taken = new Set(chosen);
  const out: OcrRegion[] = [];
  regions.forEach((region, index) => {
    if (index === chosen[0]) out.push(merged);
    else if (!taken.has(index)) out.push(region);
  });
  return out;
}

/**
 * Cuts a text region in two before the line at `at` (in its reading order), so two paragraphs that
 * were read as one can be kept apart. A cut at either end, or in a region that is not text, leaves
 * the list as it was.
 */
export function splitRegion(regions: readonly OcrRegion[], index: number, at: number): OcrRegion[] {
  const region = regions[index];
  if (!region || region.kind !== OcrRegionKind.Text || at <= 0 || at >= region.lines.length) return regions.slice();
  const rightToLeft = region.lines[0].direction === OcrDirection.RightToLeft;
  const head = textRegion(region.lines.slice(0, at), rightToLeft);
  const tail = textRegion(region.lines.slice(at), rightToLeft);
  return [...regions.slice(0, index), head, tail, ...regions.slice(index + 1)];
}

/** Keeps a part as a picture instead of reading it: its words are dropped and only its place is kept. */
export function asPicture(regions: readonly OcrRegion[], index: number): OcrRegion[] {
  const region = regions[index];
  if (!region || region.kind === OcrRegionKind.Image) return regions.slice();
  return regions.map((item, position) => (position === index ? { kind: OcrRegionKind.Image, box: region.box, lines: [] } : item));
}

/** Cuts a text region where its lines are furthest apart, which is where a new paragraph most likely starts. */
export function splitAtLargestGap(regions: readonly OcrRegion[], index: number): OcrRegion[] {
  const region = regions[index];
  if (!region || region.kind !== OcrRegionKind.Text || region.lines.length < 2) return regions.slice();
  let at = 1;
  let widest = -Infinity;
  for (let i = 1; i < region.lines.length; i++) {
    const gap = region.lines[i].box.y - (region.lines[i - 1].box.y + region.lines[i - 1].box.height);
    if (gap > widest) {
      widest = gap;
      at = i;
    }
  }
  return splitRegion(regions, index, at);
}
