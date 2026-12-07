/** Creating form fields: the field dictionaries, their widgets on the pages, and appearances. */
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfString,
  type PdfObject,
} from '../objects';
import type {
  CheckBoxOptions,
  ChoiceFieldOptions,
  CommonFieldOptions,
  RadioGroupOptions,
  RadioOption,
  TextFieldOptions,
  WidgetPlacement,
} from '../types/interactive-acroform.types';
import { quarterTurn } from './appearance';
import { resolveAppearanceFont } from './appearance-fonts';
import { AnnotationFlag } from '../enums/interactive-annotation-flag.enum';
import { BorderStyle } from '../enums/interactive-border-style.enum';
import { CheckStyle } from '../enums/interactive-check-style.enum';
import { FieldFlag } from '../enums/interactive-field-flag.enum';
import { WidgetRotation } from '../enums/interactive-widget-rotation.enum';
import type { PdfCheckBox, PdfRadioGroup } from './fields/button-fields';
import type { PdfChoiceField } from './fields/choice-fields';
import type { PdfField } from './fields/field';
import type { PdfTextField } from './fields/text-field';
import type { PdfForm } from './form';
import { colorComponents, pageAnnots, rectArray, textOf } from './shared';
import type { ParentSlot } from '../models/interactive-parent-slot.model';
/** The parent of a new field named `a.b.c`, creating the intermediate fields a and a.b. */
function parentFor(form: PdfForm, fullName: string): ParentSlot {
  const parts = fullName.split('.');
  if (parts.some(p => !p)) throw new Error(`"${fullName}" is not a valid field name`);
  if (form.getField(fullName)) throw new Error(`The form already has a field "${fullName}"`);
  const context = form.doc.context;
  const acroForm = form.acroForm(true)!;
  const arrayIn = (dict: PdfDict, key: string): PdfArray => {
    const existing = dict.lookupMaybe(key, PdfArray);
    if (existing) return existing;
    const created = context.obj([]);
    dict.set(key, created);
    return created;
  };
  let siblings: PdfArray = arrayIn(acroForm, 'Fields');
  let parent: PdfDict | undefined;
  let parentRef: PdfRef | undefined;
  for (const part of parts.slice(0, -1)) {
    let foundDict: PdfDict | undefined;
    let foundItem: PdfObject | undefined;
    for (const item of siblings.asArray()) {
      const dict = context.lookupMaybe(item, PdfDict);
      if (dict && textOf(dict.lookup('T')) === part) {
        foundDict = dict;
        foundItem = item;
        break;
      }
    }
    if (!foundDict) {
      foundDict = context.obj({ T: PdfString.of(part), Kids: [], Parent: parentRef });
      foundItem = context.register(foundDict);
      siblings.push(foundItem);
    }
    parent = foundDict;
    parentRef = foundItem instanceof PdfRef ? foundItem : undefined;
    siblings = arrayIn(foundDict, 'Kids');
  }
  return { parent, parentRef, partial: parts[parts.length - 1] };
}

function widgetDict(form: PdfForm, placement: WidgetPlacement): PdfDict {
  const context = form.doc.context;
  const page = form.doc.getPage(placement.page);
  const mk = context.obj({});
  if (placement.backgroundColor)
    mk.set('BG', context.obj(colorComponents(placement.backgroundColor)));
  if (placement.borderColor) mk.set('BC', context.obj(colorComponents(placement.borderColor)));
  const rotate = placement.rotate ?? quarterTurn(page.getRotation().angle);
  if (rotate !== WidgetRotation.None) mk.set('R', PdfNumber.of(rotate));
  return context.obj({
    Type: 'Annot',
    Subtype: 'Widget',
    Rect: rectArray(context, placement),
    P: page.ref,
    F: AnnotationFlag.Print,
    MK: mk,
    BS: { W: placement.borderWidth ?? (placement.borderColor ? 1 : 0), S: BorderStyle.Solid },
  });
}

function addField(
  form: PdfForm,
  fullName: string,
  entries: Record<string, PdfObject>,
  placements: readonly WidgetPlacement[],
  options: CommonFieldOptions
): PdfField {
  const context = form.doc.context;
  const { parent, parentRef, partial } = parentFor(form, fullName);
  const merged = placements.length === 1;
  const fieldDict = merged ? widgetDict(form, placements[0]) : context.obj({ Kids: [] });
  fieldDict.set('T', PdfString.of(partial));
  for (const [key, value] of Object.entries(entries)) fieldDict.set(key, value);
  if (options.tooltip) fieldDict.set('TU', PdfString.of(options.tooltip));
  let flags = fieldDict.number('Ff') ?? 0;
  if (options.readOnly) flags |= FieldFlag.ReadOnly;
  if (options.required) flags |= FieldFlag.Required;
  if (flags) fieldDict.set('Ff', PdfNumber.of(flags));
  if (parentRef) fieldDict.set('Parent', parentRef);
  const fieldRef = context.register(fieldDict);
  const widgets: [PdfRef, number][] = merged ? [[fieldRef, placements[0].page]] : [];
  if (!merged) {
    const kids = fieldDict.lookup('Kids', PdfArray);
    for (const placement of placements) {
      const widget = widgetDict(form, placement);
      widget.set('Parent', fieldRef);
      const ref = context.register(widget);
      kids.push(ref);
      widgets.push([ref, placement.page]);
    }
  }
  for (const [ref, page] of widgets) pageAnnots(form.doc.getPage(page), true)!.push(ref);
  const siblings = parent
    ? parent.lookup('Kids', PdfArray)
    : form.acroForm(true)!.lookup('Fields', PdfArray);
  siblings.push(fieldRef);
  form.invalidate();
  return form.getField(fullName)!;
}

function helveticaDa(form: PdfForm, size = 0): PdfString {
  const dr = form.defaultResources(true);
  resolveAppearanceFont(form.doc.context, dr, 'Helv', () => form.defaultResources(true)!);
  return PdfString.of(`/Helv ${size} Tf 0 g`);
}

export function createTextField(
  form: PdfForm,
  name: string,
  options: TextFieldOptions
): PdfTextField {
  let flags = 0;
  if (options.multiline) flags |= FieldFlag.Multiline;
  if (options.password) flags |= FieldFlag.Password;
  if (options.comb) flags |= FieldFlag.Comb;
  const entries: Record<string, PdfObject> = {
    FT: PdfName.of('Tx'),
    DA: helveticaDa(form, options.fontSize ?? 0),
  };
  if (flags) entries['Ff'] = PdfNumber.of(flags);
  if (options.maxLength !== undefined) entries['MaxLen'] = PdfNumber.of(options.maxLength);
  if (options.alignment !== undefined) entries['Q'] = PdfNumber.of(options.alignment);
  const field = addField(form, name, entries, [options], options) as PdfTextField;
  field.setText(options.value, { font: options.font });
  return field;
}

const PRINTABLE_ASCII = /^[\x21-\x7e]+$/;

export function createCheckBox(form: PdfForm, name: string, options: CheckBoxOptions): PdfCheckBox {
  const onValue = options.onValue ?? 'Yes';
  if (!PRINTABLE_ASCII.test(onValue) || onValue === 'Off') {
    throw new RangeError(
      `"${onValue}" cannot be a check box state name; use printable ASCII other than Off`
    );
  }
  const entries: Record<string, PdfObject> = {
    FT: PdfName.of('Btn'),
    DA: PdfString.of('/ZaDb 0 Tf 0 g'),
  };
  const field = addField(form, name, entries, [options], options) as PdfCheckBox;
  field.widgets[0].dict.lookup('MK', PdfDict).set('CA', PdfString.of(CheckStyle.Check));
  field.ensureStateAppearances(() => onValue, false);
  field.setChecked(options.checked ?? false);
  return field;
}

/**
 * A radio group. The buttons' states are named 0, 1, 2, ... and the values (any text, Arabic
 * included) are kept in /Opt, since state names are PDF names.
 */
export function createRadioGroup(
  form: PdfForm,
  name: string,
  buttons: readonly RadioOption[],
  options: RadioGroupOptions = {}
): PdfRadioGroup {
  if (!buttons.length) throw new Error('A radio group needs at least one button');
  const context = form.doc.context;
  const entries: Record<string, PdfObject> = {
    FT: PdfName.of('Btn'),
    Ff: PdfNumber.of(FieldFlag.Radio | FieldFlag.NoToggleToOff),
    DA: PdfString.of('/ZaDb 0 Tf 0 g'),
    Opt: context.obj(buttons.map(b => PdfString.of(b.value))),
  };
  const field = addField(form, name, entries, buttons, options) as PdfRadioGroup;
  field.widgets.forEach(widget =>
    widget.dict.lookup('MK', PdfDict).set('CA', PdfString.of(CheckStyle.Circle))
  );
  field.ensureStateAppearances((_, i) => String(i), true);
  if (options.selected !== undefined) field.select(options.selected);
  else field.clear();
  return field;
}

export function createChoiceField(
  form: PdfForm,
  name: string,
  options: ChoiceFieldOptions,
  combo: boolean
): PdfChoiceField {
  const context = form.doc.context;
  const opt = context.obj(
    options.options.map(o =>
      typeof o === 'string' || o.value === o.display
        ? PdfString.of(typeof o === 'string' ? o : o.value)
        : context.obj([PdfString.of(o.value), PdfString.of(o.display)])
    )
  );
  const flags = combo
    ? FieldFlag.Combo | (options.editable ? FieldFlag.Edit : 0)
    : options.multiSelect
      ? FieldFlag.MultiSelect
      : 0;
  const entries: Record<string, PdfObject> = {
    FT: PdfName.of('Ch'),
    Opt: opt,
    DA: helveticaDa(form, options.fontSize ?? 0),
  };
  if (flags) entries['Ff'] = PdfNumber.of(flags);
  const field = addField(form, name, entries, [options], options) as PdfChoiceField;
  if (options.selected !== undefined && options.selected.length)
    field.select(options.selected, { font: options.font });
  else field.updateAppearances({ font: options.font });
  return field;
}
