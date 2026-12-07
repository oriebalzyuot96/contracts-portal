import { inject, Injectable } from '@angular/core';
import type { ObjectRef } from '../../../engine/editor';
import { chartWorkbook } from '../../../engine/chart-workbook';
import { chartRelOf } from '../../../engine/chart-ns';
import { chartRun, ChartTable, chartTableOf, ChartType, chartXml, sampleTable, withChartRel } from '../../../engine/chart-write';
import { withPictureLook } from '../../../engine/objects';
import { chartAltText } from './utils/chart-alt.util';
import { Cue } from '../../enums/cue.enum';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { I18nService } from '../i18n/i18n.service';
import { SoundService } from '../sound/sound.service';

const TWIPS_PER_PX = 15;
/** A new chart takes this share of the text width, and its height is this share of its width. */
const WIDTH_SHARE = 0.8;
const ASPECT = 0.6;

/**
 * Word's Insert Chart and Edit Data: a chart is a DrawingML part whose values live in its caches,
 * edited through a small table. Each apply writes a new part, so undo returns to the old one.
 */
@Injectable()
export class ChartsService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);
  private readonly i18n = inject(I18nService);

  openInsert(): void {
    if (!this.canChange()) return;
    this.session.chartDialog.set({
      table: sampleTable(ChartType.Column, {
        category: this.i18n.t('WORD_EDITOR_CHART_CATEGORY'),
        series: this.i18n.t('WORD_EDITOR_CHART_SERIES'),
      }),
      ref: null,
    });
  }

  /** Opens the selected chart's values; a chart kind the table cannot hold says so instead. */
  async openEdit(ref: ObjectRef | null): Promise<void> {
    const { doc, editor } = this.session;
    const info = ref && editor?.objectInfo(ref);
    const relId = info && chartRelOf(info.run);
    if (!doc || !editor || !ref || !relId || !this.canChange()) return;
    const xml = await doc.chartXml(relId, editor.story);
    const table = xml ? chartTableOf(xml) : null;
    if (table) this.session.chartDialog.set({ table, ref });
    else this.feedback.info('WORD_EDITOR_MSG_CHART_KIND');
  }

  /** The size of a new chart in pixels: four fifths of the text width, a little wider than tall. */
  newSize(): { w: number; h: number } {
    const w = Math.round(((this.session.doc?.contentWidthTwips() ?? 9000) / TWIPS_PER_PX) * WIDTH_SHARE);
    return { w, h: Math.round(w * ASPECT) };
  }

  /** Writes the table as a chart part and inserts it at the caret, or swaps it into `ref`, as one undo step. */
  async apply(table: ChartTable, ref: ObjectRef | null): Promise<boolean> {
    const { doc, editor } = this.session;
    if (!doc || !editor || !this.canChange()) return false;
    try {
      const { relId, src } = await doc.addChart(chartXml(table), editor.story, await chartWorkbook(table));
      const info = ref ? editor.objectInfo(ref) : null;
      const alt = chartAltText(table, (k, p) => this.i18n.t(k, p));
      if (ref && info) {
        const run = withChartRel(info.run, relId);
        const old = await this.generatedAlt(info.run);
        editor.replaceChart(ref, info.alt && info.alt !== old ? run : withPictureLook(run, { alt }), relId, src);
      }
      else {
        const { w, h } = this.newSize();
        const name = table.title.trim() || this.i18n.t('WORD_EDITOR_CHART');
        editor.insertInlineObject(chartRun(relId, name, w, h, alt), src, relId, w, h);
        this.sound.play(Cue.Pop);
      }
      this.session.focus();
      return true;
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_CHART');
      return false;
    }
  }

  /** The alternative text this service would have written for the chart a run shows: an alt text that differs was typed by the person. */
  private async generatedAlt(run: Element): Promise<string> {
    const { doc, editor } = this.session;
    const relId = chartRelOf(run);
    const xml = doc && editor && relId ? await doc.chartXml(relId, editor.story) : null;
    const table = xml ? chartTableOf(xml) : null;
    return table ? chartAltText(table, (k, p) => this.i18n.t(k, p)) : '';
  }

  private canChange(): boolean {
    return !this.session.refuseReadOnly() && !this.session.untracked();
  }
}
