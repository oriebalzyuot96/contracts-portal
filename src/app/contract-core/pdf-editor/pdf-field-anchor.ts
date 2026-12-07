import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { PagePoint } from './models/field-anchor-page-point.model';
import type { ScreenBox } from './models/field-anchor-screen-box.model';

/**
 * The centre of the part of a page that is in view, in PDF points from the page's top-left
 * corner. Null when none of the page is in view.
 */
export function visibleCentreOf(
  view: ScreenBox,
  page: ScreenBox,
  pageWidthPoints: number
): PagePoint | null {
  const left = Math.max(view.left, page.left);
  const right = Math.min(view.right, page.right);
  const top = Math.max(view.top, page.top);
  const bottom = Math.min(view.bottom, page.bottom);
  if (right <= left || bottom <= top || !page.width || !pageWidthPoints) return null;
  const scale = page.width / pageWidthPoints;
  return {
    x: ((left + right) / 2 - page.left) / scale,
    y: ((top + bottom) / 2 - page.top) / scale,
  };
}

/**
 * A field added without a position (a palette click leaves it at the page's corner) and not
 * dropped by hand.
 */
export function lacksPosition(field: FieldInterfaceNew): boolean {
  return (
    field.positionSet !== true && !field.isDragAndDrop && !field.position?.x && !field.position?.y
  );
}

/** The field centred on `anchor`; the free-spot search then moves it off any field already there. */
export function centredOn(field: FieldInterfaceNew, anchor: PagePoint): FieldInterfaceNew {
  const width = field.size?.width ?? 0;
  const height = field.size?.height ?? 0;
  return {
    ...field,
    position: { x: Math.max(0, anchor.x - width / 2), y: Math.max(0, anchor.y - height / 2) },
  };
}
