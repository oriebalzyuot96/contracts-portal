import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { DocxDocument } from '../../../engine/document';
import type { Editor, ObjectRef } from '../../../engine/editor';
import { SignatureField } from '../../../engine/fields';
import { WrapKind } from '../../../engine/objects';
import {
  DEFAULT_PLACEHOLDER_SYNTAX,
  PlaceholderSyntax,
  TemplateOutline,
} from '../../../engine/placeholders';
import { Revision } from '../../../engine/revisions';
import type { EditorView } from '../../../engine/view';
import {
  COMMENTING_MODES,
  EDITING_MODES,
  EditorMode,
  FIELD_MODES,
  RESOLVING_MODES,
  TRACKED_MODES,
} from '../../enums/editor-mode.enum';
import { InsertDialog, ReferencesDialog } from '../../enums/editor-action.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { StorageKey } from '../../enums/storage-key.enum';
import {
  CommentView,
  DocStats,
  FormatState,
  LanguageInfo,
  PainterState,
  RowValues,
} from '../../models/editor.models';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { FeedbackService } from '../feedback/feedback.service';
import { I18nService } from '../i18n/i18n.service';
import { SpellCheckerService } from '../spell-checker/spell-checker.service';
import { SoundService } from '../sound/sound.service';
import { EditorFeaturesService } from '../editor-features/editor-features.service';
import { StorageService } from '../storage/storage.service';
import { DEFAULT_AUTOCORRECT, isAutoCorrectOptions } from '../../../engine/autocorrect';
import { ChartRequest, FontworkRequest, PictureRequest, SessionHooks } from './models/editor-session.model';
import { ZoomLevel } from './types/editor-session.types';
import { TranslationKey } from '../../i18n/translation-key';
import { TranslationParams } from '../i18n/types/i18n.types';
import { DocView } from '../../../engine/view-modes';
import { SplitView } from '../../../engine/split-view';
import { PagePreset } from '../../enums/page-preset.enum';
import { BASE_FONTS, DEFAULT_FORMAT, MODE_LABEL_KEYS, REMOVED_KEYS } from './constants/editor-session.constants';
import { fontOption } from './editor-session.constants';
import { documentFonts, savedUsers } from './session-readers';
import { SessionView } from './session-view';
import { sameFormat, sameOutline, sameRevisions } from './session-equality';
import { SessionSync } from './session-sync';
import { SessionTools } from './session-tools';
import { ShapeTextMode } from '../../enums/shape-text-mode.enum';
import { ReferenceDialogMode } from '../../enums/reference-dialog.enum';
import { TableDialogMode } from '../../enums/table-dialog.enum';
import { RemovedKind } from '../../../engine/editor.enum';

/**
 * The open document and the state every part of the editor reads: the engine objects, the
 * formatting at the caret, review lists, the mode and the current person. The shell attaches
 * the engine; toolbars and panels read signals here and change the text through `run`.
 */
@Injectable()
export class EditorSessionService {
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly storage = inject(StorageService);
  private readonly spell = inject(SpellCheckerService);
  readonly sound = inject(SoundService);
  readonly features = inject(EditorFeaturesService);
  private readonly sync = new SessionSync(this, this.feedback, this.i18n);

  doc: DocxDocument | null = null;
  editor: Editor | null = null;
  view: EditorView | null = null;
  hooks: SessionHooks = { layout: () => undefined, resize: () => undefined };
  /** Change counter at the last save; -1 marks a restored copy that differs from the file on disk. */
  savedChanges = 0;
  /** When the document was last saved in this session (ms since epoch), for the status bar. */
  readonly savedAt = signal<number | null>(null);

  readonly fileName = signal('');

  /** What is tidied as the user types; kept in the browser. */
  readonly autoCorrect = signal(
    this.storage.readJson(StorageKey.AutoCorrect, DEFAULT_AUTOCORRECT, isAutoCorrectOptions)
  );

  constructor() {
    effect(() => {
      const name = this.fileName();
      if (this.doc) this.doc.fileName = name;
    });
    effect(() => {
      const options = this.autoCorrect();
      if (this.editor) this.editor.autoCorrect = options;
    });
  }
  readonly ready = signal(false);
  readonly viewRef = signal<EditorView | null>(null);
  readonly pageCount = signal(0);
  /** Pages laid out so far while a long document's layout goes on in the background; null when done. */
  readonly layingOut = signal<number | null>(null);
  readonly currentPage = signal(1);
  readonly canUndo = signal(false);
  readonly canRedo = signal(false);
  readonly story = signal<string | null>(null);
  readonly dirty = signal(false);
  readonly fmt = signal<FormatState>(DEFAULT_FORMAT, { equal: sameFormat });
  /** Bumped by every caret or document sync, even when the format stays the same: for what follows the caret rather than the format. */
  readonly caretTick = signal(0);
  readonly template = signal<TemplateOutline>({ values: [], repeats: [] }, { equal: sameOutline });
  /** The marks placeholders are written with in this editor. */
  readonly placeholderSyntax = signal<PlaceholderSyntax>(DEFAULT_PLACEHOLDER_SYNTAX);
  readonly tracking = signal(false);
  readonly revisions = signal<Revision[]>([], { equal: sameRevisions });
  readonly comments = signal<CommentView[]>([]);
  readonly fields = signal<SignatureField[]>([]);
  readonly fieldTick = signal(0);
  /** Bumped by every document change, for readers of the page, section or objects, not of the fields. */
  readonly docTick = signal(0);
  readonly stats = signal<DocStats>({ words: 0, chars: 0, charsNoSpaces: 0, paragraphs: 0 });
  readonly language = signal<LanguageInfo>({
    name: this.i18n.t('WORD_EDITOR_LANG_ARABIC'),
    dir: this.i18n.t('WORD_EDITOR_DIR_RTL'),
  });
  readonly objectSelected = signal(false);
  /** The selected objects can turn and flip (pictures, shapes and groups; not charts). */
  readonly objectTurnable = signal(false);
  /** One picture (a photo or scan, not a shape, chart or group) is selected. */
  readonly isPicture = signal(false);
  /** The picture whose alt text and crop the Picture dialog edits. */
  readonly pictureDialog = signal<ObjectRef | null>(null);
  /** The picture the Insert Picture dialog prepares; a request with no file opens it empty. */
  readonly insertPicture = signal<PictureRequest | null>(null);
  /** One shape (not a picture or group) is selected: its text, fill and outline can change. */
  readonly isShape = signal(false);
  /** The selected shape's text: 'edit' when it has some, 'add' when it can take some, null otherwise. */
  readonly shapeText = signal<ShapeTextMode | null>(null);
  /** One floating object is selected, so it can move up or down the stack. */
  readonly isFloating = signal(false);
  /** The formula the table Formula dialog starts from; null while it is closed. */
  readonly formulaDialog = signal<string | null>(null);
  /** One chart is selected: its type and values can change. */
  readonly isChart = signal(false);
  /** The chart the Chart dialog prepares. */
  readonly chartDialog = signal<ChartRequest | null>(null);
  /** One Fontwork shape is selected: its text and look can change. */
  readonly isFontwork = signal(false);
  /** The Fontwork the Fontwork dialog prepares. */
  readonly fontworkDialog = signal<FontworkRequest | null>(null);
  /** The shape whose fill and outline the Format Shape dialog edits. */
  readonly shapeDialog = signal<ObjectRef | null>(null);
  /** The Selection Pane lists the objects on the current page. */
  readonly selectionPane = signal(false);
  /** Two or more floating pictures or shapes are selected. */
  readonly canGroup = signal(false);
  /** One group is selected. */
  readonly isGroup = signal(false);
  /** Select Objects: a drag on the page selects the floating objects inside a box. */
  readonly selectingObjects = signal(false);
  /** The toolbar's link bar is open (its button, or Ctrl+K). */
  readonly linkOpen = signal(false);
  /** Word's Paragraph dialog is open for the selected paragraphs. */
  readonly paragraphOpen = signal(false);
  /** The Character (Font) dialog is open for the selected text. */
  readonly characterOpen = signal(false);
  /** The Document properties dialog is open. */
  readonly propertiesOpen = signal(false);
  /** The Bookmark or Cross-reference dialog is open. */
  readonly referenceDialog = signal<ReferenceDialogMode | null>(null);
  /** The Insert Table or Table Properties dialog is open. */
  readonly tableDialog = signal<TableDialogMode | null>(null);
  /** The open Insert menu or table conversion dialog. */
  readonly insertDialog = signal<InsertDialog | null>(null);
  /** The open References dialog; a caption for a picture remembers the picture. */
  readonly referencesDialog = signal<ReferencesDialog | null>(null);
  readonly captionObject = signal<ObjectRef | null>(null);
  readonly wrapValue = signal<WrapKind>(WrapKind.Inline);
  readonly styleOptions = signal<DropdownOption[]>([]);
  /** Changes with the style and list definitions, for the views that list them. */
  readonly defsTick = signal(0);
  readonly fontOptions = signal<DropdownOption[]>(BASE_FONTS.map(fontOption));

  readonly mode = signal(EditorMode.Edit);
  readonly users = signal<string[]>(savedUsers(this.storage, this.i18n));
  readonly author = signal(this.users()[0]);
  readonly side = signal<SidePanel | null>(null);
  readonly activeComment = signal<string | null>(null);
  /** Resolved comments are hidden from the page until this is on. */
  readonly showResolved = signal(false);
  readonly openCommentCount = computed(() => this.comments().filter(c => !c.done).length);
  readonly painter = signal<PainterState | null>(null);
  readonly spellOn = signal(false);
  readonly overtype = signal(false);
  readonly filling = signal<SignatureField | null>(null);
  /** Values typed for the document's placeholders, kept while the panel closes and opens. */
  readonly placeholderValues = signal<RowValues>({});
  readonly placeholderRows = signal<Partial<Record<string, RowValues[]>>>({});
  readonly findQuery = signal('');
  /** Bumped when Find is asked for by a key, so an open panel takes the keyboard focus again. */
  readonly findFocus = signal(0);
  /** Zoom, view modes, the split window and read mode. */
  private readonly views = new SessionView(this, this.storage, this.i18n);
  readonly zoom = this.views.zoom;
  readonly zoomPercent = this.views.zoomPercent;
  readonly viewPrefs = this.views.viewPrefs;
  readonly reading = this.views.reading;
  readonly focusing = this.views.focusing;
  readonly splitTick = this.views.splitTick;
  readonly viewing = this.views;

  /** Restricted editing at the selection: true or false, or null to follow the mode. */
  readonly editHere = signal<boolean | null>(null);
  /** The open file is macro-enabled (.docm); its macros are kept and never run. */
  readonly macros = signal(false);
  /** The host opened the editor read-only: the document cannot change and no editing tool is offered. */
  readonly locked = signal(false);
  readonly canEdit = computed(
    () =>
      !this.locked() &&
      !this.reading() &&
      (this.editHere() ?? EDITING_MODES.includes(this.mode()))
  );
  readonly canComment = computed(() => COMMENTING_MODES.includes(this.mode()));
  readonly canResolve = computed(() => RESOLVING_MODES.includes(this.mode()));
  readonly forcedTracking = computed(() => TRACKED_MODES.includes(this.mode()));
  readonly fieldModes = computed(() => FIELD_MODES.includes(this.mode()));

  // ---- engine lifetime ----

  attach(doc: DocxDocument, editor: Editor, view: EditorView): void {
    this.doc = doc;
    doc.fileName = this.fileName();
    editor.autoCorrect = this.autoCorrect();
    this.editor = editor;
    this.view = view;
    this.viewRef.set(view);
    view.setPlaceholderSyntax(this.placeholderSyntax());
    this.savedChanges = editor.changes;
    editor.onRemoved = (kind, n) =>
      this.offerUndo(
        kind === RemovedKind.Field && n > 1 ? 'WORD_EDITOR_MSG_FIELDS_DELETED' : REMOVED_KEYS[kind],
        { n }
      );
    this.macros.set(doc.macros);
    this.editHere.set(null);
    this.fontOptions.set(documentFonts(doc));
    this.sync.syncStyles();
    this.overtype.set(false);
    if (this.spellOn()) view.setSpell(w => this.spell.check(w));
    const drawnWith = doc.showResolved;
    doc.showResolved = this.showResolved();
    // The view drew its first layout with the document's own setting.
    if (doc.showResolved !== drawnWith && doc.comments.some(c => c.done)) view.relayout();
  }

  teardown(): void {
    const editor = this.editor;
    this.views.dispose();
    this.view?.dispose();
    this.doc?.dispose();
    this.sync.dispose();
    if (editor) {
      editor.onChange = () => undefined;
      editor.onRemoved = () => undefined;
      editor.onPasted = null;
    }
    this.editor = null;
    this.view = null;
    this.doc = null;
    this.viewRef.set(null);
  }

  /** A notice for something just deleted, with an Undo valid only while nothing else changed. */
  readonly offerUndo = (key: TranslationKey, params?: TranslationParams): void =>
    this.tools.offerUndo(key, params);

  focus(): void {
    this.view?.focusLast();
  }

  // ---- reading the engine into signals ----

  /** Mirrors the document into signals; long documents refresh their derived lists once typing pauses. */
  syncDocument(immediate = true): void {
    this.sync.syncDocument(immediate);
  }

  /** Finds and inserts placeholders with these marks; the open document is scanned again. */
  setPlaceholderSyntax(syntax: PlaceholderSyntax): void {
    const current = this.placeholderSyntax();
    if (current.start === syntax.start && current.end === syntax.end) return;
    this.placeholderSyntax.set(syntax);
    if (!this.view || !this.editor) return;
    this.view.setPlaceholderSyntax(syntax);
    this.template.set(this.editor.outline());
  }

  syncFormat(): void {
    this.sync.syncFormat();
  }

  syncFields(list: SignatureField[]): void {
    this.sync.syncFields(list);
  }

  refreshFields(): void {
    this.sync.refreshFields();
  }

  // ---- guarded changes ----

  /** Runs a text change, refused in the read-only modes. */
  run(fn: (e: Editor) => void): void {
    if (!this.editor) return;
    if (this.refuseReadOnly()) return;
    fn(this.editor);
    this.syncFormat();
    this.focus();
  }

  /** True (with a notice) when the mode does not allow changing the text. */
  refuseReadOnly(): boolean {
    if (this.canEdit()) return false;
    this.feedback.info(
      this.editHere() === false ? 'WORD_EDITOR_MSG_PROTECTED_HERE' : 'WORD_EDITOR_MSG_READ_ONLY'
    );
    return true;
  }

  /** Like refuseReadOnly, but the notice names the mode that refuses and the way out of it. */
  refuseReadOnlyNamed(): boolean {
    if (this.canEdit()) return false;
    if (this.editHere() === false) this.feedback.info('WORD_EDITOR_MSG_PROTECTED_HERE');
    else if (this.reading()) this.feedback.info('WORD_EDITOR_MSG_READ_ONLY_READING');
    else this.feedback.info('WORD_EDITOR_MSG_READ_ONLY_IN', { mode: this.i18n.t(MODE_LABEL_KEYS[this.mode()]) });
    return true;
  }

  /** Changes Word can't record as a tracked change are held back while every edit must be tracked. */
  untracked(): boolean {
    if (!this.editor?.isTracking || !this.forcedTracking()) return false;
    this.feedback.info('WORD_EDITOR_MSG_NOT_TRACKABLE');
    return true;
  }

  // ---- people ----

  readonly setShowResolved = (on: boolean): void => this.tools.setShowResolved(on);
  readonly pickUser = (name: string): void => this.tools.pickUser(name);
  readonly addUser = (name: string): void => this.tools.addUser(name);

  // ---- panels ----

  /** Bumps when Ctrl+G asks the status bar to focus its page box. */
  readonly goToPageRequest = signal(0);

  /** Keyboard entry points; each returns true as the key was used. */
  requestGoToPage(): boolean {
    this.goToPageRequest.update(n => n + 1);
    return true;
  }

  openSide(panel: SidePanel): boolean {
    if (this.side() !== panel) this.toggleSide(panel);
    return true;
  }

  spellKey(): boolean {
    void this.toggleSpell();
    return true;
  }

  /** Panels whose feature is off never open, from a button, a key or a menu. */
  readonly panelAllowed = (panel: SidePanel): boolean => this.tools.panelAllowed(panel);
  readonly toggleSide = (panel: SidePanel): void => this.tools.toggleSide(panel);

  // ---- format painter and spelling ----

  private readonly tools = new SessionTools(this, this.feedback, this.spell, this.storage);
  /** One click paints once; a double click keeps it on until Escape or another click. */
  readonly togglePainter = (sticky: boolean): void => this.tools.togglePainter(sticky);
  readonly paintSelection = (): void => this.tools.paintSelection();
  readonly toggleSpell = (): Promise<void> => this.tools.toggleSpell();

  // ---- zoom, view modes, split window and read mode ----

  readonly setZoom = (v: ZoomLevel, chosen = true): void => this.views.setZoom(v, chosen);
  readonly zoomStep = (d: number): void => this.views.zoomStep(d);
  readonly fitPage = (): void => this.views.fitPage();
  readonly autoFit = (): void => this.views.autoFit();
  readonly syncZoom = (): void => this.views.syncZoom();
  readonly restoreView = (): void => this.views.restoreView();
  readonly setDocView = (view: DocView): void => this.views.setDocView(view);
  readonly setPagePreset = (preset: PagePreset): void => this.views.setPagePreset(preset);
  readonly toggleSplit = (): void => this.views.toggleSplit();
  readonly toggleTightPages = (): void => this.views.toggleTightPages();
  readonly toggleTextBounds = (): void => this.views.toggleTextBounds();
  readonly textBounds = this.views.textBounds;
  readonly toggleFieldShading = (): void => this.views.toggleFieldShading();
  readonly fieldShading = this.views.fieldShading;
  readonly closeSplit = (): void => this.views.closeSplit();
  readonly enterReading = (): void => this.views.enterReading();
  readonly exitReading = (): void => this.views.exitReading();
  readonly setReadPaged = (paged: boolean): void => this.views.setReadPaged(paged);
  readonly toggleFocus = (on?: boolean): void => this.views.toggleFocus(on);

  get splitOpen(): boolean {
    return this.views.splitOpen;
  }

  get splitPane(): SplitView | null {
    return this.views.splitPane;
  }
}
