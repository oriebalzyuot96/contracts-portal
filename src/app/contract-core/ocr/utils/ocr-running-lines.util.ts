import { RUNNING_BAND, RUNNING_DRIFT, RUNNING_MIN_PAGES, RUNNING_MIN_SHARE } from '../constants/ocr-running-lines.constants';
import type { OcrPageResult } from '../models/ocr-page-result.model';
import type { OcrRunningLine } from '../models/ocr-running-line.model';

/** Page numbers differ on every page, so digits are folded before comparing. */
const normalise = (text: string): string => text.replace(/[0-9٠-٩۰-۹]+/g, '#').replace(/\s+/g, ' ').trim();

/**
 * Finds header and footer lines: text in the top or bottom band that repeats, at nearly the same
 * height, on at least three pages and half of them. One pass over the lines of the bands plus a
 * map lookup per line, so O(total lines).
 */
export function runningLines(pages: readonly OcrPageResult[]): OcrRunningLine[] {
  if (pages.length < RUNNING_MIN_PAGES) return [];
  const groups = new Map<string, { kind: 'header' | 'footer'; text: string; pages: number[]; lines: OcrRunningLine['lines'][number][]; y: number }[]>();
  pages.forEach((page, index) => {
    for (const line of page.lines) {
      const centre = (line.box.y + line.box.height / 2) / page.height;
      const kind = centre <= RUNNING_BAND ? 'header' : centre >= 1 - RUNNING_BAND ? 'footer' : null;
      const key = normalise(line.text);
      if (!kind || !key) continue;
      const bucket = groups.get(`${kind}|${key}`) ?? [];
      const group = bucket.find(item => Math.abs(item.y - centre) <= RUNNING_DRIFT);
      if (!group) bucket.push({ kind, text: line.text, pages: [index], lines: [line], y: centre });
      else if (group.pages[group.pages.length - 1] !== index) {
        group.pages.push(index);
        group.lines.push(line);
      }
      groups.set(`${kind}|${key}`, bucket);
    }
  });
  const need = Math.max(RUNNING_MIN_PAGES, Math.ceil(pages.length * RUNNING_MIN_SHARE));
  return [...groups.values()]
    .flat()
    .filter(group => group.pages.length >= need)
    .map(({ kind, text, pages: seen, lines }) => ({ kind, text, pages: seen, lines }));
}
