import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ContractStatus } from '../../../core/data/data.enums';
import { PortalStore } from '../../../core/data/portal-store.service';
import { TranslationKey } from '../../../core/i18n/en';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ConfirmService } from '../../../shared/ui/confirm/confirm.service';
import { EmptyStateComponent } from '../../../shared/ui/empty-state/empty-state.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { IconName } from '../../../shared/ui/icon/icon.types';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { ContractFormState } from './contract-form.state';
import { FORM_STEPS, FormStep } from './contract-form.types';
import { BasicsStepComponent } from './steps/basics/basics-step.component';
import { DocumentsStepComponent } from './steps/documents/documents-step.component';
import { FieldsStepComponent } from './steps/fields/fields-step.component';
import { RecipientsStepComponent } from './steps/recipients/recipients-step.component';
import { ReviewStepComponent } from './steps/review/review-step.component';
import { SettingsStepComponent } from './steps/settings/settings-step.component';

interface StepMeta {
  id: FormStep;
  label: TranslationKey;
  hint: TranslationKey;
  icon: IconName;
}

const STEP_META: readonly StepMeta[] = [
  { id: FormStep.Basics, label: 'wizard.basics', hint: 'wizard.basicsHint', icon: 'file' },
  { id: FormStep.Documents, label: 'wizard.documents', hint: 'wizard.documentsHint', icon: 'upload' },
  { id: FormStep.Recipients, label: 'wizard.recipients', hint: 'wizard.recipientsHint', icon: 'users' },
  { id: FormStep.Fields, label: 'wizard.fields', hint: 'wizard.fieldsHint', icon: 'edit' },
  { id: FormStep.Settings, label: 'wizard.settings', hint: 'wizard.settingsHint', icon: 'sliders' },
  { id: FormStep.Review, label: 'wizard.review', hint: 'wizard.reviewHint', icon: 'check' },
];

@Component({
  selector: 'app-contract-form',
  imports: [
    RouterLink,
    IconComponent,
    EmptyStateComponent,
    BasicsStepComponent,
    DocumentsStepComponent,
    RecipientsStepComponent,
    FieldsStepComponent,
    SettingsStepComponent,
    ReviewStepComponent,
    TranslatePipe,
  ],
  providers: [ContractFormState],
  templateUrl: './contract-form.component.html',
  styleUrl: './contract-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContractFormComponent {
  /** Bound from the route parameter when editing. */
  readonly id = input<string>();

  protected readonly state = inject(ContractFormState);
  private readonly store = inject(PortalStore);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);

  protected readonly Step = FormStep;
  protected readonly steps = STEP_META;
  protected readonly consent = signal(false);
  protected readonly consentError = signal(false);
  protected readonly leaving = signal(false);

  protected readonly existing = computed(() => {
    const id = this.id();
    return id ? this.store.contract(id) : undefined;
  });
  protected readonly notFound = computed(() => !!this.id() && !this.existing());
  protected readonly editable = computed(() => {
    const c = this.existing();
    return !c || c.status === ContractStatus.Draft || c.status === ContractStatus.Rejected;
  });
  protected readonly resubmitting = computed(() => this.existing()?.status === ContractStatus.Rejected);
  protected readonly heading = computed<TranslationKey>(() => {
    if (this.resubmitting()) return 'wizard.resubmitTitle';
    return this.existing() ? 'wizard.editTitle' : 'wizard.newTitle';
  });
  protected readonly isLast = computed(() => this.state.index() === FORM_STEPS.length - 1);
  protected readonly current = computed(() => STEP_META[this.state.index()]);
  /** The editors need the width, so the step list shrinks to its numbers while fields are prepared. */
  protected readonly rail = computed(() => this.state.step() === FormStep.Fields);

  constructor() {
    effect(() => {
      const c = this.existing();
      const id = this.id();
      untracked(() => {
        if (c) this.state.load(c);
        else if (!id) this.state.reset(this.store.currentUser()?.departmentId ?? null);
      });
    });
  }

  /** Read by the unsaved-changes guard. */
  hasUnsavedChanges(): boolean {
    return this.state.dirty() && !this.leaving();
  }

  async confirmLeave(): Promise<boolean> {
    const answer = await this.confirm.ask({
      heading: this.i18n.t('wizard.leaveTitle'),
      text: this.i18n.t('wizard.leaveText'),
      confirmLabel: this.i18n.t('wizard.leaveConfirm'),
      danger: true,
    });
    return answer.confirmed;
  }

  protected stepState(step: FormStep): 'done' | 'current' | 'error' | 'todo' {
    if (step === this.state.step()) return 'current';
    if (this.state.showErrors(step) && !this.state.stepValid()[step]) return 'error';
    if (this.state.visited().has(step) && this.state.stepValid()[step]) return 'done';
    return 'todo';
  }

  protected canJump(step: FormStep): boolean {
    return this.state.visited().has(step) || FORM_STEPS.indexOf(step) <= this.state.index();
  }

  protected jump(step: FormStep): void {
    if (!this.canJump(step)) return;
    this.state.goTo(step);
    this.scrollTop();
  }

  protected next(): void {
    const step = this.state.step();
    this.state.markAttempted(step);
    if (!this.state.stepValid()[step]) {
      this.focusFirstError();
      return;
    }
    this.state.goTo(FORM_STEPS[this.state.index() + 1]);
    this.scrollTop();
  }

  protected back(): void {
    if (this.state.index() === 0) return;
    this.state.goTo(FORM_STEPS[this.state.index() - 1]);
    this.scrollTop();
  }

  protected saveDraft(): void {
    const m = this.state.model();
    if (!m.fileName.trim()) {
      this.state.goTo(FormStep.Basics);
      this.state.markAttempted(FormStep.Basics);
      this.focusFirstError();
      this.toast.error(this.i18n.t('wizard.nameNeeded'));
      return;
    }
    const saved = this.store.saveDraft(this.state.toDraft(this.store.currentUser()?.id ?? ''), this.existing()?.id);
    this.state.dirty.set(false);
    this.toast.success(this.i18n.t('toast.draftSaved'));
    if (!this.existing()) {
      this.leaving.set(true);
      void this.router.navigate(['/contracts', saved.id, 'edit'], { replaceUrl: true });
    }
  }

  protected async send(): Promise<void> {
    for (const step of FORM_STEPS) this.state.markAttempted(step);
    const firstInvalid = FORM_STEPS.find(s => !this.state.stepValid()[s]);
    if (firstInvalid) {
      this.state.goTo(firstInvalid);
      this.focusFirstError();
      this.toast.error(this.i18n.t('wizard.fixFirst'));
      return;
    }
    if (!this.consent()) {
      this.consentError.set(true);
      return;
    }
    const saved = this.store.saveDraft(this.state.toDraft(this.store.currentUser()?.id ?? ''), this.existing()?.id);
    this.store.send(saved.id);
    this.leaving.set(true);
    this.toast.success(this.i18n.t('toast.sent', { name: saved.fileName }));
    await this.router.navigate(['/contracts', saved.id]);
  }

  protected setConsent(on: boolean): void {
    this.consent.set(on);
    if (on) this.consentError.set(false);
  }

  private focusFirstError(): void {
    queueMicrotask(() => {
      const el = this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]');
      el?.focus();
      el?.scrollIntoView({ block: 'center' });
    });
  }

  private scrollTop(): void {
    this.document.defaultView?.scrollTo({ top: 0 });
    queueMicrotask(() => {
      const root = this.host.nativeElement;
      root.querySelector<HTMLElement>('.steps__item[aria-current="step"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      root.querySelector<HTMLElement>('.step-title')?.focus({ preventScroll: true });
    });
  }
}
