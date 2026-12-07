import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

/**
 * How the editor tells fields apart: the id, or the uuId of a field the screen has not saved yet
 * (it has no id until then). Everything that matches fields must use this, not `field.id`.
 */
export const fieldKey = (field: FieldInterfaceNew): string =>
  String(field.id ?? (field as { uuId?: string }).uuId ?? '');
