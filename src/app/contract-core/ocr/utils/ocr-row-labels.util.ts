import type { OcrBox } from '../models/ocr-box.model';
import type { OcrLine } from '../models/ocr-line.model';

function nearest(row: OcrBox, candidates: readonly OcrLine[], gap: (line: OcrLine) => number): OcrLine | null {
  let best: OcrLine | null = null;
  let bestGap = Infinity;
  for (const line of candidates) {
    const middle = line.box.y + line.box.height / 2;
    if (middle < row.y || middle > row.y + row.height) continue;
    const distance = gap(line);
    if (distance < bestGap) {
      best = line;
      bestGap = distance;
    }
  }
  return best;
}

/**
 * The text beside each row of horizontal bars: on the left of the bars, or on their right when
 * that finds more rows (right-to-left charts). `rows` are the rows' boxes, `reach` how far from
 * the bars a label may start. Rows without a label get an empty string. Rows x lines.
 */
export function rowLabels(rows: readonly OcrBox[], lines: readonly OcrLine[], reach: number): string[] {
  const left = Math.min(...rows.map(row => row.x));
  const right = Math.max(...rows.map(row => row.x + row.width));
  const before = lines.filter(line => line.box.x + line.box.width <= left + 2 && line.box.x + line.box.width >= left - reach);
  const after = lines.filter(line => line.box.x >= right - 2 && line.box.x <= right + reach);
  const onLeft = rows.map(row => nearest(row, before, line => left - (line.box.x + line.box.width)));
  const onRight = rows.map(row => nearest(row, after, line => line.box.x - right));
  const count = (found: readonly (OcrLine | null)[]) => found.filter(Boolean).length;
  return (count(onRight) > count(onLeft) ? onRight : onLeft).map(line => line?.text ?? '');
}
