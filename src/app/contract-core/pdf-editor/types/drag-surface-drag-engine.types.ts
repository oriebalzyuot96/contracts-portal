import type { PdfEngine } from '../services/engine/pdf-engine.service';

/** The engine calls a drag across pages needs. */
export type DragEngine = Pick<
  PdfEngine,
  | 'pageBoxes'
  | 'pageElement'
  | 'pageSize'
  | 'currentPage'
  | 'visiblePages'
  | 'scrollBox'
  | 'scrollByPixels'
>;
