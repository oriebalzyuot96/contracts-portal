import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { NotifyChannel } from '../../../core/data/data.enums';
import { User } from '../../../core/data/data.types';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { DialogComponent } from '../../../shared/ui/dialog/dialog.component';
import { DialogSize } from '../../../shared/ui/dialog/dialog.enums';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ToastService } from '../../../shared/ui/toast/toast.service';

/** Sends a password reset link by email or SMS, shown as two large choice cards. */
@Component({
  selector: 'app-reset-password',
  imports: [DialogComponent, IconComponent, TranslatePipe],
  templateUrl: './reset-password.component.html',
  styleUrl: './reset-password.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetPasswordComponent {
  readonly user = input<User | null>(null);
  readonly closed = output<void>();

  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  protected readonly size = DialogSize.Small;
  protected readonly Channel = NotifyChannel;
  protected readonly channel = signal<NotifyChannel>(NotifyChannel.Email);

  protected readonly maskedMobile = computed(() => {
    const m = this.user()?.mobile ?? '';
    return m.length > 4 ? `${m.slice(0, 3)}•••••${m.slice(-2)}` : m;
  });

  constructor() {
    effect(() => {
      if (this.user()) untracked(() => this.channel.set(NotifyChannel.Email));
    });
  }

  protected onKey(event: KeyboardEvent): void {
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const next = this.channel() === NotifyChannel.Email ? NotifyChannel.Sms : NotifyChannel.Email;
    this.channel.set(next);
    queueMicrotask(() => document.getElementById(`reset-${next}`)?.focus());
  }

  protected send(): void {
    const u = this.user();
    if (!u) return;
    const target = this.channel() === NotifyChannel.Email ? u.email : this.maskedMobile();
    this.toast.success(this.i18n.t('users.resetSent', { target }));
    this.closed.emit();
  }
}
