/**
 * Link and widget annotations of a page, and accessible names for form fields: the text right
 * beside the widget (to its right for Arabic labels, to its left for Latin ones) or just above it,
 * else the field's own name.
 */
import { PdfArray, PdfDict, PdfHexString, PdfRef, PdfString } from '../../objects';
import type { Rect } from '../../page';
import type { PageScan } from '../../types/accessibility-autotag.types';
import type { LineSegment } from '../../types/accessibility-analysis.types';
import { toView } from './page-scan';
import { lineSegments } from './tables';
import type { PageAnnotation } from '../../models/accessibility-page-annotation.model';

const MAX_ANNOTATIONS = 2000;
const MAX_LABEL_GAP = 200;
const MAX_LABEL_ABOVE = 20;
const MAX_LABEL = 120;
const MAX_PARENTS = 32;
const RTL = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
function rectOf(dict: PdfDict): Rect | null {
  const values = dict.lookupMaybe('Rect', PdfArray)?.asNumbers();
  if (!values || values.length < 4 || !values.every(Number.isFinite)) return null;
  const [x1, y1, x2, y2] = values;
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

/** The page's link and widget annotations that are indirect objects (an OBJR needs a reference). */
export function pageAnnotations(scan: PageScan): PageAnnotation[] {
  const annots = scan.page.node.lookupMaybe('Annots', PdfArray);
  const out: PageAnnotation[] = [];
  if (!annots) return out;
  for (const item of annots.asArray().slice(0, MAX_ANNOTATIONS)) {
    if (!(item instanceof PdfRef)) continue;
    const dict = scan.page.context.lookupMaybe(item, PdfDict);
    const subtype = dict?.name('Subtype');
    if (!dict || (subtype !== 'Link' && subtype !== 'Widget')) continue;
    const rect = rectOf(dict);
    if (rect) out.push({ ref: item, dict, rect, link: subtype === 'Link' });
  }
  return out;
}

const textOf = (value: unknown) =>
  value instanceof PdfString || value instanceof PdfHexString ? value.decodeText() : undefined;

/** The field a widget belongs to: itself when it carries the field name, else the nearest parent that does. */
export function fieldOf(widget: PdfDict): PdfDict {
  let node: PdfDict | undefined = widget;
  for (let depth = 0; node && depth < MAX_PARENTS; depth++) {
    if (node.has('T')) return node;
    node = node.lookupMaybe('Parent', PdfDict);
  }
  return widget;
}

/** The field's full name (partial names joined with dots). */
export function fullName(field: PdfDict): string {
  const parts: string[] = [];
  let node: PdfDict | undefined = field;
  for (let depth = 0; node && depth < MAX_PARENTS; depth++) {
    const part = textOf(node.lookup('T'));
    if (part) parts.unshift(part);
    node = node.lookupMaybe('Parent', PdfDict);
  }
  return parts.join('.');
}

export const accessibleName = (field: PdfDict) => textOf(field.lookup('TU'))?.trim() || undefined;

const clean = (text: string) =>
  text
    .replace(/[\s:：_.…]+$/u, '')
    .replace(/^[\s_]+/, '')
    .slice(0, MAX_LABEL)
    .trim();

const segmentText = (segment: LineSegment) =>
  segment.words
    .slice()
    .sort((a, b) => a.index - b.index)
    .map(w => w.word.text)
    .join(' ');

/** The text labelling a widget, among the page lines given (by index). */
export function fieldLabel(scan: PageScan, rect: Rect, lines: Iterable<number>): string | null {
  const widget = toView(scan, rect);
  let best: { text: string; score: number } | null = null;
  for (const line of lines) {
    const box = toView(scan, scan.lines[line].bbox);
    const overlap =
      Math.min(box.y + box.height, widget.y + widget.height) - Math.max(box.y, widget.y);
    const sameRow = overlap >= 0.5 * Math.min(box.height, widget.height);
    for (const segment of lineSegments(scan, line)) {
      const text = clean(segmentText(segment));
      if (!text) continue;
      const rtl = RTL.test(text);
      let score = Infinity;
      if (sameRow) {
        const before = widget.x - segment.x1;
        const after = segment.x0 - (widget.x + widget.width);
        if (!rtl && before >= -2 && before <= MAX_LABEL_GAP) score = before;
        else if (rtl && after >= -2 && after <= MAX_LABEL_GAP) score = after;
        else if (before >= -2 && before <= MAX_LABEL_GAP / 4) score = before + MAX_LABEL_GAP;
        else if (after >= -2 && after <= MAX_LABEL_GAP / 4) score = after + MAX_LABEL_GAP;
      } else {
        const above = widget.y - (box.y + box.height);
        const horizontal =
          Math.min(segment.x1, widget.x + widget.width) - Math.max(segment.x0, widget.x) > 0;
        if (above >= -2 && above <= MAX_LABEL_ABOVE && horizontal)
          score = 2 * MAX_LABEL_GAP + above;
      }
      if (score < (best?.score ?? Infinity)) best = { text, score };
    }
  }
  return best?.text ?? null;
}
