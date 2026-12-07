import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import { featureOptions } from '../../../editor-port/feature-select.util';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { NUpOrder } from '../../../../enums/n-up-order.enum';
import { PagesPerSheet } from '../../../../enums/n-up-pages-per-sheet.enum';
import { SheetOrientation } from '../../../../enums/n-up-sheet-orientation.enum';
import { SheetSize } from '../../../../enums/n-up-sheet-size.enum';
import type { SheetCell } from '../../../../types/n-up.types';
import { NUpService } from '../../services/n-up/n-up.service';

function pick<T extends string>(values: readonly T[], value: string): T | undefined {
  return values.find(item => item === value);
}

/**
 * Several pages per sheet, or a booklet: choose how many, their order (from the right for Arabic
 * documents), the sheet, margins and borders, see a sheet, and create a copy laid out that way.
 */
@Component({
  selector: 'dc-pdf-n-up-panel',
  imports: [TranslatePipe, MatIconModule, FeatureSelectComponent],
  templateUrl: './n-up-panel.component.html',
  styleUrl: './n-up-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NUpPanelComponent extends FeatureDialog {
  protected readonly service = inject(NUpService);

  protected readonly Status = TaskStatus;
  protected readonly Order = NUpOrder;
  protected readonly counts: readonly PagesPerSheet[] = [
    PagesPerSheet.Two,
    PagesPerSheet.Four,
    PagesPerSheet.Six,
    PagesPerSheet.Nine,
  ];
  protected readonly orders: readonly NUpOrder[] = [
    NUpOrder.Rows,
    NUpOrder.Columns,
    NUpOrder.Booklet,
  ];
  protected readonly orderKeys: Record<NUpOrder, string> = {
    [NUpOrder.Rows]: 'PDF_EDITOR_NUP_ORDER_ROWS',
    [NUpOrder.Columns]: 'PDF_EDITOR_NUP_ORDER_COLUMNS',
    [NUpOrder.Booklet]: 'PDF_EDITOR_NUP_ORDER_BOOKLET',
  };
  protected readonly sizes: readonly SheetSize[] = [
    SheetSize.A4,
    SheetSize.A3,
    SheetSize.Letter,
    SheetSize.Legal,
  ];
  protected readonly sizeKeys: Record<SheetSize, string> = {
    [SheetSize.A4]: 'PDF_EDITOR_NUP_SIZE_A4',
    [SheetSize.A3]: 'PDF_EDITOR_NUP_SIZE_A3',
    [SheetSize.Letter]: 'PDF_EDITOR_NUP_SIZE_LETTER',
    [SheetSize.Legal]: 'PDF_EDITOR_NUP_SIZE_LEGAL',
  };
  protected readonly orientations: readonly SheetOrientation[] = [
    SheetOrientation.Auto,
    SheetOrientation.Portrait,
    SheetOrientation.Landscape,
  ];
  protected readonly orientationKeys: Record<SheetOrientation, string> = {
    [SheetOrientation.Auto]: 'PDF_EDITOR_NUP_ORIENTATION_AUTO',
    [SheetOrientation.Portrait]: 'PDF_EDITOR_NUP_ORIENTATION_PORTRAIT',
    [SheetOrientation.Landscape]: 'PDF_EDITOR_NUP_ORIENTATION_LANDSCAPE',
  };
  protected readonly orderOptions = featureOptions(this.orders, this.orderKeys);
  protected readonly sizeOptions = featureOptions(this.sizes, this.sizeKeys);
  protected readonly orientationOptions = featureOptions(this.orientations, this.orientationKeys);

  protected readonly booklet = computed(() => this.service.settings().order === NUpOrder.Booklet);
  protected readonly ratio = computed(() => {
    const sheet = this.service.preview();
    return sheet ? `${sheet.width} / ${sheet.height}` : '1 / 1';
  });

  protected cellStyle(cell: SheetCell): Record<string, string> {
    const sheet = this.service.preview();
    if (!sheet) return {};
    return {
      left: `${(cell.x / sheet.width) * 100}%`,
      top: `${(cell.y / sheet.height) * 100}%`,
      width: `${(cell.width / sheet.width) * 100}%`,
      height: `${(cell.height / sheet.height) * 100}%`,
    };
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  protected onCount(event: Event): void {
    const perSheet = this.counts.find(count => count === Number(this.value(event)));
    if (perSheet) this.service.patch({ perSheet });
  }

  protected onOrder(choice: string): void {
    const order = pick(this.orders, choice);
    if (order) this.service.patch({ order });
  }

  protected onSize(choice: string): void {
    const size = pick(this.sizes, choice);
    if (size) this.service.patch({ size });
  }

  protected onOrientation(choice: string): void {
    const orientation = pick(this.orientations, choice);
    if (orientation) this.service.patch({ orientation });
  }

  protected create(): void {
    void this.service.createCopy();
  }
}
