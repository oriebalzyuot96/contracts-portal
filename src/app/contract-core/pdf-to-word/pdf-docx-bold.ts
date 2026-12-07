import type { DocxSourceLine } from './pdf-docx.types';

/**
 * Marks the lines set mostly in bold type: a line is bold when bold runs cover most of its width on
 * its row. The runs come from the PDF's fonts; a line with no run over it stays as it was.
 */
export function markBoldLines<T extends DocxSourceLine>(
  lines: readonly T[],
  boldRuns: readonly { x: number; y: number; width: number; height: number }[]
): (T & { bold: boolean })[] {
  return lines.map(line => {
    if (!boldRuns.length || line.width <= 0) return { ...line, bold: !!line.bold };
    const centre = line.y + line.height / 2;
    let covered = 0;
    for (const run of boldRuns) {
      if (centre < run.y || centre > run.y + run.height) continue;
      covered += Math.max(0, Math.min(line.x + line.width, run.x + run.width) - Math.max(line.x, run.x));
    }
    return { ...line, bold: !!line.bold || covered >= line.width * 0.6 };
  });
}
