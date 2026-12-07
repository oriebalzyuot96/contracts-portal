import { LINE_LABEL_BAND, LINE_LABEL_MARGIN, LINE_LABEL_ROW } from '../constants/ocr-line-chart.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrLine } from '../models/ocr-line.model';

const centreX = (line: OcrLine) => line.box.x + line.box.width / 2;
const centreY = (line: OcrLine) => line.box.y + line.box.height / 2;

/**
 * The row of text under a plot that holds the most labels (the category names of its x axis),
 * left to right. Only labels centred within the plot's width, give or take a margin, count.
 * Sorting dominates: n log n in the lines.
 */
export function labelRowBelow(lines: readonly OcrLine[], plot: OcrBox): OcrLine[] {
  const bottom = plot.y + plot.height;
  const margin = plot.width * LINE_LABEL_MARGIN;
  const candidates = lines
    .filter(line => line.box.y >= bottom - 2 && line.box.y <= bottom + plot.height * LINE_LABEL_BAND)
    .filter(line => centreX(line) >= plot.x - margin && centreX(line) <= plot.x + plot.width + margin)
    .sort((a, b) => centreY(a) - centreY(b));
  const rows: OcrLine[][] = [];
  for (const line of candidates) {
    const row = rows[rows.length - 1];
    if (row && centreY(line) - centreY(row[0]) <= line.box.height * LINE_LABEL_ROW) row.push(line);
    else rows.push([line]);
  }
  const best = rows.reduce<OcrLine[]>((winner, row) => (row.length > winner.length ? row : winner), []);
  return best.sort((a, b) => centreX(a) - centreX(b));
}
