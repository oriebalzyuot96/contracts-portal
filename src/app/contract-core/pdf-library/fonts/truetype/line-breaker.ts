/**
 * Greedy line breaking at spaces for one font size. The direction of each paragraph (text between
 * hard line breaks) is chosen once from its first strong character, so every wrapped line of an
 * Arabic paragraph is laid out right to left even when a line starts with Latin or digits. A word
 * wider than the line is cut between characters, never between a letter and its marks.
 */
import { isCombiningMark } from './arabic';
import { TextDirection } from '../../enums/fonts-text-direction.enum';
import type { WrappedParagraph } from '../../types/fonts-truetype-font.types';

const HARD_BREAK = new RegExp('\r\n|\r|\n|\u2028|\u2029|\u0085');

/** `measure(line, direction)` is the line's width at the size being wrapped for. */
export function wrapParagraphs(
  text: string,
  maxWidth: number,
  direction: TextDirection,
  paragraphDirection: (paragraph: string) => TextDirection,
  measure: (line: string, direction: TextDirection) => number
): WrappedParagraph[] {
  return text.split(HARD_BREAK).map(paragraph => {
    const dir = direction === TextDirection.Auto ? paragraphDirection(paragraph) : direction;
    const fits = (line: string) => measure(line, dir) <= maxWidth;
    const lines: string[] = [];
    let line = '';
    for (const word of paragraph.split(/ +/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (fits(candidate)) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      if (fits(word)) {
        line = word;
        continue;
      }
      for (const cluster of clusters(word)) {
        if (line && !fits(line + cluster)) {
          lines.push(line);
          line = '';
        }
        line += cluster;
      }
    }
    if (line || !lines.length) lines.push(line);
    return { direction: dir, lines };
  });
}

/** A letter with the marks that follow it. */
function clusters(word: string): string[] {
  const out: string[] = [];
  for (const ch of word) {
    if (out.length && isCombiningMark(ch.codePointAt(0)!)) out[out.length - 1] += ch;
    else out.push(ch);
  }
  return out;
}
