/** What can be done to the file on its way out, in the order the panel lists them. */
export enum ExportOption {
  /** Tagged for screen readers, with the document's language and title. */
  Accessible = 'accessible',
  /** Linearized, so the first page shows before the whole file has arrived. */
  FastWebView = 'fastWebView',
  /** Object streams, one copy of repeated resources, unused objects left out. */
  ReduceSize = 'reduceSize',
}
