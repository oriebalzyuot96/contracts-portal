import {
  afterNextRender,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  NgZone,
  Renderer2,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { setTranslator } from './engine/i18n';
import { EditorMode } from './core/enums/editor-mode.enum';
import { SidePanel } from './core/enums/side-panel.enum';
import { CountSummary } from './core/models/editor.models';
import { Version } from './core/models/version.models';
import { VersionOpenRequest } from './core/models/version-request.models';
import { ShellShortcutsService } from './core/services/shell-shortcuts/shell-shortcuts.service';
import { ShortcutHost } from './core/services/shell-shortcuts/models/shell-shortcuts.model';
import { ShellMenuService } from './core/services/shell-menu/shell-menu.service';
import { ShellVersionsService } from './core/services/shell-versions/shell-versions.service';
import { ShellModeService } from './core/services/shell-mode/shell-mode.service';
import { EditorSessionService } from './core/services/editor-session/editor-session.service';
import { ZOOM_FIT } from './core/services/editor-session/constants/editor-session-types.constants';
import { CommentLayoutService } from './core/services/comment-layout/comment-layout.service';
import { FeedbackService } from './core/services/feedback/feedback.service';
import { PageDecor } from './core/enums/editor-action.enum';
import { I18nService } from './core/services/i18n/i18n.service';
import { DisplayService } from './core/services/display/display.service';
import { EditorFeaturesService } from './core/services/editor-features/editor-features.service';
import { ReviewService } from './core/services/review/review.service';
import { SigningService } from './core/services/signing/signing.service';
import { FileActionsService } from './core/services/file-actions/file-actions.service';
import { PdfImportService } from './core/services/pdf-import/pdf-import.service';
import { CompareDocumentsService } from './core/services/compare-documents/compare-documents.service';
import { WordOcrLoaderService } from './core/services/ocr/word-ocr-loader.service';
import { MailMergeService } from './core/services/mail-merge/mail-merge.service';
import { ProtectionService } from './core/services/protection/protection.service';
import { SecureFileService } from './core/services/secure-file/secure-file.service';
import { runWithBusySignal } from './core/utils/busy.util';
import { cycleFocusRegion } from './core/utils/focus.util';
import { HUGE_DOC_PAGES } from '../shared/doc-scale.constants';
import { scheduleFrame, ScheduleSlot } from './core/utils/schedule.util';
import { CommentBalloons } from './features/editor/comment-balloons/comment-balloons.component';
import { PageSetupService } from './core/services/page-setup/page-setup.service';
import { WatermarkService } from './core/services/watermark/watermark.service';
import { FormControlsService } from './core/services/form-controls/form-controls.service';
import { fieldTexts } from './features/editor/field-texts';
import { FieldsUiService } from './core/services/fields-ui/fields-ui.service';
import { ViewportService } from './core/services/viewport/viewport.service';
import { ThumbnailStyleService } from './core/services/thumbnail-style/thumbnail-style.service';
import { GalleryService } from './core/services/gallery/gallery.service';
import { ConditionBadges } from './features/editor/contract-overlays/condition-badges.component';
import { ContractToolsService } from './core/services/contract-tools/contract-tools.service';
import { AutosaveService } from './core/services/autosave/autosave.service';
import { TypingAssistService } from './core/services/typing-assist/typing-assist.service';
import { ImproveService } from './core/services/improve/improve.service';
import { StylesService } from './core/services/styles/styles.service';
import { ListsService } from './core/services/lists/lists.service';
import { Cue } from './core/enums/cue.enum';
import { AppearanceService } from './core/services/appearance/appearance.service';
import { CollaborationService } from './core/services/collaboration/collaboration.service';
import { WordContractEditorApi } from './word-contract-editor.api';
import { CommandRegistryService } from './core/services/command-registry/command-registry.service';
import { CommandId } from './core/services/command-registry/enums/command-id.enum';
import { ClauseLockService } from './core/services/clause-lock/clause-lock.service';
import { PasteOptionsService } from './core/services/paste-options/paste-options.service';
import { ShellViewEventsService } from './core/services/shell-view-events/shell-view-events.service';
import { ViewEventsHost } from './core/services/shell-view-events/models/shell-view-events.model';
import type { EditorView } from './engine/view';
import { PdfKind } from './core/enums/pdf-export.enum';
import { IMPORT_WARNING_KEYS } from './shared/constants/import-warnings.constants';

/** Where F6 takes the keyboard from the page, in order: the toolbar, then the side tabs. */
const FOCUS_REGIONS = ['.wce-toolbar', '.wce-activity'];

/** Below this window width a document opens fitted to the width. */
const NARROW_WIDTH = 900;

/**
 * What both editor layouts share: opening documents into the engine, wiring the engine's events to
 * the session, the context menus, keyboard, resize and thumbnails. Each layout is a component that
 * extends this with its own template, styles and providers, so neither ships the other's.
 *
 * A layout's template must hold `#surface` (the engine's host), `#work` (the drop area) and, while
 * thumbnails are open, `#rail`.
 */
@Directive({
  host: {
    '[attr.dir]': 'dir',
    '[attr.lang]': 'lang',
    '[class.wce-focus]': 'session.focusing()',
    '(window:beforeunload)': 'beforeUnload($event)',
  },
})
export abstract class WordEditorShellBase extends WordContractEditorApi {
  protected readonly session = inject(EditorSessionService);
  protected readonly feedback = inject(FeedbackService);
  protected readonly review = inject(ReviewService);
  protected readonly signing = inject(SigningService);
  protected readonly comments = inject(CommentLayoutService);
  protected readonly pageSetup = inject(PageSetupService);
  protected readonly watermark = inject(WatermarkService);
  protected readonly formControls = inject(FormControlsService);
  protected readonly styles = inject(StylesService);
  private readonly improve = inject(ImproveService);
  protected readonly gallery = inject(GalleryService);
  protected readonly lists = inject(ListsService);
  private readonly modes = inject(ShellModeService);
  private readonly i18n = inject(I18nService);
  private readonly versions = inject(ShellVersionsService);
  protected readonly files = inject(FileActionsService);
  protected readonly pdfImport = inject(PdfImportService);
  protected readonly compareDocs = inject(CompareDocumentsService);
  protected readonly wordOcr = inject(WordOcrLoaderService);
  protected readonly mailMerge = inject(MailMergeService);

  /** The open document's pages as PDF bytes, laid out as shown; null when nothing is open. */
  pdfBytes(): Promise<Uint8Array | null> {
    return this.files.pdfBytes();
  }

  protected readonly tools = inject(ContractToolsService);
  protected readonly autosave = inject(AutosaveService);
  protected readonly typing = inject(TypingAssistService);
  protected readonly protect = inject(ProtectionService);
  protected readonly secure = inject(SecureFileService);
  protected readonly collab = inject(CollaborationService);
  protected readonly registry = inject(CommandRegistryService);
  protected readonly locks = inject(ClauseLockService);
  private readonly shortcuts = inject(ShellShortcutsService);
  private readonly menus = inject(ShellMenuService);
  private readonly pasteOptions = inject(PasteOptionsService);
  private readonly viewEvents = inject(ShellViewEventsService);
  protected readonly zone = inject(NgZone);
  private readonly renderer = inject(Renderer2);
  protected readonly PdfKind = PdfKind;
  protected readonly t = this.i18n.t.bind(this.i18n);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly dir = this.i18n.dir;
  protected readonly lang = this.i18n.locale;

  protected readonly featureSet = inject(EditorFeaturesService);
  protected readonly appearance = inject(AppearanceService);
  readonly Panel = SidePanel;
  protected readonly Mode = EditorMode;
  protected readonly menu = this.menus.menu;
  protected readonly countOpen = signal<CountSummary | null>(null);
  protected readonly thumbsOpen = signal(false);
  /** Set once the person opens or closes the thumbnails, so the feature default no longer applies. */
  private thumbsTouched = false;
  private tableResizeHinted = false;
  protected readonly viewport = inject(ViewportService);
  protected readonly thumbStyle = inject(ThumbnailStyleService);
  protected readonly fieldsUi = inject(FieldsUiService);

  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly work = viewChild.required<ElementRef<HTMLElement>>('work');
  private readonly rail = viewChild<ElementRef<HTMLElement>>('rail');
  private readonly balloons = viewChild(CommentBalloons, { read: ElementRef });
  private readonly badges = viewChild(ConditionBadges, { read: ElementRef });
  private readonly resizeSlot = new ScheduleSlot();
  private readonly thumbSlot = new ScheduleSlot();
  private drawnRail: HTMLElement | null = null;

  constructor() {
    super();
    setTranslator((key, params) =>
      this.i18n.t(key, params as Record<string, string | number> | undefined)
    );
    const display = inject(DisplayService);
    display.attach(this.host.nativeElement);
    this.appearance.attach(this.host.nativeElement);
    this.session.sound.onCue = cue => this.appearance.react(cue);
    let lastSide = this.session.side();
    effect(() => {
      const side = this.session.side();
      if (side === lastSide) return;
      lastSide = side;
      untracked(() => this.session.sound.play(Cue.Whoosh));
    });
    effect(() => {
      this.featureSet.set(this.features());
      untracked(() => {
        display.refresh();
        this.appearance.refresh();
        if (!this.thumbsTouched && this.thumbsOpen() !== this.featureSet.thumbnailsOpen()) {
          const want = this.featureSet.thumbnailsOpen();
          const laying = this.session.layingOut();
          if (want && laying !== null && laying >= HUGE_DOC_PAGES) return;
          this.thumbsOpen.set(want);
          if (want) this.renderThumbs();
        }
        const s = this.session;
        const side = s.side();
        if (side && !s.panelAllowed(side)) s.side.set(null);
        if (!this.modes.allowed(s.mode()) && s.ready()) this.setMode(EditorMode.Edit, true);
      });
    });
    this.session.hooks = {
      layout: () => {
        this.comments.schedule();
        this.protect.repaint();
        this.tools.layoutTick.update(n => n + 1);
        this.collab.repaint();
      },
      mode: mode => this.setMode(mode, true),
      resize: () => scheduleFrame(() => this.onResize()),
    };
    effect(() => {
      if (!this.thumbsOpen()) untracked(() => this.releaseThumbs());
    });
    effect(() => {
      this.thumbStyle.modern();
      untracked(() => this.renderThumbs());
    });
    // Enforced protection and the person's role decide the mode; the switch follows them.
    effect(() => {
      const mode = this.protect.requiredMode();
      if (mode && this.session.ready()) untracked(() => this.setMode(mode, true));
    });
    effect(() => {
      const room = this.collaboration();
      untracked(
        () =>
          void this.collab.start(room, data =>
            this.load(data, this.session.fileName(), this.session.mode())
          )
      );
    });
    effect(() => {
      const on = this.featureSet.importPdf();
      this.registry.setShellActions({
        [CommandId.ImportPdf]: on ? () => this.pdfImport.request() : undefined,
      });
    });
    this.compareDocs.loader = (data, name, mode) => this.load(data, name, mode);
    this.registry.setShellActions({
      [CommandId.Comment]: () => this.comments.start(),
      [CommandId.WordCount]: () => this.openCount(),
      [CommandId.Print]: () => this.print(),
      [CommandId.Save]: () =>
        this.embedded() || !this.featureSet.header()
          ? this.files.downloadCopy()
          : this.files.save(),
    });
    // Keys, resizes and drags arrive far more often than they change anything, so they are heard
    // outside zone.js; a key the shortcuts handle enters it again.
    const onKey = (e: KeyboardEvent) => {
      const before = e.defaultPrevented;
      this.onDocKey(e);
      if (!before && e.defaultPrevented) this.zone.run(() => undefined);
    };
    const onResize = () => this.resizeSlot.frame(() => this.onResize());
    const onDragOver = (e: DragEvent) => e.preventDefault();
    const stopListening = this.zone.runOutsideAngular(() => [
      this.renderer.listen('document', 'keydown', onKey),
      this.renderer.listen('window', 'resize', onResize),
    ]);
    let work: HTMLElement | null = null;
    afterNextRender(() => {
      work = this.work().nativeElement;
      this.zone.runOutsideAngular(() => work?.addEventListener('dragover', onDragOver));
    });
    inject(DestroyRef).onDestroy(() => {
      stopListening.forEach(stop => stop());
      work?.removeEventListener('dragover', onDragOver);
      this.resizeSlot.cancel();
      this.thumbSlot.cancel();
      this.comments.dispose();
      this.session.teardown();
    });
  }

  protected override async load(
    data: ArrayBuffer | Uint8Array,
    name: string,
    mode = EditorMode.Edit
  ) {
    const s = this.session;
    this.feedback.clear();
    try {
      const file = await this.secure.unlock(
        data instanceof Uint8Array ? data : new Uint8Array(data),
        name
      );
      if (!file) return;
      // The engine loads with the first document, keeping it out of the first download.
      const [{ DocxDocument }, { Editor }, { EditorView }] = await Promise.all([
        import('./engine/document'),
        import('./engine/editor'),
        import('./engine/view'),
      ]);
      const doc = await DocxDocument.open(file.data);
      this.secure.opened(file.password);
      s.teardown();
      this.tools.preview.set(null);
      this.typing.clear();
      this.protect.applyAuthorFromRoles();
      const editor = new Editor(doc);
      editor.author = s.author();
      // Known before the view's first layout, so attaching it lays nothing out again.
      editor.placeholderSyntax = s.placeholderSyntax();
      // A converted .doc is saved as a .docx, as Word's Convert does.
      s.fileName.set(doc.convertedFrom ? name.replace(/\.doc$/i, '.docx') : name);
      s.ready.set(true);
      s.placeholderValues.set({});
      s.placeholderRows.set({});
      s.activeComment.set(null);
      s.painter.set(null);
      this.comments.clearDraft();
      const host = this.surface().nativeElement;
      this.comments.attach(host);
      // The engine's listeners run outside zone.js: the shell updates through signals, so a key or
      // pointer move in the document does not check the whole application.
      const view: EditorView = this.zone.runOutsideAngular(
        () =>
          new EditorView(
            host,
            editor,
            this.viewEvents.create(this.viewHost, doc, () => view)
          )
      );
      // The balloon layer lives inside the scrolling host so it moves with the pages.
      const layer = this.balloons()?.nativeElement;
      if (layer) host.appendChild(layer);
      const badges = this.badges()?.nativeElement;
      if (badges) host.appendChild(badges);
      view.fieldTexts = fieldTexts(this.t);
      view.tableTexts = {
        select: this.t('WORD_EDITOR_TABLE_SELECT_TABLE'),
        remove: this.t('WORD_EDITOR_TABLE_DELETE'),
        selectRow: this.t('WORD_EDITOR_TABLE_SELECT_ROW'),
        selectColumn: this.t('WORD_EDITOR_TABLE_SELECT_COLUMN'),
        addRow: this.t('WORD_EDITOR_TABLE_ROW_BELOW'),
        addColumn: this.t('WORD_EDITOR_TABLE_COL_AFTER'),
        resize: this.t('WORD_EDITOR_TABLE_RESIZE'),
        move: this.t('WORD_EDITOR_TABLE_MOVE'),
        copy: this.t('WORD_EDITOR_TABLE_COPY'),
        cut: this.t('WORD_EDITOR_TABLE_CUT'),
        paste: this.t('WORD_EDITOR_TABLE_PASTE'),
        duplicate: this.t('WORD_EDITOR_TABLE_DUPLICATE'),
      };
      view.setLabel(this.t('WORD_EDITOR_DOCUMENT_EDITOR_LABEL'));
      s.attach(doc, editor, view);
      this.pasteOptions.attach(editor, view);
      await this.protect.attach(name);
      this.setMode(this.protect.startMode(mode), true);
      s.setZoom(innerWidth < NARROW_WIDTH ? ZOOM_FIT : s.zoom(), false);
      s.restoreView();
      s.syncDocument(s.layingOut() === null);
      s.syncFormat();
      view.focus();
      this.collab.attached();
      if (doc.importWarnings.length) {
        const items = doc.importWarnings.map(w => this.t(IMPORT_WARNING_KEYS[w])).join('; ');
        this.feedback.info('WORD_EDITOR_MSG_IMPORT_WARNINGS', { items });
      } else if (doc.convertedFrom) this.feedback.info('WORD_EDITOR_MSG_CONVERTED_DOC');
      else if (!this.improve.suggest()) this.hintTableResize(doc.body.some(b => b.type === 'tbl'));
      this.autosave.loader = bytes => this.load(bytes, s.fileName(), EditorMode.Edit);
      void this.autosave.attach(s.author(), this.documentKey() || s.fileName(), doc.modified);
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_OPEN');
    }
  }

  /** Says once per visit that table borders drag to resize, with a button that turns that off. */
  private hintTableResize(hasTable: boolean): void {
    const s = this.session;
    if (this.tableResizeHinted || !hasTable || !s.viewPrefs().tableResize) return;
    this.tableResizeHinted = true;
    this.feedback.info('WORD_EDITOR_TABLE_RESIZE_HINT', undefined, {
      label: 'WORD_EDITOR_TABLE_RESIZE_TURN_OFF',
      valid: () => s.viewPrefs().tableResize,
      run: () => s.viewing.toggleDecor(PageDecor.TableResize),
    });
  }

  // ---- modes ----

  protected override setMode(mode: EditorMode, quiet = false) {
    this.modes.set(mode, quiet);
  }

  protected onResize() {
    if (this.session.view && this.session.zoom() === ZOOM_FIT)
      this.session.setZoom(ZOOM_FIT, false);
    else this.session.autoFit();
    this.comments.schedule();
  }

  private readonly viewHost: ViewEventsHost = {
    rail: () => (this.thumbsOpen() ? (this.rail()?.nativeElement ?? null) : null),
    renderThumbs: () => this.renderThumbs(),
    shortcut: e => this.shortcut(e),
    onResize: () => this.onResize(),
  };

  // ---- keyboard ----

  private readonly shortcutHost: ShortcutHost = {
    countOpen: () => !!this.countOpen(),
    closeCount: () => this.closeCount(),
    stopFieldPainter: () => this.stopFieldPainter(),
    canSave: () => !this.embedded() && this.featureSet.header(),
    requestSave: () => {
      if (!this.embedded()) return false;
      this.saveRequested.emit();
      return true;
    },
    cycleRegion: back =>
      cycleFocusRegion(this.host.nativeElement, FOCUS_REGIONS, back, () => this.session.focus()),
  };

  private shortcut(e: KeyboardEvent): boolean {
    return this.shortcuts.handle(e, this.shortcutHost);
  }

  protected onDocKey(e: KeyboardEvent) {
    this.shortcuts.handleDocKey(e, this.host.nativeElement, this.shortcutHost);
  }

  protected beforeUnload(e: BeforeUnloadEvent) {
    if (this.embedded() || !this.session.dirty()) return;
    e.preventDefault();
    e.returnValue = '';
  }

  // ---- context menu ----

  protected closeMenu() {
    this.menus.close();
  }

  protected menuAction(action: string) {
    this.menus.run(action);
  }

  // ---- word count, thumbnails, side panels ----

  protected openCount() {
    const ed = this.session.editor;
    if (!ed) return;
    this.countOpen.set({
      doc: ed.stats(),
      sel: ed.collapsed ? null : ed.stats(true),
      pages: this.session.pageCount(),
    });
  }

  protected closeCount() {
    this.countOpen.set(null);
    this.session.focus();
  }

  protected toggleThumbs() {
    this.thumbsTouched = true;
    this.thumbsOpen.update(v => !v);
    this.renderThumbs();
    scheduleFrame(() => this.onResize());
  }

  /** Redraws the thumbnail rail once in the next frame, however many changes asked for it. */
  private renderThumbs() {
    if (!this.thumbsOpen()) return;
    this.thumbSlot.frame(() => {
      const rail = this.rail()?.nativeElement;
      if (!rail || !this.session.view || !this.thumbsOpen()) return;
      this.drawnRail = rail;
      this.session.view.renderThumbs(rail, n => this.t('WORD_EDITOR_PAGE_N', { n }));
    });
  }

  /** Lets the view stop observing and copying into the rail once the thumbnails are closed. */
  private releaseThumbs() {
    this.thumbSlot.cancel();
    if (this.drawnRail) this.session.view?.releaseThumbs(this.drawnRail);
    this.drawnRail = null;
  }

  protected stopFieldPainter() {
    if (this.session.view) this.session.view.painter = null;
    this.session.refreshFields();
  }

  closeSide() {
    const side = this.session.side();
    if (side) this.session.toggleSide(side);
  }

  // ---- saving, versions and export ----

  openVersion(req: VersionOpenRequest) {
    void runWithBusySignal(this.opening, () =>
      this.versions.open(req, (data, name, mode) => this.load(data, name, mode))
    );
  }

  /** Compare documents: the differences from an older version become tracked changes to review. */
  compareVersion(version: Version) {
    void runWithBusySignal(this.opening, () => this.versions.compare(version));
  }

  protected print() {
    window.print();
  }
}
