import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import {
  displayValue,
  FieldType,
  SignatureField,
  todayIso,
  validate,
} from '../../../engine/fields';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { FIELD_TYPE_LABEL } from '../../../shared/constants/field-ui.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { ChoiceList } from '../../../shared/ui/choice-list/choice-list.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { FillKind } from './enums/fill-kind.enum';
import { TextFieldType } from '../../../core/enums/text-field-type.enum';

const DATE_TYPES: readonly FieldType[] = ['SignDate', 'HijriDate'];
const INPUT_TYPES: Partial<Record<FieldType, TextFieldType>> = {
  Email: TextFieldType.Email,
  Mobile: TextFieldType.Tel,
};

/** Fills one field that takes typed or chosen values; signatures, stamps and images use the signature dialog. */
@Component({
  selector: 'dc-wce-fill-dialog',
  imports: [Button, ChoiceList, Dialog, Dropdown, TextField, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './fill-dialog.component.html',
  styleUrl: './fill-dialog.component.scss',
})
export class FillDialog {
  private readonly i18n = inject(I18nService);
  readonly field = input.required<SignatureField>();
  readonly done = output<SignatureField['value']>();
  readonly closed = output<void>();

  protected readonly Kind = FillKind;
  protected readonly draft = linkedSignal(() => {
    const f = this.field();
    const v = typeof f.value === 'string' ? f.value : '';
    return v || (this.kind() === FillKind.Date ? todayIso() : '');
  });

  protected readonly title = computed(
    () => this.field().label || this.i18n.t(FIELD_TYPE_LABEL[this.field().type])
  );
  protected readonly kind = computed(() => {
    const t = this.field().type;
    if (DATE_TYPES.includes(t)) return FillKind.Date;
    if (t === 'RadioGroup') return FillKind.Radio;
    if (t === 'MultiSelect') return FillKind.Multi;
    if (t === 'Dropdown') return FillKind.Dropdown;
    return FillKind.Text;
  });
  protected readonly inputType = computed(
    () => INPUT_TYPES[this.field().type] ?? TextFieldType.Text
  );
  protected readonly dir = computed(() => this.field().dir ?? 'auto');
  protected readonly options = computed<DropdownOption[]>(() =>
    (this.field().options ?? []).map(o => ({ value: o, label: o }))
  );
  protected readonly preview = computed(() =>
    displayValue({ ...this.field(), value: this.draft() })
  );
  protected readonly valid = computed(() => validate({ ...this.field(), value: this.draft() }));

  protected confirm() {
    this.done.emit(this.draft() || null);
  }
}
