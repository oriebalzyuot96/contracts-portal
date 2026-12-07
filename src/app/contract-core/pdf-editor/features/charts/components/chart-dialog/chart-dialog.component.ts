import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { PdfTextService } from '../../../../services/text/pdf-text.service';
import { addCategory, addSeries, canAddCategory, canAddSeries, canRemoveCategory, canRemoveSeries, formatCellValue, hasChartValues, removeCategory, removeSeries, sampleChart, setCategoryName, setCellValue, setChartKind, setSeriesName, showsOneSeries } from '../../chart-grid';
import { MAX_CATEGORIES, MAX_SERIES } from '../../../../constants/charts.constants';
import { CHART_DEFAULT_SIZE } from '../../../../constants/charts-2.constants';
import type { ChartData } from '../../../../types/charts-chart.types';
import { ChartKind } from '../../../../enums/charts-chart-kind.enum';
import { ChartViewComponent } from '../chart-view/chart-view.component';

const KINDS: readonly { readonly kind: ChartKind; readonly key: string; readonly icon: string }[] = [
  { kind: ChartKind.Bar, key: 'PDF_EDITOR_CHART_KIND_BAR', icon: 'bar_chart' },
  { kind: ChartKind.Line, key: 'PDF_EDITOR_CHART_KIND_LINE', icon: 'show_chart' },
  { kind: ChartKind.Pie, key: 'PDF_EDITOR_CHART_KIND_PIE', icon: 'pie_chart' },
  { kind: ChartKind.Donut, key: 'PDF_EDITOR_CHART_KIND_DONUT', icon: 'donut_large' },
];

/**
 * Inserts a chart, or changes the data of the one opened: pick bars, lines, a pie or a donut, type
 * the categories and numbers in a grid, and see the chart as it will be saved.
 */
@Component({
  selector: 'dc-pdf-chart-dialog',
  imports: [TranslatePipe, MatIconModule, ChartViewComponent],
  templateUrl: './chart-dialog.component.html',
  styleUrl: './chart-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChartDialogComponent extends FeatureDialog {
  private readonly text = inject(PdfTextService);
  private readonly translate = inject(TranslateService);

  /** The chart being changed; null when a new one is inserted. */
  protected readonly editing = this.text.chartEditId();
  private readonly edited = this.text.boxes().find(b => b.id === this.editing && b.chart) ?? null;
  protected readonly size = this.edited?.rect ?? CHART_DEFAULT_SIZE;
  protected readonly data = signal<ChartData>(
    this.edited?.chart ??
      sampleChart(
        this.translate.instant('PDF_EDITOR_CHART_CATEGORY'),
        this.translate.instant('PDF_EDITOR_CHART_SERIES')
      )
  );

  protected readonly kinds = KINDS;
  protected readonly limits = { categories: MAX_CATEGORIES, series: MAX_SERIES };
  protected readonly canAddCategory = computed(() => canAddCategory(this.data()));
  protected readonly canRemoveCategory = computed(() => canRemoveCategory(this.data()));
  protected readonly canAddSeries = computed(() => canAddSeries(this.data()));
  protected readonly canRemoveSeries = computed(() => canRemoveSeries(this.data()));
  protected readonly oneSeries = computed(() => showsOneSeries(this.data().kind));
  protected readonly pieNote = computed(() => this.oneSeries() && this.data().series.length > 1);
  protected readonly ready = computed(() => hasChartValues(this.data()));
  protected readonly cellText = formatCellValue;

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected pickKind(kind: ChartKind): void {
    this.data.update(data => setChartKind(data, kind));
  }

  protected isKind(kind: ChartKind): boolean {
    return this.data().kind === kind;
  }

  protected renameCategory(index: number, event: Event): void {
    this.data.update(data => setCategoryName(data, index, this.value(event)));
  }

  protected renameSeries(index: number, event: Event): void {
    this.data.update(data => setSeriesName(data, index, this.value(event)));
  }

  protected setCell(series: number, category: number, event: Event): void {
    this.data.update(data => setCellValue(data, series, category, this.value(event)));
  }

  protected addCategory(): void {
    const n = this.data().categories.length + 1;
    this.data.update(data =>
      addCategory(data, `${this.translate.instant('PDF_EDITOR_CHART_CATEGORY')} ${n}`)
    );
  }

  protected removeCategory(index: number): void {
    this.data.update(data => removeCategory(data, index));
  }

  protected addSeries(): void {
    const n = this.data().series.length + 1;
    this.data.update(data =>
      addSeries(data, `${this.translate.instant('PDF_EDITOR_CHART_SERIES')} ${n}`)
    );
  }

  protected removeSeries(index: number): void {
    this.data.update(data => removeSeries(data, index));
  }

  protected submit(): void {
    if (!this.ready()) return;
    if (this.edited) this.text.setChart(this.edited.id, this.data());
    else this.text.addChart(this.data());
    this.close();
  }

  protected override close(): void {
    this.text.chartEditId.set(null);
    super.close();
  }
}
