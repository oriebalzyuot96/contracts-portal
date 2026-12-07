import type { PdfRect } from './geometry-pdf-rect.model';

/** What a screen's own field panel may ask of the editor that owns the placed fields. */
export interface FieldPanelHandler {
  box(id: string): PdfRect | null;
  geometryError(id: string, box: PdfRect): string | null;
  applyGeometry(id: string, box: PdfRect): void;
  isLocked(id: string): boolean;
  canToggleLock(id: string): boolean;
  setLocked(id: string, locked: boolean): void;
  /** Whether the signer may move or resize the field on the signing page. */
  setSignerRights(id: string, rights: { moveable?: boolean; resizeable?: boolean }): void;
}
