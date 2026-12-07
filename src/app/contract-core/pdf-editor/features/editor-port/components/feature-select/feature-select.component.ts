import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';
import { map, merge } from 'rxjs';
import { SelectComponent } from '../../../../../../shared/components/ui/select/select.component';
import type { SelectOption } from '../../../../../../shared/types/models/select.interfaces';
import type { FeatureSelectOption } from '../../../../types/editor-port-feature-select.types';

/**
 * The PDF library panels' dropdown: the app's `dc-select`, driven by a value and an event instead
 * of a form. Label it with a `<label for>` naming `inputId`. The list opens over the panel's
 * dialog, and Escape while it is open closes only the list.
 */
@Component({
  selector: 'dc-pdf-feature-select',
  imports: [SelectComponent],
  templateUrl: './feature-select.component.html',
  styleUrl: './feature-select.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeatureSelectComponent {
  private readonly translate = inject(TranslateService);

  readonly inputId = input.required<string>();
  readonly options = input.required<readonly FeatureSelectOption[]>();
  readonly value = input.required<string | number>();
  readonly disabled = input(false);
  readonly describedBy = input<string | null>(null);
  /** The value picked, as text, the way a native select reports it. */
  readonly picked = output<string>();

  private readonly translations = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(
      map(change => change.lang)
    )
  );
  protected readonly items = computed((): SelectOption[] => {
    this.translations();
    return this.options().map(option => ({
      id: option.value,
      name: String(this.translate.instant(option.key, option.params)),
    }));
  });
  protected readonly form = new FormGroup({
    value: new FormControl<string | number | null>(null),
  });

  constructor() {
    effect(() => {
      const value = this.value();
      const control = this.form.controls.value;
      if (control.value !== value) control.setValue(value, { emitEvent: false });
    });
    effect(() => {
      const control = this.form.controls.value;
      if (this.disabled() && control.enabled) control.disable();
      else if (!this.disabled() && control.disabled) control.enable();
    });
  }

  protected onChange(): void {
    const value = this.form.controls.value.value;
    if (value !== null) this.picked.emit(String(value));
  }
}
