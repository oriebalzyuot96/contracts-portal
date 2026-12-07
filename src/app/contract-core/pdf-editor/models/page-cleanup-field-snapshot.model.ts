/** A field's place and size, to put back on undo. */
export interface FieldSnapshot {
  readonly id: string;
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
