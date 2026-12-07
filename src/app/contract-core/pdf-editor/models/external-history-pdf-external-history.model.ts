import type { Signal } from '@angular/core';
import type { PdfDocumentStep } from './external-history-pdf-document-step.model';

/**
 * Undo and redo owned by the screen around the editor, for changes the editor does not make
 * itself (values filled in while signing). When given, the editor's undo and redo controls and
 * Ctrl+Z / Ctrl+Y act on it.
 */
export interface PdfExternalHistory {
  readonly canUndo: Signal<boolean>;
  readonly canRedo: Signal<boolean>;
  undo(): void;
  redo(): void;
  /**
   * Runs a document change and, when it reports success, records it as one step in the same
   * order as the field steps, so undo reaches it before anything done earlier. Field changes the
   * document change causes (fields following a turned page) belong to that step.
   */
  /** Forgets every step made so far, so none of them can be undone or redone. */
  forget?(): void;
  recordDocumentStep?(change: () => Promise<boolean>, step: PdfDocumentStep): Promise<boolean>;
}
