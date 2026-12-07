/** Maps a field of the PDF editor's model to a builder spec. */
import type { EditorFieldLike } from '../types/form-builder-editor-mapping.types';
import { FormFieldKind } from '../enums/form-builder-form-field-kind.enum';
import type { FormFieldSpec, RadioOptionSpec, ViewRect } from '../types/form-builder.types';

/** The editor's `FieldType` values that become form fields, and the kind each becomes. */
const KIND_BY_EDITOR_TYPE: ReadonlyMap<string, FormFieldKind> = new Map([
  ['Text', FormFieldKind.Text],
  ['Email', FormFieldKind.Text],
  ['FullName', FormFieldKind.Text],
  ['Mobile', FormFieldKind.Text],
  ['JobTitle', FormFieldKind.Text],
  ['Company', FormFieldKind.Text],
  ['HijriDate', FormFieldKind.Date],
  ['SignDate', FormFieldKind.Date],
  ['Checkbox', FormFieldKind.Checkbox],
  ['RadioGroup', FormFieldKind.RadioGroup],
  ['Dropdown', FormFieldKind.Dropdown],
  ['Signature', FormFieldKind.Signature],
  ['Initials', FormFieldKind.Initials],
]);

const textOf = (value: EditorFieldLike['value']): string | undefined =>
  typeof value === 'string'
    ? value || undefined
    : typeof value === 'number'
      ? String(value)
      : undefined;

/** One button per option, stacked in equal rows of the group's rectangle, at its leading edge. */
function radioOptions(field: EditorFieldLike, rect: ViewRect): RadioOptionSpec[] {
  const options = field.options ?? [];
  const row = rect.height / Math.max(1, options.length);
  const side = Math.min(row, rect.width);
  return options.map((value, index) => ({
    value,
    rect: {
      x: field.isRTL ? rect.x + rect.width - side : rect.x,
      y: rect.y + index * row + (row - side) / 2,
      width: side,
      height: side,
    },
  }));
}

/**
 * The builder spec for an editor field, or undefined for the editor types that are not form
 * fields (stamps, images, barcodes, QR codes). The editor places fields in PDF points on the
 * displayed page from its top-left corner, which is the builder's {@link ViewRect}; `immutable`
 * becomes read-only and the description (or a date's format) the tooltip.
 */
export function fromEditorField(field: EditorFieldLike): FormFieldSpec | undefined {
  const kind = KIND_BY_EDITOR_TYPE.get(field.type);
  if (kind === undefined) return undefined;
  const rect: ViewRect = {
    x: field.position.x,
    y: field.position.y,
    width: field.size.width,
    height: field.size.height,
  };
  const base = {
    id: field.id,
    pageIndex: field.page,
    tooltip: field.description || field.format || undefined,
    required: field.required || undefined,
    readOnly: field.immutable || undefined,
    rtl: field.isRTL,
  };
  const fontSize = field.formatting?.fontSize;
  const style = { fontSize: fontSize !== undefined && fontSize > 0 ? fontSize : undefined };
  const value = textOf(field.value);
  const defaultValue = field.defaultValue || undefined;
  const options = (field.options ?? []).map(option => ({ value: option }));
  switch (kind) {
    case FormFieldKind.Text: {
      const limit = field.characterLimit;
      const maxLength = limit !== undefined && limit > 0 ? Math.floor(limit) : undefined;
      return { ...base, ...style, kind, rect, value, defaultValue, maxLength };
    }
    case FormFieldKind.Date:
      return { ...base, ...style, kind, rect, value, defaultValue };
    case FormFieldKind.Checkbox:
      return { ...base, kind, rect, checked: field.checked ?? field.value === true };
    case FormFieldKind.RadioGroup:
      return {
        ...base,
        kind,
        options: radioOptions(field, rect),
        selected: value !== undefined && field.options?.includes(value) ? value : undefined,
      };
    case FormFieldKind.Dropdown:
      return {
        ...base,
        ...style,
        kind,
        rect,
        options,
        selected: value !== undefined && field.options?.includes(value) ? value : undefined,
      };
    case FormFieldKind.Signature:
    case FormFieldKind.Initials:
      return { ...base, kind, rect };
    default:
      return undefined;
  }
}
