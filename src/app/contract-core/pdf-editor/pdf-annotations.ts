import { StampKind } from './enums/stamp-kind.enum';
import { CharTransform } from './enums/char-transform.enum';
import type { InkStroke } from './models/annotations-ink-stroke.model';
import type { StickyNote } from './models/annotations-sticky-note.model';
import type { StampSpec } from './models/annotations-stamp-spec.model';
export { CharTransform };
export { StampKind };

const SCALE = 3;

function canvas(
  width: number,
  height: number,
  scale = SCALE
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(width * scale));
  c.height = Math.max(1, Math.ceil(height * scale));
  const g = c.getContext('2d');
  if (!g) throw new Error('canvas unavailable');
  g.scale(scale, scale);
  return [c, g];
}

async function png(c: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>(resolve => c.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('could not draw');
  return new Uint8Array(await blob.arrayBuffer());
}

/** Paints strokes on a canvas context already scaled to points. */
export function paintInk(g: CanvasRenderingContext2D, strokes: readonly InkStroke[]): void {
  for (const stroke of strokes) {
    if (!stroke.points.length) continue;
    g.save();
    g.strokeStyle = stroke.color;
    g.fillStyle = stroke.color;
    g.lineWidth = stroke.width;
    g.lineJoin = 'round';
    g.lineCap = stroke.highlighter ? 'butt' : 'round';
    g.globalAlpha = stroke.highlighter ? 0.38 : 1;
    if (stroke.highlighter) g.globalCompositeOperation = 'multiply';
    const [first, ...rest] = stroke.points;
    if (!rest.length) {
      g.beginPath();
      g.arc(first.x, first.y, stroke.width / 2, 0, Math.PI * 2);
      g.fill();
    } else {
      g.beginPath();
      g.moveTo(first.x, first.y);
      // Midpoint smoothing: a quadratic curve through each pair keeps fast strokes round.
      for (let i = 0; i < rest.length - 1; i++) {
        const mid = { x: (rest[i].x + rest[i + 1].x) / 2, y: (rest[i].y + rest[i + 1].y) / 2 };
        g.quadraticCurveTo(rest[i].x, rest[i].y, mid.x, mid.y);
      }
      const last = rest[rest.length - 1];
      g.lineTo(last.x, last.y);
      g.stroke();
    }
    g.restore();
  }
}

export async function drawInk(
  strokes: readonly InkStroke[],
  width: number,
  height: number
): Promise<Uint8Array> {
  const [c, g] = canvas(width, height);
  paintInk(g, strokes);
  return png(c);
}

/** The box that holds every point of the strokes, with room for the pen's width. */
export function inkBounds(
  strokes: readonly InkStroke[]
): { x: number; y: number; width: number; height: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const stroke of strokes) {
    const pad = stroke.width / 2 + 1;
    for (const p of stroke.points) {
      minX = Math.min(minX, p.x - pad);
      minY = Math.min(minY, p.y - pad);
      maxX = Math.max(maxX, p.x + pad);
      maxY = Math.max(maxY, p.y + pad);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Moves strokes by (dx, dy), for when a box takes its strokes' bounds. */
export function shiftInk(strokes: readonly InkStroke[], dx: number, dy: number): InkStroke[] {
  return strokes.map(s => ({ ...s, points: s.points.map(p => ({ x: p.x + dx, y: p.y + dy })) }));
}

/** Wraps text into lines of at most `width`, breaking at spaces (and inside a too-long word). */
export function wrapLines(text: string, width: number, measure: (t: string) => number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next) > width) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
      while (measure(line) > width && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && measure(line.slice(0, cut)) > width) cut--;
        out.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    out.push(line);
  }
  return out;
}

/** The first `capacity` lines of a note's text; when more were cut, the last one ends in an ellipsis that still fits `width`. */
export function fitNoteLines(
  lines: readonly string[],
  capacity: number,
  width: number,
  measure: (t: string) => number
): string[] {
  const room = Math.max(0, capacity);
  if (lines.length <= room) return [...lines];
  const shown = lines.slice(0, room);
  if (!shown.length) return shown;
  let last = shown[shown.length - 1];
  while (last && measure(`${last}…`) > width) last = last.slice(0, -1);
  shown[shown.length - 1] = `${last.trimEnd()}…`;
  return shown;
}

/** A sticky note: a square of coloured paper with a folded corner, its text wrapped inside. */
export async function drawNote(
  note: StickyNote,
  width: number,
  height: number,
  font: string
): Promise<Uint8Array> {
  const [c, g] = canvas(width, height);
  const fold = Math.min(width, height) * 0.18;
  g.fillStyle = note.color;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(width, 0);
  g.lineTo(width, height - fold);
  g.lineTo(width - fold, height);
  g.lineTo(0, height);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(0, 0, 0, 0.12)';
  g.beginPath();
  g.moveTo(width, height - fold);
  g.lineTo(width - fold, height - fold);
  g.lineTo(width - fold, height);
  g.closePath();
  g.fill();
  const size = Math.max(7, Math.min(12, width / 12));
  g.font = `${size}px ${font}`;
  g.fillStyle = '#1f2937';
  const rtl = /[֐-ࣿ]/.test(note.text);
  g.direction = rtl ? 'rtl' : 'ltr';
  g.textAlign = rtl ? 'right' : 'left';
  g.textBaseline = 'top';
  const pad = size * 0.8;
  const measure = (t: string): number => g.measureText(t).width;
  const lineHeight = size * 1.3;
  const capacity = Math.ceil((height - fold * 0.4 - pad - size) / lineHeight);
  const lines = fitNoteLines(wrapLines(note.text, width - pad * 2, measure), capacity, width - pad * 2, measure);
  lines.forEach((line, i) => g.fillText(line, rtl ? width - pad : pad, pad + i * lineHeight));
  return png(c);
}

/** The size a stamp needs for its words, in points. */
export function stampSize(
  spec: StampSpec,
  measure: (text: string, size: number, bold: boolean) => number
): { width: number; height: number } {
  const big = 22;
  const small = 8.5;
  const widest = Math.max(
    measure(spec.label, big, true),
    ...spec.lines.map(line => measure(line, small, false))
  );
  return {
    width: Math.ceil(widest + 36),
    height: Math.ceil(big * 1.3 + spec.lines.length * small * 1.45 + 26),
  };
}

/** An approval stamp: a double rounded border in the stamp's ink, the big word, and its lines. */
export async function drawStamp(
  spec: StampSpec,
  font: string
): Promise<{ png: Uint8Array; width: number; height: number }> {
  const [, probe] = canvas(1, 1, 1);
  const measure = (text: string, size: number, bold: boolean) => {
    probe.font = `${bold ? '800' : '500'} ${size}px ${font}`;
    return probe.measureText(text).width;
  };
  const { width, height } = stampSize(spec, measure);
  const [c, g] = canvas(width, height);
  g.globalAlpha = 0.9;
  g.strokeStyle = spec.color;
  g.fillStyle = spec.color;
  const rounded = (inset: number, r: number, line: number) => {
    g.lineWidth = line;
    g.beginPath();
    g.roundRect(inset, inset, width - inset * 2, height - inset * 2, r);
    g.stroke();
  };
  rounded(2, 10, 2.5);
  rounded(6, 7, 1);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `800 22px ${font}`;
  g.fillText(spec.label, width / 2, 13 + 22 * 0.62);
  g.font = `500 8.5px ${font}`;
  spec.lines.forEach((line, i) => g.fillText(line, width / 2, 13 + 22 * 1.3 + 6 + i * 8.5 * 1.45));
  return { png: await png(c), width, height };
}

const SUPER: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
  a: 'ᵃ',
  b: 'ᵇ',
  c: 'ᶜ',
  d: 'ᵈ',
  e: 'ᵉ',
  f: 'ᶠ',
  g: 'ᵍ',
  h: 'ʰ',
  j: 'ʲ',
  k: 'ᵏ',
  l: 'ˡ',
  m: 'ᵐ',
  o: 'ᵒ',
  p: 'ᵖ',
  r: 'ʳ',
  s: 'ˢ',
  t: 'ᵗ',
  u: 'ᵘ',
  v: 'ᵛ',
  w: 'ʷ',
  x: 'ˣ',
  y: 'ʸ',
  z: 'ᶻ',
};
const SUB: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  h: 'ₕ',
  i: 'ᵢ',
  j: 'ⱼ',
  k: 'ₖ',
  l: 'ₗ',
  m: 'ₘ',
  n: 'ₙ',
  o: 'ₒ',
  p: 'ₚ',
  r: 'ᵣ',
  s: 'ₛ',
  t: 'ₜ',
  u: 'ᵤ',
  v: 'ᵥ',
  x: 'ₓ',
};
const SMALL_CAPS: Record<string, string> = {
  a: 'ᴀ',
  b: 'ʙ',
  c: 'ᴄ',
  d: 'ᴅ',
  e: 'ᴇ',
  f: 'ꜰ',
  g: 'ɢ',
  h: 'ʜ',
  i: 'ɪ',
  j: 'ᴊ',
  k: 'ᴋ',
  l: 'ʟ',
  m: 'ᴍ',
  n: 'ɴ',
  o: 'ᴏ',
  p: 'ᴘ',
  q: 'ǫ',
  r: 'ʀ',
  s: 's',
  t: 'ᴛ',
  u: 'ᴜ',
  v: 'ᴠ',
  w: 'ᴡ',
  x: 'x',
  y: 'ʏ',
  z: 'ᴢ',
};

const PLAIN: Record<string, string> = Object.fromEntries(
  [SUPER, SUB, SMALL_CAPS].flatMap(map =>
    Object.entries(map)
      .filter(([plain, fancy]) => plain !== fancy)
      .map(([plain, fancy]) => [fancy, plain])
  )
);

/**
 * Word's superscript, subscript and small caps as Unicode characters, so they survive in any font
 * and are drawn by the same text pipeline. Letters without a Unicode form stay as they are
 * (Arabic is never changed); `plain` turns every such character back.
 */
export function transformChars(text: string, to: CharTransform): string {
  const map =
    to === 'superscript'
      ? SUPER
      : to === 'subscript'
        ? SUB
        : to === 'smallCaps'
          ? SMALL_CAPS
          : PLAIN;
  return [...text].map(ch => map[ch] ?? ch).join('');
}

/** Whether a link is safe to write into a PDF: web or mail links only. */
export function normalizeLink(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(value)) return value;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return `mailto:${value}`;
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
}
