import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Department } from '../../../core/data/data.types';
import { PortalStore } from '../../../core/data/portal-store.service';
import { TranslationKey } from '../../../core/i18n/en';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { DialogComponent } from '../../../shared/ui/dialog/dialog.component';
import { DialogSize } from '../../../shared/ui/dialog/dialog.enums';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ToastService } from '../../../shared/ui/toast/toast.service';

const CODE_PATTERN = /^[A-Z0-9-]{2,10}$/;

@Component({
  selector: 'app-department-form',
  imports: [DialogComponent, IconComponent, TranslatePipe],
  templateUrl: './department-form.component.html',
  styleUrl: './department-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DepartmentFormComponent {
  readonly open = input(false);
  readonly department = input<Department | null>(null);
  readonly closed = output<void>();

  private readonly store = inject(PortalStore);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  protected readonly size = DialogSize.Small;
  protected readonly name = signal('');
  protected readonly code = signal('');
  protected readonly submitted = signal(false);

  protected readonly errors = computed(() => {
    const e: { name?: TranslationKey; code?: TranslationKey } = {};
    const name = this.name().trim();
    const code = this.code().trim();
    if (!name) e.name = 'validation.required';
    else if (name.length < 2) e.name = 'validation.min2';
    if (!code) e.code = 'validation.required';
    else if (!CODE_PATTERN.test(code)) e.code = 'validation.code';
    else if (this.store.codeTaken(code, this.department()?.id)) e.code = 'validation.codeTaken';
    return e;
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const d = this.department();
      untracked(() => {
        this.submitted.set(false);
        this.name.set(d?.name ?? '');
        this.code.set(d?.code ?? '');
      });
    });
  }

  protected onName(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
  }

  protected onCode(event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = input.value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    input.value = value;
    this.code.set(value);
  }

  protected save(): void {
    this.submitted.set(true);
    const e = this.errors();
    if (e.name || e.code) {
      queueMicrotask(() => document.querySelector<HTMLElement>('.department-form [aria-invalid="true"]')?.focus());
      return;
    }
    const editing = this.department();
    const saved = this.store.saveDepartment({ name: this.name().trim(), code: this.code().trim() }, editing?.id);
    this.toast.success(this.i18n.t(editing ? 'departments.updated' : 'departments.created', { name: saved.name }));
    this.closed.emit();
  }
}
