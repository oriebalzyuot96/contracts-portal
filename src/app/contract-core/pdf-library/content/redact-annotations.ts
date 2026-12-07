/**
 * Annotations under a redaction are removed with their popups. A removed widget takes its whole
 * field's value with it (`/V`, `/DV`, `/RV`), the field's other widgets lose their appearances
 * (which show the value), and the field leaves the AcroForm when it has no widget left.
 */
import type { PdfContext } from '../context';
import { PdfArray, PdfBool, PdfDict, PdfRef, type PdfObject } from '../objects';
import type { PdfPage } from '../page';
import type { Rect } from '../page';
import { normalizeRect, pointInRect, rectsIntersect } from './geometry';
import type { RedactionPlan } from './redact-plan';

const VALUE_KEYS = ['V', 'DV', 'RV'];

function sameObject(a: PdfObject | undefined, b: PdfObject | undefined): boolean {
  if (a === b) return true;
  return a instanceof PdfRef && b instanceof PdfRef && a.objectNumber === b.objectNumber;
}

/** The field a widget belongs to: itself when it carries the field entries, else its parent. */
function fieldOf(context: PdfContext, widget: PdfDict): PdfDict {
  if (widget.has('FT') || widget.has('T') || widget.has('V')) return widget;
  return context.lookupMaybe(widget.get('Parent'), PdfDict) ?? widget;
}

function clearField(
  context: PdfContext,
  plan: RedactionPlan,
  field: PdfDict,
  removed: readonly PdfObject[],
  form: PdfDict | undefined
): void {
  for (const key of VALUE_KEYS) if (field.has(key)) plan.delete(field, key);
  const kids = field.lookupMaybe('Kids', PdfArray);
  for (const kid of kids?.asArray() ?? []) {
    if (removed.some(r => sameObject(r, kid))) continue;
    const widget = context.lookupMaybe(kid, PdfDict);
    if (widget?.has('AP')) plan.delete(widget, 'AP');
  }
  if (form) plan.set(form, 'NeedAppearances', PdfBool.True);
}

function pruneFields(
  context: PdfContext,
  plan: RedactionPlan,
  form: PdfDict,
  removed: readonly PdfObject[]
): void {
  const isRemoved = (item: PdfObject) => removed.some(r => sameObject(r, item));
  const prune = (list: PdfArray, owner: PdfDict, key: string, depth: number): number => {
    if (depth > 32) return list.size();
    const keep: PdfObject[] = [];
    for (const item of list.asArray()) {
      if (isRemoved(item)) continue;
      const field = context.lookupMaybe(item, PdfDict);
      const kids = field?.lookupMaybe('Kids', PdfArray);
      if (field && kids && prune(kids, field, 'Kids', depth + 1) === 0) continue;
      keep.push(item);
    }
    if (keep.length !== list.size()) plan.set(owner, key, new PdfArray(context, keep));
    return keep.length;
  };
  const fields = form.lookupMaybe('Fields', PdfArray);
  if (fields) prune(fields, form, 'Fields', 0);
}

/** Removes the page's annotations that overlap a rectangle; returns how many went. */
export function removeAnnotations(
  page: PdfPage,
  rects: readonly Rect[],
  plan: RedactionPlan
): number {
  const context = page.context;
  const annots = context.lookupMaybe(page.node.get('Annots'), PdfArray);
  if (!annots) return 0;
  const removed: PdfObject[] = [];
  const widgets: PdfDict[] = [];
  for (const item of annots.asArray()) {
    const annot = context.lookupMaybe(item, PdfDict);
    const rect = annot?.lookupMaybe('Rect', PdfArray)?.asNumbers();
    if (!annot || !rect || rect.length !== 4 || !rect.every(Number.isFinite)) continue;
    const box = normalizeRect({
      x: rect[0],
      y: rect[1],
      width: rect[2] - rect[0],
      height: rect[3] - rect[1],
    });
    if (
      !rects.some(
        r => rectsIntersect(box, r) || (box.width === 0 && box.height === 0 && pointInRect(box, r))
      )
    )
      continue;
    removed.push(item);
    const popup = annot.get('Popup');
    if (popup) removed.push(popup);
    if (annot.name('Subtype') === 'Widget') widgets.push(annot);
  }
  if (!removed.length) return 0;
  const removedObjects = new Set<PdfObject>(removed);
  const removedRefs = new Set(removed.flatMap(r => (r instanceof PdfRef ? [r.objectNumber] : [])));
  const isRemoved = (item: PdfObject): boolean =>
    removedObjects.has(item) || (item instanceof PdfRef && removedRefs.has(item.objectNumber));
  plan.set(
    page.node,
    'Annots',
    new PdfArray(
      context,
      annots.asArray().filter(item => !isRemoved(item))
    )
  );
  const catalog = context.lookupMaybe(context.trailerInfo.Root, PdfDict);
  const form = catalog?.lookupMaybe('AcroForm', PdfDict);
  for (const widget of widgets) clearField(context, plan, fieldOf(context, widget), removed, form);
  if (form) pruneFields(context, plan, form, removed);
  return removed.length;
}
