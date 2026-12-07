import { type PdfRef } from '@contract-core/pdf-library';

export interface PageForm {
  readonly ref: PdfRef;
  /** The page as shown (its rotation undone): `a b c d e f` taking page space to a box at 0,0. */
  readonly upright: readonly [number, number, number, number, number, number];
  readonly width: number;
  readonly height: number;
}
