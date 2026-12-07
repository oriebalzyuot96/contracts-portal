import { type FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

/** Where the menu opened: on a field, or on an empty spot of a page (`at`, PDF points). */
export interface PdfMenuState {
  readonly x: number;
  readonly y: number;
  readonly page: number;
  readonly field: FieldInterfaceNew | null;
  readonly at: { x: number; y: number } | null;
  /** The field is one copy of a placement on several pages, so it cannot change page alone. */
  readonly grouped?: boolean;
  /** The box the user drew (PDF points): the new field takes this size, and only types are offered. */
  readonly size?: { width: number; height: number };
  /** Opened on a page thumbnail: the menu holds that page's tools instead of field items. */
  readonly pageTools?: boolean;
}
