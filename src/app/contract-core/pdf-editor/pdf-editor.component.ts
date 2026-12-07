import { PassiveTouchDirective } from './shared/directives/passive-touch.directive';
import { syncPdfFieldLayers } from './shared/helper/pdf-editor-field-layers';
import { observePageElementsChunked } from './shared/helper/pdf-editor-viewport-observe';
import { PDF_PAGE_OBSERVE_CHUNK } from '../shared/doc-scale.constants';
import type { ApprovalInlineTextEntry } from './types/approval-inline-text-entry.types';
import type { PdfExternalHistory } from './models/external-history-pdf-external-history.model';
import { screenFeatures, signingFeatures } from './pdf-features';
import { PDF_EDITOR_FEATURES } from './constants/features.constants';
import { PdfEditorFeatures } from './models/features-pdf-editor-features.model';
import { PdfSelectionBarComponent } from './components/selection-bar/pdf-selection-bar.component';
import { PdfPropertiesComponent } from './components/properties/pdf-properties.component';
import { PdfRulersComponent } from './components/rulers/pdf-rulers.component';
import { PdfContextMenuComponent } from './components/context-menu/pdf-context-menu.component';
import {
  alignFields,
  AlignMode,
  DistributeAxis,
  distributeAxisFor,
  distributeFields,
  matchSizes,
  nudgeGroupDelta,
  lockTarget,
  settleMoves,
  stackAxisFor,
} from './pdf-arrange';
import { formattingChange, sectionsFor, textStyleOf } from './pdf-properties';
import { TextStyle } from './types/properties-text-style.types';
import type { EditorFieldChange } from '../../shared/utils/editor-field-form-sync.util';
import {
  detectOnPage,
  freshDetections,
  uncertainFirst,
  suggestedSize,
  withinFieldRules,
} from './pdf-detect';
import { DetectAddResult } from './models/detect-add-result.model';
import { DetectedField, DrawnFieldPages } from './models/detected-field.model';
import { ONE_PER_PAGE } from './constants/detect.constants';
import { doubleTapTarget, isDoubleTap } from './pdf-double-tap';
import { Tap } from './models/double-tap-tap.model';
import type { PdfMenuAction } from './types/menu-pdf-menu-action.types';
import type { PdfMenuRecipient } from './models/menu-pdf-menu-recipient.model';
import type { PdfMenuState } from './models/menu-pdf-menu-state.model';
import type { PdfFieldMenuToggle } from './models/menu-pdf-field-toggle.model';
import { BreakpointObserver } from '@angular/cdk/layout';
import { sameFieldContent, sameHostFields } from './shared/helper/host-fields-unchanged';
import {
  afterNextRender,
  ApplicationRef,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  ComponentRef,
  createComponent,
  DestroyRef,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  Injector,
  input,
  isDevMode,
  NgZone,
  OnChanges,
  OnDestroy,
  OnInit,
  signal,
  SimpleChanges,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  catchError,
  distinctUntilChanged,
  filter,
  firstValueFrom,
  merge,
  of,
  take,
  takeUntil,
  timeout,
  timer,
  type Subscription,
} from 'rxjs';
import { NgClass, NgStyle } from '@angular/common';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { InlineSvgComponent } from '../../shared/components/ui/inline-svg/inline-svg.component';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { FileHelper } from 'src/app/core/helpers/file-helper';
import { CustomerSignatureType } from 'src/app/modules/company/pages/settings/portal-settings/enums/customer-signature-type.enum';
import { ApprovalDocumentStepperTimeLineEnum } from '../../shared/types/enums/public/approval/approval-document-stepper-time-line.enum';
import { LanguageCodeEnum } from '../../shared/types/enums/language-code.enum';
import {
  DEFAULT_APPROVAL,
  getBgColorFromTagColor,
  TagBgColor,
} from '../../shared/utils/color-utils';
import { LanguageService } from '../../shared/services/ui/language.service';
import { LoaderService } from '../../shared/services/ui/loader.service';
import { ScreenSizeService } from '../../shared/services/ui/screenSize.service';
import { PdfPageTrackingService } from '../../shared/services/pdf-page-tracking.service';
import {
  PDF_EDITOR_EVENTS,
  PdfEditorEventBusService,
} from '../../shared/components/document/pdf-editor-bus/pdf-editor-event-bus.service';
import { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { FileType } from '@contract-core/pdf-shared/enums/file-type.enum';
import { useVirtualThumbnails } from './shared/helper/pdf-thumbnail-rail';
import { PdfEditorThumbnailsComponent } from './shared/thumbnail/pdf-editor-thumbnails.component';
import type { ThumbnailRailDoc } from './models/pdf-editor-thumbnails.model';
import { PdfEditorToolbarComponent } from './shared/toolbar/pdf-editor-toolbar.component';
import { PdfSearchBarComponent } from './shared/search-bar/pdf-search-bar.component';
import { PdfReadAloudService } from './features/read-aloud/pdf-read-aloud.service';
import { PdfScreenReaderService } from './features/read-aloud/pdf-screen-reader.service';
import { PdfReadAloudBarComponent } from './features/read-aloud/pdf-read-aloud-bar.component';
import { PdfReaderViewComponent } from './features/reader-view/pdf-reader-view.component';
import { PDF_EDITOR_BRANDING } from './shared/helper/pdf-editor-branding.token';
import { PdfViewerService } from '../../shared/components/document/pdf-viewer/service/pdf-editor.service';
import { PdfEditorContext } from './services/context/pdf-context.service';
import { PdfDownloadService } from './services/download/pdf-download.service';
import { PdfEngine, pdfShellElementId } from './services/engine/pdf-engine.service';
import { PdfViewerTraceService } from './services/diagnostics/pdf-viewer-trace.service';
import { shownFeatureItems } from './features/editor-port/feature-menu.util';
import { globalShortcut } from './pdf-global-keys';
import { guardUnload, hasUnsavedEdits } from './pdf-unsaved';
import { cachedPerObject, groupByPage } from './pdf-memo';
import {
  clearDraft,
  draftDiffers,
  draftEdits,
  draftFieldsOf,
  draftKeyOf,
  readDraft,
  writeDraft,
} from './pdf-draft';
import { DRAFT_DEBOUNCE_MS } from './constants/draft.constants';
import { type Draft } from './models/draft.model';
import { forgetStoredLayouts } from './shared/helper/forget-stored-layouts';
import { signerProgress } from './pdf-signer-progress';
import { PdfSignerProgressComponent } from './components/signer-progress/pdf-signer-progress.component';
import { PdfRecoveryPromptComponent } from './components/recovery-prompt/pdf-recovery-prompt.component';
import { stripFileExtension } from './features/editor-port/file-delivery.util';
import { PdfDownloadChoiceComponent } from './components/download-choice/pdf-download-choice.component';
import { DownloadFields } from './enums/download-fields.enum';
import { asksAboutFields } from './services/download/pdf-download.service';
import { PDF_FEATURE_HOST } from './features/editor-port/pdf-feature-host.token';
import { SplitBookmarksService } from './features/split-bookmarks/services/split-bookmarks/split-bookmarks.service';
import { FeaturePanelsComponent } from './features/editor-port/components/feature-panels/feature-panels.component';
import { fitGrownFields } from './pdf-field-fit';
import { Tour } from '@contract-core/word/shared/ui/tour/tour.component';
import {
  PDF_EDITOR_TOUR_STEPS,
} from './constants/pdf-editor-tour.constants';
import { providePdfLibraryFeatures } from './features/editor-port/pdf-feature-host.provider';
import { ExportOptionsService } from './features/export-options/services/export-options/export-options.service';
import { SearchHighlightsComponent } from './features/text-search/components/search-highlights/search-highlights.component';
import { PdfDocumentSafetyComponent } from './features/safety-shared/pdf-document-safety.component';
import { DOCUMENT_SAFETY_PROVIDERS } from './constants/safety-shared.constants';
import { PdfDocumentIntakeService } from './features/safety-shared/pdf-document-intake.service';
import { PdfRedactionService } from './features/redaction/pdf-redaction.service';
import { PDF_REDACTION_HOST } from './constants/redaction.constants';
import { createRedactionHost } from './features/redaction/redaction-host.adapter';
import { PdfSignaturesService } from './features/signatures/pdf-signatures.service';
import { SaveDecision } from './enums/signatures-save-decision.enum';
import { FillableExportDialogComponent } from './features/fillable-export/components/fillable-export-dialog/fillable-export-dialog.component';
import { CompareSideBySideComponent } from './features/compare-versions/components/compare-side-by-side/compare-side-by-side.component';
import { PresentationControlsComponent } from './features/presentation/components/presentation-controls/presentation-controls.component';
import { PresentationFit } from './enums/presentation-fit.enum';
import { PDF_FULLSCREEN_HANDLER } from './constants/fullscreen-handler.constants';
import { PdfReadingToolsHost } from './constants/reading-tools-host';
import { FeaturePanel } from './enums/editor-port-feature-panel.enum';
import { byteSizeText, savedPercent } from './features/editor-port/byte-size.util';
import { optimizeNotice } from './features/editor-port/optimize-notice';
import type { OptimizeNotice } from './types/optimize-notice.types';
import { fieldRefusalKey } from './pdf-field-refusal';
import { closestOf, focusReturnTarget, menuTargetOf, trackedFocus } from './pdf-event-target';
import { historyTarget } from './pdf-history-target';
import { HistoryTarget } from './enums/history-target.enum';
import { FeaturePanelsService } from './features/editor-port/feature-panels.service';
import { InsertPdfService } from './features/insert-pdf/services/insert-pdf/insert-pdf.service';
import { FormImportService } from './features/form-import/services/form-import/form-import.service';
import { FormImportSkipReason } from './enums/form-import-skip-reason.enum';
import { STAMP_TOOL_TABS } from './constants/page-stamps.constants';
import { PageStampsService } from './features/page-stamps/services/page-stamps/page-stamps.service';
import { FillableExportService } from './features/fillable-export/services/fillable-export/fillable-export.service';
import { PdfDocuments } from './pdf-documents';
import { fieldKey, PdfFieldStore } from './services/field-store/pdf-field-store.service';
import type { HostHistoryHandlers } from './models/field-store-host-history-handlers.model';
import { applyLayoutThroughHost } from './pdf-host-layout';
import { valueUpdateNeedsPageSize, withContentSize } from './pdf-field-size';
import { clampToPage, findFreeSpot, overlaps, rectOf } from './pdf-geometry';
import { lacksPosition } from './pdf-field-anchor';
import { PdfSignerGeometryService } from './pdf-signer-geometry.service';
import { PdfRect } from './models/geometry-pdf-rect.model';
import { PdfSize } from './models/geometry-pdf-size.model';
import { navigableOrder, opensFieldPanel, stepTarget } from './features/tab-order/tab-order';
import { PdfTabOrder } from './features/tab-order/tab-order.service';
import {
  PdfPageLayerComponent,
  resizeMinimums,
  signerArrangeRights,
  SQUARE_TYPES,
} from './components/page-layer/pdf-page-layer.component';
import { sameRect, scaleWithinPage, unscaledRect } from './pdf-signer-arrange';
import { PdfSizePanelComponent } from './components/size-panel/pdf-size-panel.component';
import { AnchorFieldsDialogComponent } from './features/anchor-fields/components/anchor-fields-dialog/anchor-fields-dialog.component';
import { AnchorFieldsPlacement } from './models/anchor-fields-placement.model';
import { PdfRepeatPanelComponent } from './components/repeat-panel/pdf-repeat-panel.component';
import { PdfFieldsListComponent } from './components/fields-list/pdf-fields-list.component';
import { PdfPagePanelComponent } from './components/page-panel/pdf-page-panel.component';
import { PdfRotatePanelComponent } from './components/rotate-panel/pdf-rotate-panel.component';
import { PageGridComponent } from './features/page-grid/page-grid.component';
import { PdfShortcutsPanelComponent } from './components/shortcuts-panel/pdf-shortcuts-panel.component';
import { drawTemplatePage, templateById } from './pdf-signature-templates';
import { type DrawnText } from './models/signature-templates-drawn-text.model';
import { PdfTextService } from './services/text/pdf-text.service';
import type { DocxSourcePage, WordConvertProgress } from '../pdf-to-word';
import { downloadWordCopy } from './features/word-download/word-download';
import { deliverBlob } from './features/image-tools/file-saver';
import { PdfTextToolbarComponent } from './components/text-toolbar/pdf-text-toolbar.component';
import { appearanceOf } from './shared/dom-field-layer/pdf-field-appearance';
import { APPEARANCE_KEYS } from './constants/dom-field-layer.constants';
import { type FieldAppearance } from './models/dom-field-layer-field-appearance.model';
import { applyFieldPatch } from './pdf-field-patch';
import { type FieldPatch } from './models/field-patch.model';
import { PdfFieldPanelBridge } from './services/field-panel-bridge/pdf-field-panel-bridge.service';
import { type FieldPanelHandler } from './models/field-panel-bridge-field-panel-handler.model';
import { PdfFormatBarComponent } from './components/format-bar/pdf-format-bar.component';
import { PdfTextCheckPanelComponent } from './components/text-check-panel/pdf-text-check-panel.component';
import { FindReplaceService } from './features/find-replace/services/find-replace/find-replace.service';
import { AppSoundService } from '../../core/services/appearance/app-sound.service';
import { SoundCue } from '../../core/services/appearance/appearance.enums';
import { PdfToolsPanelComponent } from './components/tools-panel/pdf-tools-panel.component';
import { optimizePdf, VersionHistory } from './pdf-tools';
import { readLayoutPrefs, writeLayoutPrefs } from './pdf-layout';
import { CANVAS_BACKGROUNDS, FIELD_RADII, GRID_STEPS_MM } from './constants/layout.constants';
import { type GridStepMm } from './types/layout-grid-step-mm.types';
import {
  fieldsLeavingWith,
  keepsSignatures,
  pageAfterEdit,
  pageEditAllowed,
  remapField,
} from './pdf-page-ops';
import { type PageEdit } from './types/page-ops-page-edit.types';
import { type SignatureLayout } from './types/page-ops-signature-layout.types';
import { rotatedPages } from './pdf-page-rotate';
import { inversePageEdit } from './pdf-page-undo';
import { pageEditAnnouncement } from './pdf-page-announce';
import { versionLabelKey } from './pdf-version-label';
import { pageLabelShown } from './features/page-numbering/page-label-shown.util';
import { recordCleanupStep } from './features/page-cleanup/page-cleanup-history';
import { isCleanupTool } from './features/page-cleanup/page-cleanup.panels';
import { CLEANUP_PANELS } from './constants/page-cleanup-4.constants';
import { isImageTool } from './features/image-tools/image-tool.panels';
import { IMAGE_TOOL_PANELS } from './constants/image-tools-3.constants';
import type { AnchorOf } from './types/field-anchor-anchor-of.types';
import { drawSignaturePage } from './pdf-signature-page';
import { type SignaturePagePlan } from './models/signature-page-plan.model';
import type { PdfPageTool } from './shared/toolbar/pdf-editor-toolbar.component';
import { PdfPagePoints } from './pdf-page-points';
import { canToggleLock, EditorLocks } from './pdf-locks';
import { contextMenuItems } from './pdf-menu-items';
import { keyboardMenuAnchor } from './pdf-menu';
import { moveTargetsFor } from './pdf-move-targets';
import {
  deleteKeyReachesPages,
  escapeClearsSelection,
  historyKeyReachesPages,
  keyReachesPages,
  searchKeyReachesPages,
} from './pdf-escape';
import {
  handleEditModeKey,
  isApplyShortcut,
  isEditPdfShortcut,
  toggleEditPdf,
} from './pdf-edit-keys';
import { editLineAt, editOrAddAt, pageSpotOf } from './pdf-edit-start';
import { newBox } from './pdf-text-edit';
import { imageFileOf, placeImageFile } from './pdf-image-drop';
import { toolbarMenuGroups } from './pdf-toolbar-menu';
import type { PdfToolbarMenuEntry } from './types/pdf-toolbar-menu.types';
import { ToolbarMenuGroup } from './enums/toolbar-menu-group.enum';
import { PdfThumbnails, type ThumbOverlay } from './services/thumbnails/pdf-thumbnails.service';
import { editOverlay, fieldOverlay } from './services/thumbnails/pdf-thumbnail-overlays';
import { collapsedRailDocument, openedRailDocument, withRailDocument } from './pdf-rail';
import { RailDocument } from './models/rail-document.model';
import type { SwitchableFile } from './models/switchable-file.model';
import type { ActiveDocument } from './types/editor-active-document.types';
import type { UploadedFileRow } from './models/editor-uploaded-file-row.model';
import type { PdfPageEditWork } from './models/editor-pdf-page-edit-work.model';
import type { UpdateEnvelope } from './models/editor-update-envelope.model';
import type { UpdatePayload } from './types/editor-update-payload.types';

const REVEAL_AGAIN_WINDOW_MS = 2000;
const NUDGE = 1;
const NUDGE_FAST = 10;
const PINCH_MIN_CHANGE = 0.02;
const TAP_SLOP = 12;
const LONG_PRESS_MS = 550;
const DRAWER_SWIPE_PX = 60;
const MARQUEE_MIN_PX = 6;
/** How often the pages seen while scrolling are recorded as read. */
const READING_FLUSH_MS = 250;
/** A drawn box smaller than this (screen px) counts as a tap: the field gets its usual size. */
const DRAW_MIN_PX = 10;
/** The smallest side a drawn field keeps, in PDF points. */
const DRAW_MIN_PT = 12;
const LONG_PRESS_SLOP = 10;
const DOCUMENT_SETTLE_MS = 300;
/** The skeleton never outlasts this, so a file that fails to arrive cannot leave it covering the pages. */
const PAINT_WAIT_LIMIT_MS = 20000;
const PAINT_WAIT_MARK = 'pdf-file-switch-start';
const NEAR_SCREEN_MARGIN = '150% 0px';
/** An open menu, list or dialog, which keeps the keys pressed while it is up. */
const OPEN_OVERLAY_SELECTOR =
  '.cdk-overlay-container .cdk-overlay-pane:not(:empty), mat-dialog-container';
/** Places that take a paste themselves: typing, panels and dialogs. */
const OWNS_PASTE =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"]';
const BUSY_MIN_FIELDS = 40;
/** How long a pasted copy is awaited from the screen before the request is dropped. */
const PENDING_PASTE_MS = 4000;
const EXCLUDED_IN_APPROVAL: readonly FieldType[] = [
  FieldType.HijriDate,
  FieldType.SignDate,
  FieldType.QrCode,
];

/**
 * The PDF editor: pdf.js's PDFViewer draws the pages, one signal store keeps the
 * fields in PDF points, and only pages near the screen get field elements.
 */
/** Detected fields added per "Add all"; the rest stay listed. */
const DETECT_BATCH = 25;
/** Detected fields handed to the screen at a time, so progress shows and the page can repaint. */
const DETECT_CHUNK = 1;
const FINGERPRINT_PLAIN_MAX = 256;
const FINGERPRINT_SAMPLES = 16;
const FINGERPRINT_SAMPLE_LENGTH = 24;

/**
 * A field's value as it is kept to tell whether it changed. A short value is kept whole; a long
 * one (a signature or stamp picture, tens of kilobytes on each of hundreds of fields) is kept as
 * its length and samples taken along it, so comparing and storing it does not copy the picture.
 */
function valueFingerprint(value: unknown): string {
  const text = typeof value === 'string' ? value : String(value ?? '');
  if (text.length <= FINGERPRINT_PLAIN_MAX) return text;
  const step = Math.floor((text.length - FINGERPRINT_SAMPLE_LENGTH) / (FINGERPRINT_SAMPLES - 1));
  let samples = '';
  for (let index = 0; index < FINGERPRINT_SAMPLES; index++) {
    const start = index * step;
    samples += text.slice(start, start + FINGERPRINT_SAMPLE_LENGTH);
  }
  return `#${text.length}:${samples}`;
}

@Component({
  selector: 'dc-pdf-editor',
  imports: [
    PassiveTouchDirective,
    NgClass,
    NgStyle,
    TranslateModule,
    InlineSvgComponent,
    MatProgressSpinnerModule,
    PdfEditorToolbarComponent,
    PdfSearchBarComponent,
    PdfReadAloudBarComponent,
    PdfReaderViewComponent,
    PdfEditorThumbnailsComponent,
    PdfContextMenuComponent,
    PdfSizePanelComponent,
    PdfRepeatPanelComponent,
    AnchorFieldsDialogComponent,
    PdfFieldsListComponent,
    PdfPagePanelComponent,
    PdfRotatePanelComponent,
    PageGridComponent,
    PdfShortcutsPanelComponent,
    PdfRecoveryPromptComponent,
    PdfSignerProgressComponent,
    PdfTextToolbarComponent,
    PdfFormatBarComponent,
    PdfTextCheckPanelComponent,
    PdfRulersComponent,
    PdfPropertiesComponent,
    PdfSelectionBarComponent,
    PdfToolsPanelComponent,
    FeaturePanelsComponent,
    Tour,
    PdfDownloadChoiceComponent,
    SearchHighlightsComponent,
    PdfDocumentSafetyComponent,
    FillableExportDialogComponent,
    CompareSideBySideComponent,
    PresentationControlsComponent,
  ],
  templateUrl: './pdf-editor.component.html',
  styleUrls: ['./shared/pdf-editor.component.scss', './pdf-editor.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onDocumentKeyDown($event)',
    '(document:paste)': 'onDocumentPaste($event)',
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
  providers: [
    PdfEngine,
    PdfReadAloudService,
    PdfScreenReaderService,
    PdfFieldStore,
    PdfThumbnails,
    PdfEditorContext,
    PdfTabOrder,
    PdfTextService,
    providePdfLibraryFeatures(),
    ...DOCUMENT_SAFETY_PROVIDERS,
    {
      provide: PDF_REDACTION_HOST,
      useFactory: () => {
        const text = inject(PdfTextService);
        const engine = inject(PdfEngine);
        const context = inject(PdfEditorContext);
        const signatures = inject(PdfSignaturesService);
        return createRedactionHost({
          text,
          documentBytes: () => engine.shownPdfBytes(),
          goToPage: page => engine.goToPage(page),
          replaceDocument: (edit, confirmed) => context.editPages(edit, confirmed),
          clearHistory: () => context.clearUndoHistory(),
          confirmRewrite: () => signatures.confirmRewrite(),
        });
      },
    },
  ],
})
export class PdfEditorComponent implements OnInit, OnChanges, OnDestroy {
  private readonly appRef = inject(ApplicationRef);
  private readonly environmentInjector = inject(EnvironmentInjector);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private revealAgainWhenDrawn?: Subscription;
  private readonly panelBridge = inject(PdfFieldPanelBridge);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly fullscreenHandler = inject(PDF_FULLSCREEN_HANDLER);
  private readonly readingToolsHost = inject(PdfReadingToolsHost, { optional: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly screenSizeService = inject(ScreenSizeService);
  private readonly languageService = inject(LanguageService);
  private readonly loaderService = inject(LoaderService);
  private readonly fileHelper = inject(FileHelper);
  private readonly eventBus = inject(PdfEditorEventBusService);
  private readonly pdfViewerService = inject(PdfViewerService);
  private readonly pageTracking = inject(PdfPageTrackingService);
  private readonly branding = inject(PDF_EDITOR_BRANDING);
  private readonly download = inject(PdfDownloadService);
  private readonly exportOptions = inject(ExportOptionsService);
  private readonly thumbnails = inject(PdfThumbnails);
  protected readonly context = inject(PdfEditorContext);
  protected readonly text = inject(PdfTextService);
  private readonly findReplace = inject(FindReplaceService);
  private readonly intake = inject(PdfDocumentIntakeService);
  private readonly signatures = inject(PdfSignaturesService);
  private readonly redaction = inject(PdfRedactionService);
  private readonly tabOrder = inject(PdfTabOrder);
  private readonly featurePanels = inject(FeaturePanelsService);
  private readonly insertPdf = inject(InsertPdfService);
  private readonly formImport = inject(FormImportService);
  private readonly featureHost = inject(PDF_FEATURE_HOST);
  private readonly splitBookmarks = inject(SplitBookmarksService, { optional: true });
  /** The PDF library panels the editor menu offers here. */
  protected readonly featureMenu = computed(() =>
    shownFeatureItems({
      canEdit: this.featureHost.canEdit(),
      accessibilityCheck: this.features.accessibilityCheck,
      hasBookmarks: this.splitBookmarks?.available() ?? false,
      formImport:
        this.features.detectFields &&
        this.features.importFormFields &&
        !!this.onDetectedFieldsAccept(),
    })
  );
  private readonly pageStamps = inject(PageStampsService);
  protected readonly fillable = inject(FillableExportService);
  private readonly envFeatures = inject(PDF_EDITOR_FEATURES);
  /**
   * The screen owns the fields in its own forms (recipient, required, style, page) and its panels
   * read those forms. The editor then never creates fields or changes their page or properties
   * itself: duplicating goes through onDuplicateRequest, so the screen's rules (one signature per
   * recipient) and panels stay right, and settings open the screen's own panel.
   */
  readonly fieldsOwnedByHost = input(false);
  /** The screen's choice of tools (see PDF_EDITOR_SCREENS); the environment can still turn one off. */
  readonly screenFeatures = input<Partial<PdfEditorFeatures> | null>(null);
  /** Duplicates a field the screen's way; without it copy, paste and duplicate are hidden. */
  readonly onDuplicateRequest = input<((field: FieldInterfaceNew) => void) | null>(null);
  /**
   * Told about pages, positions and text styles the editor changed on its own (a cross-page move,
   * copy format, undo), so the screen can write them into its form. Turns those tools on.
   */
  readonly onFieldsChanged = input<((changes: EditorFieldChange[]) => void) | null>(null);
  /** The colour of the recipient detected fields go to, for the suggestion boxes. */
  readonly detectColor = input<string | null>(null);
  /** Field types the current recipient may get (`FieldType` values); null offers every type. */
  readonly addableFieldTypes = input<readonly string[] | null>(null);
  /** Offers the editor's own tour on a first visit; off where the screen has a tour of its own. */
  readonly firstVisitTour = input(true);
  /**
   * The recipients fields can be placed for, with the current one marked. With two or more and
   * onMenuRecipientPick, an empty spot's menu lists them so a field can go to anyone from there.
   */
  readonly menuRecipients = input<readonly PdfMenuRecipient[] | null>(null);
  /** Makes a recipient the current one, as clicking it in the screen's recipients panel does. */
  readonly onMenuRecipientPick = input<((key: string) => void) | null>(null);
  /**
   * Places copies of a field on other pages (0-based, its own page left out) the screen's way, so
   * its rules and form rows stay right. Without it a screen that owns its fields has no repeat.
   */
  readonly onRepeatOnPages = input<
    ((field: FieldInterfaceNew, pages: readonly number[]) => void) | null
  >(null);
  /** Gives a field to another recipient (a menuRecipients key) the screen's way; turns the menu row on. */
  readonly onMoveToRecipient = input<((field: FieldInterfaceNew, key: string) => void) | null>(
    null
  );
  /** The screen's yes/no settings of a field (Required...), by its rules, for the field's menu. */
  readonly fieldMenuToggles = input<
    ((field: FieldInterfaceNew) => readonly PdfFieldMenuToggle[]) | null
  >(null);
  /** Flips one of those settings the screen's way (its form and Apply). */
  readonly onFieldMenuToggle = input<((field: FieldInterfaceNew, key: string) => void) | null>(
    null
  );
  /**
   * Changes the pages of the open PDF (turn, move, delete, add a signatures page) the screen's way:
   * it edits the file it sends, deletes the rows of `deletedIds`, calls `remap` once the new file is
   * ready (the editor then moves its fields and reports them like any move) and shows the new file.
   * Resolves false when nothing changed. Without it the page tools are hidden.
   */
  readonly onPageEdit = input<((edit: PageEdit, work: PdfPageEditWork) => Promise<boolean>) | null>(
    null
  );
  /** Undo and redo owned by the screen; in signing they undo filled-in values. */
  readonly externalHistory = input<PdfExternalHistory | null>(null);
  /** Undo and redo show while placing fields, and while signing when the screen keeps a history. */
  protected readonly historyVisible = computed(
    () =>
      this.features.undoRedo &&
      (this.showHistory() ||
        (this.isApprovalMode() &&
          !!this.externalHistory() &&
          !this.isReadOnlyApproval() &&
          !this.isFullscreen()))
  );
  protected readonly canUndoNow = computed(
    () => this.externalHistory()?.canUndo() ?? this.store.canUndo()
  );
  protected readonly canRedoNow = computed(
    () => this.externalHistory()?.canRedo() ?? this.store.canRedo()
  );
  private readonly activeFeatures = computed<PdfEditorFeatures>(() => {
    const chosen = screenFeatures(this.envFeatures, this.screenFeatures());
    const screen = this.isApprovalMode() ? signingFeatures(chosen) : chosen;
    const base = {
      ...screen,
      addFromMenu: screen.addFromMenu && !!this.onDetectedFieldsAccept(),
      anchorPlacement: screen.anchorPlacement && !!this.onDetectedFieldsAccept(),
      moveToRecipient:
        screen.moveToRecipient && !!this.onMoveToRecipient() && !!this.onMenuRecipientPick(),
    };
    if (!this.fieldsOwnedByHost()) return base;
    return {
      ...base,
      crossPageDrag: base.crossPageDrag && !!this.onFieldsChanged(),
      propertiesPanel: false,
      formatPainter: base.formatPainter && !!this.onFieldsChanged(),
      copyPaste: base.copyPaste && !!this.onDuplicateRequest(),
      detectFields: base.detectFields && !!this.onDetectedFieldsAccept(),
    };
  });
  protected get features(): PdfEditorFeatures {
    return this.activeFeatures();
  }
  protected readonly reader = inject(PdfReadAloudService);
  private readonly screenReader = inject(PdfScreenReaderService);
  private readonly sound = inject(AppSoundService);
  /** The document as it was before each page change, to go back to (versions panel). */
  private readonly history = new VersionHistory();
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;
  private insertErrorTimer: ReturnType<typeof setTimeout> | undefined;

  private notify(key: string): void {
    this.notifyText(key);
  }

  private notifyText(text: string, ms = 4000): void {
    clearTimeout(this.noticeTimer);
    this.context.notice.set(text);
    this.noticeTimer = setTimeout(() => this.context.notice.set(null), ms);
  }

  /** The version list's label for a change. */
  private static versionLabel(edit: PageEdit): string {
    return versionLabelKey(edit);
  }
  /** The background behind the pages, when the screen offers the choice. */
  protected readonly canvasBg = computed(() =>
    this.activeFeatures().canvasBackground ? this.context.canvasBackground() : null
  );
  protected readonly canvasBackgrounds = CANVAS_BACKGROUNDS;
  protected readonly fieldRadii = FIELD_RADII;

  /** Sounds for fields the person places or removes, and for a field that could not be inserted. */
  private fieldSounds(): void {
    effect(() => {
      if (!this.context.insertError()) return;
      untracked(() => {
        this.sound.play(SoundCue.Error);
        clearTimeout(this.insertErrorTimer);
        this.insertErrorTimer = setTimeout(() => this.context.insertError.set(null), 6000);
      });
    });
    let fields = -1;
    effect(() => {
      const count = this.store.fields().length;
      // The first count is the document loading, not a person placing fields.
      if (fields >= 0 && count !== fields && !untracked(() => this.isLoading()))
        untracked(() => this.sound.play(count > fields ? SoundCue.Success : SoundCue.Tick));
      fields = count;
    });
  }

  protected readonly engine = inject(PdfEngine);
  protected readonly store = inject(PdfFieldStore);
  private readonly signerGeometryOut = inject(PdfSignerGeometryService);

  readonly url = input<string>('');
  readonly type = input<FileType>(FileType.pdf);
  readonly existingFields = input<FieldInterfaceNew[]>([]);
  readonly direction = input<string>('ltr');
  readonly labels = input<Record<string, string>>({});
  readonly uploadedFile = input<unknown[] | undefined>(undefined);
  readonly onSave = input.required<(fields: FieldInterfaceNew[]) => void>();
  readonly onSelect = input.required<(field: FieldInterfaceNew) => void>();
  readonly onDeleteRequest =
    input.required<(field: FieldInterfaceNew, isSingleField: boolean) => void>();
  /** Deletes several fields after one confirmation; without it they are deleted one by one. */
  readonly onDeleteManyRequest = input<((ids: string[]) => void) | null>(null);
  /** Ask the browser to confirm leaving the page while field edits are not saved; call `markSaved()` after a save. */
  readonly warnOnUnsavedEdits = input(false);
  /**
   * Creates fields for the suggestions the person accepts. Fields need a recipient and the
   * host's own data, so the editor only suggests; without this the detect button is hidden.
   */
  readonly onDetectedFieldsAccept = input<
    ((found: readonly DetectedField[]) => void | Promise<void | DetectAddResult>) | null
  >(null);
  /** The screen's field rules for the selected recipient: a suggestion it would refuse is not offered. */
  readonly suggestionAllowed = input<((type: FieldType, page: number) => boolean) | null>(null);
  readonly onSettingRequest =
    input.required<(field: FieldInterfaceNew, isSingleField: boolean) => void>();
  readonly isPrevNextVisibleInput = input(true, { alias: 'isPrevNextVisible' });
  readonly isApprovalMode = input(false);
  /** Approval hosts only: text fields are typed on the page with these rules. */
  readonly inlineTextEntry = input<ApprovalInlineTextEntry | null>(null);
  readonly isViewMode = input(false);
  readonly isReviewMode = input(false);
  readonly isReadOnlyApproval = input(false);
  readonly isShowZoomControl = input(true);
  readonly hideNavigationButtons = input(false);
  /** The host shows its own field navigation, so the toolbar leaves its field arrows out. */
  readonly hideFieldNavigation = input(false);
  readonly applyClicked = input(false);
  readonly applyInProgress = input(false);
  readonly suppressCanvasBusyOverlay = input(false);
  readonly activeDocumentKey = input<string | null>(null);
  readonly revokeBlobUrlOnDestroy = input(true);

  readonly instanceId = Math.random().toString(36).substring(2, 9);
  readonly canvasContainerId = `canvas-container-main-${this.instanceId}`;
  readonly pdfPageContainerId = `pdf-page-container-${this.instanceId}`;
  protected readonly dir = 'ltr';

  private readonly containerRef = viewChild.required<ElementRef<HTMLElement>>('container');
  private readonly viewerRef = viewChild.required<ElementRef<HTMLElement>>('viewer');
  private readonly rootRef = viewChild.required<ElementRef<HTMLElement>>('root');

  readonly isLoading = signal(false);
  readonly isFullscreen = this.context.isFullscreen;
  protected readonly presentationFit = signal(PresentationFit.Page);
  /** Nothing moved for a while during a presentation: the pointer hides with the controls. */
  protected readonly presentationIdle = signal(false);
  readonly showThumbnail = signal(false);
  protected readonly isPrevNextVisible = signal(true);
  protected readonly isSmallScreen = signal(false);
  /** Window between the phone and wide-desktop breakpoints. */
  private readonly windowMedium = signal(false);
  /** The full toolbar does not fit the space the viewer has (side panels, larger text, zoom). */
  protected readonly toolbarCramped = signal(false);
  protected readonly mediumScreen = computed(() => this.windowMedium() || this.toolbarCramped());
  protected readonly isLargeWidthScreen = signal(false);
  protected readonly documentsRailWidthPx = signal(190);
  protected readonly attachmentSectionsExpanded = signal<boolean[]>([]);
  protected readonly activeDocument = signal<ActiveDocument>('uploaded');
  protected readonly activeDocumentUpload = signal<ActiveDocument | null>('uploaded');
  protected readonly pdfDocs = signal<{
    uploaded: RailDocument | null;
    attachments: RailDocument[];
  }>({ uploaded: null, attachments: [] });
  /** The open files as a host's own file switcher lists them; `open` shows that file's first page. */
  readonly switchableFiles = computed<readonly SwitchableFile[]>(() => {
    const docs = this.pdfDocs();
    const active = this.activeDocument();
    const main: SwitchableFile[] = docs.uploaded
      ? [
          {
            name: docs.uploaded.name ?? '',
            current: active === 'uploaded',
            open: () => void this.onThumbnailPanelClick({ index: 0 }),
          },
        ]
      : [];
    return [
      ...main,
      ...docs.attachments.map((doc, docIndex) => ({
        name: doc.name ?? '',
        current: active === docIndex,
        open: () => void this.onThumbnailPanelClick({ index: 0, docIndex }),
      })),
    ];
  });
  protected readonly pageInputValue = signal(1);
  protected readonly shownPageLabel = computed(() =>
    pageLabelShown(this.engine.pageLabels(), this.engine.currentPage())
  );
  protected readonly pageLoadProgress = signal<{
    loaded: number;
    total: number;
    percentage: number;
  } | null>(null);
  private readonly isDownloading = signal(false);
  private readonly isConvertingWord = signal(false);
  private readonly isPrinting = signal(false);
  protected readonly fieldBatchUpdateLoading = toSignal(this.pdfViewerService.fieldBatchUpdate$, {
    initialValue: false,
  });

  readonly toolbarPointerLocked = computed(() => this.isLoading());
  readonly pages = computed<PDFPageProxy[]>(() =>
    Array.from(
      { length: this.engine.pagesCount() },
      (_, index) => ({ pageNumber: index + 1 }) as PDFPageProxy
    )
  );
  /** One entry per page, like the old page canvases; screens only read `.length` and points. */
  readonly drawingCanvases = computed(() =>
    Array.from(
      { length: this.engine.pagesCount() },
      (_, index) =>
        new PdfPagePoints(
          () => this.engine.pageElement(index),
          () => this.engine.pageSize(index)
        )
    )
  );
  protected readonly currentPage = this.engine.currentPage;

  currentPageIndex(): number {
    return this.engine.currentPage();
  }
  /** The automatic zoom in use, shown as picked in the toolbar's zoom menu. */
  protected readonly zoomFit = computed(() =>
    this.engine.isAutomaticZoom() ? this.engine.fitMode() : null
  );
  protected zoomToPercent(percent: number): void {
    this.engine.setZoom(percent);
  }
  protected readonly zoomInputValue = computed(() => {
    const zoom = this.engine.zoomPercent();
    return zoom === null ? '' : `${zoom.toFixed(0)}%`;
  });
  protected readonly isPrevNextEnabled = computed(() => this.store.fields().length > 0);
  /**
   * Approval progress per page of the main document: the signer's own required fields
   * (`isApproval`; a filled one turns immutable but stays the signer's), split into still empty
   * and filled.
   */
  protected readonly pageFieldStatus = computed(() => {
    if (!this.isApprovalMode() || this.activeDocument() !== 'uploaded') return null;
    const status = new Map<number, { pending: number; done: number }>();
    for (const field of this.store.fields()) {
      if (!field.required || String(field.isApproval) !== 'true') continue;
      const entry = status.get(field.page) ?? { pending: 0, done: 0 };
      if (field.defaultValue) entry.done++;
      else entry.pending++;
      status.set(field.page, entry);
    }
    return status;
  });

  protected readonly isThumbnailDataReady = computed(() =>
    this.isApprovalMode()
      ? this.engine.pagesCount() > 0
      : !!this.pdfDocs().uploaded ||
        this.pdfDocs().attachments.length > 0 ||
        this.engine.pagesCount() > 0
  );
  protected readonly shouldReverseToolbar = computed(
    () => this.isApprovalMode() && this.languageService.currentLanguage === LanguageCodeEnum.Arabic
  );
  protected readonly mainUploadedPageCount = computed(
    () => this.pdfDocs().uploaded?.numPages ?? this.engine.pagesCount()
  );
  protected readonly virtualThumbnailsActive = computed(() =>
    useVirtualThumbnails({
      approval: this.isApprovalMode(),
      smallScreen: this.isSmallScreen(),
      pageCount: this.engine.pagesCount(),
    })
  );

  private readonly documents = new PdfDocuments({
    load: source => this.engine.loadDocument(source),
    release: document => this.engine.release(document),
    // A document the rail still lists stays open: a thumbnail click shows it again without reloading.
    isInUse: document => this.engine.isShowing(document) || this.railHolds(document),
  });
  private railHolds(document: PDFDocumentProxy): boolean {
    const docs = this.pdfDocs();
    return (
      docs.uploaded?.proxy === document || docs.attachments.some(doc => doc.proxy === document)
    );
  }
  private mainSource = '';
  /** The document the viewer shows from `url`; with no file rows it is also the rail's document. */
  private mainDocument: PDFDocumentProxy | null = null;
  private railGeneration = 0;
  private readonly pageRotations = new Map<number, number>();
  /** The search panel over the viewer (toolbar button or Ctrl+F). */
  protected readonly searchOpen = signal(false);
  /** The contract as wrapping text over the viewer (toolbar button). */
  protected readonly readerViewOpen = signal(false);
  protected readonly rulersOn = this.context.rulers;
  protected readonly gridSteps = GRID_STEPS_MM;
  protected readonly hasGuides = computed(() => this.context.rulerGuides().size > 0);
  /** Undo and redo cover placing fields; signing, viewing and reviewing have nothing to take back. */
  protected readonly showHistory = computed(
    () => !this.isApprovalMode() && !this.isViewMode() && !this.isReviewMode()
  );
  private readonly layers = new Map<number, ComponentRef<PdfPageLayerComponent>>();
  private observer: IntersectionObserver | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private resizeFrame = 0;
  private viewChangeCoalesce = false;
  private previousUrl = '';
  private previousUploadSignature = '';
  private previousUploadSources: string[] = [];
  private lastFocusedId: string | null = null;
  private busyLoaderActive = false;
  private loadGeneration = 0;
  private readyPages = 0;
  private paintedSincePagesInit = false;
  private readonly pageSizeOf = (page: number): PdfSize | null => this.engine.pageSize(page);
  /**
   * The page size for placing fields: null while a page has not been read, so a field saved with a
   * position stays there instead of being pulled inside the size of the first page.
   */
  private readonly placingPageSizeOf = (page: number): PdfSize | null =>
    this.engine.hasPageSizes([page]) ? this.engine.pageSize(page) : null;

  constructor() {
    const prefs = readLayoutPrefs();
    this.context.rulers.set(prefs.rulers);
    this.context.grid.set(prefs.grid);
    this.context.gridStepMm.set(prefs.gridStepMm);
    this.context.snapToGrid.set(prefs.snapToGrid);
    this.context.resizeHandles.set(prefs.resizeHandles ?? 'circles');
    this.context.canvasBackground.set(prefs.background ?? 'grey');
    this.context.fieldRadius.set(prefs.fieldRadius ?? 3);
    effect(() =>
      writeLayoutPrefs({
        rulers: this.context.rulers(),
        grid: this.context.grid(),
        gridStepMm: this.context.gridStepMm(),
        snapToGrid: this.context.snapToGrid(),
        resizeHandles: this.context.resizeHandles(),
        background: this.context.canvasBackground(),
        fieldRadius: this.context.fieldRadius(),
      })
    );
    this.fieldSounds();
    this.draftSnapshots();
    forgetStoredLayouts();
    this.formImport.connect({
      enabled: () => this.features.importFormFields && !!this.onDetectedFieldsAccept(),
      mayHaveForm: async () => {
        const doc = this.engine.shownDocument();
        if (!doc) return false;
        const { info } = await doc.getMetadata();
        return !!(info as { IsAcroFormPresent?: boolean }).IsAcroFormPresent;
      },
      create: found => {
        this.expectHostAdd();
        return this.onDetectedFieldsAccept()?.(found);
      },
      placed: () => this.store.fields().map(field => ({ ...rectOf(field), page: field.page })),
      refusal: (type, page) => {
        const types = this.context.addableTypes();
        if (types && !types.has(type)) return FormImportSkipReason.NotOffered;
        const allowed = this.suggestionAllowed();
        return allowed && !allowed(type, page) ? FormImportSkipReason.Limit : null;
      },
    });
    effect(() => {
      if (this.activeFeatures().screenReaderText && this.engine.pagesCount() > 0) {
        untracked(() => this.screenReader.start());
      }
    });
    effect(() => this.context.fileName.set(this.shownFileName()));
    effect(() => this.context.textMenu.set(this.textToolsVisible()));
    effect(() => {
      if (!this.showSkeleton()) return;
      const page = this.host.querySelector('.pdfViewer .page');
      this.skeletonWidth.set(page ? page.getBoundingClientRect().width : null);
    });
    effect(() => {
      if (!this.text.findOpen()) return;
      this.text.findOpen.set(false);
      this.openReplace();
    });
    this.context.highlightColor = field => this.highlightColor(field);
    this.context.showsGear = field => this.shouldShowApprovalSettings(field.type);
    this.context.select = field => this.selectField(field);
    this.context.toggleSelected = field => this.toggleFieldSelection(field);
    this.context.paint = field => this.paintFormat(field);
    this.context.acceptSuggestions = found => this.acceptSuggestions(found);
    this.context.approvalPress = field => this.onApprovalPress(field);
    this.context.approvalEdit = field => {
      this.eventBus.emit(PDF_EDITOR_EVENTS.APPROVAL_EDIT_FIELD, fieldKey(field));
      this.onApprovalPress(field);
    };
    this.context.signerArrange = (id, rect) => this.signerArrange(id, rect);
    this.releaseArrangedOnOutsidePress();
    this.context.requestDelete = field => this.deleteThroughHost(field);
    this.context.openProperties = field => {
      if (!this.features.propertiesPanel) return this.context.requestSettings(field);
      this.selectField(field);
      this.context.properties.set(fieldKey(field));
    };
    this.context.requestSettings = field => {
      this.onSelect()(field);
      this.onSettingRequest()(field, true);
    };
    this.context.edited = () => this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
    this.context.runMenuAction = (action, menu) => this.runMenuAction(action, menu);
    this.context.pickRecipient = key => this.onMenuRecipientPick()?.(key);
    this.context.hasFormat = field => sectionsFor(field.type).format;
    this.exportOptions.handOff = () => this.externalDownload();
    this.context.canToggleLock = field =>
      canToggleLock(field, this.fieldsOwnedByHost(), this.editorLocks);
    this.context.checkGeometry = (id, box) => this.checkGeometry(id, box);
    this.context.applyGeometry = (id, box) => this.applyGeometry(id, box);
    this.context.canRepeat = () =>
      this.features.copyPaste && (!this.fieldsOwnedByHost() || !!this.onRepeatOnPages());
    this.context.repeatOnPages = (id, pages) => void this.repeatOnPages(id, pages);
    this.context.moveTargets = field => this.moveTargets(field);
    this.context.typeLimitedOnPage = (type, page) => {
      const allowed = this.suggestionAllowed();
      return !!allowed && !allowed(type as FieldType, page);
    };
    this.context.fieldToggles = field =>
      this.onFieldMenuToggle() ? (this.fieldMenuToggles()?.(field) ?? []) : [];
    this.context.recipientOf = field => this.recipientOf(field);
    this.context.moveToRecipient = (field, key) => {
      const current = this.store.byId().get(fieldKey(field)) ?? field;
      this.onMoveToRecipient()?.(current, key);
    };
    this.context.editPagesBatch = edits => this.editPagesBatch(edits);
    this.context.editPages = async (edit, confirmed) => this.editPages(edit, confirmed);
    this.engine.intake = this.intake;
    const trace = inject(PdfViewerTraceService);
    const watchPages = (): void => this.engine.watchVisiblePages();
    this.engine.trace = trace;
    trace.afterAction = watchPages;
    this.destroyRef.onDestroy(() => {
      if (trace.afterAction === watchPages) trace.afterAction = null;
    });
    this.context.clearUndoHistory = () => {
      this.store.clearHistory();
      this.text.clearHistory();
      this.externalHistory()?.forget?.();
      this.history.clear();
      this.context.versions.set([]);
    };
    this.context.notify = key => this.notify(key);
    this.text.redactionGate = () => this.redaction.requestReview();
    this.context.insertPages = (after, what, file) => void this.insertAfter(after, what, file);
    this.context.revealField = field => {
      this.selectField(field);
      this.revealField(field);
    };
    effect(() =>
      this.context.recipients.set(this.onMenuRecipientPick() ? this.menuRecipients() : null)
    );
    effect(() => this.context.hostOwned.set(this.fieldsOwnedByHost()));
    effect(onCleanup => {
      if (!this.fieldsOwnedByHost() || !this.context.editing() || this.isViewMode()) return;
      untracked(() => this.panelBridge.attach(this.panelHandler));
      onCleanup(() => this.panelBridge.detach(this.panelHandler));
    });

    effect(() => this.context.isApproval.set(this.isApprovalMode()));
    effect(() => {
      this.signerGeometryOut.scale();
      untracked(() => this.applySignerScale());
    });
    effect(() =>
      this.context.inlineTextEntry.set(this.isApprovalMode() ? this.inlineTextEntry() : null)
    );
    effect(() => this.context.features.set(this.activeFeatures()));
    effect(() => this.context.pageEditsOffered.set(this.pageEditsOffered()));
    effect(() => this.context.detectColor.set(this.detectColor()));
    effect(() => {
      this.store.fields();
      untracked(() => this.placePastedCopy());
    });
    effect(() => {
      const types = this.addableFieldTypes();
      this.context.addableTypes.set(types ? new Set(types) : null);
    });
    effect(() => {
      const editing = this.showHistory() && !this.isFullscreen();
      this.context.editing.set(editing);
      if (!editing) {
        untracked(() => {
          this.context.painter.set(null);
          this.context.menu.set(null);
          this.context.properties.set(null);
        });
      }
    });
    effect(() => {
      const selected = this.store.selectedId();
      untracked(() => {
        if (this.context.properties() !== null) this.context.properties.set(selected);
      });
    });
    effect(() => this.context.isView.set(this.isViewMode()));
    effect(() => this.isPrevNextVisible.set(this.isPrevNextVisibleInput()));
    effect(() => {
      if (!this.isLoading() && this.engine.pagesCount() > 0) this.firstLoadDone.set(true);
    });
    effect(() => {
      // Only the first load, downloads and printing cover the screen; once pages are on screen, every
      // change (re-rendering, applying fields, page edits) shows the page skeleton instead.
      const busy =
        (this.isLoading() && !this.firstLoadDone()) || this.isDownloading() || this.isPrinting();
      untracked(() => this.syncBusyLoader(busy));
    });
    effect(() => {
      const page = this.engine.currentPage();
      untracked(() => {
        this.pageInputValue.set(page + 1);
        this.pdfViewerService.setCurrentPage(page);
        if (this.showThumbnail() && !this.virtualThumbnailsActive()) this.requestThumbnails(page);
      });
    });

    this.thumbnails.useRenderedPages((document, page) => this.engine.renderedPage(document, page));
    this.thumbnails.useOverlays((attachment, page) => this.thumbnailOverlays(attachment, page));
    // Only the thumbnails on screen are looked at, and only those whose content changed are painted again.
    effect(() => {
      const fieldCount = this.store.fields().length;
      this.text.boxes();
      untracked(() => {
        clearTimeout(this.overlayTimer);
        const delay = this.isApprovalMode() && fieldCount > 80 ? 500 : fieldCount > 200 ? 400 : 250;
        this.overlayTimer = setTimeout(() => this.thumbnails.refreshOverlays(this.host), delay);
      });
    });
    afterNextRender(() => void this.attachViewer());
    afterNextRender(() => this.trackPanelReturn());
  }

  private readonly firstLoadDone = signal(false);
  /**
   * Another file is on its way in or its first page is still painting; pdf.js shows an empty white
   * page until a heavy page's canvas is drawn.
   */
  private readonly awaitingPaint = signal(false);
  private awaitingPaintTimer: ReturnType<typeof setTimeout> | null = null;
  /** The width of the pages on screen, so the skeleton sheets stand where the pages will be. */
  protected readonly skeletonWidth = signal<number | null>(null);
  protected readonly showSkeleton = computed(
    () =>
      this.pageEditing() ||
      (this.firstLoadDone() &&
        (this.isLoading() || this.applyInProgressBusy() || this.awaitingPaint()))
  );

  private readonly applyInProgressBusy = computed(
    () =>
      this.applyInProgress() &&
      !this.suppressCanvasBusyOverlay() &&
      this.store.fields().length >= BUSY_MIN_FIELDS
  );

  ngOnInit(): void {
    this.reader.readerViewOpener = this.features.readerView
      ? () => this.readerViewOpen.set(true)
      : null;
    this.readingToolsHost?.tools.set({
      readAloudOffered: this.features.readAloud,
      readAloudActive: this.reader.open,
      readerViewOffered: this.features.readerView,
      toggleReadAloud: () => this.reader.toggle(),
      openReaderView: () => this.readerViewOpen.set(true),
      zoom: step => (step > 0 ? this.zoomIn() : this.zoomOut()),
    });
    this.context.lang.set(
      this.languageService.currentLanguage === LanguageCodeEnum.Arabic
        ? LanguageCodeEnum.Arabic
        : 'en'
    );
    this.isSmallScreen.set(this.screenSizeService.isSmallScreenSync());
    this.engine.setSmallScreen(this.isSmallScreen());

    // Only a change between phone and larger widths counts: phones resize as the address bar
    // shows and hides, which must not close the pages sheet.
    this.screenSizeService.isSmallScreen$
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((isSmall: boolean) => {
        this.isSmallScreen.set(isSmall);
        this.engine.setSmallScreen(isSmall);
        if (this.isApprovalMode()) this.showThumbnail.set(false);
      });
    this.breakpointObserver
      .observe(['(min-width: 991px) and (max-width: 1439px)'])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => this.windowMedium.set(result.matches));
    this.pdfViewerService.goToNextPreviousField$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(action => {
        if (action === 'next') this.goToNextField();
        else if (action === 'prev') this.goToPreviousField();
      });
    this.pdfViewerService.highlightSignerFields$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(kind =>
        kind === 'empty' ? this.highlightEmptyFields() : this.highlightMyFields()
      );
    this.subscribeToBus();
    this.engine.pageRendered
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.paintedSincePagesInit = true;
        this.endPaintWait(true);
      });
    this.destroyRef.onDestroy(() => this.endPaintWait(false));
  }

  private startPaintWait(): void {
    if (!this.isApprovalMode() || !this.firstLoadDone()) return;
    if (isDevMode()) performance.mark(PAINT_WAIT_MARK);
    this.awaitingPaint.set(true);
    if (this.awaitingPaintTimer !== null) clearTimeout(this.awaitingPaintTimer);
    this.awaitingPaintTimer = setTimeout(() => this.endPaintWait(false), PAINT_WAIT_LIMIT_MS);
  }

  private endPaintWait(painted: boolean): void {
    if (this.awaitingPaintTimer !== null) clearTimeout(this.awaitingPaintTimer);
    this.awaitingPaintTimer = null;
    if (!this.awaitingPaint()) return;
    this.awaitingPaint.set(false);
    if (painted && isDevMode() && performance.getEntriesByName(PAINT_WAIT_MARK).length) {
      performance.measure('pdf-file-switch', PAINT_WAIT_MARK);
      performance.clearMarks(PAINT_WAIT_MARK);
    }
  }

  private subscribeToBus(): void {
    const on = <T>(name: string, handler: (detail: T) => void): void => {
      this.eventBus.on<T>(name).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(handler);
    };
    on<FieldInterfaceNew | FieldInterfaceNew[]>(PDF_EDITOR_EVENTS.ADD_FIELD, detail =>
      this.addFields(Array.isArray(detail) ? detail : [detail], false)
    );
    on<FieldInterfaceNew[]>(PDF_EDITOR_EVENTS.ADD_MULTIPLE_FIELDS, detail =>
      this.addFields(detail, true)
    );
    on<UpdatePayload>(PDF_EDITOR_EVENTS.UPDATE_FIELD, detail => this.updateFields(detail));
    on<PdfPageTool>(PDF_EDITOR_EVENTS.OPEN_PAGE_TOOL, tool => this.pageTool(tool));
    on<UpdatePayload>(PDF_EDITOR_EVENTS.UPDATE_MULTIPLE_FIELD, detail => this.updateFields(detail));
    on<FieldPatch>(PDF_EDITOR_EVENTS.PATCH_FIELD, detail =>
      applyFieldPatch(this.store, detail, () => this.context.edited())
    );
    on<string | string[]>(PDF_EDITOR_EVENTS.DELETE_FIELD, detail => {
      const ids = Array.isArray(detail) ? detail : [detail];
      this.store.remove(ids);
    });
    on<void>(PDF_EDITOR_EVENTS.SAVE, () => {
      this.tellScreenWhatChanged();
      const current = this.getCurrentFields();
      this.onSave()(current);
    });
    on<void>(PDF_EDITOR_EVENTS.CLEAR_ALL_FIELDS, () => this.store.clear());
    on<void>(PDF_EDITOR_EVENTS.HIDE_THUMBNAIL, () => this.showThumbnail.set(false));
    on<number>(PDF_EDITOR_EVENTS.GO_TO_PAGE, page => this.goToPage(page));
    on<{ loaded: number; total: number; percentage: number }>(
      PDF_EDITOR_EVENTS.PAGE_LOAD_PROGRESS,
      progress => this.pageLoadProgress.set(progress)
    );
  }

  ngOnChanges(changes: SimpleChanges): void {
    Promise.resolve().then(() => {
      if (changes['url']) this.onUrlChange(changes['url'].currentValue);
      if (changes['uploadedFile']) this.onUploadedFileChange();
      const fieldsChange = changes['existingFields'];
      if (fieldsChange) this.onExistingFieldsChange(fieldsChange.currentValue ?? []);
      this.offerDraft();
    });
  }

  ngOnDestroy(): void {
    if (this.readingTimer) clearTimeout(this.readingTimer);
    this.readingToolsHost?.tools.set(null);
    this.pageObserveGeneration++;
    this.intake.close();
    this.observer?.disconnect();
    this.resizeObserver?.disconnect();
    cancelAnimationFrame(this.resizeFrame);
    this.unmountAll();
    clearTimeout(this.overlayTimer);
    clearTimeout(this.draftTimer);
    this.pdfViewerService.setSignerFieldsHighlighting(false);
    this.pdfViewerService.setSignerEmptyHighlighting(false);
    this.thumbnails.destroy();
    void this.engine.destroy();
    this.syncBusyLoader(false);
    const url = this.url();
    if (this.revokeBlobUrlOnDestroy()) {
      this.fileHelper.revokeBlobUrl(url);
    }
  }

  private async attachViewer(): Promise<void> {
    const container = this.containerRef().nativeElement;
    await this.engine.attach(container, this.viewerRef().nativeElement, this.instanceId);

    this.observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          const page = Number((entry.target as HTMLElement).dataset['pageNumber']) - 1;
          if (entry.isIntersecting) this.mount(page, entry.target as HTMLElement);
          else this.unmount(page);
        }
      },
      { root: container, rootMargin: NEAR_SCREEN_MARGIN }
    );
    this.engine.onPagesInit = () => this.onPagesInit();
    this.engine.onPageRender = page => {
      const ref = this.layers.get(page);
      const div = this.engine.pageElement(page);
      if (ref && div && ref.location.nativeElement.parentElement !== div) {
        div.append(ref.location.nativeElement);
      }
    };
    this.engine.onViewChange = () => this.onViewChange();

    // The width is read before the engine rezooms: read after, it forces a layout of every page.
    // A rotation or a phone address bar reports several sizes in a row; the zoom follows the last.
    this.resizeObserver = new ResizeObserver(() => {
      this.isLargeWidthScreen.set(this.rootRef().nativeElement.offsetWidth > 900);
      cancelAnimationFrame(this.resizeFrame);
      this.resizeFrame = requestAnimationFrame(() => this.engine.onContainerResize());
    });
    this.resizeObserver.observe(container);
    this.watchZoomGestures(container);
    this.isLargeWidthScreen.set(this.rootRef().nativeElement.offsetWidth > 900);
  }

  private pageObserveGeneration = 0;

  private observePageElementsChunked(count: number): void {
    const generation = ++this.pageObserveGeneration;
    observePageElementsChunked({
      count,
      chunkSize: PDF_PAGE_OBSERVE_CHUNK,
      isStale: () => generation !== this.pageObserveGeneration,
      pageElement: page => this.engine.pageElement(page),
      observe: element => this.observer?.observe(element),
    });
  }

  private onPagesInit(): void {
    this.pageRotations.clear();
    this.unmountAll();
    this.observer?.disconnect();
    const count = this.engine.pagesCount();
    this.observePageElementsChunked(count);
    this.readyPages = count;
    this.paintedSincePagesInit = false;
    this.pdfViewerService.setNumberOfPages(count);
    this.eventBus.emit(PDF_EDITOR_EVENTS.NUMBER_OF_PAGES_CHANGED, { numberOfPages: count });
    this.eventBus.emit(PDF_EDITOR_EVENTS.PAGE_LOAD_PROGRESS, {
      loaded: count,
      total: count,
      percentage: 100,
    });
    this.isLoading.set(false);
    this.pageLoadProgress.set(null);
    this.initializeTracking(count, 0);
    this.requestRailForOpenDocument();
    this.cdr.markForCheck();
    // pdf.js draws the pages in view only once at page init; if the container was not laid out
    // yet at that moment, the pages stay blank until a scroll.
    requestAnimationFrame(() => {
      this.engine.redrawVisiblePages();
      this.syncLayers();
    });
  }

  /**
   * The intersection observer is the main way layers come and go, but it can stay silent after a
   * zoom change, leaving the pages on screen without fields. The viewer's own view events back it up.
   */
  private syncLayers(): void {
    syncPdfFieldLayers({
      visiblePages: this.engine.visiblePages(),
      pagesCount: this.engine.pagesCount(),
      smallScreen: this.isSmallScreen(),
      hasLayer: page => this.layers.has(page),
      pageElement: page => this.engine.pageElement(page),
      mount: (page, div) => this.mount(page, div),
      unmount: page => this.unmount(page),
      mountedPages: this.layers.keys(),
    });
  }

  private onViewChange(): void {
    if (this.viewChangeCoalesce) return;
    this.viewChangeCoalesce = true;
    requestAnimationFrame(() => {
      this.viewChangeCoalesce = false;
      this.syncLayers();
      if (this.isApprovalMode()) this.trackReading();
    });
  }

  private readingTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly pagesSeen = new Set<number>();

  /**
   * Every page that comes into view while the signer scrolls counts as read, as it always has.
   * The pages are gathered on each scroll and handed over a few times a second, because handing
   * each one over copied the whole viewed set and woke every listener per frame.
   */
  private trackReading(): void {
    for (const page of this.engine.visiblePages()) this.pagesSeen.add(page);
    if (this.readingTimer) return;
    this.readingTimer = setTimeout(() => {
      this.readingTimer = null;
      this.pageTracking.markPagesAsViewed(this.pagesSeen);
      this.pagesSeen.clear();
      this.pageTracking.setCurrentPage(this.engine.currentPage());
    }, READING_FLUSH_MS);
  }

  private mount(page: number, div: HTMLElement): void {
    if (this.layers.has(page)) return;
    const hostElement = document.createElement('dc-pdf-page-layer');
    div.append(hostElement);
    const ref = createComponent(PdfPageLayerComponent, {
      environmentInjector: this.environmentInjector,
      elementInjector: this.injector,
      hostElement,
    });
    ref.setInput('page', page);
    this.appRef.attachView(ref.hostView);
    this.layers.set(page, ref);
  }

  private unmount(page: number, force = false): void {
    const ref = this.layers.get(page);
    if (!ref) return;
    // A drag that started on this page runs in its layer, however far the viewer scrolls.
    if (!force && this.context.dragging() === page) return;
    this.appRef.detachView(ref.hostView);
    ref.destroy();
    ref.location.nativeElement.remove();
    this.layers.delete(page);
  }

  private unmountAll(): void {
    for (const page of [...this.layers.keys()]) this.unmount(page, true);
  }

  /** Field elements alive right now, across every mounted page. */
  mountedFieldCount(): number {
    let count = 0;
    for (const page of this.layers.keys()) count += this.store.byPage().get(page)?.length ?? 0;
    return count;
  }

  private shownFileName(): string {
    const active = this.activeDocument();
    const file = active === 'uploaded' ? this.primaryFile() : this.attachmentFiles()[active];
    const name = typeof file?.name === 'string' ? file.name : '';
    return stripFileExtension(name);
  }

  private files(): UploadedFileRow[] {
    return (this.uploadedFile() ?? []).filter(
      (file): file is UploadedFileRow =>
        typeof file === 'object' &&
        file !== null &&
        ('isActiveContract' in file || 'fileBase64' in file || 'orignalFileBase64' in file)
    );
  }

  private loadSource(file: UploadedFileRow | undefined): string {
    return this.fileHelper.resolvePdfLoadSource(file as never);
  }

  private primaryFile(): UploadedFileRow | undefined {
    return this.files().find(
      file => file.isActiveContract === true && this.loadSource(file) !== ''
    );
  }

  private attachmentFiles(): UploadedFileRow[] {
    const primary = this.primaryFile();
    return this.files().filter(file => file !== primary && file.isActiveContract !== true);
  }

  private hasMainFile(): boolean {
    return this.files().some(file => file.isActiveContract === true);
  }

  private uploadSignature(): string {
    return this.files()
      .map(
        f => `${f.name}|${f.isActiveContract}|${(f.fileBase64 ?? f.orignalFileBase64 ?? '').length}`
      )
      .join(';;');
  }

  private onUrlChange(url: string): void {
    if (url === this.previousUrl) {
      if (!this.isApprovalMode()) void this.resetViewToFirstPageNonApproval();
      return;
    }
    // A thumbnail click already put this url's file on screen; the screen only caught up.
    if (!this.isApprovalMode() && this.showsFileOf(url)) {
      this.previousUrl = url;
      return;
    }
    // The approval page swaps between different files of one upload (main file, then main file + attachments).
    const sameUpload =
      !this.isApprovalMode() &&
      url?.startsWith('blob:') &&
      this.previousUrl.startsWith('blob:') &&
      this.engine.pagesCount() > 0 &&
      !!this.previousUploadSignature &&
      this.uploadSignature() === this.previousUploadSignature;
    this.previousUrl = url;
    if (sameUpload) return;

    this.startPaintWait();
    const shownBefore = this.visibleDocument;
    this.resetDocumentState();
    if (url?.trim()) void this.openMain(url, shownBefore);
  }

  private resetDocumentState(): void {
    const hasMain = this.hasMainFile();
    this.activeDocument.set(hasMain ? 'uploaded' : 0);
    this.visibleDocument = hasMain ? 'uploaded' : 0;
    this.activeDocumentUpload.set(hasMain ? 'uploaded' : null);
    this.attachmentSectionsExpanded.set(new Array(this.attachmentFiles().length).fill(false));
    this.isPrevNextVisible.set(hasMain);
    this.lastFocusedId = null;
    this.store.focusedId.set(null);
  }

  private onUploadedFileChange(): void {
    const signature = this.uploadSignature();
    const sources = this.files().map(file => this.loadSource(file));
    const sourcesSame =
      sources.length === this.previousUploadSources.length &&
      sources.every((source, index) => source === this.previousUploadSources[index]);
    this.previousUploadSources = sources;
    if (signature === this.previousUploadSignature && sourcesSame) return;
    const mainPart = (value: string): string =>
      value.split(';;').find(part => part.includes('|true|')) ?? '';
    const mainChanged = mainPart(signature) !== mainPart(this.previousUploadSignature);
    this.previousUploadSignature = signature;
    void this.loadRailDocuments();
    if (!this.url() && (mainChanged || !this.engine.pagesCount())) {
      const source = this.loadSource(this.primaryFile() ?? this.attachmentFiles()[0]);
      if (source) {
        this.resetDocumentState();
        void this.openMain(source);
      }
    }
  }

  private async openMain(url: string, shownBefore?: ActiveDocument): Promise<void> {
    const generation = ++this.loadGeneration;
    const source = this.openedRowSourceFor(url) ?? url;
    this.mainSource = source;
    this.isLoading.set(true);
    this.cdr.markForCheck();
    try {
      let document: PDFDocumentProxy | null = null;
      try {
        document = await this.documents.open(source);
      } catch {
        const fallback = this.loadSource(this.primaryFile() ?? this.attachmentFiles()[0]);
        if (fallback && fallback !== source) {
          this.mainSource = fallback;
          document = await this.documents.open(fallback);
        }
      }
      if (generation !== this.loadGeneration) return;
      if (!document) {
        this.isLoading.set(false);
        this.endPaintWait(false);
        return;
      }
      if (!this.keepZoom) this.engine.isAutomaticZoom.set(true);
      // The same document already on screen sends no pages-init, which is what ends loading.
      if (!(await this.engine.show(document))) {
        this.isLoading.set(false);
        this.endPaintWait(false);
      }
      this.mainDocument = document;
      this.markShownDocument(this.mainSource);
      // The viewer keeps its scroll offset across documents, and pdf.js then lands on whichever
      // page sits at that offset. Another file opens at its first page; the same file reopened
      // after a page edit keeps its place.
      if (shownBefore !== undefined && this.visibleDocument !== shownBefore) {
        this.engine.scrollToTop();
        // pdf.js aligns the first page flush with the top once its pages are laid out.
        setTimeout(() => {
          if (generation === this.loadGeneration) this.goToPage(0);
        }, DOCUMENT_SETTLE_MS);
      }
      this.fillRailDocuments(this.mainSource, document);
      this.railFromMainWhenNoFiles();
      this.releaseUnusedDocuments();
    } catch {
      this.isLoading.set(false);
      this.endPaintWait(false);
    }
  }

  /**
   * The screen may open any of its files through `url` (the file bar, the field stepper across
   * files). The rail, the thumbnails and the next thumbnail click must know which one is on screen,
   * so the open document follows the row the url came from.
   */
  private markShownDocument(source: string): void {
    const primary = this.primaryFile();
    if (primary && this.sameFile(this.railSource(primary), source)) {
      this.activeDocument.set('uploaded');
      this.visibleDocument = 'uploaded';
      this.activeDocumentUpload.set('uploaded');
      this.attachmentSectionsExpanded.set(new Array(this.attachmentFiles().length).fill(false));
      return;
    }
    const index = this.attachmentFiles().findIndex(file =>
      this.sameFile(this.railSource(file), source)
    );
    if (index < 0) return;
    this.activeDocument.set(index);
    this.visibleDocument = index;
    this.activeDocumentUpload.set(null);
    this.attachmentSectionsExpanded.set(
      Array.from({ length: this.attachmentFiles().length }, (_, i) => i === index)
    );
  }

  /**
   * Whether two sources are the same PDF. Screens may hand the file over as a blob URL, or as a data
   * URL whose `data:…;base64,` prefix is repeated, so the bytes after the last prefix are compared.
   */
  private sameFile(a: string, b: string): boolean {
    if (!a || !b) return false;
    if (a === b) return true;
    const bytes = (value: string): string => {
      const at = value.lastIndexOf('base64,');
      return (at >= 0 ? value.slice(at + 7) : value).replace(/\s+/g, '');
    };
    if (a.startsWith('data:') && b.startsWith('data:')) return bytes(a) === bytes(b);
    return this.fileHelper.isUrlOf(a, b) || this.fileHelper.isUrlOf(b, a);
  }

  /** Whether `url` is the file of the document on screen, opened from the rail. */
  private showsFileOf(url: string): boolean {
    if (!url?.trim()) return false;
    const shown = this.visibleDocument;
    const file = shown === 'uploaded' ? this.primaryFile() : this.attachmentFiles()[shown];
    const docs = this.pdfDocs();
    const proxy = shown === 'uploaded' ? docs.uploaded?.proxy : docs.attachments[shown]?.proxy;
    // After a page edit the host's row already holds the new bytes while the old document is still
    // on screen, so a document opened here must have been opened from `url`.
    const openedFrom = proxy ? this.documents.sourceOf(proxy) : null;
    return (
      !!file &&
      !!proxy &&
      this.engine.isShowing(proxy) &&
      this.sameFile(this.railSource(file), url) &&
      (openedFrom === null || this.sameFile(openedFrom, url))
    );
  }

  /** A row the rail already opened that `url` was made from, so the viewer shows the same document. */
  private openedRowSourceFor(url: string): string | null {
    for (const file of this.files()) {
      const source = this.loadSource(file);
      if (source && this.documents.has(source) && this.fileHelper.isUrlOf(url, source)) {
        return source;
      }
    }
    return null;
  }

  /** The shown file is keyed by what the viewer opened, so the rail reuses that document. */
  private railSource(file: UploadedFileRow | undefined): string {
    const source = this.loadSource(file);
    if (!source || !this.mainSource) return source;
    return this.fileHelper.isUrlOf(this.mainSource, source) ? this.mainSource : source;
  }

  private railSources(): string[] {
    return [this.primaryFile(), ...this.attachmentFiles()]
      .map(file => this.railSource(file))
      .filter(source => !!source);
  }

  private releaseUnusedDocuments(): void {
    this.documents.releaseExcept([this.mainSource, ...this.railSources()]);
  }

  /** After a page edit the shown document is the newest copy of its file, whatever the host still holds. */
  private showEditedDocumentInRail(): void {
    const proxy = this.mainDocument;
    const active = this.activeDocument();
    const file = active === 'uploaded' ? this.primaryFile() : this.attachmentFiles()[active];
    if (!proxy || !file) {
      void this.loadRailDocuments();
      return;
    }
    this.railGeneration++;
    const shown = openedRailDocument(file, proxy);
    this.pdfDocs.update(docs =>
      active === 'uploaded'
        ? { ...docs, uploaded: shown }
        : {
            ...docs,
            attachments: withRailDocument(docs.attachments, active, shown) as RailDocument[],
          }
    );
    this.cdr.markForCheck();
    this.requestRailForOpenDocument();
  }

  /**
   * The main file opens with the rail; on a desktop an attachment opens only when its card is
   * expanded or shown, so a contract with many files does not parse them all up front.
   */
  private async loadRailDocuments(): Promise<void> {
    const run = ++this.railGeneration;
    const primary = this.primaryFile();
    const attachments = this.attachmentFiles();
    const open = async (file: UploadedFileRow | undefined): Promise<RailDocument | null> => {
      const source = this.railSource(file);
      if (!file || !source) return null;
      try {
        return openedRailDocument(file, await this.documents.open(source));
      } catch {
        return null;
      }
    };
    const uploaded = await open(primary);
    if (run !== this.railGeneration) return;
    const expanded = this.attachmentSectionsExpanded();
    const rest = await Promise.all(
      attachments.map((file, index) =>
        this.isSmallScreen() ||
        expanded[index] === true ||
        this.activeDocument() === index ||
        this.documents.has(this.railSource(file))
          ? open(file)
          : Promise.resolve(collapsedRailDocument(file))
      )
    );
    if (run !== this.railGeneration) return;
    if (!primary && !attachments.length && this.railFromMainWhenNoFiles()) return;
    this.pdfDocs.set({ uploaded, attachments: rest as RailDocument[] });
    this.releaseUnusedDocuments();
    this.attachmentSectionsExpanded.update(open_ =>
      Array.from({ length: rest.length }, (_, i) => open_[i] === true)
    );
    this.cdr.markForCheck();
    this.requestRailForOpenDocument();
  }

  /**
   * A screen that passes only `url` (the terms dialog, a single preview) has no file rows; the rail
   * then lists the shown document so its pages still have thumbnails. Returns whether it did.
   */
  private railFromMainWhenNoFiles(): boolean {
    const proxy = this.mainDocument;
    if (!proxy || this.files().length) return false;
    this.pdfDocs.set({ uploaded: openedRailDocument({ name: '' }, proxy), attachments: [] });
    this.activeDocument.set('uploaded');
    this.visibleDocument = 'uploaded';
    this.activeDocumentUpload.set('uploaded');
    this.cdr.markForCheck();
    this.requestRailForOpenDocument();
    return true;
  }

  /** Opens the attachment at `index` for its card and the viewer; the open document is reused. */
  private async openAttachment(index: number): Promise<PDFDocumentProxy | null> {
    const current = this.pdfDocs().attachments[index];
    if (current?.proxy) return current.proxy;
    const file = this.attachmentFiles()[index];
    const source = this.railSource(file);
    if (!file || !source) return null;
    const run = this.railGeneration;
    try {
      const proxy = await this.documents.open(source);
      if (run !== this.railGeneration) return null;
      this.pdfDocs.update(docs => ({
        ...docs,
        attachments: withRailDocument(
          docs.attachments,
          index,
          openedRailDocument(file, proxy)
        ) as RailDocument[],
      }));
      this.cdr.markForCheck();
      if (this.attachmentSectionsExpanded()[index] === true) {
        this.thumbnails.requestAround(this.host, proxy, index, 0);
      }
      return proxy;
    } catch {
      return null;
    }
  }

  /** A screen may show an attachment through `url`; its rail card then reuses that document. */
  private fillRailDocuments(source: string, proxy: PDFDocumentProxy): void {
    const files = this.attachmentFiles();
    let attachments = this.pdfDocs().attachments;
    files.forEach((file, index) => {
      if (this.railSource(file) !== source) return;
      attachments = withRailDocument(
        attachments,
        index,
        openedRailDocument(file, proxy)
      ) as RailDocument[];
    });
    if (attachments !== this.pdfDocs().attachments) {
      this.pdfDocs.update(docs => ({ ...docs, attachments }));
    }
  }

  /** Takes the locks saved with fields a screen hands over; never in signing, review or view. */
  private restoreSavedLocks(fields: readonly FieldInterfaceNew[]): void {
    if (!this.fieldsOwnedByHost() || this.isApprovalMode()) return;
    if (this.isReviewMode() || this.isViewMode()) return;
    const byId = this.store.byId();
    this.editorLocks.restore(fields, key => byId.has(key));
  }

  private onExistingFieldsChange(fields: FieldInterfaceNew[]): void {
    this.editorLocks.prune(fields);
    this.restoreSavedLocks(fields);
    const sized = this.sizeToContent(
      this.fieldsOwnedByHost() ? this.editorLocks.apply(fields) : fields
    );
    const prepared = this.isReviewMode()
      ? sized.map(field => ({
          ...field,
          immutable: true,
          sizeable: false,
        }))
      : sized;
    const arranged = this.withSignerGeometry(prepared);
    if (sameHostFields(arranged, this.store.fields())) return;
    if (this.isApprovalMode() && this.store.focusedId()) {
      this.lastFocusedId = this.store.focusedId();
    }
    this.store.load(arranged, this.pageSizeOf, this.anchorOf);
    this.rememberSynced();
    this.syncPrevNextVisibility();
  }

  /** New fields without a position start in the middle of what is in view on their page. */
  private readonly anchorOf: AnchorOf = page => this.engine.visibleCentre(page);

  /**
   * Runs `place` at once when every field already has a position, or when the sizes of the
   * pages that still need a spot are known. A template signature on every page must not wait
   * to read all of those pages before page 1 can show.
   */
  private afterPageSizes(fields: readonly FieldInterfaceNew[], place: () => void): void {
    const pages = [
      ...new Set(fields.filter(field => lacksPosition(field)).map(field => field.page ?? 0)),
    ];
    if (!pages.length || this.engine.hasPageSizes(pages)) {
      place();
      return;
    }
    void (async () => {
      try {
        await this.engine.ensurePageSizes(pages);
      } catch {
        // A page that cannot be read keeps the viewer's size.
      }
      place();
    })();
  }

  private addFields(fields: FieldInterfaceNew[], multiple: boolean): void {
    this.afterPageSizes(fields, () => this.placeAddedFields(fields, multiple));
  }

  private placeAddedFields(fields: FieldInterfaceNew[], multiple: boolean): void {
    this.restoreSavedLocks(fields);
    const arrived = this.fieldsOwnedByHost() ? this.editorLocks.apply(fields) : fields;
    this.store.add(
      this.withSignerGeometry(this.sizeToContent(arrived)),
      this.placingPageSizeOf,
      this.anchorOf
    );
    this.rememberSynced();
    const last = fields[fields.length - 1];
    if (fields.length === 1 && last && !this.isApprovalMode()) {
      const added = this.store.byId().get(fieldKey(last));
      if (added) this.store.select(fieldKey(added));
    }
    queueMicrotask(() =>
      this.eventBus.emit(PDF_EDITOR_EVENTS.FIELD_LOAD_COMPLETE, {
        total: fields.length,
        batched: multiple ? false : fields.length > 30,
        ...(multiple ? { multiple: true } : {}),
      })
    );
  }

  private updateFields(detail: UpdatePayload): void {
    const isObject = !!detail && typeof detail === 'object' && !Array.isArray(detail);
    const payload = isObject ? (detail as UpdateEnvelope) : null;
    const raw = payload?.fields ?? payload?.field ?? (detail as FieldInterfaceNew[]);
    const fields = (Array.isArray(raw) ? raw : [raw]).filter(Boolean) as FieldInterfaceNew[];
    if (!fields.length) {
      payload?.onComplete?.();
      return;
    }
    const apply = (): void => {
      try {
        const arranged = this.withSignerGeometry(this.sizeToContent(fields));
        const held = this.store.byId();
        const changed = this.isApprovalMode()
          ? arranged.filter(field => !sameFieldContent(field, held.get(fieldKey(field))))
          : arranged;
        if (changed.length) {
          this.store.replace(changed, this.placingPageSizeOf, !this.isApprovalMode());
        }
        this.rememberSynced();
        if (this.isApprovalMode()) {
          this.pageTracking.markPagesAsViewed(
            fields.filter(field => this.isCompleted(field)).map(field => field.page)
          );
        }
      } finally {
        payload?.onComplete?.();
      }
    };
    // A long contract is not measured up front. Filling signatures must not wait on every page.
    if (this.isApprovalMode() && !valueUpdateNeedsPageSize(fields)) {
      apply();
      return;
    }
    this.afterPageSizes(fields, apply);
  }

  /** Each field's page, position and text style as the screen last knew them. */
  private readonly synced = new Map<string, string>();
  private readonly syncedLocks = new Map<string, boolean>();

  private lockOf(field: FieldInterfaceNew): boolean {
    return this.fieldsOwnedByHost() ? this.editorLocks.has(field) : !!field.immutable;
  }
  /** Locks made here on fields the screen owns, put back each time it hands its fields over. */
  private readonly editorLocks = new EditorLocks();

  private readonly syncSignature = cachedPerObject((field: FieldInterfaceNew): string => {
    const style = textStyleOf(field);
    return JSON.stringify([
      field.page,
      field.position?.x,
      field.position?.y,
      style,
      field.size?.width,
      field.size?.height,
      appearanceOf(field),
      valueFingerprint(field.defaultValue ?? ''),
      field.description ?? '',
      field.rotation ?? 0,
    ]);
  });

  /** The screen just gave the editor these fields, so it already knows their values. */
  private rememberSynced(): void {
    for (const field of this.store.fields()) {
      this.synced.set(fieldKey(field), this.syncSignature(field));
      this.syncedLocks.set(fieldKey(field), this.lockOf(field));
    }
    this.savedBaseline = this.currentSignatures();
  }

  private savedBaseline = new Map<string, string>();

  private currentSignatures(): Map<string, string> {
    return new Map(this.store.fields().map(f => [fieldKey(f), this.syncSignature(f)] as const));
  }

  /** The screen saved the fields, so leaving the page no longer needs a confirmation. */
  markSaved(): void {
    this.savedBaseline = this.currentSignatures();
    this.draftPrompt.set(null);
    const key = draftKeyOf(this.activeDocumentKey());
    if (key) clearDraft(key);
  }

  /** Unsaved field positions are kept while a person edits placed fields, not while signing or reading. */
  private draftsEnabled(): boolean {
    return (
      !!draftKeyOf(this.activeDocumentKey()) &&
      !this.isApprovalMode() &&
      !this.isViewMode() &&
      !this.isReviewMode()
    );
  }

  protected readonly draftPrompt = signal<Draft | null>(null);
  private draftTimer: ReturnType<typeof setTimeout> | undefined;
  private draftOfferedFor: string | null = null;

  private draftSnapshots(): void {
    effect(() => {
      this.store.fields();
      untracked(() => {
        clearTimeout(this.draftTimer);
        this.draftTimer = setTimeout(() => this.writeDraftNow(), DRAFT_DEBOUNCE_MS);
      });
    });
  }

  private writeDraftNow(): void {
    const key = draftKeyOf(this.activeDocumentKey());
    if (!key || !this.draftsEnabled() || this.draftOfferedFor !== key || this.draftPrompt()) return;
    if (!hasUnsavedEdits(this.savedBaseline, this.currentSignatures())) {
      clearDraft(key);
      return;
    }
    writeDraft(key, draftFieldsOf(this.store.fields(), fieldKey), Date.now());
  }

  /** Once per document: a snapshot that differs from the loaded fields is offered back. */
  private offerDraft(): void {
    const key = draftKeyOf(this.activeDocumentKey());
    if (
      !key ||
      !this.draftsEnabled() ||
      this.draftOfferedFor === key ||
      !this.store.fields().length
    )
      return;
    this.draftOfferedFor = key;
    const draft = readDraft(key);
    if (draft && draftDiffers(draft, draftFieldsOf(this.store.fields(), fieldKey))) {
      this.draftPrompt.set(draft);
    } else if (draft) {
      clearDraft(key);
    }
  }

  protected draftTime(draft: Draft): string {
    return new Date(draft.savedAt).toLocaleString();
  }

  /** Puts the snapshot's positions on the fields as one undo step; the screen learns of them when it saves. */
  protected restoreDraft(): void {
    const draft = this.draftPrompt();
    this.draftPrompt.set(null);
    if (!draft) return;
    const edits = draftEdits(draft, draftFieldsOf(this.store.fields(), fieldKey));
    if (!edits.length) return;
    this.store.patchMany(edits);
    this.context.edited();
  }

  protected discardDraft(): void {
    this.draftPrompt.set(null);
    const key = draftKeyOf(this.activeDocumentKey());
    if (key) clearDraft(key);
  }

  /** Browser confirmation before leaving with field edits the screen has not saved; off unless asked for. */
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.warnOnUnsavedEdits() || this.isApprovalMode() || this.isViewMode()) return;
    guardUnload(event, hasUnsavedEdits(this.savedBaseline, this.currentSignatures()));
  }

  /** Sends the screen what the editor changed since it last knew, so its form follows. */
  private tellScreenWhatChanged(): void {
    const notify = this.onFieldsChanged();
    const changes: EditorFieldChange[] = [];
    for (const field of this.store.fields()) {
      const key = fieldKey(field);
      const signature = this.syncSignature(field);
      const before = this.synced.get(key);
      this.synced.set(key, signature);
      const locked = this.lockOf(field);
      const lockedBefore = this.syncedLocks.get(key);
      this.syncedLocks.set(key, locked);
      if ((lockedBefore ?? false) !== locked) changes.push({ id: key, locked });
      if (before === undefined || before === signature) continue;
      const [page, x, y, style, width, height, look, defaultValue, description, rotation] =
        JSON.parse(before) as [
          number,
          number,
          number,
          TextStyle,
          number?,
          number?,
          FieldAppearance?,
          string?,
          string?,
          number?,
        ];
      const nowLook = appearanceOf(field);
      const appearance =
        JSON.stringify(nowLook) === JSON.stringify(look ?? {})
          ? undefined
          : Object.fromEntries(
              (Object.keys(APPEARANCE_KEYS) as (keyof FieldAppearance)[]).map(part => [
                APPEARANCE_KEYS[part],
                nowLook[part],
              ])
            );
      const now = textStyleOf(field);
      const formatting = (Object.keys(now) as (keyof TextStyle)[]).some(k => now[k] !== style[k])
        ? now
        : undefined;
      changes.push({
        id: key,
        page: field.page !== page ? field.page : undefined,
        position:
          field.position?.x !== x || field.position?.y !== y ? { ...field.position } : undefined,
        size:
          field.size && (field.size.width !== width || field.size.height !== height)
            ? { width: field.size.width, height: field.size.height }
            : undefined,
        formatting,
        appearance,
        defaultValue:
          valueFingerprint(field.defaultValue ?? '') !== (defaultValue ?? '')
            ? (field.defaultValue ?? '')
            : undefined,
        description:
          (field.description ?? '') !== (description ?? '') ? (field.description ?? '') : undefined,
        rotation: (field.rotation ?? 0) !== (rotation ?? 0) ? (field.rotation ?? 0) : undefined,
      });
    }
    if (notify && changes.length) notify(changes);
  }

  private sizeToContent(fields: readonly FieldInterfaceNew[]): FieldInterfaceNew[] {
    const lang = this.context.lang();
    const sized = fields.map(field => withContentSize(field, lang));
    if (!this.isApprovalMode()) return sized;
    return fitGrownFields(sized, fields, this.store.fields(), this.pageSizeOf, fieldKey);
  }

  protected readonly progress = computed(() =>
    signerProgress(
      this.store.fields(),
      field => this.isCompleted(field),
      field => EXCLUDED_IN_APPROVAL.includes(field.type)
    )
  );
  /** The document menu offers the sender's field review marks while fields are being placed. */
  protected readonly fieldReviewOffered = computed(
    () => !this.isApprovalMode() && this.context.editing() && this.store.fields().length > 0
  );
  /** Marks every field of the signer, kept until the control is pressed again. */
  protected highlightMyFields(): void {
    const on = !this.context.highlightAll();
    this.context.highlightAll.set(on);
    this.pdfViewerService.setSignerFieldsHighlighting(on);
    if (on) this.revealNextToFill();
  }

  /** Marks the signer's fields still to fill; where both marks are on, an empty field takes this one. */
  protected highlightEmptyFields(): void {
    const on = !this.context.highlightEmpty();
    this.context.highlightEmpty.set(on);
    this.pdfViewerService.setSignerEmptyHighlighting(on);
    if (on) this.revealNextToFill();
  }

  private revealNextToFill(): void {
    const fields = this.navigableFields();
    const next =
      fields.find(f => f.required && !this.isCompleted(f)) ??
      fields.find(f => !this.isCompleted(f));
    if (next) this.revealField(next);
  }

  private isCompleted(field: FieldInterfaceNew): boolean {
    const value = field.value;
    return (
      String(field.defaultValue ?? '').trim() !== '' ||
      value === true ||
      (value != null && value !== false && String(value).trim() !== '')
    );
  }

  private selectField(field: FieldInterfaceNew): void {
    const id = fieldKey(field);
    if (this.store.selectedId() === id) return;
    this.store.select(id);
    if (opensFieldPanel(field)) this.onSelect()(field);
  }

  /** A QR code never joins a group, so group edits cannot copy it: a document holds only one. */
  private toggleFieldSelection(field: FieldInterfaceNew): void {
    if (field.type === FieldType.QrCode) return;
    if (this.store.selected()?.type === FieldType.QrCode) this.store.select(fieldKey(field));
    else this.store.toggleSelected(fieldKey(field));
  }

  /**
   * Where the signer moved or resized fields, and where the sender had placed them. The screen
   * keeps sending the sender's geometry with each value it fills in, so it is put back over it.
   */
  private readonly signerGeometry = new Map<string, { from: PdfRect; to: PdfRect; page: number }>();
  /** Each field's box as the screen last sent it: where the sender placed it. */
  private readonly senderRects = new Map<string, PdfRect>();
  /** The page the sender placed each field on, which a signer's move to another page leaves. */
  private readonly senderPages = new Map<string, number>();

  private withSignerGeometry(fields: FieldInterfaceNew[]): FieldInterfaceNew[] {
    if (!this.isApprovalMode()) return fields;
    for (const field of fields) {
      this.senderRects.set(fieldKey(field), rectOf(field));
      this.senderPages.set(fieldKey(field), field.page);
    }
    if (!this.signerGeometry.size && this.signerGeometryOut.scale() === 1) return fields;
    return fields.map(field => {
      const sent = rectOf(field);
      const known = this.signerGeometry.get(fieldKey(field));
      const page = known?.page ?? field.page;
      const rect = this.signerRect({ ...field, page }, known?.to ?? sent);
      return sameRect(rect, sent) && page === field.page ? field : this.placedAt(field, rect, page);
    });
  }

  private signerMayResize(field: FieldInterfaceNew): boolean {
    return this.activeFeatures().approvalMoveResize && signerArrangeRights(field).resize;
  }

  /**
   * The box a signer's field is drawn and sent with: `base` is where the signer left it (or where
   * the sender placed it), and the Field size control enlarges every field that may be resized
   * from that base, inside its own page. Other fields keep `base`.
   */
  private signerRect(field: FieldInterfaceNew, base: PdfRect): PdfRect {
    const scale = this.signerGeometryOut.scale();
    return scale !== 1 && this.signerMayResize(field)
      ? scaleWithinPage(base, scale, this.pageSizeOf(field.page))
      : base;
  }

  /** `page` is the page the field is on now; back at the sender's box on the sender's page, nothing is sent. */
  private reportSignerRect(
    field: FieldInterfaceNew,
    from: PdfRect,
    rect: PdfRect,
    page = field.page
  ): void {
    const id = fieldKey(field);
    const untouched = sameRect(rect, from) && page === (this.senderPages.get(id) ?? page);
    this.signerGeometryOut.set(id, untouched ? null : { page, ...rect });
  }

  /** The Field size control changed: every field that may be resized, on every page, in one update. */
  private applySignerScale(): void {
    if (!this.isApprovalMode()) return;
    const changed: FieldInterfaceNew[] = [];
    for (const field of this.store.fields()) {
      if (!this.signerMayResize(field)) continue;
      const id = fieldKey(field);
      const known = this.signerGeometry.get(id);
      const from = known?.from ?? this.senderRects.get(id) ?? rectOf(field);
      const rect = this.signerRect(field, known?.to ?? from);
      this.reportSignerRect(field, from, rect);
      if (!sameRect(rect, rectOf(field))) changed.push(this.placedAt(field, rect));
    }
    if (changed.length) this.store.replace(changed, this.pageSizeOf, false);
  }

  private placedAt(field: FieldInterfaceNew, rect: PdfRect, page = field.page): FieldInterfaceNew {
    return {
      ...field,
      page,
      position: { ...field.position, x: rect.x, y: rect.y },
      size: { ...field.size, width: rect.width, height: rect.height },
    };
  }

  /**
   * The signer moved or resized a field, always on its own page, or put it back (`rect` null),
   * which returns it to the sender's box.
   */
  private signerArrange(id: string, rect: PdfRect | null): void {
    const field = this.store.byId().get(id);
    if (!field) return;
    const known = this.signerGeometry.get(id);
    const from = known?.from ?? this.senderRects.get(id) ?? rectOf(field);
    const shownPage = rect ? field.page : (this.senderPages.get(id) ?? field.page);
    if (rect) {
      const base = known?.to ?? from;
      const factor = base.width > 0 ? rectOf(field).width / base.width : 1;
      const to = this.signerMayResize(field)
        ? unscaledRect(rect, factor, this.pageSizeOf(shownPage))
        : rect;
      this.signerGeometry.set(id, { from, to, page: shownPage });
    } else {
      this.signerGeometry.delete(id);
    }
    const shown = rect ?? this.signerRect({ ...field, page: shownPage }, from);
    this.reportSignerRect(field, from, shown, shownPage);
    this.store.replace([this.placedAt(field, shown, shownPage)], this.pageSizeOf, false);
    this.context.arranged.set(new Set(this.signerGeometry.keys()));
  }

  /** A press anywhere but on a field or an open dialog lets go of the field the signer picked. */
  private releaseArrangedOnOutsidePress(): void {
    const release = (event: PointerEvent): void => {
      if (this.context.arrangeId() === null) return;
      const target = event.target;
      if (target instanceof Element && target.closest('dc-pdf-field-view, .cdk-overlay-container'))
        return;
      this.context.arrangeId.set(null);
    };
    document.addEventListener('pointerdown', release, true);
    this.destroyRef.onDestroy(() => document.removeEventListener('pointerdown', release, true));
  }

  private onApprovalPress(field: FieldInterfaceNew): void {
    this.focusField(field, false);
    if (!EXCLUDED_IN_APPROVAL.includes(field.type)) {
      this.onSelect()(field);
      this.onSettingRequest()(field, true);
    }
  }

  private focusField(field: FieldInterfaceNew, scroll: boolean): void {
    const id = fieldKey(field);
    this.store.focusedId.set(id);
    this.lastFocusedId = id;
    if (scroll) this.revealField(field);
  }

  private revealField(field: FieldInterfaceNew): void {
    const rect = rectOf(field);
    if (this.engine.currentPage() !== field.page) this.engine.goToPage(field.page);
    requestAnimationFrame(() => this.engine.revealRect(field.page, rect));
    this.revealAgainWhenDrawn?.unsubscribe();
    this.revealAgainWhenDrawn = this.engine.pageRendered
      .pipe(
        filter(page => page === field.page),
        take(1),
        takeUntil(timer(REVEAL_AGAIN_WINDOW_MS)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.engine.revealRect(field.page, rect));
  }

  private readonly navigableFields = computed<FieldInterfaceNew[]>(() => {
    return navigableOrder(this.store.fields(), this.isApprovalMode(), this.direction() === 'rtl');
  });

  protected goToNextField(): void {
    this.stepField(1);
  }

  protected goToPreviousField(): void {
    this.stepField(-1);
  }

  private steppedField(direction: 1 | -1, wrap: boolean): FieldInterfaceNew | null {
    const currentId = this.isApprovalMode()
      ? (this.store.focusedId() ?? this.lastFocusedId)
      : this.store.selectedId();
    return stepTarget(this.navigableFields(), currentId, direction, wrap);
  }

  private stepField(direction: 1 | -1): void {
    // Wraps at both ends, so the buttons always reveal a field: with nothing focused Previous goes
    // to the last field, and a single-field contract keeps scrolling back to its only field.
    const target = this.steppedField(direction, true);
    if (!target) return;
    const approval = this.isApprovalMode();
    if (approval) {
      this.focusField(target, true);
    } else {
      this.selectField(target);
      this.revealField(target);
    }
  }

  private highlightColor(field: FieldInterfaceNew): string {
    const data = field as FieldInterfaceNew & { copyColor?: unknown; color?: unknown };
    const copyColor = typeof data.copyColor === 'string' ? data.copyColor.trim() : '';
    const color = typeof data.color === 'string' ? data.color.trim() : '';
    const primary = copyColor || color;
    if (!primary) return DEFAULT_APPROVAL.color;
    if (primary.startsWith('rgba')) {
      return primary.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, 'rgba($1,$2,$3,1)');
    }
    const isTag = Object.values(TagBgColor).some(
      tag => String(tag).toUpperCase() === primary.toUpperCase()
    );
    const resolved = isTag ? String(getBgColorFromTagColor(primary as TagBgColor)) : primary;
    return typeof CSS !== 'undefined' && !CSS.supports('color', resolved)
      ? DEFAULT_APPROVAL.color
      : resolved;
  }

  private signatureEditable(): boolean {
    const type = this.branding.approvalContract()?.signatureType;
    return !(
      type === CustomerSignatureType.UseMyOwnBranding ||
      type === CustomerSignatureType.ContractBranding ||
      type === CustomerSignatureType.CustomizeImage
    );
  }

  private signatureEditableApi(): boolean {
    return !!this.branding.approvalContract()?.isSignatureEditable;
  }

  private shouldShowApprovalSettings(type: FieldType): boolean {
    if (!this.isApprovalMode() || EXCLUDED_IN_APPROVAL.includes(type)) return false;
    if (!this.branding.approvalFieldEdit()) return false;
    if (type === FieldType.Signature) {
      return this.signatureEditable() && this.signatureEditableApi();
    }
    if (type === FieldType.Image || type === FieldType.Initials) {
      return !!this.branding.approvalContract()?.isInitialEditable;
    }
    return true;
  }

  private syncPrevNextVisibility(): void {
    const fields = this.store.fields();
    const onlySignatures =
      fields.length > 0 && fields.every(field => field.type === FieldType.Signature);
    if (!onlySignatures) return;
    if (!this.signatureEditable()) this.isPrevNextVisible.set(false);
    else if (fields.length === 1 && !this.signatureEditableApi()) {
      this.isPrevNextVisible.set(false);
    }
  }

  private initializeTracking(pages: number, page: number): number {
    const contractId = this.isApprovalMode()
      ? (this.branding.approvalContract()?.contractId ?? null)
      : null;
    return this.pageTracking.initializeTracking(pages, page, contractId, this.documentStep());
  }

  private documentStep(): number | null {
    const stepId = this.branding.approvalStepId();
    if (!this.isApprovalMode() || stepId === null) return null;
    if (stepId === ApprovalDocumentStepperTimeLineEnum.viewContract) {
      const key = this.activeDocumentKey();
      if (key === 'main') return 0;
      const match = key?.match(/^attachment-(\d+)$/);
      if (match) return parseInt(match[1], 10) + 1;
      const active = this.activeDocument();
      return active === 'uploaded' ? 0 : active + 1;
    }
    if (stepId === ApprovalDocumentStepperTimeLineEnum.viewPromissoryNote) {
      return 1 + this.branding.approvalAttachmentCount();
    }
    return null;
  }

  private railDocument(): { proxy: PDFDocumentProxy | null | undefined; index?: number } {
    const active = this.activeDocument();
    const docs = this.pdfDocs();
    return active === 'uploaded'
      ? { proxy: docs.uploaded?.proxy }
      : { proxy: docs.attachments[active]?.proxy, index: active };
  }

  /** Screens that show fields and edits in the viewer show them on the thumbnail too; a view-only preview does not. */
  private readonly showsOverlays = computed(() => this.isApprovalMode() || !this.isViewMode());

  private overlayTimer: ReturnType<typeof setTimeout> | undefined;

  /** Grouped once per change of the boxes, so each thumbnail reads its page's boxes without a pass over all of them. */
  private readonly boxesByPage = computed(() => groupByPage(this.text.boxes(), box => box.page));

  /** What the screen shows over a page (its fields and unsaved edits), drawn on its thumbnail; only the open document's are known. */
  private thumbnailOverlays(attachment: number | undefined, pageIndex: number): ThumbOverlay[] {
    if (!this.showsOverlays()) return [];
    const active = this.activeDocument();
    if (attachment === undefined ? active !== 'uploaded' : active !== attachment) return [];
    const lang = this.context.lang();
    const font = (): string => getComputedStyle(document.body).fontFamily;
    return [
      ...(this.boxesByPage().get(pageIndex) ?? []).map(box => editOverlay(box, font)),
      ...(this.store.byPage().get(pageIndex) ?? []).map(field => fieldOverlay(field, lang)),
    ];
  }

  private requestThumbnails(center: number): void {
    const { proxy, index } = this.railDocument();
    this.thumbnails.requestAround(this.host, proxy, index, center);
  }

  private requestRailForOpenDocument(): void {
    this.requestThumbnails(this.engine.currentPage());
  }

  protected onThumbnailRailRange(range: { doc: ThumbnailRailDoc; lo: number; hi: number }): void {
    const docs = this.pdfDocs();
    const proxy =
      range.doc.kind === 'uploaded'
        ? docs.uploaded?.proxy
        : docs.attachments[range.doc.index]?.proxy;
    const index = range.doc.kind === 'attachment' ? range.doc.index : undefined;
    this.thumbnails.request(this.host, proxy, index, range.lo, range.hi);
  }

  protected onThumbnailPanelExpanded(doc: ThumbnailRailDoc): void {
    if (this.toolbarPointerLocked()) return;
    const docs = this.pdfDocs();
    const proxy =
      doc.kind === 'uploaded' ? docs.uploaded?.proxy : docs.attachments[doc.index]?.proxy;
    const index = doc.kind === 'attachment' ? doc.index : undefined;
    if (!proxy && doc.kind === 'attachment') {
      void this.openAttachment(doc.index);
      return;
    }
    this.thumbnails.requestAround(this.host, proxy, index, 0);
  }

  protected toggleDocument(doc: ActiveDocument): void {
    if (this.toolbarPointerLocked()) return;
    const count = this.pdfDocs().attachments.length;
    if (doc === 'uploaded') {
      if (this.activeDocumentUpload() === doc) {
        this.activeDocumentUpload.set(null);
      } else {
        this.activeDocumentUpload.set(doc);
        this.attachmentSectionsExpanded.set(new Array(count).fill(false));
      }
      return;
    }
    const open = this.attachmentSectionsExpanded()[doc] === true;
    const next = new Array<boolean>(count).fill(false);
    if (open) {
      this.attachmentSectionsExpanded.set(next);
      return;
    }
    next[doc] = true;
    this.activeDocumentUpload.set(null);
    this.attachmentSectionsExpanded.set(next);
    // Expanding a card only shows its pages; the document opens when one of them is clicked.
    void this.openAttachment(doc);
  }

  protected async onThumbnailPanelClick(event: {
    index: number;
    docIndex?: number;
  }): Promise<void> {
    if (this.toolbarPointerLocked()) return;
    const { index, docIndex } = event;
    // On phones the pages sheet covers the document; it steps aside once a page is chosen.
    if (this.isSmallScreen()) this.closeThumbnails();
    const target: ActiveDocument = docIndex === undefined ? 'uploaded' : docIndex;
    const changed = target !== this.visibleDocument;
    this.pageTracking.forceSave();
    this.activeDocument.set(target);
    if (target === 'uploaded') {
      this.activeDocumentUpload.set('uploaded');
      this.attachmentSectionsExpanded.set(new Array(this.pdfDocs().attachments.length).fill(false));
    } else {
      this.activeDocumentUpload.set(null);
      this.attachmentSectionsExpanded.update(open => open.map((_, i) => i === target));
    }
    const detail = {
      isMainContract: target === 'uploaded',
      activeDocument: target,
      docIndex,
    };
    this.eventBus.emit(PDF_EDITOR_EVENTS.PDF_ACTIVE_DOCUMENT_CHANGED, detail);
    window.dispatchEvent(new CustomEvent('pdf-active-document-changed', { detail }));
    if (changed) await this.showDocument(target, index);
    else this.goToPage(index);
    if (target === 'uploaded') this.pageTracking.setCurrentPage(index);
  }

  private visibleDocument: ActiveDocument = 'uploaded';
  private keepZoom = false;

  private async showDocument(target: ActiveDocument, page: number): Promise<void> {
    const proxy =
      target === 'uploaded' ? this.pdfDocs().uploaded?.proxy : await this.openAttachment(target);
    if (!proxy) return;
    this.isLoading.set(true);
    this.visibleDocument = target;
    this.context.rulerGuides.set(new Map());
    this.isPrevNextVisible.set(true);
    this.lastFocusedId = null;
    this.store.focusedId.set(null);
    this.store.select(null);
    try {
      if (!(await this.engine.show(proxy))) this.isLoading.set(false);
    } catch {
      this.isLoading.set(false);
      return;
    }
    setTimeout(() => {
      const restored = this.initializeTracking(proxy.numPages, 0);
      this.goToPage(restored > 0 ? restored : page);
    }, DOCUMENT_SETTLE_MS);
  }

  protected toggleThumbnail(): void {
    if (this.toolbarPointerLocked()) return;
    if (this.isSmallScreen() && this.showThumbnail()) return this.closeThumbnails();
    this.showThumbnail.update(show => !show);
    setTimeout(() => {
      if (this.showThumbnail() && !this.virtualThumbnailsActive()) {
        this.requestThumbnails(this.engine.currentPage());
      }
      if (!this.isSmallScreen()) this.fullWidth();
    }, DOCUMENT_SETTLE_MS);
  }

  goToPage(page: number): void {
    this.engine.goToPage(page);
  }

  protected zoomIn(): void {
    this.engine.zoomBy(1);
  }

  protected zoomOut(): void {
    this.engine.zoomBy(-1);
  }

  protected fullView(): void {
    this.engine.fitPage();
  }

  protected rotateCurrentPage(degrees: number): void {
    this.rotatePageView(this.engine.currentPage(), degrees);
  }

  /**
   * Signing and the read-only previews turn pages on screen only: the signer approves the file as
   * sent, and a preview has no screen behind it that rewrites the file.
   */
  private turnsPagesOnScreen(): boolean {
    return this.isApprovalMode() || !this.onPageEdit();
  }

  private rotatePagesView(edit: Extract<PageEdit, { kind: 'rotate' }>): boolean {
    for (const page of rotatedPages(edit)) this.rotatePageView(page, edit.degrees);
    return true;
  }

  private rotatePageView(page: number, degrees: number): void {
    const div = this.engine.pageElement(page);
    if (!div) return;
    // Kept within one turn either way, so the page turns the short way and never spins back.
    const angle = ((this.pageRotations.get(page) ?? 0) + degrees) % 360;
    this.pageRotations.set(page, angle);
    // Rotates the page and its field layer together and shrinks a quarter turn to fit the
    // original box, so pdf.js layout and field coordinates stay untouched.
    const isQuarterTurn = Math.abs(angle) % 180 === 90;
    const ratio = div.offsetWidth / div.offsetHeight;
    const scale = isQuarterTurn ? Math.min(ratio, 1 / ratio) : 1;
    div.style.transformOrigin = 'center center';
    div.style.transition = 'transform var(--dur-base) ease';
    div.style.transform = angle % 360 === 0 ? '' : `rotate(${angle}deg) scale(${scale})`;
  }

  fullWidth(): void {
    this.engine.fitWidth();
  }

  protected onPageInputPaste(event: ClipboardEvent): void {
    if (!/^\d+$/.test(event.clipboardData?.getData('text') ?? '')) event.preventDefault();
  }

  protected onPageInputKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      (event.target as HTMLInputElement).blur();
      return;
    }
    const allowed =
      /^\d$/.test(event.key) ||
      ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(event.key) ||
      event.ctrlKey ||
      event.metaKey;
    if (!allowed) event.preventDefault();
  }

  protected onPageInputChange(event: Event): void {
    this.pageInputValue.set(parseInt((event.target as HTMLInputElement).value, 10));
  }

  /** A typed page past either end: the toolbar says which pages there are, then lets it go. */
  protected readonly pageOutOfRange = signal(false);
  private pageHintTimer: ReturnType<typeof setTimeout> | null = null;

  protected onPageInputBlur(): void {
    const value = this.pageInputValue();
    const total = this.engine.pagesCount();
    if (!Number.isFinite(value) || !total) {
      this.pageInputValue.set(this.engine.currentPage() + 1);
      return;
    }
    const page = clampPage(value, total);
    if (page !== value) this.flashPageRange();
    this.pageInputValue.set(page);
    this.goToPage(page - 1);
  }

  private flashPageRange(): void {
    this.pageOutOfRange.set(true);
    if (this.pageHintTimer) clearTimeout(this.pageHintTimer);
    this.pageHintTimer = setTimeout(() => this.pageOutOfRange.set(false), PAGE_HINT_MS);
  }

  /** The with-or-without-fields question of a download is open. */
  protected readonly downloadChoice = signal(false);
  private downloadReturnFocus: HTMLElement | null = null;

  /**
   * The one download (toolbar, menu, and the download options' button). When filled-in fields
   * would be written into the PDF, it first asks whether to include them.
   */
  protected externalDownload(): void {
    if (this.isDownloading()) return;
    if (!asksAboutFields(this.getCurrentFields(), typeof this.activeDocument() === 'number')) {
      void this.runOutput('download');
      return;
    }
    const focused = document.activeElement;
    this.downloadReturnFocus = focused instanceof HTMLElement ? focused : null;
    this.featurePanels.close();
    this.downloadChoice.set(true);
  }

  protected chooseDownload(choice: DownloadFields): void {
    this.closeDownloadChoice();
    if (choice === DownloadFields.Word) {
      void this.externalDownloadWord();
      return;
    }
    void this.runOutput('download', choice === DownloadFields.With ? this.getCurrentFields() : []);
  }

  /** A Word copy built from the text of the shown PDF; fields are not included. */
  protected async externalDownloadWord(): Promise<void> {
    if (this.isConvertingWord()) return this.notify('PDF_EDITOR_WORD_BUSY');
    this.isConvertingWord.set(true);
    try {
      if (!(await this.flushPendingEdits())) return;
      await downloadWordCopy({
        fileName: this.shownFileName(),
        pages: onProgress => this.wordPages(onProgress),
        build: async pages => (await import('../pdf-to-word')).pdfPagesToDocx(pages),
        save: (bytes, name, mime) => deliverBlob(bytes, name, mime),
        notify: (key, params, ms) => this.notifyText(this.translate.instant(key, params), ms),
      });
    } finally {
      this.isConvertingWord.set(false);
    }
  }

  /** Opens the download options; their Download button comes back to this question. */
  protected openDownloadOptions(): void {
    this.downloadChoice.set(false);
    this.downloadReturnFocus = null;
    this.featurePanels.show(FeaturePanel.ExportOptions);
  }

  protected closeDownloadChoice(): void {
    this.downloadChoice.set(false);
    this.downloadReturnFocus?.focus();
    this.downloadReturnFocus = null;
  }

  protected externalPrint(): Promise<void> {
    return this.runOutput('print');
  }

  private async runOutput(
    output: 'download' | 'print',
    fields: FieldInterfaceNew[] = this.getCurrentFields()
  ): Promise<void> {
    const flag = output === 'download' ? this.isDownloading : this.isPrinting;
    if (flag()) return;
    flag.set(true);
    try {
      if (!(await this.flushPendingEdits())) return;
      const active = this.activeDocument();
      await this.download.run({
        output,
        readPdf: () => this.engine.shownPdfBytes(),
        finish: output === 'download' ? bytes => this.exportOptions.process(bytes) : undefined,
        fields,
        confirmRewrite: async () =>
          (await this.signatures.confirmSave({ incrementalPossible: false })) !==
          SaveDecision.Cancel,
        notify: key => this.notify(key),
        isApprovalMode: this.isApprovalMode(),
        fileName: this.context.fileName(),
        attachment: typeof active === 'number' ? this.attachmentFiles()[active] : undefined,
      });
      const reduced = output === 'download' ? this.exportOptions.sizeOutcome() : null;
      if (reduced && this.featurePanels.open() !== FeaturePanel.ExportOptions) {
        const size = (bytes: number) =>
          byteSizeText(bytes, (key, params) => this.translate.instant(key, params));
        const percent = savedPercent(reduced.before, reduced.after);
        this.notify(
          percent > 0
            ? this.translate.instant('PDF_EDITOR_EXPORT_RESULT', {
                before: size(reduced.before),
                after: size(reduced.after),
                percent,
              })
            : this.translate.instant('PDF_EDITOR_EXPORT_RESULT_SAME', {
                after: size(reduced.after),
              })
        );
      }
    } finally {
      flag.set(false);
    }
  }

  protected async presentationMode(): Promise<void> {
    if (this.fullscreenHandler && !this.fullscreenHandler.keepsPresentation) {
      this.fullscreenHandler.toggle();
      return;
    }
    const root = this.rootRef().nativeElement;
    const entered = await root.requestFullscreen?.().then(
      () => true,
      () => false
    );
    const page = this.engine.currentPage();
    this.store.select(null);
    this.presentationFit.set(PresentationFit.Page);
    this.isFullscreen.set(true);
    if (entered) {
      root.addEventListener('fullscreenchange', this.onFullscreenChange);
    }
    setTimeout(() => {
      this.engine.fitPage();
      this.presentPage(page);
    }, DOCUMENT_SETTLE_MS);
  }

  protected presentPage(page: number): void {
    this.engine.goToPage(page);
    this.engine.centerPage(page);
  }

  protected setPresentationFit(fit: PresentationFit): void {
    this.presentationFit.set(fit);
    this.layOutPresentation();
  }

  /** The screen changed size or the fit changed: fit again and stay on the same page. */
  protected layOutPresentation(): void {
    const page = this.engine.currentPage();
    if (this.presentationFit() === PresentationFit.Page) this.engine.fitPage();
    else this.engine.setZoom(this.engine.fitWidthPercent());
    this.presentPage(page);
  }

  private readonly onFullscreenChange = (): void => {
    if (!document.fullscreenElement) this.leaveFullscreen();
  };

  protected async exitFullscreen(): Promise<void> {
    if (document.fullscreenElement) await document.exitFullscreen();
    this.leaveFullscreen();
  }

  private leaveFullscreen(): void {
    this.rootRef().nativeElement.removeEventListener('fullscreenchange', this.onFullscreenChange);
    this.isFullscreen.set(false);
    this.presentationIdle.set(false);
    setTimeout(() => this.fullWidth(), DOCUMENT_SETTLE_MS);
  }

  protected onContainerPointerDown(event: PointerEvent): void {
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    if (this.isApprovalMode() || this.textEditing() || this.isFullscreen()) return;
    const onField = closestOf(event.target, 'dc-pdf-field-view');
    if (!onField && !event.shiftKey && !event.ctrlKey && !event.metaKey) this.store.select(null);
    if (!onField && this.context.drawMode()) return this.watchDraw(event);
    if (!onField) this.watchMarquee(event);
    this.watchLongPress(event);
  }

  /** Where the pointer last was over the pages, so a pasted picture goes there. */
  private lastPagePointer: { target: HTMLElement; x: number; y: number } | null = null;
  private readonly zone = inject(NgZone);

  private onPagesPointerMove(event: PointerEvent): void {
    if (!(event.target instanceof HTMLElement)) return;
    this.lastPagePointer = { target: event.target, x: event.clientX, y: event.clientY };
  }

  /**
   * A picture pasted while Edit PDF is on goes on the page, centred where the pointer last was
   * over the pages (the page on screen otherwise). Pasting into a box or a field keeps its own paste.
   */
  protected onDocumentPaste(event: ClipboardEvent): void {
    if (!this.textEditing() || event.defaultPrevented) return;
    const target = event.target;
    if (target instanceof Element && target.closest(OWNS_PASTE)) return;
    const file = imageFileOf(event.clipboardData);
    if (!file) return;
    event.preventDefault();
    const last = this.lastPagePointer;
    const zoom = (this.engine.zoomPercent() ?? 100) / 100;
    const spot = last?.target.isConnected ? pageSpotOf(last.target, last.x, last.y, zoom) : null;
    void placeImageFile(this.text, file, spot ? { page: spot.page, ...spot.at } : undefined);
  }

  /** A double-click on a line of the PDF starts editing it, with the caret where it was clicked. */
  protected onPagesDoubleClick(event: MouseEvent): void {
    if (event.button > 0) return;
    if (event.target instanceof HTMLElement)
      void this.editLineFromPage(event.target, event.clientX, event.clientY);
  }

  /** Whether a double press on the pages may start editing a line now. */
  private lineEditByDoubleOffered(target: HTMLElement): boolean {
    return (
      this.textToolsVisible() &&
      this.context.editing() &&
      !this.textEditing() &&
      !this.isFullscreen() &&
      !target.closest('dc-pdf-field-view, input, textarea, select, button, [contenteditable]')
    );
  }

  /** Opens the line under a double press for editing; resolves false where there is no line. */
  private async editLineFromPage(target: HTMLElement, x: number, y: number): Promise<boolean> {
    if (!this.lineEditByDoubleOffered(target)) return false;
    const spot = pageSpotOf(target, x, y, (this.engine.zoomPercent() ?? 100) / 100);
    if (!spot) return false;
    const opened = await editLineAt(this.text, spot);
    if (opened) getSelection()?.removeAllRanges();
    return opened;
  }

  protected onContextMenu(event: MouseEvent): void {
    if (!this.features.contextMenu || !this.context.editing()) return;
    const target = menuTargetOf(event.target);
    if (!target) return;
    if (target.closest('input, select, textarea')) return;
    const opened = this.openMenuAt(target, event.clientX, event.clientY);
    if (opened) event.preventDefault();
  }

  private watchLongPress(event: PointerEvent): void {
    if (event.pointerType !== 'touch' || !this.features.contextMenu || !this.context.editing())
      return;
    const target = menuTargetOf(event.target);
    if (!target) return;
    const timer = setTimeout(() => {
      cleanup();
      if (this.context.dragging() === null) this.openMenuAt(target, event.clientX, event.clientY);
    }, LONG_PRESS_MS);
    const cancel = (move: PointerEvent): void => {
      if (Math.hypot(move.clientX - event.clientX, move.clientY - event.clientY) > LONG_PRESS_SLOP)
        cleanup();
    };
    const cleanup = (): void => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', cancel);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
    };
    window.addEventListener('pointermove', cancel);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  }

  private openMenuAt(target: Element, x: number, y: number): boolean {
    const fieldId = target.closest('dc-pdf-field-view')?.getAttribute('data-field-id');
    const field = fieldId ? (this.store.byId().get(fieldId) ?? null) : null;
    const pageElement = target.closest<HTMLElement>('.page');
    const page = field ? field.page : Number(pageElement?.dataset['pageNumber'] ?? 0) - 1;
    if (!field && !pageElement) return false;
    if (page < 0) return false;
    let at: { x: number; y: number } | null = null;
    if (!field && pageElement) {
      const box = pageElement.getBoundingClientRect();
      const zoom = (this.engine.zoomPercent() ?? 100) / 100;
      at = { x: (x - box.left) / zoom, y: (y - box.top) / zoom };
    } else if (
      field &&
      !(this.store.selectedIds().size > 1 && this.store.selectedIds().has(fieldKey(field)))
    ) {
      // Right-clicking a field of a multi-selection keeps the selection, for the selection's menu.
      this.selectField(field);
    }
    const grouped = !!field && this.isGrouped(field);
    this.context.menu.set({ x, y, page, field, at, grouped });
    return true;
  }

  /** The field is one copy of a placement on several pages (they share pageLocationUuId). */
  private isGrouped(field: FieldInterfaceNew): boolean {
    const group = field.pageLocationUuId;
    return (
      !!group &&
      this.store.fields().some(o => o.pageLocationUuId === group && fieldKey(o) !== fieldKey(field))
    );
  }

  /** The right-click menu's actions for the selection, the current page and the document. */
  protected readonly toolbarMenu = computed(() => {
    const pages = this.engine.pagesCount();
    if (!pages || !this.context.editing() || !this.features.contextMenu) return [];
    const field = this.store.selected();
    const page = this.toolbarMenuState(null, { x: 0, y: 0 });
    return toolbarMenuGroups(
      field
        ? contextMenuItems(this.toolbarMenuState(field, null), this.context, this.store, pages, {
            toolbar: true,
          })
        : null,
      contextMenuItems(page, this.context, this.store, pages, { toolbar: true })
    );
  });

  /** A menu opened from the toolbar: on the selected field, or on the current page's middle. */
  private toolbarMenuState(
    field: FieldInterfaceNew | null,
    at: { x: number; y: number } | null
  ): PdfMenuState {
    const box = this.engine.scrollBox();
    return {
      x: box ? box.left + box.width / 2 : 0,
      y: box ? box.top + box.height / 3 : 0,
      page: field ? field.page : this.engine.currentPage(),
      field,
      at,
      grouped: !!field && this.isGrouped(field),
    };
  }

  protected openFeaturePanel(panel: FeaturePanel): void {
    if (panel === FeaturePanel.FormImport) void this.formImport.open();
    else if (panel === FeaturePanel.FormImportFile) this.formImport.pickFile();
    else this.featurePanels.show(panel);
  }

  /** Runs a toolbar menu row exactly as the right-click menu runs the same item. */
  protected runToolbarMenu(entry: PdfToolbarMenuEntry): void {
    const field = entry.group === ToolbarMenuGroup.Field ? (this.store.selected() ?? null) : null;
    if (entry.group === ToolbarMenuGroup.Field && !field) return;
    if (entry.recipient) {
      if (entry.item.chipAction !== 'move') return this.context.pickRecipient(entry.recipient.key);
      if (field) this.context.moveToRecipient(field, entry.recipient.key);
      return;
    }
    // From the toolbar there is no pointer to say which line: editing turns on and the next press picks.
    if (entry.item.action === 'textEdit') return this.text.start();
    const page = this.engine.currentPage();
    const size = this.engine.pageSize(page);
    const at = field
      ? null
      : (this.engine.visibleCentre(page) ??
        (size ? { x: size.width / 2, y: size.height / 2 } : { x: 0, y: 0 }));
    this.runMenuAction(entry.item.action, this.toolbarMenuState(field, at));
  }

  private openMenuForSelection(): void {
    const field = this.store.selected();
    if (!field) {
      const page = this.engine.currentPage();
      const size = this.engine.pageSize(page);
      const at =
        this.engine.visibleCentre(page) ??
        (size ? { x: size.width / 2, y: size.height / 2 } : { x: 0, y: 0 });
      const { x, y } = keyboardMenuAnchor(
        this.containerRef().nativeElement.getBoundingClientRect(),
        'centre'
      );
      this.context.menu.set({ x, y, page, field: null, at, grouped: false });
      return;
    }
    const element = this.containerRef().nativeElement.querySelector<HTMLElement>(
      `dc-pdf-field-view[data-field-id="${CSS.escape(fieldKey(field))}"]`
    );
    const { x, y } = keyboardMenuAnchor(element?.getBoundingClientRect(), 'bottom');
    this.context.menu.set({
      x,
      y,
      page: field.page,
      field,
      at: null,
      grouped: this.isGrouped(field),
    });
  }

  private runMenuAction(action: PdfMenuAction, menu: PdfMenuState): void {
    if (action.startsWith('add:')) return this.addFieldAt(action.slice(4) as FieldType, menu);
    if (action.startsWith('toggle:')) {
      if (menu.field) this.onFieldMenuToggle()?.(menu.field, action.slice(7));
      return;
    }
    if (action.startsWith('align:')) return this.align(action.slice(6) as AlignMode);
    if (action.startsWith('distribute:'))
      return this.distribute(action.slice(11) as DistributeAxis);
    const field = menu.field;
    const id = field ? fieldKey(field) : '';
    switch (action) {
      case 'pageRotateRight':
        return this.pageTool('rotateRight', menu.page);
      case 'pageRotateLeft':
        return this.pageTool('rotateLeft', menu.page);
      case 'pageMoveUp':
        return this.pageTool('moveUp', menu.page);
      case 'pageMoveDown':
        return this.pageTool('moveDown', menu.page);
      case 'pageDuplicate':
        return this.pageTool('duplicate', menu.page);
      case 'pageFlatten':
        return this.pageTool('flatten', menu.page);
      case 'pageDelete':
        return this.pageTool('delete', menu.page);
      case 'pageInsertBlank':
        void this.editPages({ kind: 'blank', after: menu.page });
        return;
      case 'copyFormat':
        if (field && sectionsFor(field.type).format) this.context.painter.set(textStyleOf(field));
        return;
      case 'pasteFormat':
        if (field) this.paintFormat(field);
        return;
      case 'lock':
        return this.toggleLock();
      case 'selectPage':
        this.store.selectMany(
          (this.store.byPage().get(menu.page) ?? [])
            .filter(f => f.type !== FieldType.QrCode)
            .map(fieldKey)
        );
        return;
      case 'selectRecipient': {
        if (!field) return;
        const owner = this.recipientOf(field);
        const colour = this.context.highlightColor(field);
        const same = this.store
          .fields()
          .filter(
            f =>
              f.type !== FieldType.QrCode &&
              (owner
                ? this.recipientOf(f)?.key === owner.key
                : this.context.highlightColor(f) === colour)
          );
        this.store.selectMany(same.map(fieldKey), id);
        return;
      }
      case 'deleteSelection':
        return this.deleteSelection();
      case 'repeatPages':
        if (field) this.context.repeatPanel.set({ id, x: menu.x, y: menu.y });
        return;
      case 'fieldsList':
        this.context.fieldsListOpen.set(true);
        return;
      case 'drawField':
        return this.toggleDrawMode();
      case 'anchorFields':
        this.context.anchorFieldsOpen.set(true);
        return;
      case 'textEdit':
      case 'textAdd':
      case 'textNote':
        void this.textFromMenu(action, menu);
        return;
      case 'sizePosition':
        if (field) this.context.sizePanel.set({ id, x: menu.x, y: menu.y });
        return;
      case 'matchWidth':
      case 'matchHeight':
        if (field) this.matchSize(id, action === 'matchWidth' ? 'width' : 'height');
        return;
      case 'properties':
        if (field) this.context.openProperties(field);
        return;
      case 'delete':
        if (field) this.deleteThroughHost(field);
        return;
      case 'copy':
        this.store.copy(id);
        return;
      case 'paste':
        return this.pasteAt(menu.page, menu.at ?? undefined);
      case 'duplicate':
        if (this.fieldsOwnedByHost()) return this.duplicateThroughHost(field);
        if (field) this.afterAdd(this.store.clone(field, field.page, this.pageSizeOf));
        return;
      case 'duplicateNext':
        if (field)
          this.afterAdd(
            this.store.clone(field, field.page + 1, this.pageSizeOf, {
              x: field.position.x,
              y: field.position.y,
            })
          );
        return;
      case 'movePrevious':
      case 'moveNext': {
        if (!field) return;
        const to = field.page + (action === 'moveNext' ? 1 : -1);
        this.store.moveToPage(id, to, rectOf(field), this.pageSizeOf);
        this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
        this.engine.goToPage(to);
      }
    }
  }

  private afterAdd(copy: FieldInterfaceNew | null): void {
    if (!copy) return;
    this.store.select(fieldKey(copy));
    this.onSelect()(copy);
    this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
    this.engine.goToPage(copy.page);
  }

  /** Right-click text actions: edit the line under the pointer (or add a box there), or add a note there. */
  private async textFromMenu(
    action: 'textEdit' | 'textAdd' | 'textNote',
    menu: PdfMenuState
  ): Promise<void> {
    if (!menu.at) return;
    this.text.start();
    if (action === 'textNote') {
      const note = this.text.addNote('#fef08a');
      this.text.update(note.id, { rect: { ...note.rect, x: menu.at.x, y: menu.at.y } });
      return;
    }
    if (action === 'textEdit') {
      const size = this.engine.pageSize(menu.page) ?? { width: 595, height: 842 };
      const dir = this.context.lang() === 'ar' ? 'rtl' : 'ltr';
      const area = newBox('', menu.page, menu.at, size, dir).rect;
      await editOrAddAt(this.text, { page: menu.page, at: menu.at }, area);
      return;
    }
    this.text.addAt(menu.page, menu.at);
  }

  protected onKeyDown(event: KeyboardEvent): void {
    if (closestOf(event.target, 'input, select, textarea, [contenteditable]')) return;
    if (event.key === 'Escape' && this.context.drawMode() && !this.context.menu()) {
      event.preventDefault();
      this.context.drawMode.set(false);
      this.context.drawType.set(null);
      return;
    }
    if (this.textEditing() && this.editModeKey(event)) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const run = (action: () => void): void => {
      event.preventDefault();
      action();
    };
    if (key === 'escape' && this.isFullscreen()) return run(() => void this.exitFullscreen());
    if (mod && (key === '=' || key === '+')) return run(() => this.zoomIn());
    if (mod && key === '-') return run(() => this.zoomOut());
    if (mod && key === '0') return run(() => this.fullWidth());
    if (mod && key === 'f') return run(() => this.searchOpen.set(true));
    if (this.runGlobalShortcut(event)) return;
    if (this.isApprovalMode() && !mod && key === 'r')
      return run(() => this.rotateCurrentPage(event.shiftKey ? -90 : 90));
    if (this.isApprovalMode() && this.historyVisible() && mod && (key === 'z' || key === 'y')) {
      return run(() => (key === 'y' || event.shiftKey ? this.redo() : this.undo()));
    }
    if (this.isApprovalMode() || this.isViewMode()) {
      if (this.isViewMode()) return;
      if (key === 'n') return run(() => this.goToNextField());
      if (key === 'p') return run(() => this.goToPreviousField());
      return;
    }
    if (this.textEditing() && mod && (key === 'z' || key === 'y')) {
      const redoing = key === 'y' || event.shiftKey;
      if (redoing ? this.text.canRedo() : this.text.canUndo())
        return run(() => (redoing ? this.text.redo() : this.text.undo()));
      if (this.features.undoRedo) return run(() => (redoing ? this.redo() : this.undo()));
      return run(() => undefined);
    }
    if (mod && key === 'h' && this.features.findReplace) return run(() => this.openReplace());
    if (
      this.features.contextMenu &&
      (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
    ) {
      return run(() => this.openMenuForSelection());
    }
    if (mod && key === 'v' && this.features.copyPaste) {
      return run(() => this.pasteAt(this.store.selected()?.page ?? this.engine.currentPage()));
    }
    if (mod && key === 'a' && this.features.multiSelect) return run(() => this.selectAllOnPage());
    if (mod && key === 'z' && this.features.undoRedo) {
      return run(() => (event.shiftKey ? this.redo() : this.undo()));
    }
    if (mod && key === 'y' && this.features.undoRedo) return run(() => this.redo());
    if (key === 'tab') {
      const direction = event.shiftKey ? -1 : 1;
      if (!this.steppedField(direction, false)) return;
      return run(() => this.stepField(direction));
    }
    if (key === 'escape' && this.hasSelectionToClear()) return run(() => this.clearSelection());
    const selected = this.store.selected();
    if (!selected || selected.type === FieldType.QrCode) return;
    if (mod && key === 'c' && this.features.copyPaste) {
      return run(() => void this.store.copy(fieldKey(selected)));
    }
    if (mod && key === 'd' && this.features.copyPaste) return run(() => this.duplicateSelection());
    if ((key === 'delete' || key === 'backspace') && this.features.deleteFields) {
      return run(() => this.deleteSelection());
    }
    const arrows: Record<string, [number, number]> = {
      arrowleft: [-1, 0],
      arrowright: [1, 0],
      arrowup: [0, -1],
      arrowdown: [0, 1],
    };
    const arrow = arrows[key];
    if (arrow) {
      const step = event.shiftKey ? NUDGE_FAST : NUDGE;
      run(() => this.nudgeSelection(arrow[0] * step, arrow[1] * step));
    }
  }

  /** The shortcuts list, go to page and field properties, from anywhere on the screen. */
  private runGlobalShortcut(event: KeyboardEvent): boolean {
    const shortcut = globalShortcut(event, document);
    if (!shortcut) return false;
    let handled = false;
    if (shortcut.startsWith('add:')) {
      handled = this.placeFieldFromKey(shortcut.slice(4) as FieldType);
      if (handled) event.preventDefault();
      return handled;
    }
    if (shortcut === 'help' && this.features.shortcuts) {
      this.context.shortcutsOpen.set(true);
      handled = true;
    } else if (shortcut === 'goToPage' && this.features.goToPage) {
      const input = this.rootRef().nativeElement.querySelector<HTMLInputElement>(
        '.page-input, .approval-toolbar__page-input'
      );
      input?.focus();
      input?.select();
      handled = true;
    } else if (
      shortcut === 'properties' &&
      this.context.editing() &&
      !this.isApprovalMode() &&
      !this.isViewMode()
    ) {
      const selected = this.store.selected();
      if (selected && !selected.immutable) {
        this.context.openProperties(selected);
        handled = true;
      }
    }
    if (handled || (shortcut === 'properties' && this.context.editing())) event.preventDefault();
    return handled;
  }

  /** A field of `type` where the pointer last was over the pages, the page on screen otherwise. */
  private placeFieldFromKey(type: FieldType): boolean {
    const types = this.context.addableTypes();
    if (
      !this.features.addFromMenu ||
      !this.context.editing() ||
      this.isApprovalMode() ||
      this.isViewMode() ||
      this.textEditing()
    ) {
      return false;
    }
    if (types && !types.has(type)) {
      this.notify('PDF_EDITOR_FIELD_TYPE_NOT_ALLOWED');
      return false;
    }
    const last = this.lastPagePointer;
    const zoom = (this.engine.zoomPercent() ?? 100) / 100;
    const spot = last?.target.isConnected ? pageSpotOf(last.target, last.x, last.y, zoom) : null;
    const page = spot?.page ?? this.engine.currentPage();
    const size = this.engine.pageSize(page);
    if (!size) return false;
    const field = suggestedSize(type);
    const at = spot?.at ?? {
      x: (size.width - field.width) / 2,
      y: (size.height - field.height) / 2,
    };
    this.addFieldAt(type, { x: 0, y: 0, page, field: null, at });
    return true;
  }

  private hasSelectionToClear(): boolean {
    return this.context.painter() !== null || this.store.selectedIds().size > 0;
  }

  /** Escape drops the copied text style first, then the field selection. */
  private clearSelection(): void {
    if (this.context.painter()) this.context.painter.set(null);
    else this.store.select(null);
  }

  /**
   * Signing and viewing: Ctrl or Cmd with +, - or 0 zooms the document wherever the focus is on the
   * page, not only inside the pages. Typing in a field or an open dialog keeps the keys.
   */
  private zoomKeyOutsidePages(event: KeyboardEvent): boolean {
    if (!this.isApprovalMode() && !this.isViewMode()) return false;
    if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey) return false;
    const key = event.key;
    if (!['=', '+', '-', '0'].includes(key)) return false;
    if (closestOf(event.target, 'input, select, textarea, [contenteditable]')) return false;
    if (document.querySelector(OPEN_OVERLAY_SELECTOR)) return false;
    event.preventDefault();
    if (key === '-') this.zoomOut();
    else if (key === '0') this.fullWidth();
    else this.zoomIn();
    return true;
  }

  /**
   * Keys pressed outside the pages (the toolbar, the body after a click) still reach them: F2,
   * "?" and the arrows, and Escape clears the selection once no menu, dialog or panel has taken it.
   */
  protected onDocumentKeyDown(event: KeyboardEvent): void {
    if (this.runGlobalShortcut(event)) return;
    if (this.zoomKeyOutsidePages(event)) return;
    if (!this.context.editing() || this.isApprovalMode() || this.isViewMode()) return;
    if (this.isFullscreen()) return;
    if (isEditPdfShortcut(event) && !event.defaultPrevented && this.textToolsVisible()) {
      const target = event.target;
      if (target instanceof Element && target.closest('[role="dialog"], .cdk-overlay-container'))
        return;
      event.preventDefault();
      return this.toggleTextEditing();
    }
    if (searchKeyReachesPages(event, document, this.containerRef().nativeElement)) {
      return this.onKeyDown(event);
    }
    if (this.textEditing()) {
      const target = event.target;
      const onBody = target === document.body || target === document.documentElement;
      const free = !document.querySelector(OPEN_OVERLAY_SELECTOR);
      const typing = target instanceof Element && target.closest(OWNS_PASTE);
      if (free && !typing && isApplyShortcut(event) && !event.defaultPrevented) {
        event.preventDefault();
        void this.text.apply();
        return;
      }
      if (free && !typing && event.key === 'Escape' && this.text.noteColor()) {
        event.preventDefault();
        this.text.cancelNote();
        return;
      }
      if (onBody && free && this.editModeKey(event)) return;
      return this.undoRedoInTextEditing(event);
    }
    if (this.tabOrder.handleKey(event)) return;
    const pages = this.containerRef().nativeElement;
    if (
      keyReachesPages(event, document, pages) ||
      historyKeyReachesPages(event, document, pages) ||
      deleteKeyReachesPages(event, document, pages)
    ) {
      return this.onKeyDown(event);
    }
    if (!this.hasSelectionToClear() || !escapeClearsSelection(event, document)) return;
    event.preventDefault();
    this.clearSelection();
  }

  /** A key while Edit PDF is on and no box has the keyboard; true when it was taken. */
  private editModeKey(event: KeyboardEvent): boolean {
    return handleEditModeKey(event, this.text, {
      helpKey: this.features.shortcuts,
      apply: () => void this.text.apply(),
      focusSelected: () => {
        const id = this.text.selectedId();
        if (!id) return;
        this.containerRef()
          .nativeElement.querySelector<HTMLElement>(`[data-box="${CSS.escape(id)}"]`)
          ?.focus({ preventScroll: true });
      },
    });
  }

  /**
   * Undo and redo while text editing: the text boxes' own steps first; once none is left (a text
   * box that has nothing to undo lets the key through), the document's steps such as Bates numbers.
   */
  private undoRedoInTextEditing(event: KeyboardEvent): void {
    const key = event.key.toLowerCase();
    if (!(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y')) return;
    if (event.defaultPrevented || !this.features.undoRedo) return;
    const redoing = key === 'y' || event.shiftKey;
    event.preventDefault();
    return redoing ? this.redo() : this.undo();
  }

  protected clearGuides(): void {
    this.context.rulerGuides.set(new Map());
  }

  protected pickGridStep(step: number): void {
    if (GRID_STEPS_MM.includes(step as GridStepMm)) this.context.gridStepMm.set(step as GridStepMm);
  }

  /** The control that had the focus before a panel opened, so closing the panel puts it back there. */
  private panelReturn: HTMLElement | null = null;

  private trackPanelReturn(): void {
    this.rootRef().nativeElement.addEventListener('focusin', event => {
      const target = trackedFocus(event.target);
      if (target) this.panelReturn = target;
    });
  }

  /** The focus goes back to what opened the panel, or to the pages, once a panel closes, so keys work again. */
  protected focusPages(): void {
    focusReturnTarget(this.panelReturn, this.containerRef().nativeElement).focus({
      preventScroll: true,
    });
  }

  private nudgeSelection(dx: number, dy: number): void {
    const group = this.store.selectedFields().filter(f => !f.immutable);
    if (group.length === 1) return this.nudge(group[0], dx, dy);
    const edits = [...new Set(group.map(f => f.page))].flatMap(page => {
      const onPage = group.filter(f => f.page === page);
      const ids = new Set(onPage.map(fieldKey));
      const others = (this.store.byPage().get(page) ?? [])
        .filter(f => !ids.has(fieldKey(f)))
        .map(rectOf);
      const delta = nudgeGroupDelta(onPage.map(rectOf), others, dx, dy, this.engine.pageSize(page));
      if (!delta.dx && !delta.dy) return [];
      return onPage.map(f => ({
        id: fieldKey(f),
        change: { position: { x: f.position.x + delta.dx, y: f.position.y + delta.dy } },
      }));
    });
    if (!edits.length) return;
    this.store.patchMany(edits, { merge: true });
    this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
  }

  private selectAllOnPage(): void {
    const page = this.store.selected()?.page ?? this.engine.currentPage();
    const ids = (this.store.byPage().get(page) ?? [])
      .filter(f => f.type !== FieldType.QrCode)
      .map(fieldKey);
    this.store.selectMany(ids);
  }

  private deleteSelection(): void {
    const fields = this.store.selectedFields().filter(f => !f.immutable);
    if (!fields.length) return;
    const many = this.onDeleteManyRequest();
    this.expectHostRemove(fields.map(fieldKey));
    if (fields.length === 1) this.onDeleteRequest()(fields[0], true);
    else if (many) many(fields.map(fieldKey));
    else for (const field of fields) this.onDeleteRequest()(field, true);
  }

  private deleteThroughHost(field: FieldInterfaceNew): void {
    this.expectHostRemove([fieldKey(field)]);
    this.onDeleteRequest()(field, true);
  }

  /**
   * How undo reaches a screen that owns the fields: it puts fields back through the add flow the
   * way remembered layouts are placed, and takes them away through the delete callbacks. Null when
   * the screen gave the editor no way to do both, so its adds and deletes are not steps.
   */
  private hostHistory(): HostHistoryHandlers | null {
    const add = this.onDetectedFieldsAccept();
    const pick = this.onMenuRecipientPick();
    const recipients = this.menuRecipients() ?? [];
    if (!this.fieldsOwnedByHost() || !add || !pick || !recipients.length) return null;
    return {
      restore: fields => void applyLayoutThroughHost(fields, recipients, pick, add),
      remove: ids => {
        const many = this.onDeleteManyRequest();
        if (many) return many([...ids]);
        for (const id of ids) {
          const field = this.store.byId().get(id);
          if (field) this.onDeleteRequest()(field, true);
        }
      },
    };
  }

  private expectHostAdd(): void {
    this.store.expectHostAdd();
  }

  private expectHostRemove(ids: readonly string[]): void {
    this.store.expectHostRemove(ids);
  }

  /** Asks the screen to duplicate the field, after selecting it there as its rules expect. */
  /** Adds one field of `type` where an empty spot's menu opened, through the screen's add flow. */
  private addFieldAt(type: FieldType, menu: PdfMenuState): void {
    const create = this.onDetectedFieldsAccept();
    const page = this.engine.pageSize(menu.page);
    if (!create || !menu.at || !page) return;
    const drawn = menu.size
      ? {
          width: Math.min(Math.max(menu.size.width, DRAW_MIN_PT), page.width),
          height: Math.min(Math.max(menu.size.height, DRAW_MIN_PT), page.height),
        }
      : suggestedSize(type);
    const side = Math.min(drawn.width, drawn.height);
    const size = SQUARE_TYPES.has(type) ? { width: side, height: side } : drawn;
    const x = Math.max(0, Math.min(menu.at.x, page.width - size.width));
    const y = Math.max(0, Math.min(menu.at.y, page.height - size.height));
    this.expectHostAdd();
    const pages = this.drawnPages();
    void Promise.resolve(
      create([
        { page: menu.page, type, x, y, width: size.width, height: size.height, label: '', pages },
      ])
    ).then(result => {
      const refusal = fieldRefusalKey(result, type);
      if (refusal) this.notify(refusal);
    });
  }

  /** Adds the fields the phrase dialog placed, for its recipient, through the same flow as detected fields. */
  protected async addAnchored(placement: AnchorFieldsPlacement): Promise<void> {
    const pick = this.onMenuRecipientPick();
    const current = (this.menuRecipients() ?? []).find(r => r.current)?.key;
    const switchTo = placement.recipientKey && placement.recipientKey !== current;
    if (switchTo && pick) {
      pick(placement.recipientKey!);
      await new Promise(resolve => setTimeout(resolve));
    }
    const placed = this.store.fields().map(field => ({ ...rectOf(field), page: field.page }));
    const fresh = withinFieldRules(
      freshDetections(placement.fields, placed),
      this.suggestionAllowed()
    );
    try {
      await this.addSuggestions(fresh);
    } finally {
      if (switchTo && pick && current) pick(current);
    }
  }

  /** Copies the field to the same spot on each page, through the screen when it owns the fields. */
  private async repeatOnPages(id: string, pages: readonly number[]): Promise<void> {
    const field = this.store.byId().get(id);
    if (!field || field.immutable || !pages.length) return;
    await this.engine.ensurePageSizes(pages);
    if (this.fieldsOwnedByHost()) {
      const repeat = this.onRepeatOnPages();
      if (!repeat) return;
      this.onSelect()(field);
      repeat(field, pages);
      return;
    }
    const at = { x: field.position.x, y: field.position.y };
    const targets = pages.filter(page => page !== field.page && !!this.engine.pageSize(page));
    this.store.cloneAll(
      targets.map(page => ({ source: field, page, at })),
      this.pageSizeOf
    );
    this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
  }

  protected readonly pageEditing = signal(false);
  /** Text editing is on, where the screen allows editing the PDF and fields are being placed. */
  /** Height of the text ribbon, so the pages start below it. */
  protected readonly textBarHeight = signal(0);
  /** Height of the ribbon's bottom sheet on phones, so the pages scroll clear of it. */
  protected readonly textSheetHeight = signal(0);
  protected readonly textEditing = computed(
    () => this.text.active() && this.context.editing() && this.textToolsVisible()
  );
  protected readonly textToolsVisible = computed(
    () => this.features.editText && this.pageEditsOffered()
  );
  /** Page edits the screen supports, while fields are being placed, where the switch allows them. */
  private readonly pageEditsOffered = computed(
    () => !!this.onPageEdit() && this.showHistory() && !this.isApprovalMode() && !this.isViewMode()
  );
  protected readonly pageToolsVisible = computed(
    () => this.pageEditsOffered() && this.features.pageTools
  );
  private readonly translate = inject(TranslateService);

  /**
   * Turns, moves or deletes a page, or adds a signatures page, through the screen. The fields follow
   * their page; a page is deleted, with its fields, only after a confirmation; a signatures page can get
   * a signature and a date for every recipient, added the screen's way. A turn, a move, a duplicate
   * or a blank page is one undo step in the screen's history, taken back by the opposite page edit.
   */
  private async editPages(edit: PageEdit, confirmed = false, asUndoStep = true): Promise<boolean> {
    if (edit.kind === 'rotate' && this.turnsPagesOnScreen()) return this.rotatePagesView(edit);
    const history = this.externalHistory();
    const inverse = asUndoStep ? inversePageEdit(edit) : null;
    if (inverse && history?.recordDocumentStep) {
      return history.recordDocumentStep(() => this.editPages(edit, confirmed, false), {
        undo: () => this.editPages(inverse, true, false),
        redo: () => this.editPages(edit, true, false),
      });
    }
    if (asUndoStep && !inverse) {
      const recorded = await this.recordCleanup(edit, confirmed);
      if (recorded !== null) return recorded;
    }
    const screen = this.onPageEdit();
    const count = this.engine.pagesCount();
    if (!screen || this.pageEditing() || !pageEditAllowed(edit, count)) return false;
    if (edit.kind === 'removeBlank' && this.store.fields().some(f => edit.pages.includes(f.page)))
      return false;
    const onPage = fieldsLeavingWith(edit, this.store.fields());
    const recipients = (this.menuRecipients() ?? []).filter(r => r.movable !== false);
    if (edit.kind === 'delete' && !confirmed) {
      this.context.pagePanel.set({ mode: 'delete', page: edit.page, fields: onPage.length });
      return false;
    }
    if (edit.kind === 'signatures' && !confirmed) {
      const fillable =
        this.onDetectedFieldsAccept() && this.onMenuRecipientPick() ? recipients.length : 0;
      this.context.pagePanel.set({ mode: 'signatures', recipients: fillable, at: edit.at });
      return false;
    }
    const saveDecision =
      edit.kind === 'replace'
        ? SaveDecision.Proceed
        : await this.signatures.confirmSave({ incrementalPossible: keepsSignatures(edit) });
    if (saveDecision === SaveDecision.Cancel) return false;
    const sizes = new Map<number, PdfSize | null>();
    for (let page = 0; page < count; page++) sizes.set(page, this.engine.pageSize(page));
    // No full-screen loader for page changes: the page area shows a skeleton while the PDF is rewritten.
    this.pageEditing.set(true);
    try {
      let image: Uint8Array | undefined;
      let plan: SignaturePagePlan | null = null;
      let drawnTexts: readonly DrawnText[] = [];
      if (edit.kind === 'signatures') {
        const t = (key: string): string => this.translate.instant(key);
        const template = templateById(edit.layout);
        const drawn = template
          ? await drawTemplatePage(
              template,
              sizes.get(count - 1) ?? { width: 595, height: 842 },
              recipients.map(r => r.name),
              this.context.lang() === 'ar' ? 'ar' : 'en',
              {
                signature: t('SIGNATURE'),
                date: t('SIGN_DATE'),
                name: t('PDF_EDITOR_SIGN_PAGE_NAME'),
                role: t('PDF_EDITOR_SIGN_ROLE'),
                witness: t('PDF_EDITOR_SIGN_WITNESS'),
                seal: t('PDF_EDITOR_SIGN_SEAL'),
                reference: t('PDF_EDITOR_SIGN_REFERENCE'),
              }
            )
          : await drawSignaturePage(
              edit.layout as SignatureLayout,
              sizes.get(count - 1) ?? { width: 595, height: 842 },
              recipients.map(r => r.name),
              {
                title: t('PDF_EDITOR_SIGN_PAGE_HEADING'),
                signature: t('SIGNATURE'),
                date: t('SIGN_DATE'),
                name: t('PDF_EDITOR_SIGN_PAGE_NAME'),
                dir: this.context.lang() === 'ar' ? 'rtl' : 'ltr',
              }
            );
        image = drawn.png;
        plan = drawn.plan;
        drawnTexts = 'texts' in drawn ? (drawn.texts as readonly DrawnText[]) : [];
      }
      const deleted = new Set(onPage.map(fieldKey));
      const shownBefore = this.mainDocument;
      const before = this.features.versionHistory
        ? await this.engine
            .shownDocument()
            ?.getData()
            .catch(() => null)
        : null;
      this.keepZoom = true;
      const changed = await screen(edit, {
        deletedIds: [...deleted],
        image,
        breakSignatures: saveDecision === SaveDecision.Proceed,
        remap: () => {
          const moves = this.store
            .fields()
            .filter(f => !deleted.has(fieldKey(f)))
            .flatMap(f => {
              const to = remapField(
                { page: f.page, ...rectOf(f) },
                edit,
                page => sizes.get(page) ?? null
              );
              if (
                !to ||
                (to.page === f.page &&
                  to.x === f.position.x &&
                  to.y === f.position.y &&
                  to.width === undefined)
              )
                return [];
              const size =
                to.width !== undefined && to.height !== undefined
                  ? { size: { ...f.size, width: to.width, height: to.height } }
                  : {};
              return [
                {
                  id: fieldKey(f),
                  change: { page: to.page, position: { x: to.x, y: to.y }, ...size },
                },
              ];
            });
          if (deleted.size) this.store.remove([...deleted]);
          if (moves.length) this.store.patchMany(moves);
          this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
        },
      });
      if (!changed) {
        this.keepZoom = false;
        return false;
      }
      await this.waitFor(() => this.mainDocument !== shownBefore && !this.isLoading());
      this.keepZoom = false;
      void this.engine.shownPdfBytes()?.then(bytes => this.intake.refresh(bytes));
      // Guides and drawn texts are kept per page, so they no longer match once pages move or go.
      this.context.rulerGuides.set(new Map());
      if (edit.kind !== 'overlay') this.text.clearDrawnLines();
      this.thumbnails.forgetKept();
      this.showEditedDocumentInRail();
      const target = pageAfterEdit(edit, this.engine.pagesCount());
      if (target !== null) this.engine.goToPage(target);
      if (edit.kind === 'signatures' && plan) {
        if (drawnTexts.length) {
          const lang = this.context.lang() === 'ar' ? 'rtl' : 'ltr';
          this.text.registerDrawnLines(
            edit.at ?? count,
            drawnTexts.map(t => ({
              ...t.rect,
              text: t.text,
              size: t.size,
              family: t.serif ? 'serif' : 'sans-serif',
              dir: lang,
            }))
          );
        }
        await this.fillSignaturesPage(edit.at ?? count, plan, edit.addFields ? recipients : []);
      }
      if (before) {
        this.history.add(PdfEditorComponent.versionLabel(edit), before, count);
        this.context.versions.set(this.history.versions);
      }
      if (edit.kind === 'replace') this.notify(edit.label);
      const announcement = pageEditAnnouncement(edit, count);
      if (announcement) this.notifyText(this.translate.instant(announcement.key, announcement.params));
      return true;
    } catch (error) {
      throw error;
    } finally {
      this.pageEditing.set(false);
    }
  }

  /**
   * Several page edits as one undo step when every one can be taken back by another page edit;
   * otherwise each is made on its own, as a single edit would be.
   */
  private async editPagesBatch(edits: readonly PageEdit[]): Promise<boolean> {
    const history = this.externalHistory();
    const inverses = edits.map(edit => inversePageEdit(edit));
    const run = async (list: readonly PageEdit[]): Promise<boolean> => {
      for (const edit of list) if (!(await this.editPages(edit, true, false))) return false;
      return true;
    };
    if (history?.recordDocumentStep && inverses.every(inverse => inverse)) {
      const undo = inverses.reverse() as PageEdit[];
      return history.recordDocumentStep(() => run(edits), {
        undo: () => run(undo),
        redo: () => run(edits),
      });
    }
    for (const edit of edits) if (!(await this.editPages(edit, true))) return false;
    return true;
  }

  /** Makes a page cleanup edit as one undo step that puts the document and its fields back. */
  private recordCleanup(edit: PageEdit, confirmed: boolean): Promise<boolean | null> {
    return recordCleanupStep(edit, confirmed, {
      history: this.externalHistory(),
      readDocument: async () =>
        (await this.engine
          .shownDocument()
          ?.getData()
          .catch(() => null)) ?? null,
      fields: () => this.store.fields().map(f => ({ id: fieldKey(f), page: f.page, ...rectOf(f) })),
      restoreDocument: bytes =>
        this.editPages(
          { kind: 'replace', bytes, label: 'PDF_EDITOR_VERSIONS_RESTORED' },
          true,
          false
        ),
      fullFields: () => this.store.fields(),
      putBack: fields => {
        const present = new Set(this.store.fields().map(fieldKey));
        const missing = fields.filter(f => !present.has(fieldKey(f)));
        if (missing.length) this.store.replace(missing, page => this.engine.pageSize(page), false);
      },
      restoreFields: items => {
        this.store.patchMany(
          items.map(item => ({
            id: item.id,
            change: {
              page: item.page,
              position: { x: item.x, y: item.y },
              size: { width: item.width, height: item.height },
            },
          }))
        );
        this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
      },
      run: ok => this.editPages(edit, ok, false),
    });
  }

  /** Shows the new signatures page and gives each recipient a signature and a date in their block. */
  private async fillSignaturesPage(
    page: number,
    plan: SignaturePagePlan,
    recipients: readonly PdfMenuRecipient[]
  ): Promise<void> {
    const loaded = await this.waitFor(() => this.engine.pagesCount() > page);
    if (loaded) this.engine.goToPage(page);
    const add = this.onDetectedFieldsAccept();
    const pick = this.onMenuRecipientPick();
    if (!loaded || !add || !pick || !recipients.length) return;
    const current = (this.menuRecipients() ?? []).find(r => r.current)?.key;
    this.expectHostAdd();
    for (const [i, recipient] of recipients.entries()) {
      const block = plan.blocks[i];
      if (!block) break;
      pick(recipient.key);
      await new Promise(resolve => setTimeout(resolve));
      await add([
        { page, type: FieldType.Signature, ...block.signature, label: '' },
        { page, type: FieldType.SignDate, ...block.date, label: '' },
      ]);
    }
    if (current) pick(current);
  }

  private async waitFor(ready: () => boolean, timeout = 8000): Promise<boolean> {
    const start = Date.now();
    while (!ready()) {
      if (Date.now() - start > timeout) return false;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return true;
  }

  /**
   * The + between pages: a blank page (opened for writing when text editing is offered), the
   * signatures page gallery for that spot, or the pages the person chooses from a PDF file.
   */
  private async insertAfter(
    after: number,
    what: 'blank' | 'signatures' | 'pdf',
    file?: File
  ): Promise<void> {
    if (!this.features.insertPages || !this.pageEditsOffered()) return;
    const at = after + 1;
    if (what === 'signatures') {
      void this.editPages({ kind: 'signatures', layout: 'general.band', addFields: true, at });
      return;
    }
    if (what === 'blank') {
      if (!(await this.editPages({ kind: 'blank', after }, true))) return;
      if (this.textToolsVisible()) {
        this.text.start();
        const size = this.engine.pageSize(at) ?? { width: 595, height: 842 };
        this.text.addAt(at, { x: 72, y: 72 }, size.width - 144);
      }
      return;
    }
    if (file) await this.insertPdf.choose(file, at);
  }

  /**
   * Edit PDF on and off. Leaving with changes not applied asks first, through the text ribbon's own
   * Discard question (its close button), so nothing typed is dropped by one press.
   */
  protected toggleTextEditing(): void {
    toggleEditPdf(this.text, () =>
      this.rootRef()
        .nativeElement.querySelector<HTMLElement>('[data-testid="pdf-text-close"]')
        ?.click()
    );
  }

  /** Page tools of the toolbar, on the page being looked at. */
  protected readonly sharedDocument = effect(onCleanup => {
    this.engine.documentRevision();
    this.engine.pagesCount();
    const shown = this.engine.shownDocument();
    untracked(() => this.pdfViewerService.shownDocument.set(shown));
    onCleanup(() => {
      if (this.pdfViewerService.shownDocument() === shown) {
        this.pdfViewerService.shownDocument.set(null);
      }
    });
  });

  protected readonly tourSteps = PDF_EDITOR_TOUR_STEPS;
  protected readonly tourOpen = signal(false);
  /** The tour also explains the screen around the editor (its field and recipient panels). */
  protected readonly tourRoot = document.documentElement;

  protected startTour(): void {
    this.tourOpen.set(true);
  }

  protected endTour(): void {
    this.tourOpen.set(false);
  }

  /** A page thumbnail's menu: that page's tools, for the pages of the open file only. */
  protected onThumbnailMenu(event: { index: number; docIndex?: number; x: number; y: number }): void {
    if (!this.features.contextMenu || !this.context.editing() || event.docIndex !== undefined) return;
    this.context.menu.set({
      x: event.x,
      y: event.y,
      page: event.index,
      field: null,
      at: null,
      pageTools: true,
    });
  }

  protected pageTool(tool: PdfPageTool, page = this.engine.currentPage()): void {
    if (tool === 'tour') return this.startTour();
    if (tool === 'editText') return this.toggleTextEditing();
    if (tool === 'rotatePages') return this.context.rotatePanel.set(true);
    if (tool === 'pageGrid') return this.context.pageGridOpen.set(true);
    if (tool === 'checkText') {
      if (!this.features.textCheck) return;
      this.text.start();
      void this.text.runCheck();
      return;
    }
    if (tool === 'watermark' || tool === 'pageNumbers' || tool === 'headerFooter') {
      return this.pageStamps.open(STAMP_TOOL_TABS[tool]);
    }
    if (
      tool === 'extract' ||
      tool === 'compare' ||
      tool === 'versions' ||
      tool === 'bookmarks' ||
      tool === 'comments'
    ) {
      this.context.toolsPanel.set(tool);
      return;
    }
    if (tool === 'flatten') {
      this.context.pagePanel.set({ mode: 'flatten', page });
      return;
    }
    if (tool === 'optimize') {
      void this.optimize();
      return;
    }
    if (tool === 'fillable') return this.fillable.open();
    if (tool === 'properties') return this.featurePanels.show(FeaturePanel.DocumentProperties);
    if (tool === 'bates') return this.featurePanels.show(FeaturePanel.Bates);
    if (tool === 'ocr') return this.featurePanels.show(FeaturePanel.Ocr);
    if (tool === 'measure') return this.featurePanels.show(FeaturePanel.Measure);
    if (tool === 'mergePdfs') return this.featurePanels.show(FeaturePanel.MergePdf);
    if (isCleanupTool(tool)) return this.featurePanels.show(CLEANUP_PANELS[tool]);
    if (isImageTool(tool)) return this.featurePanels.show(IMAGE_TOOL_PANELS[tool]);
    const edits: Record<
      Exclude<
        PdfPageTool,
        | 'editText'
        | 'rotatePages'
        | 'pageGrid'
        | 'checkText'
        | 'watermark'
        | 'pageNumbers'
        | 'headerFooter'
        | 'extract'
        | 'compare'
        | 'versions'
        | 'bookmarks'
        | 'comments'
        | 'flatten'
        | 'optimize'
        | 'fillable'
        | 'properties'
        | 'bates'
        | 'measure'
        | 'removeBlank'
        | 'crop'
        | 'resize'
        | 'imagesToPdf'
        | 'pdfToImages'
        | 'extractImages'
        | 'splitRanges'
        | 'mergePdfs'
        | 'ocr'
        | 'tour'
      >,
      PageEdit
    > = {
      rotateRight: { kind: 'rotate', page, degrees: 90 },
      rotateLeft: { kind: 'rotate', page, degrees: -90 },
      moveFirst: { kind: 'move', page, to: 0 },
      moveUp: { kind: 'move', page, to: page - 1 },
      moveLast: { kind: 'move', page, to: this.engine.pagesCount() - 1 },
      moveDown: { kind: 'move', page, to: page + 1 },
      delete: { kind: 'delete', page },
      duplicate: { kind: 'duplicate', page },
      signatures: { kind: 'signatures', layout: 'cards', addFields: true },
    };
    void this.editPages(edits[tool]);
  }

  /** Saves the PDF smaller when it can be; always ends with a notice saying what happened. */
  private async optimize(): Promise<void> {
    const show = (notice: OptimizeNotice, ms?: number): void =>
      this.notifyText(this.translate.instant(notice.key, notice.params), ms);
    const doc = this.engine.shownDocument();
    const before = await doc?.getData().catch(() => null);
    if (!before) return show(optimizeNotice(0, undefined, size => this.sizeText(size)));
    this.notifyText(
      this.translate.instant('PDF_EDITOR_OPTIMIZING', { size: this.sizeText(before.length) }),
      120000
    );
    const smaller = await optimizePdf(before).catch(() => undefined);
    const notice = optimizeNotice(before.length, smaller ? smaller.length : smaller, size =>
      this.sizeText(size)
    );
    if (!smaller || notice.key !== 'PDF_EDITOR_OPTIMIZE_RESULT') return show(notice);
    const applied = await this.editPages(
      { kind: 'replace', bytes: smaller, label: 'PDF_EDITOR_OPTIMIZE_DONE' },
      true
    );
    show(applied ? notice : { key: 'PDF_EDITOR_OPTIMIZE_FAILED' }, 8000);
  }

  private sizeText(bytes: number): string {
    return byteSizeText(bytes, (key, params) => this.translate.instant(key, params));
  }

  /** The screen's recipient a field belongs to: by its filledBy when the screen lists them, else by colour. */
  private recipientOf(field: FieldInterfaceNew): PdfMenuRecipient | null {
    const recipients = this.menuRecipients() ?? [];
    const by = String(field.filledBy ?? '')
      .trim()
      .toLowerCase();
    const byId = by
      ? recipients.find(r => r.filledBy?.some(id => String(id).trim().toLowerCase() === by))
      : undefined;
    if (byId) return byId;
    const colour = this.context.highlightColor(field)?.trim().toLowerCase();
    return (
      recipients.find(r => !r.filledBy?.length && r.color.trim().toLowerCase() === colour) ?? null
    );
  }

  /** The recipients a field can go to: every movable one but its own. */
  private moveTargets(field: FieldInterfaceNew): readonly PdfMenuRecipient[] | null {
    if (!this.features.moveToRecipient || field.immutable) return null;
    const recipients = this.menuRecipients() ?? [];
    const owner = this.recipientOf(field);
    if (!owner) return null;
    const targets = moveTargetsFor(recipients, owner, field.type);
    return targets.length ? targets : null;
  }

  private pendingPaste: {
    page: number;
    spot: PdfRect;
    type: FieldType;
    sourcePage: number;
    known: ReadonlySet<string>;
  } | null = null;
  private pendingPasteTimer: ReturnType<typeof setTimeout> | undefined;

  private duplicateThroughHost(
    field: FieldInterfaceNew | null | undefined,
    target?: { page: number; spot: PdfRect }
  ): void {
    const duplicate = this.onDuplicateRequest();
    if (!field || !duplicate || field.immutable) return;
    const current = this.store.byId().get(fieldKey(field)) ?? field;
    this.onSelect()(current);
    this.expectHostAdd();
    if (target) {
      this.pendingPaste = {
        ...target,
        type: current.type,
        sourcePage: current.page,
        known: new Set(this.store.fields().map(fieldKey)),
      };
      clearTimeout(this.pendingPasteTimer);
      this.pendingPasteTimer = setTimeout(() => (this.pendingPaste = null), PENDING_PASTE_MS);
    }
    duplicate(current);
  }

  /** Pastes the clipboard on a page at a spot; refused with the error cue when the page has no room. */
  private pasteAt(page: number, at?: { x: number; y: number }): void {
    const source = this.store.clipboard();
    if (!source) return;
    if (!this.fieldsOwnedByHost()) {
      const copy = this.store.paste(page, this.pageSizeOf, at, true);
      if (copy) this.afterAdd(copy);
      else this.context.insertError.set('PDF_EDITOR_PASTE_NO_SPACE');
      return;
    }
    const spot = this.store.freeSpotFor(source, page, this.pageSizeOf, at);
    if (!spot) {
      this.context.insertError.set('PDF_EDITOR_PASTE_NO_SPACE');
      return;
    }
    this.duplicateThroughHost(source, { page, spot });
  }

  /** The screen added the copy beside the original; this puts it on the page and at the spot that was asked for. */
  private placePastedCopy(): void {
    const pending = this.pendingPaste;
    if (!pending) return;
    const added = this.store.fields().filter(f => !pending.known.has(fieldKey(f)) && f.type === pending.type);
    const copy = added.find(f => f.page === pending.sourcePage) ?? added[0];
    if (!copy) return;
    this.pendingPaste = null;
    clearTimeout(this.pendingPasteTimer);
    this.store.moveToPage(fieldKey(copy), pending.page, pending.spot, this.pageSizeOf);
    this.engine.goToPage(pending.page);
  }

  private duplicateSelection(): void {
    if (this.fieldsOwnedByHost()) return this.duplicateThroughHost(this.store.selected());
    const fields = this.store.selectedFields().filter(f => !f.immutable);
    const copies = this.store.cloneAll(
      fields.map(source => ({ source, page: source.page })),
      this.pageSizeOf
    );
    if (!copies.length) return;
    this.store.selectMany(copies.map(fieldKey));
    this.onSelect()(copies[0]);
    this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
  }

  /** Lines the selected fields up; fields on different pages are aligned page by page. */
  align(mode: AlignMode): void {
    const fields = this.store.selectedFields().filter(f => !f.immutable);
    const moves = alignFields(
      fields.map(f => ({ id: fieldKey(f), page: f.page, rect: rectOf(f) })),
      mode
    );
    this.applyMoves(moves, stackAxisFor(mode));
  }

  protected readonly detecting = signal(false);

  /** Reads the document text and suggests fields next to labels such as "Signature:". */
  async detectFields(): Promise<void> {
    if (this.detecting() || !this.onDetectedFieldsAccept() || !this.features.detectFields) return;
    if (this.context.suggestionsHidden() && this.context.suggestions().length) {
      this.context.suggestionsHidden.set(false);
      return;
    }
    this.context.suggestionsHidden.set(false);
    this.detecting.set(true);
    try {
      const found: DetectedField[] = [];
      for (let page = 0; page < this.engine.pagesCount(); page++) {
        const size = this.engine.pageSize(page);
        if (!size) continue;
        found.push(...detectOnPage(await this.engine.pageText(page), page, size));
      }
      const placed = this.store.fields().map(field => ({ ...rectOf(field), page: field.page }));
      const fresh = uncertainFirst(
        withinFieldRules(freshDetections(found, placed), this.suggestionAllowed())
      );
      this.context.suggestions.set(fresh);
      this.context.suggestionCursor.set(-1);
      this.detectedCount.set(fresh.length);
      if (fresh.length) this.engine.goToPage(fresh[0].page);
    } finally {
      this.detecting.set(false);
    }
  }

  /** How many suggestions the last detection found, for the bar when it found none. */
  protected readonly detectedCount = signal<number | null>(null);

  private acceptSuggestions(found: readonly DetectedField[]): void {
    void this.addSuggestions(found);
  }

  /**
   * Each detected field goes through the screen's full add flow, so a few hundred at once would
   * freeze the page. "Add all" takes one batch; the rest stay listed to add now or later.
   */
  protected acceptAllSuggestions(): void {
    void this.addSuggestions(this.context.suggestions().slice(0, DETECT_BATCH));
  }

  private async addSuggestions(found: readonly DetectedField[]): Promise<void> {
    const create = this.onDetectedFieldsAccept();
    if (!create || !found.length || this.context.suggestionProgress()) return;
    this.expectHostAdd();
    this.context.suggestionProgress.set({ done: 0, total: found.length });
    this.context.suggestionResult.set(null);
    let added = 0;
    let removed = 0;
    const refused = new Set<string>();
    const isRefused = (item: DetectedField): boolean =>
      refused.has(item.type) ||
      (ONE_PER_PAGE.has(item.type) && refused.has(item.type + '@' + item.page));
    try {
      for (let i = 0; i < found.length; i += DETECT_CHUNK) {
        const chunk = found.slice(i, i + DETECT_CHUNK).filter(item => !isRefused(item));
        const result = chunk.length ? await create(chunk) : undefined;
        added += result ? result.added : chunk.length;
        result?.refusedTypes.forEach(type => refused.add(type));
        result?.refusedOnPage?.forEach(({ type, page }) => refused.add(type + '@' + page));
        const taken = new Set(chunk);
        const before = this.context.suggestions().length;
        // Suggestions the rules refused would only be refused again, so they leave the list now.
        this.context.suggestions.set(
          this.context.suggestions().filter(item => !taken.has(item) && !isRefused(item))
        );
        removed += before - this.context.suggestions().length - chunk.length;
        this.context.suggestionProgress.set({
          done: Math.min(i + DETECT_CHUNK, found.length),
          total: found.length,
        });
        await new Promise(resolve => setTimeout(resolve));
      }
    } finally {
      this.context.suggestionProgress.set(null);
      this.context.suggestionResult.set({ added, removed: Math.max(0, removed) });
      this.keepReviewing();
    }
  }

  /** While reviewing one by one, the next suggestion takes the place of the one just handled. */
  private keepReviewing(): void {
    const list = this.context.suggestions();
    const at = this.context.suggestionCursor();
    if (at < 0) return;
    if (!list.length) return this.context.suggestionCursor.set(-1);
    const next = Math.min(at, list.length - 1);
    this.context.suggestionCursor.set(next);
    const found = list[next];
    this.engine.goToPage(found.page);
    requestAnimationFrame(() => this.engine.revealRect(found.page, found));
  }

  protected dismissSuggestions(): void {
    this.context.suggestionsHidden.set(false);
    this.context.suggestionResult.set(null);
    this.context.suggestions.set([]);
    this.context.suggestionCursor.set(-1);
    this.detectedCount.set(null);
  }

  /**
   * Moves fields as one undo step. No field lands on another, moved or not: with `stack` the
   * moved fields step past each other along that axis, and anything still blocked goes to the
   * nearest free spot, as a dropped field does.
   */
  private applyMoves(moves: Map<string, { x: number; y: number }>, stack?: 'x' | 'y'): void {
    if (!moves.size) return;
    const byId = this.store.byId();
    const targets = [...moves].map(([id, position]) => {
      const field = byId.get(id)!;
      return { id, page: field.page, rect: { ...rectOf(field), ...position } };
    });
    const settled = settleMoves(
      targets,
      page =>
        (this.store.byPage().get(page) ?? [])
          .filter(other => !moves.has(fieldKey(other)))
          .map(rectOf),
      page => this.engine.pageSize(page),
      stack
    );
    const edits = [...settled].map(([id, position]) => ({ id, change: { position } }));
    this.store.patchMany(edits);
    this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
  }

  /**
   * Why a typed box cannot be applied: below the minimum, off the page, or on another field. A
   * translation key, or the minimum message already translated with the field's minimum size.
   */
  private checkGeometry(id: string, box: PdfRect): string | null {
    const field = this.store.byId().get(id);
    if (!field) return null;
    const { minW, minH } = resizeMinimums(field);
    if (box.width < minW - 0.01 || box.height < minH - 0.01) {
      const size = (value: number): number => Math.round(value * 10) / 10;
      return this.translate.instant('PDF_EDITOR_SIZE_ERR_MIN_SIZE', {
        width: size(minW),
        height: size(minH),
      });
    }
    const page = this.engine.pageSize(field.page);
    if (
      page &&
      (box.x < 0 || box.y < 0 || box.x + box.width > page.width || box.y + box.height > page.height)
    ) {
      return 'PDF_EDITOR_SIZE_ERR_PAGE';
    }
    return null;
  }

  /**
   * Applies a typed box as one undo step, the way a drag and a corner resize save. A box on top
   * of another field moves to the nearest free spot, as a dropped field does.
   */
  private applyGeometry(id: string, box: PdfRect): void {
    if (this.checkGeometry(id, box)) return;
    const field = this.store.byId().get(id);
    const others = (field ? (this.store.byPage().get(field.page) ?? []) : [])
      .filter(f => fieldKey(f) !== id)
      .map(rectOf);
    const spot = field ? findFreeSpot(box, others, this.engine.pageSize(field.page)) : box;
    this.store.patch(id, {
      position: { x: spot.x, y: spot.y },
      size: { width: box.width, height: box.height },
      sizeUserResized: true,
    });
    this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
  }

  /**
   * Gives the selection the width or height of the field the menu opened on. A field that grows
   * into a neighbour moves to the nearest free spot, as a dropped field does.
   */
  private matchSize(refId: string, dimension: 'width' | 'height'): void {
    const fields = this.store.selectedFields().filter(f => !f.immutable);
    const ref = this.store.byId().get(refId);
    if (!ref) return;
    const items = [ref, ...fields.filter(f => fieldKey(f) !== refId && f.page === ref.page)].map(
      f => ({
        id: fieldKey(f),
        page: f.page,
        rect: rectOf(f),
      })
    );
    const byId = this.store.byId();
    const sizes = matchSizes(items, refId, dimension, id => {
      const { minW, minH } = resizeMinimums(byId.get(id)!);
      return { width: minW, height: minH };
    });
    if (!sizes.size) return;
    const targets = items
      .filter(item => sizes.has(item.id))
      .map(item => ({ ...item, rect: { ...item.rect, ...sizes.get(item.id)! } }));
    const settled = settleMoves(
      targets,
      page =>
        (this.store.byPage().get(page) ?? [])
          .filter(other => !sizes.has(fieldKey(other)))
          .map(rectOf),
      page => this.engine.pageSize(page)
    );
    this.store.patchMany(
      targets.map(t => ({
        id: t.id,
        change: { size: sizes.get(t.id)!, sizeUserResized: true, position: settled.get(t.id)! },
      }))
    );
    this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
  }

  /** Spreads the selected fields so the gaps between them are equal. */
  distribute(axis: DistributeAxis): void {
    const fields = this.store.selectedFields().filter(f => !f.immutable);
    const moves = distributeFields(
      fields.map(f => ({ id: fieldKey(f), page: f.page, rect: rectOf(f) })),
      axis
    );
    this.applyMoves(moves, distributeAxisFor(axis));
  }

  /** Locks the selection, or unlocks it when every selected field is already locked. */
  toggleLock(): void {
    const fields = this.store.selectedFields().filter(f => this.context.canToggleLock(f));
    if (!fields.length) return;
    this.lockFields(fields.map(fieldKey), lockTarget(fields.map(f => !!f.immutable)));
  }

  private lockFields(ids: readonly string[], lock: boolean): void {
    const history = this.externalHistory();
    if (!this.fieldsOwnedByHost() || !history?.recordDocumentStep) {
      this.setLocked(ids, lock);
      return;
    }
    // The screen's history only snapshots its own form, so the lock is recorded as its own step.
    const set = async (locked: boolean): Promise<boolean> => {
      this.setLocked(ids, locked);
      return true;
    };
    void history.recordDocumentStep(() => set(lock), {
      undo: () => set(!lock),
      redo: () => set(lock),
    });
  }

  private readonly panelHandler: FieldPanelHandler = {
    box: id => {
      const field = this.store.byId().get(id);
      return field ? rectOf(field) : null;
    },
    geometryError: (id, box) => this.checkGeometry(id, box),
    applyGeometry: (id, box) => this.applyGeometry(id, box),
    isLocked: id => !!this.store.byId().get(id)?.immutable,
    canToggleLock: id => {
      const field = this.store.byId().get(id);
      return !!field && this.context.canToggleLock(field);
    },
    setLocked: (id, locked) => {
      const field = this.store.byId().get(id);
      if (field && this.context.canToggleLock(field) && !!field.immutable !== locked)
        this.lockFields([id], locked);
    },
    setSignerRights: (id, rights) => {
      const field = this.store.byId().get(id);
      if (!field) return;
      const change = Object.fromEntries(
        Object.entries(rights).filter(([key, value]) => field[key as keyof typeof field] !== value)
      );
      if (!Object.keys(change).length) return;
      this.store.patch(id, change);
      this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
    },
  };

  private setLocked(ids: readonly string[], locked: boolean): void {
    if (this.fieldsOwnedByHost()) this.editorLocks.set(ids, locked);
    this.store.patchMany(
      ids.map(id => ({ id, change: { immutable: locked, isLocked: locked } }))
    );
    this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
  }

  /** Picks up the text style of the selected field; the next field clicked gets it. */
  pickFormat(): void {
    if (this.context.painter()) return this.context.painter.set(null);
    const field = this.store.selected();
    if (!field || !sectionsFor(field.type).format) return;
    this.context.painter.set(textStyleOf(field));
  }

  private paintFormat(field: FieldInterfaceNew): void {
    const style = this.context.painter();
    this.context.painter.set(null);
    if (!style || field.immutable || !sectionsFor(field.type).format) return;
    this.store.patch(fieldKey(field), formattingChange(field, style));
    this.store.select(fieldKey(field));
    this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
  }

  /** The box being drawn in draw mode; it stays while the type menu is open. */
  protected readonly drawBox = signal<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  protected readonly clearDrawBox = effect(() => {
    if (!this.context.menu()) this.drawBox.set(null);
  });
  protected readonly leaveDrawMode = effect(() => {
    if (this.context.editing()) return;
    this.context.drawMode.set(false);
    this.context.drawType.set(null);
    this.context.tapType.set(null);
  });

  /** The field type waiting for a tap on a page, for the screen's own field buttons. */
  readonly tapArmed = computed(() => this.context.tapType());

  /** While a field type waits for its tap, a tap on a page places it; Escape lets it go. */
  protected readonly placeOnTap = effect(onCleanup => {
    if (!this.context.tapType()) return;
    const root = this.rootRef().nativeElement as HTMLElement;
    const click = (event: MouseEvent): void => {
      const type = this.context.tapType();
      const target = event.target as Element | null;
      if (!type || !target || target.closest('button, input, textarea, .pdf-draw-hint')) return;
      const page = target.closest<HTMLElement>('.page[data-page-number]');
      if (!page) return;
      event.preventDefault();
      event.stopPropagation();
      this.placeAtPoint(type, page, event.clientX, event.clientY);
    };
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') this.cancelTap();
    };
    root.addEventListener('click', click, true);
    document.addEventListener('keydown', key);
    onCleanup(() => {
      root.removeEventListener('click', click, true);
      document.removeEventListener('keydown', key);
    });
  });

  protected toggleDrawMode(): void {
    this.context.drawMode.update(on => !on);
    this.context.drawType.set(null);
    this.context.menu.set(null);
  }

  /**
   * Starts drawing a field of one type: the next box drawn on a page adds that field there, with the
   * pages chosen in the draw bar. False where this screen does not offer drawing.
   */
  armDraw(type: string): boolean {
    if (!this.features.drawField || !this.features.addFromMenu || !this.context.editing()) return false;
    if (!this.onDetectedFieldsAccept()) return false;
    this.context.menu.set(null);
    this.context.drawType.set(type);
    this.context.drawMode.set(true);
    return true;
  }

  /**
   * Touch screens: picks a field type to place with the next tap on a page, centred on the tap, so
   * the field lands where the finger points without drawing a box against the scroll. Picking the
   * same type again lets it go. False where this screen cannot add it; a type the selected recipient
   * may not have is refused with a message and counts as handled.
   */
  armTap(type: string): boolean {
    if (this.context.tapType() === type) {
      this.cancelTap();
      return true;
    }
    if (!this.features.addFromMenu || !this.context.editing()) return false;
    if (this.isApprovalMode() || this.isViewMode()) return false;
    const types = this.context.addableTypes();
    if (types && !types.has(type as FieldType)) {
      // Refused with a message: true, so the screen does not add the field some other way.
      this.notify('PDF_EDITOR_FIELD_TYPE_NOT_ALLOWED');
      return true;
    }
    this.context.menu.set(null);
    this.context.drawMode.set(false);
    this.context.drawType.set(null);
    this.context.tapType.set(type);
    return true;
  }

  cancelTap(): void {
    this.context.tapType.set(null);
  }

  /** Places the waiting field in the middle of the part of the page on screen instead. */
  protected placeTapInView(): void {
    const type = this.context.tapType();
    this.cancelTap();
    if (type) this.placeInView(type);
  }

  private placeAtPoint(
    type: string,
    pageElement: HTMLElement,
    clientX: number,
    clientY: number
  ): void {
    const page = Number(pageElement.dataset['pageNumber']) - 1;
    const size = this.engine.pageSize(page);
    this.cancelTap();
    if (!size || page < 0) return;
    const field = suggestedSize(type as FieldType);
    const zoom = (this.engine.zoomPercent() ?? 100) / 100;
    const box = pageElement.getBoundingClientRect();
    const at = {
      x: (clientX - box.left) / zoom - field.width / 2,
      y: (clientY - box.top) / zoom - field.height / 2,
    };
    this.addFieldAt(type as FieldType, { x: clientX, y: clientY, page, field: null, at });
  }

  /**
   * Adds a field of `type` at its usual size in the middle of the part of the current page that is on
   * screen, for touch screens where drawing a box would fight scrolling. False where it cannot; a
   * type the selected recipient may not have is refused with a message and counts as handled.
   */
  placeInView(type: string): boolean {
    if (!this.features.addFromMenu || !this.context.editing()) return false;
    if (this.isApprovalMode() || this.isViewMode()) return false;
    if (!this.onDetectedFieldsAccept()) return false;
    const types = this.context.addableTypes();
    if (types && !types.has(type as FieldType)) {
      // Refused with a message: true, so the screen does not add the field some other way.
      this.notify('PDF_EDITOR_FIELD_TYPE_NOT_ALLOWED');
      return true;
    }
    const page = this.engine.currentPage();
    const size = this.engine.pageSize(page);
    if (!size) return false;
    const field = suggestedSize(type as FieldType);
    const zoom = (this.engine.zoomPercent() ?? 100) / 100;
    const root = this.rootRef().nativeElement as HTMLElement;
    const pageElement = root.querySelector(
      `.page[data-page-number="${page + 1}"]`
    ) as HTMLElement | null;
    let centre = { x: size.width / 2, y: size.height / 2 };
    if (pageElement) {
      const box = pageElement.getBoundingClientRect();
      const view = root.getBoundingClientRect();
      const top = Math.max(box.top, view.top, 0);
      const bottom = Math.min(box.bottom, view.bottom, window.innerHeight);
      const left = Math.max(box.left, view.left, 0);
      const right = Math.min(box.right, view.right, window.innerWidth);
      if (bottom > top && right > left)
        centre = {
          x: ((left + right) / 2 - box.left) / zoom,
          y: ((top + bottom) / 2 - box.top) / zoom,
        };
    }
    const clamp = (value: number, max: number): number => Math.min(Math.max(value, 0), Math.max(max, 0));
    const at = {
      x: clamp(centre.x - field.width / 2, size.width - field.width),
      y: clamp(centre.y - field.height / 2, size.height - field.height),
    };
    this.context.menu.set(null);
    this.addFieldAt(type as FieldType, { x: 0, y: 0, page, field: null, at });
    return true;
  }

  protected readonly drawScopes = [
    { value: 'page', key: 'PDF_EDITOR_DRAW_SCOPE_PAGE' },
    { value: 'all', key: 'PDF_EDITOR_DRAW_SCOPE_ALL' },
    { value: 'range', key: 'PDF_EDITOR_DRAW_SCOPE_RANGE' },
  ] as const;

  protected setDrawScope(mode: 'page' | 'all' | 'range'): void {
    this.context.drawScope.update(scope => ({ ...scope, mode }));
  }

  protected setDrawRange(range: string): void {
    this.context.drawScope.update(scope => ({ ...scope, range }));
  }

  /** The range as typed ("2-10, 15") is usable when every page in it exists. */
  protected readonly drawRangeValid = computed(() => {
    const { range } = this.context.drawScope();
    const total = this.engine.pagesCount();
    if (!/^\s*\d+(\s*-\s*\d+)?(\s*,\s*\d+(\s*-\s*\d+)?)*\s*$/.test(range)) return false;
    return range.split(',').every(part => {
      const [from, to = from] = part.split('-').map(value => Number(value.trim()));
      return from >= 1 && to >= from && to <= total;
    });
  });

  /** Where the drawn field repeats; undefined keeps it on its own page. */
  private drawnPages(): DrawnFieldPages | undefined {
    const { mode, range } = this.context.drawScope();
    if (mode === 'all') return { mode };
    if (mode === 'range' && this.drawRangeValid()) return { mode, range: range.trim() };
    return undefined;
  }

  /**
   * Draw mode: a drag on an empty spot of a page draws a box, and the type menu opens where it
   * ends; the field takes the box's size. A tap opens the same menu for a field of usual size.
   */
  private watchDraw(event: PointerEvent): void {
    if (event.button !== 0 || !this.context.editing()) return;
    const pageElement = closestOf(event.target, '.page') as HTMLElement | null;
    const page = Number(pageElement?.dataset['pageNumber'] ?? 0) - 1;
    if (!pageElement || page < 0) return;
    event.preventDefault();
    const root = this.rootRef().nativeElement.getBoundingClientRect();
    const box = pageElement.getBoundingClientRect();
    const zoom = (this.engine.zoomPercent() ?? 100) / 100;
    const clampX = (x: number): number => Math.min(Math.max(x, box.left), box.right);
    const clampY = (y: number): number => Math.min(Math.max(y, box.top), box.bottom);
    const startX = clampX(event.clientX);
    const startY = clampY(event.clientY);
    let drawn: DOMRect | null = null;
    const stop = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
    const move = (next: PointerEvent): void => {
      const endX = clampX(next.clientX);
      const endY = clampY(next.clientY);
      const left = Math.min(startX, endX);
      const top = Math.min(startY, endY);
      const width = Math.abs(endX - startX);
      const height = Math.abs(endY - startY);
      if (!drawn && Math.max(width, height) < DRAW_MIN_PX) return;
      drawn = new DOMRect(left, top, width, height);
      this.drawBox.set({ left: left - root.left, top: top - root.top, width, height });
    };
    const up = (last: PointerEvent): void => {
      stop();
      const rect = drawn as DOMRect | null;
      const sized = !!rect && rect.width >= DRAW_MIN_PX && rect.height >= DRAW_MIN_PX;
      if (!sized) this.drawBox.set(null);
      const at =
        rect && sized
          ? { x: (rect.left - box.left) / zoom, y: (rect.top - box.top) / zoom }
          : { x: (startX - box.left) / zoom, y: (startY - box.top) / zoom };
      const size =
        rect && sized ? { width: rect.width / zoom, height: rect.height / zoom } : undefined;
      const armed = this.context.drawType();
      if (armed) {
        this.drawBox.set(null);
        this.context.drawType.set(null);
        this.context.drawMode.set(false);
        this.addFieldAt(armed as FieldType, { x: last.clientX, y: last.clientY, page, field: null, at, size });
        return;
      }
      this.context.menu.set({ x: last.clientX, y: last.clientY, page, field: null, at, size });
    };
    const cancel = (): void => {
      stop();
      this.drawBox.set(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  }

  protected readonly marquee = signal<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  /** Dragging on an empty spot with the mouse selects every field the rectangle touches. */
  private watchMarquee(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || event.button !== 0 || !this.context.editing()) return;
    if (!this.features.multiSelect) return;
    if (!closestOf(event.target, '.page')) return;
    const root = this.rootRef().nativeElement.getBoundingClientRect();
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const base = additive ? [...this.store.selectedIds()] : [];
    let box: DOMRect | null = null;
    const move = (next: PointerEvent): void => {
      const left = Math.min(event.clientX, next.clientX);
      const top = Math.min(event.clientY, next.clientY);
      const width = Math.abs(next.clientX - event.clientX);
      const height = Math.abs(next.clientY - event.clientY);
      if (!box && Math.hypot(width, height) < MARQUEE_MIN_PX) return;
      box = new DOMRect(left, top, width, height);
      this.marquee.set({ left: left - root.left, top: top - root.top, width, height });
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      this.marquee.set(null);
      if (!box) return;
      const hit = box;
      const ids = [
        ...this.containerRef().nativeElement.querySelectorAll<HTMLElement>('dc-pdf-field-view'),
      ]
        .filter(element => {
          const r = element.getBoundingClientRect();
          return (
            r.left < hit.right && r.right > hit.left && r.top < hit.bottom && r.bottom > hit.top
          );
        })
        .map(element => element.getAttribute('data-field-id'))
        .filter((id): id is string => !!id && this.store.byId().get(id)?.type !== FieldType.QrCode);
      this.store.selectMany([...new Set([...base, ...ids])]);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  private nudge(field: FieldInterfaceNew, dx: number, dy: number): void {
    const moved = clampToPage(
      { ...rectOf(field), x: field.position.x + dx, y: field.position.y + dy },
      this.engine.pageSize(field.page)
    );
    const others = (this.store.byPage().get(field.page) ?? []).filter(
      f => fieldKey(f) !== fieldKey(field)
    );
    if (others.some(other => overlaps(moved, rectOf(other)))) return;
    this.store.patchMany(
      [{ id: fieldKey(field), change: { position: { x: moved.x, y: moved.y } } }],
      {
        merge: true,
      }
    );
    this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
  }

  /** Closes the pages sheet on phones. */
  /** The phone documents drawer is sliding out. */
  protected readonly thumbsClosing = signal(false);
  /** Arabic reads from the right, so the drawer opens from the right there. */
  protected readonly drawerFromRight = computed(() => this.context.lang() === 'ar');
  private drawerTouch: { x: number; y: number } | null = null;

  /** Closes the phone documents drawer after its slide-out (at once with reduced motion). */
  protected closeThumbnails(): void {
    if (!this.showThumbnail() || this.thumbsClosing()) return;
    const scale =
      Number(getComputedStyle(document.documentElement).getPropertyValue('--motion-scale')) || 0;
    const reduce = matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const ms = this.isSmallScreen() && !reduce ? 200 * scale : 0;
    if (!ms) return this.finishCloseThumbnails();
    this.thumbsClosing.set(true);
    setTimeout(() => this.finishCloseThumbnails(), ms);
  }

  /** A swipe back toward the drawer's edge closes it. */
  protected onDrawerTouchStart(event: TouchEvent): void {
    const touch = event.touches[0];
    this.drawerTouch = touch ? { x: touch.clientX, y: touch.clientY } : null;
  }

  protected onDrawerTouchEnd(event: TouchEvent): void {
    const start = this.drawerTouch;
    const touch = event.changedTouches[0];
    this.drawerTouch = null;
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const towardEdge = this.drawerFromRight() ? dx > 0 : dx < 0;
    if (towardEdge && Math.abs(dx) > DRAWER_SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5)
      this.closeThumbnails();
  }

  private finishCloseThumbnails(): void {
    this.thumbsClosing.set(false);
    this.showThumbnail.set(false);
    this.containerRef().nativeElement.focus();
  }

  protected toggleSearch(): void {
    if (this.searchOpen()) this.closeSearch();
    else this.searchOpen.set(true);
  }

  protected openReplace(): void {
    if (!this.features.findReplace) return;
    this.findReplace.open.set(true);
    this.searchOpen.set(true);
  }

  protected closeSearch(): void {
    this.searchOpen.set(false);
    this.findReplace.close();
    this.engine.clearSearch();
    this.containerRef().nativeElement.focus();
  }

  protected undo(): void {
    if (historyTarget(this.textEditing(), this.text.canUndo()) === HistoryTarget.Pending)
      return this.text.undo();
    const external = this.externalHistory();
    if (external) return external.undo();
    if (this.store.undo(this.hostHistory() ?? undefined) && !this.store.lastStepHosted) {
      this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
    }
  }

  protected redo(): void {
    if (historyTarget(this.textEditing(), this.text.canRedo()) === HistoryTarget.Pending)
      return this.text.redo();
    const external = this.externalHistory();
    if (external) return external.redo();
    if (this.store.redo(this.hostHistory() ?? undefined) && !this.store.lastStepHosted) {
      this.eventBus.emit(PDF_EDITOR_EVENTS.SAVE);
    }
  }

  private watchZoomGestures(container: HTMLElement): void {
    const viewer = this.viewerRef().nativeElement;
    container.addEventListener(
      'wheel',
      event => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        this.engine.zoomBy(event.deltaY < 0 ? 1 : -1);
      },
      { passive: false }
    );

    let startDistance = 0;
    let factor = 1;
    let mid = { x: 0, y: 0 };
    const distance = (touches: TouchList): number =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
    // A touchmove listener that can cancel makes the browser wait for script before every scroll
    // step, so it is in place only while two fingers pinch; a one-finger scroll never waits.
    const pinchMove = (event: TouchEvent): void => {
      if (event.touches.length !== 2 || !startDistance) return;
      event.preventDefault();
      factor = distance(event.touches) / startDistance;
      viewer.style.transform = `scale(${factor})`;
    };
    container.addEventListener(
      'touchstart',
      event => {
        if (event.touches.length !== 2) return;
        startDistance = distance(event.touches);
        factor = 1;
        container.addEventListener('touchmove', pinchMove, { passive: false });
        mid = {
          x: (event.touches[0].clientX + event.touches[1].clientX) / 2,
          y: (event.touches[0].clientY + event.touches[1].clientY) / 2,
        };
        const rect = container.getBoundingClientRect();
        viewer.style.transformOrigin = `${container.scrollLeft + mid.x - rect.left}px ${
          container.scrollTop + mid.y - rect.top
        }px`;
      },
      { passive: true }
    );
    const finish = (event: TouchEvent): void => {
      if (!startDistance || event.touches.length >= 2) return;
      container.removeEventListener('touchmove', pinchMove);
      viewer.style.transform = '';
      startDistance = 0;
      if (Math.abs(factor - 1) > PINCH_MIN_CHANGE) {
        this.engine.zoomAt((this.engine.zoomPercent() ?? 100) * factor, mid.x, mid.y);
      }
    };
    this.zone.runOutsideAngular(() =>
      container.addEventListener('pointermove', event => this.onPagesPointerMove(event), {
        passive: true,
      })
    );
    let lastTap: Tap | null = null;
    let tapStart: { x: number; y: number; time: number } | null = null;
    container.addEventListener(
      'touchstart',
      event => {
        const touch = event.touches[0];
        tapStart =
          event.touches.length === 1
            ? { x: touch.clientX, y: touch.clientY, time: event.timeStamp }
            : null;
      },
      { passive: true }
    );
    container.addEventListener('touchend', event => {
      if (!this.features.doubleTapZoom && !this.textToolsVisible()) return;
      const touch = event.changedTouches[0];
      const start = tapStart;
      tapStart = null;
      if (!start || event.touches.length || startDistance) return;
      if (Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > TAP_SLOP) return;
      if (closestOf(event.target, 'dc-pdf-field-view')) return;
      const tap = { x: touch.clientX, y: touch.clientY, time: event.timeStamp };
      if (!isDoubleTap(lastTap, tap)) {
        lastTap = tap;
        return;
      }
      lastTap = null;
      const zoom = (): void => {
        if (!this.features.doubleTapZoom) return;
        const fit = this.engine.fitWidthPercent();
        const target = doubleTapTarget(this.engine.zoomPercent() ?? 100, fit);
        if (target === 'fit') this.engine.fitWidth();
        else this.engine.zoomAt(target, tap.x, tap.y);
      };
      const on = event.target;
      if (!(on instanceof HTMLElement) || !this.lineEditByDoubleOffered(on)) return zoom();
      void this.editLineFromPage(on, tap.x, tap.y).then(opened => opened || zoom());
    });
    container.addEventListener('touchend', finish);
    container.addEventListener('touchcancel', finish);
  }

  public getPageContainerId = (): string => this.pdfPageContainerId;

  public getPdfContainerId(pageIndex: number): string {
    return pdfShellElementId(this.instanceId, pageIndex);
  }

  public getPages = (): PDFPageProxy[] => this.pages();

  public isPagesLoadComplete(): boolean {
    return this.readyPages > 0 && this.readyPages === this.engine.pagesCount();
  }

  /** The first page can be shown; the rest of a long file keeps loading behind it. */
  public isFirstPageReady(): boolean {
    return this.readyPages > 0;
  }

  /** A page of the open document has been drawn, so the viewer no longer shows a blank sheet. */
  public isFirstPagePainted(): boolean {
    return this.readyPages > 0 && this.paintedSincePagesInit;
  }

  /**
   * Every page of the shown PDF for building a Word copy of it: styled text lines and, for short
   * documents, a picture of each page's graphics to sit behind the text. A file the engine cannot
   * read converts as plain text.
   */
  public async wordPages(onProgress?: WordConvertProgress): Promise<DocxSourcePage[]> {
    const bytes = await this.engine.shownPdfBytes();
    if (bytes) {
      const { wordPagesFromPdf } = await import('../pdf-to-word');
      return wordPagesFromPdf(
        {
          bytes,
          pageCount: this.engine.pagesCount(),
          pageSize: index => this.engine.pageSize(index),
          pageItems: index => this.engine.pageTextRuns(index),
        },
        { onProgress }
      );
    }
    return this.plainWordPages();
  }

  private async plainWordPages(): Promise<DocxSourcePage[]> {
    const { markBoldLines } = await import('../pdf-to-word');
    const bold = await this.engine.boldTextRuns();
    const pages: DocxSourcePage[] = [];
    for (let page = 0; page < this.engine.pagesCount(); page++) {
      const size = this.engine.pageSize(page) ?? { width: 0, height: 0 };
      pages.push({
        width: size.width,
        height: size.height,
        lines: markBoldLines(await this.text.pageLines(page), bold[page] ?? []),
      });
    }
    return pages;
  }

  /** Writes the boxes not applied yet into the PDF, so a download, print or submit includes them. */
  public async flushPendingEdits(): Promise<boolean> {
    return this.text.pending() ? this.text.apply() : true;
  }

  public getCurrentFields(): FieldInterfaceNew[] {
    return [...this.store.fields()];
  }

  /** Asks before the file is replaced from outside the editor, which drops any signature it holds. */
  public confirmSignatureBreak(): Promise<boolean> {
    return this.signatures.confirmRewrite();
  }

  public clearCurrentCanvasFields(): void {
    this.store.clear();
  }

  public retryVisiblePages(): void {
    this.engine.retryVisiblePages();
  }

  public async refreshVisiblePagesAfterLayoutChange(): Promise<void> {
    this.engine.onContainerResize();
    this.engine.redrawVisiblePages();
    this.syncLayers();
  }

  public focusFieldByIdAndPage(fieldId: string, page: number): void {
    const field = this.store.byId().get(String(fieldId));
    if (!field || page == null || page < 0) return;
    this.focusField(field, this.engine.currentPage() !== page);
  }

  public selectMainDocument(): void {
    const hasMain = this.hasMainFile();
    this.activeDocument.set(hasMain ? 'uploaded' : 0);
    this.activeDocumentUpload.set(hasMain ? 'uploaded' : null);
    this.attachmentSectionsExpanded.set(new Array(this.pdfDocs().attachments.length).fill(false));
  }

  public syncPageTrackingForActiveDocument(): void {
    if (!this.isApprovalMode()) return;
    const pages = this.engine.pagesCount();
    if (!pages) return;
    this.initializeTracking(pages, Math.min(this.engine.currentPage(), pages - 1));
    setTimeout(() => this.onViewChange(), DOCUMENT_SETTLE_MS);
  }

  public clearLastFocusedObject = (): void => {
    this.store.focusedId.set(null);
  };

  public async resetViewToFirstPageNonApproval(): Promise<void> {
    if (this.isApprovalMode() || !this.engine.pagesCount()) return;
    this.initializeTracking(this.engine.pagesCount(), 0);
    this.engine.scrollToTop();
  }

  public async waitUntilFieldsReady(
    expectedFieldCount?: number | null,
    fuseMs: number = 180_000
  ): Promise<void> {
    const ready = (): boolean =>
      this.engine.pagesCount() > 0 &&
      !this.isLoading() &&
      (expectedFieldCount == null ||
        expectedFieldCount === 0 ||
        this.store.fields().length >= expectedFieldCount);
    if (fuseMs <= 0 || ready()) return;
    await firstValueFrom(
      merge(
        this.eventBus.on(PDF_EDITOR_EVENTS.FIELD_LOAD_COMPLETE),
        this.eventBus.on(PDF_EDITOR_EVENTS.NUMBER_OF_PAGES_CHANGED),
        this.eventBus.on(PDF_EDITOR_EVENTS.PAGE_LOAD_PROGRESS),
        timer(0, 100)
      ).pipe(
        filter(() => ready()),
        take(1),
        timeout(fuseMs),
        catchError(() => of(undefined))
      )
    );
  }

  private syncBusyLoader(busy: boolean): void {
    if (busy === this.busyLoaderActive) return;
    this.busyLoaderActive = busy;
    if (busy) this.loaderService.holdOverlay();
    else this.loaderService.releaseOverlay();
  }
}

/** How long the page range note stays after a page number past either end. */
const PAGE_HINT_MS = 2500;

/** A typed page number brought into the document: below 1 is the first page, past the end the last. */
export function clampPage(value: number, total: number): number {
  return Math.min(Math.max(Math.trunc(value), 1), Math.max(total, 1));
}
