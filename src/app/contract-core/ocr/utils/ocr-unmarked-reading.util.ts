import { MARKS_REPLACE_MARGIN } from '../constants/ocr-arabic-marks.constants';
import { TASHKEEL } from '../constants/ocr-arabic-text.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrLine } from '../models/ocr-line.model';
import { READING_LONGER_MARGIN, READING_LOSS_CHARS, READING_LOSS_SHARE } from '../constants/ocr-reading-choice.constants';

const baseLetters = (line: OcrLine): number => line.text.replace(TASHKEEL, '').replace(/\s+/g, '').length;

/**
 * Puts a line read from a cut-out copy back where it sits on the page: its words move by the offset
 * of the copy and the line takes the box it was found in. O(words).
 */
export function lineAt(line: OcrLine, dx: number, dy: number, box: OcrBox): OcrLine {
  return {
    ...line,
    box,
    words: line.words.map(word => ({ ...word, box: { ...word.box, x: word.box.x + dx, y: word.box.y + dy } })),
  };
}

/**
 * Chooses between a line read as it is and the same line read with its diacritics taken out. The
 * second replaces the first when it holds clearly more letters and is not much less sure (the first
 * reading dropped letters around the marks), or when it is clearly surer and did not lose letters.
 * Diacritics are not counted, since the second reading has none. O(text).
 */
export function betterUnmarkedReading(marked: OcrLine | null, unmarked: OcrLine | null): OcrLine | null {
  if (!unmarked) return marked;
  if (!marked) return unmarked;
  const have = baseLetters(marked);
  const room = Math.max(READING_LOSS_CHARS, Math.ceil(have * READING_LOSS_SHARE));
  const got = baseLetters(unmarked);
  if (got < have - room) return marked;
  const sameLetters = got >= have && got <= have + room;
  if (sameLetters && unmarked.text !== marked.text && unmarked.confidence + 0.08 >= marked.confidence) return unmarked;
  const gained = got > have + Math.max(READING_LOSS_CHARS, Math.ceil(got * READING_LOSS_SHARE));
  if (gained && unmarked.confidence >= marked.confidence - READING_LONGER_MARGIN) return unmarked;
  return unmarked.confidence >= marked.confidence + MARKS_REPLACE_MARGIN ? unmarked : marked;
}
