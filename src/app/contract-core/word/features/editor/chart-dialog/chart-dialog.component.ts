import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, resource } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ChartsService } from '../../../core/services/charts/charts.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import type { ChartRequest } from '../../../core/services/editor-session/models/editor-session.model';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ChartTable, ChartType, chartXml } from '../../../engine/chart-write';
import { columnName, evaluateSheet, formatPicture, isFormula, isFormulaError } from '../../../engine/formula';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { CHART_TYPE_LABELS } from '../../../core/services/charts/constants/chart.constants';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { Switch } from '../../../shared/ui/switch/switch.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { CellResult } from './models/chart-dialog.model';

/** Word keeps a chart's data small enough to read; more rows than this belong in a table. */
const MAX_CATEGORIES = 24;
const MAX_SERIES = 8;
const PREVIEW_W = 440;
const PREVIEW_H = 260;

/**
 * Word's Insert Chart and Edit Data in one dialog: the chart type, its title, the values as a
 * small sheet, and whether the legend and data labels show. The sheet is laid out as Word's
 * chart workbook is (series names in row 1 from column B, categories in column A from row 2),
 * so a value cell can hold an Excel formula such as =B2*1.15 or =SUM(B2:B4). The preview is
 * drawn by the same renderer the page uses, so what it shows is what goes in.
 */
@Component({
  selector: 'dc-wce-chart-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, IconButton, Segmented, Switch, TextField, TranslatePipe],
  templateUrl: './chart-dialog.component.html',
  styleUrl: './chart-dialog.component.scss',
})
export class ChartDialog {
  readonly request = input.required<ChartRequest>();
  readonly closed = output<void>();
  private readonly charts = inject(ChartsService);
  private readonly session = inject(EditorSessionService);
  private readonly i18n = inject(I18nService);

  /** Everything but the values: type, title, category and series names, legend and labels. */
  protected readonly table = linkedSignal<ChartTable>(() => structuredClone(this.request().table));
  /** The text typed in each value cell, by series then category: a number, a formula or nothing. */
  protected readonly texts = linkedSignal<string[][]>(() =>
    this.request().table.series.map(s => s.values.map(v => (v === null ? '' : String(v))))
  );

  protected readonly editing = computed(() => !!this.request().ref);
  protected readonly maxCategories = MAX_CATEGORIES;
  protected readonly maxSeries = MAX_SERIES;
  protected readonly column = (i: number) => columnName(i);
  /** Pie and doughnut charts draw only the first series, as Word does. */
  protected readonly oneSeries = computed(() => [ChartType.Pie, ChartType.Doughnut].includes(this.table().type));
  protected readonly types: SegmentOption<ChartType>[] = Object.values(ChartType).map(value => ({
    value,
    label: this.i18n.t(CHART_TYPE_LABELS[value]),
    testId: `chart-type-${value}`,
  }));

  /** The sheet's values, row by row: row 0 holds the series names, column 0 the categories. */
  private readonly sheet = computed(() => {
    const t = this.table();
    const texts = this.texts();
    return evaluateSheet([
      ['', ...t.series.map(s => s.name)],
      ...t.categories.map((c, r) => [c, ...t.series.map((_, s) => texts[s]?.[r] ?? '')]),
    ]);
  });

  /** Each value cell's result by series then category. */
  protected readonly results = computed<CellResult[][]>(() => {
    const sheet = this.sheet();
    return this.texts().map((col, s) =>
      col.map((text, r) => {
        const v = sheet[r + 1]?.[s + 1] ?? null;
        const typed = text.trim() !== '';
        const error = isFormulaError(v) || (typed && v === null);
        return {
          text: isFormulaError(v) ? v : v === null ? (typed ? '#VALUE!' : '') : formatPicture(v, null),
          error,
          formula: isFormula(text),
        };
      })
    );
  });

  protected readonly invalid = computed(() => this.results().some(col => col.some(c => c.error)));

  /** The table the chart is written from: the sheet's results as its values. */
  private readonly computedTable = computed<ChartTable>(() => {
    const t = this.table();
    const sheet = this.sheet();
    return {
      ...t,
      series: t.series.map((s, i) => ({
        name: s.name,
        values: t.categories.map((_, r) => {
          const v = sheet[r + 1]?.[i + 1] ?? null;
          return typeof v === 'number' ? v : null;
        }),
      })),
    };
  });

  protected readonly preview = resource({
    params: () => ({ xml: chartXml(this.computedTable()), theme: this.session.doc?.themeDocument ?? null }),
    loader: async ({ params }) => {
      const { chartSvg } = await import('../../../engine/render/chart');
      const svg = chartSvg(params.xml, params.theme, PREVIEW_W, PREVIEW_H);
      return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;
    },
  });

  private change(fn: (t: ChartTable) => void): void {
    this.table.update(t => {
      const next = structuredClone(t);
      fn(next);
      return next;
    });
  }

  private changeTexts(fn: (texts: string[][]) => void): void {
    this.texts.update(texts => {
      const next = texts.map(col => [...col]);
      fn(next);
      return next;
    });
  }

  protected setType(type: ChartType): void {
    this.change(t => (t.type = type));
  }

  protected setTitle(title: string): void {
    this.change(t => (t.title = title));
  }

  protected setLegend(on: boolean): void {
    this.change(t => (t.legend = on));
  }

  protected setLabels(on: boolean): void {
    this.change(t => (t.labels = on));
  }

  protected setCategory(i: number, text: string): void {
    this.change(t => (t.categories[i] = text));
  }

  protected setSeriesName(s: number, text: string): void {
    this.change(t => (t.series[s].name = text));
  }

  protected setValue(s: number, i: number, text: string): void {
    this.changeTexts(texts => (texts[s][i] = text));
  }

  protected addCategory(): void {
    const n = this.table().categories.length + 1;
    this.change(t => {
      t.categories.push(t.type === ChartType.Scatter ? String(n) : `${this.i18n.t('WORD_EDITOR_CHART_CATEGORY')} ${n}`);
      for (const s of t.series) s.values.push(null);
    });
    this.changeTexts(texts => texts.forEach(col => col.push('')));
  }

  protected removeCategory(i: number): void {
    this.change(t => {
      t.categories.splice(i, 1);
      for (const s of t.series) s.values.splice(i, 1);
    });
    this.changeTexts(texts => texts.forEach(col => col.splice(i, 1)));
  }

  protected addSeries(): void {
    const rows = this.table().categories.length;
    this.change(t =>
      t.series.push({
        name: `${this.i18n.t('WORD_EDITOR_CHART_SERIES')} ${t.series.length + 1}`,
        values: new Array(rows).fill(null),
      })
    );
    this.changeTexts(texts => texts.push(new Array<string>(rows).fill('')));
  }

  protected removeSeries(s: number): void {
    this.change(t => t.series.splice(s, 1));
    this.changeTexts(texts => texts.splice(s, 1));
  }

  protected async apply(): Promise<void> {
    if (this.invalid()) return;
    if (await this.charts.apply(this.computedTable(), this.request().ref)) this.closed.emit();
  }
}
