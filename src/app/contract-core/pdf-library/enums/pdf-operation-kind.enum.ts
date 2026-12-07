/** Whole-file operations that run in the PDF worker. */
export enum PdfOperationKind {
  PageCount = 'pageCount',
  Info = 'info',
  Extract = 'extract',
  Merge = 'merge',
  Rotate = 'rotate',
  Remove = 'remove',
  Optimize = 'optimize',
  PageInk = 'pageInk',
}

/** The shape of a worker operation's result. */
export enum PdfOperationResultKind {
  Bytes = 'bytes',
  Count = 'count',
  Info = 'info',
  Ink = 'ink',
}
