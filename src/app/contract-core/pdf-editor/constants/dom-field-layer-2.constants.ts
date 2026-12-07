import { PdfFieldLayerMode } from '../enums/dom-field-layer-pdf-field-layer-mode.enum';
import { PdfFieldLook } from '../models/dom-field-layer-pdf-field-look.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';

/** The field types a signer types on the page when the approval host offers inline entry. */
export const INLINE_TEXT_FIELD_TYPES: ReadonlySet<string> = new Set<string>([
  FieldType.Text,
  FieldType.FullName,
  FieldType.Email,
  FieldType.Mobile,
  FieldType.JobTitle,
  FieldType.Company,
]);

/** Date fields fill themselves; with inline entry they sit in the same box, read rather than typed. */
export const INLINE_DATE_FIELD_TYPES: ReadonlySet<string> = new Set<string>([
  FieldType.SignDate,
  FieldType.HijriDate,
]);

/** Image fields the signer fills from a dialog; with inline entry they sit in the same box. */
export const INLINE_IMAGE_FIELD_TYPES: ReadonlySet<string> = new Set<string>([
  FieldType.Signature,
  FieldType.Image,
  FieldType.Initials,
  FieldType.Stamp,
]);

export const DEFAULT_LOOK: PdfFieldLook = {
  mode: PdfFieldLayerMode.View,
  interactive: false,
  selected: false,
  focused: false,
  showGear: false,
  controls: { resize: false, delete: false, settings: false },
};

/** The icon beside a signer's field name: a file under assets/images/icons. */
export const INLINE_FIELD_ICON: Readonly<Partial<Record<string, string>>> = {
  [FieldType.Signature]: 'sign-field-pen',
  [FieldType.Initials]: 'sign-field-initials',
  [FieldType.Image]: 'sign-field-image',
  [FieldType.Stamp]: 'sign-field-stamp',
  [FieldType.SignDate]: 'sign-field-calendar',
  [FieldType.HijriDate]: 'sign-field-hijri',
  [FieldType.FullName]: 'sign-field-person',
  [FieldType.Email]: 'sign-field-mail',
  [FieldType.Mobile]: 'sign-field-phone',
  [FieldType.Text]: 'sign-field-text',
  [FieldType.JobTitle]: 'sign-field-briefcase',
  [FieldType.Company]: 'sign-field-building',
};

export const INLINE_FIELD_DONE_ICON = '/assets/images/icons/sign-check-circle.svg';
