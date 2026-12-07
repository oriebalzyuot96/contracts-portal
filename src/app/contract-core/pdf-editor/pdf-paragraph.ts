import type { TextBox } from './models/text-edit-text-box.model';
import { replaceRange, runsOf, sliceRuns } from './pdf-text-runs';
import type { ParagraphText } from './models/paragraph-text.model';
/**
 * A box's lines joined into paragraphs: each single line break becomes one space (none when a space
 * is already there), blank lines between paragraphs stay. `null` when there is nothing to join.
 */
export function mergeLines(box: Pick<TextBox, 'text' | 'runs'>): ParagraphText | null {
  const breaks: { start: number; end: number; inserted: string }[] = [];
  const text = box.text;
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '\n') continue;
    let end = i + 1;
    while (end < text.length && text[end] === '\n') end++;
    if (end - i === 1 && i > 0 && end < text.length) {
      const spaced = /\s/.test(text[i - 1]) || /\s/.test(text[end]);
      breaks.push({ start: i, end, inserted: spaced ? '' : ' ' });
    }
    i = end - 1;
  }
  if (!breaks.length) return null;
  let runs = runsOf(box);
  let merged = text;
  for (const { start, end, inserted } of [...breaks].reverse()) {
    runs = replaceRange(runs, start, end, inserted);
    merged = merged.slice(0, start) + inserted + merged.slice(end);
  }
  return { text: merged, runs };
}

/**
 * The two halves of a box cut at `offset`, the space around the cut dropped. `null` when either half
 * would be empty.
 */
export function splitParagraph(
  box: Pick<TextBox, 'text' | 'runs'>,
  offset: number
): { first: ParagraphText; second: ParagraphText } | null {
  const text = box.text;
  let end = Math.min(Math.max(0, offset), text.length);
  while (end > 0 && /\s/.test(text[end - 1])) end--;
  let start = Math.min(Math.max(0, offset), text.length);
  while (start < text.length && /\s/.test(text[start])) start++;
  if (end === 0 || start >= text.length) return null;
  const runs = runsOf(box);
  return {
    first: { text: text.slice(0, end), runs: sliceRuns(runs, 0, end) },
    second: { text: text.slice(start), runs: sliceRuns(runs, start, text.length) },
  };
}
