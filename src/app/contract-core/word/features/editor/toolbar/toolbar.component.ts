import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  forwardRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { InsertAction, ListKind, NoteKind, PagePart } from '../../../core/enums/editor-action.enum';
import { ListGallery, StyleAction } from '../../../core/enums/styles.enum';
import { ListsService } from '../../../core/services/lists/lists.service';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { FormControlsService } from '../../../core/services/form-controls/form-controls.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { DictationService } from '../../../core/services/dictation/dictation.service';
import { ReadAloudService } from '../../../core/services/read-aloud/read-aloud.service';
import { ReadTarget } from '../../../core/enums/read-aloud.enum';
import { VoiceDictionaryService } from '../../../core/services/dictation/voice-dictionary.service';
import { VoiceDictionaryDialog } from '../voice-dictionary-dialog/voice-dictionary-dialog.component';
import { DictationChoice } from '../../../engine/dictation-text';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { keepEditorFocus } from '../../../core/utils/focus.util';
import { TranslatePipe } from '@ngx-translate/core';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ColorButton } from '../../../shared/ui/color-button/color-button.component';
import { FileButton } from '../../../shared/ui/file-button/file-button.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { DictationBanner } from '../dictation-banner/dictation-banner.component';
import { ReadAloudBar } from '../read-aloud-bar/read-aloud-bar.component';
import { PICTURE_ACCEPT } from '../insert-picture-dialog/constants/picture-types.constants';
import { SIZE_OPTIONS } from '../constants/editor.constants';
import {
  alignOptions,
  businessPlaceholders,
  highlightOptions,
  symbolOptions,
  lineOptions,
  pageOptions,
  arrangeOptions,
  placeholderOptions,
  shapeOptions,
  tableOptions,
  insertOptions,
  insertGalleryOptions,
  importPdfOption,
  ocrOptions,
  tocOptions,
  wrapOptions,
  formControlOptions,
  hyphenationOptions,
  pageColorOptions,
  referenceOptions,
  DOCX_ACCEPT,
  spacingOptions,
  styleSetOptions,
  textEffectOptions,
  underlineOptions,
  contractOptions,
} from '../editor.options';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { ToolbarViewTools } from './view-tools/toolbar-view-tools.component';
import { ReaderOptions } from '../reader-options/reader-options.component';
import { StylesService } from '../../../core/services/styles/styles.service';
import { HyphenationAction } from '../../../core/enums/design.enum';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { ReferencesService } from '../../../core/services/references/references.service';
import { GalleryService } from '../../../core/services/gallery/gallery.service';
import { ContractToolsService } from '../../../core/services/contract-tools/contract-tools.service';
import { TypingAssistService } from '../../../core/services/typing-assist/typing-assist.service';
import { ContractAction } from '../../../core/enums/editor-action.enum';
import { MailMergeService } from '../../../core/services/mail-merge/mail-merge.service';
import { CommandRegistryService } from '../../../core/services/command-registry/command-registry.service';
import { CommandId } from '../../../core/services/command-registry/enums/command-id.enum';
import { ClauseLockService } from '../../../core/services/clause-lock/clause-lock.service';
import { ReadStatus } from '../../../core/enums/read-aloud.enum';
import { ToolbarInsertTools } from './insert-tools/toolbar-insert-tools.component';
import { InsertPart } from './insert-tools/enums/insert-part.enum';
import { ToolbarTab } from './enums/toolbar-tab.enum';
import { TOOLBAR_TABS } from './constants/toolbar-tabs.constants';
import { ToolbarEditingTools } from './editing-tools/toolbar-editing-tools.component';
import { TOOLBAR } from './toolbar.token';
import { PhoneSheet } from '../../../core/enums/phone-sheet.enum';
import { ToolbarParagraphTools } from './paragraph-tools/toolbar-paragraph-tools.component';
import { ToolbarLayoutTools } from './layout-tools/toolbar-layout-tools.component';
import { LayoutDialogs } from './layout-tools/layout-dialogs.component';
import { LayoutToolsService } from '../../../core/services/layout-tools/layout-tools.service';
import { StorageService } from '../../../core/services/storage/storage.service';
import { StorageKey } from '../../../core/enums/storage-key.enum';

let nextToolbarId = 0;

/** Formatting and insert tools, plus the link and header/footer banners under them. */
/** The header banner names what is being edited, as Word's "First Page Header" does. */
const PART_LABELS = {
  header: {
    default: 'WORD_EDITOR_PART_HEADER',
    first: 'WORD_EDITOR_PART_FIRST_HEADER',
    even: 'WORD_EDITOR_PART_EVEN_HEADER',
  },
  footer: {
    default: 'WORD_EDITOR_PART_FOOTER',
    first: 'WORD_EDITOR_PART_FIRST_FOOTER',
    even: 'WORD_EDITOR_PART_EVEN_FOOTER',
  },
} as const;

@Component({
  selector: 'dc-wce-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    Checkbox,
    ColorButton,
    DictationBanner,
    Dropdown,
    FileButton,
    Icon,
    IconButton,
    ReadAloudBar,
    Segmented,
    TextField,
    TranslatePipe,
    VoiceDictionaryDialog,
    ToolbarParagraphTools,
    ToolbarLayoutTools,
    LayoutDialogs,
    ToolbarViewTools,
    ReaderOptions,
    ToolbarInsertTools,
    ToolbarEditingTools,
  ],
  templateUrl: './toolbar.component.html',
  styleUrl: './toolbar.component.scss',
  providers: [{ provide: TOOLBAR, useExisting: forwardRef(() => Toolbar) }],
})
export class Toolbar {
  protected readonly ReadStatus = ReadStatus;
  protected readonly InsertPart = InsertPart;
  readonly session = inject(EditorSessionService);
  readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);
  /** Opens a draft comment on the selection; the shell owns the balloons. */
  readonly commentRequested = output<void>();
  /**
   * Set when the toolbar is drawn inside a phone sheet: it shows only that sheet's groups, unfolded,
   * and leaves the banners and the read bar to the toolbar in the page.
   */
  readonly phoneSection = input<PhoneSheet | null>(null);
  /**
   * The caret format one field at a time: the format is a new object on every caret move, so the
   * templates read these instead and redraw only when a value they show changes.
   */
  readonly caret = this.caretFields();

  private caretFields() {
    const fmt = this.session.fmt;
    return {
      style: computed(() => fmt().style),
      font: computed(() => fmt().font),
      size: computed(() => fmt().size),
      bold: computed(() => fmt().bold),
      italic: computed(() => fmt().italic),
      underline: computed(() => fmt().underline),
      strike: computed(() => fmt().strike),
      color: computed(() => fmt().color),
      highlight: computed(() => fmt().highlight),
      align: computed(() => fmt().align),
      line: computed(() => fmt().line),
      rtl: computed(() => fmt().rtl),
      bullet: computed(() => fmt().bullet),
      number: computed(() => fmt().number),
    };
  }

  readonly lists = inject(ListsService);
  protected readonly layout = inject(LayoutToolsService);

  protected pickHyphenation(value: string) {
    if (value === HyphenationAction.Manual) this.layout.manualHyphenation();
    else if (value === HyphenationAction.Options) this.layout.openHyphenation();
    else this.commands.hyphenation(value);
  }
  readonly ListKind = ListKind;
  readonly Gallery = ListGallery;
  /** The style gallery ends with New Style and Manage Styles, as in Word. */
  protected readonly styleOptions = computed(() => [
    ...this.session.styleOptions(),
    { value: StyleAction.New, label: this.t('WORD_EDITOR_STYLE_NEW'), testId: 'style-new-option' },
    {
      value: StyleAction.Manage,
      label: this.t('WORD_EDITOR_STYLE_MANAGE'),
      testId: 'style-manage-option',
    },
  ]);
  readonly bulletOptions = computed(() => this.lists.options(ListGallery.Bullet));
  readonly numberOptions = computed(() => this.lists.options(ListGallery.Number));
  readonly multiOptions = computed(() => this.lists.options(ListGallery.Multi));
  readonly NoteKind = NoteKind;
  readonly PagePart = PagePart;
  readonly linkOpen = this.session.linkOpen;
  private readonly storage = inject(StorageService);
  /** The groups past the first row are shown; the choice is kept between visits. */
  protected readonly more = signal(this.storage.readText(StorageKey.ToolbarExpanded) === '1');
  /** Some groups do not fit the first row, so the More button has something to show. */
  protected readonly overflowing = signal(true);
  protected readonly groupsId = `wce-tb-groups-${nextToolbarId++}`;
  /** The tab whose cards the row shows while the bar is closed. */
  protected readonly tab = signal(ToolbarTab.Home);
  /** A read-only editor offers only the Tools tab: every other tab holds editing tools. */
  protected readonly visibleTabs = computed(() =>
    this.session.locked() ? TOOLBAR_TABS.filter(t => t.tab === ToolbarTab.Tools) : TOOLBAR_TABS
  );
  protected readonly activeTab = computed(() => (this.session.locked() ? ToolbarTab.Tools : this.tab()));
  private readonly injector = inject(Injector);
  private readonly groups = viewChild.required<ElementRef<HTMLElement>>('groups');

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(this.groups().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  private measure(): void {
    const box = this.groups().nativeElement;
    const shown = Array.from(box.children).filter(
      (card): card is HTMLElement => card instanceof HTMLElement && card.offsetWidth > 0
    );
    if (shown.length) this.overflowing.set(shown[shown.length - 1].offsetTop > shown[0].offsetTop);
  }

  protected pickTab(tab: ToolbarTab): void {
    this.tab.set(tab);
    afterNextRender(() => this.measure(), { injector: this.injector });
  }

  protected toggleMore(): void {
    this.more.update(v => !v);
    this.storage.writeText(StorageKey.ToolbarExpanded, this.more() ? '1' : '0');
    afterNextRender(() => this.measure(), { injector: this.injector });
  }

  /** Keyboard focus that lands on a tool past the first row opens the rest, so it is never out of sight. */
  protected reveal(event: FocusEvent): void {
    if (this.more() || this.phoneSection()) return;
    const box = this.groups().nativeElement.getBoundingClientRect();
    const target = (event.target as HTMLElement).getBoundingClientRect();
    if (box.height > 0 && target.top >= box.bottom - 1) this.more.set(true);
  }
  readonly pictureAccept = PICTURE_ACCEPT;
  protected readonly sizeOptions = SIZE_OPTIONS;
  protected readonly highlightOptions = highlightOptions(this.t);
  readonly symbolOptions = symbolOptions(this.t);
  protected readonly dictation = inject(DictationService);
  protected readonly reader = inject(ReadAloudService);
  protected readonly voiceDictionary = inject(VoiceDictionaryService);
  /** Read Aloud's menu: one part of the document instead of reading on from the caret. */
  protected readonly readOptions: DropdownOption<ReadTarget | ''>[] = [
    {
      value: ReadTarget.Selection,
      label: this.t('WORD_EDITOR_VOICE_READ_SELECTION'),
      icon: 'volume',
      testId: 'read-selection',
    },
    {
      value: ReadTarget.Page,
      label: this.t('WORD_EDITOR_VOICE_READ_PAGE'),
      icon: 'page',
      testId: 'read-page',
    },
    {
      value: ReadTarget.Clause,
      label: this.t('WORD_EDITOR_READ_CURRENT_CLAUSE'),
      icon: 'outline',
      testId: 'read-clause',
    },
    {
      value: ReadTarget.Comment,
      label: this.t('WORD_EDITOR_VOICE_READ_COMMENT'),
      icon: 'comment',
      testId: 'read-comment',
    },
    {
      value: ReadTarget.Comments,
      label: this.t('WORD_EDITOR_VOICE_READ_COMMENTS'),
      icon: 'comment',
      testId: 'read-comments',
    },
  ];
  protected readonly readNone: ReadTarget | '' = '';
  protected readPart(target: ReadTarget | '') {
    if (target) this.reader.read(target);
  }
  /** Each language named in itself, as Word's Dictate lists them. */
  protected readonly dictationLangs: DropdownOption<DictationChoice>[] = [
    { value: 'ar-SA', label: 'العربية', testId: 'dictate-ar' },
    { value: 'en-US', label: 'English', testId: 'dictate-en' },
    { value: 'mixed', label: 'العربية + English', testId: 'dictate-mixed' },
  ];
  readonly referenceOptions = referenceOptions(this.t);
  protected readonly references = inject(ReferencesService);
  private readonly tools = inject(ContractToolsService);
  private readonly typing = inject(TypingAssistService);
  private readonly mailMerge = inject(MailMergeService);
  readonly contractOptions = computed(() =>
    contractOptions(this.t, {
      previewing: this.tools.preview()?.kind ?? null,
      bilingualMode: this.tools.bilingualMode(),
      completion: this.typing.completionOn(),
      suggestions: this.typing.suggestionsOn(),
    })
  );

  contractAction(a: string) {
    if (a === ContractAction.Completion) return this.typing.toggleCompletion();
    if (a === ContractAction.Suggestions) return this.typing.toggleSuggestions();
    if (a === ContractAction.MailMerge) return this.mailMerge.request();
    this.tools.action(a);
  }
  readonly Panel = SidePanel;
  readonly registry = inject(CommandRegistryService);
  readonly Cmd = CommandId;
  protected readonly paletteTip = this.registry.tip(CommandId.Palette, this.t('WORD_EDITOR_PALETTE_TITLE'));
  protected readonly fontGrowTip = this.registry.tip('font-grow', this.t('WORD_EDITOR_FONT_GROW'));
  protected readonly fontShrinkTip = this.registry.tip('font-shrink', this.t('WORD_EDITOR_FONT_SHRINK'));
  private readonly locks = inject(ClauseLockService);
  /** The caret is in a locked clause; the lock button then offers to unlock it. */
  protected readonly clauseLocked = computed(() => {
    this.session.caretTick();
    return !!this.locks.clauseAtCaret();
  });

  protected toggleClauseLock() {
    if (this.clauseLocked()) this.locks.requestUnlock();
    else this.locks.lockSelection();
  }
  protected readonly docxAccept = DOCX_ACCEPT;
  /** The header or footer being edited: which pages it is for, and the section's header options. */
  protected readonly part = computed(() => {
    const story = this.session.story();
    const id = story?.startsWith('part:') ? story.slice(5) : null;
    if (!id) return null;
    this.session.fieldTick();
    this.session.docTick();
    const { editor, view } = this.session;
    const kind = editor?.doc.headers.get(id)?.kind;
    if (!editor || !view || (kind !== 'header' && kind !== 'footer')) return null;
    const type = editor.partType(id);
    return { label: PART_LABELS[kind][type], ...editor.headerOptions(view.sectionOfPage()) };
  });
  /** The highlight button applies the colour last picked from its menu, as Word's does. */
  protected readonly lastHighlight = signal('yellow');

  protected pickHighlight(colour: string) {
    if (colour) this.lastHighlight.set(colour);
    this.commands.highlight(colour || null);
  }
  readonly lineOptions = lineOptions(this.t);
  readonly alignOptions = computed(() => alignOptions(this.t, this.caret.rtl()));
  readonly tableOptions = tableOptions(this.t);
  readonly insertOptions = insertOptions(this.t);
  readonly insertMenu = computed(() => [
    ...insertGalleryOptions(this.t, this.session.features.signatures()),
    ...this.insertOptions,
    ...(this.session.features.importPdf() ? [importPdfOption(this.t)] : []),
    ...(this.session.features.ocr() ? ocrOptions(this.t) : []),
  ]);
  readonly shapeOptions = shapeOptions(this.t);
  readonly wrapOptions = wrapOptions(this.t);
  readonly arrangeOptions = computed(() =>
    arrangeOptions(
      this.t,
      this.session.objectTurnable(),
      this.session.canGroup(),
      this.session.isGroup(),
      {
        floating: this.session.isFloating(),
        isShape: this.session.isShape(),
        isChart: this.session.isChart(),
        isFontwork: this.session.isFontwork(),
        shapeText: this.session.shapeText(),
      }
    )
  );
  readonly tocOptions = tocOptions(this.t);
  readonly formControlOptions = formControlOptions(this.t);
  readonly formControls = inject(FormControlsService);
  readonly pageOptions = pageOptions(this.t);
  readonly placeholderOptions = placeholderOptions(businessPlaceholders(this.t), this.t);
  protected readonly keepFocus = keepEditorFocus;
  protected readonly styles = inject(StylesService);
  readonly gallery = inject(GalleryService);
  protected readonly underlineOptions = underlineOptions(this.t);
  protected readonly textEffectOptions = textEffectOptions(this.t);
  protected readonly styleSetOptions = styleSetOptions(this.t);
  protected readonly spacingOptions = spacingOptions(this.t);
  protected readonly pageColorOptions = pageColorOptions(this.t);
  protected readonly hyphenationOptions = hyphenationOptions(this.t);
  /** Page colour and hyphenation of the document, refreshed with the caret format after every change. */
  protected readonly design = computed(
    () => {
      this.session.caretTick();
      const doc = this.session.doc;
      return {
        pageColor: doc?.pageColor ?? '',
        hyphenation: doc?.hyphenation.auto ? HyphenationAction.Auto : HyphenationAction.None,
      };
    },
    { equal: (a, b) => a.pageColor === b.pageColor && a.hyphenation === b.hyphenation }
  );

  protected readonly pagingOptions: SegmentOption[] = [
    { value: 'paged', label: this.t('WORD_EDITOR_VIEW_READ_PAGED'), testId: 'read-paged' },
    { value: 'scroll', label: this.t('WORD_EDITOR_VIEW_READ_SCROLL'), testId: 'read-scroll' },
  ];
  /** Read mode's arrows point the way the document's pages turn. */
  protected readonly readRtl = computed(
    () => this.session.reading() && this.session.view?.readingRtl === true
  );

  protected turn(dir: 1 | -1) {
    this.session.view?.turnPage(dir);
    this.session.view?.focus();
  }

  /** Address typed in the link banner. */
  protected readonly linkUrl = signal('');

  protected applyLink() {
    this.commands.applyLink(this.linkUrl().trim());
    this.linkUrl.set('');
    this.linkOpen.set(false);
  }

  protected removeLink() {
    this.commands.removeLink();
    this.linkOpen.set(false);
  }

  protected linkOptions() {
    this.linkUrl.set('');
    this.commands.insertAction(InsertAction.LinkDialog);
  }

  protected closeLink() {
    this.linkUrl.set('');
    this.linkOpen.set(false);
    this.session.view?.focus();
  }
}
