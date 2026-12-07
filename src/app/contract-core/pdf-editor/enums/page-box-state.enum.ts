/** The value of a page element's `data-page-state` attribute: what its box shows. */
export enum PdfPageBoxState {
  /** Nothing to show yet, and too early for the loader mark. */
  Waiting = 'waiting',
  /** The loader mark. */
  Loading = 'loading',
  /** The light picture of the page. */
  Preview = 'preview',
  /** The page's canvas. */
  Ready = 'ready',
}
