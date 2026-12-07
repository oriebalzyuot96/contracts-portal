import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { SelectComponent as PortalSelectComponent } from '../../../ui/select/select.component';
import { SelectOption as PortalOption } from '../../../ui/select/select.types';
import type { SelectOption, SelectPrimitive } from '../../../types/models/select.interfaces';

type Key = string | number;

/**
 * The editors' `dc-select`, drawn with the portal's custom select. It reads and writes the control
 * named `formControlName` inside `parentForm`, and options carry `id` and `name` (or the keys
 * named by `bindValue` and `bindLabel`).
 */
@Component({
  selector: 'dc-select',
  imports: [PortalSelectComponent],
  template: `
    <app-select
      [class]="ngClassExp()"
      [options]="options()"
      [value]="value()"
      [ariaLabel]="ariaLabel()"
      [disabled]="disabled()"
      [compact]="true"
      [attr.id]="inputId()"
      [attr.aria-describedby]="ariaDescribedBy()"
      (valueChange)="pick($event)"
    />
  `,
  styles: ':host { display: block; } app-select { inline-size: 100%; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectComponent {
  readonly parentForm = input<FormGroup | null>(null);
  readonly formControlName = input('');
  readonly items = input<readonly SelectOption[]>([]);
  readonly bindValue = input('id');
  readonly bindLabel = input('name');
  readonly inputId = input<string | null>(null);
  readonly ariaDescribedBy = input<string | null>(null);
  readonly ariaLabel = input('');
  readonly ngClassExp = input('');
  readonly appendTo = input<string | null>(null);
  readonly hideLabel = input(false);
  readonly clearable = input(true);
  readonly searchable = input(true);
  readonly showCustomSearch = input(false);
  readonly virtualScroll = input(false);
  readonly change = output<SelectOption | null>();

  private readonly destroyRef = inject(DestroyRef);
  protected readonly value = signal<Key | null>(null);
  protected readonly disabled = signal(false);

  protected readonly options = computed<PortalOption<Key>[]>(() =>
    this.items().map(item => ({
      value: item[this.bindValue()] as Key,
      label: String(item[this.bindLabel()] ?? ''),
    })),
  );

  constructor() {
    effect(onCleanup => {
      const control = this.parentForm()?.get(this.formControlName());
      if (!control) return;
      const sync = () => {
        this.value.set((control.value as Key | null) ?? null);
        this.disabled.set(control.disabled);
      };
      sync();
      const sub = control.valueChanges.subscribe(sync);
      const status = control.statusChanges.subscribe(sync);
      onCleanup(() => {
        sub.unsubscribe();
        status.unsubscribe();
      });
    });
    this.destroyRef.onDestroy(() => this.value.set(null));
  }

  protected pick(next: Key | null): void {
    const control = this.parentForm()?.get(this.formControlName());
    control?.setValue(next as SelectPrimitive);
    this.value.set(next);
    this.change.emit(this.items().find(item => item[this.bindValue()] === next) ?? null);
  }
}
