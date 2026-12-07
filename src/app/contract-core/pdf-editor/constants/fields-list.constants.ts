import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';

/** The translation key naming each field type, as the fields palette names it. */
export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  [FieldType.Text]: 'TEXT',
  [FieldType.Stamp]: 'STAMP',
  [FieldType.Email]: 'EMAIL',
  [FieldType.Checkbox]: 'CHECK_BOX',
  [FieldType.RadioGroup]: 'RADIO',
  [FieldType.Dropdown]: 'DROP_DOWN',
  [FieldType.Initials]: 'INITIAL',
  [FieldType.FullName]: 'FULL_NAME',
  [FieldType.Signature]: 'SIGNATURE',
  [FieldType.Mobile]: 'MOBILE',
  [FieldType.JobTitle]: 'JOB_TITLE',
  [FieldType.Company]: 'COMPANY',
  [FieldType.HijriDate]: 'HIJRI_DATE',
  [FieldType.SignDate]: 'SIGN_DATE',
  [FieldType.Barcode]: 'BARCODE',
  [FieldType.Image]: 'IMAGE',
  [FieldType.QrCode]: 'QR_CODE',
};

/** The Material icon shown beside each field type in the list. */
export const FIELD_TYPE_ICON: Record<FieldType, string> = {
  [FieldType.Text]: 'text_fields',
  [FieldType.Stamp]: 'approval',
  [FieldType.Email]: 'mail_outline',
  [FieldType.Checkbox]: 'check_box',
  [FieldType.RadioGroup]: 'radio_button_checked',
  [FieldType.Dropdown]: 'arrow_drop_down_circle',
  [FieldType.Initials]: 'gesture',
  [FieldType.FullName]: 'person_outline',
  [FieldType.Signature]: 'draw',
  [FieldType.Mobile]: 'smartphone',
  [FieldType.JobTitle]: 'work_outline',
  [FieldType.Company]: 'apartment',
  [FieldType.HijriDate]: 'event',
  [FieldType.SignDate]: 'today',
  [FieldType.Barcode]: 'view_week',
  [FieldType.Image]: 'image',
  [FieldType.QrCode]: 'qr_code',
};
