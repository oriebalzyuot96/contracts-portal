/** A non-empty cell's words and the room they have, in points from the table's top-left corner. */
export interface TableCellText {
  readonly text: string;
  readonly rect: { x: number; y: number; width: number; height: number };
}
