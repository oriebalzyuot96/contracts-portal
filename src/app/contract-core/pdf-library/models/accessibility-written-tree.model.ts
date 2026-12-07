import { type PdfRef } from '../objects';

export interface WrittenTree {
  readonly root: PdfRef;
  /** /StructParents key of each page, in page order. */
  readonly pageKeys: number[];
}
