import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { NotifyChannel } from '../../../core/data/data.enums';
import { User } from '../../../core/data/data.types';
import { PortalStore } from '../../../core/data/portal-store.service';
import { TranslationKey } from '../../../core/i18n/en';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Language } from '../../../core/i18n/i18n.enums';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { DialogComponent } from '../../../shared/ui/dialog/dialog.component';
import { DialogVariant } from '../../../shared/ui/dialog/dialog.enums';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SegmentedComponent } from '../../../shared/ui/segmented/segmented.component';
import { SelectComponent } from '../../../shared/ui/select/select.component';
import { SelectOption } from '../../../shared/ui/select/select.types';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { EMAIL_PATTERN, SAUDI_MOBILE_PATTERN } from '../../../shared/validation';

interface UserFormModel {
  name: string;
  email: string;
  mobile: string;
  roleId: string | null;
  departmentId: string | null;
  notify: NotifyChannel;
}

type FormField = 'name' | 'email' | 'mobile' | 'roleId' | 'departmentId';

const EMPTY: UserFormModel = { name: '', email: '', mobile: '', roleId: null, departmentId: null, notify: NotifyChannel.Email };

/** Add or edit a user in a side drawer. `user` null with `open` true means "add". */
@Component({
  selector: 'app-user-form',
  imports: [DialogComponent, SelectComponent, SegmentedComponent, IconComponent, TranslatePipe],
  templateUrl: './user-form.component.html',
  styleUrl: './user-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserFormComponent {
  readonly open = input(false);
  readonly user = input<User | null>(null);
  readonly closed = output<void>();

  private readonly store = inject(PortalStore);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  protected readonly drawer = DialogVariant.Drawer;
  protected readonly model = signal<UserFormModel>({ ...EMPTY });
  protected readonly submitted = signal(false);

  protected readonly roleOptions = computed<SelectOption<string>[]>(() =>
    this.store.roles().map(r => ({ value: r.id, label: this.i18n.lang() === Language.Ar ? r.nameAr : r.name })),
  );
  protected readonly departmentOptions = computed<SelectOption<string>[]>(() =>
    this.store.departments().filter(d => d.active || d.id === this.user()?.departmentId).map(d => ({ value: d.id, label: d.name, hint: d.code })),
  );
  protected readonly notifyOptions = computed<SelectOption<NotifyChannel>[]>(() => [
    { value: NotifyChannel.Email, label: this.i18n.t('users.viaEmail') },
    { value: NotifyChannel.Sms, label: this.i18n.t('users.viaSms') },
  ]);

  protected readonly errors = computed<Partial<Record<FormField, TranslationKey>>>(() => {
    const m = this.model();
    const e: Partial<Record<FormField, TranslationKey>> = {};
    if (!m.name.trim()) e.name = 'validation.required';
    else if (m.name.trim().length < 3) e.name = 'validation.min3';
    if (!m.email.trim()) e.email = 'validation.required';
    else if (!EMAIL_PATTERN.test(m.email.trim())) e.email = 'validation.email';
    else if (this.store.emailTaken(m.email, this.user()?.id)) e.email = 'validation.emailTaken';
    if (!m.mobile.trim()) e.mobile = 'validation.required';
    else if (!SAUDI_MOBILE_PATTERN.test(m.mobile.trim())) e.mobile = 'validation.mobile';
    if (!m.roleId) e.roleId = 'validation.required';
    if (!m.departmentId) e.departmentId = 'validation.required';
    return e;
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const u = this.user();
      untracked(() => {
        this.submitted.set(false);
        this.model.set(
          u ? { name: u.name, email: u.email, mobile: u.mobile, roleId: u.roleId, departmentId: u.departmentId, notify: NotifyChannel.Email } : { ...EMPTY },
        );
      });
    });
  }

  protected err(field: FormField): boolean {
    return this.submitted() && !!this.errors()[field];
  }

  protected patch(partial: Partial<UserFormModel>): void {
    this.model.update(m => ({ ...m, ...partial }));
  }

  protected onText(field: 'name' | 'email' | 'mobile', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (field === 'name') this.patch({ name: value });
    else if (field === 'email') this.patch({ email: value });
    else this.patch({ mobile: value.replace(/\D/g, '') });
  }

  protected save(): void {
    this.submitted.set(true);
    if (Object.keys(this.errors()).length) {
      queueMicrotask(() => document.querySelector<HTMLElement>('.user-form [aria-invalid="true"]')?.focus());
      return;
    }
    const m = this.model();
    const editing = this.user();
    const saved = this.store.saveUser(
      { name: m.name.trim(), email: m.email.trim(), mobile: m.mobile.trim(), roleId: m.roleId ?? '', departmentId: m.departmentId ?? '' },
      editing?.id,
    );
    if (editing) this.toast.success(this.i18n.t('users.updated', { name: saved.name }));
    else this.toast.success(this.i18n.t(m.notify === NotifyChannel.Email ? 'users.invitedEmail' : 'users.invitedSms', { name: saved.name }));
    this.closed.emit();
  }
}
