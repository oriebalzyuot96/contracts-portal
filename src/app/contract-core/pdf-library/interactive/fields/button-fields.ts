/** Check boxes, radio groups and push buttons. */
import { PdfArray, PdfDict, PdfName } from '../../objects';
import { resolveAppearanceFont } from '../appearance-fonts';
import { widgetGeometry } from '../appearance';
import { FieldType } from '../../enums/interactive-field-type.enum';
import { textOf } from '../shared';
import { buildCheckAppearances } from '../widget-appearances';
import { PdfField, type PdfWidget } from './field';

const OFF = 'Off';

/** Shared by check boxes and radio groups: states, and appearances for widgets that have none. */
abstract class ButtonStateField extends PdfField {
  /** Gives widgets without on/off appearances a generated pair, the on state named by `onName`. */
  ensureStateAppearances(
    onName: (widget: PdfWidget, index: number) => string,
    radio: boolean
  ): void {
    const context = this.form.doc.context;
    this.widgets.forEach((widget, index) => {
      if (widget.onStates.length) return;
      const geometry = widgetGeometry(context, widget.dict);
      if (!geometry) return;
      const zapf = resolveAppearanceFont(
        context,
        this.form.defaultResources(false),
        'ZaDb',
        () => this.form.defaultResources(true)!
      ).font!;
      const caption = textOf(widget.dict.lookupMaybe('MK', PdfDict)?.lookup('CA'));
      const { on, off } = buildCheckAppearances(
        context,
        geometry,
        zapf,
        this.defaultAppearance().color,
        radio,
        caption
      );
      widget.dict.set('AP', context.obj({ N: { [onName(widget, index)]: on, [OFF]: off } }));
    });
  }
}

export class PdfCheckBox extends ButtonStateField {
  readonly type = FieldType.CheckBox;

  /** The state name that means checked (from the first widget's appearances; Yes when it has none). */
  get onValue(): string {
    for (const widget of this.widgets) if (widget.onStates.length) return widget.onStates[0];
    return 'Yes';
  }

  isChecked(): boolean {
    const value = this.rawValue();
    if (value instanceof PdfName) return value.value !== OFF && value.value !== '';
    return this.widgets.some(w => w.state !== undefined && w.state !== OFF);
  }

  getValue(): boolean {
    return this.isChecked();
  }

  check(): void {
    this.setChecked(true);
  }

  uncheck(): void {
    this.setChecked(false);
  }

  setChecked(on: boolean): void {
    this.ensureStateAppearances(() => 'Yes', false);
    const onValue = this.onValue;
    this.dict.set('V', PdfName.of(on ? onValue : OFF));
    for (const widget of this.widgets) {
      const own = widget.onStates.includes(onValue) ? onValue : (widget.onStates[0] ?? onValue);
      widget.setState(on ? own : OFF);
    }
  }

  override updateAppearances(): boolean {
    this.ensureStateAppearances(() => 'Yes', false);
    const on = this.isChecked();
    for (const widget of this.widgets) {
      if (!widget.state) widget.setState(on ? (widget.onStates[0] ?? OFF) : OFF);
    }
    return true;
  }
}

export class PdfRadioGroup extends ButtonStateField {
  readonly type = FieldType.RadioGroup;

  #opt(): string[] | undefined {
    const opt = this.inherited('Opt');
    if (!(opt instanceof PdfArray)) return undefined;
    return opt.asArray().map(item => textOf(this.form.doc.context.lookup(item)) ?? '');
  }

  #exportOf(widget: PdfWidget, index: number): string | undefined {
    return this.#opt()?.[index] ?? widget.onStates[0];
  }

  /** The export value of each widget: its /Opt entry, else its on-state name. */
  getOptions(): string[] {
    const out: string[] = [];
    this.widgets.forEach((widget, i) => {
      const value = this.#exportOf(widget, i);
      if (value !== undefined && !out.includes(value)) out.push(value);
    });
    return out;
  }

  getSelected(): string | undefined {
    const value = this.rawValue();
    const state =
      value instanceof PdfName
        ? value.value
        : this.widgets.find(w => w.state && w.state !== OFF)?.state;
    if (!state || state === OFF) return undefined;
    const index = this.widgets.findIndex(w => w.onStates.includes(state));
    return index >= 0 ? this.#exportOf(this.widgets[index], index) : state;
  }

  getValue(): string | undefined {
    return this.getSelected();
  }

  select(option: string): void {
    this.ensureStateAppearances((_, i) => String(i), true);
    const index = this.widgets.findIndex((w, i) => this.#exportOf(w, i) === option);
    if (index < 0) {
      throw new RangeError(
        `"${option}" is not an option of the radio group "${this.name}" (${this.getOptions().join(', ')})`
      );
    }
    const state = this.widgets[index].onStates[0];
    this.dict.set('V', PdfName.of(state));
    for (const widget of this.widgets)
      widget.setState(widget.onStates.includes(state) ? state : OFF);
  }

  clear(): void {
    this.dict.set('V', PdfName.of(OFF));
    for (const widget of this.widgets) widget.setState(OFF);
  }

  override updateAppearances(): boolean {
    this.ensureStateAppearances((_, i) => String(i), true);
    return true;
  }
}

export class PdfButton extends PdfField {
  readonly type = FieldType.Button;

  getValue(): undefined {
    return undefined;
  }

  get caption(): string | undefined {
    return textOf(this.widgets[0]?.dict.lookupMaybe('MK', PdfDict)?.lookup('CA'));
  }
}
