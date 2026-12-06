import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ContractType, OwnerCategory } from '../../../../../core/data/data.enums';
import { PortalStore } from '../../../../../core/data/portal-store.service';
import { I18nService } from '../../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../../core/i18n/translate.pipe';
import { DateFieldComponent } from '../../../../../shared/ui/date-field/date-field.component';
import { IconComponent } from '../../../../../shared/ui/icon/icon.component';
import { SegmentedComponent } from '../../../../../shared/ui/segmented/segmented.component';
import { SelectComponent } from '../../../../../shared/ui/select/select.component';
import { SelectOption } from '../../../../../shared/ui/select/select.types';
import { ContractFormState } from '../../contract-form.state';
import { FormStep } from '../../contract-form.types';

@Component({
  selector: 'app-basics-step',
  imports: [SelectComponent, SegmentedComponent, DateFieldComponent, IconComponent, TranslatePipe],
  templateUrl: './basics-step.component.html',
  styleUrl: './basics-step.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BasicsStepComponent {
  protected readonly state = inject(ContractFormState);
  private readonly store = inject(PortalStore);
  private readonly i18n = inject(I18nService);
  protected readonly m = this.state.model;
  protected readonly show = computed(() => this.state.showErrors(FormStep.Basics));
  protected readonly errors = this.state.basicsErrors;

  protected readonly typeOptions = computed<SelectOption<ContractType>[]>(() =>
    Object.values(ContractType).map(v => ({ value: v, label: this.i18n.t(`type.${v}`) })),
  );
  protected readonly categoryOptions = computed<SelectOption<OwnerCategory>[]>(() =>
    Object.values(OwnerCategory).map(v => ({ value: v, label: this.i18n.t(`category.${v}`) })),
  );
  protected readonly departmentOptions = computed<SelectOption<string>[]>(() =>
    this.store.departments().filter(d => d.active).map(d => ({ value: d.id, label: d.name, hint: d.code })),
  );

  protected err(field: string): boolean {
    return this.show() && !!this.errors()[field];
  }

  protected onText(field: 'fileName' | 'notes', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (field === 'fileName') this.state.patch({ fileName: value });
    else this.state.patch({ notes: value });
  }
}
