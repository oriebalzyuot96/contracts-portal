import type { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import type { DetectAddResult } from './models/detect-add-result.model';

/** The message to show when the screen's rules took none of the one field a key or menu asked for; null otherwise. */
export function fieldRefusalKey(
  result: DetectAddResult | void | undefined,
  type: FieldType
): string | null {
  if (!result || result.added > 0) return null;
  if (result.refusedOnPage?.some(item => item.type === type)) return 'PDF_EDITOR_FIELD_ALREADY_ON_PAGE';
  if (result.refusedTypes.includes(type)) return 'PDF_EDITOR_FIELD_TYPE_NOT_ALLOWED';
  return null;
}
