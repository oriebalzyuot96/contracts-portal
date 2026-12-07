/** The /Ff value of a field spec. */
import { FormFieldFlag } from '../enums/form-builder-form-field-flag.enum';
import { FormFieldKind } from '../enums/form-builder-form-field-kind.enum';
import type { FormFieldSpec } from '../types/form-builder.types';

export function fieldFlags(spec: FormFieldSpec): number {
  let flags = 0;
  if (spec.readOnly) flags |= FormFieldFlag.ReadOnly;
  if (spec.required) flags |= FormFieldFlag.Required;
  switch (spec.kind) {
    case FormFieldKind.Text:
      if (spec.multiline) flags |= FormFieldFlag.Multiline;
      if (spec.password) flags |= FormFieldFlag.Password;
      if (isComb(spec))
        flags |= FormFieldFlag.Comb | FormFieldFlag.DoNotScroll | FormFieldFlag.DoNotSpellCheck;
      break;
    case FormFieldKind.RadioGroup:
      flags |= FormFieldFlag.Radio;
      if (!spec.allowDeselect) flags |= FormFieldFlag.NoToggleToOff;
      break;
    case FormFieldKind.Dropdown:
      flags |= FormFieldFlag.Combo;
      if (spec.editable) flags |= FormFieldFlag.Edit;
      break;
    case FormFieldKind.ListBox:
      if (spec.multiSelect) flags |= FormFieldFlag.MultiSelect;
      break;
    default:
      break;
  }
  return flags >>> 0;
}

/** Comb applies to single-line, non-password text fields with a /MaxLen. */
export function isComb(spec: {
  comb?: boolean;
  maxLength?: number;
  multiline?: boolean;
  password?: boolean;
}): boolean {
  return !!spec.comb && spec.maxLength !== undefined && !spec.multiline && !spec.password;
}
