/** pdf.js's search states, plus Idle before any search. */
export enum PdfFindState {
  Idle = 'idle',
  Found = 'found',
  NotFound = 'notFound',
  Wrapped = 'wrapped',
  Pending = 'pending',
}
