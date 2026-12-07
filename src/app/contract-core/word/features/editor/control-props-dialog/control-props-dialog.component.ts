import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  CHECKED_SYMBOLS,
  ControlCalendar,
  ControlKind,
  ControlLock,
  ControlOption,
  ControlProps,
  DATE_FORMATS,
  formatDate,
  UNCHECKED_SYMBOLS,
} from '../../../engine/content-controls';
import { Pos } from '../../../engine/model';
import { FormControlsService } from '../../../core/services/form-controls/form-controls.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

/** The date shown in the format previews. */
const SAMPLE_DATE = '2026-03-15';

/**
 * Word's Content Control Properties: title and tag, placeholder text, the items of a list
 * (display text and value, in order) with its default, the date format, calendar and language,
 * the check box symbols, and the lock that keeps the control from being deleted or edited.
 */
@Component({
  selector: 'dc-wce-control-props-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, IconButton, Segmented, TextField, TranslatePipe],
  templateUrl: './control-props-dialog.component.html',
  styleUrl: './control-props-dialog.component.scss',
})
export class ControlPropsDialog {
  readonly pos = input.required<Pos>();
  readonly kind = input.required<ControlKind>();
  readonly initial = input.required<ControlProps>();
  readonly closed = output<void>();
  private readonly controls = inject(FormControlsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  protected readonly props = linkedSignal(() => ({
    ...this.initial(),
    options: this.initial().options.map(o => ({ ...o })),
  }));

  protected readonly locks: DropdownOption<ControlLock>[] = [
    { value: ControlLock.Unlocked, label: this.t('WORD_EDITOR_CONTROL_LOCK_NONE') },
    { value: ControlLock.SdtLocked, label: this.t('WORD_EDITOR_CONTROL_LOCK_DELETE') },
    { value: ControlLock.ContentLocked, label: this.t('WORD_EDITOR_CONTROL_LOCK_EDIT') },
    { value: ControlLock.SdtContentLocked, label: this.t('WORD_EDITOR_CONTROL_LOCK_BOTH') },
  ];
  protected readonly listKinds: SegmentOption<boolean>[] = [
    {
      value: false,
      label: this.t('WORD_EDITOR_CONTROL_DROPDOWN_LIST'),
      testId: 'control-kind-list',
    },
    { value: true, label: this.t('WORD_EDITOR_CONTROL_COMBO_BOX'), testId: 'control-kind-combo' },
  ];
  protected readonly calendars: SegmentOption<ControlCalendar>[] = [
    {
      value: ControlCalendar.Gregorian,
      label: this.t('WORD_EDITOR_CONTROL_GREGORIAN'),
      testId: 'control-cal-gregorian',
    },
    {
      value: ControlCalendar.Hijri,
      label: this.t('WORD_EDITOR_CONTROL_HIJRI'),
      testId: 'control-cal-hijri',
    },
  ];
  protected readonly langs: SegmentOption[] = [
    { value: 'ar-SA', label: this.t('WORD_EDITOR_CONTROL_LANG_AR'), testId: 'control-lang-ar' },
    { value: 'en-GB', label: this.t('WORD_EDITOR_CONTROL_LANG_EN'), testId: 'control-lang-en' },
  ];
  protected readonly checkedSymbols: SegmentOption[] = CHECKED_SYMBOLS.map((s, i) => ({
    value: s,
    label: s,
    testId: 'control-on-' + i,
  }));
  protected readonly uncheckedSymbols: SegmentOption[] = UNCHECKED_SYMBOLS.map((s, i) => ({
    value: s,
    label: s,
    testId: 'control-off-' + i,
  }));

  protected readonly formats = computed<DropdownOption[]>(() => {
    const p = this.props();
    const locale = p.lang.toLowerCase().startsWith('ar') ? 'ar' : 'en';
    return DATE_FORMATS.map(f => ({
      value: f,
      label: `${formatDate(SAMPLE_DATE, f, locale, p.calendar)}  (${f})`,
    }));
  });
  protected readonly defaults = computed<DropdownOption[]>(() => [
    { value: '', label: this.t('WORD_EDITOR_CONTROL_NO_DEFAULT') },
    ...this.props()
      .options.filter(o => o.text.trim())
      .map(o => ({ value: o.value || o.text, label: o.text })),
  ]);
  protected readonly preview = computed(() => {
    const p = this.props();
    return formatDate(
      SAMPLE_DATE,
      p.dateFormat,
      p.lang.toLowerCase().startsWith('ar') ? 'ar' : 'en',
      p.calendar
    );
  });

  protected set(change: Partial<ControlProps>): void {
    this.props.update(p => ({ ...p, ...change }));
  }

  protected setOption(i: number, change: Partial<ControlOption>): void {
    this.props.update(p => {
      const options = p.options.map((o, k) => (k === i ? { ...o, ...change } : o));
      const was = p.options[i];
      // A default that pointed at this item follows its new value.
      const defaultValue =
        change.value !== undefined && p.defaultValue === (was.value || was.text)
          ? change.value
          : p.defaultValue;
      return { ...p, options, defaultValue };
    });
  }

  protected addOption(): void {
    const n = this.props().options.length + 1;
    const text = this.t('WORD_EDITOR_CONTROL_ITEM_N', { n });
    this.props.update(p => ({ ...p, options: [...p.options, { text, value: text }] }));
  }

  protected removeOption(i: number): void {
    this.props.update(p => {
      const gone = p.options[i];
      return {
        ...p,
        options: p.options.filter((_, k) => k !== i),
        defaultValue: p.defaultValue === gone.value ? '' : p.defaultValue,
      };
    });
  }

  protected moveOption(i: number, step: -1 | 1): void {
    const j = i + step;
    this.props.update(p => {
      if (j < 0 || j >= p.options.length) return p;
      const options = [...p.options];
      [options[i], options[j]] = [options[j], options[i]];
      return { ...p, options };
    });
  }

  protected apply(): void {
    this.controls.applyProperties(this.pos(), this.props());
  }
}
