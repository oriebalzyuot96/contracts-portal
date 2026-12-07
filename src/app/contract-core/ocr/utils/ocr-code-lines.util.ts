import { CODE_BLOCK_GAP, CODE_DECLARATION, CODE_LINE_END, CODE_NAME_LETTER, CODE_MIN_PLAIN_SHARE, CODE_STRONG, CODE_WEAK, DOUBLE_BAR_LOOKALIKES } from '../constants/ocr-code-lines.constants';
import { OcrDirection } from '../enums/ocr-direction.enum';
import { fixComplexityNotation } from './ocr-text-rules.util';
import type { OcrLine } from '../models/ocr-line.model';

const PLAIN = /[A-Za-z0-9\s{}[\]()<>=_;:,.'"`|&!?+\-*/%#@$\^~]/;

/** True for a left-to-right line that reads as program text: a statement end, a call, a tag, a keyword with its mark. O(length). */
export function looksLikeCode(line: OcrLine): boolean {
  if (line.direction !== OcrDirection.LeftToRight) return false;
  const text = line.text.trim();
  if (!text) return false;
  let plain = 0;
  for (const char of text) if (PLAIN.test(char)) plain++;
  if (plain < text.length * CODE_MIN_PLAIN_SHARE) return false;
  if (CODE_LINE_END.test(text) || CODE_STRONG.test(text)) return true;
  return (text.match(CODE_WEAK)?.length ?? 0) >= 3;
}

const fixBars = (text: string): string => text.replace(DOUBLE_BAR_LOOKALIKES, '$1||');
const fixNames = (text: string): string => text.replace(CODE_DECLARATION, (_, word: string, space: string, digit: string, rest: string) => word + space + (CODE_NAME_LETTER[digit] ?? digit) + rest);
const fixCode = (text: string): string => fixNames(fixBars(text));

const DECLARES = /^(let|const|var|function|class|def|int|float|double|string|bool)$/;

function fixWords(words: OcrLine['words']): OcrLine['words'] {
  return words.map((word, index) => {
    const named = index > 0 && DECLARES.test(words[index - 1].text) && /^[0-9]/.test(word.text);
    const text = fixBars(word.text);
    return { ...word, text: named ? (CODE_NAME_LETTER[text[0]] ?? text[0]) + text.slice(1) : text };
  });
}

/**
 * Puts right a double bar read as a bar and a letter or digit ("|l", "1|") inside a line of code. O(length).
 */
export function fixCodeSymbols(line: OcrLine): OcrLine {
  return fixComplexityNotation({ ...line, text: fixCode(line.text), words: fixWords(line.words) });
}

/**
 * Marks the lines of code in a page, in reading order: each is fixed for its symbols, and a block of
 * code lines that follow each other closely gets its indentation back as leading spaces, counted
 * from the block's left edge in the width of one character (the median over the block, since code
 * is set in equal-width letters). Other lines come back as they are. O(lines).
 */
export function markCodeLines(lines: readonly OcrLine[]): OcrLine[] {
  const result = lines.slice();
  let start = 0;
  while (start < lines.length) {
    if (!looksLikeCode(lines[start])) {
      start++;
      continue;
    }
    let end = start + 1;
    while (end < lines.length && looksLikeCode(lines[end]) && lines[end].box.y - (lines[end - 1].box.y + lines[end - 1].box.height) <= lines[end].box.height * CODE_BLOCK_GAP) end++;
    const block = lines.slice(start, end);
    const left = Math.min(...block.map(line => line.box.x));
    const widths = block
      .filter(line => line.text.length >= 8)
      .map(line => line.box.width / line.text.length)
      .sort((a, b) => a - b);
    const char = widths[Math.floor(widths.length / 2)] ?? 0;
    block.forEach((line, offset) => {
      const fixed = fixCodeSymbols(line);
      const indent = char > 0 ? Math.round((line.box.x - left) / char) : 0;
      result[start + offset] = indent > 0 ? { ...fixed, text: ' '.repeat(indent) + fixed.text, code: true } : { ...fixed, code: true };
    });
    start = end;
  }
  return result;
}
