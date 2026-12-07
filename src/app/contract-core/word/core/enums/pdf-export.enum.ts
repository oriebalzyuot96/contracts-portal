/** Which PDF the export dialog makes. */
export enum PdfKind {
  Standard = 'pdf',
  /** PDF/A-2 with tagged text: see engine/pdf-archive.ts for what it does and does not meet. */
  Archive = 'pdfa',
}

/** The paper the exported pages are printed on. */
export enum PdfPaper {
  /** White pages, whatever page colour the document has (the default, as Word prints). */
  White = 'white',
  /** The document's page colour (Design > Page Color). */
  PageColor = 'page',
}

/** How the exported pages carry their content. */
export enum PdfPages {
  /** Text drawn from the layout: selectable, searchable and tagged (the default). */
  Text = 'text',
  /** One picture per page, as the browser draws it. */
  Pictures = 'pictures',
}
