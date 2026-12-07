import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { LayoutToolsService } from '../../../core/services/layout-tools/layout-tools.service';
import { ColumnPreset, MAX_COLUMNS, SectionColumns } from '../../../engine/section-columns';
import { TWIPS_PER_CM } from '../../../engine/page-setup';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { Preset } from './types/columns-dialog.types';

const PRESETS: Record<Exclude<Preset, 'equal'>, { count: number; preset: ColumnPreset }> = {
  one: { count: 1, preset: 'equal' },
  two: { count: 2, preset: 'equal' },
  three: { count: 3, preset: 'equal' },
  left: { count: 2, preset: 'left' },
  right: { count: 2, preset: 'right' },
};
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Word's Columns dialog: a preset or a number of columns, the spacing between them and a line between. */
@Component({
  selector: 'dc-wce-columns-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, Segmented, TextField, TranslatePipe],
  templateUrl: './columns-dialog.component.html',
  styleUrl: './columns-dialog.component.scss',
})
export class ColumnsDialog {
  readonly closed = output<void>();
  private readonly layout = inject(LayoutToolsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);
  protected readonly max = MAX_COLUMNS;

  protected readonly values = signal<SectionColumns>(this.layout.columns());
  protected readonly spaceCm = computed(() => round2(this.values().space / TWIPS_PER_CM));
  protected readonly preset = computed<Preset>(() => {
    const v = this.values();
    if (v.preset !== 'equal') return v.preset;
    return v.count === 1 ? 'one' : v.count === 2 ? 'two' : v.count === 3 ? 'three' : 'equal';
  });
  protected readonly presetOptions: SegmentOption<Preset>[] = [
    { value: 'one', label: this.t('WORD_EDITOR_LAYOUT_COLUMNS_ONE'), testId: 'columns-preset-one' },
    { value: 'two', label: this.t('WORD_EDITOR_LAYOUT_COLUMNS_TWO'), testId: 'columns-preset-two' },
    { value: 'three', label: this.t('WORD_EDITOR_LAYOUT_COLUMNS_THREE'), testId: 'columns-preset-three' },
    { value: 'left', label: this.t('WORD_EDITOR_LAYOUT_COLUMNS_LEFT'), testId: 'columns-preset-left' },
    { value: 'right', label: this.t('WORD_EDITOR_LAYOUT_COLUMNS_RIGHT'), testId: 'columns-preset-right' },
  ];
  /** The sample page's columns, as shares of its width. */
  protected readonly sample = computed(() => {
    const v = this.values();
    if (v.preset === 'left') return [1, 2.3];
    if (v.preset === 'right') return [2.3, 1];
    return Array.from({ length: v.count }, () => 1);
  });

  protected setPreset(p: Preset): void {
    if (p !== 'equal') this.values.update((v) => ({ ...v, ...PRESETS[p] }));
  }

  protected setCount(text: string): void {
    const n = parseInt(text, 10);
    if (Number.isFinite(n)) this.values.update((v) => ({ ...v, count: Math.min(MAX_COLUMNS, Math.max(1, n)), preset: 'equal' }));
  }

  protected setSpace(text: string): void {
    const cm = parseFloat(text.replace(',', '.'));
    if (Number.isFinite(cm) && cm >= 0) this.values.update((v) => ({ ...v, space: cm * TWIPS_PER_CM }));
  }

  protected setLine(line: boolean): void {
    this.values.update((v) => ({ ...v, line }));
  }

  protected apply(): void {
    this.layout.applyColumns(this.values());
    this.closed.emit();
  }
}
