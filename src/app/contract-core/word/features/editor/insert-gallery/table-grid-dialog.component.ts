import { ChangeDetectionStrategy, Component, ElementRef, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TableAction } from '../../../core/enums/editor-action.enum';
import { TextDirection } from '../../../core/enums/text-direction.enum';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';

export const TABLE_GRID_COLS = 10;
export const TABLE_GRID_ROWS = 8;

/**
 * Word's Insert Table grid: move over the squares (or use the arrow keys) to size the table,
 * then click or press Enter to insert it. Up to ten columns by eight rows.
 */
@Component({
  selector: 'dc-wce-table-grid-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TranslatePipe],
  templateUrl: './table-grid-dialog.component.html',
  styleUrl: './table-grid-dialog.component.scss',
})
export class TableGridDialog {
  readonly closed = output<void>();
  private readonly commands = inject(EditorCommandsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly rtl = inject(I18nService).dir === TextDirection.Rtl;

  protected readonly cols = TABLE_GRID_COLS;
  protected readonly cells = Array.from({ length: TABLE_GRID_COLS * TABLE_GRID_ROWS }, (_, i) => ({
    row: Math.floor(i / TABLE_GRID_COLS) + 1,
    col: (i % TABLE_GRID_COLS) + 1,
  }));
  protected readonly size = signal({ rows: 1, cols: 1 });

  protected hover(rows: number, cols: number): void {
    this.size.set({ rows, cols });
  }

  protected insert(rows: number, cols: number): void {
    this.commands.insertTableOf(rows, cols);
    this.closed.emit();
  }

  protected key(event: KeyboardEvent): void {
    const { rows, cols } = this.size();
    const ahead = this.rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = this.rtl ? 'ArrowRight' : 'ArrowLeft';
    const next =
      event.key === ahead
        ? { rows, cols: cols + 1 }
        : event.key === back
          ? { rows, cols: cols - 1 }
          : event.key === 'ArrowDown'
            ? { rows: rows + 1, cols }
            : event.key === 'ArrowUp'
              ? { rows: rows - 1, cols }
              : null;
    if (!next) return;
    event.preventDefault();
    const to = {
      rows: Math.min(TABLE_GRID_ROWS, Math.max(1, next.rows)),
      cols: Math.min(TABLE_GRID_COLS, Math.max(1, next.cols)),
    };
    this.size.set(to);
    this.host.nativeElement
      .querySelector<HTMLElement>(`[data-row="${to.rows}"][data-col="${to.cols}"]`)
      ?.focus();
  }

  protected more(): void {
    this.closed.emit();
    this.commands.tableAction(TableAction.InsertCustom);
  }
}
