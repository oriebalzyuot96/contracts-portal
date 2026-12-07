import { OcrDirection } from '../enums/ocr-direction.enum';

export function isRightToLeftChar(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (
    (code >= 0x0590 && code <= 0x08ff && !(code >= 0x0660 && code <= 0x0669) && !(code >= 0x06f0 && code <= 0x06f9)) ||
    (code >= 0xfb1d && code <= 0xfdff) ||
    (code >= 0xfe70 && code <= 0xfeff)
  );
}

function isLeftToRightChar(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x41 && code <= 0x5a) ||
    (code >= 0x61 && code <= 0x7a) ||
    (code >= 0xc0 && code <= 0x24f) ||
    (code >= 0x0660 && code <= 0x0669) ||
    (code >= 0x06f0 && code <= 0x06f9)
  );
}

/** Digits of any system say nothing about the direction of a line. */
function isDigit(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (code >= 0x30 && code <= 0x39) || (code >= 0x0660 && code <= 0x0669) || (code >= 0x06f0 && code <= 0x06f9);
}

export function directionOf(chars: readonly string[]): OcrDirection {
  let rightToLeft = 0;
  let leftToRight = 0;
  for (const char of chars) {
    if (isRightToLeftChar(char)) {
      rightToLeft++;
    } else if (isLeftToRightChar(char) && !isDigit(char)) {
      leftToRight++;
    }
  }
  return rightToLeft > leftToRight ? OcrDirection.RightToLeft : OcrDirection.LeftToRight;
}

/**
 * Converts positions read left to right on the page into reading order. For a right-to-left line
 * the whole sequence is reversed and every left-to-right run (Latin words, numbers, and the
 * punctuation between them) is put back in its own order. Returns indexes into the input. O(n).
 */
export function logicalOrder(chars: readonly string[], direction: OcrDirection): number[] {
  const order = chars.map((_, index) => index);
  if (direction === OcrDirection.LeftToRight) {
    return reverseRuns(chars, order, isRightToLeftChar);
  }
  order.reverse();
  return reverseRuns(chars, order, isLeftToRightChar);
}

/** Reverses each maximal run of `inRun` characters; neutral characters inside a run travel with it. */
function reverseRuns(chars: readonly string[], order: number[], inRun: (char: string) => boolean): number[] {
  let index = 0;
  while (index < order.length) {
    if (!inRun(chars[order[index]])) {
      index++;
      continue;
    }
    let end = index;
    for (let probe = index; probe < order.length; probe++) {
      const char = chars[order[probe]];
      if (inRun(char)) {
        end = probe;
      } else if (isRightToLeftChar(char) || isLeftToRightChar(char)) {
        break;
      }
    }
    for (let left = index, right = end; left < right; left++, right--) {
      const swap = order[left];
      order[left] = order[right];
      order[right] = swap;
    }
    index = end + 1;
  }
  return order;
}
