import { FieldGroup, FieldType } from '../../engine/fields';
import { TranslationKey } from '../../core/i18n/translation-key';
import { IconName } from '../ui/icon/icon-name.enum';

/** Translated name of each field type. */
export const FIELD_TYPE_LABEL: Record<FieldType, TranslationKey> = {
  Signature: 'WORD_EDITOR_FT_SIGNATURE',
  Initials: 'WORD_EDITOR_FT_INITIALS',
  Stamp: 'WORD_EDITOR_FT_STAMP',
  SignDate: 'WORD_EDITOR_FT_SIGN_DATE',
  HijriDate: 'WORD_EDITOR_FT_HIJRI_DATE',
  FullName: 'WORD_EDITOR_FT_FULL_NAME',
  Email: 'WORD_EDITOR_FT_EMAIL',
  Mobile: 'WORD_EDITOR_FT_MOBILE',
  JobTitle: 'WORD_EDITOR_FT_JOB_TITLE',
  Company: 'WORD_EDITOR_FT_COMPANY',
  Text: 'WORD_EDITOR_FT_TEXT',
  Checkbox: 'WORD_EDITOR_FT_CHECKBOX',
  RadioGroup: 'WORD_EDITOR_FT_RADIO_GROUP',
  Dropdown: 'WORD_EDITOR_FT_DROPDOWN',
  MultiSelect: 'WORD_EDITOR_FT_MULTI_SELECT',
  Image: 'WORD_EDITOR_FT_IMAGE',
  QrCode: 'WORD_EDITOR_FT_QR_CODE',
  Barcode: 'WORD_EDITOR_FT_BARCODE',
};

/** Glyph of each field type, in the palette, on the page, in lists and menus. */
export const FIELD_ICON: Record<FieldType, IconName> = {
  Signature: IconName.Signature,
  Initials: IconName.Initials,
  Stamp: IconName.Stamp,
  SignDate: IconName.Calendar,
  HijriDate: IconName.Moon,
  FullName: IconName.User,
  Email: IconName.Mail,
  Mobile: IconName.Phone,
  JobTitle: IconName.Briefcase,
  Company: IconName.Building,
  Text: IconName.Text,
  Checkbox: IconName.CheckBox,
  RadioGroup: IconName.Radio,
  Dropdown: IconName.Chevrons,
  MultiSelect: IconName.Multi,
  Image: IconName.Image,
  QrCode: IconName.Qr,
  Barcode: IconName.Barcode,
};

export const FIELD_GROUP_LABEL: Record<FieldGroup, TranslationKey> = {
  [FieldGroup.Signing]: 'WORD_EDITOR_FIELD_GROUP_SIGNING',
  [FieldGroup.Identity]: 'WORD_EDITOR_FIELD_GROUP_IDENTITY',
  [FieldGroup.Input]: 'WORD_EDITOR_FIELD_GROUP_INPUT',
  [FieldGroup.Choice]: 'WORD_EDITOR_FIELD_GROUP_CHOICE',
  [FieldGroup.Media]: 'WORD_EDITOR_FIELD_GROUP_MEDIA',
};

/** Ink colours offered for drawn and typed signatures. */
export const SIGNATURE_INKS: readonly { color: string; label: TranslationKey }[] = [
  { color: '#000000', label: 'WORD_EDITOR_INK_BLACK' },
  { color: '#0043ec', label: 'WORD_EDITOR_INK_BLUE' },
  { color: '#f04438', label: 'WORD_EDITOR_INK_RED' },
];

/** Colour of a field whose recipient no longer exists. */
export const FALLBACK_SIGNER_COLOR = '#0f6b5c';
