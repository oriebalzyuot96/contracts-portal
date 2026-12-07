import type { PdfFieldObject } from './pdf-field-object';
import type { PdfPageCanvas } from './pdf-page-canvas';
import type { PdfGuideLine } from '../../models/model-pdf-guide-line.model';
import { PDF_GUIDES_EVENT } from '../../constants/model.constants';

/**
 * The alignment guides shown while a field is dragged: a line along each edge of the
 * field, across the whole page (the same rule as the rulers). Lines are in page scene
 * units; the DOM layer draws them from the `guides:changed` event.
 */
export class PdfMoveGuides {
  constructor(private readonly canvas: PdfPageCanvas) {}

  handleMoving(activeObject: PdfFieldObject): void {
    const b = activeObject.getBoundingRect();
    const zoom = this.canvas.getZoom();
    const width = this.canvas.getWidth() / zoom;
    const height = this.canvas.getHeight() / zoom;
    this.canvas.fire(PDF_GUIDES_EVENT, [
      { x1: 0, y1: b.top, x2: width, y2: b.top },
      { x1: 0, y1: b.top + b.height, x2: width, y2: b.top + b.height },
      { x1: b.left, y1: 0, x2: b.left, y2: height },
      { x1: b.left + b.width, y1: 0, x2: b.left + b.width, y2: height },
    ] satisfies PdfGuideLine[]);
  }

  clearGuides(): void {
    this.canvas.fire(PDF_GUIDES_EVENT, [] satisfies PdfGuideLine[]);
  }
}
