import { READING_LONGER_MARGIN, READING_LOSS_CHARS, READING_LOSS_SHARE } from '../constants/ocr-reading-choice.constants';
import type { OcrLine } from '../models/ocr-line.model';

const lettersOf = (line: OcrLine): number => line.text.replace(/\s+/g, '').length;

/**
 * Chooses between two readings of one line. The reading with the higher weakest-character
 * confidence normally wins, but a reading that lost more than a few characters against the other
 * never replaces it (a shorter reading hides its doubtful tail, so its weakest character looks
 * better), and a clearly longer reading wins unless it is much less sure. O(1).
 */
export function betterReading(current: OcrLine, other: OcrLine | null): OcrLine {
  if (!other) return current;
  const have = lettersOf(current);
  const got = lettersOf(other);
  const room = Math.max(READING_LOSS_CHARS, Math.ceil(have * READING_LOSS_SHARE));
  if (got < have - room) return current;
  if (got > have + Math.max(READING_LOSS_CHARS, Math.ceil(got * READING_LOSS_SHARE)) && other.confidence >= current.confidence - READING_LONGER_MARGIN) return other;
  return other.confidence > current.confidence ? other : current;
}
