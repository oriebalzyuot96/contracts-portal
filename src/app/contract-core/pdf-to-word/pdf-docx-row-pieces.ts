import type { DocxRun, DocxSourceLine } from './pdf-docx.types';
import { rowsOf } from './pdf-docx-layout';
import { asRuns } from './pdf-docx-runs';
import type { MeasuredLine } from './pdf-docx-fonts';

/** Edges that two or more long lines of the page end at: where its wrapped lines stop (the left edge for right-to-left lines). */
export function sharedRightEdges(lines: readonly DocxSourceLine[], dir: 'ltr' | 'rtl' = 'ltr'): number[] {
  const counts = new Map<number, number>();
  const longest = Math.max(0, ...lines.map(line => line.width));
  for (const line of lines) {
    if (line.width < longest * 0.5 || line.dir !== dir) continue;
    const edge = Math.round(dir === 'rtl' ? line.x : line.x + line.width);
    counts.set(edge, (counts.get(edge) ?? 0) + 1);
  }
  return [...counts].filter(([, count]) => count >= 2).map(([edge]) => edge);
}

export function onSameRow(previous: DocxSourceLine, line: DocxSourceLine): boolean {
  const centre = (l: DocxSourceLine) => l.y + l.height / 2;
  return (
    previous.dir === 'ltr' &&
    line.dir === 'ltr' &&
    Math.abs(centre(line) - centre(previous)) < Math.min(line.size, previous.size) * 0.4 &&
    line.x >= previous.x + previous.width - 1
  );
}

const PIECE_GAP = 2;

/**
 * Pieces of one visual row that run right to left and nearly touch are one line, read from the
 * right: a row the PDF cut in two (a placeholder, a number, a change of font) must not become two
 * paragraphs stacked on each other.
 */
export function mergedRtlPieces(lines: readonly DocxSourceLine[]): DocxSourceLine[] {
  return rowsOf(lines).flatMap(row => {
    const out: DocxSourceLine[] = [];
    for (const piece of [...row].reverse()) {
      const last = out.at(-1);
      const gap = last ? last.x - (piece.x + piece.width) : 0;
      if (last && last.dir === 'rtl' && piece.dir === 'rtl' && gap >= -PIECE_GAP && gap <= piece.size * PIECE_GAP) {
        const space: DocxRun = { text: ' ', x: last.x, width: 0, size: last.size };
        const joined: MeasuredLine = {
          ...last,
          setWidth: undefined,
          setLead: undefined,
          text: `${last.text} ${piece.text}`,
          x: piece.x,
          width: last.x + last.width - piece.x,
          height: Math.max(last.height, piece.height),
          runs: [...asRuns(last), space, ...asRuns(piece)],
        };
        out[out.length - 1] = joined;
      } else out.push(piece);
    }
    return out.reverse();
  });
}

/** Two pieces of one row as a single line, a tab between them. */
export function joinedOnRow(left: DocxSourceLine, right: DocxSourceLine): DocxSourceLine {
  const tab: DocxRun = { text: '	', x: left.x + left.width, width: 0, size: left.size };
  return {
    ...left,
    text: `${left.text}	${right.text}`,
    width: right.x + right.width - left.x,
    height: Math.max(left.height, right.height),
    runs: [...asRuns(left), tab, ...asRuns(right)],
  };
}
