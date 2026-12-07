import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PagePreset } from '../../../core/enums/page-preset.enum';
import { ZOOM_FIT } from '../../../core/services/editor-session/constants/editor-session-types.constants';
import {
  MULTI_PAGES_MAX,
  MULTI_PAGES_MIN,
} from '../../../core/services/editor-session/constants/view-prefs.constants';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { ZoomChoice } from './zoom-choice.enum';

/** The range the view's zoom keeps to, in percent. */
export const ZOOM_MIN_PERCENT = 30;
export const ZOOM_MAX_PERCENT = 300;
const PRESET_PERCENTS: Partial<Record<ZoomChoice, number>> = {
  [ZoomChoice.P200]: 200,
  [ZoomChoice.P100]: 100,
  [ZoomChoice.P75]: 75,
};

/**
 * Word's Zoom dialog: a percentage, typed or one of the usual three, or a fit (page width, text
 * width, whole page, many pages with a count). Nothing changes until Apply.
 */
@Component({
  selector: 'dc-wce-zoom-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Segmented, TextField, TranslatePipe],
  templateUrl: './zoom-dialog.component.html',
  styleUrl: './zoom-dialog.component.scss',
})
export class ZoomDialog {
  private readonly session = inject(EditorSessionService);
  private readonly i18n = inject(I18nService);
  readonly closed = output<void>();

  protected readonly Choice = ZoomChoice;
  protected readonly min = ZOOM_MIN_PERCENT;
  protected readonly max = ZOOM_MAX_PERCENT;
  protected readonly counts = Array.from(
    { length: MULTI_PAGES_MAX - MULTI_PAGES_MIN + 1 },
    (_, i) => MULTI_PAGES_MIN + i
  );
  protected readonly choice = signal<ZoomChoice>(this.startChoice());
  protected readonly percent = signal(this.session.zoomPercent());
  protected readonly count = signal(this.session.viewPrefs().multiCount);
  protected readonly options: SegmentOption<ZoomChoice>[] = [
    { value: ZoomChoice.P200, label: '200%', testId: 'zoom-200' },
    { value: ZoomChoice.P100, label: '100%', testId: 'zoom-100' },
    { value: ZoomChoice.P75, label: '75%', testId: 'zoom-75' },
    { value: ZoomChoice.PageWidth, label: this.i18n.t('WORD_EDITOR_ZOOM_PAGE_WIDTH'), icon: 'fitWidth', testId: 'zoom-page-width' },
    { value: ZoomChoice.TextWidth, label: this.i18n.t('WORD_EDITOR_ZOOM_TEXT_WIDTH'), icon: 'text', testId: 'zoom-text-width' },
    { value: ZoomChoice.WholePage, label: this.i18n.t('WORD_EDITOR_ZOOM_WHOLE_PAGE'), icon: 'fit', testId: 'zoom-whole-page' },
    { value: ZoomChoice.ManyPages, label: this.i18n.t('WORD_EDITOR_ZOOM_MANY_PAGES'), icon: 'multiPage', testId: 'zoom-many-pages' },
  ];
  /** The segment that shows as chosen; a typed percentage that is none of the three shows none. */
  protected readonly picked = computed(() => {
    if (this.choice() !== ZoomChoice.Percent) return this.choice();
    const hit = Object.entries(PRESET_PERCENTS).find(([, p]) => p === this.percent());
    return (hit?.[0] as ZoomChoice | undefined) ?? ZoomChoice.Percent;
  });
  protected readonly invalid = computed(() => {
    const p = this.percent();
    return this.choice() === ZoomChoice.Percent && !(p >= this.min && p <= this.max);
  });

  private startChoice(): ZoomChoice {
    const pages = this.session.viewPrefs().pages;
    if (pages === PagePreset.Multi) return ZoomChoice.ManyPages;
    if (pages === PagePreset.One) return ZoomChoice.WholePage;
    return this.session.zoom() === ZOOM_FIT ? ZoomChoice.PageWidth : ZoomChoice.Percent;
  }

  protected pick(choice: ZoomChoice): void {
    const preset = PRESET_PERCENTS[choice];
    if (preset === undefined) return this.choice.set(choice);
    this.percent.set(preset);
    this.choice.set(ZoomChoice.Percent);
  }

  protected type(value: string): void {
    this.percent.set(Math.round(Number(value)));
    this.choice.set(ZoomChoice.Percent);
  }

  protected pickCount(count: number): void {
    this.count.set(count);
    this.choice.set(ZoomChoice.ManyPages);
  }

  /** Arrow keys move through the page counts, following the reading direction. */
  protected countKey(e: KeyboardEvent): void {
    const rtl = getComputedStyle(e.currentTarget as HTMLElement).direction === 'rtl';
    const step =
      e.key === (rtl ? 'ArrowLeft' : 'ArrowRight') || e.key === 'ArrowDown'
        ? 1
        : e.key === (rtl ? 'ArrowRight' : 'ArrowLeft') || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const next = Math.min(MULTI_PAGES_MAX, Math.max(MULTI_PAGES_MIN, this.count() + step));
    this.pickCount(next);
    (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-count="${next}"]`)?.focus();
  }

  protected apply(): void {
    if (this.invalid()) return;
    const s = this.session;
    const choice = this.choice();
    if (choice === ZoomChoice.PageWidth) s.setPagePreset(PagePreset.Width);
    else if (choice === ZoomChoice.TextWidth) s.viewing.fitTextWidth();
    else if (choice === ZoomChoice.WholePage) s.setPagePreset(PagePreset.One);
    else if (choice === ZoomChoice.ManyPages) s.viewing.setMultiCount(this.count());
    else s.setZoom(this.percent() / 100);
    this.closed.emit();
  }
}
