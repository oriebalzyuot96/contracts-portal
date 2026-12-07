import { OcrTurn } from '../enums/ocr-turn.enum';
import type { OcrImage } from '../models/ocr-image.model';

/** The picture turned clockwise by a quarter, half or three quarters of a turn; exact pixel moves, O(pixels). */
export function turnImage(image: OcrImage, turn: OcrTurn): OcrImage {
  if (turn === OcrTurn.None) return image;
  const { width, height, data } = image;
  const sideways = turn !== OcrTurn.Half;
  const outW = sideways ? height : width;
  const outH = sideways ? width : height;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let nx: number;
      let ny: number;
      if (turn === OcrTurn.Quarter) {
        nx = height - 1 - y;
        ny = x;
      } else if (turn === OcrTurn.Half) {
        nx = width - 1 - x;
        ny = height - 1 - y;
      } else {
        nx = y;
        ny = width - 1 - x;
      }
      const from = (y * width + x) * 4;
      const to = (ny * outW + nx) * 4;
      out[to] = data[from];
      out[to + 1] = data[from + 1];
      out[to + 2] = data[from + 2];
      out[to + 3] = data[from + 3];
    }
  }
  return { width: outW, height: outH, data: out };
}

/** The turn that undoes `turn`. */
export function reverseTurn(turn: OcrTurn): OcrTurn {
  return ((360 - turn) % 360) as OcrTurn;
}

/** A copy shrunk by whole-pixel averaging so its longest side is about `side` pixels. */
export function shrinkImage(image: OcrImage, side: number): OcrImage {
  const factor = Math.floor(Math.max(image.width, image.height) / side);
  if (factor < 2) return image;
  const width = Math.floor(image.width / factor);
  const height = Math.floor(image.height / factor);
  const out = new Uint8ClampedArray(width * height * 4);
  const area = factor * factor;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = 0; dy < factor; dy++) {
        const row = ((y * factor + dy) * image.width + x * factor) * 4;
        for (let dx = 0; dx < factor; dx++) {
          r += image.data[row + dx * 4];
          g += image.data[row + dx * 4 + 1];
          b += image.data[row + dx * 4 + 2];
        }
      }
      const to = (y * width + x) * 4;
      out[to] = r / area;
      out[to + 1] = g / area;
      out[to + 2] = b / area;
      out[to + 3] = 255;
    }
  }
  return { width, height, data: out };
}
