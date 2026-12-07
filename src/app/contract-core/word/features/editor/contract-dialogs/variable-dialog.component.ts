import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ContractToolsService } from '../../../core/services/contract-tools/contract-tools.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import {
  AmountFormat,
  DateCalendarKind,
  formatValue,
  newVariable,
  sampleValue,
  validateValue,
  VARIABLE_TYPES,
  VariableSpec,
  VariableType,
} from '../../../engine/variables';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';
import {
  AMOUNT_FORMAT_LABELS,
  VARIABLE_ERROR_LABELS,
  VARIABLE_TYPE_LABELS,
} from '../../../shared/constants/variable-labels.constants';

const AMOUNT_FORMATS: AmountFormat[] = [
  AmountFormat.Grouped,
  AmountFormat.Plain,
  AmountFormat.WordsAr,
  AmountFormat.WordsEn,
];

/**
 * A placeholder's variable settings: type, required, default, help and format. Saved in the .docx
 * as a document variable; keeping them in the server's template model needs server support.
 */
@Component({
  selector: 'dc-wce-variable-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, Dropdown, Segmented, TextField, Textarea, TranslatePipe],
  templateUrl: './variable-dialog.component.html',
  styleUrls: ['../insert-dialogs/insert-dialogs.scss', './contract-dialogs.scss'],
})
export class VariableDialog {
  readonly key = input.required<string>();
  readonly closed = output<void>();
  protected readonly tools = inject(ContractToolsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  /** Read once per key, so a save from elsewhere does not wipe what is being typed here. */
  private readonly saved = computed(() => {
    const key = this.key();
    return untracked(() => this.tools.spec(key));
  });
  private readonly initial = computed(() => this.saved() ?? newVariable(this.key()));

  protected readonly existing = computed(() => !!this.saved());
  protected readonly type = linkedSignal<VariableType>(() => this.initial().type);
  protected readonly calendar = linkedSignal<DateCalendarKind>(() => this.initial().calendar);
  protected readonly required = linkedSignal(() => this.initial().required);
  protected readonly defaultValue = linkedSignal(() => this.initial().defaultValue);
  protected readonly help = linkedSignal(() => this.initial().help);
  protected readonly format = linkedSignal(() => this.initial().format);
  protected readonly options = linkedSignal(() => this.initial().options.join('\n'));

  protected readonly typeOptions: DropdownOption<VariableType>[] = VARIABLE_TYPES.map(v => ({
    value: v,
    label: this.t(VARIABLE_TYPE_LABELS[v]),
    testId: 'var-type-' + v,
  }));
  protected readonly calendarOptions: SegmentOption<DateCalendarKind>[] = [
    {
      value: DateCalendarKind.Gregorian,
      label: this.t('WORD_EDITOR_VAR_GREGORIAN'),
      testId: 'var-gregorian',
    },
    { value: DateCalendarKind.Hijri, label: this.t('WORD_EDITOR_VAR_HIJRI'), testId: 'var-hijri' },
  ];
  protected readonly amountOptions: DropdownOption[] = AMOUNT_FORMATS.map(f => ({
    value: f,
    label: this.t(AMOUNT_FORMAT_LABELS[f]),
    testId: 'var-format-' + f,
  }));

  protected readonly spec = computed<VariableSpec>(() => ({
    key: this.key(),
    type: this.type(),
    calendar: this.calendar(),
    required: this.required(),
    defaultValue: this.defaultValue().trim(),
    help: this.help().trim(),
    format:
      this.type() === VariableType.Amount || this.type() === VariableType.Date ? this.format() : '',
    options:
      this.type() === VariableType.List
        ? this.options()
            .split('\n')
            .map(o => o.trim())
            .filter(Boolean)
        : [],
  }));
  /** A default that does not fit the type, as a message key. */
  protected readonly defaultError = computed(() => {
    const s = this.spec();
    const e = s.defaultValue ? validateValue({ ...s, required: false }, s.defaultValue) : null;
    return e ? VARIABLE_ERROR_LABELS[e] : null;
  });
  protected readonly sample = computed(() => formatValue(this.spec(), sampleValue(this.spec())));

  protected setType(type: VariableType) {
    this.type.set(type);
    this.format.set(newVariable(this.key(), type).format);
  }

  protected save() {
    if (this.defaultError()) return;
    this.tools.saveVariable(this.spec(), this.key());
    this.closed.emit();
  }

  protected remove() {
    this.tools.saveVariable(null, this.key());
    this.closed.emit();
  }
}
