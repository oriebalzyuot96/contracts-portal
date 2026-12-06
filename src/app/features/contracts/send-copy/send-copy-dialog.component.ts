import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { DialogComponent } from '../../../shared/ui/dialog/dialog.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { EMAIL_PATTERN } from '../../../shared/validation';
import { ContractActionsService } from '../contract-actions.service';

@Component({
  selector: 'app-send-copy-dialog',
  imports: [DialogComponent, IconComponent, TranslatePipe],
  templateUrl: './send-copy-dialog.component.html',
  styleUrl: './send-copy-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SendCopyDialogComponent {
  protected readonly actions = inject(ContractActionsService);
  protected readonly contract = this.actions.sendCopyFor;
  protected readonly emails = signal<readonly string[]>([]);
  protected readonly draft = signal('');
  protected readonly error = signal(false);
  protected readonly submitted = signal(false);
  protected readonly empty = computed(() => this.submitted() && this.emails().length === 0);

  constructor() {
    effect(() => {
      if (this.contract()) {
        this.emails.set([]);
        this.draft.set('');
        this.error.set(false);
        this.submitted.set(false);
      }
    });
  }

  protected onInput(event: Event): void {
    this.draft.set((event.target as HTMLInputElement).value);
    this.error.set(false);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',' || event.key === ' ') {
      event.preventDefault();
      this.commit();
    } else if (event.key === 'Backspace' && !this.draft() && this.emails().length) {
      this.emails.update(list => list.slice(0, -1));
    }
  }

  protected commit(): boolean {
    const value = this.draft().trim().replace(/,$/, '');
    if (!value) return true;
    if (!EMAIL_PATTERN.test(value)) {
      this.error.set(true);
      return false;
    }
    if (!this.emails().includes(value)) this.emails.update(list => [...list, value]);
    this.draft.set('');
    return true;
  }

  protected remove(email: string): void {
    this.emails.update(list => list.filter(e => e !== email));
  }

  protected send(): void {
    this.submitted.set(true);
    if (!this.commit()) return;
    const c = this.contract();
    if (!c || this.emails().length === 0) return;
    this.actions.sendCopy(c, this.emails());
  }
}
