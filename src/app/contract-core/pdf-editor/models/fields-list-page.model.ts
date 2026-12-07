import { type FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

export interface FieldsListPage {
  readonly page: number;
  readonly fields: readonly FieldInterfaceNew[];
}
