/** The order pages are laid out on a sheet. */
export enum NUpOrder {
  /** Across each row, then down. */
  Rows = 'rows',
  /** Down each column, then across. */
  Columns = 'columns',
  /** Two per sheet, paired so the folded stack reads as a booklet. */
  Booklet = 'booklet',
}
