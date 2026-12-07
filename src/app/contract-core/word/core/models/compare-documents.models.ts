import { CompareSource } from '../enums/compare-documents.enum';

/** One side of Compare documents: the open document, or a chosen Word file. */
export interface CompareSlot {
  source: CompareSource;
  name: string;
  file: File | null;
}
