import { CELL_FILL_DARK, CELL_FILL_INSET, CELL_FILL_MIN_SAMPLES, CELL_FILL_PAPER, CELL_FILL_SAMPLES } from '../constants/ocr-table.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';

const median = (values: number[]): number => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];

/**
 * The background colour of a table cell as 0xRRGGBB, or null when the cell is on plain paper. It is
 * the median colour of a grid of samples inside the cell, skipping dark pixels (text and rules), so shaded
 * header rows and highlighted cells keep their colour. The cost is the number of samples, not the
 * cell area.
 */
export function cellFill(image: OcrImage, box: OcrBox): number | null {
  const x0 = Math.ceil(box.x + CELL_FILL_INSET);
  const y0 = Math.ceil(box.y + CELL_FILL_INSET);
  const x1 = Math.floor(box.x + box.width - CELL_FILL_INSET);
  const y1 = Math.floor(box.y + box.height - CELL_FILL_INSET);
  if (x1 <= x0 || y1 <= y0) return null;
  const stepX = Math.max(1, Math.floor((x1 - x0) / CELL_FILL_SAMPLES));
  const stepY = Math.max(1, Math.floor((y1 - y0) / CELL_FILL_SAMPLES));
  const red: number[] = [];
  const green: number[] = [];
  const blue: number[] = [];
  for (let y = y0; y < y1; y += stepY) {
    for (let x = x0; x < x1; x += stepX) {
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
      const p = (y * image.width + x) * 4;
      if (image.data[p] + image.data[p + 1] + image.data[p + 2] < 3 * CELL_FILL_DARK) continue;
      red.push(image.data[p]);
      green.push(image.data[p + 1]);
      blue.push(image.data[p + 2]);
    }
  }
  if (red.length < CELL_FILL_MIN_SAMPLES) return null;
  const [r, g, b] = [median(red), median(green), median(blue)];
  if (r >= CELL_FILL_PAPER && g >= CELL_FILL_PAPER && b >= CELL_FILL_PAPER) return null;
  return (r << 16) | (g << 8) | b;
}
