/** What the person or the page did just before the viewer was looked at. */
export enum PdfTraceAction {
  Opened = 'document opened',
  SignatureApplied = 'signature applied',
  FieldFilled = 'field filled',
  DialogOpened = 'dialog opened',
  DialogClosed = 'dialog closed',
  SheetOpened = 'sheet opened',
  SheetClosed = 'sheet closed',
  FieldFromPanel = 'go to field from panel',
  NextField = 'next field',
  PreviousField = 'previous field',
  Zoom = 'zoom',
  PageChange = 'page change',
}
