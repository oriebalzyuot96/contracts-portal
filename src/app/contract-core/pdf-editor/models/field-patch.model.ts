import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

/** What a screen sends to change some properties of a placed field (`PATCH_FIELD`). */
export interface FieldPatch {
  readonly id: string;
  readonly change: Partial<FieldInterfaceNew>;
}
