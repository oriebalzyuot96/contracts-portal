import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IMPROVE_TABLE_DESIGNS, PREVIEW_COLUMNS, PREVIEW_ROWS } from './constants/improve.constants';

/** The table designs Improve document offers, each drawn as a small table with its header and banded rows. */
@Component({
  selector: 'dc-wce-improve-table-designs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  templateUrl: './improve-table-designs.component.html',
  styleUrl: './improve-dialog.component.scss',
})
export class ImproveTableDesigns {
  readonly selected = input.required<string>();
  readonly picked = output<string>();
  protected readonly designs = IMPROVE_TABLE_DESIGNS;
  protected readonly rows = PREVIEW_ROWS;
  protected readonly columns = PREVIEW_COLUMNS;

  /** The fill of a preview row: the header's, then the band on every other row. */
  protected fill(row: number, head: string, band: string): string | null {
    if (row === 0) return '#' + head;
    return row % 2 ? '#' + band : null;
  }
}
