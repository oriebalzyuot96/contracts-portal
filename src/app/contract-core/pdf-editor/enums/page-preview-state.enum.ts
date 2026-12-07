/** The value of a page element's `data-page-preview` attribute. */
export enum PdfPagePreviewState {
  None = 'none',
  /** The light picture stands in for the page, whose canvas is not finished. */
  Shown = 'shown',
  /** The finished canvas lies over the light picture. */
  Covered = 'covered',
}
