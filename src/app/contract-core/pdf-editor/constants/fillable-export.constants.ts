import { FillableFailure } from '../enums/fillable-export-fillable-failure.enum';
import { FillableKind } from '../enums/fillable-export-fillable-kind.enum';
import { FillableWarning } from '../enums/fillable-export-fillable-warning.enum';

export const FILLABLE_KIND_KEYS: Readonly<Record<FillableKind, string>> = {
  [FillableKind.Text]: 'PDF_EDITOR_FILLABLE_KIND_TEXT',
  [FillableKind.Date]: 'PDF_EDITOR_FILLABLE_KIND_DATE',
  [FillableKind.Checkbox]: 'PDF_EDITOR_FILLABLE_KIND_CHECKBOX',
  [FillableKind.RadioGroup]: 'PDF_EDITOR_FILLABLE_KIND_RADIO',
  [FillableKind.Dropdown]: 'PDF_EDITOR_FILLABLE_KIND_DROPDOWN',
  [FillableKind.Signature]: 'PDF_EDITOR_FILLABLE_KIND_SIGNATURE',
  [FillableKind.Initials]: 'PDF_EDITOR_FILLABLE_KIND_INITIALS',
};

export const FILLABLE_WARNING_KEYS: Readonly<Record<FillableWarning, string>> = {
  [FillableWarning.NotRepresentable]: 'PDF_EDITOR_FILLABLE_WARN_NOT_REPRESENTABLE',
  [FillableWarning.NoOptions]: 'PDF_EDITOR_FILLABLE_WARN_NO_OPTIONS',
  [FillableWarning.OffPage]: 'PDF_EDITOR_FILLABLE_WARN_OFF_PAGE',
  [FillableWarning.EmptySignature]: 'PDF_EDITOR_FILLABLE_WARN_EMPTY_SIGNATURE',
  [FillableWarning.DateAsText]: 'PDF_EDITOR_FILLABLE_WARN_DATE_AS_TEXT',
  [FillableWarning.TypeNameTooltip]: 'PDF_EDITOR_FILLABLE_WARN_TYPE_TOOLTIP',
};

export const FILLABLE_FAILURE_KEYS: Readonly<Record<FillableFailure, string>> = {
  [FillableFailure.NoDocument]: 'PDF_EDITOR_FILLABLE_FAIL_NO_DOCUMENT',
  [FillableFailure.Signed]: 'PDF_EDITOR_FILLABLE_FAIL_SIGNED',
  [FillableFailure.Protected]: 'PDF_EDITOR_FILLABLE_FAIL_PROTECTED',
  [FillableFailure.InvalidField]: 'PDF_EDITOR_FILLABLE_FAIL_FIELD',
  [FillableFailure.Failed]: 'PDF_EDITOR_FILLABLE_FAIL_OTHER',
};

/** The suffix of the downloaded copy's file name. */
export const FILLABLE_FILE_SUFFIX = 'fillable';
