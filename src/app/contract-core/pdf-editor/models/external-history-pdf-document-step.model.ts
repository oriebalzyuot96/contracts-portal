/** A change to the document itself (a page turned or moved) that undo and redo can make again. */
export interface PdfDocumentStep {
  undo(): Promise<boolean>;
  redo(): Promise<boolean>;
  /** Undo also puts back the fields, as they stood before the change, once the document is back. */
  readonly restoresFields?: boolean;
}
