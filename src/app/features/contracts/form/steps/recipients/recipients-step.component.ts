import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal } from '@angular/core';
import { RecipientKind, RecipientRole, SigningOrder, UserStatus } from '../../../../../core/data/data.enums';
import { PortalStore } from '../../../../../core/data/portal-store.service';
import { TranslationKey } from '../../../../../core/i18n/en';
import { I18nService } from '../../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../../../shared/ui/icon/icon.component';
import { SegmentedComponent } from '../../../../../shared/ui/segmented/segmented.component';
import { SelectComponent } from '../../../../../shared/ui/select/select.component';
import { SelectOption } from '../../../../../shared/ui/select/select.types';
import { ContractFormState, newRecipientId } from '../../contract-form.state';
import { FormStep, RecipientForm } from '../../contract-form.types';

type RecipientField = 'name' | 'idNumber' | 'email' | 'mobile';

@Component({
  selector: 'app-recipients-step',
  imports: [SegmentedComponent, SelectComponent, IconComponent, TranslatePipe],
  templateUrl: './recipients-step.component.html',
  styleUrl: './recipients-step.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecipientsStepComponent {
  protected readonly state = inject(ContractFormState);
  private readonly store = inject(PortalStore);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly list = computed(() => this.state.model().recipients);
  protected readonly show = computed(() => this.state.showErrors(FormStep.Recipients));
  protected readonly colleague = signal<string | null>(null);
  protected readonly Kind = RecipientKind;

  protected readonly orderOptions = computed<SelectOption<SigningOrder>[]>(() =>
    Object.values(SigningOrder).map(v => ({ value: v, label: this.i18n.t(`order.${v}`) })),
  );
  protected readonly kindOptions = computed<SelectOption<RecipientKind>[]>(() =>
    Object.values(RecipientKind).map(v => ({ value: v, label: this.i18n.t(`kind.${v}`) })),
  );
  protected readonly roleOptions = computed<SelectOption<RecipientRole>[]>(() =>
    Object.values(RecipientRole).map(v => ({ value: v, label: this.i18n.t(`role.${v}`), hint: this.i18n.t(`roleHint.${v}`) })),
  );
  protected readonly colleagueOptions = computed<SelectOption<string>[]>(() => {
    const used = new Set(this.list().map(r => r.email.toLowerCase()));
    return this.store
      .users()
      .filter(u => u.status === UserStatus.Active)
      .map(u => ({ value: u.id, label: u.name, hint: this.store.department(u.departmentId)?.name, disabled: used.has(u.email.toLowerCase()) }));
  });

  protected err(id: string, field: RecipientField): boolean {
    return this.show() && !!this.state.recipientErrors()[id]?.[field];
  }

  protected errKey(id: string, field: RecipientField): TranslationKey | undefined {
    return this.state.recipientErrors()[id]?.[field];
  }

  protected add(kind: RecipientKind): void {
    const r: RecipientForm = { id: newRecipientId(), kind, role: RecipientRole.Signer, name: '', idNumber: '', email: '', mobile: '' };
    this.state.patch({ recipients: [...this.list(), r] });
    this.focusLast();
  }

  protected addColleague(userId: string | null): void {
    const u = userId ? this.store.user(userId) : undefined;
    if (!u) return;
    const r: RecipientForm = {
      id: newRecipientId(),
      kind: RecipientKind.Individual,
      role: RecipientRole.Approver,
      name: u.name,
      idNumber: `10${u.mobile.slice(2)}`,
      email: u.email,
      mobile: u.mobile,
    };
    this.state.patch({ recipients: [...this.list(), r] });
    this.colleague.set(null);
  }

  protected onField(id: string, field: RecipientField, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.state.patchRecipient(id, { [field]: value } as Pick<RecipientForm, RecipientField>);
  }

  protected move(index: number, delta: number): void {
    const list = [...this.list()];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    this.state.patch({ recipients: list });
  }

  protected remove(id: string): void {
    this.state.patch({ recipients: this.list().filter(r => r.id !== id) });
  }

  private focusLast(): void {
    queueMicrotask(() => {
      const inputs = this.host.nativeElement.querySelectorAll<HTMLInputElement>('.recipient:last-child input');
      inputs[0]?.focus();
    });
  }
}
