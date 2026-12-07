import type { PdfSize } from '../../models/geometry-pdf-size.model';
import type { AcroWidget } from '../../types/form-import.types';

/**
 * Another file's widgets placed on the shown document: a widget on a page the document has keeps
 * the same place relative to its page, scaled by the two pages' widths and heights; one on a page
 * the document does not have is left as it is (the rows show it as not addable).
 */
export function fitWidgets(
  widgets: readonly AcroWidget[],
  sourceSize: (page: number) => PdfSize | null,
  pageCount: number,
  targetSize: (page: number) => PdfSize | null
): AcroWidget[] {
  return widgets.map(widget => {
    if (widget.page >= pageCount) return widget;
    const from = sourceSize(widget.page);
    const to = targetSize(widget.page);
    if (!from || !to || from.width <= 0 || from.height <= 0) return widget;
    const sx = to.width / from.width;
    const sy = to.height / from.height;
    if (sx === 1 && sy === 1) return widget;
    const { x, y, width, height } = widget.rect;
    return { ...widget, rect: { x: x * sx, y: y * sy, width: width * sx, height: height * sy } };
  });
}
