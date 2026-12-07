import type { PageTextItem } from '../pdf-editor/models/text-edit-page-text-item.model';

const PRESENTATION_FORM = /[ﭐ-﷿ﹰ-﻿]/;
const ARABIC_LETTERS = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/g;
const ARABIC_AND_MARKS = /^[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿\s"'“”‘’«»,.:;!?()-]+$/;
const LATIN_WORD = /[A-Za-z]{2}/;
const LATIN_LETTERS = /[A-Za-z]/g;
/** Arabic letters, with the spaces and punctuation between them, from the first letter to the last. */
const ARABIC_STRETCH =
  /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿](?:[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿\s"'“”‘’«»,.:;!?()-]*[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿])?/g;

const SAME_ROW = 1;
/** How far apart, in font sizes, two letters of one stretch may sit, and from where a space lies between them. */
const MAX_GAP = 1.5;
const SPACE_GAP = 0.25;

/** A row with more Latin letters than Arabic ones is an English line; an Arabic line with an English word in it reads right to left as it is. */
const readsLeftToRight = (texts: readonly string[]): boolean => {
  const count = (pattern: RegExp): number => texts.reduce((sum, text) => sum + (text.match(pattern) ?? []).length, 0);
  return count(LATIN_LETTERS) > count(ARABIC_LETTERS);
};

const oneLetter = (item: PageTextItem): boolean =>
  ARABIC_AND_MARKS.test(item.text) && (item.text.match(ARABIC_LETTERS) ?? []).length === 1;

/**
 * The items with Arabic drawn letter by letter inside a left-to-right line put back in reading
 * order. Some producers place each Arabic letter of a word in an English sentence as its own glyph;
 * read from left to right as the rest of the line is, a word such as "التوقيع" would reach Word
 * spelled backwards. The letters of such a stretch become one item, spelled from its right end.
 */
export function withVisualArabicInOrder(items: readonly PageTextItem[]): PageTextItem[] {
  if (!items.some(item => PRESENTATION_FORM.test(item.text))) return [...items];
  const order = items.map((_, at) => at).sort((a, b) => items[a].y - items[b].y || items[a].x - items[b].x);
  const merged = new Map<number, PageTextItem>();
  const dropped = new Set<number>();
  let row: number[] = [];
  const closeRow = (): void => {
    if (row.some(at => LATIN_WORD.test(items[at].text)) && readsLeftToRight(row.map(at => items[at].text))) {
      const across = [...row].sort((a, b) => items[a].x - items[b].x);
      let stretch: number[] = [];
      const closeStretch = (): void => {
        if (stretch.length > 1 && stretch.some(at => PRESENTATION_FORM.test(items[at].text))) {
          const first = items[stretch[0]];
          const last = items[stretch[stretch.length - 1]];
          let text = '';
          stretch.forEach((at, i) => {
            const before = i > 0 ? items[stretch[i - 1]] : null;
            if (before && items[at].x - (before.x + before.width) > items[at].size * SPACE_GAP) text += ' ';
            text += items[at].text;
          });
          merged.set(stretch[0], {
            ...first,
            text: text.replace(ARABIC_STRETCH, part => [...part].reverse().join('')),
            width: last.x + last.width - first.x,
            dir: 'ltr',
          });
          stretch.slice(1).forEach(at => dropped.add(at));
        }
        stretch = [];
      };
      for (const at of across) {
        const before = stretch.length ? items[stretch[stretch.length - 1]] : null;
        if (!oneLetter(items[at]) || (before && items[at].x - (before.x + before.width) > items[at].size * MAX_GAP)) closeStretch();
        if (oneLetter(items[at])) stretch.push(at);
      }
      closeStretch();
    }
    row = [];
  };
  for (const at of order) {
    if (row.length && Math.abs(items[at].y - items[row[0]].y) > SAME_ROW) closeRow();
    row.push(at);
  }
  closeRow();
  if (!merged.size) return [...items];
  return items.flatMap((item, at) => (dropped.has(at) ? [] : [merged.get(at) ?? item]));
}
