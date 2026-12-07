import { ChangeDetectionStrategy, Component, DestroyRef, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { TABLE_STYLE_GROUPS } from '../../../engine/table-style-catalog';
import { TABLE_STYLE_CHOICES, type TableLookOptions } from '../../../engine/table-styles';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { LOOK_CHOICES } from './constants/table-style-dialog.constants';

const DEFAULT_LOOK: TableLookOptions = {
  firstRow: true,
  lastRow: false,
  firstColumn: false,
  lastColumn: false,
  bandedRows: true,
  bandedColumns: false,
};

const sameLook = (a: TableLookOptions, b: TableLookOptions) =>
  LOOK_CHOICES.every(({ key }) => a[key] === b[key]);

/**
 * The table style gallery and the table style options (header row, total row, first and last column,
 * banding). Pointing at a style shows it on the table, or on every table selected together, until
 * the pointer leaves; clicking one applies it at once as one undo step, as Word's gallery does.
 * A style picked from the keyboard and the options stay a preview until Apply.
 */
@Component({
  selector: 'dc-wce-table-style-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, TranslatePipe],
  templateUrl: './table-style-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class TableStyleDialog {
  readonly closed = output<void>();
  private readonly commands = inject(EditorCommandsService);
  private readonly now = this.commands.tableStyleNow();

  protected readonly groups = TABLE_STYLE_GROUPS.map(g => ({
    ...g,
    choices: TABLE_STYLE_CHOICES.filter(s => s.group === g.id),
  }));
  protected readonly lookChoices = LOOK_CHOICES;
  protected readonly style = signal<string | null>(this.now?.style ?? null);
  protected readonly look = signal<TableLookOptions>(this.now?.look ?? DEFAULT_LOOK);
  /** The style under the pointer or the keyboard focus, shown until it leaves. */
  protected readonly hovered = signal<string | null>(null);
  /** What the tables really carry; the preview shows only what differs from it. */
  private applied = { style: this.style(), look: this.look() };
  private pointerPick = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.commands.previewTableStyle(null));
  }

  protected hover(id: string | null): void {
    this.hovered.set(id);
    this.sync();
  }

  protected pointerLeave(): void {
    this.pointerPick = false;
    this.hover(null);
  }

  protected pointerDown(): void {
    this.pointerPick = true;
  }

  protected pick(id: string): void {
    const pointer = this.pointerPick;
    this.pointerPick = false;
    this.style.set(id);
    if (pointer) {
      this.commands.applyTableStyle({ style: id });
      this.applied = { ...this.applied, style: id };
    }
    this.sync();
  }

  protected setLook(key: keyof TableLookOptions, on: boolean): void {
    this.look.update(l => ({ ...l, [key]: on }));
    this.sync();
  }

  protected apply(): void {
    this.commands.applyTableStyle({ style: this.style(), look: this.look() });
    this.applied = { style: this.style(), look: this.look() };
    this.closed.emit();
  }

  private sync(): void {
    const style = this.hovered() ?? this.style();
    const look = this.look();
    const same = style === this.applied.style && sameLook(look, this.applied.look);
    this.commands.previewTableStyle(same ? null : { style, look });
  }
}
