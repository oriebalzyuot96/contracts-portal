/** A table: its cells row by row (the first row can be a header), borders and header shading. */
export interface TableData {
  readonly rows: readonly (readonly string[])[];
  readonly header: boolean;
  readonly border: string;
  readonly headerFill: string;
  /** Right-to-left: the first column is the rightmost, and Tab walks the cells right to left. */
  readonly rtl?: boolean;
}
