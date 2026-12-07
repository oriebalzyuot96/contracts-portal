import { OcrDirection } from '../enums/ocr-direction.enum';
import { OcrBox } from '../models/ocr-box.model';
import { OcrLine } from '../models/ocr-line.model';
import { OcrWord } from '../models/ocr-word.model';
import { OcrDecodedChar } from '../models/ocr-decoded-char.model';
import { directionOf, logicalOrder } from './ocr-script.util';
import { inReadingOrder } from './ocr-reading-order.util';
import { mirrorBrackets } from './ocr-arabic-text.util';
import { fixDigitLookalikes } from './ocr-digit-lookalikes.util';
import { fixLatinCase } from './ocr-latin-case.util';
import { sanitizeOcrText } from './ocr-text-sanitize.util';

/** A right-to-left word read off the page shows its brackets mirrored: swap them back. */
function shown(text: string, direction: OcrDirection): string {
  return direction === OcrDirection.RightToLeft ? mirrorBrackets(text) : text;
}

function weakest(chars: readonly OcrDecodedChar[]): number {
  let value = 1;
  for (const char of chars) {
    value = Math.min(value, char.confidence);
  }
  return value;
}

/**
 * Builds a line (text in reading order, words with page boxes) from characters decoded left to
 * right across the line. `box` is where the line sits on the page; word boxes are cut from it by
 * the character positions the network reported.
 */
export function buildLine(decoded: readonly OcrDecodedChar[], box: OcrBox): OcrLine | null {
  const spaced = decoded.filter((char, index) => char.char !== ' ' || (index > 0 && index < decoded.length - 1));
  if (!spaced.some((char) => char.char !== ' ')) {
    return null;
  }
  const direction = directionOf(spaced.map((char) => char.char));

  const groups: OcrDecodedChar[][] = [[]];
  for (const char of spaced) {
    if (char.char === ' ') {
      groups.push([]);
    } else {
      groups[groups.length - 1].push(char);
    }
  }
  const wordsOnPage: OcrWord[] = groups
    .filter((group) => group.length > 0)
    .map((group) => {
      const from = group[0].from;
      const to = group[group.length - 1].to;
      const order = logicalOrder(
        group.map((char) => char.char),
        directionOf(group.map((char) => char.char))
      );
      return {
        text: shown(fixDigitLookalikes(fixLatinCase(sanitizeOcrText(order.map((index) => group[index].char).join('')))), directionOf(group.map((char) => char.char))),
        box: { x: box.x + from * box.width, y: box.y, width: Math.max(1, (to - from) * box.width), height: box.height },
        confidence: weakest(group),
        direction: directionOf(group.map((char) => char.char)),
      };
    });

  const draft: OcrLine = {
    text: wordsOnPage.map((word) => word.text).join(' '),
    box,
    confidence: weakest(spaced),
    direction,
    words: wordsOnPage,
  };
  return direction === OcrDirection.RightToLeft ? inReadingOrder(draft) : draft;
}
