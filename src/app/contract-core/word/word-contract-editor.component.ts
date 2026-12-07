import { ChangeDetectionStrategy, Component, computed, inject, ViewEncapsulation } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { DRAWN_TYPES, SignatureField } from './engine/fields';
import { SidePanel } from './core/enums/side-panel.enum';
import { DesignStoreService } from './core/services/design/design-store.service';
import { runWithBusySignal } from './core/utils/busy.util';
import { assertWordUpload } from './core/utils/word-upload.util';
import { FIELDS_SHEET_LABELS, SIDE_LABELS } from './features/editor/constants/editor.constants';
import { FieldsTab } from './core/enums/fields-tab.enum';
import { TranslationKey } from './core/i18n/translation-key';
import { EDITOR_PROVIDERS } from './word-contract-editor.providers';
import { WordEditorShellBase } from './word-contract-editor.base';
import { TopBar } from './features/editor/top-bar/top-bar.component';
import { Toolbar } from './features/editor/toolbar/toolbar.component';
import { MiniToolbar } from './features/editor/mini-toolbar/mini-toolbar.component';
import { StatusBar } from './features/editor/status-bar/status-bar.component';
import { ReviewBar } from './features/editor/review-bar/review-bar.component';
import { PlaceholdersPanel } from './features/editor/placeholders-panel/placeholders-panel.component';
import { FindPanel } from './features/editor/find-panel/find-panel.component';
import { ReviewPanel } from './features/editor/review-panel/review-panel.component';
import { VersionsPanel } from './features/editor/versions-panel/versions-panel.component';
import { FieldsPanel } from './features/editor/fields-panel/fields-panel.component';
import { FillDialog } from './features/editor/fill-dialog/fill-dialog.component';
import { SignatureDialog } from './features/editor/signature-dialog/signature-dialog.component';
import { WordCountDialog } from './features/editor/word-count-dialog/word-count-dialog.component';
import { ContextMenu } from './shared/ui/context-menu/context-menu.component';
import { CommentBalloons } from './features/editor/comment-balloons/comment-balloons.component';
import { Icon } from './shared/ui/icon/icon.component';
import { BottomSheet } from './shared/ui/bottom-sheet/bottom-sheet.component';
import { Button } from './shared/ui/button/button.component';
import { IconButton } from './shared/ui/icon-button/icon-button.component';
import { Section } from './shared/ui/section/section.component';
import { CommentsPanel } from './features/editor/comments-panel/comments-panel.component';
import { BookReaderService } from './core/services/book-reader/book-reader.service';
import { BookReader } from './features/editor/book-reader/book-reader.component';
import { ThumbsHead } from './features/editor/thumbs-head/thumbs-head.component';
import { scheduleAfter } from './core/utils/schedule.util';
import { PageSetupDialog } from './features/editor/page-setup-dialog/page-setup-dialog.component';
import { WatermarkDialog } from './features/editor/watermark-dialog/watermark-dialog.component';
import { ControlDialog } from './features/editor/control-dialog/control-dialog.component';
import { ControlPropsDialog } from './features/editor/control-props-dialog/control-props-dialog.component';
import { PropertiesPanel } from './features/editor/properties-panel/properties-panel.component';
import { StylesPanel } from './features/editor/styles-panel/styles-panel.component';
import { OutlinePanel } from './features/editor/outline-panel/outline-panel.component';
import { ParagraphDialog } from './features/editor/paragraph-dialog/paragraph-dialog.component';
import { TableDialog } from './features/editor/table-dialog/table-dialog.component';
import { InsertDialogs } from './features/editor/insert-dialogs/insert-dialogs.component';
import { ReferencesDialogs } from './features/editor/references-dialogs/references-dialogs.component';
import { AccessibilityPanel } from './features/editor/accessibility-panel/accessibility-panel.component';
import { ReferenceDialog } from './features/editor/reference-dialog/reference-dialog.component';
import { PictureDialog } from './features/editor/picture-dialog/picture-dialog.component';
import { InsertPictureDialog } from './features/editor/insert-picture-dialog/insert-picture-dialog.component';
import { ShapeDialog } from './features/editor/shape-dialog/shape-dialog.component';
import { ChartDialog } from './features/editor/chart-dialog/chart-dialog.component';
import { FontworkDialog } from './features/editor/fontwork-dialog/fontwork-dialog.component';
import { CharacterDialog } from './features/editor/character-dialog/character-dialog.component';
import { PropertiesDialog } from './features/editor/properties-dialog/properties-dialog.component';
import { MailMergeDialog } from './features/editor/mail-merge-dialog/mail-merge-dialog.component';
import { FormulaDialog } from './features/editor/formula-dialog/formula-dialog.component';
import { SelectionPane } from './features/editor/selection-pane/selection-pane.component';
import { StyleDialog } from './features/editor/style-dialog/style-dialog.component';
import { ListDialog } from './features/editor/list-dialog/list-dialog.component';
import { ListValueDialog } from './features/editor/list-value-dialog/list-value-dialog.component';
import { FilePasswordDialog } from './features/editor/file-password-dialog/file-password-dialog.component';
import { ProtectDialog } from './features/editor/protect-dialog/protect-dialog.component';
import { Toast } from './shared/ui/toast/toast.component';
import { GalleryPanel } from './features/editor/gallery-panel/gallery-panel.component';
import { TemplateCheckPanel } from './features/editor/template-check-panel/template-check-panel.component';
import { ConditionDialog } from './features/editor/contract-dialogs/condition-dialog.component';
import { VariableDialog } from './features/editor/contract-dialogs/variable-dialog.component';
import { ContractOverlays } from './features/editor/contract-overlays/contract-overlays.component';
import { ConditionBadges } from './features/editor/contract-overlays/condition-badges.component';
import { Skeleton } from './shared/ui/skeleton/skeleton.component';
import { LookScene } from './features/editor/look-scene/look-scene.component';
import { CommandPalette } from './features/editor/command-palette/command-palette.component';
import { ShortcutsPanel } from './features/editor/shortcuts-panel/shortcuts-panel.component';
import { ClauseLibraryPanel } from './features/editor/clause-library-panel/clause-library-panel.component';
import { PasteOptionsChip } from './features/editor/paste-options-chip/paste-options-chip.component';
import { FocusExit } from './features/editor/focus-exit/focus-exit.component';
import { PdfExportDialog } from './features/editor/pdf-export-dialog/pdf-export-dialog.component';
import { OcrDialog } from './features/editor/ocr-dialog/ocr-dialog.component';
import { PdfImportDialog } from './features/editor/pdf-import-dialog/pdf-import-dialog.component';
import { CompareDialog } from './features/editor/compare-dialog/compare-dialog.component';
import { ClauseUnlockDialog } from './features/editor/clause-unlock-dialog/clause-unlock-dialog.component';

const SAMPLE_FILE = 'sample-contract.docx';
const SAMPLE_URL = '/assets/word-contract-editor/' + SAMPLE_FILE;

/**
 * The editor shell: opens documents into the engine, wires the engine's events to the session,
 * owns the context menus, and lays out the panels and dialogs. Every service is provided here, so
 * each editor on a page has its own session and nothing outlives it. Styles are not encapsulated:
 * the shared sheets are scoped under the `wce-root` class on this element instead.
 *
 * The `imports` array is written out here, not shared: the compiler splits a panel or dialog the
 * template shows only inside `@defer` into its own chunk only when it is listed directly.
 */
@Component({
  selector: 'dc-word-contract-editor',
  imports: [
    BookReader,
    ThumbsHead,
    TopBar,
    Toolbar,
    MiniToolbar,
    StatusBar,
    ReviewBar,
    ContractOverlays,
    CommentBalloons,
    ConditionBadges,
    LookScene,
    PasteOptionsChip,
    FocusExit,
    Icon,
    TranslatePipe,
    BottomSheet,
    Button,
    IconButton,
    NgTemplateOutlet,
    Section,
    Skeleton,
    Toast,
    PlaceholdersPanel,
    FindPanel,
    ReviewPanel,
    VersionsPanel,
    FieldsPanel,
    FillDialog,
    SignatureDialog,
    WordCountDialog,
    ContextMenu,
    CommentsPanel,
    PageSetupDialog,
    WatermarkDialog,
    ControlDialog,
    ControlPropsDialog,
    PropertiesPanel,
    StylesPanel,
    OutlinePanel,
    ParagraphDialog,
    TableDialog,
    InsertDialogs,
    ReferencesDialogs,
    AccessibilityPanel,
    ReferenceDialog,
    PictureDialog,
    InsertPictureDialog,
    ShapeDialog,
    ChartDialog,
    FontworkDialog,
    CharacterDialog,
    PropertiesDialog,
    MailMergeDialog,
    FormulaDialog,
    SelectionPane,
    StyleDialog,
    ListDialog,
    ListValueDialog,
    FilePasswordDialog,
    ProtectDialog,
    GalleryPanel,
    TemplateCheckPanel,
    ConditionDialog,
    VariableDialog,
    CommandPalette,
    ShortcutsPanel,
    ClauseLibraryPanel,
    PdfExportDialog,
    PdfImportDialog,
    CompareDialog,
    OcrDialog,
    ClauseUnlockDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './word-contract-editor.component.html',
  styleUrls: [
    './word-contract-editor.component.scss',
    './word-contract-editor.document.scss',
    './word-contract-editor.effects.scss',
    './word-contract-editor.motion.scss',
  ],
  providers: EDITOR_PROVIDERS,
  host: { class: 'wce-root', '(document:keydown.escape)': 'closePagesSheet()' },
})
export class WordContractEditorComponent extends WordEditorShellBase {
  protected readonly FieldsTab = FieldsTab;
  private readonly design = inject(DesignStoreService);
  protected readonly bookReader = inject(BookReaderService);
  protected readonly fieldDock = this.fieldsUi.dock;
  protected readonly fieldSelection = this.fieldsUi.selectionCount;
  protected readonly fieldPainter = this.fieldsUi.painting;
  protected readonly fieldsJson = computed(() => JSON.stringify(this.session.fields(), null, 2));

  protected onRailClick(event: Event) {
    if (!this.thumbStyle.modern() || !(event.target as HTMLElement).closest('.dx-thumb')) return;
    scheduleAfter(() => this.closePagesSheet(), 0);
  }

  protected closePagesSheet() {
    if (this.thumbStyle.modern() && this.thumbsOpen()) this.toggleThumbs();
  }

  protected openFile(file: File) {
    void runWithBusySignal(this.opening, async () => {
      try {
        await assertWordUpload(file);
      } catch (err) {
        return this.feedback.fail(err, 'WORD_EDITOR_ERR_DOC_NOT_WORD');
      }
      await this.load(await file.arrayBuffer(), file.name);
    });
  }

  protected onDrop(e: DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer?.files[0];
    if (file && !this.embedded()) this.openFile(file);
  }

  protected openSample() {
    void runWithBusySignal(this.opening, async () => {
      const res = await fetch(SAMPLE_URL);
      await this.load(await res.arrayBuffer(), SAMPLE_FILE);
    });
  }

  protected newDocument() {
    void runWithBusySignal(this.opening, async () =>
      this.load(await this.design.blankDocument(), `${this.t('WORD_EDITOR_NEW_DOCUMENT')}.docx`)
    );
  }

  // ---- signature fields ----

  protected isDrawn(f: SignatureField): boolean {
    return DRAWN_TYPES.includes(f.type);
  }

  protected closeFill() {
    this.session.filling.set(null);
    this.session.focus();
  }

  /** Opens or closes the fields panel; on phones it opens on the add-fields sheet. */
  protected toggleFields() {
    this.session.toggleSide(SidePanel.Signatures);
    if (this.session.side() === SidePanel.Signatures) this.fieldsUi.show(FieldsTab.Palette);
    else this.fieldsUi.closeSheet();
  }

  protected sideLabel(): TranslationKey {
    const side = this.session.side();
    return side ? SIDE_LABELS[side] : 'WORD_EDITOR_PANELS';
  }

  protected sheetLabel(tab: FieldsTab): TranslationKey {
    return FIELDS_SHEET_LABELS[tab];
  }

  protected fillDone(value: SignatureField['value']) {
    this.signing.fillDone(value);
  }
}
