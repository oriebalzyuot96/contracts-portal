import type { DocxRun, DocxSourceLine } from './pdf-docx.types';

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A dot larger than this many points across is a picture of its own, not a list bullet. */
const MAX_DOT = 9;
const MIN_DOT = 1.5;
/** How far from square a dot may be, as a share of its larger side. */
const DOT_SQUARENESS = 0.35;
/** The widest gap between a bullet and its text, in the line's font sizes. */
const MAX_GAP = 3;
const BULLET = '•';
const STARTS_WITH_BULLET = /^\s*[•◦▪■●○‣·□*-]/;

const isDot = (box: Box): boolean =>
  box.width >= MIN_DOT &&
  box.height >= MIN_DOT &&
  box.width <= MAX_DOT &&
  box.height <= MAX_DOT &&
  Math.abs(box.width - box.height) <= Math.max(box.width, box.height) * DOT_SQUARENESS;

/** The gap between a dot and the start of the line it leads, or null when it does not lead the line. */
function gapBefore(dot: Box, line: DocxSourceLine): number | null {
  const centre = dot.y + dot.height / 2;
  if (centre < line.y || centre > line.y + line.height) return null;
  const gap = line.dir === 'rtl' ? dot.x - (line.x + line.width) : line.x - (dot.x + dot.width);
  return gap >= -1 && gap <= line.size * MAX_GAP ? gap : null;
}

function bulleted(line: DocxSourceLine, dot: Box): DocxSourceLine {
  const rtl = line.dir === 'rtl';
  const x = rtl ? line.x : dot.x;
  const width = rtl ? dot.x + dot.width - line.x : line.x + line.width - dot.x;
  const first = line.runs?.[0];
  const mark: DocxRun = {
    ...(first ?? {}),
    bold: line.bold,
    italic: line.italic,
    underline: false,
    color: first?.color ?? line.color,
    font: first?.font ?? line.font,
    fontClass: first?.fontClass ?? line.fontClass,
    text: `${BULLET} `,
    x: dot.x,
    width: rtl ? dot.x + dot.width - (line.x + line.width) : line.x - dot.x,
    size: first?.size ?? line.size,
    left: dot.x,
    right: dot.x + dot.width,
  };
  return { ...line, x, width, text: `${BULLET} ${line.text}`, runs: line.runs ? [mark, ...line.runs] : undefined };
}

/**
 * List bullets a PDF drew as little filled circles rather than as a character. Cut out as pictures
 * they would stay pinned to the page while their text moves with the flow, so each dot that leads a
 * line becomes a bullet character at the start of that line, and its picture is dropped.
 */
export function withDrawnBullets<C extends Box>(
  lines: readonly DocxSourceLine[],
  crops: readonly C[]
): { lines: DocxSourceLine[]; crops: C[] } {
  const out = [...lines];
  const kept: C[] = [];
  for (const crop of crops) {
    if (!isDot(crop)) {
      kept.push(crop);
      continue;
    }
    let best = -1;
    let bestGap = Infinity;
    out.forEach((line, index) => {
      if (STARTS_WITH_BULLET.test(line.text)) return;
      const gap = gapBefore(crop, line);
      if (gap !== null && gap < bestGap) {
        bestGap = gap;
        best = index;
      }
    });
    if (best < 0) kept.push(crop);
    else out[best] = bulleted(out[best], crop);
  }
  return { lines: out, crops: kept };
}
