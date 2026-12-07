import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import type { CellSide } from '../../../engine/cell-borders';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { CELL_LINE_CHOICES, CELL_SIDE_CHOICES } from './constants/cell-look-dialog.constants';

const HEX = /^#[0-9a-f]{6}$/i;
const EIGHTHS = 8;

/**
 * Cell borders and shading for the selected cells: which sides (top, bottom, start, end and the two
 * diagonals), the line, its width and colour, and any shading colour.
 */
@Component({
  selector: 'dc-wce-cell-look-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, ColorField, Dialog, Dropdown, TextField, TranslatePipe],
  templateUrl: './cell-look-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class CellLookDialog {
  readonly closed = output<void>();
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);

  protected readonly sideChoices = CELL_SIDE_CHOICES;
  protected readonly sides = signal<readonly CellSide[]>([]);
  protected readonly line = signal('single');
  protected readonly width = signal(0.5);
  protected readonly color = signal('#000000');
  protected readonly shaded = signal(false);
  protected readonly shade = signal('#DCEFEB');
  protected readonly lineOptions: DropdownOption<string>[] = CELL_LINE_CHOICES.map(c => ({
    value: c.value,
    label: this.i18n.t(c.key as never),
    testId: 'cell-line-' + c.value,
  }));
  protected readonly canApply = computed(() => this.sides().length > 0 || this.shaded() || this.clearShade());
  protected readonly clearShade = signal(false);

  protected toggleSide(side: CellSide, on: boolean): void {
    this.sides.update(list => (on ? [...list.filter(s => s !== side), side] : list.filter(s => s !== side)));
  }

  protected setWidth(text: string): void {
    const n = parseFloat(text.replace(',', '.'));
    if (Number.isFinite(n)) this.width.set(Math.max(0.25, Math.min(6, n)));
  }

  protected apply(): void {
    const borders = this.sides().length
      ? {
          sides: this.sides(),
          line: this.line() === 'none' ? 'nil' : this.line(),
          size: Math.round(this.width() * EIGHTHS),
          color: HEX.test(this.color()) ? this.color().slice(1).toUpperCase() : 'auto',
        }
      : undefined;
    const shade = this.shaded() ? this.shade().slice(1).toUpperCase() : this.clearShade() ? null : undefined;
    this.commands.applyCellLook({ borders, shade });
    this.closed.emit();
  }
}
