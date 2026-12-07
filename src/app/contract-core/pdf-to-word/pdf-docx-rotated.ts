import type { DocxParagraph, DocxRotatedText, DocxTextBox } from './pdf-docx.types';

interface RawTextItem {
  str?: string;
  transform?: number[];
  width?: number;
}

const ASCENT = 0.8;
const DESCENT = 0.2;
const SAME_ANGLE = 2;
const SAME_BASELINE = 0.4;
const NEXT_GAP = 1;
const BOX_RATIO = 1.2;
const RIGHT_ANGLE_SLACK = 3;
/** How much longer than its text a turned box is, so a wider font still sets the text on one line. */
const TURNED_ROOM = 1.5;
const ARABIC = /[؀-ۿݐ-ݿ]/g;

interface Piece {
  text: string;
  angle: number;
  size: number;
  /** Position along the text direction and across it, in points. */
  along: number;
  across: number;
  length: number;
  box: { minX: number; minY: number; maxX: number; maxY: number };
}

function pieceOf(item: RawTextItem, view: readonly number[]): Piece | null {
  if (typeof item.str !== 'string' || !item.str.trim() || !item.transform) return null;
  const t = item.transform;
  const a = view[0] * t[0] + view[2] * t[1];
  const b = view[1] * t[0] + view[3] * t[1];
  const c = view[0] * t[2] + view[2] * t[3];
  const d = view[1] * t[2] + view[3] * t[3];
  const e = view[0] * t[4] + view[2] * t[5] + view[4];
  const f = view[1] * t[4] + view[3] * t[5] + view[5];
  const scale = Math.hypot(a, b);
  const upright = Math.abs(b) <= 0.01 * Math.abs(a) && a > 0;
  if (!scale || upright) return null;
  const size = Math.hypot(c, d);
  const ux = a / scale;
  const uy = b / scale;
  const length = (item.width ?? 0) * (scale / (Math.hypot(t[0], t[1]) || 1)) || item.str.length * size * 0.5;
  const upX = uy;
  const upY = -ux;
  const corners = [
    [e - upX * size * DESCENT, f - upY * size * DESCENT],
    [e + ux * length - upX * size * DESCENT, f + uy * length - upY * size * DESCENT],
    [e + ux * length + upX * size * ASCENT, f + uy * length + upY * size * ASCENT],
    [e + upX * size * ASCENT, f + upY * size * ASCENT],
  ];
  const xs = corners.map(p => p[0]);
  const ys = corners.map(p => p[1]);
  return {
    text: item.str,
    angle: (Math.round((Math.atan2(b, a) * 180) / Math.PI) + 360) % 360,
    size,
    along: e * ux + f * uy,
    across: e * upX + f * upY,
    length,
    box: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) },
  };
}

const angleGap = (a: number, b: number): number => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/** The text of a pdf.js content that runs off the horizontal, in shown-page points, one entry per line of it. */
export function rotatedRunsFromContent(items: readonly unknown[], view: readonly number[]): DocxRotatedText[] {
  const pieces = items.map(item => pieceOf(item as RawTextItem, view)).filter((p): p is Piece => !!p);
  const lines: Piece[][] = [];
  for (const piece of pieces) {
    const line = lines.find(group => {
      const last = group[group.length - 1];
      return (
        angleGap(last.angle, piece.angle) <= SAME_ANGLE &&
        Math.abs(last.across - piece.across) < Math.min(last.size, piece.size) * SAME_BASELINE &&
        piece.along - (last.along + last.length) < piece.size * NEXT_GAP &&
        piece.along >= last.along - 1
      );
    });
    if (line) line.push(piece);
    else lines.push([piece]);
  }
  return lines.map(group => {
    const first = group[0];
    const box = {
      minX: Math.min(...group.map(p => p.box.minX)),
      minY: Math.min(...group.map(p => p.box.minY)),
      maxX: Math.max(...group.map(p => p.box.maxX)),
      maxY: Math.max(...group.map(p => p.box.maxY)),
    };
    let text = '';
    group.forEach((piece, i) => {
      const gap = i ? piece.along - (group[i - 1].along + group[i - 1].length) : 0;
      text += (gap > piece.size * 0.2 && !text.endsWith(' ') && !piece.text.startsWith(' ') ? ' ' : '') + piece.text;
    });
    return {
      text: text.trim(),
      x: box.minX,
      y: box.minY,
      width: box.maxX - box.minX,
      height: box.maxY - box.minY,
      angle: first.angle,
      size: Math.max(...group.map(p => p.size)),
    };
  });
}

function paragraphOf(run: DocxRotatedText, color: string | undefined): DocxParagraph {
  const { text, size } = run;
  const arabic = (text.match(ARABIC) ?? []).length;
  const dir = arabic * 2 > text.replace(/\s/g, '').length ? 'rtl' : 'ltr';
  return {
    text,
    size,
    dir,
    bold: !!run.bold,
    // The box is centred on the text the PDF drew: a font that sets the words longer or shorter then spreads the difference over both ends.
    center: true,
    spaceBefore: 0,
    pageBreakBefore: false,
    runs: [{ text, size, color, bold: run.bold || undefined, noProof: run.watermark || undefined, font: run.font, fontClass: run.fontClass }],
    lineHeight: Math.round(size * BOX_RATIO * 2) / 2,
    lineCount: 1,
    align: 'center',
  };
}

/** Word text has no opacity, so a watermark keeps this share of its colour over white paper. */
const WATERMARK_INK = 0.18;
/** Turned text at least this large that repeats is taken for a watermark. */
const WATERMARK_SIZE = 18;

/** Above this on every channel the colour already reads as faint, as when the PDF's own opacity was applied. */
const ALREADY_FAINT = 0xd8;

function faint(color: string): string {
  const channels = [0, 2, 4].map(at => parseInt(color.slice(at, at + 2), 16));
  if (channels.every(value => value >= ALREADY_FAINT)) return color;
  const channel = (at: number) => {
    const value = parseInt(color.slice(at, at + 2), 16);
    return Math.round(255 - (255 - (Number.isNaN(value) ? 128 : value)) * WATERMARK_INK)
      .toString(16)
      .padStart(2, '0');
  };
  return channel(0) + channel(2) + channel(4);
}

const watermarkKey = (run: DocxRotatedText): string => run.text.replace(/\s+/g, '').toLowerCase();

/** Large text this far, in degrees, from upright and from a right angle is set across the page, as a stamp or a watermark is. */
const SLANT = 15;
/** Text this light on every channel is too faint to be read as body text. */
const LIGHT = 0xc0;

/** Large light text set at a slant across the page: a watermark even when it shows once, on a document of one page. */
function slantedAndLight(run: DocxRotatedText): boolean {
  if (!run.color || [0, 90, 180, 270].some(angle => angleGap(run.angle, angle) < SLANT)) return false;
  return [0, 2, 4].every(at => parseInt(run.color!.slice(at, at + 2), 16) >= LIGHT);
}

/**
 * Marks the watermarks among each page's turned text: large text that shows more than once on its
 * page, or on at least half of the pages of a document longer than one page, or that is light and
 * set at a slant. A watermark is drawn behind the body text; in front it would cover the words it crosses.
 */
export function withWatermarks(pages: readonly (readonly DocxRotatedText[])[]): DocxRotatedText[][] {
  const pagesWith = new Map<string, number>();
  for (const runs of pages)
    for (const key of new Set(runs.filter(run => run.size >= WATERMARK_SIZE).map(watermarkKey)))
      pagesWith.set(key, (pagesWith.get(key) ?? 0) + 1);
  return pages.map(runs => {
    const onPage = new Map<string, number>();
    for (const run of runs) onPage.set(watermarkKey(run), (onPage.get(watermarkKey(run)) ?? 0) + 1);
    return runs.map(run => {
      const key = watermarkKey(run);
      const repeated = (onPage.get(key) ?? 0) > 1 || (pages.length > 1 && (pagesWith.get(key) ?? 0) * 2 >= pages.length);
      return run.size >= WATERMARK_SIZE && key && (repeated || slantedAndLight(run)) ? { ...run, watermark: true } : run;
    });
  });
}

/**
 * Rotated text as text boxes: right angles turn the text inside an upright box, other angles turn the box.
 * Each run is one line, so it must never wrap: a font a little wider than the PDF's would otherwise
 * break a watermark over two lines. An upright box is told not to wrap. A turned box is instead made
 * longer than its text, about the same middle: Word sets text that does not wrap from the start of the
 * box and no wider than the page, which moves a centred watermark and cuts a long one short.
 */
export function rotatedBoxes(rotated: readonly DocxRotatedText[]): DocxTextBox[] {
  return rotated.map(run => {
    const color = run.watermark ? faint(run.color ?? '808080') : run.color;
    const base = {
      fill: null,
      stroke: null,
      strokeWidth: 0,
      behind: run.watermark || undefined,
      paragraphs: [paragraphOf(run, color)],
    };
    const thickness = run.size * BOX_RATIO;
    const upright = { x: run.x, y: run.y, width: run.width, height: run.height };
    if (angleGap(run.angle, 90) <= RIGHT_ANGLE_SLACK) return { ...base, ...upright, noWrap: true, vertical: 90 as const };
    if (angleGap(run.angle, 270) <= RIGHT_ANGLE_SLACK) return { ...base, ...upright, noWrap: true, vertical: 270 as const };
    if (angleGap(run.angle, 180) <= RIGHT_ANGLE_SLACK) return { ...base, ...upright, noWrap: true, rotation: 180 };
    const rad = (run.angle * Math.PI) / 180;
    const c = Math.abs(Math.cos(rad));
    const s = Math.abs(Math.sin(rad));
    const length = Math.max(thickness, c > 0.1 ? (run.width - thickness * s) / c : run.height) * TURNED_ROOM;
    const cx = run.x + run.width / 2;
    const cy = run.y + run.height / 2;
    return { ...base, x: cx - length / 2, y: cy - thickness / 2, width: length, height: thickness, rotation: run.angle };
  });
}
