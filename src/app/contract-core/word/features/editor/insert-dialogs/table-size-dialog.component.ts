import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { HeightRule, WidthMode } from '../../../engine/table-arrange';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

const TWIPS_PER_CM = 1440 / 2.54;
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Table size: the preferred width of the table (by content, a percentage of the text width, or in
 * centimetres) and the height of the selected rows (by content, at least, or exactly).
 */
@Component({
  selector: 'dc-wce-table-size-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, TextField, TranslatePipe],
  templateUrl: './table-size-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class TableSizeDialog {
  protected readonly Width = WidthMode;
  protected readonly Height = HeightRule;
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly t = inject(I18nService).t.bind(inject(I18nService));

  private readonly info = this.session.editor!.tableSizeInfo()!;
  protected readonly rows = this.info.rows;
  protected readonly widthMode = signal(this.info.width.mode);
  protected readonly widthValue = signal(
    this.info.width.mode === WidthMode.Absolute ? round(this.info.width.value / TWIPS_PER_CM) : this.info.width.value || 100
  );
  protected readonly heightRule = signal(this.info.height.rule);
  protected readonly heightValue = signal(round(this.info.height.twips / TWIPS_PER_CM) || 1);

  protected readonly widthOptions: DropdownOption<WidthMode>[] = [
    { value: WidthMode.Auto, label: this.t('WORD_EDITOR_TABLE_WIDTH_AUTO'), testId: 'width-auto' },
    { value: WidthMode.Percent, label: this.t('WORD_EDITOR_TABLE_WIDTH_PERCENT'), testId: 'width-percent' },
    { value: WidthMode.Absolute, label: this.t('WORD_EDITOR_TABLE_WIDTH_CM'), testId: 'width-cm' },
  ];
  protected readonly heightOptions: DropdownOption<HeightRule>[] = [
    { value: HeightRule.Auto, label: this.t('WORD_EDITOR_TABLE_HEIGHT_AUTO'), testId: 'height-auto' },
    { value: HeightRule.AtLeast, label: this.t('WORD_EDITOR_TABLE_HEIGHT_AT_LEAST'), testId: 'height-at-least' },
    { value: HeightRule.Exact, label: this.t('WORD_EDITOR_TABLE_HEIGHT_EXACT'), testId: 'height-exact' },
  ];
  protected readonly widthValid = computed(() => this.widthMode() === WidthMode.Auto || (this.widthValue() > 0 && (this.widthMode() !== WidthMode.Percent || this.widthValue() <= 100)));
  protected readonly heightValid = computed(() => this.heightRule() === HeightRule.Auto || this.heightValue() > 0);

  protected setWidth(text: string): void {
    this.widthValue.set(parseFloat(text.replace(',', '.')));
  }

  protected setHeight(text: string): void {
    this.heightValue.set(parseFloat(text.replace(',', '.')));
  }

  protected apply(): void {
    if (!this.widthValid() || !this.heightValid()) return;
    const mode = this.widthMode();
    this.commands.applyTableSize(
      { mode, value: mode === WidthMode.Absolute ? this.widthValue() * TWIPS_PER_CM : mode === WidthMode.Percent ? this.widthValue() : 0 },
      { rule: this.heightRule(), twips: this.heightRule() === HeightRule.Auto ? 0 : this.heightValue() * TWIPS_PER_CM }
    );
    this.closed.emit();
  }
}
