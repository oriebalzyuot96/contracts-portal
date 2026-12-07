/** Field and widget dictionaries for each kind of field, with their appearance streams. */
import { ColorType } from '../enums/color-type.enum';
import type { PdfColor } from '../types/graphics.types';
import { PdfDict, PdfName, PdfNumber, PdfString, type PdfObject, type PdfRef } from '../objects';
import {
  checkboxAppearanceOps,
  radioAppearanceOps,
  signatureAppearanceOps,
} from './appearance-button';
import { appearanceStream, fontResources } from './appearance-common';
import { blankTextAppearanceOps, listAppearanceOps, textAppearanceOps } from './appearance-text';
import { FormFieldKind } from '../enums/form-builder-form-field-kind.enum';
import { FormTextAlign } from '../enums/form-builder-form-text-align.enum';
import type { CreatedField, FieldBuildContext, PlacedWidget } from '../types/form-builder-fields.types';
import { fieldFlags, isComb } from './flags';
import { defaultAppearance } from './fonts';
import type {
  CheckboxFieldSpec,
  ChoiceOptionSpec,
  DateFieldSpec,
  DropdownFieldSpec,
  FormFieldSpec,
  ListBoxFieldSpec,
  RadioGroupFieldSpec,
  SignatureFieldSpec,
  TextFieldSpec,
  TextStyleSpec,
  ViewRect,
} from '../types/form-builder.types';
import { viewRectToPdf } from './geometry';
import type { WidgetBox } from '../types/form-builder-geometry.types';

/** Annotation flag: print. */
const PRINT = 4;
const ON = 'Yes';
const OFF = 'Off';
const RTL_TEXT = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;
const NAME_SAFE = /^[A-Za-z0-9_-]{1,64}$/;

function components(color: PdfColor): number[] {
  if (color.type === ColorType.Grayscale) return [color.gray];
  if (color.type === ColorType.Cmyk) return [color.cyan, color.magenta, color.yellow, color.key];
  return [color.red, color.green, color.blue];
}

/** Whether a field's content is right-to-left: as the spec says, else judged from its text. */
export function isRtl(spec: { rtl?: boolean }, texts: readonly string[]): boolean {
  return spec.rtl ?? texts.some(text => RTL_TEXT.test(text));
}

/** State names of a radio group's buttons: the export values when they are safe names, else indices. */
export function radioStateNames(values: readonly string[]): string[] {
  const safe = values.every(value => NAME_SAFE.test(value) && value !== OFF);
  return safe ? [...values] : values.map((_, index) => String(index));
}

function widget(
  bc: FieldBuildContext,
  pageIndex: number,
  rect: ViewRect
): { dict: PdfDict; box: WidgetBox } {
  const context = bc.doc.context;
  const frame = bc.frameOf(pageIndex);
  const { x, y, width, height } = viewRectToPdf(frame, rect);
  const { borderColor, backgroundColor, borderWidth } = bc.style;
  const dict = context.obj({
    Type: 'Annot',
    Subtype: 'Widget',
    Rect: [x, y, x + width, y + height],
    P: bc.doc.getPage(pageIndex).ref,
    F: PRINT,
    MK: {
      R: frame.rotation || undefined,
      BC: borderColor && borderWidth > 0 ? components(borderColor) : undefined,
      BG: backgroundColor ? components(backgroundColor) : undefined,
    },
    BS: { W: borderColor ? borderWidth : 0, S: 'S' },
  });
  return { dict, box: { width: rect.width, height: rect.height, rotation: frame.rotation } };
}

function common(dict: PdfDict, spec: FormFieldSpec, name: string, type: string): void {
  dict.set('FT', PdfName.of(type));
  dict.set('T', PdfString.of(name));
  if (spec.tooltip) dict.set('TU', PdfString.of(spec.tooltip));
  const flags = fieldFlags(spec);
  if (flags) dict.set('Ff', PdfNumber.of(flags));
}

function single(
  bc: FieldBuildContext,
  spec: Exclude<FormFieldSpec, RadioGroupFieldSpec>,
  dict: PdfDict,
  sequence: number,
  drawn = true
): CreatedField {
  const ref = bc.doc.context.register(dict);
  const placed: PlacedWidget = {
    ref,
    pageIndex: spec.pageIndex,
    rect: spec.rect,
    tabIndex: spec.tabIndex,
    sequence,
  };
  return { ref, widgets: [placed], drawn };
}

function alignOf(spec: TextStyleSpec, rtl: boolean): FormTextAlign {
  return spec.align ?? (rtl ? FormTextAlign.Right : FormTextAlign.Left);
}

function textField(
  bc: FieldBuildContext,
  spec: TextFieldSpec | DateFieldSpec,
  name: string,
  sequence: number
): CreatedField {
  const context = bc.doc.context;
  const value = spec.value || spec.defaultValue || '';
  const texts = [value, spec.defaultValue ?? ''];
  const rtl = isRtl(spec, texts);
  const { font, drawable } = bc.fonts.choose(texts, rtl);
  const align = alignOf(spec, rtl);
  const size = spec.fontSize ?? 0;
  const { dict, box } = widget(bc, spec.pageIndex, spec.rect);
  common(dict, spec, name, 'Tx');
  dict.set('DA', PdfString.of(defaultAppearance(font, size, bc.textColor)));
  if (align !== FormTextAlign.Left) dict.set('Q', PdfNumber.of(align));
  if (value) dict.set('V', PdfString.of(value));
  if (spec.defaultValue) dict.set('DV', PdfString.of(spec.defaultValue));
  const text = spec.kind === FormFieldKind.Text ? spec : undefined;
  if (text?.maxLength !== undefined) dict.set('MaxLen', PdfNumber.of(text.maxLength));
  const ops = drawable
    ? textAppearanceOps(box, bc.style, value, {
        font,
        fontSize: size,
        color: bc.textColor,
        align,
        multiline: text?.multiline,
        password: text?.password,
        comb: text && isComb(text) ? text.maxLength : undefined,
      })
    : blankTextAppearanceOps(box, bc.style);
  dict.set(
    'AP',
    context.obj({ N: appearanceStream(context, box, ops, fontResources(context, font)) })
  );
  return single(bc, spec, dict, sequence, drawable);
}

const labelOf = (option: ChoiceOptionSpec) => option.label ?? option.value;

function optionArray(bc: FieldBuildContext, options: readonly ChoiceOptionSpec[]): PdfObject {
  return bc.doc.context.obj(
    options.map(option => [PdfString.of(option.value), PdfString.of(labelOf(option))])
  );
}

function choiceField(
  bc: FieldBuildContext,
  spec: DropdownFieldSpec | ListBoxFieldSpec,
  name: string,
  sequence: number
): CreatedField {
  const context = bc.doc.context;
  const labels = spec.options.map(labelOf);
  const dropdown = spec.kind === FormFieldKind.Dropdown ? spec : undefined;
  const selected = dropdown
    ? dropdown.selected === undefined
      ? []
      : [dropdown.selected]
    : [...((spec as ListBoxFieldSpec).selected ?? [])];
  const defaults = dropdown
    ? dropdown.defaultSelected === undefined
      ? []
      : [dropdown.defaultSelected]
    : [...((spec as ListBoxFieldSpec).defaultSelected ?? [])];
  const texts = [...labels, ...selected, ...defaults];
  const rtl = isRtl(spec, texts);
  const { font, drawable } = bc.fonts.choose(texts, rtl);
  const align = alignOf(spec, rtl);
  const size = spec.fontSize ?? 0;
  const { dict, box } = widget(bc, spec.pageIndex, spec.rect);
  common(dict, spec, name, 'Ch');
  dict.set('DA', PdfString.of(defaultAppearance(font, size, bc.textColor)));
  if (align !== FormTextAlign.Left) dict.set('Q', PdfNumber.of(align));
  dict.set('Opt', optionArray(bc, spec.options));
  const stored = (values: readonly string[]): PdfObject =>
    values.length === 1 ? PdfString.of(values[0]) : context.obj(values.map(v => PdfString.of(v)));
  if (selected.length) dict.set('V', stored(selected));
  if (defaults.length) dict.set('DV', stored(defaults));
  const indices = selected
    .map(value => spec.options.findIndex(option => option.value === value))
    .filter(index => index >= 0)
    .sort((a, b) => a - b);
  let ops: string[];
  if (!drawable) ops = blankTextAppearanceOps(box, bc.style);
  else if (dropdown) {
    const shown = spec.options.find(option => option.value === selected[0]);
    const text = shown ? labelOf(shown) : (selected[0] ?? '');
    ops = textAppearanceOps(box, bc.style, text, {
      font,
      fontSize: size,
      color: bc.textColor,
      align,
    });
  } else {
    if (indices.length && (spec as ListBoxFieldSpec).multiSelect)
      dict.set('I', context.obj(indices));
    ops = listAppearanceOps(box, bc.style, labels, {
      font,
      fontSize: size,
      color: bc.textColor,
      align,
      selected: new Set(indices),
    });
  }
  dict.set(
    'AP',
    context.obj({ N: appearanceStream(context, box, ops, fontResources(context, font)) })
  );
  return single(bc, spec, dict, sequence, drawable);
}

function stateAppearances(
  bc: FieldBuildContext,
  box: WidgetBox,
  onName: string,
  radio: boolean
): PdfDict {
  const context = bc.doc.context;
  const ops = (radio ? radioAppearanceOps : checkboxAppearanceOps)(box, bc.style, bc.textColor);
  return context.obj({
    N: {
      [onName]: appearanceStream(context, box, ops.on),
      [OFF]: appearanceStream(context, box, ops.off),
    },
  });
}

function checkbox(
  bc: FieldBuildContext,
  spec: CheckboxFieldSpec,
  name: string,
  sequence: number
): CreatedField {
  const { dict, box } = widget(bc, spec.pageIndex, spec.rect);
  common(dict, spec, name, 'Btn');
  const state = PdfName.of(spec.checked ? ON : OFF);
  dict.set('V', state);
  dict.set('AS', state);
  if (spec.defaultChecked !== undefined) dict.set('DV', PdfName.of(spec.defaultChecked ? ON : OFF));
  dict.set('AP', stateAppearances(bc, box, ON, false));
  return single(bc, spec, dict, sequence);
}

function radioGroup(
  bc: FieldBuildContext,
  spec: RadioGroupFieldSpec,
  name: string,
  sequence: number
): CreatedField {
  const context = bc.doc.context;
  const values = spec.options.map(option => option.value);
  const states = radioStateNames(values);
  const stateOf = (value: string | undefined) =>
    value === undefined ? OFF : (states[values.indexOf(value)] ?? OFF);
  const parent = context.obj({});
  common(parent, spec, name, 'Btn');
  parent.set('V', PdfName.of(stateOf(spec.selected)));
  if (spec.defaultSelected !== undefined)
    parent.set('DV', PdfName.of(stateOf(spec.defaultSelected)));
  if (states.some((state, index) => state !== values[index]))
    parent.set('Opt', context.obj(values.map(value => PdfString.of(value))));
  const ref = context.register(parent);
  const kids: PdfRef[] = [];
  const widgets: PlacedWidget[] = [];
  spec.options.forEach((option, index) => {
    const pageIndex = option.pageIndex ?? spec.pageIndex;
    const { dict, box } = widget(bc, pageIndex, option.rect);
    dict.set('Parent', ref);
    const tooltip = option.tooltip ?? spec.tooltip;
    if (tooltip) dict.set('TU', PdfString.of(tooltip));
    dict.set('AS', PdfName.of(option.value === spec.selected ? states[index] : OFF));
    dict.set('AP', stateAppearances(bc, box, states[index], true));
    const kid = context.register(dict);
    kids.push(kid);
    widgets.push({
      ref: kid,
      pageIndex,
      rect: option.rect,
      tabIndex: spec.tabIndex,
      sequence: sequence + index / (spec.options.length + 1),
    });
  });
  parent.set('Kids', context.obj(kids));
  return { ref, widgets, drawn: true };
}

function signature(
  bc: FieldBuildContext,
  spec: SignatureFieldSpec,
  name: string,
  sequence: number
): CreatedField {
  const context = bc.doc.context;
  const { dict, box } = widget(bc, spec.pageIndex, spec.rect);
  common(dict, spec, name, 'Sig');
  const ops = signatureAppearanceOps(box, bc.style);
  dict.set('AP', context.obj({ N: appearanceStream(context, box, ops) }));
  return single(bc, spec, dict, sequence);
}

/** Creates the field for a validated spec under the given (unique) name. */
export function createField(
  bc: FieldBuildContext,
  spec: FormFieldSpec,
  name: string,
  sequence: number
): CreatedField {
  switch (spec.kind) {
    case FormFieldKind.Text:
    case FormFieldKind.Date:
      return textField(bc, spec, name, sequence);
    case FormFieldKind.Dropdown:
    case FormFieldKind.ListBox:
      return choiceField(bc, spec, name, sequence);
    case FormFieldKind.Checkbox:
      return checkbox(bc, spec, name, sequence);
    case FormFieldKind.RadioGroup:
      return radioGroup(bc, spec, name, sequence);
    default:
      return signature(bc, spec, name, sequence);
  }
}
