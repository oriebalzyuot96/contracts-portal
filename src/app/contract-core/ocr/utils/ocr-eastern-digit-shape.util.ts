import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLine } from '../models/ocr-line.model';

const EASTERN_TWO = '\u0662';
const EASTERN_SIX = '\u0666';
const EASTERN_EIGHT = '\u0668';
const EASTERN_ONE = '\u0661';
const EASTERN_DIGITS = /^[\u0660-\u0669]+$/;

type RunKind = 'slash' | 'one' | 'other';

/**
 * A slash between eastern digits is a tall stroke, and the ١ beside it is a narrow stem. The reader
 * often keeps one ٨ for that pair and drops the stem. The walk puts the slash and the stem back when
 * every ink run lines up with the characters; anything that does not line up stays as it was read.
 */
export function alignSlashDigits(chars: readonly string[], kinds: readonly RunKind[]): string | null {
  if (!kinds.includes('slash') || kinds.length <= chars.length) return null;
  const out: string[] = [];
  let index = 0;
  for (const kind of kinds) {
    if (kind === 'slash') {
      out.push('/');
      if (chars[index] === EASTERN_EIGHT) index++;
      continue;
    }
    if (kind === 'one' && chars[index] !== EASTERN_ONE) {
      out.push(EASTERN_ONE);
      continue;
    }
    if (index >= chars.length) return null;
    out.push(chars[index]);
    index++;
  }
  if (index !== chars.length) return null;
  const text = out.join('');
  return text === chars.join('') ? null : text;
}

/**
 * In the Arabic text face, ٢ carries its ink on the left and ٦ carries it on the right.
 * A digit word whose glyphs line up with its characters is corrected only for that pair.
 * A count that does not match stays as the reader gave it.
 */
export interface EasternGlyph {
  readonly h: number;
  readonly ratio: number;
  readonly left: number;
  readonly top: number;
  readonly n: number;
}

/**
 * One eastern digit, or a slash, from the ink of a single glyph in the Arabic text face.
 * Measurements are the glyph's height, width/height, and the share of ink in its left and top halves.
 * A comma, a decimal mark, or a letter returns null. O(1).
 */
export function easternGlyph(glyph: EasternGlyph, median: number): string | null {
  if (glyph.n >= 25 && glyph.h <= median * 0.45 && glyph.ratio >= 0.85) return '\u0660';
  if (glyph.h <= median * 0.45) return null;
  if (glyph.h >= median * 1.12 && glyph.ratio >= 0.3 && glyph.ratio <= 0.6) return '/';
  if (glyph.ratio <= 0.28 && glyph.h >= median * 0.75) return '\u0661';
  if (glyph.h <= median * 0.9 && glyph.ratio >= 0.7 && glyph.top <= 0.5) return '\u0665';
  if (glyph.left >= 0.7 && glyph.top >= 0.6 && glyph.ratio <= 0.62) return '\u0662';
  if (glyph.left >= 0.6 && glyph.ratio <= 0.5 && glyph.top <= 0.55) return '\u0664';
  if (glyph.left <= 0.32 && glyph.top >= 0.55) return '\u0666';
  if (glyph.left <= 0.45 && glyph.top >= 0.55 && glyph.ratio <= 0.7) return '\u0669';
  if (glyph.top >= 0.68 && glyph.left >= 0.55) return '\u0663';
  if (glyph.top <= 0.5 && glyph.left >= 0.4 && glyph.left <= 0.6 && glyph.ratio >= 0.65) return '\u0668';
  if (glyph.top <= 0.62 && glyph.left >= 0.42 && glyph.left <= 0.6 && glyph.ratio >= 0.65) return '\u0667';
  return null;
}

export function repairEasternDigits(image: OcrImage, line: OcrLine): OcrLine {
  const chains = digitChains(image, line.box);
  const owner = new Map<Chain, number>();
  line.words.forEach((word, index) => {
    const have = word.text.match(/[\u0660-\u0669]/g) ?? [];
    const chain = have.length >= 4 ? chainOver(chains, word.box) : null;
    if (!chain) return;
    const got = chain.text.replace(/[^\u0660-\u0669]/g, '');
    if (got.length <= have.length) return;
    const current = owner.get(chain);
    if (current === undefined || overlap(chain, word.box) > overlap(chain, line.words[current].box)) owner.set(chain, index);
  });
  let changed = false;
  const consumed: { chain: Chain; index: number }[] = [];
  const words = line.words.map((word, index) => {
    const have = word.text.match(/[\u0660-\u0669]/g) ?? [];
    const chain = have.length >= 4 ? chainOver(chains, word.box) : null;
    const got = chain?.text.replace(/[^\u0660-\u0669]/g, '') ?? '';
    if (chain && owner.get(chain) === index && got.length > have.length) {
      changed = true;
      consumed.push({ chain, index });
      const text = EASTERN_DIGITS.test(word.text) ? chain.text : word.text.replace(/[\u0660-\u0669]+/, chain.text);
      const x = Math.min(word.box.x, chain.x);
      const right = Math.max(word.box.x + word.box.width, chain.right);
      return { ...word, text, box: { ...word.box, x, width: right - x } };
    }
    if (!EASTERN_DIGITS.test(word.text)) return word;
    const restored = slashDigits(image, word.box, word.text);
    if (restored) return (changed = true), { ...word, text: restored };
    const chars = [...word.text];
    const runs = leftShares(image, word.box, chars.length);
    if (runs.length !== chars.length) return word;
    const next = chars.map((char, index) => {
      const left = runs[index];
      if (char === EASTERN_SIX && left >= 0.62) return EASTERN_TWO;
      if (char === EASTERN_TWO && left <= 0.38) return EASTERN_SIX;
      return char;
    });
    const text = next.join('');
    if (text === word.text) return word;
    changed = true;
    return { ...word, text };
  });
  const kept = consumed.length
    ? words.flatMap((word, index) => {
        if (consumed.some(item => item.index === index)) return [word];
        const owned = (run: string) => consumed.some(item => {
          const have = item.chain.text.replace(/[^\u0660-\u0669]/g, '');
          return overlap(item.chain, word.box) > 2 && run.length > 0 && run.length < have.length && have.includes(run);
        });
        if (/[\u0621-\u064A]/.test(word.text)) {
          const text = word.text.replace(/[\u0660-\u0669]+/g, run => owned(run) ? '' : run).trim();
          return text ? [{ ...word, text }] : [];
        }
        if (/^[\u0660-\u0669/\-.,٬٫،]+$/.test(word.text) && consumed.some(item => overlap(item.chain, word.box) > 2)) return [];
        return [word];
      })
    : words;
  return changed ? { ...line, words: kept, text: kept.map(word => word.text).join(' ') } : line;
}

interface InkRun {
  from: number;
  to: number;
  top: number;
  bottom: number;
}

function slashDigits(image: OcrImage, box: { x: number; y: number; width: number; height: number }, text: string): string | null {
  if (text.length < 4) return null;
  const runs = inkRuns(image, box);
  if (runs.length <= text.length) return null;
  const heights = runs.map(run => run.bottom - run.top + 1);
  const median = heights.slice().sort((a, b) => a - b)[Math.floor(heights.length / 2)];
  const kinds = runs.map(run => kindOf(run, median));
  return alignSlashDigits([...text], kinds);
}

function kindOf(run: InkRun, median: number): RunKind {
  const height = run.bottom - run.top + 1;
  const ratio = (run.to - run.from) / height;
  if (height >= median * 1.15 && ratio <= 0.55 && ratio >= 0.28) return 'slash';
  if (ratio <= 0.32 && height >= median * 0.72) return 'one';
  return 'other';
}

function inkRuns(image: OcrImage, box: { x: number; y: number; width: number; height: number }): InkRun[] {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const width = Math.min(image.width, Math.ceil(box.x + box.width)) - x0;
  const height = Math.min(image.height, Math.ceil(box.y + box.height)) - y0;
  if (width < 4 || height < 4) return [];
  const dark = (x: number, y: number): boolean => image.data[((y0 + y) * image.width + x0 + x) * 4] < 160;
  const columns = new Uint16Array(width);
  const top = new Int16Array(width).fill(-1);
  const bottom = new Int16Array(width).fill(-1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!dark(x, y)) continue;
      columns[x]++;
      if (top[x] < 0) top[x] = y;
      bottom[x] = y;
    }
  }
  const runs: InkRun[] = [];
  let start = -1;
  for (let x = 0; x < width; x++) {
    if (columns[x] > 1 && start < 0) start = x;
    if ((columns[x] <= 1 || x === width - 1) && start >= 0) {
      const to = columns[x] > 1 && x === width - 1 ? x + 1 : x;
      if (to - start > 1) {
        let runTop = height;
        let runBottom = -1;
        for (let column = start; column < to; column++) {
          if (top[column] < 0) continue;
          runTop = Math.min(runTop, top[column]);
          runBottom = Math.max(runBottom, bottom[column]);
        }
        if (runBottom >= runTop) runs.push({ from: start, to, top: runTop, bottom: runBottom });
      }
      start = -1;
    }
  }
  return runs;
}

/** Share of each digit's ink that sits in its left half. Touching digits are one run and are split evenly. */
function leftShares(image: OcrImage, box: { x: number; y: number; width: number; height: number }, count: number): number[] {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const width = Math.min(image.width, Math.ceil(box.x + box.width)) - x0;
  const height = Math.min(image.height, Math.ceil(box.y + box.height)) - y0;
  if (width < 4 || height < 4 || count < 1) return [];
  const dark = (x: number, y: number): boolean => image.data[((y0 + y) * image.width + x0 + x) * 4] < 160;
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
  const share = (from: number, to: number): number => {
    const mid = (from + to) / 2;
    let ink = 0;
    let left = 0;
    for (let y = 0; y < height; y++) {
      for (let x = Math.floor(from); x < Math.ceil(to); x++) {
        if (!dark(x, y)) continue;
        ink++;
        if (x < mid) left++;
      }
    }
    return ink ? left / ink : 0;
  };
  if (runs.length === 1 && count > 1) {
    const run = runs[0];
    const slice = (run.to - run.from) / count;
    return Array.from({ length: count }, (_, index) => share(run.from + index * slice, run.from + (index + 1) * slice));
  }
  return runs.map(run => share(run.from, run.to));
}

interface Chain {
  readonly text: string;
  readonly x: number;
  readonly right: number;
}

interface Blob {
  x: number;
  right: number;
  w: number;
  h: number;
  ratio: number;
  left: number;
  top: number;
  n: number;
  wide: boolean;
}

/** Digit chains along a line. A wide letter, or a gap wider than half a digit, ends a chain. */
function digitChains(image: OcrImage, box: { x: number; y: number; width: number; height: number }): Chain[] {
  const blobs = inkBlobs(image, box);
  const tall = blobs.filter(blob => !blob.wide && blob.h >= 12).map(blob => blob.h).sort((a, b) => a - b);
  if (tall.length < 3) return [];
  const median = tall[Math.floor(tall.length / 2)];
  const narrow = blobs.filter(blob => !blob.wide && blob.h >= 4).sort((a, b) => a.x - b.x);
  const chains: Chain[] = [];
  let text = '';
  let x = 0;
  let right = 0;
  let previous = -1;
  const flush = (): void => {
    if (text.replace(/[^\u0660-\u0669]/g, '').length >= 4) chains.push({ text, x, right });
    text = '';
  };
  for (const blob of narrow) {
    const gap = previous < 0 ? 0 : blob.x - previous;
    const blocked = previous >= 0 && blobs.some(wide => wide.wide && wide.x >= previous - 1 && wide.right <= blob.x + 1);
    if (text && (gap > Math.max(8, median * 0.5) || blocked)) flush();
    const glyph = easternGlyph(blob, median);
    if (!glyph) {
      if (blob.n >= 28) flush();
      continue;
    }
    if (!text) x = blob.x;
    text += glyph;
    right = blob.right;
    previous = blob.right;
  }
  flush();
  return chains;
}

function overlap(chain: Chain, box: { x: number; width: number }): number {
  return Math.min(chain.right, box.x + box.width) - Math.max(chain.x, box.x);
}

function chainOver(chains: readonly Chain[], box: { x: number; y: number; width: number; height: number }): Chain | null {
  let best: Chain | null = null;
  let shared = 0;
  for (const chain of chains) {
    const width = overlap(chain, box);
    if (width > shared) {
      shared = width;
      best = chain;
    }
  }
  return shared > 4 ? best : null;
}

function inkBlobs(image: OcrImage, box: { x: number; y: number; width: number; height: number }): Blob[] {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const width = Math.min(image.width, Math.ceil(box.x + box.width)) - x0;
  const height = Math.min(image.height, Math.ceil(box.y + box.height)) - y0;
  if (width < 8 || height < 8) return [];
  const dark = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) dark[y * width + x] = image.data[((y0 + y) * image.width + x0 + x) * 4] < 160 ? 1 : 0;
  }
  const seen = new Uint8Array(width * height);
  const blobs: Blob[] = [];
  const stack: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (!dark[start] || seen[start]) continue;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      const pixels: number[] = [];
      stack.push(start);
      seen[start] = 1;
      while (stack.length) {
        const at = stack.pop()!;
        pixels.push(at);
        const px = at % width;
        const py = (at - px) / width;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = px + dx;
            const ny = py + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const next = ny * width + nx;
            if (!dark[next] || seen[next]) continue;
            seen[next] = 1;
            stack.push(next);
          }
        }
      }
      const w = maxX - minX + 1;
      const h = maxY - minY + 1;
      if (pixels.length < 8 || w < 2 || h < 3) continue;
      const midX = (minX + maxX) / 2;
      const midY = (minY + maxY) / 2;
      let left = 0;
      let top = 0;
      for (const at of pixels) {
        const px = at % width;
        const py = (at - px) / width;
        if (px < midX) left++;
        if (py < midY) top++;
      }
      blobs.push({
        x: x0 + minX,
        right: x0 + maxX + 1,
        w,
        h,
        ratio: w / h,
        left: left / pixels.length,
        top: top / pixels.length,
        n: pixels.length,
        wide: w > 22 || (h >= 12 && w > h * 0.95),
      });
    }
  }
  return blobs;
}
