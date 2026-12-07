/** What the screen gets with a page edit (see dc-pdf-editor onPageEdit). */
export interface PdfPageEditWork {
  /** Fields on a deleted page; the screen deletes their rows. */
  readonly deletedIds: readonly string[];
  /** The drawn signatures page (PNG) to put on the new page. */
  readonly image?: Uint8Array;
  /** Moves the editor's fields with their pages; call once the new file is ready, before showing it. */
  readonly remap: () => void;
  /** The person agreed to a full rewrite that invalidates the file's signatures. */
  readonly breakSignatures?: boolean;
}
