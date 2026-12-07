import type { DocxFrame, DocxSourceLine, DocxSourcePage } from './pdf-docx.types';

const FULL_WIDTH_SHARE = 0.96;
const EDGE_PERCENTILE = 0.05;
const MIN_EDGE_LINE = 12;

/** The text area from the 5th percentile of line starts to the 95th of line ends, each line weighted by its width, so a few stray or full-width lines do not stretch it to the page. */
function percentileEdges(lines: readonly DocxSourceLine[]): { left: number; right: number } {
  const body = lines.filter(line => line.width >= MIN_EDGE_LINE);
  const use = body.length ? body : lines;
  const total = use.reduce((sum, line) => sum + line.width, 0);
  const at = (values: { v: number; w: number }[], share: number): number => {
    values.sort((a, b) => a.v - b.v);
    let run = 0;
    for (const { v, w } of values) {
      run += w;
      if (run >= total * share) return v;
    }
    return values[values.length - 1].v;
  };
  return {
    left: at(use.map(line => ({ v: line.x, w: line.width })), EDGE_PERCENTILE),
    right: at(use.map(line => ({ v: line.x + line.width, w: line.width })), 1 - EDGE_PERCENTILE),
  };
}

/** The text area of the pages: where the common left and right edges are, and the first and last line. */
export function frameOf(pages: readonly DocxSourcePage[]): DocxFrame {
  const lines = pages.flatMap(page => page.lines.filter(line => line.text.trim()));
  const first = pages[0];
  if (!lines.length) {
    const width = first?.width || 595.3;
    return { left: 72, right: width - 72, top: 72, bottom: (first?.height || 841.9) - 72 };
  }
  const leftWeights = new Map<number, number>();
  const rightWeights = new Map<number, number>();
  for (const line of lines) {
    const left = Math.round(line.x);
    const right = Math.round((line.x + line.width) / 2) * 2;
    leftWeights.set(left, (leftWeights.get(left) ?? 0) + line.width);
    rightWeights.set(right, (rightWeights.get(right) ?? 0) + line.width);
  }
  const dominant = (weights: Map<number, number>): number =>
    [...weights].sort((x, y) => y[1] - x[1])[0][0];
  const leftmost = (weights: Map<number, number>): number => {
    const best = Math.max(...weights.values());
    return Math.min(...[...weights].filter(([, weight]) => weight >= best * 0.04).map(([edge]) => edge));
  };
  const rtlWidth = lines.filter(line => line.dir === 'rtl').reduce((sum, line) => sum + line.width, 0);
  const rightmost = (weights: Map<number, number>): number => {
    const best = Math.max(...weights.values());
    return Math.max(...[...weights].filter(([, weight]) => weight >= best * 0.04).map(([edge]) => edge));
  };
  const mostlyRtl = rtlWidth * 2 > lines.reduce((sum, line) => sum + line.width, 0);
  let left = leftmost(leftWeights);
  let right = Math.max(rightmost(rightWeights), mostlyRtl ? 0 : dominant(rightWeights));
  const pageWidth = first?.width ?? 0;
  if (pageWidth && right - left > pageWidth * FULL_WIDTH_SHARE) {
    const robust = percentileEdges(lines);
    left = robust.left;
    right = robust.right;
  }
  return {
    left,
    right,
    top: Math.min(...lines.map(line => line.y)),
    bottom: Math.max(...lines.map(line => line.y + line.height)),
  };
}

/** A line that starts this close to the side of the text area its text starts from is set against that side. */
const FLUSH = 1.5;

/**
 * Whether the line sits in the middle of the text area (or of the page, without one). A line that
 * starts at the edge of its text area is not centred, wherever on the page that area lies: the
 * second line of a table cell in the middle of the page starts where the cell does.
 */
export function isCentred(line: DocxSourceLine, pageWidth: number, frame?: DocxFrame): boolean {
  if (!pageWidth || line.width > pageWidth * 0.7) return false;
  if (frame && frame.right > frame.left) {
    const fromEdge = line.dir === 'rtl' ? frame.right - (line.x + line.width) : line.x - frame.left;
    if (Math.abs(fromEdge) <= FLUSH) return false;
  }
  const left = line.x;
  const right = pageWidth - (line.x + line.width);
  const short = line.width <= (frame ? (frame.right - frame.left) * 0.6 : pageWidth * 0.7);
  if (short && left > pageWidth * 0.15 && right > pageWidth * 0.15 && Math.abs(left - right) < pageWidth * 0.06)
    return true;
  if (!frame || frame.right <= frame.left) return false;
  const gapLeft = line.x - frame.left;
  const gapRight = frame.right - (line.x + line.width);
  return (
    line.width <= (frame.right - frame.left) * 0.8 &&
    gapLeft > 12 &&
    gapRight > 12 &&
    Math.abs(gapLeft - gapRight) < Math.max(4, pageWidth * 0.015)
  );
}
