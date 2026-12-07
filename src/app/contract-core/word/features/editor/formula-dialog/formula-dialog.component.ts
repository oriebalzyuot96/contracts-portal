import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { TableFormulaService } from '../../../core/services/table-formula/table-formula.service';
import { FORMULA_FUNCTIONS, isFormulaError } from '../../../engine/formula';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

/** Word's number pictures for a formula's result; the empty one shows the number as it is. */
const PICTURES = ['', '0', '0.00', '#,##0', '#,##0.00', '0%'];

/**
 * Word's Formula dialog: the formula, a number format and a list of functions to paste. The
 * result shows as it is typed, worked out over the table the caret is in.
 */
@Component({
  selector: 'dc-wce-formula-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, TextField, TranslatePipe],
  templateUrl: './formula-dialog.component.html',
  styleUrl: './formula-dialog.component.scss',
})
export class FormulaDialog {
  readonly formula = input.required<string>();
  readonly closed = output<void>();
  private readonly formulas = inject(TableFormulaService);
  private readonly i18n = inject(I18nService);

  protected readonly expr = linkedSignal(() => this.formula());
  protected readonly picture = signal('');
  protected readonly pictures: DropdownOption<string>[] = PICTURES.map(value => ({
    value,
    label: value || this.i18n.t('WORD_EDITOR_FORMULA_FORMAT_NONE'),
    testId: `formula-format-${value || 'none'}`,
  }));
  protected readonly functions: DropdownOption<string>[] = FORMULA_FUNCTIONS.map(name => ({
    value: name,
    label: `${name}()`,
    testId: `formula-fn-${name.toLowerCase()}`,
  }));
  protected readonly result = computed(() => this.formulas.preview(this.expr(), this.picture() || null));
  protected readonly failed = computed(() => isFormulaError(this.result()));

  /** Pastes a function at the end of the formula, with its brackets ready for the arguments. */
  protected paste(name: string): void {
    const now = this.expr().trim();
    this.expr.set(`${now || '='}${now.length > 1 && !/[=(,+\-*/^&<>]$/.test(now) ? '+' : ''}${name}()`);
  }

  protected apply(): void {
    if (this.failed() || !this.expr().trim()) return;
    if (this.formulas.insert(this.expr(), this.picture() || null)) this.closed.emit();
  }
}
