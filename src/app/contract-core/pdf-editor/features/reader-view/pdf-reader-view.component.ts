import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { MatIcon } from '@angular/material/icon';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  READER_FONTS,
  READER_SIZES,
  READER_SPACINGS,
  READER_WIDTHS,
  ReaderFont,
  ReaderWidth,
  stepSize,
} from 'src/app/core/services/appearance/contract-reading.models';
import { ContractReadingService } from 'src/app/core/services/appearance/contract-reading.service';
import { InlineSvgComponent } from 'src/app/shared/components/ui/inline-svg/inline-svg.component';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import type { DocxBackground } from '../../../pdf-to-word/pdf-docx.types';
import { ReadAloudLanguage, detectLanguage } from '../read-aloud/read-aloud.util';
import {
  PDF_READER_COVER,
  PDF_READER_FALLBACK_LOGO,
  PdfReaderFile,
  PdfReaderFileKind,
} from './reader-cover.token';
import type { ReaderDocument } from './reader-document';
import { ReaderAnchor, ReaderFragment, pageOfAnchor, paginateFlow } from './reader-pagination';
import {
  ReaderBlock,
  ReaderBlockKind,
  ReaderTextItem,
  reconstructPages,
  withDefinitionRows,
} from './reader-view.util';

/** A book of facing pages, single A4 contract sheets, or one scrolling column. */
type ReaderMode = 'book' | 'contract' | 'scroll';
const READER_MODES: readonly ReaderMode[] = ['book', 'contract', 'scroll'];

/** What the reader reads: one file of the contract by its id, every file, or the document on screen. */
type ReaderSelection = string | 'all' | null;

interface ReaderFlowBlock extends Omit<ReaderBlock, 'kind'> {
  id: number;
  kind: ReaderBlockKind | 'empty' | 'chapter';
  language: ReadAloudLanguage;
  /** The page (0-based) of its file the block comes from. */
  page: number;
  /** The file (0-based in the book) the block comes from. */
  chapter: number;
  /** The first paragraph of a file: it opens with a drop cap. */
  lead?: boolean;
}

/** A file of the book. */
interface ReaderChapter {
  index: number;
  name: string;
  kind: PdfReaderFileKind | null;
  pages: number;
  minutes: number;
  /** The id of its first block. */
  first: number;
}

interface ReaderPage {
  key: string;
  index: number;
  chapter: number;
  blocks: ReaderFlowBlock[];
}

interface BookSheet {
  kind: 'cover' | 'text' | 'blank' | 'end';
  fragments: ReaderFragment[];
  /** 1-based among the text pages; 0 for the covers. */
  number: number;
  /** The page (0-based) of its file the page starts on. */
  source: number;
  /** The file the page starts in. */
  chapter: number;
  /** The heading the page is under, or its file's name. */
  section: string;
}

/** The page that turns: which sheets are on its two faces and how it swings. */
interface BookLeaf {
  front: number | null;
  back: number | null;
  /** The edge it turns around (the spine), as a side of its slot. */
  origin: 'start' | 'end';
  towardsStart: boolean;
  from: number;
  to: number;
}

interface BookSlot {
  pos: 'start' | 'end' | 'single';
  sheet: number | null;
  leaf: BookLeaf | null;
  cast: boolean;
}

interface BookDrag {
  id: number;
  x: number;
  y: number;
  time: number;
  forward: boolean | null;
  progress: number;
  samples: { x: number; time: number }[];
}

const TURN_MS = 520;
const OPEN_MS = 720;
const FADE_MS = 160;
const TURN_EASE = 'cubic-bezier(0.45, 0.05, 0.25, 1)';
const SPREAD_MIN_WIDTH = 1200;
const SPREAD_MIN_HEIGHT = 560;
const MODE_KEY = 'dc-reader-mode';
const FILE_KEY = 'dc-reader-file:';
const BOOKMARKS_KEY = 'dc-reader-bookmarks:';
const FOCUS_KEY = 'dc-reader-focus';
const WORDS_PER_MINUTE = 200;
/** The thickest the stacked page edges beside the book get, in pixels. */
const EDGE_MAX = 7;
const ALL_FILES = 'all';

/**
 * The shown PDF, or the contract's files, as text that wraps to the window, in the reader's own
 * size, spacing and font (shared with the Reading tab of the page look menu, and following the
 * accessibility panel until the reader picks their own). Each file is mapped with the PDF-to-Word
 * converter: headings, paragraphs, lists, tables and label/value rows, with its images and drawn
 * art at their places; a scanned page shows as its picture. On the
 * modern approval page it reads as a book, page by page with a cover, or as one scrolling column;
 * elsewhere it scrolls.
 */
@Component({
  selector: 'dc-pdf-reader-view',
  standalone: true,
  imports: [A11yModule, MatIcon, NgTemplateOutlet, InlineSvgComponent, TranslateModule],
  templateUrl: './pdf-reader-view.component.html',
  styleUrl: './pdf-reader-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'dc-pdf-reader-view',
    '(keydown.escape)': 'onEscape()',
    '(keydown)': 'onKey($event)',
  },
})
export class PdfReaderViewComponent {
  private readonly engine = inject(PdfEngine);
  private readonly translate = inject(TranslateService);
  private readonly reading = inject(ContractReadingService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly cover = inject(PDF_READER_COVER, { optional: true });

  readonly closed = output<void>();

  protected readonly sizes = READER_SIZES;
  protected readonly spacings = READER_SPACINGS;
  protected readonly fonts = READER_FONTS;
  protected readonly widths = READER_WIDTHS;
  protected readonly spacingIcons = ['density_small', 'density_medium', 'density_large'];
  /** The modern approval page draws its own icon set and layout. */
  protected readonly modern = this.document.body.classList.contains('mra-theme');
  protected readonly modernIcons: Readonly<Record<string, string>> = {
    close: 'mra-back',
    text_format: 'mra-sliders',
    expand_more: 'mra-close',
    text_decrease: 'mra-text-smaller',
    text_increase: 'mra-text-bigger',
    density_small: 'mra-spacing-tight',
    density_medium: 'mra-spacing-normal',
    density_large: 'mra-spacing-loose',
    settings_accessibility: 'mra-accessibility',
    image_not_supported: 'mra-image-off',
  };
  protected readonly kindLabels: Readonly<Record<PdfReaderFileKind, string>> = {
    sign: 'MRA_GROUP_SIGN',
    read: 'MRA_DOC_READONLY',
    note: 'MRA_DOC_NOTE',
  };
  private readonly context = inject(PdfEditorContext, { optional: true });
  /** The contract's files, when the page tells them; the chooser shows with more than one. */
  protected readonly files: readonly PdfReaderFile[] = this.cover?.files?.() ?? [];
  protected readonly multiFile = this.files.length > 1;
  protected readonly allFiles = ALL_FILES;
  protected readonly selection = signal<ReaderSelection>(null);
  protected readonly chooserOpen = signal(this.multiFile);
  protected readonly docName = computed(() => {
    const chosen = this.selection();
    const file = this.files.find(item => item.id === chosen);
    return file?.name ?? this.context?.fileName() ?? '';
  });
  protected readonly logo = this.cover?.logo() || PDF_READER_FALLBACK_LOGO;
  protected readonly reference = this.cover?.reference() || '';
  protected readonly preselected = this.storedFile();
  protected readonly settings = this.reading.reader;
  protected readonly followsPanel = this.reading.readerFollowsPanel;
  protected readonly blocks = signal<ReaderFlowBlock[]>([]);
  protected readonly chapters = signal<ReaderChapter[]>([]);
  /** The pictures' addresses by their figures' keys. */
  protected readonly pictures = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly pages = computed<ReaderPage[]>(() => {
    const pages: ReaderPage[] = [];
    for (const block of this.blocks()) {
      const last = pages[pages.length - 1];
      if (last?.index === block.page && last.chapter === block.chapter) last.blocks.push(block);
      else {
        pages.push({
          key: `${block.chapter}:${block.page}`,
          index: block.page,
          chapter: block.chapter,
          blocks: [block],
        });
      }
    }
    return pages;
  });
  protected readonly headings = computed(() =>
    this.blocks().filter(block => block.kind === 'heading' || block.kind === 'chapter')
  );
  protected readonly total = computed(() =>
    this.chapters().reduce((sum, chapter) => sum + chapter.pages, 0)
  );
  protected readonly minutes = computed(() =>
    this.chapters().reduce((sum, chapter) => sum + chapter.minutes, 0)
  );
  protected readonly loading = signal(true);
  protected readonly loadedPages = signal(0);
  protected readonly settingsOpen = signal(false);
  protected readonly contentsOpen = signal(false);
  protected readonly contentsTab = signal<'contents' | 'bookmarks'>('contents');
  protected readonly switcherOpen = signal(false);
  protected readonly focusRead = signal(this.read(FOCUS_KEY) === '1');
  /** The first block at the top of the reading area, and how far down the text the reader is (0 to 1). */
  protected readonly shownBlock = signal(0);
  protected readonly progress = signal(0);
  protected readonly progressPercent = computed(() => Math.round(this.progress() * 100));

  protected readonly mode = signal<ReaderMode>(this.modern ? this.storedMode() : 'scroll');
  /** The window has room for two facing pages. */
  private readonly wide = signal(false);
  /** Pages turn one at a time or two by two, rather than scroll. */
  protected readonly paged = computed(() => this.mode() !== 'scroll');
  protected readonly spread = computed(() => this.wide() && this.mode() === 'book');
  protected readonly sheets = signal<BookSheet[]>([]);
  protected readonly textSheets = computed(
    () => this.sheets().filter(sheet => sheet.kind === 'text').length
  );
  /** The sheet shown, or in a two-page spread the one on the start side (the cover alone at 0). */
  protected readonly focus = signal(0);
  protected readonly turning = signal<BookSlot[] | null>(null);
  protected readonly slots = computed(() => this.turning() ?? this.restingSlots(this.focus()));
  protected readonly bookRtl = computed(() => {
    const text = this.blocks().filter(block => block.text && block.kind !== 'chapter');
    if (!text.length) return this.document.documentElement.dir === 'rtl';
    return text.filter(block => block.language === 'ar').length * 2 >= text.length;
  });
  protected readonly canBack = computed(() => this.focus() > 0);
  protected readonly canForward = computed(() => this.nextOf(this.focus()) < this.sheets().length);
  /** The block the reader is at, in either mode. */
  protected readonly hereBlock = computed(() => {
    if (this.mode() === 'scroll') return this.shownBlock();
    const sheet = this.sheets()[this.focus()];
    if (!sheet || sheet.kind === 'cover') return 0;
    if (sheet.kind !== 'text') return Math.max(0, this.blocks().length - 1);
    return sheet.fragments[0]?.block ?? 0;
  });
  protected readonly where = computed(() => {
    const block = this.blocks()[this.hereBlock()];
    const chapter = this.chapters()[block?.chapter ?? 0];
    return { page: (block?.page ?? 0) + 1, total: chapter?.pages ?? this.total() };
  });
  /** The heading or file the reader is in, for the contents list. */
  protected readonly currentHeading = computed(() => {
    const here = this.hereBlock();
    let current = -1;
    for (const heading of this.headings()) {
      if (heading.id > here) break;
      current = heading.id;
    }
    return current;
  });
  protected readonly bookmarks = signal<number[]>([]);
  protected readonly bookmarkList = computed(() => {
    const blocks = this.blocks();
    return this.bookmarks()
      .map(id => blocks[id])
      .filter((block): block is ReaderFlowBlock => !!block)
      .sort((a, b) => a.id - b.id);
  });
  /** The scrubber's value while it is dragged; null at rest. */
  protected readonly scrubbing = signal<number | null>(null);
  protected readonly scrubTicks = computed(() => {
    const sheets = this.sheets();
    const last = Math.max(1, sheets.length - 1);
    return this.chapters()
      .filter(chapter => chapter.index > 0)
      .map(chapter => sheets.findIndex(sheet => sheet.fragments[0]?.block === chapter.first))
      .filter(index => index > 0)
      .map(index => (index / last) * 100);
  });
  /** How thick the stacks of pages before and after the open page are. */
  protected readonly edges = computed(() => {
    const share = this.progress();
    const thick = (part: number): number => Math.max(1, Math.round(EDGE_MAX * part));
    return { before: thick(share), after: thick(1 - share) };
  });

  private readonly measureRef = viewChild<ElementRef<HTMLElement>>('measure');
  private readonly probeRef = viewChild<ElementRef<HTMLElement>>('probe');
  private readonly stageRef = viewChild<ElementRef<HTMLElement>>('stage');

  private stopped = false;
  private loadRun = 0;
  private urls: string[] = [];
  private scrollFrame = 0;
  private paginateTimer: ReturnType<typeof setTimeout> | undefined;
  private paginated = false;
  private pendingPaginate = false;
  private anchor: ReaderAnchor | null = null;
  private drag: BookDrag | null = null;
  private dragFrame = 0;
  private suppressClick = false;
  private lastPointer = 'mouse';
  private resize: ResizeObserver | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.stopped = true;
      cancelAnimationFrame(this.scrollFrame);
      cancelAnimationFrame(this.dragFrame);
      clearTimeout(this.paginateTimer);
      this.resize?.disconnect();
      this.revokePictures();
    });
    effect(() => {
      this.settings();
      this.spread();
      this.blocks();
      this.pictures();
      this.mode();
      if (!this.paged() || this.loading()) return;
      untracked(() => this.paginateSoon());
    });
    afterNextRender(() => {
      this.watchSize();
      if (!this.multiFile) void this.load(null);
    });
  }

  /** Opens the book on a file, or on every file one after the other. */
  protected choose(selection: string): void {
    this.chooserOpen.set(false);
    this.switcherOpen.set(false);
    this.store(FILE_KEY + this.contractKey(), selection);
    if (selection === this.selection() && !this.loading()) return;
    this.selection.set(selection);
    void this.load(selection);
  }

  protected toggleSwitcher(): void {
    this.settingsOpen.set(false);
    this.contentsOpen.set(false);
    this.switcherOpen.update(open => !open);
  }

  /** Leaves the chooser: back to the book when one is open, else out of the reader. */
  protected closeChooser(): void {
    if (this.chooserOpen() && this.selection() === null) {
      this.closed.emit();
      return;
    }
    this.chooserOpen.set(false);
    this.switcherOpen.set(false);
  }

  protected toggleFocusRead(): void {
    const on = !this.focusRead();
    this.focusRead.set(on);
    this.store(FOCUS_KEY, on ? '1' : '0');
  }

  protected isBookmarked(sheet: BookSheet): boolean {
    const first = sheet.fragments[0]?.block;
    return first !== undefined && this.bookmarks().includes(first);
  }

  protected toggleBookmark(sheet: BookSheet): void {
    const first = sheet.fragments[0]?.block;
    if (first === undefined) return;
    const list = this.bookmarks();
    const next = list.includes(first) ? list.filter(id => id !== first) : [...list, first];
    this.bookmarks.set(next);
    this.store(this.bookmarksKey(), JSON.stringify(next));
  }

  protected onScrub(value: string): void {
    this.scrubbing.set(Number(value));
  }

  protected endScrub(value: string): void {
    this.scrubbing.set(null);
    const target = this.normalize(Number(value));
    if (target !== this.focus()) this.jumpTo(target);
  }

  protected pictureOf(block: ReaderFlowBlock): string | null {
    return block.figure ? (this.pictures().get(block.figure.key) ?? null) : null;
  }

  protected chapterOf(block: ReaderFlowBlock): ReaderChapter | undefined {
    return this.chapters()[block.chapter];
  }

  protected fileOf(id: string): PdfReaderFile | undefined {
    return this.files.find(file => file.id === id);
  }

  protected bigger(step: 1 | -1): void {
    this.reading.setReader({ size: stepSize(this.settings().size, step) });
  }

  protected setSpacing(spacing: number): void {
    this.reading.setReader({ spacing });
  }

  protected setFont(font: ReaderFont): void {
    this.reading.setReader({ font });
  }

  protected setWidth(width: ReaderWidth): void {
    this.reading.setReader({ width });
  }

  protected toggleRelaxed(): void {
    this.reading.setReader({ relaxed: !this.settings().relaxed });
  }

  protected toggleSettings(): void {
    this.contentsOpen.set(false);
    this.settingsOpen.update(open => !open);
  }

  protected toggleContents(): void {
    this.settingsOpen.set(false);
    this.contentsOpen.update(open => !open);
  }

  /** Escape closes the settings first, and the reader view only on a second press. */
  protected closeSettings(event: Event): void {
    event.stopPropagation();
    this.settingsOpen.set(false);
    this.contentsOpen.set(false);
    if (this.switcherOpen() || this.chooserOpen()) this.closeChooser();
  }

  protected onEscape(): void {
    if (this.chooserOpen() || this.switcherOpen()) this.closeChooser();
    else if (this.settingsOpen() || this.contentsOpen()) {
      this.settingsOpen.set(false);
      this.contentsOpen.set(false);
    } else this.closed.emit();
  }

  protected onScroll(area: HTMLElement): void {
    cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = requestAnimationFrame(() => this.track(area));
  }

  protected matchPanel(): void {
    this.reading.followPanel();
  }

  protected setMode(mode: ReaderMode): void {
    if (mode === this.mode()) return;
    this.anchor = this.currentAnchor();
    this.cancelTurn();
    this.sheets.set([]);
    this.mode.set(mode);
    this.store(MODE_KEY, mode);
    if (mode === 'scroll') {
      const block = this.anchor?.block ?? 0;
      afterNextRender(() => this.scrollToBlock(block), { injector: this.injector });
    }
  }

  protected goToHeading(block: number): void {
    this.contentsOpen.set(false);
    if (this.mode() === 'scroll') {
      this.scrollToBlock(block);
      return;
    }
    const index = this.sheetOfAnchor({ block, offset: 0 });
    const target = this.normalize(index);
    const steps = Math.abs(target - this.focus()) / (this.spread() ? 2 : 1);
    if (steps <= 1) this.turnTo(target);
    else this.jumpTo(target);
  }

  protected fragmentText(fragment: ReaderFragment): string {
    return this.blocks()[fragment.block]?.text.slice(fragment.start, fragment.end) ?? '';
  }

  protected blockOf(fragment: ReaderFragment): ReaderFlowBlock | undefined {
    return this.blocks()[fragment.block];
  }

  protected isWhole(fragment: ReaderFragment): boolean {
    return fragment.end >= (this.blocks()[fragment.block]?.text.length ?? 0);
  }

  protected leafTransform(leaf: BookLeaf): string {
    return this.rotation(leaf, leaf.from, 0);
  }

  protected leafOpacity(leaf: BookLeaf): number {
    return this.spread() ? 1 : this.singleOpacity(leaf.from);
  }

  protected back(): void {
    if (this.canBack()) this.turnTo(this.previousOf(this.focus()));
  }

  protected forward(): void {
    if (this.canForward()) this.turnTo(this.nextOf(this.focus()));
  }

  protected backToDocument(): void {
    this.closed.emit();
  }

  protected onKey(event: KeyboardEvent): void {
    if (!this.paged() || this.settingsOpen() || this.contentsOpen()) return;
    if (this.chooserOpen() || this.switcherOpen()) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [role="radio"], [role="switch"]')) return;
    const onButton = !!target?.closest('button, a');
    const rtl = this.bookRtl();
    let step: 1 | -1 | 0 = 0;
    switch (event.key) {
      case 'ArrowRight':
        step = rtl ? -1 : 1;
        break;
      case 'ArrowLeft':
        step = rtl ? 1 : -1;
        break;
      case 'PageDown':
        step = 1;
        break;
      case 'PageUp':
        step = -1;
        break;
      case ' ':
        if (onButton) return;
        step = event.shiftKey ? -1 : 1;
        break;
      case 'Home':
        if (onButton) return;
        event.preventDefault();
        this.jumpTo(0);
        return;
      case 'End':
        if (onButton) return;
        event.preventDefault();
        this.jumpTo(this.normalize(this.sheets().length - 1));
        return;
      default:
        return;
    }
    event.preventDefault();
    if (step > 0) this.forward();
    else this.back();
  }

  protected onStageClick(event: MouseEvent): void {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, [data-no-turn]')) return;
    const selection = this.document.getSelection();
    if (selection && !selection.isCollapsed) return;
    if (this.lastPointer === 'mouse' && target?.closest('[data-block]')) return;
    const stage = this.stageRef()?.nativeElement;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const share = (event.clientX - rect.left) / rect.width;
    if (share > 1 / 3 && share < 2 / 3) return;
    const leftSide = share <= 1 / 3;
    if (leftSide !== this.bookRtl()) this.back();
    else this.forward();
  }

  protected onPointerDown(event: PointerEvent): void {
    this.lastPointer = event.pointerType;
    if (event.pointerType === 'mouse' || !event.isPrimary || this.turning()) return;
    this.drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      forward: null,
      progress: 0,
      samples: [{ x: event.clientX, time: event.timeStamp }],
    };
  }

  protected onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.samples.push({ x: event.clientX, time: event.timeStamp });
    if (drag.samples.length > 6) drag.samples.shift();
    if (drag.forward === null) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) {
        if (Math.abs(dy) > 16) this.drag = null;
        return;
      }
      const forward = dx < 0 !== this.bookRtl();
      if (forward ? !this.canForward() : !this.canBack()) {
        this.drag = null;
        return;
      }
      drag.forward = forward;
      (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
      if (this.instantTurns()) return;
      const target = forward ? this.nextOf(this.focus()) : this.previousOf(this.focus());
      this.turning.set(this.buildTurn(this.focus(), target));
    }
    const width = this.slotWidth();
    drag.progress = Math.min(1, Math.abs(dx) / Math.max(1, width * (this.spread() ? 1.6 : 1.2)));
    cancelAnimationFrame(this.dragFrame);
    this.dragFrame = requestAnimationFrame(() => this.paint(drag.progress));
  }

  protected onPointerUp(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) return;
    this.drag = null;
    cancelAnimationFrame(this.dragFrame);
    if (drag.forward === null) return;
    this.suppressClick = true;
    setTimeout(() => (this.suppressClick = false), 400);
    const target = drag.forward ? this.nextOf(this.focus()) : this.previousOf(this.focus());
    if (this.instantTurns()) {
      this.turnTo(target);
      return;
    }
    const first = drag.samples[0];
    const last = drag.samples[drag.samples.length - 1];
    const speed = (last.x - first.x) / Math.max(1, last.time - first.time);
    const along = drag.forward !== this.bookRtl() ? -speed : speed;
    const complete = event.type !== 'pointercancel' && (drag.progress > 0.33 || along > 0.4);
    const end = complete ? 1 : 0;
    const duration = Math.max(140, TURN_MS * Math.abs(end - drag.progress));
    void this.animate(drag.progress, end, duration).then(() => {
      if (complete) this.land(target);
      else this.turning.set(null);
    });
  }

  private async load(selection: ReaderSelection): Promise<void> {
    const run = ++this.loadRun;
    const stale = (): boolean => this.stopped || run !== this.loadRun;
    this.cancelTurn();
    this.loading.set(true);
    this.loadedPages.set(0);
    this.paginated = false;
    this.sheets.set([]);
    this.anchor = null;
    const fallback: ReadAloudLanguage = this.translate.currentLang === 'ar' ? 'ar' : 'en';
    const targets: (PdfReaderFile | null)[] =
      selection === ALL_FILES
        ? [...this.files]
        : [this.files.find(file => file.id === selection) ?? null];
    const blocks: ReaderFlowBlock[] = [];
    const chapters: ReaderChapter[] = [];
    const pictures = new Map<string, DocxBackground>();
    const asBook = targets.length > 1;
    for (const [index, target] of targets.entries()) {
      const read = await this.readFile(target, `f${index}`, () => stale());
      if (stale()) return;
      read.pictures.forEach((value, key) => pictures.set(key, value));
      const first = blocks.length;
      const name = target?.name ?? this.context?.fileName() ?? '';
      if (asBook) {
        blocks.push({
          id: blocks.length,
          kind: 'chapter',
          text: name,
          language: detectLanguage(name, fallback),
          page: 0,
          chapter: index,
        });
      }
      let lead = asBook;
      let words = 0;
      read.pages.forEach((pageBlocks, page) => {
        for (const block of pageBlocks) {
          const text = block.text;
          words += text ? text.split(/\s+/).length : 0;
          const isLead = lead && block.kind === 'paragraph' && text.length > 80;
          if (isLead) lead = false;
          blocks.push({
            ...block,
            id: blocks.length,
            language: detectLanguage(text || name, fallback),
            page,
            chapter: index,
            lead: isLead || undefined,
          });
        }
      });
      chapters.push({
        index,
        name,
        kind: target?.kind ?? null,
        pages: read.pages.length,
        minutes: Math.max(1, Math.round(words / WORDS_PER_MINUTE)),
        first,
      });
    }
    if (stale()) return;
    this.revokePictures();
    const urls = new Map<string, string>();
    pictures.forEach((value, key) => {
      const url = URL.createObjectURL(new Blob([value.data as BlobPart], { type: value.mime }));
      this.urls.push(url);
      urls.set(key, url);
    });
    this.pictures.set(urls);
    this.chapters.set(chapters);
    this.bookmarks.set(this.storedBookmarks());
    this.blocks.set(blocks);
    this.loading.set(false);
    if (this.mode() === 'scroll') {
      afterNextRender(() => this.scrollToBlock(0), { injector: this.injector });
    }
  }

  /**
   * One file's blocks: its PDF mapped with the PDF-to-Word converter; the document on screen when
   * no file is given or the file's PDF cannot be had; the page text alone when the converter fails.
   */
  private async readFile(
    file: PdfReaderFile | null,
    prefix: string,
    stale: () => boolean
  ): Promise<ReaderDocument> {
    let bytes: Uint8Array | null = null;
    try {
      const reader = await import('./reader-document');
      const source = file ? await file.source() : null;
      let pages;
      if (source) {
        bytes = await reader.bytesOfSource(source);
        pages = await reader.readSourcePages(bytes);
      } else {
        if (file && !file.current) return { pages: [], pictures: new Map(), pageSizes: [] };
        await this.engineReady(stale);
        const shown = await this.engine.shownPdfBytes();
        if (!shown) throw new Error('No bytes');
        bytes = shown;
        pages = await reader.readShownPages({
          bytes: shown,
          pageCount: this.engine.pagesCount(),
          pageSize: index => this.engine.pageSize(index),
          pageItems: index => this.engine.pageTextRuns(index),
        });
      }
      if (stale()) return { pages: [], pictures: new Map(), pageSizes: [] };
      this.loadedPages.update(done => done + pages.length);
      const fields = await reader.fieldBoxes(bytes).catch(() => []);
      const drawnOrder = await reader.drawnOrderPages(bytes);
      const mapped = reader.mapReaderDocument(pages, prefix, fields, drawnOrder);
      const missing = mapped.pages
        .map((blocks, index) => ({ blocks, index }))
        .filter(({ blocks }) => blocks[0]?.kind === 'scan')
        .map(({ index }) => index);
      if (!missing.length) return mapped;
      const scans = await reader.renderScans(bytes, missing).catch(() => new Map());
      const pictures = new Map(mapped.pictures);
      scans.forEach((picture, index) => pictures.set(`${prefix}:scan:${index}`, picture));
      return { ...mapped, pictures };
    } catch {
      if (file && !file.current) return { pages: [], pictures: new Map(), pageSizes: [] };
      return this.readEngineText(stale);
    }
  }

  private async engineReady(stale: () => boolean): Promise<void> {
    while (!this.engine.pagesCount() && !stale()) {
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }

  /** The page text of the document on screen, rebuilt line by line: the reader's own fallback. */
  private async readEngineText(stale: () => boolean): Promise<ReaderDocument> {
    await this.engineReady(stale);
    const raw: ReaderTextItem[][] = [];
    for (let index = 0; index < this.engine.pagesCount() && !stale(); index++) {
      raw.push((await this.engine.pageText(index)) as unknown as ReaderTextItem[]);
      this.loadedPages.set(index + 1);
    }
    const pages = reconstructPages(raw).map((blocks, index) =>
      blocks.length
        ? withDefinitionRows(blocks)
        : [
            {
              kind: 'scan' as const,
              text: '',
              figure: { key: `text:scan:${index}`, width: 0, height: 0, source: 'scan' as const },
            },
          ]
    );
    return { pages, pictures: new Map(), pageSizes: [] };
  }

  private revokePictures(): void {
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls = [];
  }

  private track(area: HTMLElement): void {
    const room = area.scrollHeight - area.clientHeight;
    this.progress.set(room > 0 ? Math.min(1, Math.max(0, area.scrollTop / room)) : 1);
    const line = area.getBoundingClientRect().top + area.clientHeight * 0.3;
    const atEnd = room > 0 && area.scrollTop >= room - 2;
    let shown = 0;
    for (const page of area.querySelectorAll<HTMLElement>('[data-reader-first]')) {
      if (!atEnd && page.getBoundingClientRect().top > line) break;
      shown = Number(page.dataset['readerFirst']);
    }
    this.shownBlock.set(shown);
  }

  private scrollToBlock(block: number): void {
    const element = this.host.nativeElement.querySelector(
      `.reader__scroll [data-block="${block}"]`
    );
    element?.scrollIntoView({ block: 'start' });
  }

  private watchSize(): void {
    if (typeof ResizeObserver === 'undefined') return;
    this.resize = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const wide = rect.width >= SPREAD_MIN_WIDTH && rect.height >= SPREAD_MIN_HEIGHT;
      if (wide !== this.wide()) {
        this.anchor = this.currentAnchor() ?? this.anchor;
        this.cancelTurn();
        if (this.mode() === 'book') this.sheets.set([]);
        this.wide.set(wide);
      } else if (this.paged()) this.paginateSoon();
    });
    this.resize.observe(this.host.nativeElement);
  }

  private paginateSoon(): void {
    clearTimeout(this.paginateTimer);
    this.paginateTimer = setTimeout(() => void this.paginate(), 120);
  }

  private async paginate(): Promise<void> {
    if (this.stopped || !this.paged() || this.loading()) return;
    if (this.turning() || this.drag) {
      this.pendingPaginate = true;
      return;
    }
    await this.document.fonts?.ready;
    const flow = this.measureRef()?.nativeElement;
    const probe = this.probeRef()?.nativeElement;
    if (!flow || !probe || this.stopped) return;
    const stage = this.stageRef()?.nativeElement;
    stage?.style.setProperty('--book-body-h', `${probe.clientHeight}px`);
    if (this.sheets().length) this.anchor = this.currentAnchor() ?? this.anchor;
    const pages = paginateFlow(flow, probe.clientHeight);
    const blocks = this.blocks();
    const chapters = this.chapters();
    const sectionOf = (block: number): string => {
      for (let at = block; at >= 0; at--) {
        const candidate = blocks[at];
        if (candidate?.kind === 'heading' || candidate?.kind === 'chapter') return candidate.text;
      }
      const chapter = chapters[blocks[block]?.chapter ?? 0];
      return chapter?.name ?? this.docName();
    };
    const lastBlock = blocks[blocks.length - 1];
    const sheets: BookSheet[] = [
      { kind: 'cover', fragments: [], number: 0, source: 0, chapter: 0, section: '' },
      ...pages.map((fragments, index) => {
        const first = blocks[fragments[0]?.block];
        return {
          kind: 'text' as const,
          fragments,
          number: index + 1,
          source: first?.page ?? 0,
          chapter: first?.chapter ?? 0,
          section: sectionOf(fragments[0]?.block ?? 0),
        };
      }),
    ];
    const end: BookSheet = {
      kind: 'end',
      fragments: [],
      number: 0,
      source: lastBlock?.page ?? 0,
      chapter: lastBlock?.chapter ?? 0,
      section: '',
    };
    if (this.spread() && sheets.length % 2 === 1) {
      sheets.push({ ...end, kind: 'blank' });
    }
    sheets.push(end);
    this.sheets.set(sheets);
    const target = this.normalize(this.anchor ? this.sheetOfAnchor(this.anchor) : 1);
    if (this.paginated) {
      this.focus.set(target);
      this.updateProgress();
      return;
    }
    this.paginated = true;
    if (this.instantTurns()) {
      this.focus.set(target);
      this.updateProgress();
      return;
    }
    this.focus.set(0);
    this.updateProgress();
    setTimeout(() => {
      if (!this.stopped && this.focus() === 0 && !this.turning()) this.turnTo(target, OPEN_MS);
    }, 380);
  }

  private sheetOfAnchor(anchor: ReaderAnchor): number {
    const sheets = this.sheets();
    if (anchor.block < 0) return 0;
    if (anchor.block >= this.blocks().length) return sheets.length - 1;
    const text = sheets
      .map((sheet, index) => ({ sheet, index }))
      .filter(({ sheet }) => sheet.kind === 'text');
    if (!text.length) return 0;
    const page = pageOfAnchor(
      text.map(({ sheet }) => sheet.fragments),
      anchor
    );
    return text[page]?.index ?? 0;
  }

  private currentAnchor(): ReaderAnchor | null {
    if (this.mode() === 'scroll') return { block: this.shownBlock(), offset: 0 };
    const sheet = this.sheets()[this.spread() && this.focus() === 0 ? 0 : this.focus()];
    if (!sheet) return null;
    if (sheet.kind === 'cover') return { block: -1, offset: 0 };
    if (sheet.kind !== 'text') return { block: this.blocks().length, offset: 0 };
    const first = sheet.fragments[0];
    return first ? { block: first.block, offset: first.start } : null;
  }

  private normalize(index: number): number {
    const last = Math.max(0, this.sheets().length - 1);
    const page = Math.min(Math.max(0, index), last);
    if (!this.spread() || page === 0) return page;
    return page % 2 === 1 ? page : page - 1;
  }

  private nextOf(focus: number): number {
    if (!this.spread()) return focus + 1;
    return focus === 0 ? 1 : focus + 2;
  }

  private previousOf(focus: number): number {
    if (!this.spread()) return focus - 1;
    return focus <= 1 ? 0 : focus - 2;
  }

  /** The two sheets of a spread: start side, end side. The cover lies alone on the end side. */
  private spreadOf(focus: number): [number | null, number | null] {
    const count = this.sheets().length;
    const at = (index: number): number | null => (index >= 0 && index < count ? index : null);
    return focus === 0 ? [null, at(0)] : [at(focus), at(focus + 1)];
  }

  private restingSlots(focus: number): BookSlot[] {
    if (!this.spread()) return [{ pos: 'single', sheet: focus, leaf: null, cast: false }];
    const [start, end] = this.spreadOf(focus);
    return [
      { pos: 'start', sheet: start, leaf: null, cast: false },
      { pos: 'end', sheet: end, leaf: null, cast: false },
    ];
  }

  private buildTurn(from: number, to: number): BookSlot[] {
    const forward = to > from;
    if (!this.spread()) {
      const leaf: BookLeaf = forward
        ? { front: from, back: null, origin: 'start', towardsStart: true, from: 0, to: 180 }
        : { front: to, back: null, origin: 'start', towardsStart: true, from: 180, to: 0 };
      return [{ pos: 'single', sheet: forward ? to : from, leaf, cast: true }];
    }
    const [a0, a1] = this.spreadOf(from);
    const [b0, b1] = this.spreadOf(to);
    if (forward) {
      return [
        { pos: 'start', sheet: a0, leaf: null, cast: false },
        {
          pos: 'end',
          sheet: b1,
          leaf: { front: a1, back: b0, origin: 'start', towardsStart: true, from: 0, to: 180 },
          cast: true,
        },
      ];
    }
    return [
      {
        pos: 'start',
        sheet: b0,
        leaf: { front: a0, back: b1, origin: 'end', towardsStart: false, from: 0, to: 180 },
        cast: true,
      },
      { pos: 'end', sheet: a1, leaf: null, cast: false },
    ];
  }

  private turnTo(target: number, duration = TURN_MS): void {
    const to = this.normalize(target);
    const from = this.focus();
    if (to === from || this.turning() || !this.sheets().length) return;
    if (this.instantTurns()) {
      this.jumpTo(to);
      return;
    }
    this.turning.set(this.buildTurn(from, to));
    afterNextRender(() => void this.animate(0, 1, duration).then(() => this.land(to)), {
      injector: this.injector,
    });
  }

  /** Shows a page at once: no turn, a short fade where motion is allowed. */
  private jumpTo(target: number): void {
    this.cancelTurn();
    this.land(this.normalize(target));
    if (this.motionReduced()) return;
    const stage = this.stageRef()?.nativeElement.querySelector('.book__spread');
    stage?.animate?.([{ opacity: 0.25 }, { opacity: 1 }], {
      duration: FADE_MS,
      easing: 'ease-out',
    });
  }

  private land(target: number): void {
    this.turning.set(null);
    this.focus.set(target);
    this.updateProgress();
    if (this.pendingPaginate) {
      this.pendingPaginate = false;
      this.paginateSoon();
    }
  }

  private cancelTurn(): void {
    this.drag = null;
    if (!this.turning()) return;
    this.turning.set(null);
  }

  private updateProgress(): void {
    const last = Math.max(1, this.sheets().length - 1);
    this.progress.set(Math.min(1, this.focus() / last));
  }

  private slotWidth(): number {
    return (
      this.stageRef()?.nativeElement.querySelector<HTMLElement>('.book__slot')?.clientWidth ?? 360
    );
  }

  private rotation(leaf: BookLeaf, angle: number, width: number): string {
    if (this.mode() === 'contract') {
      const height = this.stageRef()?.nativeElement.querySelector('.book__slot')?.clientHeight;
      const depth = Math.max(1400, (height || 800) * 2.4);
      return `perspective(${Math.round(depth)}px) rotateX(${angle.toFixed(2)}deg)`;
    }
    const sign = (leaf.towardsStart ? -1 : 1) * (this.bookRtl() ? -1 : 1);
    const depth = Math.max(1200, (width || this.slotWidth()) * 2.6);
    return `perspective(${Math.round(depth)}px) rotateY(${(sign * angle).toFixed(2)}deg)`;
  }

  private singleOpacity(angle: number): number {
    return Math.min(1, Math.max(0, (180 - angle) / 72));
  }

  private frame(leaf: BookLeaf, t: number, width: number) {
    const angle = leaf.from + (leaf.to - leaf.from) * t;
    const shade = 0.5 * Math.sin((Math.PI * angle) / 180);
    return {
      transform: this.rotation(leaf, angle, width),
      opacity: this.spread() ? 1 : this.singleOpacity(angle),
      shade,
      cast: shade * 0.9,
    };
  }

  private turnElements() {
    const stage = this.stageRef()?.nativeElement;
    const leafElement = stage?.querySelector<HTMLElement>('.book__leaf');
    const leaf = this.turning()?.find(slot => slot.leaf)?.leaf;
    if (!stage || !leafElement || !leaf) return null;
    return {
      leaf,
      element: leafElement,
      width: leafElement.clientWidth,
      faces: [...leafElement.querySelectorAll<HTMLElement>('.book__face')],
      shades: [...leafElement.querySelectorAll<HTMLElement>('.book__shade')],
      cast: stage.querySelector<HTMLElement>('.book__cast'),
    };
  }

  private paint(t: number): void {
    const parts = this.turnElements();
    if (!parts) return;
    const frame = this.frame(parts.leaf, t, parts.width);
    parts.element.style.transform = frame.transform;
    for (const face of parts.faces) face.style.opacity = String(frame.opacity);
    for (const shade of parts.shades) shade.style.opacity = String(frame.shade);
    if (parts.cast) parts.cast.style.opacity = String(frame.cast);
  }

  private animate(from: number, to: number, duration: number): Promise<void> {
    const parts = this.turnElements();
    if (!parts || typeof parts.element.animate !== 'function') return Promise.resolve();
    const steps = 8;
    const frames = Array.from({ length: steps + 1 }, (_, index) => {
      const t = from + ((to - from) * index) / steps;
      return { offset: index / steps, ...this.frame(parts.leaf, t, parts.width) };
    });
    const timing: KeyframeAnimationOptions = { duration, easing: TURN_EASE, fill: 'forwards' };
    const animations = [
      parts.element.animate(
        frames.map(({ offset, transform }) => ({ offset, transform })),
        timing
      ),
      ...parts.faces.map(face =>
        face.animate(
          frames.map(({ offset, opacity }) => ({ offset, opacity })),
          timing
        )
      ),
      ...parts.shades.map(shade =>
        shade.animate(
          frames.map(({ offset, shade: opacity }) => ({ offset, opacity })),
          timing
        )
      ),
    ];
    if (parts.cast) {
      animations.push(
        parts.cast.animate(
          frames.map(({ offset, cast }) => ({ offset, opacity: cast })),
          timing
        )
      );
    }
    return Promise.all(animations.map(animation => animation.finished))
      .then(() => undefined)
      .catch(() => undefined);
  }

  private motionReduced(): boolean {
    const motion = this.document.documentElement.dataset['motion'];
    if (motion === 'reduce') return true;
    if (motion === 'full') return false;
    return !!this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  private contrastOn(): boolean {
    const contrast = this.document.documentElement.getAttribute('data-contrast');
    return contrast !== null && contrast !== 'off' && contrast !== 'none';
  }

  /** Reduced motion and the contrast themes change pages without the turning leaf. */
  private instantTurns(): boolean {
    return this.motionReduced() || this.contrastOn();
  }

  private storedMode(): ReaderMode {
    const saved = this.read(MODE_KEY) as ReaderMode | null;
    return saved && READER_MODES.includes(saved) ? saved : 'contract';
  }

  /** The contract the reader is open on, for what it remembers per contract. */
  private contractKey(): string {
    return this.reference || this.context?.fileName() || '';
  }

  /** The file chosen last time on this contract, or the one on screen. */
  private storedFile(): string {
    const saved = this.read(FILE_KEY + this.contractKey());
    if (saved === ALL_FILES || this.files.some(file => file.id === saved)) return saved!;
    return this.files.find(file => file.current)?.id ?? this.files[0]?.id ?? ALL_FILES;
  }

  private bookmarksKey(): string {
    return `${BOOKMARKS_KEY}${this.contractKey()}:${this.selection() ?? ''}`;
  }

  private storedBookmarks(): number[] {
    try {
      const value = JSON.parse(this.read(this.bookmarksKey()) ?? '[]') as unknown;
      return Array.isArray(value) ? value.filter((id): id is number => typeof id === 'number') : [];
    } catch {
      return [];
    }
  }

  private read(key: string, storage = this.document.defaultView?.localStorage): string | null {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private store(
    key: string,
    value: string,
    storage = this.document.defaultView?.localStorage
  ): void {
    try {
      storage?.setItem(key, value);
    } catch {
      /* storage can be blocked; the reader works without it */
    }
  }
}
