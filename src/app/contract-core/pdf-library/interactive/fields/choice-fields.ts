/** Combo boxes and list boxes. */
import { PdfArray, PdfString } from '../../objects';
import type { AppearanceOptions, ChoiceOption } from '../../types/interactive-acroform.types';
import { widgetGeometry } from '../appearance';
import { FieldFlag } from '../../enums/interactive-field-flag.enum';
import { FieldType } from '../../enums/interactive-field-type.enum';
import { textOf } from '../shared';
import { buildListAppearance, buildTextAppearance } from '../widget-appearances';
import { valueText } from './field';
import { TextAppearanceField } from './text-appearance-field';

const MAX_OPTIONS = 100_000;

export abstract class PdfChoiceField extends TextAppearanceField {
  getOptions(): ChoiceOption[] {
    const opt = this.inherited('Opt');
    if (!(opt instanceof PdfArray)) return [];
    const context = this.form.doc.context;
    return opt
      .asArray()
      .slice(0, MAX_OPTIONS)
      .map(item => {
        const resolved = context.lookup(item);
        if (resolved instanceof PdfArray) {
          const value = textOf(resolved.lookup(0)) ?? '';
          return { value, display: textOf(resolved.lookup(1)) ?? value };
        }
        const text = textOf(resolved) ?? '';
        return { value: text, display: text };
      });
  }

  isMultiSelect(): boolean {
    return this.hasFlag(FieldFlag.MultiSelect);
  }

  getSelected(): string[] {
    const value = this.rawValue();
    if (value instanceof PdfArray) {
      return value.asArray().map(item => textOf(this.form.doc.context.lookup(item)) ?? '');
    }
    const text = valueText(value);
    return text === undefined ? [] : [text];
  }

  getValue(): string[] {
    return this.getSelected();
  }

  protected allowsOtherValues(): boolean {
    return false;
  }

  /** Selects one value or (multi-select lists) several; values must be options unless the combo box is editable. */
  select(values: string | readonly string[], options?: AppearanceOptions): boolean {
    const list = typeof values === 'string' ? [values] : [...values];
    if (list.length > 1 && !this.isMultiSelect()) {
      throw new RangeError(`"${this.name}" does not allow several selections`);
    }
    const known = this.getOptions();
    if (!this.allowsOtherValues()) {
      const unknown = list.find(value => !known.some(o => o.value === value));
      if (unknown !== undefined)
        throw new RangeError(`"${unknown}" is not an option of "${this.name}"`);
    }
    const context = this.form.doc.context;
    if (!list.length) this.dict.delete('V');
    else if (list.length === 1) this.dict.set('V', PdfString.of(list[0]));
    else this.dict.set('V', context.obj(list.map(v => PdfString.of(v))));
    const indices = list
      .map(v => known.findIndex(o => o.value === v))
      .filter(i => i >= 0)
      .sort((a, b) => a - b);
    if (indices.length && this.isMultiSelect()) this.dict.set('I', context.obj(indices));
    else this.dict.delete('I');
    return this.updateAppearances(options);
  }

  clear(): void {
    this.dict.delete('V');
    this.dict.delete('I');
    this.updateAppearances();
  }

  protected displayOf(value: string): string {
    return this.getOptions().find(o => o.value === value)?.display ?? value;
  }
}

export class PdfComboBox extends PdfChoiceField {
  readonly type = FieldType.ComboBox;

  isEditable(): boolean {
    return this.hasFlag(FieldFlag.Edit);
  }

  protected override allowsOtherValues(): boolean {
    return this.isEditable();
  }

  override updateAppearances(options?: AppearanceOptions): boolean {
    const selected = this.getSelected()[0];
    const text = selected === undefined ? '' : this.displayOf(selected);
    const context = this.form.doc.context;
    return this.applyAppearance(text, options, (da, font, widget) =>
      buildTextAppearance(context, widgetGeometry(context, widget.dict)!, da, font, text, {
        alignment: this.explicitAlignment(),
      })
    );
  }
}

export class PdfListBox extends PdfChoiceField {
  readonly type = FieldType.ListBox;

  override updateAppearances(options?: AppearanceOptions): boolean {
    const all = this.getOptions();
    const selected = new Set(
      this.getSelected()
        .map(v => all.findIndex(o => o.value === v))
        .filter(i => i >= 0)
    );
    const displays = all.map(o => o.display);
    const top = this.dict.number('TI') ?? 0;
    const context = this.form.doc.context;
    return this.applyAppearance(displays.join(''), options, (da, font, widget) =>
      buildListAppearance(
        context,
        widgetGeometry(context, widget.dict)!,
        da,
        font,
        displays,
        selected,
        top,
        this.explicitAlignment()
      )
    );
  }
}
