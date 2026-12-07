import type { OcrImage } from '../models/ocr-image.model';
import type { OcrPoint } from '../models/ocr-point.model';
import type { OcrQuad } from '../models/ocr-quad.model';

/** Solves the 8 unknowns of the projective map from the unit square to `quad` (Gaussian elimination). */
function homography(quad: OcrQuad, width: number, height: number): number[] {
  const source: OcrPoint[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  const target = [quad.topLeft, quad.topRight, quad.bottomRight, quad.bottomLeft];
  const matrix: number[][] = [];
  source.forEach((s, i) => {
    const t = target[i];
    matrix.push([s.x, s.y, 1, 0, 0, 0, -s.x * t.x, -s.y * t.x, t.x]);
    matrix.push([0, 0, 0, s.x, s.y, 1, -s.x * t.y, -s.y * t.y, t.y]);
  });
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let row = col + 1; row < 8; row++) if (Math.abs(matrix[row][col]) > Math.abs(matrix[pivot][col])) pivot = row;
    [matrix[col], matrix[pivot]] = [matrix[pivot], matrix[col]];
    const lead = matrix[col][col] || 1e-12;
    for (let k = col; k < 9; k++) matrix[col][k] /= lead;
    for (let row = 0; row < 8; row++) {
      if (row === col) continue;
      const factor = matrix[row][col];
      for (let k = col; k < 9; k++) matrix[row][k] -= factor * matrix[col][k];
    }
  }
  return matrix.map(row => row[8]);
}

/** The page of a photo as a flat rectangle, sized by the quad's longer opposite sides. Bilinear sampling; O(output pixels). */
export function warpQuad(image: OcrImage, quad: OcrQuad): OcrImage {
  const top = Math.hypot(quad.topRight.x - quad.topLeft.x, quad.topRight.y - quad.topLeft.y);
  const bottom = Math.hypot(quad.bottomRight.x - quad.bottomLeft.x, quad.bottomRight.y - quad.bottomLeft.y);
  const left = Math.hypot(quad.bottomLeft.x - quad.topLeft.x, quad.bottomLeft.y - quad.topLeft.y);
  const right = Math.hypot(quad.bottomRight.x - quad.topRight.x, quad.bottomRight.y - quad.topRight.y);
  const width = Math.max(1, Math.round(Math.max(top, bottom)));
  const height = Math.max(1, Math.round(Math.max(left, right)));
  const h = homography(quad, width, height);
  const out = new Uint8ClampedArray(width * height * 4);
  const { data } = image;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const w = h[6] * x + h[7] * y + 1;
      const sx = (h[0] * x + h[1] * y + h[2]) / w;
      const sy = (h[3] * x + h[4] * y + h[5]) / w;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const to = (y * width + x) * 4;
      if (x0 < 0 || y0 < 0 || x0 >= image.width - 1 || y0 >= image.height - 1) {
        out.fill(255, to, to + 4);
        continue;
      }
      const tx = sx - x0;
      const ty = sy - y0;
      const a = (y0 * image.width + x0) * 4;
      const b = a + 4;
      const c = a + image.width * 4;
      const d = c + 4;
      for (let k = 0; k < 3; k++) {
        const topRow = data[a + k] + (data[b + k] - data[a + k]) * tx;
        const bottomRow = data[c + k] + (data[d + k] - data[c + k]) * tx;
        out[to + k] = topRow + (bottomRow - topRow) * ty;
      }
      out[to + 3] = 255;
    }
  }
  return { width, height, data: out };
}
