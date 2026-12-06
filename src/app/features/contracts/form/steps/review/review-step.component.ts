import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { PortalStore } from '../../../../../core/data/portal-store.service';
import { I18nService } from '../../../../../core/i18n/i18n.service';
import { AppDatePipe, MoneyPipe, TranslatePipe } from '../../../../../core/i18n/translate.pipe';
import { CheckboxComponent } from '../../../../../shared/ui/checkbox/checkbox.component';
import { IconComponent } from '../../../../../shared/ui/icon/icon.component';
import { ContractFormState } from '../../contract-form.state';
import { FormStep, RecipientForm } from '../../contract-form.types';

@Component({
  selector: 'app-review-step',
  imports: [CheckboxComponent, IconComponent, TranslatePipe, AppDatePipe, MoneyPipe],
  templateUrl: './review-step.component.html',
  styleUrl: './review-step.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewStepComponent {
  readonly consent = input(false);
  readonly consentError = input(false);
  readonly consentChange = output<boolean>();

  protected readonly state = inject(ContractFormState);
  private readonly store = inject(PortalStore);
  private readonly i18n = inject(I18nService);
  protected readonly m = this.state.model;
  protected readonly Step = FormStep;

  protected readonly department = computed(() => this.store.department(this.m().departmentId ?? '')?.name ?? '—');
  protected readonly typeLabel = computed(() => {
    const t = this.m().type;
    return t ? this.i18n.t(`type.${t}`) : '—';
  });
  protected readonly amount = computed(() => Number(this.m().promissoryAmount));
  protected readonly categoryLabel = computed(() => this.i18n.t(`category.${this.m().category}`));
  protected readonly signLabel = computed(() => this.i18n.t(`sign.${this.m().signMethod}`));
  protected readonly orderLabel = computed(() => this.i18n.t(`order.${this.m().signingOrder}`));
  protected readonly invalidSteps = computed(() =>
    [FormStep.Basics, FormStep.Documents, FormStep.Recipients, FormStep.Settings].filter(s => !this.state.stepValid()[s]),
  );

  protected roleLabel(r: RecipientForm): string {
    return this.i18n.t(`role.${r.role}`);
  }

  protected kindLabel(r: RecipientForm): string {
    return this.i18n.t(`kind.${r.kind}`);
  }

  protected stepLabel(step: FormStep): string {
    return this.i18n.t(`wizard.${step}`);
  }

  protected edit(step: FormStep): void {
    this.state.goTo(step);
  }
}
