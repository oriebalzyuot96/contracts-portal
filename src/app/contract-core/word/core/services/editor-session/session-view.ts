import { signal } from '@angular/core';
import { paragraphText } from '../../../engine/model';
import { SplitView } from '../../../engine/split-view';
import {
  DocView,
  READ_COLUMN,
  READ_COLUMN_NARROW,
  READ_COLUMN_WIDE,
  Reading,
} from '../../../engine/view-modes';
import { PageDecor } from '../../enums/editor-action.enum';
import { ReadColumn } from '../../enums/reader-options.enum';
import { StorageKey } from '../../enums/storage-key.enum';
import { TextDirection } from '../../enums/text-direction.enum';
import { I18nService } from '../i18n/i18n.service';
import { StorageService } from '../storage/storage.service';
import { SessionViewHost } from './models/editor-session.model';
import { ZOOM_FIT } from './constants/editor-session-types.constants';
import { ZoomLevel } from './types/editor-session.types';
import { clampMultiCount, isAnything, parseViewPrefs } from './view-prefs';
import { ReaderPrefs, ViewPrefs } from './models/view-prefs.model';
import { PagePreset } from '../../enums/page-preset.enum';
import { ViewMode } from '../../../engine/view.enum';

/**
 * Zoom, print/web/draft view, Word's page presets, the split window and read mode for one
 * editing session. The session owns it and exposes its signals and methods as its own.
 */
export class SessionView {
  readonly zoom = signal<ZoomLevel>(1);
  /** False until the person picks a zoom; until then the page shrinks when it would not fit (a panel opened). */
  zoomChosen = false;
  readonly zoomPercent = signal(100);
  readonly textBounds = signal(false);
  readonly fieldShading = signal(false);
  /** Print layout, web layout or draft view, Word's page presets, split window and read mode's paging, kept per person. */
  readonly viewPrefs = signal<ViewPrefs>(
    parseViewPrefs(this.storage.readJson(StorageKey.View, {}, isAnything))
  );
  /** Read mode is on: the text reads full screen and cannot change. Never kept between visits. */
  readonly reading = signal(false);
  /** Focus mode is on: the ribbon, panels and bars step aside and the page stands alone. Never kept. */
  readonly focusing = signal(false);
  /** Changes when the split window opens or closes, for the views that show it. */
  readonly splitTick = signal(0);
  private splitView: SplitView | null = null;
  /** Formatting marks are shown; never kept between visits. */
  readonly marks = signal(false);
  /** Outline view is open over the pages. Never kept. */
  readonly outlining = signal(false);
  /** The Zoom dialog is open. */
  readonly zoomDialog = signal(false);

  constructor(
    private readonly host: SessionViewHost,
    private readonly storage: StorageService,
    private readonly i18n: I18nService
  ) {}

  dispose(): void {
    this.splitView?.dispose();
    this.splitView = null;
    this.reading.set(false);
    this.focusing.set(false);
    this.outlining.set(false);
    this.zoomDialog.set(false);
  }

  // ---- zoom ----

  /** Word's Text Width: the text area fills the window across. */
  fitTextWidth(): void {
    const view = this.host.view;
    if (view) this.setZoom(view.fitTextWidth());
  }

  /** Multiple Pages with this many pages across; the count is kept for the next time. */
  setMultiCount(count: number): void {
    this.savePrefs({ multiCount: clampMultiCount(count) });
    this.setPagePreset(PagePreset.Multi);
  }

  setZoom(v: ZoomLevel, chosen = true): void {
    const view = this.host.view;
    this.zoomChosen ||= chosen;
    this.zoom.set(v);
    if (view) view.setScale(v === ZOOM_FIT ? view.fitWidth() : v);
    this.syncZoom();
    this.host.hooks.layout();
  }

  zoomStep(d: number): void {
    this.zoomChosen = true;
    this.host.view?.zoomStep(d);
    this.syncZoom();
    this.host.hooks.layout();
  }

  fitPage(): void {
    const view = this.host.view;
    this.zoomChosen = true;
    if (view) {
      view.setScale(view.fitPage());
      this.zoom.set(view.zoomLevel);
    }
    this.syncZoom();
    this.host.hooks.layout();
  }

  /** Keeps the default 100% page inside the area: shrinks it while it would not fit, back to 100% when it does. */
  autoFit(): void {
    const view = this.host.view;
    if (!view || this.zoomChosen || this.zoom() === ZOOM_FIT) return;
    // Balloons give way to margin markers before the page shrinks, so the gutter is not counted.
    const scale = Math.min(1, view.fitWidth(false));
    if (Math.abs(scale - view.zoomLevel) > 0.001) {
      view.setScale(scale);
      this.syncZoom();
    }
  }

  syncZoom(): void {
    this.zoomPercent.set(Math.round((this.host.view?.zoomLevel ?? 1) * 100));
  }

  // ---- view modes ----

  /** Puts the person's kept view choices back on a newly opened document. */
  restoreView(): void {
    const prefs = this.viewPrefs();
    const view = this.host.view;
    if (!view) return;
    if (prefs.layout !== DocView.Print) view.setDocView(prefs.layout);
    if (prefs.pages && prefs.layout === DocView.Print) this.applyPreset(prefs.pages);
    if (prefs.tight) view.setTightPages(true);
    if (prefs.sideToSide && prefs.layout === DocView.Print && !view.multiPage)
      view.setSideToSide(true);
    if (prefs.grid || prefs.rulers || this.marks() || !prefs.tableResize) this.applyDecor();
    if (this.textBounds()) view.setTextBoundaries(true);
    if (this.fieldShading()) view.setFieldShading(true);
    if (prefs.split !== null) this.openSplit(prefs.split);
  }

  private savePrefs(change: Partial<ViewPrefs>): void {
    this.viewPrefs.update(p => ({ ...p, ...change }));
    this.storage.writeJson(StorageKey.View, this.viewPrefs());
  }

  /** The page grid, the rulers, the formatting marks or table border dragging on or off; all but the marks are kept between visits. */
  toggleDecor(decor: PageDecor): void {
    const p = this.viewPrefs();
    if (decor === PageDecor.Grid) this.savePrefs({ grid: !p.grid });
    else if (decor === PageDecor.Rulers) this.savePrefs({ rulers: !p.rulers });
    else if (decor === PageDecor.TableResize) this.savePrefs({ tableResize: !p.tableResize });
    else this.marks.update(on => !on);
    this.applyDecor();
  }

  applyDecor(): void {
    const p = this.viewPrefs();
    this.host.view?.setDecor(p.grid, p.rulers, this.marks());
    this.host.view?.setTableResize(p.tableResize);
  }

  /** Page Movement: Side to Side (true) or Vertical; Side to Side shows print layout, one row of pages. */
  setSideToSide(on: boolean): void {
    if (this.reading()) this.exitReading();
    const p = this.viewPrefs();
    if (on && p.layout !== DocView.Print) {
      this.savePrefs({ layout: DocView.Print });
      this.host.view?.setDocView(DocView.Print);
    }
    const pages = on && (p.pages === PagePreset.Multi || p.pages === PagePreset.Book) ? null : p.pages;
    this.savePrefs({ sideToSide: on, pages });
    this.host.view?.setSideToSide(on);
    this.afterViewChange();
  }

  /** Outline view on or off; read mode and focus mode step aside for it. */
  toggleOutline(on = !this.outlining()): void {
    if (on === this.outlining()) return;
    if (on && this.reading()) this.exitReading();
    this.outlining.set(on);
    if (!on) this.host.focus();
  }

  /** Print layout, web layout or draft view; the caret stays where it was. */
  setDocView(view: DocView): void {
    if (this.reading()) this.exitReading();
    const pages =
      view === DocView.Print
        ? this.viewPrefs().pages
        : this.viewPrefs().pages === 'multi' || this.viewPrefs().pages === 'book'
          ? null
          : this.viewPrefs().pages;
    this.savePrefs({ layout: view, pages });
    this.host.view?.setDocView(view);
    this.afterViewChange();
  }

  /** One Page, Multiple Pages or Page Width; the first two switch to print layout, as Word's do. */
  setPagePreset(preset: PagePreset): void {
    if (this.reading()) this.exitReading();
    if (preset !== 'width' && this.viewPrefs().layout !== DocView.Print) {
      this.savePrefs({ layout: DocView.Print });
      this.host.view?.setDocView(DocView.Print);
    }
    const multi = preset === PagePreset.Multi || preset === PagePreset.Book;
    this.savePrefs({ pages: preset, sideToSide: multi ? false : this.viewPrefs().sideToSide });
    this.applyPreset(preset);
  }

  private applyPreset(preset: PagePreset): void {
    const view = this.host.view;
    if (!view) return;
    view.setMultiPage(preset === 'multi' || preset === 'book');
    view.setBookView(preset === 'book');
    if (preset === 'width') this.setZoom(ZOOM_FIT);
    else if (preset === 'one') this.fitPage();
    else {
      this.zoomChosen = true;
      view.setScale(view.fitPages(preset === PagePreset.Book ? 2 : this.viewPrefs().multiCount));
      this.zoom.set(view.zoomLevel);
      this.syncZoom();
      this.host.hooks.layout();
    }
    this.afterViewChange();
  }

  /** Field shading on or off: the results of fields in grey; not kept between visits. */
  toggleFieldShading(): void {
    this.fieldShading.update(on => !on);
    this.host.view?.setFieldShading(this.fieldShading());
  }

  /** Text boundaries on or off: a dotted frame round each page's text area; not kept between visits. */
  toggleTextBounds(): void {
    this.textBounds.update(on => !on);
    this.host.view?.setTextBoundaries(this.textBounds());
  }

  /** Hides the gaps between pages so they read as one sheet, or shows them again. */
  toggleTightPages(): void {
    const on = !this.viewPrefs().tight;
    this.savePrefs({ tight: on });
    this.host.view?.setTightPages(on);
    this.afterViewChange();
  }

  // ---- split window ----

  /** Split window on or off; the second pane opens at the kept divider position. */
  toggleSplit(): void {
    if (this.splitView) this.closeSplit();
    else this.openSplit(this.viewPrefs().split ?? 0.5);
  }

  get splitOpen(): boolean {
    return !!this.splitView;
  }

  /** The split window's second pane, while it is open. */
  get splitPane(): SplitView | null {
    return this.splitView;
  }

  private openSplit(ratio: number): void {
    const view = this.host.view;
    if (!view || this.splitView) return;
    this.splitView = new SplitView(view, {
      ratio,
      label: this.i18n.t('WORD_EDITOR_VIEW_SPLIT_DIVIDER'),
      closeLabel: this.i18n.t('WORD_EDITOR_VIEW_SPLIT_REMOVE'),
      changed: r => this.savePrefs({ split: r }),
      close: () => this.closeSplit(),
    });
    this.savePrefs({ split: this.splitView.ratio });
    this.splitTick.update(n => n + 1);
    this.host.hooks.resize();
  }

  closeSplit(): void {
    if (!this.splitView) return;
    this.splitView.dispose();
    this.splitView = null;
    this.savePrefs({ split: null });
    this.splitTick.update(n => n + 1);
    this.host.hooks.resize();
    this.host.view?.focus();
  }

  // ---- focus mode ----

  /** Focus mode on or off, the other way from now when `on` is left out; Escape leaves it. */
  toggleFocus(on = !this.focusing()): void {
    if (on === this.focusing()) return;
    this.focusing.set(on);
    this.host.hooks.resize();
    this.host.focus();
  }

  // ---- read mode ----

  /**
   * Read mode: the page area covers the editor and the text cannot change until Escape or the Close
   * button. Pages turn in the document's direction.
   */
  enterReading(): void {
    const view = this.host.view;
    if (!view || this.reading()) return;
    this.reading.set(true);
    view.setMode(ViewMode.View);
    this.outlining.set(false);
    view.setReading(this.readingOptions(), () => this.exitReading());
    view.setReadAids(this.viewPrefs().reader);
    this.syncZoom();
    view.focus();
  }

  exitReading(): void {
    const view = this.host.view;
    if (!this.reading()) return;
    this.reading.set(false);
    if (!view) return;
    view.setReadAids(null);
    view.setReading(null);
    view.setMode(this.host.mode());
    const prefs = this.viewPrefs();
    if (prefs.sideToSide && prefs.layout === DocView.Print) view.setSideToSide(true);
    this.syncZoom();
    this.afterViewChange();
  }

  /** Read mode turns screens (true) or scrolls (false). */
  setReadPaged(paged: boolean): void {
    this.savePrefs({ readPaged: paged });
    this.applyReader();
  }

  /** Read mode's Immersive Reader choices: line focus, text spacing, column width, page colour, syllables. */
  setReader(change: Partial<ReaderPrefs>): void {
    this.savePrefs({ reader: { ...this.viewPrefs().reader, ...change } });
    this.applyReader();
  }

  private applyReader(): void {
    const view = this.host.view;
    if (!view || !this.reading()) return;
    view.setReading(this.readingOptions());
    view.setReadAids(this.viewPrefs().reader);
    this.syncZoom();
  }

  private readingOptions(): Reading {
    const { readPaged, reader } = this.viewPrefs();
    const column =
      reader.column === ReadColumn.Narrow
        ? READ_COLUMN_NARROW
        : reader.column === ReadColumn.Wide
          ? READ_COLUMN_WIDE
          : READ_COLUMN;
    return { paged: readPaged, rtl: this.documentRtl(), column, spacing: reader.spacing };
  }

  /** Right to left when the document's first paragraph with text is, otherwise as the interface reads. */
  private documentRtl(): boolean {
    const doc = this.host.doc;
    const first = doc?.body.find(b => b.type === 'p' && paragraphText(b).trim());
    if (doc && first?.type === 'p') return !!doc.styles.para(first.pPr).bidi;
    return this.i18n.dir === TextDirection.Rtl;
  }

  private afterViewChange(): void {
    this.host.syncDocument();
    this.syncZoom();
    this.host.hooks.resize();
    this.host.focus();
  }
}
