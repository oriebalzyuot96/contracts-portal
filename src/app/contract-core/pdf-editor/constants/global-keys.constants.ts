import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';

/** One plain key per field type that can be placed at the pointer. */
export const FIELD_HOTKEYS: readonly { key: string; code: string; type: FieldType; label: string }[] = [
  { key: 's', code: 'KeyS', type: FieldType.Signature, label: 'SIGNATURE' },
  { key: 'i', code: 'KeyI', type: FieldType.Initials, label: 'INITIAL' },
  { key: 't', code: 'KeyT', type: FieldType.Text, label: 'TEXT' },
  { key: 'd', code: 'KeyD', type: FieldType.SignDate, label: 'SIGN_DATE' },
  { key: 'c', code: 'KeyC', type: FieldType.Company, label: 'COMPANY' },
];
