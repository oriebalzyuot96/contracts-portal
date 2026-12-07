import { ARABIC_LETTER, CLOSER_OF, LATIN_LETTER, LEADING_BRACKETS, LEFT_TO_RIGHT_TEXT, TRAILING_BRACKETS, WORD_CHARACTER } from '../constants/ocr-reading-order.constants';
import { OcrDirection } from '../enums/ocr-direction.enum';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrWord } from '../models/ocr-word.model';
import { mirrorBrackets } from './ocr-arabic-text.util';

const leftToRight = (word: OcrWord): boolean => LEFT_TO_RIGHT_TEXT.test(word.text) && !ARABIC_LETTER.test(word.text);
const latin = (word: OcrWord): boolean => LATIN_LETTER.test(word.text) && !ARABIC_LETTER.test(word.text);
const digitOnly = (word: OcrWord): boolean => /^[\d\u0660-\u0669\u06f0-\u06f9]+$/.test(word.text);
const punctuationOnly = (word: OcrWord): boolean => !WORD_CHARACTER.test(word.text);

/** The closing brackets still owed after reading the text through: its unmatched openers, innermost first. O(length). */
function unclosed(text: string): string[] {
  const open: string[] = [];
  for (const char of text) {
    if (CLOSER_OF[char]) open.push(CLOSER_OF[char]);
    else if (open[open.length - 1] === char) open.pop();
  }
  return open.reverse();
}

/**
 * Brackets at the outer edges of a left-to-right run inside right-to-left text belong to the
 * right-to-left text around them: they print mirrored and on the far side of the run. `B)` prints as
 * `(B`, read off the page in that order. They are put back on their own side, mirrored. A bracket
 * pair around the whole run (`(see Annex A)`) comes out as it was. Words are given in page order.
 */
function edgeBracketsBack(run: OcrWord[]): OcrWord[] {
  const owed = unclosed(run.map(word => word.text).join(' '));
  const stray = /[)]}]/.test(run.map(word => word.text).join(' ').replace(/[([{][^)]}]*[)]}]/g, ''));
  if (!owed.length && !stray) return run;
  const first = run[0];
  const last = run[run.length - 1];
  const lead = first.text.match(LEADING_BRACKETS)?.[0] ?? '';
  const trail = last.text.match(TRAILING_BRACKETS)?.[0] ?? '';
  if (!lead && !trail) return run;
  if (run.length === 1) {
    const core = first.text.slice(lead.length, first.text.length - trail.length);
    if (!core) return run;
    return [{ ...first, text: mirrorBrackets(trail) + core + mirrorBrackets(lead) }];
  }
  const opened = { ...first, text: mirrorBrackets(trail) + first.text.slice(lead.length) };
  const closed = { ...last, text: last.text.slice(0, last.text.length - trail.length) + mirrorBrackets(lead) };
  if (!opened.text || !closed.text) return run;
  return [opened, ...run.slice(1, -1), closed];
}

/**
 * Puts the words of a right-to-left line in reading order from their places on the page: from right
 * to left, except that a run of Latin words (with punctuation between them) keeps its own left-to-right
 * order, as do the numbers inside that phrase (`Total amount 12500 SAR`, `sum(2, 3)`); any other number stands alone,
 * since a space between two numbers takes the line's direction. Each run has the brackets at its
 * edges put back on their side, and a bracket the reader left open at the end of a run is closed.
 * A left-to-right line comes back as it is.
 * O(n log n).
 */
export function inReadingOrder(line: OcrLine): OcrLine {
  if (line.direction !== OcrDirection.RightToLeft || line.words.length < 1) return restoreBidiSandwich(latinLed(line));
  const page = line.words.slice().sort((a, b) => a.box.x - b.box.x);
  const groups: OcrWord[][] = [];
  for (let index = 0; index < page.length; ) {
    if (!leftToRight(page[index])) {
      groups.push([page[index++]]);
      continue;
    }
    let end = index;
    let text = latin(page[index]) ? page[index].text : '';
    for (let probe = index + 1; latin(page[index]) && probe < page.length; probe++) {
      const next = page[probe];
      if (latin(next) || (unclosed(text).length > 0 && leftToRight(next)) || (text.length > 0 && digitOnly(next))) {
        end = probe;
        text += ' ' + next.text;
        continue;
      }
      if (!punctuationOnly(next)) break;
      let look = probe + 1;
      while (look < page.length && punctuationOnly(page[look])) look++;
      const more = look < page.length && (latin(page[look]) || digitOnly(page[look]));
      if (more || text.length === 0) continue;
      end = probe;
      text += ' ' + next.text;
    }
    const run = edgeBracketsBack(page.slice(index, end + 1));
    const owed = unclosed(run.map(word => word.text).join(' '));
    if (owed.length) {
      const last = run[run.length - 1];
      run[run.length - 1] = { ...last, text: last.text + owed.join('') };
    }
    groups.push(run);
    index = end + 1;
  }
  const words = groups.reverse().flat();
  return restoreBidiSandwich({ ...line, words, text: words.map(word => word.text).join(' ') });
}

/** A left-to-right line is read in the order its words sit on the page when the leftmost word is Latin. */
function latinLed(line: OcrLine): OcrLine {
  if (line.direction !== OcrDirection.LeftToRight || line.words.length < 2) return line;
  const placed = line.words.slice().sort((a, b) => a.box.x - b.box.x);
  if (placed.every((word, index) => word === line.words[index])) return line;
  const first = placed[0].text;
  if (!LATIN_LETTER.test(first) || ARABIC_LETTER.test(first)) return line;
  return { ...line, words: placed, text: placed.map(word => word.text).join(' ') };
}

const ARABIC_RUN = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;
const LATIN_RUN = /[A-Za-z0-9]/;

/**
 * A Latin phrase with Arabic on both sides, emitted left to right. The Arabic word touching the
 * phrase is read first on the left, then the rest of that side in the order it was written.
 */
export function restoreBidiSandwich(line: OcrLine): OcrLine {
  const words = line.words;
  if (words.length < 3) return line;
  if (words[0].box.x >= words[words.length - 1].box.x) return line;
  const latin = (text: string) => LATIN_RUN.test(text) && !ARABIC_RUN.test(text);
  const arabic = (text: string) => ARABIC_RUN.test(text);
  let start = words.findIndex(word => latin(word.text));
  if (start <= 0) return line;
  let end = start;
  while (end + 1 < words.length && (latin(words[end + 1].text) || !arabic(words[end + 1].text))) end++;
  if (end >= words.length - 1 || !arabic(words[end + 1].text)) return line;
  if (!arabic(words[start - 1].text)) return line;
  const left = words.slice(0, start);
  const phrase = words.slice(start, end + 1);
  const right = words.slice(end + 1);
  const ordered = [...right.slice().reverse(), ...phrase, left[left.length - 1], ...left.slice(0, -1)];
  return { ...line, direction: OcrDirection.RightToLeft, words: ordered, text: ordered.map(word => word.text).join(' ') };
}
