import type { DocxParagraphRun, DocxRun, DocxSourceLine } from './pdf-docx.types';

export function runsOfLine(line: DocxSourceLine): DocxParagraphRun[] {
  const pieces: readonly (DocxRun | DocxSourceLine)[] = line.runs?.length ? line.runs : [line];
  return pieces.map(piece => ({
    text: piece === line ? line.text.trim() : piece.text,
    size: piece.size,
    bold: piece.bold ?? line.bold,
    italic: piece.italic ?? line.italic,
    underline: piece.underline ?? line.underline,
    color: piece.color ?? line.color,
    font: piece.font ?? line.font,
    fontClass: piece.fontClass ?? line.fontClass,
    shade: piece.shade ?? line.shade,
    letterFit: piece.letterFit ?? line.letterFit,
    footnoteId: piece === line ? undefined : (piece as DocxRun).footnoteId,
  }));
}

const sameLook = (a: DocxParagraphRun, b: DocxParagraphRun): boolean =>
  !!a.bold === !!b.bold &&
  !!a.italic === !!b.italic &&
  !!a.underline === !!b.underline &&
  (a.color ?? null) === (b.color ?? null) &&
  (a.font ?? '') === (b.font ?? '') &&
  (a.fontClass ?? '') === (b.fontClass ?? '') &&
  (a.shade ?? '') === (b.shade ?? '') &&
  (a.letterFit ?? 0) === (b.letterFit ?? 0) &&
  Math.abs(a.size - b.size) < 0.25;

/** Joins runs of the same look, so the text is written in as few runs as it needs. */
export function mergeRuns(runs: readonly DocxParagraphRun[]): DocxParagraphRun[] {
  const out: DocxParagraphRun[] = [];
  for (const run of runs) {
    if (!run.text && run.footnoteId === undefined && !run.footnoteMark) continue;
    const last = out.at(-1);
    if (last && sameLook(last, run) && !run.footnoteId && !run.footnoteMark && !last.footnoteId && !last.footnoteMark) out[out.length - 1] = { ...last, text: last.text + run.text };
    else out.push(run);
  }
  return out;
}

/** The runs with the white space at both ends of the paragraph cut off. */
export function trimRuns(runs: DocxParagraphRun[]): DocxParagraphRun[] {
  if (!runs.length) return runs;
  const copy = [...runs];
  copy[0] = { ...copy[0], text: copy[0].text.trimStart() };
  const last = copy.length - 1;
  copy[last] = { ...copy[last], text: copy[last].text.trimEnd() };
  return copy.filter(run => run.text || run.footnoteId !== undefined || run.footnoteMark);
}

/** Writes the tab a list marker is followed by in place of the space after it. */
export function tabAfterMarker(runs: readonly DocxParagraphRun[], markerLength: number): DocxParagraphRun[] {
  const chars: { ch: string; run: number }[] = [];
  runs.forEach((run, index) => {
    for (const ch of run.text) chars.push({ ch, run: index });
  });
  let end = markerLength;
  while (end < chars.length && /\s/.test(chars[end].ch)) end++;
  const owner = chars[Math.max(0, markerLength - 1)]?.run ?? 0;
  chars.splice(markerLength, end - markerLength, { ch: '\t', run: owner });
  const out: { run: number; text: string }[] = [];
  for (const { ch, run } of chars) {
    const last = out.at(-1);
    if (last && last.run === run) last.text += ch;
    else out.push({ run, text: ch });
  }
  return mergeRuns(out.map(({ run, text }) => ({ ...runs[run], text })));
}

export function asRuns(line: DocxSourceLine): DocxRun[] {
  return line.runs?.length
    ? [...line.runs]
    : [{ ...line, text: line.text, x: line.x, width: line.width, size: line.size, runs: undefined } as DocxRun];
}
