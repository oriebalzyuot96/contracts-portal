import { PdfNumber, PdfString } from '../../objects';
import type { AppearanceOptions } from '../../types/interactive-acroform.types';
import { widgetGeometry } from '../appearance';
import { FieldFlag } from '../../enums/interactive-field-flag.enum';
import { FieldType } from '../../enums/interactive-field-type.enum';
import { buildTextAppearance } from '../widget-appearances';
import { valueText } from './field';
import { TextAppearanceField } from './text-appearance-field';

export class PdfTextField extends TextAppearanceField {
  readonly type = FieldType.Text;

  getText(): string | undefined {
    return valueText(this.rawValue());
  }

  getValue(): string | undefined {
    return this.getText();
  }

  get maxLength(): number | undefined {
    const value = this.inherited('MaxLen');
    return value instanceof PdfNumber && value.value >= 0 ? value.value : undefined;
  }

  isMultiline(): boolean {
    return this.hasFlag(FieldFlag.Multiline);
  }

  isPassword(): boolean {
    return this.hasFlag(FieldFlag.Password);
  }

  isComb(): boolean {
    return (
      this.hasFlag(FieldFlag.Comb) &&
      this.maxLength !== undefined &&
      !this.hasFlag(FieldFlag.Multiline) &&
      !this.hasFlag(FieldFlag.Password) &&
      !this.hasFlag(FieldFlag.FileSelect)
    );
  }

  /**
   * Sets the value and regenerates the appearance. Returns false when the value is stored but its
   * appearance is left to the viewer (NeedAppearances set, a warning recorded on the form).
   */
  setText(text: string | undefined, options?: AppearanceOptions): boolean {
    const value = text ?? '';
    const max = this.maxLength;
    if (max !== undefined && [...value].length > max) {
      throw new RangeError(`"${this.name}" takes at most ${max} characters`);
    }
    if (text === undefined) this.dict.delete('V');
    else this.dict.set('V', PdfString.of(value));
    this.dict.delete('RV');
    return this.updateAppearances(options);
  }

  override updateAppearances(options?: AppearanceOptions): boolean {
    const text = this.getText() ?? '';
    const context = this.form.doc.context;
    return this.applyAppearance(text, options, (da, font, widget) => {
      const geometry = widgetGeometry(context, widget.dict)!;
      return buildTextAppearance(context, geometry, da, font, text, {
        multiline: this.isMultiline(),
        comb: this.isComb() ? this.maxLength : undefined,
        password: this.isPassword(),
        alignment: this.explicitAlignment(),
      });
    });
  }
}
