import { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

export interface UpdateEnvelope {
  field?: FieldInterfaceNew;
  fields?: FieldInterfaceNew[];
  onComplete?: () => void;
  suppressLoader?: boolean;
}
