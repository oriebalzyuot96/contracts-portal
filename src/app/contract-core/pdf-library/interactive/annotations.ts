/**
 * Annotations (ISO 32000-1 12.5): list them with typed information, remove them, and flatten
 * their appearances into the page. Builders live in annotation-markup.ts and annotation-shapes.ts.
 */
import type { PdfDocument } from '../document';
import { PdfArray, PdfBool, PdfDict, PdfRef, type PdfObject } from '../objects';
import type {
  AnnotationInfo,
  AnnotationPosition,
  FlattenAnnotationsOptions,
  FlattenAnnotationsResult,
  RemoveAnnotationOptions,
} from '../types/interactive-annotations.types';
import { resolveDestination } from './destinations';
import { AnnotationFlag } from '../enums/interactive-annotation-flag.enum';
import { AnnotationSubtype } from '../enums/interactive-annotation-subtype.enum';
import { currentAppearance, drawAppearanceIntoPage } from './flatten';
import { colorOf, dictDate, hasAnnotationFlag, isSafeUri, pageAnnots, pageIndexByObject, rectOf, removeFromArray, textOf } from './shared';
import { INTERACTIVE_LIMITS } from '../constants/interactive-2.constants';

const numbers = (dict: PdfDict, key: string) => dict.lookupMaybe(key, PdfArray)?.asNumbers();

/** Typed information about one annotation dictionary. */
export function describeAnnotation(
  doc: PdfDocument,
  dict: PdfDict,
  ref: PdfRef | undefined,
  pageIndex: number,
  index: number,
  pages: Map<number, number> = pageIndexByObject(doc)
): AnnotationInfo {
  const flags = dict.number('F') ?? 0;
  const info: AnnotationInfo = {
    pageIndex,
    index,
    ref,
    dict,
    subtype: dict.name('Subtype') ?? AnnotationSubtype.Unknown,
    rect: rectOf(dict.lookup('Rect')),
    flags,
    hasAppearance: currentAppearance(doc.context, dict) !== undefined,
    hasPopup: dict.has('Popup'),
    hasAdditionalActions: dict.has('AA'),
  };
  const set = <K extends keyof AnnotationInfo>(key: K, value: AnnotationInfo[K] | undefined) => {
    if (value !== undefined) info[key] = value;
  };
  set('contents', textOf(dict.lookup('Contents')));
  set('author', textOf(dict.lookup('T')));
  set('subject', textOf(dict.lookup('Subj')));
  set('name', textOf(dict.lookup('NM')));
  set('modified', dictDate(dict, 'M'));
  set('created', dictDate(dict, 'CreationDate'));
  set('color', colorOf(dict.lookup('C')));
  set('interiorColor', colorOf(dict.lookup('IC')));
  set('opacity', dict.number('CA'));
  set('icon', dict.name('Name'));
  set('open', dict.lookupMaybe('Open', PdfBool)?.value);
  const quads = numbers(dict, 'QuadPoints');
  if (quads?.length) info.quadPoints = quads;
  const line = numbers(dict, 'L');
  if (line?.length === 4) info.line = line;
  const vertices = numbers(dict, 'Vertices');
  if (vertices?.length) info.vertices = vertices;
  const endings = dict.lookupMaybe('LE', PdfArray);
  if (endings) info.lineEndings = endings.asArray().map(e => textOf(doc.context.lookup(e)) ?? '');
  const ink = dict.lookupMaybe('InkList', PdfArray);
  if (ink) {
    info.inkList = ink
      .asArray()
      .slice(0, 10_000)
      .map(path => doc.context.lookupMaybe(path, PdfArray)?.asNumbers() ?? []);
  }
  const action = dict.lookupMaybe('A', PdfDict);
  set('action', action?.name('S'));
  if (action?.name('S') === 'URI') {
    const uri = textOf(action.lookup('URI'));
    set('uri', uri);
    if (uri !== undefined && !isSafeUri(uri)) info.unsafeUri = true;
  } else if (action?.name('S') === 'GoTo') {
    set('destination', resolveDestination(doc, action.get('D'), pages));
  }
  if (dict.has('Dest')) set('destination', resolveDestination(doc, dict.get('Dest'), pages));
  return info;
}

/** The annotations of one page, or of every page. */
export function getAnnotations(doc: PdfDocument, pageIndex?: number): AnnotationInfo[] {
  const indices = pageIndex === undefined ? doc.getPageIndices() : [pageIndex];
  const pages = pageIndexByObject(doc);
  const out: AnnotationInfo[] = [];
  for (const index of indices) {
    const annots = pageAnnots(doc.getPage(index), false);
    if (!annots) continue;
    const limit = Math.min(annots.size(), INTERACTIVE_LIMITS.maxAnnotationsPerPage);
    for (let i = 0; i < limit; i++) {
      const item = annots.get(i);
      const dict = doc.context.lookupMaybe(item, PdfDict);
      if (dict)
        out.push(
          describeAnnotation(doc, dict, item instanceof PdfRef ? item : undefined, index, i, pages)
        );
    }
  }
  return out;
}

function popupRef(dict: PdfDict): PdfRef | undefined {
  const popup = dict.get('Popup');
  return popup instanceof PdfRef ? popup : undefined;
}

/**
 * Removes an annotation (and its pop-up) from its page. Widgets belong to form fields and are
 * refused unless `force` is set; remove the field through the form instead.
 */
export function removeAnnotation(
  doc: PdfDocument,
  annotation: AnnotationInfo | AnnotationPosition,
  options: RemoveAnnotationOptions = {}
): boolean {
  const annots = pageAnnots(doc.getPage(annotation.pageIndex), false);
  if (!annots) return false;
  let dict: PdfDict | undefined;
  let ref: PdfRef | undefined;
  if ('dict' in annotation) {
    dict = annotation.dict;
    ref = annotation.ref;
  } else {
    const item: PdfObject | undefined = annots.get(annotation.index);
    dict = doc.context.lookupMaybe(item, PdfDict);
    ref = item instanceof PdfRef ? item : undefined;
  }
  if (!dict) return false;
  if (dict.name('Subtype') === AnnotationSubtype.Widget && !options.force) {
    throw new Error('This annotation is a form field widget; remove the field through PdfForm');
  }
  const removed = removeFromArray(doc.context, annots, dict, ref);
  const popup = dict.lookupMaybe('Popup', PdfDict);
  if (popup) removeFromArray(doc.context, annots, popup, popupRef(dict));
  const parent = dict.lookupMaybe('Parent', PdfDict);
  if (parent && dict.name('Subtype') === AnnotationSubtype.Popup) parent.delete('Popup');
  return removed;
}

const NOTHING_TO_DRAW: readonly string[] = [AnnotationSubtype.Link, AnnotationSubtype.Popup];

/**
 * Draws annotations' appearances into the page content and removes them. Links and pop-ups
 * have nothing to draw and are kept (pop-ups go with their parent), as are annotations without
 * an appearance. NoRotate and NoZoom are honoured on rotated pages.
 */
export function flattenAnnotations(
  doc: PdfDocument,
  options: FlattenAnnotationsOptions = {}
): FlattenAnnotationsResult {
  const result: FlattenAnnotationsResult = { flattened: 0, kept: 0 };
  const indices = options.pageIndex === undefined ? doc.getPageIndices() : [options.pageIndex];
  for (const index of indices) {
    const page = doc.getPage(index);
    const annots = pageAnnots(page, false);
    if (!annots) continue;
    const items = annots.asArray().slice(0, INTERACTIVE_LIMITS.maxAnnotationsPerPage);
    const popups = new Set<PdfDict>();
    for (const item of items) {
      const dict = doc.context.lookupMaybe(item, PdfDict);
      if (!dict) continue;
      const subtype = dict.name('Subtype') ?? '';
      if (NOTHING_TO_DRAW.includes(subtype)) continue;
      if (subtype === AnnotationSubtype.Widget && !options.includeWidgets) continue;
      if (options.subtypes && !options.subtypes.includes(subtype)) continue;
      const appearance = currentAppearance(doc.context, dict);
      const rect = rectOf(dict.lookup('Rect'));
      const flags = dict.number('F') ?? 0;
      if (!appearance || !rect) {
        result.kept++;
        continue;
      }
      const hidden =
        hasAnnotationFlag(flags, AnnotationFlag.Hidden) ||
        hasAnnotationFlag(flags, AnnotationFlag.NoView);
      if (!hidden) drawAppearanceIntoPage(page, appearance, rect, { flags });
      removeFromArray(doc.context, annots, dict, item instanceof PdfRef ? item : undefined);
      const popup = dict.lookupMaybe('Popup', PdfDict);
      if (popup) popups.add(popup);
      result.flattened++;
    }
    for (const popup of popups) removeFromArray(doc.context, annots, popup);
  }
  return result;
}
