import { WatermarkDialog } from '../features/editor/watermark-dialog/watermark-dialog.component';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  signal,
  untracked,
  ViewEncapsulation,
  afterNextRender,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SidePanel } from '../core/enums/side-panel.enum';
import { PageDecor } from '../core/enums/editor-action.enum';
import { ThemeMode } from '../core/enums/theme.enum';
import { ThemeService } from '../core/services/theme/theme.service';
import { TranslationKey } from '../core/i18n/translation-key';
import { Button } from '../shared/ui/button/button.component';
import { ContextMenu } from '../shared/ui/context-menu/context-menu.component';
import { Icon } from '../shared/ui/icon/icon.component';
import { ExportAction } from '../features/editor/top-bar/enums/export-action.enum';
import { DocumentFormat } from '../core/enums/document-format.enum';
import { FeedbackToasts } from './feedback-toasts/feedback-toasts.component';
import { Skeleton } from '../shared/ui/skeleton/skeleton.component';
import { EditorEventsService } from '../core/services/events/editor-events.service';
import { LookScene } from '../features/editor/look-scene/look-scene.component';
import { CommentBalloons } from '../features/editor/comment-balloons/comment-balloons.component';
import { DisplayPanel } from '../features/editor/display-panel/display-panel.component';
import { FilePasswordDialog } from '../features/editor/file-password-dialog/file-password-dialog.component';
import { ListDialog } from '../features/editor/list-dialog/list-dialog.component';
import { ListValueDialog } from '../features/editor/list-value-dialog/list-value-dialog.component';
import { BookReaderService } from '../core/services/book-reader/book-reader.service';
import { BookReader } from '../features/editor/book-reader/book-reader.component';
import { ThumbsHead } from '../features/editor/thumbs-head/thumbs-head.component';
import { PageSetupDialog } from '../features/editor/page-setup-dialog/page-setup-dialog.component';
import { CommandPalette } from '../features/editor/command-palette/command-palette.component';
import { PasteOptionsChip } from '../features/editor/paste-options-chip/paste-options-chip.component';
import { FocusExit } from '../features/editor/focus-exit/focus-exit.component';
import { PdfExportDialog } from '../features/editor/pdf-export-dialog/pdf-export-dialog.component';
import { OcrDialog } from '../features/editor/ocr-dialog/ocr-dialog.component';
import { PdfImportDialog } from '../features/editor/pdf-import-dialog/pdf-import-dialog.component';
import { CompareDialog } from '../features/editor/compare-dialog/compare-dialog.component';
import { ClauseUnlockDialog } from '../features/editor/clause-unlock-dialog/clause-unlock-dialog.component';
import { DropdownOption } from '../shared/ui/dropdown/dropdown.types';
import { PdfKind } from '../core/enums/pdf-export.enum';
import { StyleDialog } from '../features/editor/style-dialog/style-dialog.component';
import { WordEditorFeatures } from '../core/models/editor-features.models';
import { EditorLook } from '../core/enums/look.enum';
import { environment } from 'src/environments/environment';
import { ParagraphDialog } from '../features/editor/paragraph-dialog/paragraph-dialog.component';
import { CharacterDialog } from '../features/editor/character-dialog/character-dialog.component';
import { PropertiesDialog } from '../features/editor/properties-dialog/properties-dialog.component';
import { TableDialog } from '../features/editor/table-dialog/table-dialog.component';
import { InsertDialogs } from '../features/editor/insert-dialogs/insert-dialogs.component';
import { ReferencesDialogs } from '../features/editor/references-dialogs/references-dialogs.component';
import { ConditionDialog } from '../features/editor/contract-dialogs/condition-dialog.component';
import { VariableDialog } from '../features/editor/contract-dialogs/variable-dialog.component';
import { ContractOverlays } from '../features/editor/contract-overlays/contract-overlays.component';
import { ConditionBadges } from '../features/editor/contract-overlays/condition-badges.component';
import { ReferenceDialog } from '../features/editor/reference-dialog/reference-dialog.component';
import { PictureDialog } from '../features/editor/picture-dialog/picture-dialog.component';
import { InsertPictureDialog } from '../features/editor/insert-picture-dialog/insert-picture-dialog.component';
import { ShapeDialog } from '../features/editor/shape-dialog/shape-dialog.component';
import { ChartDialog } from '../features/editor/chart-dialog/chart-dialog.component';
import { FontworkDialog } from '../features/editor/fontwork-dialog/fontwork-dialog.component';
import { MailMergeDialog } from '../features/editor/mail-merge-dialog/mail-merge-dialog.component';
import { FormulaDialog } from '../features/editor/formula-dialog/formula-dialog.component';
import { SelectionPane } from '../features/editor/selection-pane/selection-pane.component';
import { Toolbar } from '../features/editor/toolbar/toolbar.component';
import { MiniToolbar } from '../features/editor/mini-toolbar/mini-toolbar.component';
import { WordCountDialog } from '../features/editor/word-count-dialog/word-count-dialog.component';
import { ControlDialog } from '../features/editor/control-dialog/control-dialog.component';
import { ControlPropsDialog } from '../features/editor/control-props-dialog/control-props-dialog.component';
import { EDITOR_PROVIDERS } from '../word-contract-editor.providers';
import { WordEditorShellBase } from '../word-contract-editor.base';
import { I18nService } from '../core/services/i18n/i18n.service';
import { ContractI18nService } from './contract-i18n.service';
import { logoSource } from './contract-logo';
import { scheduleAfter } from '../core/utils/schedule.util';
import type { ToolTab } from './contract-editor.types';
import { CollabStatus } from '../core/enums/collab-status.enum';
import { ContractStatusTone } from '../core/enums/contract-status-tone.enum';
import { ContractToolsPane } from './tools-pane/contract-tools-pane.component';
import { CONTRACT_EDITOR } from './contract-editor.token';
import { ContractHeaderActions } from './header-actions/contract-header-actions.component';
import { CommandId } from '../core/services/command-registry/enums/command-id.enum';
import { ZOOM_FIT } from '../core/services/editor-session/constants/editor-session-types.constants';
import { ContractPhoneBar } from './phone-bar/contract-phone-bar.component';
import { ContractPhoneMenu } from './phone-menu/contract-phone-menu.component';
import { ContractFooter } from './footer/contract-footer.component';
import { Tour } from '../shared/ui/tour/tour.component';
import { FeatureGuideDialog } from '../features/editor/feature-guide-dialog/feature-guide-dialog.component';
import { CONTRACT_TOUR_STEPS } from './constants/contract-tour.constants';

const TOOL_TABS: readonly ToolTab[] = [
  {
    panel: SidePanel.Placeholders,
    icon: 'braces',
    label: 'WORD_EDITOR_CONTRACT_TAB_FIELDS',
    testId: 'contract-tab-fields',
  },
  {
    panel: SidePanel.Signatures,
    icon: 'signature',
    label: 'WORD_EDITOR_SIGNATURES',
    testId: 'contract-tab-signatures',
  },
  {
    panel: SidePanel.Outline,
    icon: 'outline',
    label: 'WORD_EDITOR_NAVIGATION',
    testId: 'contract-tab-outline',
  },
  {
    panel: SidePanel.Find,
    icon: 'search',
    label: 'WORD_EDITOR_CONTRACT_TAB_FIND',
    testId: 'contract-tab-find',
  },
  {
    panel: SidePanel.Comments,
    icon: 'comment',
    label: 'WORD_EDITOR_CONTRACT_TAB_COMMENTS',
    testId: 'contract-tab-comments',
  },
  {
    panel: SidePanel.Review,
    icon: 'review',
    label: 'WORD_EDITOR_REVIEW',
    testId: 'contract-tab-review',
  },
  {
    panel: SidePanel.Versions,
    icon: 'history',
    label: 'WORD_EDITOR_VERSIONS',
    testId: 'contract-tab-versions',
  },
  {
    panel: SidePanel.Properties,
    icon: 'settings',
    label: 'WORD_EDITOR_PROPERTIES_TAB',
    testId: 'contract-tab-properties',
  },
  {
    panel: SidePanel.Styles,
    icon: 'text',
    label: 'WORD_EDITOR_CONTRACT_TAB_STYLES',
    testId: 'contract-tab-styles',
  },
  {
    panel: SidePanel.Accessibility,
    icon: 'accessibility',
    label: 'WORD_EDITOR_ACCESSIBILITY',
    testId: 'contract-tab-accessibility',
  },
  {
    panel: SidePanel.Gallery,
    icon: 'quickParts',
    label: 'WORD_EDITOR_GALLERY_SHORT',
    testId: 'contract-tab-gallery',
  },
  {
    panel: SidePanel.TemplateCheck,
    icon: 'check',
    label: 'WORD_EDITOR_TEMPLATE_CHECK',
    testId: 'contract-tab-check',
  },
  {
    panel: SidePanel.ClauseLibrary,
    icon: 'bookmark',
    label: 'WORD_EDITOR_CLAUSE_LIBRARY',
    testId: 'contract-tab-library',
  },
  {
    panel: SidePanel.Shortcuts,
    icon: 'keyboard',
    label: 'WORD_EDITOR_SHORTCUTS_TITLE',
    testId: 'contract-tab-shortcuts',
  },
];

/**
 * Styles, versions, signature fields and ready-made content only change the document, and the
 * variables, comments and review panels are for working on it, so view mode leaves them all out.
 * Reading keeps navigation, find and accessibility.
 */
const EDIT_ONLY_TABS: readonly SidePanel[] = [
  SidePanel.Properties,
  SidePanel.Styles,
  SidePanel.Versions,
  SidePanel.Signatures,
  SidePanel.Gallery,
  SidePanel.Placeholders,
  SidePanel.Comments,
  SidePanel.Review,
  SidePanel.TemplateCheck,
  SidePanel.ClauseLibrary,
];

/**
 * Creating and editing a template shows the tools that apply to a template, namely tracked changes and
 * review, versions and compare, sounds (which still follow the app's setting), and the Simple / Advanced
 * design switch, starting in Advanced until the person picks one. Protection and the
 * signature and recipient fields stay off. The `features` input can still turn any of them on or off.
 */
const EXPORT_FORMATS: readonly ExportAction[] = [
  ExportAction.Odt,
  ExportAction.Epub,
  ExportAction.Html,
  ExportAction.Text,
  ExportAction.Template,
  ExportAction.Rtf,
  ExportAction.Doc,
];

function templateFeaturesFromEnvironment(): WordEditorFeatures {
  const { features, isOcrEnabled } = environment.templateWordEditor;
  const advanced = features.advancedLook;
  return {
    ...features,
    ocr: features.ocr && isOcrEnabled,
    advancedLook:
      advanced === false
        ? false
        : {
            ...(advanced === true ? {} : (advanced ?? {})),
            switch: true,
            start: EditorLook.Advanced,
          },
  };
}

/**
 * The Word editor as the contract template screens show it: a contract header with the file's
 * state, the formatting toolbar, the pages rail, the document, and a contract tools panel that
 * opens on the template's fields. It runs on the same engine and services as
 * `dc-word-contract-editor`, which keeps its own layout for the samples.
 */
@Component({
  selector: 'dc-wce-contract-editor',
  imports: [
    BookReader,
    ThumbsHead,
    Toolbar,
    MiniToolbar,
    DisplayPanel,
    CommentBalloons,
    ParagraphDialog,
    CharacterDialog,
    PropertiesDialog,
    TableDialog,
    InsertDialogs,
    ReferencesDialogs,
    ReferenceDialog,
    PictureDialog,
    InsertPictureDialog,
    ShapeDialog,
    ChartDialog,
    FontworkDialog,
    MailMergeDialog,
    FormulaDialog,
    SelectionPane,
    ContextMenu,
    WordCountDialog,
    PageSetupDialog,
    StyleDialog,
    ListDialog,
    ListValueDialog,
    ControlDialog,
    ControlPropsDialog,
    ConditionDialog,
    VariableDialog,
    ContractOverlays,
    ConditionBadges,
    FilePasswordDialog,
    WatermarkDialog,
    Button,
    Icon,
    FeedbackToasts,
    TranslatePipe,
    Skeleton,
    LookScene,
    CommandPalette,
    PasteOptionsChip,
    FocusExit,
    PdfExportDialog,
    PdfImportDialog,
    CompareDialog,
    OcrDialog,
    ClauseUnlockDialog,
    ContractHeaderActions,
    ContractToolsPane,
    ContractPhoneBar,
    ContractPhoneMenu,
    ContractFooter,
    Tour,
    FeatureGuideDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './contract-editor.component.html',
  styleUrls: [
    '../word-contract-editor.component.scss',
    '../word-contract-editor.document.scss',
    '../word-contract-editor.effects.scss',
    '../word-contract-editor.motion.scss',
    './contract-editor.component.scss',
  ],
  providers: [
    ...EDITOR_PROVIDERS,
    { provide: I18nService, useClass: ContractI18nService },
    { provide: CONTRACT_EDITOR, useExisting: forwardRef(() => ContractEditorComponent) },
  ],
  host: { class: 'wce-root wce-contract', '(document:keydown.escape)': 'closePagesSheet()' },
})
export class ContractEditorComponent extends WordEditorShellBase {
  readonly CollabStatus = CollabStatus;
  protected readonly CommandId = CommandId;
  protected readonly bookReader = inject(BookReaderService);
  protected readonly theme = inject(ThemeService);
  protected readonly events = inject(EditorEventsService);
  private readonly texts = inject(I18nService);
  /** The company's logo (URL, data URL or bare base64), shown in the header in place of the document mark. */
  readonly brandLogo = input<string | null>(null);
  /** Whether the tools panel starts open on the template's fields (never on phones). */
  readonly sidePanelOpen = input(true);
  protected readonly logoSrc = computed(() => logoSource(this.brandLogo()));
  readonly dark = computed(() => this.theme.mode() === ThemeMode.Dark);
  readonly toolTabs = computed(() =>
    TOOL_TABS.filter(
      t =>
        (!this.readonly() || !EDIT_ONLY_TABS.includes(t.panel)) &&
        this.session.panelAllowed(t.panel)
    )
  );
  readonly displayOpen = signal(false);
  /** The header's download menu: every format the full editor offers. */
  readonly exportOptions: DropdownOption<ExportAction | ''>[] = [
    { value: ExportAction.Docx, label: this.texts.t('WORD_EDITOR_EXPORT_DOCX'), icon: 'download', testId: 'contract-export-docx' },
    { value: ExportAction.Pdf, label: this.texts.t('WORD_EDITOR_EXPORT_PDF'), icon: 'filePdf', testId: 'contract-export-pdf' },
    { value: ExportAction.PdfA, label: this.texts.t('WORD_EDITOR_EXPORT_PDFA'), icon: 'filePdf', testId: 'contract-export-pdfa' },
    { value: ExportAction.Odt, label: this.texts.t('WORD_EDITOR_EXPORT_ODT'), icon: 'download', testId: 'contract-export-odt' },
    { value: ExportAction.Epub, label: this.texts.t('WORD_EDITOR_EXPORT_EPUB'), icon: 'download', testId: 'contract-export-epub' },
    { value: ExportAction.Html, label: this.texts.t('WORD_EDITOR_EXPORT_HTML'), icon: 'download', testId: 'contract-export-html' },
    { value: ExportAction.Text, label: this.texts.t('WORD_EDITOR_EXPORT_TEXT'), icon: 'download', testId: 'contract-export-text' },
    { value: ExportAction.Doc, label: this.texts.t('WORD_EDITOR_EXPORT_DOC'), icon: 'download', testId: 'contract-export-doc' },
    { value: ExportAction.Rtf, label: this.texts.t('WORD_EDITOR_EXPORT_RTF'), icon: 'download', testId: 'contract-export-rtf' },
    { value: ExportAction.Template, label: this.texts.t('WORD_EDITOR_EXPORT_TEMPLATE'), icon: 'download', testId: 'contract-export-template' },
    { value: ExportAction.Signed, label: this.texts.t('WORD_EDITOR_EXPORT_SIGNED'), icon: 'signature', testId: 'contract-export-signed' },
    { value: ExportAction.Json, label: this.texts.t('WORD_EDITOR_EXPORT_JSON'), icon: 'layers', testId: 'contract-export-json' },
    { value: ExportAction.Print, label: this.texts.t('WORD_EDITOR_EXPORT_PRINT'), icon: 'print', testId: 'contract-export-print' },
  ];
  /** Page grid and rulers, as in the full editor's status bar, kept between visits; formatting marks and snap for this visit. */
  protected readonly showGrid = computed(() => this.session.viewPrefs().grid);
  protected readonly showRulers = computed(() => this.session.viewPrefs().rulers);
  protected readonly showMarks = computed(() => this.session.viewing.marks());
  protected readonly snapOn = signal(true);
  protected readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly tourSteps = CONTRACT_TOUR_STEPS;
  readonly tourOpen = signal(false);
  readonly guideOpen = signal(false);
  /** The file name split for the header: the name, and its extension as a badge. */
  protected readonly docName = computed(() => {
    const full = this.session.fileName() || this.fileName();
    const m = /^(.*)\.(docx|docm|doc)$/i.exec(full);
    return m ? { name: m[1], ext: m[2].toUpperCase() } : { name: full, ext: '' };
  });
  readonly fieldCount = computed(() => {
    const t = this.session.template();
    return t.values.length + t.repeats.length;
  });
  protected readonly status = computed<{ label: TranslationKey; tone: ContractStatusTone }>(() => {
    if (this.readonly())
      return { label: 'WORD_EDITOR_CONTRACT_STATUS_VIEW_ONLY', tone: ContractStatusTone.View };
    return this.session.dirty()
      ? { label: 'WORD_EDITOR_CONTRACT_STATUS_UNSAVED', tone: ContractStatusTone.Dirty }
      : { label: 'WORD_EDITOR_CONTRACT_STATUS_CLEAN', tone: ContractStatusTone.Clean };
  });

  constructor() {
    super();
    // Runs after the base editor's own features effect, so the template defaults win over the basic ones.
    effect(() => {
      const asked = this.features();
      untracked(() => {
        this.featureSet.set({ ...templateFeaturesFromEnvironment(), ...asked });
        this.appearance.refresh();
      });
    });
    // Inside the app the editor takes the app's light/dark, like every other screen.
    afterNextRender(() => {
      if (this.embedded()) this.theme.followPage();
    });
    // A new document builds a new page view, which starts without the grid and rulers.
    effect(() => {
      if (this.session.ready())
        untracked(() => {
          this.session.viewing.applyDecor();
          if (this.session.view) this.session.view.snapping = this.snapOn();
        });
    });
    // On phones the pages are a sheet over the document, opened from the footer; it starts closed.
    effect(() => {
      if (this.viewport.phone()) untracked(() => this.thumbsOpen.set(false));
    });
    // On small phones a newly opened document fits the width; the zoom buttons still change it.
    effect(() => {
      if (this.viewport.compact() && this.session.ready())
        untracked(() => this.session.setZoom(ZOOM_FIT, false));
    });
    // An embedding page owns the name (a template renamed after its file opened, for one), so the
    // header and a downloaded copy follow it.
    effect(() => {
      const name = this.fileName();
      const ready = this.session.ready();
      if (this.embedded() && ready && name) untracked(() => this.session.fileName.set(name));
    });
  }

  /** Shows the tour again, from the Help menu. */
  startTour(): void {
    this.guideOpen.set(false);
    this.tourOpen.set(true);
  }

  protected endTour(): void {
    this.tourOpen.set(false);
  }

  ngOnInit(): void {
    // On phones the panel is a sheet over the page, so it waits for a tab.
    if (this.sidePanelOpen() && !this.session.side() && !this.viewport.phone()) {
      this.session.side.set(SidePanel.Placeholders);
    }
  }

  /** On phones a chosen page closes the sheet, once the editor has moved to it. */
  /** Up to two letters for a person's chip: the first letters of their first and last names. */
  initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    const first = [...parts[0]][0] ?? '';
    const last = parts.length > 1 ? ([...parts[parts.length - 1]][0] ?? '') : '';
    return (first + last).toUpperCase();
  }

  protected onRailClick(event: Event) {
    if (!(this.viewport.phone() || this.thumbStyle.modern()) || !(event.target as HTMLElement).closest('.dx-thumb')) return;
    scheduleAfter(() => this.closePagesSheet(), 0);
  }

  protected closePagesSheet() {
    if ((this.viewport.phone() || this.thumbStyle.modern()) && this.thumbsOpen()) this.toggleThumbs();
  }

  openTab(panel: SidePanel) {
    if (this.session.side() !== panel) this.session.openSide(panel);
  }

  tabLabel(): TranslationKey {
    return (
      this.toolTabs().find(t => t.panel === this.session.side())?.label ??
      'WORD_EDITOR_CONTRACT_TOOLS'
    );
  }

  runExport(action: string): void {
    if (action === ExportAction.Docx) void this.files.downloadCopy();
    else if (action === ExportAction.Pdf) this.files.requestPdf(PdfKind.Standard);
    else if (action === ExportAction.PdfA) this.files.requestPdf(PdfKind.Archive);
    else if (action === ExportAction.Signed) void this.files.exportSigned();
    else if (action === ExportAction.Json) void this.files.exportJson();
    else if (action === ExportAction.Print) window.print();
    else if (EXPORT_FORMATS.includes(action as ExportAction))
      void this.files.exportAs(action as string as DocumentFormat);
  }

  protected toggleGrid(): void {
    this.session.viewing.toggleDecor(PageDecor.Grid);
  }

  protected toggleRulers(): void {
    this.session.viewing.toggleDecor(PageDecor.Rulers);
  }

  /** Fit width on, or back to 100% when it is already on. */
  protected toggleFitWidth(): void {
    this.session.setZoom(this.session.zoom() === 'fit' ? 1 : 'fit');
  }

  protected toggleMarks(): void {
    this.session.viewing.toggleDecor(PageDecor.Marks);
  }

  protected toggleSnap(): void {
    this.snapOn.update(v => !v);
    if (this.session.view) this.session.view.snapping = this.snapOn();
  }

  protected fullscreen(): void {
    void this.element.nativeElement.requestFullscreen?.();
  }
}
