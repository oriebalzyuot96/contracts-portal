/** Checks field specs against the limits and the document before anything is written. */
import { FormBuilderErrorCode } from '../enums/form-builder-error-code.enum';
import { FormFieldKind } from '../enums/form-builder-form-field-kind.enum';
import { FormBuilderError } from './errors';
import type {
  ChoiceOptionSpec,
  FormFieldSpec,
  RadioGroupFieldSpec,
  ViewRect,
} from '../types/form-builder.types';
import { assertViewRect } from './geometry';
import type { PageFrame } from '../types/form-builder-geometry.types';
import { FORM_BUILDER_LIMITS } from '../constants/form-builder-3.constants';

const length = (text: string) => Array.from(text).length;

function fail(code: FormBuilderErrorCode, message: string, id?: string): never {
  throw new FormBuilderError(code, message, id);
}

function checkText(
  value: unknown,
  what: string,
  id: string,
  max: number,
  code: FormBuilderErrorCode
): void {
  if (value === undefined) return;
  if (typeof value !== 'string')
    fail(FormBuilderErrorCode.InvalidValue, `${what} must be text`, id);
  if (value.length > max * 2 || length(value) > max)
    fail(code, `${what} is longer than ${max} characters`, id);
}

const checkValue = (value: unknown, what: string, id: string) =>
  checkText(value, what, id, FORM_BUILDER_LIMITS.maxValueLength, FormBuilderErrorCode.ValueTooLong);

const checkTooltip = (value: unknown, id: string) =>
  checkText(
    value,
    'the tooltip',
    id,
    FORM_BUILDER_LIMITS.maxTooltipLength,
    FormBuilderErrorCode.TooltipTooLong
  );

function checkOptionCount(options: readonly unknown[], id: string): void {
  if (!Array.isArray(options) || !options.length)
    fail(FormBuilderErrorCode.InvalidOptions, 'at least one option is needed', id);
  if (options.length > FORM_BUILDER_LIMITS.maxOptions)
    fail(
      FormBuilderErrorCode.TooManyOptions,
      `${options.length} options exceed the limit of ${FORM_BUILDER_LIMITS.maxOptions}`,
      id
    );
}

function checkUnique(values: readonly string[], id: string): void {
  if (new Set(values).size !== values.length)
    fail(FormBuilderErrorCode.InvalidOptions, 'option values must be unique', id);
}

function checkChoices(options: readonly ChoiceOptionSpec[], id: string): string[] {
  checkOptionCount(options, id);
  for (const option of options) {
    checkValue(option?.value, 'an option value', id);
    if (option.value === undefined)
      fail(FormBuilderErrorCode.InvalidOptions, 'an option has no value', id);
    checkValue(option.label, 'an option label', id);
  }
  const values = options.map(option => option.value);
  checkUnique(values, id);
  return values;
}

function checkSelected(selected: string | undefined, values: readonly string[], id: string): void {
  if (selected !== undefined && !values.includes(selected))
    fail(FormBuilderErrorCode.InvalidValue, `"${selected}" is not one of the options`, id);
}

function checkMaxLength(
  spec: { maxLength?: number; comb?: boolean; value?: string },
  id: string
): void {
  const max = spec.maxLength;
  if (max === undefined) {
    if (spec.comb) fail(FormBuilderErrorCode.InvalidMaxLength, 'a comb field needs maxLength', id);
    return;
  }
  if (!Number.isInteger(max) || max < 1 || max > FORM_BUILDER_LIMITS.maxMaxLength)
    fail(
      FormBuilderErrorCode.InvalidMaxLength,
      `maxLength must be a whole number from 1 to ${FORM_BUILDER_LIMITS.maxMaxLength}`,
      id
    );
  if (spec.value !== undefined && length(spec.value) > max)
    fail(FormBuilderErrorCode.ValueTooLong, `the value is longer than maxLength (${max})`, id);
}

function checkFontSize(size: number | undefined, id: string): void {
  if (size !== undefined && (!Number.isFinite(size) || size < 0 || size > 1000))
    fail(FormBuilderErrorCode.InvalidValue, 'fontSize must be from 0 to 1000', id);
}

function checkRadio(spec: RadioGroupFieldSpec, rect: (rect: ViewRect, page: number) => void): void {
  checkOptionCount(spec.options, spec.id);
  for (const option of spec.options) {
    checkValue(option?.value, 'an option value', spec.id);
    if (!option.value) fail(FormBuilderErrorCode.InvalidOptions, 'an option has no value', spec.id);
    checkTooltip(option.tooltip, spec.id);
    rect(option.rect, option.pageIndex ?? spec.pageIndex);
  }
  const values = spec.options.map(option => option.value);
  checkUnique(values, spec.id);
  checkSelected(spec.selected, values, spec.id);
  checkSelected(spec.defaultSelected, values, spec.id);
}

/**
 * Throws a {@link FormBuilderError} for the first spec that breaks a limit or cannot be placed.
 * `frameOf` gives the frame of a page, or undefined when the page does not exist.
 */
export function validateSpecs(
  specs: readonly FormFieldSpec[],
  frameOf: (pageIndex: number) => PageFrame | undefined
): void {
  if (!Array.isArray(specs)) fail(FormBuilderErrorCode.InvalidValue, 'the fields must be a list');
  if (specs.length > FORM_BUILDER_LIMITS.maxFields)
    fail(
      FormBuilderErrorCode.TooManyFields,
      `${specs.length} fields exceed the limit of ${FORM_BUILDER_LIMITS.maxFields}`
    );
  const ids = new Set<string>();
  for (const spec of specs) {
    const id = spec?.id;
    if (typeof id !== 'string' || !id)
      fail(FormBuilderErrorCode.InvalidValue, 'every field needs a non-empty id');
    if (ids.has(id)) fail(FormBuilderErrorCode.DuplicateId, 'the id is used by another field', id);
    ids.add(id);
    const rect = (value: ViewRect, pageIndex: number) => {
      const frame = Number.isInteger(pageIndex) && pageIndex >= 0 ? frameOf(pageIndex) : undefined;
      if (!frame) fail(FormBuilderErrorCode.PageOutOfRange, `page ${pageIndex} does not exist`, id);
      assertViewRect(value, frame, id);
    };
    checkText(
      spec.name,
      'the name',
      id,
      FORM_BUILDER_LIMITS.maxValueLength,
      FormBuilderErrorCode.InvalidName
    );
    checkTooltip(spec.tooltip, id);
    if (spec.tabIndex !== undefined && !Number.isFinite(spec.tabIndex))
      fail(FormBuilderErrorCode.InvalidValue, 'tabIndex must be a number', id);
    if (spec.kind === FormFieldKind.RadioGroup) {
      checkRadio(spec, rect);
      continue;
    }
    rect(spec.rect, spec.pageIndex);
    switch (spec.kind) {
      case FormFieldKind.Text:
        checkValue(spec.value, 'the value', id);
        checkValue(spec.defaultValue, 'the default value', id);
        checkMaxLength(spec, id);
        checkFontSize(spec.fontSize, id);
        break;
      case FormFieldKind.Date:
        checkValue(spec.value, 'the value', id);
        checkValue(spec.defaultValue, 'the default value', id);
        checkFontSize(spec.fontSize, id);
        break;
      case FormFieldKind.Dropdown: {
        const values = checkChoices(spec.options, id);
        checkValue(spec.selected, 'the selected value', id);
        checkValue(spec.defaultSelected, 'the default value', id);
        if (!spec.editable) {
          checkSelected(spec.selected, values, id);
          checkSelected(spec.defaultSelected, values, id);
        }
        checkFontSize(spec.fontSize, id);
        break;
      }
      case FormFieldKind.ListBox: {
        const values = checkChoices(spec.options, id);
        for (const list of [spec.selected ?? [], spec.defaultSelected ?? []]) {
          if (!Array.isArray(list))
            fail(FormBuilderErrorCode.InvalidValue, 'the selection must be a list', id);
          if (list.length > 1 && !spec.multiSelect)
            fail(FormBuilderErrorCode.InvalidValue, 'the list takes one selection', id);
          for (const value of list) checkSelected(value, values, id);
          checkUnique(list, id);
        }
        checkFontSize(spec.fontSize, id);
        break;
      }
      case FormFieldKind.Checkbox:
      case FormFieldKind.Signature:
      case FormFieldKind.Initials:
        break;
      default:
        fail(FormBuilderErrorCode.InvalidValue, 'the field kind is not supported', id);
    }
  }
}
