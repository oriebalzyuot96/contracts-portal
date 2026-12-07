import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { BorderLine, BorderScope, TableBorderSpec } from '../../../engine/table-ops';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import {
  TableDialogMode,
  TableDialogModeRef,
  TableVAlign,
} from '../../../core/enums/table-dialog.enum';
import { parseEnum } from '../../../core/enums/display.enum';

const MAX_ROWS = 50;
const MAX_COLS = 15;
const DEFAULT_SHADE = 'F2F2F2';
const clampInt = (text: string, max: number) =>
  Math.min(max, Math.max(1, Math.round(parseFloat(text) || 1)));

/**
 * Word's Insert Table (any number of rows and columns) and Table Properties (borders: which,
 * line, width and colour; the selected cells' vertical alignment and shading) dialogs.
 */
@Component({
  selector: 'dc-wce-table-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, ColorField, Dialog, Dropdown, Segmented, TextField, TranslatePipe],
  templateUrl: './table-dialog.component.html',
  styleUrl: './table-dialog.component.scss',
})
export class TableDialog {
  protected readonly Mode = TableDialogMode;
  readonly mode = input.required<TableDialogModeRef>();
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  protected readonly rows = signal(3);
  protected readonly cols = signal(3);
  /** A small picture of the table to be inserted, capped so it stays readable. */
  protected readonly grid = computed(() => ({
    rows: Array.from({ length: Math.min(this.rows(), 8) }),
    cols: Array.from({ length: Math.min(this.cols(), 8) }),
  }));

  private readonly initial = this.session.editor?.tableInfo() ?? null;
  protected readonly borders = signal<TableBorderSpec>(
    this.initial?.borders ?? {
      scope: BorderScope.All,
      line: BorderLine.Single,
      size: 4,
      color: 'auto',
    }
  );
  protected readonly vAlign = signal<TableVAlign>(
    parseEnum(TableVAlign, this.initial?.vAlign, TableVAlign.Top)
  );
  protected readonly shade = signal<string | null>(this.initial?.shade ?? null);

  protected readonly scopeOptions: SegmentOption<BorderScope>[] = [
    {
      value: BorderScope.All,
      label: this.t('WORD_EDITOR_TABLE_BORDERS_ALL'),
      testId: 'table-borders-all',
    },
    {
      value: BorderScope.Outside,
      label: this.t('WORD_EDITOR_TABLE_BORDERS_OUTSIDE'),
      testId: 'table-borders-outside',
    },
    {
      value: BorderScope.None,
      label: this.t('WORD_EDITOR_TABLE_BORDERS_NONE'),
      testId: 'table-borders-none',
    },
  ];
  protected readonly lineOptions: DropdownOption<BorderLine>[] = [
    { value: BorderLine.Single, label: this.t('WORD_EDITOR_BORDER_SINGLE') },
    { value: BorderLine.Double, label: this.t('WORD_EDITOR_BORDER_DOUBLE') },
    { value: BorderLine.Dashed, label: this.t('WORD_EDITOR_BORDER_DASHED') },
    { value: BorderLine.Dotted, label: this.t('WORD_EDITOR_BORDER_DOTTED') },
  ];
  /** Word's border widths, in eighths of a point. */
  protected readonly sizeOptions: DropdownOption<number>[] = [2, 4, 6, 12, 18, 24].map(s => ({
    value: s,
    label: `${s / 8} pt`,
  }));
  protected readonly alignOptions: SegmentOption<TableVAlign>[] = [
    { value: TableVAlign.Top, label: this.t('WORD_EDITOR_ALIGN_TOP'), testId: 'table-valign-top' },
    {
      value: TableVAlign.Center,
      label: this.t('WORD_EDITOR_ALIGN_MIDDLE'),
      testId: 'table-valign-center',
    },
    {
      value: TableVAlign.Bottom,
      label: this.t('WORD_EDITOR_ALIGN_BOTTOM'),
      testId: 'table-valign-bottom',
    },
  ];

  /** The sample cell drawn with the chosen borders and shading. */
  protected readonly sample = computed(() => {
    const b = this.borders();
    const line = `${Math.max(1, b.size / 6)}px ${b.line === BorderLine.Double ? 'double' : b.line === BorderLine.Dashed ? 'dashed' : b.line === BorderLine.Dotted ? 'dotted' : 'solid'} ${b.color === 'auto' ? 'currentColor' : '#' + b.color}`;
    return {
      outer: b.scope === BorderScope.None ? 'none' : line,
      inner: b.scope === BorderScope.All ? line : 'none',
      fill: this.shade() ? '#' + this.shade() : 'transparent',
      align: this.vAlign(),
    };
  });

  protected setRows(text: string) {
    this.rows.set(clampInt(text, MAX_ROWS));
  }
  protected setCols(text: string) {
    this.cols.set(clampInt(text, MAX_COLS));
  }
  protected setBorders<K extends keyof TableBorderSpec>(key: K, value: TableBorderSpec[K]) {
    this.borders.update(b => ({ ...b, [key]: value }));
  }
  protected hex(value: string) {
    return value.replace('#', '').toUpperCase();
  }

  protected apply(): void {
    if (this.mode() === 'insert') this.commands.insertTableOf(this.rows(), this.cols());
    else {
      const i = this.initial;
      const b = this.borders();
      const sameBorders =
        !!i && (Object.keys(b) as (keyof TableBorderSpec)[]).every(k => b[k] === i.borders[k]);
      this.commands.applyTableProperties({
        borders: sameBorders ? undefined : b,
        vAlign: i?.vAlign === this.vAlign() ? undefined : this.vAlign(),
        shade: i?.shade === this.shade() ? undefined : this.shade(),
      });
    }
    this.closed.emit();
  }

  protected readonly defaultShade = DEFAULT_SHADE;
  protected readonly maxRows = MAX_ROWS;
  protected readonly maxCols = MAX_COLS;
}
