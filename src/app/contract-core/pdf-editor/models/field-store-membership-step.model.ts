import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

/** One undo step for fields the screen added or deleted: the fields as the screen holds them now. */
export interface MembershipStep {
  readonly kind: 'added' | 'removed';
  fields: FieldInterfaceNew[];
}
