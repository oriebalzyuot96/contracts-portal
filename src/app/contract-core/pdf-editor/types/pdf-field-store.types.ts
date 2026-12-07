import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { PdfSize } from '../models/geometry-pdf-size.model';

export type PageSizeOf = (page: number) => PdfSize | null;

export interface FieldChange {
  readonly id: string;
  readonly before: Partial<FieldInterfaceNew>;
  readonly after: Partial<FieldInterfaceNew>;
}

/** One undo step: what an edit in the editor changed on one field, or on a group of fields at once. */
export type FieldStep = readonly FieldChange[];
