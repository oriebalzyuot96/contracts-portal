import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

export interface TabOrderEdit {
  readonly id: string;
  readonly change: Partial<FieldInterfaceNew>;
}
