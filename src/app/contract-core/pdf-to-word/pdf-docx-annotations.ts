import type { PdfPage, Rect } from '@contract-core/pdf-library/page';
import type { PageStyles } from '@contract-core/pdf-library/models/content-page-styles.model';
import { PdfArray, PdfDict, PdfNumber } from '@contract-core/pdf-library/objects';
import { apply, viewMatrix } from '@contract-core/pdf-library/content/geometry';
import { AnnotationFlag } from '@contract-core/pdf-library/enums/interactive-annotation-flag.enum';
import { rectOf } from '@contract-core/pdf-library/interactive/shared';

/** Kinds that show nothing of their own on paper: a link's target and a note's pop-up window. */
const NOT_DRAWN: ReadonlySet<string> = new Set(['Link', 'Popup']);
const MIN_SIDE = 1;

/**
 * The boxes, in view space, of the annotations a printed page shows with their own appearance: a
 * signature field's drawn signature, a filled form field, a stamp. They sit outside the page's
 * content stream, so neither its text nor its graphics carry them.
 */
export function printedAnnotationBoxes(page: PdfPage): Rect[] {
  const annots = page.node.lookupMaybe('Annots', PdfArray);
  if (!annots) return [];
  const view = viewMatrix(page.getCropBox(), page.getRotation().angle);
  const boxes: Rect[] = [];
  for (const entry of annots.asArray()) {
    const annot = page.context.lookupMaybe(entry, PdfDict);
    if (!annot || NOT_DRAWN.has(annot.name('Subtype') ?? '')) continue;
    const flags = page.context.lookupMaybe(annot.get('F'), PdfNumber)?.asNumber() ?? 0;
    if (!(flags & AnnotationFlag.Print) || flags & (AnnotationFlag.Hidden | AnnotationFlag.Invisible)) continue;
    if (!annot.lookupMaybe('AP', PdfDict)?.get('N')) continue;
    const rect = rectOf(annot.get('Rect'), page.context);
    if (!rect || rect.width < MIN_SIDE || rect.height < MIN_SIDE) continue;
    const corners = [
      apply(view, rect.x, rect.y),
      apply(view, rect.x + rect.width, rect.y + rect.height),
    ];
    const x = Math.min(corners[0].x, corners[1].x);
    const y = Math.min(corners[0].y, corners[1].y);
    boxes.push({ x, y, width: Math.abs(corners[1].x - corners[0].x), height: Math.abs(corners[1].y - corners[0].y) });
  }
  return boxes;
}

/** The page's graphics with its printed annotations counted as pictures to cut out, so the drawn signature reaches the Word copy. */
export function withAnnotationPictures(styles: PageStyles, boxes: readonly Rect[]): PageStyles {
  if (!boxes.length) return styles;
  return { ...styles, graphics: styles.graphics + boxes.length, images: [...styles.images, ...boxes] };
}
