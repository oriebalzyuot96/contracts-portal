import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLine } from '../models/ocr-line.model';
import { looksLikeCode } from './ocr-code-lines.util';

interface Glyph {
  readonly top: number;
  readonly mid: number;
}

/**
 * In a monospace code face, `l` is wide at the top and `1` is not, and `O` is hollow while `0`
 * has a slash through the middle. A code line whose glyphs line up with its letters is corrected
 * only for those two confusions. Anything else, including a count that does not match, stays.
 */
export function repairCodeGlyphs(image: OcrImage, line: OcrLine): OcrLine {
  if (!looksLikeCode(line)) return line;
  const glyphs = glyphRuns(image, line.box);
  const chars = [...line.text];
  const letters = chars.map((char, index) => ({ char, index })).filter(item => item.char !== ' ');
  if (!glyphs.length || glyphs.length !== letters.length) return line;
  const next = chars.slice();
  letters.forEach((item, index) => {
    const glyph = glyphs[index];
    if (item.char === '0' && glyph.mid < 0.55) next[item.index] = 'O';
    if (item.char === '1' && glyph.top >= 0.5 && glyph.mid < 0.45) next[item.index] = 'l';
  });
  const text = next.join('');
  if (text === line.text) return line;
  let at = 0;
  const words = line.words.map(word => {
    while (text[at] === ' ') at++;
    const wordText = text.slice(at, at + word.text.length);
    at += word.text.length;
    return wordText === word.text ? word : { ...word, text: wordText };
  });
  return { ...line, text: words.map(word => word.text).join(' '), words };
}

function glyphRuns(image: OcrImage, box: { x: number; y: number; width: number; height: number }): Glyph[] {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const width = Math.min(image.width, Math.ceil(box.x + box.width)) - x0;
  const height = Math.min(image.height, Math.ceil(box.y + box.height)) - y0;
  if (width < 4 || height < 4) return [];
  const dark = (x: number, y: number): boolean => {
    const pixel = ((y0 + y) * image.width + x0 + x) * 4;
    return image.data[pixel] < 160;
  };
  const columns = new Uint16Array(width);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (dark(x, y)) columns[x]++;
  const runs: { from: number; to: number }[] = [];
  let start = -1;
  for (let x = 0; x < width; x++) {
    if (columns[x] > 1 && start < 0) start = x;
    if ((columns[x] <= 1 || x === width - 1) && start >= 0) {
      const to = columns[x] > 1 && x === width - 1 ? x + 1 : x;
      if (to - start > 1) runs.push({ from: start, to });
      start = -1;
    }
  }
  return runs.map(run => {
    let topRow = height;
    let bottom = 0;
    for (let y = 0; y < height; y++) {
      for (let x = run.from; x < run.to; x++) {
        if (!dark(x, y)) continue;
        if (y < topRow) topRow = y;
        if (y > bottom) bottom = y;
      }
    }
    const span = Math.max(1, run.to - run.from);
    const share = (y: number): number => {
      let ink = 0;
      for (let x = run.from; x < run.to; x++) if (dark(x, y)) ink++;
      return ink / span;
    };
    const mid = topRow + Math.floor((bottom - topRow) / 2);
    return { top: share(topRow), mid: share(mid) };
  });
}
