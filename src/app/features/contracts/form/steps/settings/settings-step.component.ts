import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ReminderMethod, SignMethod } from '../../../../../core/data/data.enums';
import { ApprovalReminder, ExpiryReminder } from '../../../../../core/data/data.types';
import { I18nService } from '../../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../../core/i18n/translate.pipe';
import { DateFieldComponent } from '../../../../../shared/ui/date-field/date-field.component';
import { IconComponent } from '../../../../../shared/ui/icon/icon.component';
import { SegmentedComponent } from '../../../../../shared/ui/segmented/segmented.component';
import { SelectComponent } from '../../../../../shared/ui/select/select.component';
import { SelectOption } from '../../../../../shared/ui/select/select.types';
import { SwitchComponent } from '../../../../../shared/ui/switch/switch.component';
import { ContractFormState } from '../../contract-form.state';
import { FormStep } from '../../contract-form.types';

@Component({
  selector: 'app-settings-step',
  imports: [SegmentedComponent, SelectComponent, SwitchComponent, DateFieldComponent, IconComponent, TranslatePipe],
  templateUrl: './settings-step.component.html',
  styleUrl: './settings-step.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsStepComponent {
  protected readonly state = inject(ContractFormState);
  private readonly i18n = inject(I18nService);
  protected readonly m = this.state.model;
  protected readonly show = computed(() => this.state.showErrors(FormStep.Settings));

  protected readonly signOptions = computed<SelectOption<SignMethod>[]>(() =>
    Object.values(SignMethod).map(v => ({ value: v, label: this.i18n.t(`sign.${v}`) })),
  );
  protected readonly methodOptions = computed<SelectOption<ReminderMethod>[]>(() =>
    Object.values(ReminderMethod).map(v => ({ value: v, label: this.i18n.t(`method.${v}`) })),
  );
  protected readonly daysOptions = computed<SelectOption<number>[]>(() =>
    [7, 14, 30, 60, 90].map(n => ({ value: n, label: this.i18n.t('reminder.days', { count: n }) })),
  );
  protected readonly repeatOptions = computed<SelectOption<number>[]>(() =>
    [1, 3, 7, 14].map(n => ({ value: n, label: this.i18n.t('reminder.everyDays', { count: n }) })),
  );
  protected readonly hoursOptions = computed<SelectOption<number>[]>(() =>
    [12, 24, 48, 72, 120].map(n => ({ value: n, label: this.i18n.t('reminder.hours', { count: n }) })),
  );

  protected expiry(partial: Partial<ExpiryReminder>): void {
    this.state.patch({ expiryReminder: { ...this.m().expiryReminder, ...partial } });
  }

  protected approval(partial: Partial<ApprovalReminder>): void {
    this.state.patch({ approvalReminder: { ...this.m().approvalReminder, ...partial } });
  }

  protected onAmount(event: Event): void {
    this.state.patch({ promissoryAmount: (event.target as HTMLInputElement).value.replace(/[^\d.]/g, '') });
  }

  protected err(field: string): boolean {
    return this.show() && !!this.state.settingsErrors()[field];
  }
}
