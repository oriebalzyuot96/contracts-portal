/** What every annotation builder shares: the common entries, attaching to the page, resources. */
import type { PdfDocument } from '../document';
import { StandardFontName } from '../enums/fonts-standard-font-name.enum';
import { formatNumber, PdfDict, PdfNumber, PdfString } from '../objects';
import type { PdfFont, Rect } from '../page';
import { describeAnnotation } from './annotations';
import type { AnnotationCommon, AnnotationInfo, Point } from '../types/interactive-annotations.types';
import { appearanceFontFor } from './appearance-fonts';
import type { AppearanceFont } from '../types/interactive-appearance.types';
import { AnnotationFlag } from '../enums/interactive-annotation-flag.enum';
import type { AnnotationSubtype } from '../enums/interactive-annotation-subtype.enum';
import { colorArray, pageAnnots, pageIndexByObject, rectArray } from './shared';
import type { AppearanceResources } from '../models/interactive-appearance-resources.model';

export const n = formatNumber;

let serial = 0;

/** The entries every annotation has, plus the markup entries (author, subject, opacity, creation date). */
export function baseDict(
  doc: PdfDocument,
  pageIndex: number,
  subtype: AnnotationSubtype,
  rect: Rect,
  common: AnnotationCommon,
  markup = true
): PdfDict {
  const context = doc.context;
  const now = common.modified ?? new Date();
  const dict = context.obj({
    Type: 'Annot',
    Subtype: subtype,
    Rect: rectArray(context, rect),
    P: doc.getPage(pageIndex).ref,
    F: common.flags ?? AnnotationFlag.Print,
    NM: PdfString.of(
      common.name ?? `annot-${now.getTime().toString(36)}-${(++serial).toString(36)}`
    ),
    M: PdfString.fromDate(now),
  });
  if (common.contents !== undefined) dict.set('Contents', PdfString.of(common.contents));
  if (common.color) dict.set('C', colorArray(context, common.color));
  if (markup) {
    if (common.author !== undefined) dict.set('T', PdfString.of(common.author));
    if (common.subject !== undefined) dict.set('Subj', PdfString.of(common.subject));
    if (common.opacity !== undefined) dict.set('CA', PdfNumber.of(common.opacity));
    dict.set('CreationDate', PdfString.fromDate(now));
  }
  return dict;
}

/** Registers the annotation and appends it to the page's /Annots. */
export function attach(doc: PdfDocument, pageIndex: number, dict: PdfDict): AnnotationInfo {
  const ref = doc.context.register(dict);
  const annots = pageAnnots(doc.getPage(pageIndex), true)!;
  annots.push(ref);
  return describeAnnotation(doc, dict, ref, pageIndex, annots.size() - 1, pageIndexByObject(doc));
}

export function bbox(rect: Rect): [number, number, number, number] {
  return [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height];
}

export function boundsOf(points: readonly Point[], margin: number): Rect {
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const x = Math.min(...xs) - margin;
  const y = Math.min(...ys) - margin;
  return { x, y, width: Math.max(...xs) + margin - x, height: Math.max(...ys) + margin - y };
}
/** Resources with an ExtGState for the opacity (and blend mode), and the operator that selects it. */
export function opacityResources(
  doc: PdfDocument,
  opacity: number | undefined,
  blend?: string
): AppearanceResources {
  const context = doc.context;
  if (opacity === undefined && !blend) return { res: context.obj({}), op: undefined };
  const gs = context.obj({ Type: 'ExtGState', CA: opacity, ca: opacity, BM: blend });
  return { res: context.obj({ ExtGState: { GS0: gs } }), op: '/GS0 gs' };
}

/** The font annotation text is drawn with; throws when it cannot show the text. */
export function textFont(
  doc: PdfDocument,
  font: PdfFont | undefined,
  text: string,
  bold = false
): AppearanceFont {
  const chosen =
    font ??
    doc.embedStandardFont(bold ? StandardFontName.HelveticaBold : StandardFontName.Helvetica);
  const wrapped = appearanceFontFor('F0', chosen);
  if (!wrapped.canEncode(text)) {
    throw new Error(
      `The font ${chosen.name} cannot show this text; pass a font that has its glyphs`
    );
  }
  return wrapped;
}

export function dashOp(dashArray: readonly number[] | undefined): string | undefined {
  return dashArray ? `[${dashArray.map(n).join(' ')}] 0 d` : undefined;
}
