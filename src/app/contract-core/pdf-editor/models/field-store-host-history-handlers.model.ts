import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

/** How the editor asks the screen that owns the fields to put some back or take some away. */
export interface HostHistoryHandlers {
  restore(fields: readonly FieldInterfaceNew[]): void;
  remove(ids: readonly string[]): void;
}
