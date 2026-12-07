import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';

/** Field types an empty spot's menu offers, in the order the fields palette shows them. */
export const MENU_ADDABLE_TYPES: readonly { type: FieldType; label: string; icon: string }[] = [
  { type: FieldType.Signature, label: 'SIGNATURE', icon: '/assets/images/icons/mra-sign.svg' },
  { type: FieldType.Initials, label: 'INITIAL', icon: '/assets/images/icons/mra-initials.svg' },
  { type: FieldType.Stamp, label: 'STAMP', icon: '/assets/images/icons/mra-stamp.svg' },
  { type: FieldType.FullName, label: 'FULL_NAME', icon: '/assets/images/icons/mra-user.svg' },
  { type: FieldType.SignDate, label: 'SIGN_DATE', icon: '/assets/images/icons/mra-calendar.svg' },
  {
    type: FieldType.HijriDate,
    label: 'HIJRI_DATE',
    icon: '/assets/images/icons/mra-calendar-hijri.svg',
  },
  { type: FieldType.Company, label: 'COMPANY', icon: '/assets/images/icons/mra-building.svg' },
  { type: FieldType.JobTitle, label: 'JOB_TITLE', icon: '/assets/images/icons/mra-briefcase.svg' },
  { type: FieldType.Email, label: 'EMAIL', icon: '/assets/images/icons/mra-mail.svg' },
  { type: FieldType.Mobile, label: 'MOBILE', icon: '/assets/images/icons/mra-phone.svg' },
  { type: FieldType.Text, label: 'TEXT', icon: '/assets/images/icons/mra-text.svg' },
  { type: FieldType.Checkbox, label: 'CHECK_BOX', icon: '/assets/images/icons/mra-checkbox.svg' },
  { type: FieldType.QrCode, label: 'QR_CODE', icon: '/assets/images/icons/mra-qr.svg' },
];
