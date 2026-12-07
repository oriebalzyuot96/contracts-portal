import { closestOf } from '../../pdf-event-target';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { PdfTextService, type DocumentStats } from '../../services/text/pdf-text.service';
import { normalizeLink, type StampKind } from '../../pdf-annotations';
import { HIGHLIGHT_COLORS, NOTE_COLORS, PEN_COLORS, STAMP_COLORS, STAMP_KINDS } from '../../constants/annotations.constants';
import { PdfShapeGallery } from '../../features/shapes/components/shape-gallery/pdf-shape-gallery.component';
import { loadImage, readImageFile } from '../../pdf-objects';
import { checkUpload, UPLOAD_RULES } from 'src/app/shared/utils/upload-check.util';
import { FeaturePanelsService } from '../../features/editor-port/feature-panels.service';
import { FeaturePanel } from '../../enums/editor-port-feature-panel.enum';
import { PdfRibbonFormatComponent } from '../ribbon-format/pdf-ribbon-format.component';
import { useTextFormat } from '../format-bar/pdf-format-model';
import { RibbonTab } from '../../enums/ribbon-tab.enum';
import { TextDir } from '../../enums/text-dir.enum';
import { fitTools, groupTools, ribbonTools, tabFromKey } from './pdf-ribbon';
import { RIBBON_TABS } from '../../constants/text-toolbar.constants';
import { type RibbonFit } from '../../models/text-toolbar-ribbon-fit.model';
import { type RibbonTool } from '../../models/text-toolbar-ribbon-tool.model';
import { StorageService } from '../../../word/core/services/storage/storage.service';
import { EmojiPicker } from '../../../word/features/editor/media-pickers/emoji-picker.component';

/** Room a group takes beyond its tools: padding and the separator, in px. */
const GROUP_SPACE = 12;
const MOBILE_QUERY = '(max-width: 767.98px)';

/**
 * The PDF editing ribbon, docked above the pages: the edit-mode chip with the pending changes,
 * five tabs of tools in one row (what does not fit goes to More), and Ignore and Apply. The Text
 * tab carries a second row with the font, paragraph, spacing and clause style groups. On phones
 * it is a bottom sheet with both rows; the format bar still floats beside the selected box there.
 *
 * It reports its height, so the pages start below it, and on phones the sheet's height, so the
 * pages can scroll clear of it.
 */
@Component({
  selector: 'dc-pdf-text-toolbar',
  imports: [
    TranslateModule,
    MatIconModule,
    MatTooltipModule,
    MatMenuModule,
    PdfShapeGallery,
    PdfRibbonFormatComponent,
    EmojiPicker,
  ],
  providers: [StorageService],
  templateUrl: './pdf-text-toolbar.component.html',
  styleUrl: './pdf-text-toolbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.tt-mobile]': 'mobile()',
    '(document:keydown)': 'onDocumentKey($event)',
  },
})
export class PdfTextToolbarComponent {
  protected readonly text = inject(PdfTextService);
  private readonly context = inject(PdfEditorContext);
  private readonly translate = inject(TranslateService);
  private readonly engine = inject(PdfEngine);
  private readonly injector = inject(Injector);
  protected readonly features = this.context.features;
  /** The PDF library panels of the editor; absent where the toolbar is used on its own. */
  protected readonly panels = inject(FeaturePanelsService, { optional: true });
  protected readonly Panel = FeaturePanel;
  protected readonly fmt = useTextFormat();
  /** Space the ribbon takes above the pages, in px; 0 on phones, where it is at the bottom. */
  readonly heightChange = output<number>();
  /** Space the bottom sheet takes under the pages on phones, in px; 0 elsewhere. */
  readonly sheetHeightChange = output<number>();

  protected readonly pagesCount = this.engine.pagesCount;
  protected readonly currentPage = this.engine.currentPage;
  protected readonly penColors = PEN_COLORS;
  protected readonly highlightColors = HIGHLIGHT_COLORS;
  protected readonly noteColors = NOTE_COLORS;
  protected readonly stampKinds = STAMP_KINDS;
  protected readonly stampColors = STAMP_COLORS;
  protected readonly gridRange = [1, 2, 3, 4, 5, 6, 7, 8];
  protected readonly gridHover = signal({ r: 0, c: 0 });
  protected readonly linkError = signal(false);
  protected readonly imageError = signal(false);
  protected readonly askDiscard = signal(false);
  protected readonly stats = signal<DocumentStats | null>(null);
  protected readonly emojiOpen = signal(false);
  protected readonly emojiAnchor = signal<HTMLElement | null>(null);
  protected readonly symbols = [
    '§',
    '¶',
    '©',
    '®',
    '™',
    '°',
    '±',
    '×',
    '÷',
    '—',
    '–',
    '…',
    '•',
    '✓',
    '✗',
    '→',
    '←',
    '↑',
    '↓',
    '€',
    '£',
    '$',
    '﷼',
    '½',
    '¼',
    '¾',
    '«',
    '»',
    '“',
    '”',
    '٪',
    '،',
    '؛',
    '؟',
    '٫',
    '∞',
  ];

  protected readonly box = this.text.selected;
  protected readonly textBox = computed(() => {
    const box = this.box();
    return !!box && (!box.kind || box.kind === 'text');
  });

  private readonly allTools = computed(() =>
    ribbonTools({
      features: this.features(),
      panels: !!this.panels,
      hasBox: !!this.box(),
      textBox: this.textBox(),
      canUndo: this.text.canUndo(),
      canRedo: this.text.canRedo(),
      findOpen: this.text.findOpen(),
      emojiOpen: this.emojiOpen(),
      inkOn: !!this.text.inkTool(),
      inkHighlighter: !!this.text.inkTool()?.highlighter,
      listening: this.text.listening(),
      dictationSupported: this.text.dictationSupported,
      checkOpen: this.text.checkOpen(),
      issues: this.text.openIssues().length,
      applying: this.text.applying(),
      pageImagesOpen: this.panels?.open() === FeaturePanel.PageImages,
      suggestWords: this.text.suggestWords(),
    })
  );
  /** Tabs with at least one tool the screen offers. */
  protected readonly tabs = computed(() => {
    const tools = this.allTools();
    return RIBBON_TABS.filter(tab => tools[tab.key].length > 0);
  });
  private readonly chosenTab = signal(RibbonTab.Text);
  protected readonly tab = computed(() => {
    const tabs = this.tabs();
    return tabs.some(t => t.key === this.chosenTab()) ? this.chosenTab() : (tabs[0]?.key ?? null);
  });
  protected readonly tools = computed(() => {
    const tab = this.tab();
    return tab ? this.allTools()[tab] : [];
  });
  protected readonly groups = computed(() => groupTools(this.tools()));
  protected readonly fit = signal<RibbonFit>({ labels: true, visible: Number.MAX_SAFE_INTEGER });
  protected readonly overflow = computed(() => this.tools().slice(this.fit().visible));
  protected readonly mobile = signal(false);

  private readonly rowRef = viewChild<ElementRef<HTMLElement>>('row');
  private readonly fileRef = viewChild<ElementRef<HTMLInputElement>>('file');
  private readonly symbolMenu = viewChild<MatMenu>('symbolMenu');

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    const media = typeof matchMedia === 'function' ? matchMedia(MOBILE_QUERY) : null;
    this.mobile.set(!!media?.matches);
    const report = () => {
      const height = host.offsetHeight;
      this.heightChange.emit(this.mobile() ? 0 : height);
      this.sheetHeightChange.emit(this.mobile() ? height : 0);
    };
    const onMedia = () => {
      this.mobile.set(!!media?.matches);
      report();
    };
    media?.addEventListener?.('change', onMedia);
    afterNextRender(() => {
      const hostObserver = new ResizeObserver(report);
      hostObserver.observe(host);
      const row = this.rowRef()?.nativeElement;
      const rowObserver = new ResizeObserver(() => this.measure());
      if (row) rowObserver.observe(row);
      destroyRef.onDestroy(() => {
        hostObserver.disconnect();
        rowObserver.disconnect();
      });
    });
    destroyRef.onDestroy(() => media?.removeEventListener?.('change', onMedia));
    const lang = toSignal(this.translate.onLangChange, { initialValue: null });
    effect(() => {
      this.tools();
      lang();
      afterNextRender(() => this.measure(), { injector: this.injector });
    });
  }

  /** Fits the tab's tools into the row, from each tool's measured width. */
  protected measure(): void {
    const row = this.rowRef()?.nativeElement;
    if (!row?.clientWidth) return;
    const style = getComputedStyle(row);
    const available =
      row.clientWidth -
      this.groups().length * GROUP_SPACE -
      (parseFloat(style.paddingInlineStart) || 0) -
      (parseFloat(style.paddingInlineEnd) || 0);
    const items = Array.from(row.querySelectorAll<HTMLElement>('[data-tool]'));
    const sizes = items.map(item => {
      const label = item.querySelector<HTMLElement>('.tt-tool-label');
      const labelWidth = label ? label.scrollWidth + 6 : 0;
      const shown = !!label && item.classList.contains('tt-labelled');
      return { icon: item.offsetWidth - (shown ? labelWidth : 0), label: labelWidth };
    });
    const more = row.querySelector<HTMLElement>('.tt-more')?.offsetWidth || 34;
    const next = fitTools(sizes, available, more, 2);
    const now = this.fit();
    const count = items.length;
    if (
      next.labels !== now.labels ||
      Math.min(next.visible, count) !== Math.min(now.visible, count)
    ) {
      this.fit.set(next);
    }
  }

  protected selectTab(tab: RibbonTab): void {
    this.chosenTab.set(tab);
    this.fit.set({ labels: true, visible: Number.MAX_SAFE_INTEGER });
  }

  /** Arrow keys move between tabs (mirrored in RTL), Home and End jump to the ends. */
  protected onTabKey(event: KeyboardEvent): void {
    const tabs = this.tabs().map(t => t.key);
    const at = tabs.indexOf(this.tab()!);
    const rtl =
      (closestOf(event.target, '[dir]')?.getAttribute('dir') ?? document.dir) ===
      'rtl';
    const step =
      event.key === 'ArrowRight' ? (rtl ? -1 : 1) : event.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0;
    let next = at;
    if (step) next = (at + step + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    this.selectTab(tabs[next]);
    afterNextRender(
      () =>
        (event.currentTarget as HTMLElement | null)
          ?.querySelector<HTMLElement>(`[data-tab="${tabs[next]}"]`)
          ?.focus(),
      { injector: this.injector }
    );
  }

  /** Arrow keys walk the tools in the row (mirrored in RTL); Home and End jump to the ends. */
  protected onToolsKey(event: KeyboardEvent): void {
    const toolbar = event.currentTarget as HTMLElement;
    const buttons = Array.from(
      toolbar.querySelectorAll<HTMLButtonElement>('.tt-tool:not(.tt-tool-hidden) .tt-tool-btn')
    ).filter(b => !b.disabled);
    const at = buttons.indexOf(event.target as HTMLButtonElement);
    if (at < 0) return;
    const rtl = getComputedStyle(toolbar).direction === 'rtl';
    let next: number;
    if (event.key === 'ArrowRight') next = at + (rtl ? -1 : 1);
    else if (event.key === 'ArrowLeft') next = at + (rtl ? 1 : -1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = buttons.length - 1;
    else return;
    event.preventDefault();
    buttons[(next + buttons.length) % buttons.length]?.focus();
  }

  protected onDocumentKey(event: KeyboardEvent): void {
    const tab = tabFromKey(
      event,
      this.tabs().map(t => t.key)
    );
    if (!tab) return;
    event.preventDefault();
    this.selectTab(tab);
  }

  /** Runs a tool that acts at once; tools with a menu or a file picker open those instead. */
  protected run(tool: RibbonTool): void {
    if (tool.disabled) return;
    switch (tool.id) {
      case 'undo':
        return this.text.undo();
      case 'redo':
        return this.text.redo();
      case 'find':
        return this.text.findOpen.set(!this.text.findOpen());
      case 'date':
        return this.insertDate();
      case 'emoji':
        this.emojiOpen.update(open => !open);
        return;
      case 'redact':
        this.text.addRedaction();
        return;
      case 'chart':
        this.text.chartEditId.set(null);
        return this.panels?.show(FeaturePanel.Chart);
      case 'image':
        return this.fileRef()?.nativeElement.click();
      case 'check':
        return this.openCheck();
      case 'suggest':
        return this.text.suggestWords.set(!this.text.suggestWords());
      case 'dictate':
        if (!this.text.listening()) return this.text.startDictation();
        this.text.stopDictation();
        return this.text.returnFocus();
      case 'mergeLines':
        this.text.mergeParagraphLines();
        return this.text.returnFocus();
      case 'splitHere':
        this.text.splitBoxAtCaret();
        return;
      case 'pageImages':
        return this.panels?.toggle(FeaturePanel.PageImages);
      case 'newPage':
        void this.text.addBlankPage();
        return;
      case 'editLinks':
        return this.panels?.show(FeaturePanel.LinkEdit);
      case 'bookmarks':
        return this.panels?.show(FeaturePanel.BookmarksEditor);
    }
  }

  protected menuClosed(): void {
    this.text.returnFocus();
  }

  protected insertSymbol(symbol: string): void {
    this.text.insertText(symbol);
    this.symbolMenu()?.closed.emit('click');
  }

  protected insertEmoji(char: string): void {
    this.text.insertText(char);
    this.closeEmoji();
    this.text.returnFocus();
  }

  protected closeEmoji(): void {
    this.emojiOpen.set(false);
    this.text.returnFocus();
  }

  protected menuOpened(tool: RibbonTool): void {
    if (tool.id === 'wordCount') void this.countWords();
    if (tool.id === 'link') this.linkError.set(false);
  }

  protected toolDown(tool: RibbonTool, event: MouseEvent): void {
    if (tool.keepCaret) this.text.rememberCaret();
    if (tool.id === 'emoji') this.emojiAnchor.set(event.currentTarget as HTMLElement);
  }

  protected addLink(value: string): void {
    const url = normalizeLink(value);
    if (!url) {
      this.linkError.set(true);
      return;
    }
    this.linkError.set(false);
    this.text.addLink(url);
  }

  protected addPageLink(page: number): void {
    const n = Math.round(page);
    if (!Number.isFinite(n) || n < 1 || n > this.pagesCount()) return;
    this.text.addLink('page:' + n);
  }

  protected addStamp(kind: StampKind): void {
    const lang = this.context.lang() === 'ar' ? 'ar-u-nu-latn-ca-gregory' : 'en-GB';
    const date = new Intl.DateTimeFormat(lang, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date());
    void this.text.addStamp(kind, this.translate.instant('PDF_EDITOR_STAMP_' + kind), [date]);
  }

  protected insertDate(): void {
    const lang = this.context.lang() === 'ar' ? 'ar-u-nu-latn-ca-gregory' : 'en-GB';
    const date = new Intl.DateTimeFormat(lang, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
    const box = this.text.selected();
    const rtl =
      box?.style.dir === TextDir.Rtl ||
      (box?.style.dir === TextDir.Auto && /[\u0590-\u08FF]/.test(box.text));
    this.text.insertText(rtl ? `\u2066${date}\u2069` : date);
    this.text.returnFocus();
  }

  protected async countWords(): Promise<void> {
    this.stats.set(null);
    try {
      this.stats.set(await this.text.stats());
    } catch {
      this.stats.set(null);
    }
  }

  protected async pickImage(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const problem = await checkUpload(file, UPLOAD_RULES.image);
    if (problem) {
      this.imageError.set(true);
      this.text.dictationError.set(
        problem === 'tooLarge' ? 'PDF_EDITOR_UPLOAD_TOO_LARGE' : 'PDF_EDITOR_INSERT_NOT_IMAGE'
      );
      return;
    }
    try {
      const src = await readImageFile(file);
      const image = await loadImage(src);
      this.imageError.set(false);
      this.text.addImage(src, { width: image.naturalWidth, height: image.naturalHeight });
    } catch {
      this.imageError.set(true);
      this.text.dictationError.set('PDF_EDITOR_INSERT_NOT_IMAGE');
    }
  }

  protected insertTable(rows: number, cols: number): void {
    this.gridHover.set({ r: 0, c: 0 });
    this.text.addTable(rows, cols);
  }

  protected openCheck(): void {
    if (this.text.checkOpen()) this.text.checkOpen.set(false);
    else void this.text.runCheck();
  }

  protected tryClose(): void {
    if (this.text.pending()) this.askDiscard.set(true);
    else this.close();
  }

  protected close(): void {
    this.askDiscard.set(false);
    this.text.stop();
  }

  protected async discard(): Promise<void> {
    await this.text.removeAddedPages();
    this.close();
  }
}
