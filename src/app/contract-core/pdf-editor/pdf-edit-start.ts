import type { PdfRect } from './models/geometry-pdf-rect.model';
import { lineAt, lineUnder } from './pdf-line-hit';
import type { EditStartText } from './models/edit-start-text.model';
import type { PageSpot } from './models/edit-start-page-spot.model';
import type { EditOrAddText } from './models/edit-start-edit-or-add-text.model';
/** The page under a pointer and where on it, from the `.page` element it is over; null off the pages. */
export function pageSpotOf(
  target: Element,
  clientX: number,
  clientY: number,
  zoom: number
): PageSpot | null {
  const element = target.closest<HTMLElement>('.page');
  const page = Number(element?.dataset['pageNumber'] ?? 0) - 1;
  if (!element || page < 0 || !zoom) return null;
  const box = element.getBoundingClientRect();
  return { page, at: { x: (clientX - box.left) / zoom, y: (clientY - box.top) / zoom } };
}

/**
 * Turns text editing on and opens the line under `spot`, with the caret where it was pressed.
 * Resolves false, changing nothing, when no line of the page is there.
 */
export async function editLineAt(text: EditStartText, spot: PageSpot): Promise<boolean> {
  const hit = lineAt(await text.pageLines(spot.page), spot.at);
  if (!hit) return false;
  text.start();
  const box = text.openLine(spot.page, hit);
  text.caretPoint.set({ boxId: box.id, ...spot.at });
  return true;
}
/**
 * "Edit text here": opens the line at `spot`, or the line a new box there would land on, so a
 * new box never hides the PDF's own text; only on empty space is a new empty box added.
 * `newArea` is where that new box would go.
 */
export async function editOrAddAt(
  text: EditOrAddText,
  spot: PageSpot,
  newArea: PdfRect
): Promise<'opened' | 'added'> {
  const lines = await text.pageLines(spot.page);
  const hit = lineAt(lines, spot.at) ?? lineUnder(lines, newArea, spot.at);
  text.start();
  if (!hit) {
    text.addAt(spot.page, spot.at);
    return 'added';
  }
  const box = text.openLine(spot.page, hit);
  text.caretPoint.set({ boxId: box.id, ...spot.at });
  return 'opened';
}
