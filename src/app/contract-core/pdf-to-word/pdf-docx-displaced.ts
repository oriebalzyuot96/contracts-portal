import type { PageTextItem } from '../pdf-editor/models/text-edit-page-text-item.model';

const ARABIC_LETTER = /^[ء-يٱ-ۓ]$/;
/** Letters that never join the letter after them, so a gap follows them inside a word. */
const JOINS_NOTHING_AFTER = /^[اأإآٱدذرزوؤة]$/;
/** A letter raised or lowered by more than this share of its size is not on its neighbours' baseline. */
const MIN_SHIFT = 0.15;
const MAX_SHIFT = 0.6;
const SIZE_SLACK = 1;

const centre = (item: PageTextItem): number => item.y + item.height / 2;

/** Whether the item is one Arabic letter drawn above or below the run next to it. */
function displacedFrom(letter: PageTextItem, neighbour: PageTextItem | undefined): boolean {
  if (!neighbour || neighbour.dir !== 'rtl' || !ARABIC_LETTER.test(letter.text.trim())) return false;
  if (Math.abs(letter.size - neighbour.size) > SIZE_SLACK) return false;
  const shift = Math.abs(centre(letter) - centre(neighbour));
  return shift >= letter.size * MIN_SHIFT && shift <= letter.size * MAX_SHIFT;
}

/**
 * Right-to-left runs with their raised or lowered letters put back. Some producers draw a letter
 * ("ر" in "إلكتروني", "ي" in "في") as a glyph of its own, shifted off the baseline and without an
 * advance; pdf.js then reads it as a separate run a few points up or down, which lands it on a line
 * of its own or at the start of the next one. pdf.js lists a right-to-left line's runs from the
 * left, so the run after the letter in the list is read before it: the letter is appended to that
 * run. The gap pdf.js saw after a letter that joins nothing after it was the letter's own, not a
 * space, so the space it put at the start of the run read next is dropped.
 */
export function withDisplacedLetters(items: readonly PageTextItem[]): PageTextItem[] {
  const out = [...items];
  const gone = new Set<number>();
  for (let i = 0; i < out.length; i++) {
    const letter = out[i];
    const before = out[i + 1];
    if (letter.dir !== 'rtl' || !displacedFrom(letter, before)) continue;
    const text = letter.text.trim();
    out[i + 1] = { ...before, text: before.text.replace(/\s+$/, '') + text };
    gone.add(i);
    const after = out[i - 1];
    if (JOINS_NOTHING_AFTER.test(text) && after && !gone.has(i - 1) && after.dir === 'rtl' && Math.abs(centre(after) - centre(before)) < before.size * MIN_SHIFT)
      out[i - 1] = { ...after, text: after.text.replace(/^\s+/, '') };
  }
  return out.filter((_, index) => !gone.has(index));
}
