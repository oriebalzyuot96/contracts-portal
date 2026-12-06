import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { DialogComponent } from '../dialog/dialog.component';
import { DialogSize } from '../dialog/dialog.enums';
import { IconComponent } from '../icon/icon.component';
import { ConfirmService } from './confirm.service';

const MIN_REASON = 5;

@Component({
  selector: 'app-confirm-host',
  imports: [DialogComponent, IconComponent, TranslatePipe],
  templateUrl: './confirm-host.component.html',
  styleUrl: './confirm-host.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmHostComponent {
  protected readonly service = inject(ConfirmService);
  protected readonly size = DialogSize.Small;
  protected readonly reason = signal('');
  protected readonly touched = signal(false);
  protected readonly minReason = MIN_REASON;
  protected readonly reasonInvalid = computed(
    () => !!this.service.pending()?.reasonLabel && this.reason().trim().length < MIN_REASON,
  );

  constructor() {
    effect(() => {
      if (this.service.pending()) {
        this.reason.set('');
        this.touched.set(false);
      }
    });
  }

  protected confirm(): void {
    this.touched.set(true);
    if (this.reasonInvalid()) return;
    this.service.settle({ confirmed: true, reason: this.reason().trim() });
  }

  protected cancel(): void {
    this.service.settle({ confirmed: false, reason: '' });
  }

  protected onInput(event: Event): void {
    this.reason.set((event.target as HTMLTextAreaElement).value);
  }
}
