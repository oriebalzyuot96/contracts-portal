import { t } from './i18n';
import { Editor, ObjectRef, PageRange } from './editor';
import type { PlaceholderSyntax } from './placeholders';
import {
  Draw,
  drawKey,
  FlowLayout,
  FontSpec,
  Line,
  LayoutEngine,
  LayoutResult,
  Page,
  resetMeasurements,
  Seg,
  strongDirection,
  Turn,
} from './layout';
import { numShellKey, patchNum, takeNum } from './line-number-view';
import { changedSince, Inline, Paragraph, paragraphLength, Pos, revToken, samePos, Table, walkParagraphs } from './model';
import { tableHtml, tableText } from './table-clipboard';
import { foldableHeadings, foldedParagraphs, hiddenByFolds } from './fold-state';
import { FieldStore } from './field-store';
import { DEFAULT_FIELD_TEXTS, FieldTexts } from './field-texts';
import {
  detectCue,
  displayValue,
  DRAWN_TYPES,
  FIELD_META,
  FieldType,
  Guide,
  isFilled,
  multiValues,
  overlaps,
  SignatureField,
  snap,
} from './fields';
import { Border, BorderSet } from './styles';
import { diagonalStroke, diagonalSvgUrl, isPlainStroke } from './cell-diagonal';
import { TATWEEL } from './text-fit';
import { effectsCss } from './text-effects';
import { withTransparency } from './char-format';
import { MARK_GLYPHS } from './special-chars';
import { ptToPx, pxToPt } from './xml';
import { isTextBox } from './objects';
import { objectHidden, objectName } from './object-names';
import {
  HUGE_DOC_PAGES,
  IDLE_LAYOUT_AFTER_MS,
  IDLE_LAYOUT_TIMEOUT_MS,
  MEGA_DOC_PARAGRAPHS,
  OPEN_LAYOUT_MIN_PAGES,
} from '../../shared/doc-scale.constants';
import {
  Cancel,
  nextTask,
  ScheduleSlot,
  scheduleAfter,
  scheduleAfterIdle,
  scheduleFrame,
  TaskSlicer,
} from '../core/utils/schedule.util';
import { pagesToMaterialize } from './view-page-materialize';
import { EXPORT_FLUSH_EVERY } from '../../shared/doc-scale.constants';
import { ThumbRailWatch } from '../core/models/thumb-rail.models';
import {
  THUMBS_FILL_BUDGET_MS,
  THUMBS_IDLE_MS,
  THUMBS_IDLE_TIMEOUT_MS,
} from '../core/constants/thumbnails.constants';
import { TableTools, type TableToolTexts } from './table-tools';
import { TableSelection } from './table-selection';
import { PageWarmer } from './page-warm';
import { inlinePicture, objectElement, stackOrder } from './object-render';
import { ObjectTools } from './object-tools';
import { edgeScroll } from './edge-scroll';
import { joinTouching } from './selection-rects';
import { safeLink } from './safe';
import { installLayoutProbe, layoutCheckWanted, layoutDiff } from './layout-check';
import { Ruler, RulerFrame } from './ruler';
import { ReadAidOptions, ReadAids } from './read-aids';
import { DocView, flowFor, multiPageScale, pagesPerRow, Reading, readScale, textWidthScale } from './view-modes';
import { blockCopy, blockKey, blockPaste, clearBlockMarks, startBlock } from './view-block';
import { systemClipboard } from './system-clipboard';
import { pageBackgroundCss } from './page-fill';
import { showPartEdges } from './part-edges';
import { prefersReducedMotion } from '../core/utils/theme-transition.util';
import { LockRefusal, lockRefusal } from './control-locks';
import { ViewMode } from './view.enum';
import { mathSegment } from './math-render';

export { ViewMode };

/** Shortest sideways drag that turns a page in read mode, in screen pixels. */
const SWIPE_MIN = 48;
/** What copied drawing objects put on the system clipboard as text: the object replacement character. */
const OBJECT_MARK = '￼';
/** How far right and down a pasted floating object lands from the one it copies, as in Word. */
const PASTE_SHIFT_PX = 16;

/** The view of each editor whose text box last had the keyboard, when the document is split. */
const focusedViews = new WeakMap<Editor, EditorView>();

interface PageView {
  /** Sized box in the page stack; the page node is attached only while the page is drawn. */
  holder: HTMLElement;
  el: HTMLElement;
  content: HTMLElement;
  overlay: HTMLElement;
  key: string;
  /** Page key the spelling marks were drawn for. */
  spellKey: string;
  /** The page's .dx-line elements, kept from the last render so edits don't query every page. */
  lineEls: HTMLElement[];
  /**
   * Elements drawn by the last render, reused by the next one: a line's element while its laid-out
   * line is the same object (a changed paragraph is laid out into new lines), others by draw key.
   */
  drawn: {
    lines: Map<Line, { el: HTMLElement; shell: string; css: string }>;
    others: Map<string, HTMLElement[]>;
  };
  /** Page key and story the line dimming was last set for (keys are long: compared, never joined). */
  dimmed: { key: string; story: string | null } | null;
  /** A newer layout of the page, drawn when the page is needed or comes near the viewport. */
  pending: Page | null;
  /** Page size and zoom the holder was last sized for. */
  sized: { w: number; h: number; scale: number } | null;
  /** Page colour last written to the page, '' for the theme's paper. */
  paper?: string;
  /** Flow break last written to the holder. */
  flowBreak?: string;
  /** The spelling marks in the overlay. */
  spellMarks: HTMLElement[];
}

/** One line's element measured once, for several caret positions on it. */
interface LineProbe {
  rect: DOMRect;
  spans: { el: HTMLElement; a: number; b: number }[];
}

/** Top and height, in client pixels, of the caret within its line. */
interface CaretSpan {
  top: number;
  height: number;
}

/** The inputs of one field box, compared to tell whether the box on the page is still right. */
interface FieldInput {
  f: SignatureField;
  overlay: HTMLElement;
  key: string;
}

/** The field boxes drawn and what they were drawn from. */
interface FieldPrint {
  texts: unknown;
  shown: FieldInput[];
  boxes: HTMLElement[];
}

/** A mark box, measured before any box is written so the measuring forces no extra layout. */
interface MarkBox {
  overlay: HTMLElement;
  css: string;
}

/** A range whose marks wait for pages not drawn yet; `painted` holds the pages that have them. */
interface PendingRange {
  a: Pos;
  b: Pos;
  /** Indexes of the paragraphs of `a` and `b` in `list`. */
  from: number;
  to: number;
  lines: Map<number, LineRef[]>;
  list: Paragraph[];
  painted: Set<number>;
}

/** Adds a line to a paragraph's list, keeping the list in page order. */
function addRef(map: Map<number, LineRef[]>, pid: number, ref: LineRef) {
  const list = map.get(pid);
  if (!list) return void map.set(pid, [ref]);
  let at = list.length;
  while (at > 0 && list[at - 1].page > ref.page) at--;
  list.splice(at, 0, ref);
}

/** A body or story line on a page; its element is drawn on first use when the page is pending. */
class LineRef {
  constructor(
    readonly page: number,
    readonly draw: Extract<Draw, { t: 'line' }>,
    private readonly n: number,
    private readonly owner: { lineEl(page: number, n: number): HTMLElement }
  ) {}

  get el(): HTMLElement {
    return this.owner.lineEl(this.page, this.n);
  }
}

export interface ViewEvents {
  selection(): void;
  document(): void;
  fields(selected: string | null): void;
  fieldClick?(id: string): void;
  menu?(x: number, y: number, page: number, ptX: number, ptY: number): void;
  /** Right click, long press, the menu key or Shift+F10 on the text. */
  textMenu?(x: number, y: number): void;
  /** Right click or long press on a drawing object, which is then selected. */
  objectMenu?(x: number, y: number): void;
  scroll?(page: number): void;
  /** A long document's layout went on in the background: pages laid out so far, and whether it is done. */
  layout?(pages: number, done: boolean): void;
  /** The page area changed size (window, panels, rails); called once per frame at most. */
  resized?(): void;
  /** A pointer gesture that placed the caret or a selection has ended. */
  selectionEnd?(): void;
  /** Lets the app take a key first, in every mode; true when it was used. */
  shortcut?(e: KeyboardEvent): boolean;
  /** The mouse moved over commented text (its body position) or left it (null). */
  hover?(pos: Pos | null): void;
  /** A click landed on a content control (check box, list, date); the caret is inside it. */
  control?(rect: DOMRect): void;
  /** A change was refused because it would delete or edit a locked content control (w:lock). */
  locked?(reason: LockRefusal): void;
  /** The user typed where the text can't change in this mode. */
  readOnly?(): void;
  /** Overtype was switched with the Insert key: true while typing replaces the text after the caret. */
  overtype?(on: boolean): void;
  /**
   * A picture file was dropped on the pages (the caret moved to the drop point, `at` is that point
   * in page pixels) or pasted with no text beside it (`at` is null). The app inserts it.
   */
  picture?(file: File, at: { x: number; y: number } | null): void;
  /** An equation was double-clicked; it is selected, for the app to open its editor. */
  equation?(): void;
}

/** The first picture file of a drop or paste. */
function pictureFile(data: DataTransfer | null): File | null {
  return Array.from(data?.files ?? []).find(f => f.type.startsWith('image/')) ?? null;
}

/** While dragging, only the kinds of the files are known, not the files. */
function draggingPicture(data: DataTransfer | null): boolean {
  return Array.from(data?.items ?? []).some(i => i.kind === 'file' && i.type.startsWith('image/'));
}

/** A spot in the body, in the scroll content coordinates of the view's host. */
/** Someone else's caret and selection in the body, for drawPeers. */
export interface PeerMark {
  /** Colour slot from 1 to the collaboration palette's size. */
  slot: number;
  name: string;
  anchor: Pos;
  focus: Pos;
  /** Milliseconds until the name flag starts fading; negative when it should already be fading or gone. */
  fadeIn: number;
}

export interface Anchor {
  page: number;
  top: number;
  bottom: number;
  x: number;
  pageLeft: number;
  pageRight: number;
}

/** Width of a page card in the thumbnail rail, in CSS pixels. */
const THUMB_WIDTH = 116;
/** Number + margin around a card's paper, so a window of cards keeps the rail's scroll height. */
const THUMB_CARD_EXTRA = 48;
/** Cards kept around the current page and the rail's midpoint on a long document. */
const THUMB_WINDOW = 18;
/** A card's paper, gap and number, without its padding and margin: the size it keeps while skipped. */
const THUMB_CONTENT_EXTRA = 22;

/** How many cards sit in one row of a rail: 1 for the stacked rail, more for the Pages grid. */
function thumbColumns(rail: HTMLElement): number {
  const tracks = getComputedStyle(rail).gridTemplateColumns;
  return tracks && tracks !== 'none' ? Math.max(1, tracks.split(' ').length) : 1;
}

function thumbContentHeight(p: { width: number; height: number }): number {
  return Math.round((p.height * THUMB_WIDTH) / p.width) + THUMB_CONTENT_EXTRA;
}

/**
 * Puts `nodes` as the children of `parent` in this order, moving only the ones out of place. A
 * card taken out and put back loses the size `content-visibility: auto` remembered for it, so
 * re-appending every card on each scroll frame would shrink the rail under the scrollbar.
 */
function placeInOrder(parent: HTMLElement, nodes: readonly HTMLElement[]): void {
  let at: ChildNode | null = parent.firstChild;
  for (const node of nodes) {
    if (node === at) at = at.nextSibling;
    else parent.insertBefore(node, at);
  }
  while (at) {
    const next = at.nextSibling;
    at.remove();
    at = next;
  }
}

/** Owns the page DOM, caret, selection overlay and all pointer and keyboard input. */
export class EditorView {
  private layoutEngine: LayoutEngine;
  /** End of the revision log at the last layout, for the paragraphs the next one has to look at. */
  private layoutToken: number | null = null;
  private result: LayoutResult = { pages: [] };
  private pages: PageView[] = [];
  private lines = new Map<number, LineRef[]>();
  /** Body lines, also while a header or note is edited, for comment anchors. */
  private bodyLines = new Map<number, LineRef[]>();
  /**
   * First body page of each paragraph, from the layout draws. Comment anchors and a table of
   * contents read this instead of scanning every page; pending pages stay in it without LineRefs.
   */
  private paraPage = new Map<number, number>();
  /** Each page's lines as indexed, with the page layout and story they were indexed for. */
  private pageRefs: {
    page: Page;
    story: string | null;
    storyPage: number;
    all: LineRef[];
    ordered: LineRef[];
    /** Body paragraph ids that start or continue on this page, for the O(1) para→page map. */
    pids: number[];
    /** LineRefs are in `all` / `ordered`; pending far pages keep only `pids` until they are needed. */
    indexed: boolean;
  }[] = [];
  private input: HTMLTextAreaElement;
  private caret: HTMLElement;
  private pagesEl: HTMLElement;

  /** The element the pages are drawn in. */
  get pagesHost(): HTMLElement {
    return this.pagesEl;
  }

  private dragging = false;
  /** The mouse is over commented text. */
  private hovering = false;
  /** A text pointer gesture is in progress, for the selection end event. */
  private pointing = false;
  private goalX: number | null = null;
  /** Set by End on a wrapped line: this position is drawn at that line's end. */
  private lineEnd: Pos | null = null;
  private composition: { start: Pos; length: number } | null = null;
  /** Bumped on each edit so idle layout and page drain pause while keys are queued. */
  private editEpoch = 0;
  private lastEditAt = 0;
  /** Ctrl+Shift+V was pressed: the paste event it lets through inserts plain text. */
  private plainPaste = false;
  /**
   * The thumbnail rails on screen (the page rail and the Navigation pane's Pages tab), each with the
   * observer that draws the cards near its viewport and the one that gives back the page copies of
   * cards scrolled far out of it, and the pending copy of its changed pages: each rail keeps its own,
   * so drawing one rail does not cancel the other's.
   */
  private readonly thumbRails = new Map<HTMLElement, ThumbRailWatch>();
  /** The page background each thumbnail card was last given, kept here as a picture fill can be a long data URL. */
  private readonly thumbPaper = new WeakMap<HTMLElement, string>();
  /** Pages drawn since spelling was last brought up to date. */
  /** Positions of a paragraph list's paragraphs, for the list `editor.paragraphs()` last gave. */
  private paraIndex: { list: Paragraph[]; at: Map<number, number> } | null = null;
  /** Page tops and running bottoms for finding the pages near the viewport; dropped on each layout. */
  private pageTops: {
    pages: Page[];
    scale: number;
    perRow: number;
    gap: number;
    skip: number;
    top: Float64Array;
    reach: Float64Array;
  } | null = null;
  /** The layout is being stepped up to the caret's paragraph. */
  private steppingLayout = false;
  /**
   * Set by a paste: the caret at the end of the pasted text is drawn by the background layout steps
   * when they reach it, so a long paste is not laid out in one task. A key press clears it.
   */
  private lazyCaret = false;
  /** The deferred caret is scrolled into view when it is drawn. */
  private lazyFollow = false;
  private stopDrain: Cancel = () => undefined;
  /** Lays pages out ahead of the scroll in short documents, so entering a page costs no layout. */
  private readonly warmer = new PageWarmer();
  private stopLayout: Cancel = () => undefined;
  /** Coalesces layout resumes in one frame during edit bursts (SuperDoc-style scheduler). */
  private readonly layoutResume = new ScheduleSlot();
  /** When set, background pagination runs in slices until this page exists (go-to-page). */
  private layoutPriorityPage: number | null = null;
  /** First open: layout quickly until the viewport window is filled, then idle-throttle. */
  private openLayoutBurst = false;
  /** The layout was paused at the last step, so the host hears when it is done. */
  private layoutSteps = false;
  private stopScrollDraw: Cancel = () => undefined;
  private stopScrollSettle: Cancel = () => undefined;
  private scale = 1;
  private lastPointer = { time: 0, count: 0, x: 0, y: 0 };
  private clipboard: { text: string; slice: Inline[][]; objects?: boolean; table?: Table; cells?: boolean } | null = null;
  private touchMode = false;
  /** Page whose copy of a repeated header or footer is being edited. */
  private storyPage = 0;
  /** Scrolls the pages while a text selection is dragged to their top or bottom edge. */
  private selectScroll: ReturnType<typeof edgeScroll> | null = null;
  private selectedField: string | null = null;
  readonly store: FieldStore;
  mode: ViewMode = ViewMode.Edit;
  /** Pointer places and selects fields instead of text. */
  fieldMode = false;
  snapping = true;
  painter: string | null = null;
  /** Words and glyphs drawn on placed fields; the app gives translated ones. */
  fieldTexts: FieldTexts = DEFAULT_FIELD_TEXTS;
  /** Names of the tools a table shows under the pointer. */
  tableTexts: TableToolTexts = {
    select: 'Select table',
    remove: 'Delete table',
    selectRow: 'Select row',
    selectColumn: 'Select column',
    addRow: 'Row after',
    addColumn: 'Column after',
  };
  private tableSelection?: TableSelection;
  /** Width kept free beside the pages for comment balloons; fit-to-width leaves it out. */
  gutter = 0;
  /**
   * Restrict editing: whether text between two positions may change (true or false), or null to
   * follow the mode. Set while a document's protection is enforced.
   */
  gate: ((from: Pos, to: Pos) => boolean | null) | null = null;
  /**
   * Co-editing: false when text between two positions sits in a block someone else is editing.
   * Checked before `gate`, and only ever takes editing away.
   */
  lockGate: ((from: Pos, to: Pos) => boolean) | null = null;
  /** Spelling test for a word; null when spell check is off. */
  spell: ((word: string) => boolean) | null = null;
  private frame = 0;
  private disposers: (() => void)[] = [];
  /** Selected drawing objects, their frames and handles. */
  readonly objects: ObjectTools;
  private readonly ruler: Ruler;
  private readonly rulerGuide = el('div', 'dx-ruler-guide');
  /** Page the ruler was last drawn for, which shows its drag guide. */
  private rulerPage = 0;
  private docView: DocView = DocView.Print;
  /** Read mode, with the way out and the zoom to return to. */
  private reading: (Reading & { leave: () => void; scaleBefore: number }) | null = null;
  /** Multiple Pages: pages stand side by side, as many as fit across. */
  private multi = false;
  private book = false;
  private tight = false;
  /** Side to Side page movement: the pages stand in one row and scroll sideways. */
  private side = false;
  /** Client x of the last press, which tells the pages of a row apart. */
  private pointerX = 0;
  private readAids: ReadAids | null = null;
  /** Split window: the view this one shares its layout with; null for the main view. */
  private readonly lead: EditorView | null;
  /** Split window: the other panes showing this view's layout. */
  private peers: EditorView[] = [];

  /**
   * With `lead`, the view is a second pane of a split window: it draws the lead's layout (no second
   * layout pass), has its own scroll position, caret element and text box, and edits the same Editor.
   * Only the lead listens to the editor's changes; it redraws its panes after each one.
   */
  constructor(
    private host: HTMLElement,
    readonly editor: Editor,
    private events: ViewEvents,
    lead: EditorView | null = null
  ) {
    this.lead = lead;
    this.store = new FieldStore(
      editor.doc,
      editor,
      p => this.pageSizePt(p),
      () => this.pageCount
    );
    this.store.onChange = () => {
      this.renderFields();
      this.events.fields(this.selectedField);
      this.events.document();
    };
    this.layoutEngine = new LayoutEngine(editor.doc);
    this.layoutEngine.setPlaceholderSyntax(editor.placeholderSyntax);
    host.replaceChildren();
    this.pagesEl = el('div', 'dx-pages');
    host.appendChild(this.pagesEl);
    this.ruler = new Ruler({
      frame: () => this.rulerFrame(),
      setIndents: f => this.editable && this.editor.setParagraphFormat(f),
      setTabs: stops => this.editable && this.editor.setTabs(stops),
      setMargin: (side, twips, group) => this.setRulerMargin(side, twips, group),
      guide: x => this.showRulerGuide(x),
    });
    host.insertBefore(this.ruler.el, this.pagesEl);
    this.input = document.createElement('textarea');
    this.input.className = 'dx-input';
    this.input.setAttribute('autocapitalize', 'off');
    this.input.setAttribute('autocomplete', 'off');
    this.input.setAttribute('spellcheck', 'false');
    this.input.dataset['testid'] = 'editor-input';
    this.caret = el('div', 'dx-caret');
    this.objects = new ObjectTools({
      editor,
      pages: this.pagesEl,
      scale: () => this.scale,
      hit: (x, y) => this.hit(x, y),
      editable: () => this.editable,
      enterShape: (e, at) => this.enterShape(e, at),
      focus: () => this.focus(),
      changed: () => this.events.selection(),
      anchorOn: (pageEl, y) => this.anchorOn(pageEl, y),
    });
    const tableTools = new TableTools({
      editor,
      pages: this.pagesEl,
      scale: () => this.scale,
      editable: () => this.editable,
      hit: (x, y) => this.hit(x, y),
      copyTable: (id, cut) => void this.copyTable(id, cut),
      heldTable: () => this.heldTable,
      focus: () => this.focus(),
      texts: () => this.tableTexts,
      picked: () => this.tableSelection?.pin(),
    });
    this.disposers.push(() => tableTools.dispose());
    this.tableSelection = new TableSelection({ editor, pages: this.pagesEl });
    this.disposers.push(() => this.tableSelection?.dispose());
    if (!lead) editor.onChange = () => this.afterChange();
    this.bind();
    if (!lead && layoutCheckWanted()) {
      installLayoutProbe({
        editor,
        check: () => layoutDiff(editor.doc, this.result),
        work: () => this.layoutEngine.lastWork,
      });
      this.disposers.push(() => installLayoutProbe(null));
    }
    let sizeFrame: Cancel | null = null;
    let reflow: Cancel | null = null;
    const sizes = new ResizeObserver(() => {
      sizeFrame?.();
      sizeFrame = scheduleFrame(() => {
        // A flowing view is laid out again once the size settles, not on every frame of a resize.
        if (this.docView === DocView.Web || this.reading) {
          reflow?.();
          reflow = scheduleAfter(() => {
            reflow = null;
            this.applyFlow();
          }, RESIZE_SETTLE_MS);
        }
        this.ruler.update();
        this.events.resized?.();
      });
    });
    sizes.observe(host);
    this.disposers.push(
      () => sizes.disconnect(),
      () => sizeFrame?.(),
      () => reflow?.()
    );
    lead?.syncPeer(this);
    this.renderAll();
    // Browsers without the font loading API have nothing to wait for; a pane is redrawn by its lead.
    const fonts: FontFaceSet | undefined = document.fonts;
    if (!lead && fonts && fonts.status !== 'loaded') {
      fonts.ready.then(() => {
        // Lines are broken again only when the loaded fonts really measure differently.
        if (resetMeasurements()) this.layoutEngine.invalidate();
        this.renderAll();
      });
    }
  }

  dispose() {
    scratch?.setStart(document, 0);
    scratch?.collapse(true);
    [...this.peers].forEach(p => p.dispose());
    if (this.lead) this.lead.peers = this.lead.peers.filter(p => p !== this);
    if (focusedViews.get(this.editor) === this) focusedViews.delete(this.editor);
    if (!this.lead) this.editor.onChange = () => undefined;
    for (const rail of [...this.thumbRails.keys()]) this.releaseThumbs(rail);
    this.readAids?.dispose();
    this.disposers.forEach(d => d());
    this.stopDrain();
    this.stopLayout();
    this.stopScrollDraw();
    this.stopScrollSettle();
    this.warmer.cancel();
    cancelAnimationFrame(this.frame);
  }

  // ---- view modes and split window ----

  /** The scrolling element the pages are drawn in. */
  get hostElement(): HTMLElement {
    return this.host;
  }

  get viewKind(): DocView {
    return this.docView;
  }

  get bookView(): boolean {
    return this.book;
  }

  get tightPages(): boolean {
    return this.tight;
  }

  get multiPage(): boolean {
    return this.multi;
  }

  get sideToSide(): boolean {
    return this.side;
  }

  get isReading(): boolean {
    return !!this.reading;
  }

  /** Read mode turns its pages right to left. */
  get readingRtl(): boolean {
    return !!this.reading?.rtl;
  }

  /** The panes drawing this view's layout, for split window. */
  get panes(): readonly EditorView[] {
    return this.peers;
  }

  /** Print layout, web layout or draft view; the caret and selection stay where they were. */
  setDocView(view: DocView): void {
    if (this.lead) return this.lead.setDocView(view);
    this.docView = view;
    this.pagesEl.dataset['view'] = view;
    if (view !== DocView.Print) this.multi = this.book = this.side = false;
    this.pagesEl.classList.toggle('dx-multi', this.multi);
    this.pagesEl.classList.toggle('dx-book', this.book);
    this.pagesEl.classList.toggle('dx-side', this.side);
    if (!this.applyFlow()) this.syncPeers();
    this.revealCaret();
  }

  /** Multiple Pages (print layout only): pages wrap side by side instead of stacking. */
  setMultiPage(on: boolean): void {
    if (this.lead) return this.lead.setMultiPage(on);
    this.multi = on && this.docView === DocView.Print && !this.reading;
    this.pagesEl.classList.toggle('dx-multi', this.multi);
    if (this.multi && this.side) {
      this.side = false;
      this.pagesEl.classList.remove('dx-side');
    }
    this.syncPeers();
  }

  /**
   * Side to Side page movement (print layout only): the pages stand in one row, the area scrolls
   * sideways, and Page Up and Page Down go a page at a time. Off puts them back one under another.
   */
  setSideToSide(on: boolean): void {
    if (this.lead) return this.lead.setSideToSide(on);
    const page = this.visiblePage();
    this.side = on && this.docView === DocView.Print && !this.reading;
    if (this.side) {
      this.multi = this.book = false;
      this.pagesEl.classList.remove('dx-multi', 'dx-book');
    }
    this.pagesEl.classList.toggle('dx-side', this.side);
    this.pageTops = null;
    this.syncPeers();
    this.scrollToPage(page);
    this.followScroll();
  }

  /** Zoom at which the text area of the caret's page fills the page area across. */
  fitTextWidth(): number {
    const page = this.result.pages[this.currentPage() - 1] ?? this.result.pages[0];
    let left = Infinity;
    let right = -Infinity;
    for (const d of page?.draws ?? []) {
      if (d.t !== 'line' || d.story || d.rot || d.w === undefined) continue;
      const x = d.x - d.line.x;
      left = Math.min(left, x);
      right = Math.max(right, x + d.w);
    }
    const width = right > left ? right - left : (page?.width ?? this.widest());
    return textWidthScale(this.host.clientWidth - this.gutter, width);
  }

  /** Book view (print layout only, with Multiple Pages): facing pages, page 1 alone in the second column. */
  setBookView(on: boolean): void {
    if (this.lead) return this.lead.setBookView(on);
    this.book = on && this.docView === DocView.Print && !this.reading;
    this.pagesEl.classList.toggle('dx-book', this.book);
    this.setBookWidth();
    this.syncPeers();
  }

  /** Hide white space: the pages touch with no gap between them. */
  setTightPages(on: boolean): void {
    if (this.lead) return this.lead.setTightPages(on);
    this.tight = on;
    this.pagesEl.classList.toggle('dx-tight', on);
    this.setBookWidth();
    this.syncPeers();
  }

  /** Two pages and their gap, and one page, as the sizes the book layout is cut to. */
  private setBookWidth(): void {
    const page = this.widest() * this.scale;
    const gap = this.tight ? 0 : PAGE_GAP;
    this.pagesEl.style.setProperty('--dx-book-w', `${page * 2 + gap}px`);
    this.pagesEl.style.setProperty('--dx-book-page', `${page + gap}px`);
  }

  /** Zoom at which `count` pages stand side by side in the page area. */
  fitPages(count: number): number {
    const tallest = Math.max(0, ...this.result.pages.map(p => p.height));
    return multiPageScale(
      { width: this.host.clientWidth, height: this.host.clientHeight },
      { width: this.widest(), height: tallest || 1123 },
      count,
      PAGE_GAP
    );
  }

  /**
   * Read mode, or back out of it (null): the view covers the editor, the text flows in a comfortable
   * column at a larger zoom, cut into screens (`paged`) or one long scroll. `leave` runs on Escape.
   * The text is not made read-only here: the caller sets the read-only mode as well.
   */
  setReading(reading: Reading | null, leave?: () => void) {
    if (this.lead) return;
    const before = this.reading;
    if (reading) {
      this.reading = {
        ...reading,
        leave: leave ?? before?.leave ?? (() => undefined),
        scaleBefore: before?.scaleBefore ?? this.scale,
      };
      this.host.classList.add('dx-reading');
      this.host.dataset['reading'] = reading.paged ? 'paged' : 'scroll';
      this.multi = this.book = this.side = false;
      this.pagesEl.classList.remove('dx-multi', 'dx-book', 'dx-side');
      this.scale = readScale({ width: this.host.clientWidth, height: this.host.clientHeight });
    } else {
      if (!before) return;
      this.reading = null;
      this.host.classList.remove('dx-reading');
      delete this.host.dataset['reading'];
      this.scale = before.scaleBefore;
    }
    if (!this.applyFlow()) {
      this.applyScale();
      this.updateSelection(false);
    }
    this.revealCaret();
  }

  /**
   * Read mode's aids, or none (null): line focus, a page colour and syllable marks, drawn over the
   * text without changing the document.
   */
  setReadAids(options: ReadAidOptions | null): void {
    if (this.lead) return;
    if (!options || !this.reading) {
      this.readAids?.dispose();
      this.readAids = null;
      return;
    }
    this.readAids ??= new ReadAids(this.host, this.pagesEl, dir => this.turnPage(dir));
    this.readAids.set(options);
  }

  /** Read mode: turns to the next or previous screen (or scrolls a screen), or to the first or last. */
  turnPage(to: 1 | -1 | 'first' | 'last'): boolean {
    const smooth =
      typeof matchMedia === 'function' && !prefersReducedMotion(this.root ?? undefined);
    if (typeof to === 'number' && !this.reading?.paged) {
      this.scrollHost(this.host.scrollTop + to * this.host.clientHeight * 0.9, smooth);
      return true;
    }
    const page = to === 'first' ? 1 : to === 'last' ? this.pages.length : this.visiblePage() + to;
    const v = this.pages[Math.min(Math.max(page, 1), this.pages.length) - 1];
    if (!v) return true;
    const holder = v.holder.getBoundingClientRect();
    const area = this.host.getBoundingClientRect();
    const centre = this.reading?.paged ? (this.host.clientHeight - holder.height) / 2 : 8;
    this.scrollHost(this.host.scrollTop + holder.top - area.top - centre, smooth);
    return true;
  }

  private scrollHost(top: number, smooth: boolean) {
    if (smooth && typeof this.host.scrollTo === 'function')
      this.host.scrollTo({ top, behavior: 'smooth' });
    else this.host.scrollTop = top;
  }

  /** Read mode keys: arrows (following the reading direction), Page Up/Down, Space, Home, End and Escape. */
  private readingKey(e: KeyboardEvent): boolean {
    const r = this.reading!;
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const key = e.key;
    if (key === 'Escape') {
      r.leave();
      return true;
    }
    if (this.readAids?.key(key)) return true;
    const forward = r.rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = r.rtl ? 'ArrowRight' : 'ArrowLeft';
    if (
      key === forward ||
      key === 'PageDown' ||
      (key === ' ' && !e.shiftKey) ||
      (r.paged && key === 'ArrowDown')
    )
      return this.turnPage(1);
    if (
      key === back ||
      key === 'PageUp' ||
      (key === ' ' && e.shiftKey) ||
      (r.paged && key === 'ArrowUp')
    )
      return this.turnPage(-1);
    if (key === 'Home') return this.turnPage('first');
    if (key === 'End') return this.turnPage('last');
    return false;
  }

  /** Lays the view out as its mode needs; true when the layout changed and was drawn again. */
  private applyFlow(): boolean {
    if (this.lead) return false;
    const flow = flowFor(
      this.docView,
      { width: this.host.clientWidth, height: this.host.clientHeight },
      this.scale,
      this.reading
    );
    if (!this.layoutEngine.setFlow(flow)) return false;
    this.renderAll();
    this.readAids?.refresh(true);
    return true;
  }

  private revealCaret() {
    const rect = this.caretRect(this.editor.sel.focus);
    if (rect) this.scrollToCaret(rect.top, rect.top + rect.height);
  }

  /** A second pane of a split window in `host`, drawing this view's layout over the same Editor. */
  split(host: HTMLElement): EditorView {
    if (this.lead) return this.lead.split(host);
    const quiet = () => undefined;
    const peer = new EditorView(
      host,
      this.editor,
      { ...this.events, document: quiet, fields: quiet, scroll: quiet, resized: quiet },
      this
    );
    this.peers.push(peer);
    return peer;
  }

  /** Copies what a pane draws with from its lead: zoom, mode, restrictions, spelling and the page decorations. */
  private syncPeer(p: EditorView) {
    p.scale = this.scale;
    p.mode = this.mode;
    p.gate = this.gate;
    p.spell = this.spell;
    p.fieldTexts = this.fieldTexts;
    p.snapping = this.snapping;
    p.docView = this.docView;
    p.multi = this.multi;
    p.side = this.side;
    p.pagesEl.className = this.pagesEl.className.replace(/\s*\bdx-placing\b/, '');
    p.pagesEl.dataset['mode'] = this.mode;
    p.pagesEl.dataset['view'] = this.docView;
    p.input.readOnly = !p.editable;
    p.ruler.show(this.pagesEl.classList.contains('dx-show-rulers'));
  }

  private syncPeers() {
    for (const p of this.peers) {
      this.syncPeer(p);
      p.applyScale();
      p.renderFields();
      p.drawSpelling(true);
      p.updateSelection(false, true);
    }
  }

  /** The main view and its panes, without this one. */
  private others(): EditorView[] {
    const lead = this.lead ?? this;
    return [lead, ...lead.peers].filter(v => v !== this);
  }

  /** Whether this view follows the caret: the pane last typed in, or the main view. */
  private get following(): boolean {
    const focused = focusedViews.get(this.editor);
    return focused ? focused === this : !this.lead;
  }

  /** Gives the keyboard back to the pane of a split window that last had it. */
  focusLast() {
    const focused = focusedViews.get(this.editor);
    (focused && (focused === this || this.peers.includes(focused)) ? focused : this).focus();
  }

  get pageCount() {
    return this.result.pages.length;
  }

  pageSizePt(page: number): { width: number; height: number } {
    const p = this.result.pages[page - 1];
    return p
      ? { width: pxToPt(p.width), height: pxToPt(p.height) }
      : { width: 595.3, height: 841.9 };
  }

  focus() {
    this.input.focus({ preventScroll: true });
  }

  setScale(scale: number): void {
    if (this.lead) return this.lead.setScale(scale);
    this.scale = scale;
    if (this.applyFlow()) return;
    this.applyScale();
    if (this.book) this.setBookWidth();
    this.updateSelection(false);
    this.syncPeers();
  }

  /** The widest page, which sets the zoom that fits when sections have different paper sizes. */
  private widest(): number {
    let w = 0;
    for (const p of this.result.pages) if (p.width > w) w = p.width;
    return w || 794;
  }

  /** Width of a page on screen at the current zoom. */
  get pageWidth(): number {
    return this.widest() * this.scale;
  }

  /** Scale at which the page fits the area; `withGutter` false ignores the comment balloon gutter. */
  fitWidth(withGutter = true): number {
    const w = this.widest();
    const room = this.host.clientWidth - 16 - (withGutter ? this.gutter : 0);
    // A hidden or collapsed area has no width to fit; keep the zoom it has.
    if (room <= 0 || !w) return this.scale;
    return Math.min(1, room / w);
  }

  private applyScale() {
    // Only sizes that changed are written: every write restyles, and this runs on each edit.
    const scale = this.scale;
    this.pages.forEach((v, i) => {
      const p = this.result.pages[i];
      if (!p) return;
      const was = v.sized;
      if (was && was.w === p.width && was.h === p.height && was.scale === scale) return;
      v.sized = { w: p.width, h: p.height, scale };
      v.el.style.transform = this.scale === 1 ? '' : `scale(${this.scale})`;
      v.holder.style.width = `${p.width * this.scale}px`;
      v.holder.style.height = `${p.height * this.scale}px`;
    });
    // Field chrome (handles, chips, outlines) divides by the zoom so it keeps its screen size.
    const zoom = String(this.scale);
    if (this.pagesEl.style.getPropertyValue('--zoom') !== zoom)
      this.pagesEl.style.setProperty('--zoom', zoom);
  }

  private afterChange() {
    this.goalX = null;
    this.lastEditAt = performance.now();
    if (this.editor.caretInTable()) this.editor.recalcTableAtCaret();
    this.renderAll();
    this.events.document();
  }

  /**
   * Lays out and draws the document. The first layout, and every one while the layout is paused,
   * runs to a deadline; the rest of a long document is laid out in background tasks after it.
   * `follow` false keeps the scroll position, for those background steps.
   */
  private renderAll(follow = true, until = this.layoutUntil()) {
    this.cancelLayoutResume();
    const firstOpen = this.layoutToken === null;
    if (this.lead) this.result = this.lead.result;
    else {
      const seen = changedSince(this.layoutToken ?? revToken());
      const hint = this.layoutToken === null ? undefined : { touched: seen.paragraphs, epoch: this.editor.structureEpoch };
      this.layoutToken = seen.token;
      this.result = this.layoutEngine.layout(until, hint);
    }
    this.pageTops = null;
    const pages = this.result.pages;
    const fresh = !this.pages.length;
    // Dropping the page that holds the input would take the keyboard focus with it.
    const hadFocus = document.activeElement === this.input;
    while (this.pages.length > pages.length) {
      const v = this.pages.pop()!;
      v.holder.remove();
    }
    if (!this.input.isConnected && this.pages.length) this.pages[0].overlay.append(this.caret, this.input);
    // In long documents only pages near the viewport are drawn now; the others when they are needed.
    const [from, to] = pages.length >= MANY_PAGES ? this.nearPages(pages) : [0, pages.length];
    let pending = false;
    const paper = pageBackgroundCss(this.editor.doc.pageColor, this.editor.doc.pageFill);
    pages.forEach((p, i) => {
      let v = this.pages[i];
      if (!v) {
        v = this.createPage();
        this.pages.push(v);
      }
      if (v.paper !== paper) {
        v.paper = paper;
        v.el.style.background = paper;
      }
      if (v.flowBreak !== p.flowBreak) {
        v.flowBreak = p.flowBreak;
        const holder = v.holder;
        if (p.flowBreak) holder.dataset['break'] = p.flowBreak;
        else delete holder.dataset['break'];
      }
      if (v.key && v.key === p.key) v.pending = null;
      else if (i >= from && i < to) {
        v.pending = null;
        this.renderPage(v, p);
      } else {
        v.pending = p;
        pending = true;
      }
    });
    // A new document is drawn out straight away; after an edit, once typing pauses.
    if (pending) this.drainPages(fresh ? 0 : DRAIN_DELAY_MS);
    if (pages.length < MANY_PAGES && !this.lead)
      this.warmer.restart(
        this.pages.map(v => v.holder),
        () => this.visiblePage() - 1
      );
    this.indexLines();
    this.applyScale();
    this.renderFields();
    for (const p of this.peers) {
      this.syncPeer(p);
      p.renderAll();
    }
    this.updateSelection(follow && !this.editor.keepScroll && this.following, !!this.lead);
    if (hadFocus && document.activeElement !== this.input) this.focus();
    this.drawSpelling(false);
    if (this.lead) return;
    const paused = this.layoutEngine.paused;
    if (paused || this.layoutSteps) this.events.layout?.(pages.length, !paused);
    this.layoutSteps = paused;
    if (paused) {
      if (firstOpen) this.openLayoutBurst = true;
      if (pages.length >= OPEN_LAYOUT_MIN_PAGES) this.openLayoutBurst = false;
      this.scheduleBackgroundLayout(this.editEpoch);
    }
  }

  private cancelLayoutResume(): void {
    this.layoutResume.cancel();
    this.stopLayout();
  }

  /** Huge docs: idle between pagination slices; fast burst until the viewport has pages or a jump target. */
  private scheduleBackgroundLayout(epoch: number): void {
    const run = () => {
      if (epoch !== this.editEpoch) return;
      if (performance.now() - this.lastEditAt < EDIT_BURST_MS) {
        this.cancelLayoutResume();
        this.stopLayout = scheduleAfter(() => this.scheduleBackgroundLayout(epoch), EDIT_BURST_MS);
        return;
      }
      this.renderAll(false);
    };
    const pages = this.result.pages.length;
    const target = this.layoutPriorityPage;
    const needFast =
      (target !== null && pages < target) || pages < OPEN_LAYOUT_MIN_PAGES || this.openLayoutBurst;
    this.cancelLayoutResume();
    if (needFast) {
      this.stopLayout = () => this.layoutResume.cancel();
      this.layoutResume.after(() => {
        this.stopLayout = () => this.layoutResume.cancel();
        run();
      }, 0);
      return;
    }
    if (this.hugeDocLikely()) {
      this.stopLayout = scheduleAfterIdle(run, IDLE_LAYOUT_AFTER_MS, IDLE_LAYOUT_TIMEOUT_MS);
      return;
    }
    this.stopLayout = scheduleAfter(run, 0);
  }

  private hugeDocLikely(): boolean {
    const pages = this.result.pages.length;
    return (
      pages >= HUGE_DOC_PAGES ||
      this.editor.paragraphs().length >= MEGA_DOC_PARAGRAPHS ||
      (this.layoutEngine.paused && pages >= MANY_PAGES)
    );
  }

  private layoutUntil(): number {
    if (!this.pages.length || this.layoutEngine.paused || this.pages.length >= MANY_PAGES)
      return performance.now() + LAYOUT_SLICE_MS;
    return this.editor.paragraphs().length >= MANY_PARAGRAPHS
      ? performance.now() + LAYOUT_SLICE_MS
      : Infinity;
  }

  /** Lays out the rest of a paused layout now, for printing, export or a caret beyond it. */
  completeLayout(): void {
    if (this.lead) return this.lead.completeLayout();
    if (this.layoutEngine.paused) this.renderAll(false, Infinity);
  }

  /**
   * Finishes pagination in slices so export on a huge or complex document does not freeze the tab;
   * `onProgress` reports laid-out page count (total is unknown until finished).
   */
  async completeLayoutSliced(
    onProgress?: (done: number, total: number | null) => void
  ): Promise<void> {
    if (this.lead) return this.lead.completeLayoutSliced(onProgress);
    if (!this.layoutEngine.paused) return;
    const slicer = new TaskSlicer(LAYOUT_SLICE_MS);
    let guard = 0;
    while (this.layoutEngine.paused && guard++ < 10_000) {
      this.renderAll(false, performance.now() + LAYOUT_SLICE_MS);
      const n = this.result.pages.length;
      onProgress?.(n, null);
      if (slicer.due()) await slicer.next();
    }
    const total = this.result.pages.length;
    onProgress?.(total, total);
  }

  /** Draws every pending page in batches, for export; spell is skipped until after export. */
  async flushPagesSliced(
    onProgress?: (phase: 'layout' | 'paint', done: number, total: number) => void
  ): Promise<void> {
    if (this.lead) return this.lead.flushPagesSliced(onProgress);
    await this.completeLayoutSliced((done, total) =>
      onProgress?.('layout', done, total ?? (done || 1))
    );
    this.stopDrain();
    const total = this.pages.length;
    for (let i = 0; i < total; i++) {
      if (this.pages[i].pending) this.ensurePage(i, false);
      const done = i + 1;
      if (done % EXPORT_FLUSH_EVERY === 0 || done === total) {
        onProgress?.('paint', done, total);
        if (done % EXPORT_FLUSH_EVERY === 0) await nextTask();
      }
    }
  }

  /** Like {@link exportDocument} but yields while layout and DOM copies are prepared. */
  async exportDocumentAsync(
    onProgress?: (phase: 'layout' | 'paint', done: number, total: number) => void
  ): Promise<{
    layout: LayoutResult;
    pages: { el: HTMLElement; source: HTMLElement; width: number; height: number }[];
  }> {
    if (this.lead) return this.lead.exportDocumentAsync(onProgress);
    return this.printedAsync(async () => ({
      pages: await this.exportPagesAsync(onProgress),
      layout: this.result,
    }));
  }

  private async exportPagesAsync(
    onProgress?: (phase: 'layout' | 'paint', done: number, total: number) => void
  ): Promise<{ el: HTMLElement; source: HTMLElement; width: number; height: number }[]> {
    await this.flushPagesSliced(onProgress);
    return this.result.pages.map((p, i) => {
      const copy = this.pages[i].el.cloneNode(true) as HTMLElement;
      copy.querySelector('.dx-overlay')?.replaceChildren();
      copy.style.transform = '';
      return { el: copy, source: this.pages[i].el, width: p.width, height: p.height };
    });
  }

  private async printedAsync<T>(fn: () => Promise<T>): Promise<T> {
    if (this.lead) return this.lead.printedAsync(fn);
    const flow = this.layoutEngine.flowLayout;
    const folds = [...foldedParagraphs];
    if (!flow && !folds.length) return fn();
    if (folds.length) {
      foldedParagraphs.clear();
      this.layoutEngine.invalidate();
    }
    if (flow) this.layoutEngine.setFlow(null);
    this.renderAll();
    try {
      return await fn();
    } finally {
      for (const id of folds) foldedParagraphs.add(id);
      if (folds.length) this.layoutEngine.invalidate();
      if (flow) this.layoutEngine.setFlow(flow);
      this.renderAll();
    }
  }

  /** Lays out only until `page` exists in the view, in slices, without running through the document. */
  private layoutThroughPage(page: number): void {
    if (this.lead) return this.lead.layoutThroughPage(page);
    const epoch = this.editEpoch;
    this.layoutPriorityPage = page;
    this.stopDrain();
    try {
      let guard = 0;
      const deadline = () => performance.now() + LAYOUT_SLICE_MS;
      while (page > this.pages.length && this.layoutEngine.paused && guard++ < 10_000)
        this.renderAll(false, deadline());
    } finally {
      this.layoutPriorityPage = null;
      if (this.layoutEngine.paused) this.scheduleBackgroundLayout(epoch);
    }
  }

  private createPage(): PageView {
    const holder = el('div', 'dx-holder');
    const view = this.pageElements();
    view.holder = holder;
    this.pagesEl.appendChild(holder);
    return view;
  }

  /** A page element with its text and overlay layers, not yet placed in a holder. */
  private pageElements(): PageView {
    const page = el('div', 'dx-page');
    const content = el('div', 'dx-content');
    const overlay = el('div', 'dx-overlay');
    page.append(content, overlay);
    return {
      holder: page,
      el: page,
      content,
      overlay,
      key: '',
      spellKey: '',
      lineEls: [],
      drawn: { lines: new Map(), others: new Map() },
      dimmed: null,
      pending: null,
      sized: null,
      spellMarks: [],
    };
  }

  /** Pages within a couple of screens of the viewport, from the page sizes and the scroll position alone. */
  private nearPages(pages: Page[], above = 1.5, below = 2.5): [number, number] {
    if (this.side) return this.nearAcross(pages, above, below);
    const top = this.host.scrollTop - this.pagesEl.offsetTop;
    const view = this.host.clientHeight || 900;
    const lo = top - view * above;
    const hi = top + view * below;
    const gap =
      this.layoutEngine.flowLayout?.trim || this.lead?.layoutEngine.flowLayout?.trim || this.tight
        ? 0
        : PAGE_GAP;
    const perRow = this.book
      ? 2
      : this.multi && pages.length
        ? pagesPerRow(this.host.clientWidth, this.widest() * this.scale, gap)
        : 1;
    const t = this.tops(pages, perRow, gap, this.book ? 1 : 0);
    const to = firstAtLeast(t.top, hi, true);
    const from = firstAtLeast(t.reach, lo, false);
    return [from < to ? from : to, to];
  }

  /** Side to Side: the pages within a couple of screens across of the viewport, from their widths alone. */
  private nearAcross(pages: Page[], before: number, after: number): [number, number] {
    const at = Math.abs(this.host.scrollLeft);
    const view = this.host.clientWidth || 1200;
    const gap = this.tight ? 0 : PAGE_GAP;
    let x = 0;
    let from = pages.length;
    let to = pages.length;
    for (let i = 0; i < pages.length; i++) {
      const end = x + pages[i].width * this.scale;
      if (from === pages.length && end >= at - view * before) from = i;
      if (x > at + view * after) {
        to = i;
        break;
      }
      x = end + gap;
    }
    return [Math.min(from, to), to];
  }

  /** Side to Side: the page a client x falls on or, between two pages, the one further along the row. */
  private pageIndexAcross(x: number): number {
    const n = this.pages.length;
    if (!n) return -1;
    const box = (i: number) => this.pages[i].holder.getBoundingClientRect();
    const rtl = n > 1 && box(1).left < box(0).left;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (rtl ? box(m).left <= x : box(m).right >= x) hi = m;
      else lo = m + 1;
    }
    return lo;
  }

  /**
   * Where each page starts down the page area (`top`) and the lowest bottom of the pages up to it
   * (`reach`), at the current zoom and pages per row; kept until the layout, zoom or row changes.
   */
  private tops(pages: Page[], perRow: number, gap: number, skip = 0) {
    const scale = this.scale;
    const t = this.pageTops;
    if (
      t &&
      t.pages === pages &&
      t.scale === scale &&
      t.perRow === perRow &&
      t.gap === gap &&
      t.skip === skip
    )
      return t;
    const top = new Float64Array(pages.length);
    const reach = new Float64Array(pages.length);
    let y = 0;
    let rowBottom = 0;
    let most = -Infinity;
    for (let i = 0; i < pages.length; i++) {
      top[i] = y;
      const bottom = y + pages[i].height * scale;
      rowBottom = Math.max(rowBottom, bottom);
      most = Math.max(most, bottom);
      reach[i] = most;
      if ((i + skip + 1) % perRow === 0) {
        y = rowBottom + gap;
        rowBottom = 0;
      }
    }
    this.pageTops = { pages, scale, perRow, gap, skip, top, reach };
    return this.pageTops;
  }

  /**
   * Draws a pending page now, with its dimming, spelling and waiting range marks. With `spell`
   * false the spelling marks, which measure every unknown word, wait for the next background drain.
   */
  private ensurePage(i: number, spell = true) {
    const v = this.pages[i];
    if (!v?.pending) return;
    const p = v.pending;
    v.pending = null;
    this.renderPage(v, p);
    this.dimPage(v, i);
    this.indexPage(i);
    if (spell) this.spellPage(v, false);
    else if (v.spellKey !== v.key) v.overlay.querySelectorAll('.dx-spell').forEach(e => e.remove());
    this.paintPendingRanges(i);
  }

  lineEl(page: number, n: number): HTMLElement {
    this.ensurePage(page);
    return this.pages[page].lineEls[n];
  }

  /** Draws every pending page, before printing for one. */
  flushPages() {
    this.completeLayout();
    this.stopDrain();
    this.pages.forEach((_, i) => this.ensurePage(i));
  }

  /** The editor's root element, whose classes and theme tokens the pages are drawn with. */
  get root(): HTMLElement | null {
    return this.host.closest<HTMLElement>('.wce-root');
  }

  /** Copies of every page at 100 %, without caret, selection or field boxes, for export. */
  exportPages(): { el: HTMLElement; source: HTMLElement; width: number; height: number }[] {
    return this.printed(() => {
      this.flushPages();
      return this.result.pages.map((p, i) => {
        const copy = this.pages[i].el.cloneNode(true) as HTMLElement;
        copy.querySelector('.dx-overlay')?.replaceChildren();
        copy.style.transform = '';
        return { el: copy, source: this.pages[i].el, width: p.width, height: p.height };
      });
    });
  }

  /** The printed layout with copies of its pages, from one layout, for the text PDF export. */
  exportDocument(): {
    layout: LayoutResult;
    pages: { el: HTMLElement; source: HTMLElement; width: number; height: number }[];
  } {
    return this.printed(() => ({ pages: this.exportPages(), layout: this.result }));
  }

  /** Runs `fn` over printed pages: a flowing view (web, draft, read) lays out its pages for it and flows again after. */
  private printed<T>(fn: () => T): T {
    if (this.lead) return this.lead.printed(fn);
    this.completeLayout();
    const flow = this.layoutEngine.flowLayout;
    const folds = [...foldedParagraphs];
    if (!flow && !folds.length) return fn();
    // Folded content is only hidden on screen: printing and export always carry the whole document.
    if (folds.length) {
      foldedParagraphs.clear();
      this.layoutEngine.invalidate();
    }
    if (flow) this.layoutEngine.setFlow(null);
    this.renderAll();
    try {
      return fn();
    } finally {
      for (const id of folds) foldedParagraphs.add(id);
      if (folds.length) this.layoutEngine.invalidate();
      if (flow) this.layoutEngine.setFlow(flow);
      this.renderAll();
    }
  }

  /**
   * Draws pending pages near the viewport in the background, nearest first, a few milliseconds per
   * task, so input still gets through between tasks. Pages far from the viewport stay pending and
   * give back the elements they had, so a long document keeps only the pages around the view drawn.
   */
  private drainPages(delay = 0) {
    this.stopDrain();
    if (this.layoutPriorityPage !== null) {
      this.stopDrain = scheduleAfter(() => this.drainPages(delay), DRAIN_SCROLL_DELAY_MS);
      return;
    }
    if (delay === 0 && performance.now() - this.lastEditAt < EDIT_BURST_MS) {
      this.stopDrain = scheduleAfter(() => this.drainPages(), EDIT_BURST_MS);
      return;
    }
    this.stopDrain = scheduleAfter(() => {
      if (performance.now() - this.lastEditAt < EDIT_BURST_MS) return this.drainPages(EDIT_BURST_MS);
      const start = performance.now();
      const pages = this.result.pages;
      const spellWhileLayout = !this.layoutEngine.paused || pages.length < HUGE_DOC_PAGES;
      const [from, to] = this.nearPages(pages);
      const focus = this.currentPage() - 1;
      const pins = focus >= 0 ? [focus] : [];
      const [lo, hi] = pagesToMaterialize(from, to, this.pages.length, pins, DRAW_AHEAD_PAGES);
      const order: number[] = [];
      for (let i = lo; i < hi; i++) if (this.pages[i].pending) order.push(i);
      order.sort((a, b) => Math.abs(a - from) - Math.abs(b - from));
      for (const i of order) {
        if (performance.now() - start > DRAIN_SLICE_MS) return this.drainPages();
        this.ensurePage(i);
      }
      if (spellWhileLayout) {
        for (let i = lo; i < hi; i++) {
          const v = this.pages[i];
          if (v.pending || v.spellKey === v.key) continue;
          if (performance.now() - start > DRAIN_SLICE_MS) return this.drainPages();
          this.spellPage(v, false);
        }
      }
      const keep = this.host.clientWidth < 640 ? Math.min(8, KEEP_PAGES) : KEEP_PAGES;
      this.releasePages(lo - keep, hi + keep);
    }, delay);
  }

  /** Long documents: pages outside [lo, hi) give back their elements and are drawn again when needed. */
  private releasePages(lo: number, hi: number) {
    if (this.result.pages.length < MANY_PAGES) return;
    const caretPage = this.lineFor(this.editor.sel.focus)?.page;
    this.pages.forEach((v, i) => {
      if ((i >= lo && i < hi) || v.pending || i === caretPage) return;
      const p = this.result.pages[i];
      if (!p) return;
      v.content.replaceChildren();
      for (const m of v.spellMarks) m.remove();
      v.spellMarks = [];
      v.drawn = { lines: new Map(), others: new Map() };
      v.lineEls = [];
      v.key = '';
      v.dimmed = null;
      v.spellKey = '';
      v.pending = p;
      this.unindex(i);
      const refs = this.pageRefs[i];
      if (refs) {
        refs.all = [];
        refs.ordered = [];
        refs.indexed = false;
      }
    });
  }

  /** Long documents: pages scrolled into view are drawn before the frame shows them, the rest soon after. */
  private followScroll() {
    if (this.result.pages.length < MANY_PAGES) return;
    this.stopScrollDraw();
    this.stopScrollDraw = scheduleFrame(() => {
      this.drawPagesInView();
      this.drainPages(DRAIN_SCROLL_DELAY_MS);
    });
    // A far jump can land between frames that never draw (scrollbar drag, a hidden or busy tab);
    // once scrolling rests, whatever page is on screen is drawn regardless.
    this.stopScrollSettle();
    this.stopScrollSettle = scheduleAfter(() => this.drawPagesInView(), SCROLL_SETTLE_MS);
  }

  private drawPagesInView() {
    const [from, to] = this.nearPages(this.result.pages, 0, 1);
    for (let i = from; i < to; i++) if (this.pages[i]?.pending) this.ensurePage(i, false);
  }

  private renderPage(v: PageView, p: Page) {
    if (v.el.parentNode !== v.holder) v.holder.appendChild(v.el);
    v.key = p.key;
    v.el.style.width = `${p.width}px`;
    v.el.style.height = `${p.height}px`;
    v.el.dataset['page'] = String(p.index + 1);
    v.el.style.setProperty('--dx-text-top', `${p.top}px`);
    v.el.style.setProperty('--dx-text-bottom', `${p.height - p.bottom}px`);
    v.el.style.setProperty('--dx-text-left', `${p.noteX}px`);
    v.el.style.setProperty('--dx-text-right', `${p.width - p.noteX - p.noteWidth}px`);
    const draws: Draw[] = [];
    const anchors: Extract<Draw, { t: 'anchor' }>[] = [];
    for (const d of p.draws) {
      if (d.t === 'anchor') anchors.push(d);
      else draws.push(d);
    }
    // Objects share one z-index per layer, so their document order is their stacking order.
    draws.push(...stackOrder(anchors));
    // Unchanged draws keep their elements, so an edit restyles and repaints only what it changed.
    const old = v.drawn;
    const keys = draws.map(d => (d.t === 'line' ? lineCss(d) : d.t === 'num' ? numShellKey(d) : drawKey(d)));
    const kept = draws.map((d, i) =>
      d.t === 'line' ? takeLine(d, keys[i], old) : d.t === 'num' ? takeNum(old.others, keys[i]) : takeDrawn(old, keys[i])
    );
    // A line number on a line of the same fonts keeps its element; only its value and place change.
    draws.forEach((d, i) => {
      const e = kept[i];
      if (e && d.t === 'num') patchNum(e, d);
    });
    // A changed draw takes over a spare element of its kind where it stood, rather than a new
    // element being inserted among the others: the app's positional selectors (:nth-child and the
    // like) restyle every sibling of an inserted or removed element.
    const spare = spareElements(v.content, kept);
    const drawn: PageView['drawn'] = { lines: new Map(), others: new Map() };
    const lineEls: HTMLElement[] = [];
    const want = draws.map((d, i) => {
      const e = kept[i] ?? renderDraw(d, keys[i], spare);
      if (d.t === 'line') {
        drawn.lines.set(d.line, { el: e, shell: lineShell(d), css: keys[i] });
        lineEls.push(e);
      } else keepDrawn(drawn, keys[i], e);
      return e;
    });
    placeChildren(v.content, want);
    v.drawn = drawn;
    v.lineEls = lineEls;
  }

  /**
   * Finds the lines of each paragraph. Pages whose layout is the same object as last time keep
   * their entries, so an edit re-indexes only the pages it laid out again. Long documents keep
   * LineRefs only for pages that are drawn; the rest stay as paragraph-id lists until needed.
   */
  private indexLines() {
    const story = this.editor.story;
    const pages = this.result.pages;
    const keep = pages.map((p, page) => {
      const old = this.pageRefs[page];
      return !!old && old.page === p && old.story === story && old.storyPage === this.storyPage;
    });
    let stale = 0;
    for (let i = 0; i < pages.length; i++) if (!keep[i]) stale++;
    // Taking lines out page by page costs more than starting again once most pages changed.
    const rebuild = stale * 2 > pages.length;
    if (rebuild) {
      this.lines.clear();
      this.bodyLines.clear();
      this.paraPage.clear();
    } else
      for (let i = pages.length; i < this.pageRefs.length; i++) {
        this.unindex(i);
        this.dropParaPage(i, this.pageRefs[i]?.pids ?? []);
      }
    this.pageRefs.length = Math.min(this.pageRefs.length, pages.length);
    pages.forEach((p, page) => {
      const v = this.pages[page];
      if (!v.pending) this.dimPage(v, page);
      if (keep[page]) {
        if (rebuild) {
          this.applyParaPage(page, this.pageRefs[page].pids);
          if (this.pageRefs[page].indexed) this.addRefs(this.pageRefs[page]);
        }
        return;
      }
      if (!rebuild) {
        this.unindex(page);
        this.dropParaPage(page, this.pageRefs[page]?.pids ?? []);
      }
      const pids = this.bodyPids(p);
      this.applyParaPage(page, pids);
      if (v.pending && pages.length >= MANY_PAGES) {
        this.pageRefs[page] = {
          page: p,
          story,
          storyPage: this.storyPage,
          all: [],
          ordered: [],
          pids,
          indexed: false,
        };
        return;
      }
      this.storePageRefs(page, p, story, pids);
    });
  }

  /** Body paragraph ids that appear on a page, in document order, without allocating LineRefs. */
  private bodyPids(p: Page): number[] {
    const pids: number[] = [];
    let last = -1;
    for (const d of p.draws) {
      if (d.t !== 'line' || d.story) continue;
      if (d.para.id !== last) {
        last = d.para.id;
        pids.push(last);
      }
    }
    return pids;
  }

  private applyParaPage(page: number, pids: number[]) {
    for (const id of pids) if (!this.paraPage.has(id)) this.paraPage.set(id, page);
  }

  private dropParaPage(page: number, pids: number[]) {
    for (const id of pids) if (this.paraPage.get(id) === page) this.paraPage.delete(id);
  }

  /** Builds LineRefs for a page that was left sparse, so hit-testing and the caret can use it. */
  private indexPage(page: number) {
    const refs = this.pageRefs[page];
    const p = this.result.pages[page];
    if (!p || refs?.indexed) return;
    this.storePageRefs(page, p, this.editor.story, refs?.pids ?? this.bodyPids(p));
  }

  private storePageRefs(page: number, p: Page, story: string | null, pids: number[]) {
    const all: LineRef[] = [];
    const ordered: LineRef[] = [];
    let n = 0;
    for (const d of p.draws) {
      if (d.t !== 'line') continue;
      const ref = new LineRef(page, d, n++, this);
      all.push(ref);
      if (d.story !== story) continue;
      if (story && page !== this.storyPage) continue;
      ordered.push(ref);
    }
    this.pageRefs[page] = { page: p, story, storyPage: this.storyPage, all, ordered, pids, indexed: true };
    this.addRefs(this.pageRefs[page]);
  }

  /** The line before or after `ref` in the story being edited, across pages. */
  private nextRef(ref: LineRef, dir: 1 | -1): LineRef | undefined {
    this.indexPage(ref.page);
    const list = this.pageRefs[ref.page]?.ordered ?? [];
    const i = list.indexOf(ref);
    if (i < 0) return undefined;
    if (list[i + dir]) return list[i + dir];
    for (let p = ref.page + dir; p >= 0 && p < this.pageRefs.length; p += dir) {
      this.indexPage(p);
      const on = this.pageRefs[p]?.ordered;
      if (on?.length) return dir > 0 ? on[0] : on[on.length - 1];
    }
    return undefined;
  }

  /** The last line of the story being edited. */
  private lastRef(): LineRef | undefined {
    for (let p = this.pageRefs.length - 1; p >= 0; p--) {
      this.indexPage(p);
      const on = this.pageRefs[p]?.ordered;
      if (on?.length) return on[on.length - 1];
    }
    return undefined;
  }

  private addRefs(refs: { all: LineRef[]; ordered: LineRef[] }) {
    for (const ref of refs.all) if (!ref.draw.story) addRef(this.bodyLines, ref.draw.para.id, ref);
    for (const ref of refs.ordered) addRef(this.lines, ref.draw.para.id, ref);
  }

  /** Removes a page's lines from the paragraph index. */
  private unindex(page: number) {
    const refs = this.pageRefs[page];
    if (!refs) return;
    for (const map of [this.lines, this.bodyLines]) {
      for (const pid of new Set(refs.all.map(r => r.draw.para.id))) {
        const list = map.get(pid)?.filter(r => r.page !== page);
        if (list?.length) map.set(pid, list);
        else map.delete(pid);
      }
    }
  }

  /**
   * Dims lines outside the story being edited, when the page was redrawn or another story was entered,
   * and marks the page's header and footer edges while one of them is edited.
   */
  private dimPage(v: PageView, page: number) {
    const story = this.editor.story;
    const p = this.result.pages[page];
    showPartEdges(v.overlay, story?.startsWith('part:') ? p.partType : null, this.editor.doc.evenAndOdd);
    if (v.dimmed && v.dimmed.key === v.key && v.dimmed.story === story) return;
    v.dimmed = { key: v.key, story };
    const dim = (s: string | null | undefined) => (story ? s !== story : !!s?.startsWith('part:'));
    let n = 0;
    for (const d of p.draws) {
      if (d.t !== 'line') continue;
      v.lineEls[n++]?.classList.toggle('dx-dim', dim(d.story));
    }
    // Word fades a header's or footer's pictures with its text, so a stamp behind faded text does not stand out over it.
    for (const e of v.content.querySelectorAll<HTMLElement>('.dx-anchor[data-story]'))
      e.classList.toggle('dx-dim', dim(e.dataset['story']));
  }

  // ---- positions and geometry ----

  private lineFor(pos: Pos, lines = this.lines): LineRef | null {
    if (!lines.get(pos.pid)) {
      const page = this.paraPage.get(pos.pid);
      if (page !== undefined) this.indexPage(page);
    }
    const list = lines.get(pos.pid);
    if (!list) return null;
    const atEnd = this.lineEnd?.pid === pos.pid && this.lineEnd.off === pos.off;
    if (atEnd) {
      const ending = list.find(r => r.draw.line.end === pos.off && !r.draw.line.isLast);
      if (ending) return ending;
    }
    for (const r of list) {
      const l = r.draw.line;
      if (pos.off >= l.start && (pos.off < l.end || l.isLast)) return r;
    }
    return list[list.length - 1];
  }

  private pageRect(page: number): DOMRect {
    return this.pages[page].el.getBoundingClientRect();
  }

  /**
   * Caret position along the line in client coordinates: x, or y on turned (vertical) lines.
   */
  private caretX(ref: LineRef, off: number, probe: LineProbe = this.probe(ref)): number {
    const line = ref.draw.line;
    const ax = axis(ref.draw.rot);
    let before: LineProbe['spans'][number] | null = null;
    let after: HTMLElement | null = null;
    for (const s of probe.spans) {
      const { a, b } = s;
      if (a === b) continue;
      if (b === off) before = s;
      if (a <= off && off < b) after = s.el;
      if (a < off && off < b) {
        const x = textEdge(s.el, off - a, line.rtl, ax);
        if (x !== null) return x;
      }
    }
    if (before) {
      const x = spanEdge(before.el, before.b - before.a, true, line.rtl, ax);
      if (x !== null) return x;
    }
    if (after) {
      const x = spanEdge(after, 0, false, line.rtl, ax);
      if (x !== null) return x;
    }
    return line.rtl ? ax.end(probe.rect) : ax.start(probe.rect);
  }

  /** The line's box and its segments' offsets, read once for several caret positions on the line. */
  private probe(ref: LineRef): LineProbe {
    const e = ref.el;
    const rect = e.getBoundingClientRect();
    const spans = Array.from(e.querySelectorAll<HTMLElement>('[data-s]'), s => ({
      el: s,
      a: +s.dataset['s']!,
      b: +s.dataset['e']!,
    }));
    return { rect, spans };
  }

  /** Client-space caret rectangle; `turned` lines get a horizontal caret at `x` down the page. */
  private caretRect(
    pos: Pos,
    lines = this.lines
  ): { x: number; top: number; height: number; ref: LineRef; turned: boolean; text: CaretSpan } | null {
    const ref = this.lineFor(pos, lines);
    if (!ref) return null;
    const probe = this.probe(ref);
    const r = probe.rect;
    const turned = !!ref.draw.rot;
    const x = this.caretX(ref, pos.off, probe);
    const line = { top: r.top, height: r.height };
    return {
      x: turned ? r.left : x,
      top: turned ? x : r.top,
      height: turned ? r.width : r.height,
      ref,
      turned,
      text: turned ? line : (caretSpan(probe, pos.off) ?? line),
    };
  }

  /** Draws the caret and selection; `alone` leaves the other panes of a split window and the selection event out. */
  /** Draws the selection again after a change made outside the view's own handlers. */
  redrawSelection(): void {
    this.updateSelection(false);
  }

  private updateSelection(scroll: boolean, alone = false): void {
    const { editor } = this;
    if (!editor.block.length) clearBlockMarks(this);
    if (this.layoutEngine.paused && !this.lead && !this.lines.has(editor.sel.focus.pid)) {
      // Each step draws again and lands back here; the outer call draws once the caret is laid out.
      if (this.steppingLayout) return;
      if (!editor.collapsed || this.lazyCaret) {
        this.lazyFollow ||= scroll && this.lazyCaret;
        // The end of a long selection, or the caret after a paste, is not laid out yet: the background steps draw it when they get there.
        this.clearMarks('dx-sel');
        this.caret.classList.add('dx-hide');
        return;
      }
      this.steppingLayout = true;
      try {
        while (this.layoutEngine.paused && !this.lines.has(editor.sel.focus.pid))
          this.renderAll(false, performance.now() + LAYOUT_SLICE_MS);
      } finally {
        this.steppingLayout = false;
      }
      return this.updateSelection(scroll, alone);
    }
    if (this.lazyCaret) {
      scroll ||= this.lazyFollow;
      this.lazyCaret = this.lazyFollow = false;
    }
    if (!alone) for (const v of this.others()) v.updateSelection(false, true);
    this.clearMarks('dx-sel');
    const rect = this.caretRect(editor.sel.focus);
    if (!rect) return;
    const page = rect.ref.page;
    const pr = this.pageRect(page);
    const s = this.scale;
    const left = (rect.x - pr.left) / s;
    const top = ((rect.turned ? rect.top : rect.text.top) - pr.top) / s;
    const h = (rect.turned ? rect.height : rect.text.height) / s;
    // Measured before the caret moves, so following it costs no second layout.
    if (scroll) this.scrollToCaret(rect.top, rect.top + rect.height);
    // The selection and the ruler are measured before anything is written, for the same reason.
    const selection = editor.collapsed ? null : this.selectionBoxes();
    const ruler = this.ruler.read();
    const overlay = this.pages[page].overlay;
    if (this.caret.parentElement !== overlay) overlay.appendChild(this.caret);
    if (this.input.parentElement !== overlay) {
      const active = document.activeElement === this.input;
      overlay.appendChild(this.input);
      if (active) this.focus();
    }
    this.caret.style.cssText = rect.turned
      ? `left:${left}px;top:${top}px;width:${h}px;height:1.5px;margin:0`
      : `left:${left}px;top:${top}px;height:${h}px`;
    this.input.style.left = `${left}px`;
    this.input.style.top = `${top}px`;
    this.caret.classList.toggle('dx-hide', !editor.collapsed);
    if (this.gate || this.lockGate) this.input.readOnly = !this.editable;
    this.restartBlink();
    this.objects.draw();
    this.clearMarks('dx-sel-end');
    this.clearMarks('dx-sel-all');
    const list = editor.targets && editor.paragraphs();
    if (list) for (const r of editor.targets!.slice(1)) this.paintMarks('dx-sel-all', this.rangeMarks(r.anchor, r.focus, 'dx-sel-all', this.lines, list));
    if (selection) {
      this.paintMarks('dx-sel', selection);
      if (this.touchMode) this.drawSelectionHandles();
    }
    this.ruler.apply(ruler);
    this.tableSelection?.update();
    if (!alone) this.events.selection();
  }

  /** The caret paragraph and its column or cell for the ruler; null on turned text and in text boxes. */
  private rulerFrame(): RulerFrame | null {
    const ref = this.lineFor(this.editor.ordered()[0]);
    const d = ref?.draw;
    const page = ref ? this.result.pages[ref.page] : undefined;
    if (!ref || !d || !page || d.rot || d.w === undefined || !d.attrs || d.story?.startsWith('tb:'))
      return null;
    const a = d.attrs;
    this.rulerPage = ref.page;
    const source = this.editor.sectionSource(this.editor.ordered()[0].pid);
    const g = this.editor.pageGeometry(source);
    const margins =
      this.editor.story === null && !this.editor.pageOptions().mirrorMargins
        ? { left: g.left, right: g.right, width: g.width }
        : undefined;
    return {
      pageLeft: this.pages[ref.page].holder.getBoundingClientRect().left,
      pageWidth: page.width,
      scale: this.scale,
      boxX: d.x - d.line.x,
      boxW: d.w,
      rtl: !!a.bidi,
      start: a.left ?? 0,
      end: a.right ?? 0,
      firstLine: a.hanging ? -a.hanging : (a.firstLine ?? 0),
      tabs: (a.tabs ?? []).filter(s => s.val !== 'clear').map(s => ({ ...s })),
      defaultTab: Math.round(this.editor.doc.defaultTabPx * 15),
      editable: this.editable,
      margins,
    };
  }

  private setRulerMargin(side: 'left' | 'right', twips: number, group: string | null) {
    if (!this.editable) return;
    const source = this.editor.sectionSource(this.editor.ordered()[0].pid);
    this.editor.setPageGeometry([source], { ...this.editor.pageGeometry(source), [side]: twips }, group ?? '');
  }

  private showRulerGuide(x: number | null) {
    if (x === null) return void this.rulerGuide.remove();
    const overlay = this.pages[this.rulerPage]?.overlay;
    if (!overlay) return;
    if (this.rulerGuide.parentElement !== overlay) overlay.appendChild(this.rulerGuide);
    this.rulerGuide.style.left = `${x}px`;
  }

  private restartBlink() {
    if (document.activeElement !== this.input) return this.caret.classList.remove('dx-blink');
    if (!this.caret.classList.contains('dx-blink')) return this.caret.classList.add('dx-blink');
    for (const a of this.caret.getAnimations?.() ?? []) a.currentTime = 0;
  }

  /** The selection's boxes on drawn pages; pages not drawn yet get theirs when they are drawn. */
  private selectionBoxes(): MarkBox[] {
    const [a, b] = this.editor.ordered();
    return this.rangeMarks(a, b, 'dx-sel', this.lines, this.editor.paragraphs());
  }

  /**
   * Overlay boxes by class (selection, highlights, fields), kept in lists so clearing them on every
   * edit does not search the DOM of every page.
   */
  private marks = new Map<string, HTMLElement[]>();

  private mark(cls: string, overlay: HTMLElement): HTMLElement {
    const box = el('div', cls);
    overlay.appendChild(box);
    const list = this.marks.get(cls);
    if (list) list.push(box);
    else this.marks.set(cls, [box]);
    return box;
  }

  private clearMarks(cls: string) {
    for (const e of this.marks.get(cls) ?? []) e.remove();
    this.marks.delete(cls);
    this.pendingRanges.delete(cls);
  }

  private paintMarks(cls: string, boxes: MarkBox[]) {
    for (const b of boxes) this.mark(cls, b.overlay).style.cssText = b.css;
  }

  /**
   * Ranges by mark class whose marks wait for pages not drawn yet. Marking every page of a long
   * selection or lock would draw every page; the marks of a page are added when it is drawn.
   * Cleared with the class's marks.
   */
  private pendingRanges = new Map<string, PendingRange[]>();

  /** Position of a paragraph in `list` (a list `editor.paragraphs()` gave, never changed in place), -1 when absent. */
  private paraAt(list: Paragraph[], pid: number): number {
    if (this.paraIndex?.list !== list) {
      const at = new Map<number, number>();
      list.forEach((p, i) => at.set(p.id, i));
      this.paraIndex = { list, at };
    }
    return this.paraIndex.at.get(pid) ?? -1;
  }

  /** Boxes over the text between two positions, in the page overlays. */
  private drawRange(a: Pos, b: Pos, cls: string, lines: Map<number, LineRef[]>, list: Paragraph[]) {
    this.paintMarks(cls, this.rangeMarks(a, b, cls, lines, list));
  }

  /**
   * The boxes of a range on the drawn pages, all measured before any is written. When some of its
   * lines are on pages not drawn yet, the range waits for them under `cls`.
   */
  private rangeMarks(
    a: Pos,
    b: Pos,
    cls: string,
    lines: Map<number, LineRef[]>,
    list: Paragraph[]
  ): MarkBox[] {
    const from = this.paraAt(list, a.pid);
    const to = this.paraAt(list, b.pid);
    if (from < 0 || to < 0) return [];
    const range: PendingRange = { a, b, from, to, lines, list, painted: new Set() };
    const boxes: MarkBox[] = [];
    const waits = this.rangeBoxes(range, null, boxes);
    if (waits) {
      const ranges = this.pendingRanges.get(cls);
      if (ranges) ranges.push(range);
      else this.pendingRanges.set(cls, [range]);
    }
    return boxes;
  }

  /** Adds the marks of ranges waiting for page `page`, which was just drawn. */
  private paintPendingRanges(page: number) {
    for (const [cls, ranges] of this.pendingRanges) {
      for (const range of ranges) {
        if (range.painted.has(page)) continue;
        const boxes: MarkBox[] = [];
        this.rangeBoxes(range, page, boxes);
        this.paintMarks(cls, boxes);
      }
    }
  }

  /**
   * Measures a range's boxes into `out`, on page `only` or on every drawn page, and records the
   * pages it measured in `range.painted`. True when lines of it are on pages not drawn yet.
   */
  private rangeBoxes(range: PendingRange, only: number | null, out: MarkBox[]): boolean {
    const { a, b, from, to, lines, list } = range;
    const s = this.scale;
    const rects = new Map<number, DOMRect>();
    const pageRect = (page: number) => {
      let r = rects.get(page);
      if (!r) {
        r = this.pageRect(page);
        rects.set(page, r);
      }
      return r;
    };
    let waits = false;
    const visit = (i: number) => {
      const para = list[i];
      const start = i === from ? a.off : 0;
      const end = i === to ? b.off : paragraphLength(para);
      for (const ref of lines.get(para.id) ?? []) {
        if (only !== null && ref.page !== only) continue;
        const l = ref.draw.line;
        if (l.end < start || (l.start > end && !l.isLast) || (l.end === start && !l.isLast))
          continue;
        if (l.start >= end && !(l.start === end && i < to)) continue;
        if (this.pages[ref.page]?.pending) {
          waits = true;
          continue;
        }
        range.painted.add(ref.page);
        const pr = pageRect(ref.page);
        const overlay = this.pages[ref.page].overlay;
        for (const r of this.rangeRects(ref, start, end)) {
          out.push({
            overlay,
            css: `left:${(r.left - pr.left) / s}px;top:${(r.top - pr.top) / s}px;width:${r.width / s}px;height:${r.height / s}px`,
          });
        }
        if (l.isLast && i < to && l.end <= end) {
          // Show the selected paragraph mark as a small block at the line end.
          const lineRect = ref.el.getBoundingClientRect();
          const x = l.rtl ? lineRect.left - 6 * s : lineRect.right;
          out.push({
            overlay,
            css: `left:${(x - pr.left) / s}px;top:${(lineRect.top - pr.top) / s}px;width:6px;height:${lineRect.height / s}px`,
          });
        }
      }
    };
    if (only === null) for (let i = from; i <= to; i++) visit(i);
    else {
      // One page: only the paragraphs with lines on it.
      const seen = new Set<number>();
      for (const ref of this.pageRefs[only]?.all ?? []) {
        const pid = ref.draw.para.id;
        if (seen.has(pid)) continue;
        seen.add(pid);
        const i = this.paraAt(list, pid);
        if (i >= from && i <= to) visit(i);
      }
    }
    return waits;
  }

  /** Touch screens have no drag selection, so each end of a selection gets a handle. */
  private drawSelectionHandles() {
    const add = (key: 'anchor' | 'focus') => {
      const r = this.caretRect(this.editor.sel[key]);
      if (!r) return;
      const pr = this.pageRect(r.ref.page);
      const h = this.mark('dx-sel-end', this.pages[r.ref.page].overlay);
      h.dataset['end'] = key;
      h.style.cssText = `left:${(r.x - pr.left) / this.scale}px;top:${(r.top - pr.top + r.height) / this.scale}px`;
      h.addEventListener('pointerdown', e => this.dragSelectionEnd(e, key));
    };
    add('anchor');
    add('focus');
  }

  private dragSelectionEnd(e: PointerEvent, key: 'anchor' | 'focus') {
    e.preventDefault();
    e.stopPropagation();
    const move = (ev: PointerEvent) => {
      const pos = this.hit(ev.clientX, ev.clientY);
      if (pos) {
        this.editor.sel = { ...this.editor.sel, [key]: pos };
        this.updateSelection(false);
      }
    };
    const up = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      this.focus();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
  }

  private rangeRects(
    ref: LineRef,
    start: number,
    end: number
  ): { left: number; top: number; width: number; height: number }[] {
    const out: { left: number; top: number; width: number; height: number }[] = [];
    const lineRect = ref.el.getBoundingClientRect();
    for (const span of Array.from(ref.el.querySelectorAll<HTMLElement>('[data-s]'))) {
      const a = +span.dataset['s']!;
      const b = +span.dataset['e']!;
      const from = Math.max(a, start);
      const to = Math.min(b, end);
      if (from >= to) continue;
      const p0 = textPoint(span, from - a);
      const p1 = textPoint(span, to - a);
      let rects: DOMRect[];
      if (p0 && p1) {
        const r = scratchRange();
        r.setStart(...p0);
        r.setEnd(...p1);
        rects = Array.from(r.getClientRects());
      } else rects = Array.from(span.getClientRects());
      for (const r of rects) {
        out.push(
          ref.draw.rot
            ? { left: lineRect.left, top: r.top, width: lineRect.width, height: r.height }
            : { left: r.left, top: lineRect.top, width: r.width, height: lineRect.height }
        );
      }
    }
    return ref.draw.rot ? out : joinTouching(out);
  }

  private scrollToCaret(top: number, bottom: number) {
    const h = this.host.getBoundingClientRect();
    if (this.side) {
      const page = this.pages[this.currentPage() - 1]?.holder.getBoundingClientRect();
      if (page && (page.right < h.left + 40 || page.left > h.right - 40))
        this.scrollToPage(this.currentPage());
    }
    if (top < h.top) this.host.scrollTop -= h.top - top + 24;
    else if (bottom > h.bottom) this.host.scrollTop += bottom - h.bottom + 24;
  }

  /** Scrolls to and selects a range, used by the placeholder panel. */
  reveal(para: Paragraph, start: number, end: number) {
    this.editor.setSelection({ pid: para.id, off: start }, { pid: para.id, off: end });
    this.updateSelection(true);
    this.focus();
  }

  /** Puts the caret at the start of a paragraph and scrolls it near the top of the view, as Word's Navigation pane does. */
  revealAtTop(para: Paragraph) {
    this.reveal(para, 0, 0);
    const caret = this.caret.getBoundingClientRect();
    const view = this.host.getBoundingClientRect();
    if (caret.height) this.host.scrollTop += caret.top - view.top - REVEAL_TOP_GAP;
  }

  /** Nearest model position to a client point; scanning offsets stays correct for mixed-direction lines. */
  private hit(x: number, y: number): Pos | null {
    let page = this.pageIndexAt(y, x);
    if (page < 0) page = this.pages.length - 1;
    this.ensurePage(page, false);
    this.indexPage(page);
    const candidates = this.pageRefs[page]?.ordered ?? [];
    let best: LineRef | null = null;
    let bestScore = Infinity;
    for (const ref of candidates) {
      const r = ref.el.getBoundingClientRect();
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const score = dy * 1000 + dx;
      if (score < bestScore) {
        bestScore = score;
        best = ref;
      }
    }
    if (!best) {
      const near = this.lastRef();
      return near ? { pid: near.draw.para.id, off: near.draw.line.start } : null;
    }
    return { pid: best.draw.para.id, off: this.offsetInLine(best, best.draw.rot ? y : x) };
  }

  /**
   * Index of the first page whose holder reaches down to client `y`, -1 when none does. Stacked
   * pages are found by a binary search over the holders, whose boxes are known without laying out
   * the pages content-visibility skips; pages side by side are measured in turn.
   */
  private pageIndexAt(y: number, x = this.pointerX): number {
    if (this.side) return this.pageIndexAcross(x);
    const n = this.pages.length;
    const bottom = (i: number) => this.pages[i].holder.getBoundingClientRect().bottom;
    if (this.multi) {
      for (let i = 0; i < n; i++) if (bottom(i) >= y) return i;
      return -1;
    }
    if (!n || bottom(n - 1) < y) return -1;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (bottom(m) >= y) hi = m;
      else lo = m + 1;
    }
    return lo;
  }

  /** The page whose holder holds a client point, with that holder's box; null between and beside pages. */
  private pageAtPoint(x: number, y: number): { index: number; rect: DOMRect } | null {
    const inside = (r: DOMRect) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    if (this.multi) {
      for (const [index, v] of this.pages.entries()) {
        const rect = v.holder.getBoundingClientRect();
        if (inside(rect)) return { index, rect };
      }
      return null;
    }
    const index = this.pageIndexAt(y, x);
    if (index < 0) return null;
    const rect = this.pages[index].holder.getBoundingClientRect();
    return inside(rect) ? { index, rect } : null;
  }

  /** Offset nearest to `x`, a client coordinate along the line (y on turned lines). */
  private offsetInLine(ref: LineRef, x: number): number {
    const l = ref.draw.line;
    const last = l.isLast ? l.end : Math.max(l.start, l.end - 1);
    const probe = this.probe(ref);
    let best = l.start;
    let bestDist = Infinity;
    for (let off = l.start; off <= last; off++) {
      const d = Math.abs(this.caretX(ref, off, probe) - x);
      if (d < bestDist) {
        bestDist = d;
        best = off;
      }
    }
    return best;
  }

  // ---- review: anchors, highlights and spelling ----

  /** Text may change in this mode. */
  get editable(): boolean {
    if (this.fieldMode) return false;
    const byMode = this.mode === 'edit' || this.mode === 'suggest' || this.mode === 'approve';
    const [a, b] = this.editor.ordered();
    if (this.lockGate && !this.lockGate(a, b)) return false;
    if (!this.gate) return byMode;
    return this.gate(a, b) ?? byMode;
  }

  /** Under restricted editing, a delete key whose reach leaves the open range does nothing. */
  private gateRefuses(key: string, wordwise: boolean): boolean {
    const ed = this.editor;
    if (
      (!this.gate && !this.lockGate) ||
      this.selectedObject ||
      !ed.collapsed ||
      (key !== 'Backspace' && key !== 'Delete')
    )
      return false;
    const pos = ed.sel.focus;
    // Without enforced protection the gate follows the mode, and the keys work as always.
    if (!this.lockGate && this.gate!(pos, pos) === null) return false;
    const reach = this.deleteReach(key, wordwise);
    if (!reach) return true;
    if (this.lockGate && !this.lockGate(reach[0], reach[1])) return true;
    return this.gate?.(reach[0], reach[1]) === false;
  }

  /** True, after telling the app, when changing the text between two positions would break a control's lock. */
  lockRefuses(a: Pos, b: Pos): boolean {
    const reason = lockRefusal(this.editor, a, b);
    if (reason) this.events.locked?.(reason);
    return !!reason;
  }

  /** A key that would type into, split or delete part of a locked content control does nothing. */
  private lockRefusesKey(e: KeyboardEvent): boolean {
    const ed = this.editor;
    if (this.selectedObject) return false;
    const wordwise = e.ctrlKey || e.metaKey;
    const del = e.key === 'Backspace' || e.key === 'Delete';
    if (!del && e.key !== 'Enter' && !(e.key.length === 1 && !wordwise && !e.altKey)) return false;
    const range = !ed.collapsed
      ? ed.ordered()
      : del
        ? this.deleteReach(e.key, wordwise)
        : ([ed.sel.focus, ed.sel.focus] as [Pos, Pos]);
    return !!range && this.lockRefuses(range[0], range[1]);
  }

  /** The text a Backspace or Delete at the caret removes; null at the start or end of the story. */
  private deleteReach(key: string, wordwise: boolean): [Pos, Pos] | null {
    const ed = this.editor;
    const pos = ed.sel.focus;
    const p = ed.para(pos.pid);
    const len = paragraphLength(p);
    // The paragraph list is needed only at the paragraph's edges.
    const near = (by: 1 | -1): Paragraph | undefined => {
      const list = ed.paragraphs();
      const at = this.paraAt(list, p.id);
      return at < 0 ? (by > 0 ? list[0] : undefined) : list[at + by];
    };
    let other: Pos | null;
    if (key === 'Backspace') {
      if (pos.off > 0)
        other = { pid: p.id, off: wordwise ? ed.wordBoundary(p, pos.off, -1) : pos.off - 1 };
      else {
        const prev = near(-1);
        other = prev ? { pid: prev.id, off: paragraphLength(prev) } : null;
      }
    } else if (pos.off < len)
      other = { pid: p.id, off: wordwise ? ed.wordBoundary(p, pos.off, 1) : pos.off + 1 };
    else {
      const next = near(1);
      other = next ? { pid: next.id, off: 0 } : null;
    }
    if (!other) return null;
    return ed.compare(other, pos) < 0 ? [other, pos] : [pos, other];
  }

  /** The caret and selection work on the text in this mode, read only or not. */
  private get textMode(): boolean {
    return this.mode !== 'sign' && this.mode !== 'review' && !this.fieldMode;
  }

  /** Where a body position is drawn, in the host's scroll coordinates. */
  anchor(pos: Pos): Anchor | null {
    const page = this.paraPage.get(pos.pid);
    if (page !== undefined && this.pages[page]?.pending) return null;
    const ref = this.lineFor(pos, this.bodyLines);
    if (!ref || this.pages[ref.page]?.pending) return null;
    const h = this.host.getBoundingClientRect();
    const r = ref.el.getBoundingClientRect();
    const pr = this.pageRect(ref.page);
    const dx = this.host.scrollLeft - h.left;
    const dy = this.host.scrollTop - h.top;
    return {
      page: ref.page + 1,
      top: r.top + dy,
      bottom: r.bottom + dy,
      x: this.caretX(ref, Math.min(Math.max(pos.off, ref.draw.line.start), ref.draw.line.end)) + dx,
      pageLeft: pr.left + dx,
      pageRight: pr.right + dx,
    };
  }

  /** Accessible name of the hidden input that takes the typing; the app passes a translated one. */
  setLabel(text: string) {
    this.input.setAttribute('aria-label', text);
  }

  /** Nearest body or story position to a client point. */
  positionAt(x: number, y: number): Pos | null {
    return this.hit(x, y);
  }

  /** Scrolls the page area so a body position is in view, without moving the caret. */
  revealPos(pos: Pos) {
    const page = this.paraPage.get(pos.pid);
    if (page !== undefined) this.ensurePage(page);
    const ref = this.lineFor(pos, this.bodyLines);
    if (!ref) return;
    const r = ref.el.getBoundingClientRect();
    this.scrollToCaret(r.top, r.bottom);
  }

  /** Finds, marks and inserts placeholders with these marks from now on. */
  setPlaceholderSyntax(syntax: PlaceholderSyntax) {
    this.editor.placeholderSyntax = syntax;
    // The same marks need no new layout; listeners still refresh as after any other setting.
    if (!this.layoutEngine.setPlaceholderSyntax(syntax)) return this.events.document();
    // The marks are not part of a page's key, so every page is drawn again.
    for (const v of this.pages) v.key = '';
    this.afterChange();
  }

  /** Lays the document out again after a view setting the layout reads has changed. */
  relayout() {
    this.layoutEngine.invalidate();
    this.afterChange();
  }

  /**
   * Lays out and draws the paragraphs whose revision moved, telling no listener: for a passing
   * change that is no edit, such as a gallery preview, so nothing saves or sends it.
   */
  redrawQuietly() {
    this.renderAll(false);
  }

  /** The paragraph that ends the section a page belongs to; null for the last section. */
  pageSection(page: number): Paragraph | null {
    return this.result.pages[page - 1]?.source ?? null;
  }

  /** Whether a client point is on a page but outside its text area (the margins). */
  inMargin(x: number, y: number): boolean {
    // The holder has the page's box; measuring it does not lay out pages skipped off screen.
    const at = this.pageAtPoint(x, y);
    if (!at) return false;
    const r = at.rect;
    const p = this.result.pages[at.index];
    const px = (x - r.left) / this.scale;
    const py = (y - r.top) / this.scale;
    return px < p.noteX || px > p.noteX + p.noteWidth || py < p.top || py > p.bottom;
  }

  /** Whether a client point is on the header strip above a page's text or the footer strip below it. */
  marginZone(x: number, y: number): 'header' | 'footer' | null {
    const at = this.pageAtPoint(x, y);
    if (!at) return null;
    const p = this.result.pages[at.index];
    const py = (y - at.rect.top) / this.scale;
    return py < p.top ? 'header' : py > p.bottom ? 'footer' : null;
  }

  /** Marks body ranges, such as the focused comment's text; an empty list clears them. */
  highlight(ranges: { from: Pos; to: Pos }[], cls = 'dx-hl') {
    this.clearMarks(cls);
    if (this.editor.story) return;
    const list = this.editor.paragraphs();
    for (const r of ranges) this.drawRange(r.from, r.to, cls, this.bodyLines, list);
  }

  private peerClasses = new Set<string>();

  /**
   * Draws other people's carets, name flags and selections in the body; an empty list clears them.
   * Reads only what is laid out and drawn: a caret on a page not drawn yet is left out, and a
   * selection's boxes there wait for the page.
   */
  drawPeers(peers: PeerMark[]) {
    for (const cls of this.peerClasses) this.clearMarks(cls);
    this.peerClasses.clear();
    if (this.editor.story || !peers.length) return;
    const list = this.editor.paragraphs();
    const s = this.scale;
    const tints: [string, MarkBox[]][] = [];
    const carets: { peer: PeerMark; overlay: HTMLElement; css: string }[] = [];
    for (const peer of peers) {
      const { anchor, focus } = peer;
      const ai = this.paraAt(list, anchor.pid);
      const fi = this.paraAt(list, focus.pid);
      if (ai < 0 || fi < 0) continue;
      if (!samePos(anchor, focus)) {
        const forward = ai < fi || (ai === fi && anchor.off <= focus.off);
        const tint = `dx-peer-sel dx-peer-${peer.slot}`;
        this.peerClasses.add(tint);
        tints.push([tint, this.rangeMarks(forward ? anchor : focus, forward ? focus : anchor, tint, this.bodyLines, list)]);
      }
      const ref = this.lineFor(focus, this.bodyLines);
      if (!ref || this.pages[ref.page]?.pending) continue;
      const rect = this.caretRect(focus, this.bodyLines);
      if (!rect) continue;
      const pr = this.pageRect(rect.ref.page);
      const left = (rect.x - pr.left) / s;
      const top = (rect.top - pr.top) / s;
      const h = rect.height / s;
      const css = rect.turned
        ? `left:${left}px;top:${top}px;width:${h}px;height:2px`
        : `left:${left}px;top:${top}px;height:${h}px`;
      carets.push({ peer, overlay: this.pages[rect.ref.page].overlay, css });
    }
    for (const [cls, boxes] of tints) this.paintMarks(cls, boxes);
    for (const { peer, overlay, css } of carets) {
      const cls = `dx-peer-caret dx-peer-${peer.slot}`;
      this.peerClasses.add(cls);
      const caret = this.mark(cls, overlay);
      caret.style.cssText = css;
      const flag = el('span', 'dx-peer-flag');
      flag.textContent = peer.name;
      flag.style.animationDelay = `${peer.fadeIn}ms`;
      caret.appendChild(flag);
    }
  }

  /** The caret on its page in unscaled page pixels, for placing a floating object beside it. */
  caretOnPage(): { x: number; y: number } | null {
    const rect = this.caretRect(this.editor.sel.focus);
    if (!rect) return null;
    const pr = this.pageRect(rect.ref.page);
    return { x: (rect.x - pr.left) / this.scale, y: (rect.top - pr.top) / this.scale };
  }

  /** A key press as if typed into the editor, so a command can run exactly as its shortcut does. */
  pressKey(init: KeyboardEventInit) {
    this.input.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    );
  }

  /** Where a position is drawn, in client coordinates: the caret's x and the top and height of its line; null when it is not drawn. */
  caretClient(pos: Pos): { x: number; top: number; height: number } | null {
    const r = this.caretRect(pos);
    return r && r.height ? { x: r.x, top: r.top, height: r.height } : null;
  }

  /**
   * The caret's line box in client coordinates (where the caret stands, the top of its line and the
   * line's height) and the font family drawn just before it, which a direct format may not name.
   */
  caretBox(): { x: number; top: number; height: number; font: string } | null {
    const r = this.caretRect(this.editor.sel.focus);
    if (!r) return null;
    const y = r.top + r.height / 2;
    const near = [r.x - 2, r.x + 2]
      .flatMap(x => document.elementsFromPoint?.(x, y) ?? [])
      .find(e => e.tagName === 'SPAN' && this.host.contains(e) && !!e.textContent);
    return { x: r.x, top: r.top, height: r.height, font: near ? getComputedStyle(near).fontFamily : '' };
  }

  /** The caret in client coordinates, for menus opened from the keyboard. */
  caretPoint(): { x: number; y: number } | null {
    const r = this.caretRect(this.editor.sel.focus);
    return r ? { x: r.x, y: r.top + r.height } : null;
  }

  /** The drawn selection's bounds in client coordinates, for a bar floating over it; null when nothing is drawn. */
  selectionBox(): { left: number; top: number; right: number; bottom: number } | null {
    const marks = this.pagesEl.querySelectorAll<HTMLElement>(this.tableSelection?.active ? '.dx-cellsel' : '.dx-sel');
    let box: { left: number; top: number; right: number; bottom: number } | null = null;
    for (const m of Array.from(marks)) {
      const r = m.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      box = box
        ? { left: Math.min(box.left, r.left), top: Math.min(box.top, r.top), right: Math.max(box.right, r.right), bottom: Math.max(box.bottom, r.bottom) }
        : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }
    return box;
  }

  /** Whether the selection is a block of whole table cells. */
  get cellSelection(): boolean {
    return !!this.tableSelection?.active;
  }

  setSpell(check: ((word: string) => boolean) | null) {
    this.spell = check;
    this.drawSpelling(true);
    this.syncPeers();
  }

  /**
   * Wavy marks under words the spell check doesn't know. Only pages whose content changed are
   * redrawn; placeholders, deleted text, numbers, addresses and links are skipped.
   */
  drawSpelling(force: boolean) {
    if (force) {
      for (const v of this.pages) if (!v.pending) this.spellPage(v, force);
      return;
    }
    const pages = this.result.pages;
    if (pages.length < MANY_PAGES) {
      const v = this.pages[this.visiblePage() - 1];
      if (v && !v.pending) this.spellPage(v, false);
      return;
    }
    const [from, to] = this.nearPages(pages, 0, 1);
    for (let i = from; i < to; i++) {
      const v = this.pages[i];
      if (v && !v.pending) this.spellPage(v, false);
    }
  }

  private spellPage(v: PageView, force: boolean) {
    const s = this.scale;
    if (!force && v.spellKey === v.key) return;
    v.spellKey = v.key;
    v.overlay.querySelectorAll('.dx-spell').forEach(e => e.remove());
    const check = this.spell;
    if (!check) return;
    const pr = v.el.getBoundingClientRect();
    const frag = document.createDocumentFragment();
    for (const span of Array.from(
      v.content.querySelectorAll<HTMLElement>(
        '.dx-line > span[data-s]:not(.dx-ph):not(.dx-del):not(.dx-tab):not([data-noproof])'
      )
    )) {
      const text = span.textContent ?? '';
      if (!/\p{L}/u.test(text)) continue;
      for (const m of text.matchAll(/[\p{L}\p{M}\p{N}_@./:'’-]+/gu)) {
        const word = spellWord(m[0]);
        if (!word || check(word.text)) continue;
        const r = scratchRange();
        const at = m.index! + word.start;
        r.setStart(...textPoint(span, at)!);
        r.setEnd(...textPoint(span, at + word.text.length)!);
        for (const box of Array.from(r.getClientRects())) {
          const mark = el('div', 'dx-spell');
          mark.dataset['word'] = word.text;
          mark.style.cssText = `left:${(box.left - pr.left) / s}px;top:${(box.bottom - pr.top) / s - 3}px;width:${box.width / s}px`;
          frag.appendChild(mark);
        }
      }
    }
    v.overlay.appendChild(frag);
  }

  // ---- clipboard for menus ----

  /** Copies the selection to the system clipboard and keeps the formatted slice for pasting here. */
  async copySelection(cut: boolean) {
    if (blockCopy(this, null, cut)) return;
    const objects = this.copyObjects(cut);
    if (objects !== null) {
      await systemClipboard.write(objects);
      this.focus();
      return;
    }
    if (this.editor.collapsed) return;
    const whole = this.editor.selectedWholeTable();
    if (whole) return this.copyTable(whole.id, cut);
    const block = this.editor.selectedCellBlock();
    if (block) {
      await this.writeHeld(this.holdTable(block, true));
      if (cut && this.editable && !this.lockRefuses(...this.editor.ordered())) this.editor.deleteSelection();
      this.focus();
      return;
    }
    const text = this.editor.selectedText();
    this.clipboard = { text, slice: this.editor.copySlice() };
    await systemClipboard.write(text);
    if (cut && this.editable && !this.lockRefuses(...this.editor.ordered()))
      this.editor.deleteSelection();
    this.focus();
  }

  async pasteClipboard() {
    if (!this.editable || this.lockRefuses(...this.editor.ordered())) return;
    const text =
      (await systemClipboard.read()) ?? this.clipboard?.text ?? '';
    if (text && text !== OBJECT_MARK && blockPaste(this, text)) {
      this.focus();
      return;
    }
    if (this.clipboard && (!text || this.clipboard.text === text)) this.pasteKept();
    else if (text && !blockPaste(this, text)) this.editor.insertText(text, '');
    this.focus();
  }

  /**
   * Copies (or cuts) the selected drawing objects, when objects rather than text are selected, and
   * returns the plain text that stands for them on the system clipboard; null when none are.
   */
  private copyObjects(cut: boolean): string | null {
    const refs = this.objects.all;
    if (!refs.length || this.objects.child !== null) return null;
    const slice = this.editor.objectSlice(refs);
    if (!slice.length) return null;
    this.clipboard = { text: OBJECT_MARK, slice, objects: true };
    if (cut && this.editable) this.objects.removeAll();
    return OBJECT_MARK;
  }

  /** Pastes the slice this view copied; copied objects come back as new objects, selected. */
  private pasteKept() {
    const kept = this.clipboard!;
    if (kept.table && kept.cells && this.editor.cellAt()) return void this.editor.pasteCells(kept.table);
    if (kept.table) return this.editor.pasteTable(kept.table);
    if (!kept.objects) {
      this.editor.pasteSlice(kept.slice);
      return;
    }
    // Floating objects belong to the body, a header or a footer; not inside a text box.
    if (this.editor.story?.startsWith('tb:')) return;
    this.objects.select(null);
    const refs = this.editor.pasteSlice(kept.slice, PASTE_SHIFT_PX);
    this.objects.setAll(refs);
  }

  /** Paste Text Only from the menu: the clipboard's plain text in the formatting at the caret. */
  async pastePlainText() {
    if (!this.editable || this.lockRefuses(...this.editor.ordered())) return;
    const text =
      (await systemClipboard.read()) || this.clipboard?.text || '';
    if (text && text !== OBJECT_MARK && !blockPaste(this, text)) this.editor.pasteText(text);
    this.focus();
  }

  // ---- input ----

  private listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement | Document,
    type: K,
    handler: (e: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions
  ) {
    target.addEventListener(type, handler as EventListener, options);
    this.disposers.push(() => target.removeEventListener(type, handler as EventListener, options));
  }

  /** Selects the body equation a double click landed on and reports it. */
  private openEquation(target: Element) {
    const math = target.closest<HTMLElement>('.dx-math');
    const line = math?.closest<HTMLElement>('.dx-line');
    if (!math || !line || line.dataset['story'] || !this.textMode || !this.editable) return;
    const pid = Number(line.dataset['p']);
    this.editor.setSelection({ pid, off: Number(math.dataset['s']) }, { pid, off: Number(math.dataset['e']) });
    this.updateSelection(false);
    this.events.equation?.();
  }

  private bind() {
    const i = this.input;
    this.listen(this.pagesEl, 'pointerdown', e => this.onPointerDown(e));
    this.listen(this.pagesEl, 'dblclick', e => {
      const grip = (e.target as HTMLElement).closest<HTMLElement>('.dx-grip-col');
      if (grip && this.editable) this.editor.autoFitTable(+grip.dataset['table']!);
      this.openEquation(e.target as Element);
    });
    this.listen(this.pagesEl, 'click', e => {
      const ctl = (e.target as HTMLElement).closest<HTMLElement>('.dx-ctl');
      if (ctl && !this.fieldMode && this.editor.collapsed)
        this.events.control?.(ctl.getBoundingClientRect());
    });
    this.listen(this.pagesEl, 'pointermove', e => this.onHover(e));
    this.listen(this.pagesEl, 'pointerleave', e => this.onHover(e));
    this.listen(this.pagesEl, 'dragover', e => {
      if (
        !this.editable ||
        !this.textMode ||
        !this.events.picture ||
        !draggingPicture(e.dataTransfer)
      )
        return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    this.listen(this.pagesEl, 'drop', e => this.onDropPicture(e));
    this.listen(this.pagesEl, 'contextmenu', e => {
      // No "Open image in new tab" for the document's pictures, whatever the mode.
      if ((e.target as HTMLElement).closest('img')) e.preventDefault();
      if (this.fieldMode) {
        e.preventDefault();
        if (!(e.target as HTMLElement).closest('.dx-field') && this.store.selection.size)
          this.setSelection([]);
        this.openMenu(e);
        return;
      }
      if (!this.textMode || (e.target as HTMLElement).closest('.dx-field')) return;
      e.preventDefault();
      const object = (e.target as HTMLElement).closest<HTMLElement>('.dx-frame, [data-obj]');
      if (object && this.editable && this.events.objectMenu) {
        if (object.dataset['obj']) {
          const [pid, index] = object.dataset['obj'].split(':').map(Number);
          if (!this.objects.all.some(r => r.pid === pid && r.index === index))
            this.objects.select({ pid, index });
        }
        if (this.objects.primary) {
          this.events.objectMenu(e.clientX, e.clientY);
          return;
        }
      }
      // A right click outside the selection moves the caret there first, as word processors do.
      const pos = this.hit(e.clientX, e.clientY);
      if (pos && !this.inSelection(pos)) {
        this.editor.setSelection(pos);
        this.updateSelection(false);
      }
      this.focus();
      this.events.textMenu?.(e.clientX, e.clientY);
    });
    this.listen(
      this.host,
      'wheel',
      e => {
        if (!e.ctrlKey && !e.metaKey) {
          // Side to Side: the wheel moves along the row while the pages fit the area's height.
          const fits = this.host.scrollHeight <= this.host.clientHeight + 1;
          if (!this.side || !fits || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
          e.preventDefault();
          const rtl = getComputedStyle(this.pagesEl).direction === 'rtl';
          this.host.scrollLeft += rtl ? -e.deltaY : e.deltaY;
          return;
        }
        e.preventDefault();
        this.zoomStep(e.deltaY < 0 ? 0.1 : -0.1);
      },
      { passive: false }
    );
    this.listen(this.host, 'pointerdown', e => (this.pointerX = e.clientX), {
      capture: true,
      passive: true,
    });
    this.listen(
      this.host,
      'scroll',
      () => {
        this.followScroll();
        this.readAids?.refresh();
        this.events.scroll?.(this.visiblePage());
      },
      { passive: true }
    );
    // On touch screens the keyboard only opens from the click that ends the tap.
    this.listen(this.pagesEl, 'click', () => this.focus());
    // Pages drawn lazily in long documents are all drawn before printing.
    // A flowing view prints its printed pages: laid out before printing and flowing again after.
    let printing: FlowLayout | null = null;
    const beforePrint = () => {
      printing = this.lead ? null : this.layoutEngine.flowLayout;
      if (printing) {
        this.layoutEngine.setFlow(null);
        this.renderAll();
      }
      this.flushPages();
    };
    const afterPrint = () => {
      if (!printing) return;
      this.layoutEngine.setFlow(printing);
      printing = null;
      this.renderAll();
    };
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    this.disposers.push(
      () => window.removeEventListener('beforeprint', beforePrint),
      () => window.removeEventListener('afterprint', afterPrint)
    );
    this.listen(this.input, 'focus', () => {
      focusedViews.set(this.editor, this);
      this.restartBlink();
    });
    this.listen(this.input, 'blur', () => {
      this.caret.classList.remove('dx-blink');
    });
    let swipe: { x: number; y: number } | null = null;
    this.listen(this.host, 'pointerdown', e => {
      swipe =
        this.reading?.paged && e.pointerType !== 'mouse' ? { x: e.clientX, y: e.clientY } : null;
    });
    this.listen(this.host, 'pointerup', e => {
      const r = this.reading;
      const start = swipe;
      swipe = null;
      if (!r || !start) return;
      const dx = e.clientX - start.x;
      if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(e.clientY - start.y) * 1.5) return;
      this.turnPage((r.rtl ? dx > 0 : dx < 0) ? 1 : -1);
    });
    this.listen(document, 'pointermove', e => this.onPointerMove(e));
    this.listen(document, 'pointerup', e => this.onPointerUp(e));
    this.listen(i, 'keydown', e => {
      this.lazyCaret = false;
      this.onKeyDown(e);
    });
    this.listen(i, 'input', e => this.onInput(e as InputEvent));
    this.listen(i, 'compositionstart', () => {
      if (!this.editable) return;
      this.typeIntoSelectedShape();
      if (!this.editor.collapsed) this.editor.deleteSelection();
      this.composition = { start: { ...this.editor.sel.focus }, length: 0 };
    });
    this.listen(i, 'compositionupdate', e => {
      const c = this.composition;
      if (!c) return;
      this.editor.replaceComposition(c.start, c.length, e.data);
      c.length = e.data.length;
    });
    this.listen(i, 'compositionend', e => {
      const c = this.composition;
      if (c) this.editor.replaceComposition(c.start, c.length, e.data);
      this.composition = null;
      i.value = '';
    });
    this.listen(i, 'copy', e => this.onCopy(e, false));
    this.listen(i, 'cut', e => this.onCopy(e, true));
    this.listen(i, 'paste', e => {
      e.preventDefault();
      const plain = this.plainPaste;
      this.plainPaste = false;
      if (!this.editable || this.lockRefuses(...this.editor.ordered())) return;
      const text = e.clipboardData?.getData('text/plain');
      const html = e.clipboardData?.getData('text/html');
      const picture =
        !plain && !text?.trim() && this.events.picture ? pictureFile(e.clipboardData) : null;
      if (picture) return this.events.picture!(picture, null);
      if (text && text !== OBJECT_MARK && blockPaste(this, text)) return;
      this.lazyCaret = true;
      if (plain) {
        if (text && text !== OBJECT_MARK) this.editor.pasteText(text);
      } else if (text && this.clipboard?.text === text) this.pasteKept();
      else if (html) this.editor.pasteHtml(html, text ?? '');
      else if (text) this.editor.insertText(text, '');
    });
  }

  private onDropPicture(e: DragEvent) {
    const file =
      this.editable && this.textMode && this.events.picture ? pictureFile(e.dataTransfer) : null;
    if (!file) return;
    // The host's own drop handler would open the file as a document.
    e.preventDefault();
    e.stopPropagation();
    const pos = this.hit(e.clientX, e.clientY);
    if (pos) {
      this.editor.setSelection(pos);
      this.updateSelection(false);
    }
    const at = this.pointAt(e.clientX, e.clientY);
    this.events.picture!(file, at ? { x: ptToPx(at.x), y: ptToPx(at.y) } : null);
  }

  private onCopy(e: ClipboardEvent, cut: boolean) {
    e.preventDefault();
    if (blockCopy(this, e, cut)) return;
    const objects = this.copyObjects(cut);
    if (objects !== null) {
      e.clipboardData?.setData('text/plain', objects);
      return;
    }
    if (this.editor.collapsed) return;
    const whole = this.editor.selectedWholeTable();
    const block = whole ? null : this.editor.selectedCellBlock();
    if (whole || block) {
      const held = this.holdTable(whole ? this.editor.tableCopy(whole.id)! : block!, !whole);
      e.clipboardData?.setData('text/plain', held.text);
      e.clipboardData?.setData('text/html', held.html);
      if (!cut || !this.editable || this.lockRefuses(...this.editor.ordered())) return;
      if (whole) this.editor.removeTableById(whole.id);
      else this.editor.deleteSelection();
      return;
    }
    const text = this.editor.selectedText();
    e.clipboardData?.setData('text/plain', text);
    this.clipboard = { text, slice: this.editor.copySlice() };
    if (cut && this.editable && !this.lockRefuses(...this.editor.ordered()))
      this.editor.deleteSelection();
  }

  /**
   * Keeps a table for pasting here, and returns what stands for it on the system clipboard. `cells`
   * marks a block of cells, which pastes over the cells at the caret when the caret is in a table.
   */
  private holdTable(table: Table, cells = false): { text: string; html: string } {
    const text = tableText(table);
    this.clipboard = { text, slice: [], table, cells };
    return { text, html: tableHtml(table) };
  }

  /** Copy table and Cut table of the table tools: the table goes on the clipboard whole. */
  async copyTable(id: number, cut: boolean) {
    if (!this.editor.table(id)) return;
    await this.writeHeld(this.holdTable(this.editor.tableCopy(id)!));
    if (cut && this.editable) this.editor.removeTableById(id);
    this.focus();
  }

  private async writeHeld({ text, html }: { text: string; html: string }) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) }),
      ]);
    } catch {
      await navigator.clipboard?.writeText(text).catch(() => undefined);
    }
  }

  /** A table copied here and held for pasting. */
  get heldTable(): Table | null {
    return this.clipboard?.table ?? null;
  }

  private inSelection(pos: Pos): boolean {
    if (this.editor.collapsed) return false;
    const ed = this.editor;
    const within = (a: Pos, b: Pos) => {
      const [from, to] = ed.compare(a, b) <= 0 ? [a, b] : [b, a];
      return ed.compare(from, pos) <= 0 && ed.compare(pos, to) <= 0;
    };
    return within(ed.sel.anchor, ed.sel.focus) || !!ed.targets?.some(r => within(r.anchor, r.focus));
  }

  // ---- outline folding ----

  isFolded(p: Paragraph): boolean {
    return foldedParagraphs.has(p.id);
  }

  /** Folds or unfolds the content under a heading, up to the next heading as high or higher. */
  toggleFold(p: Paragraph, on = !foldedParagraphs.has(p.id)): void {
    if (this.lead) return this.lead.toggleFold(p, on);
    if (on && this.editor.headingLevel(p) === null) return;
    if (on) foldedParagraphs.add(p.id);
    else foldedParagraphs.delete(p.id);
    this.afterFold();
  }

  /** Folds every heading that has content under it, or unfolds them all. */
  foldAll(on: boolean): void {
    if (this.lead) return this.lead.foldAll(on);
    foldedParagraphs.clear();
    if (on)
      for (const p of foldableHeadings(this.editor.doc.body, q => this.editor.headingLevel(q)))
        foldedParagraphs.add(p.id);
    this.afterFold();
  }

  /** The caret leaves hidden text for the heading that hides it, then the pages are laid out again. */
  private afterFold(): void {
    const hidden = hiddenByFolds(this.editor.doc.body, q => this.editor.headingLevel(q));
    const at = this.editor.sel.focus.pid;
    for (const [block, heading] of hidden) {
      const holds = [...walkParagraphs([block])].some(x => x.id === at);
      if (!holds) continue;
      this.editor.setSelection({ pid: heading.id, off: 0 });
      break;
    }
    this.relayout();
  }

  /** A click in the arrow beside a heading's first line folds or unfolds it. */
  private foldHit(e: PointerEvent): boolean {
    const line = (e.target as HTMLElement).closest<HTMLElement>('.dx-line[data-outline]');
    if (!line) return false;
    const box = line.getBoundingClientRect();
    const outside = line.dir === 'rtl' ? e.clientX > box.right : e.clientX < box.left;
    const heading = outside
      ? this.editor.paragraphs().find(x => x.id === Number(line.dataset['p']))
      : undefined;
    if (!heading) return false;
    e.preventDefault();
    this.toggleFold(heading);
    return true;
  }

  /** Typing replaces the characters after the caret instead of pushing them along. */
  overtype = false;

  toggleOvertype(): boolean {
    this.overtype = !this.overtype;
    this.events.overtype?.(this.overtype);
    return this.overtype;
  }

  private onInput(e: InputEvent) {
    if (!this.editable) {
      this.input.value = '';
      this.events.readOnly?.();
      return;
    }
    if (this.composition || e.isComposing) return;
    const text = this.input.value;
    this.input.value = '';
    if (!text) return;
    this.editEpoch++;
    this.lastEditAt = performance.now();
    this.typeIntoSelectedShape();
    if (this.lockRefuses(...this.editor.ordered())) return;
    this.editor.insertText(text, 'typing', this.overtype);
    this.editor.autoCorrectTyped(text);
  }

  /**
   * Typing while one shape is selected types into that shape, as in Word: its text opens (Add Text
   * when it has none) with the caret at the end, instead of the text going to the hidden body caret.
   */
  private typeIntoSelectedShape() {
    const ref = this.selectedObject;
    if (!ref || this.objects.others.length || this.objects.child !== null) return;
    if (!this.editor.objectInfo(ref)?.shape || !this.editShapeText(ref)) return;
    const list = this.editor.paragraphs();
    const last = list[list.length - 1];
    this.editor.setSelection({ pid: last.id, off: paragraphLength(last) });
    this.updateSelection(false);
  }

  private onPointerDown(e: PointerEvent) {
    const target = e.target as HTMLElement;
    if (target.closest('.dx-field, .dx-frame')) return;
    if (e.button !== 0) return;
    if (this.foldHit(e)) return;
    if (this.mode !== 'edit' && !this.textMode) return;
    if (this.fieldMode) {
      this.startMarquee(e);
      return;
    }
    if (this.store.selection.size) this.setSelection([]);
    if (!this.editable) {
      this.pointText(e);
      return;
    }
    if (e.altKey && e.pointerType === 'mouse' && startBlock(this, this.pagesEl, e)) return;
    const noteLine = target.closest<HTMLElement>(
      '.dx-line[data-story^="fn:"], .dx-line[data-story^="en:"]'
    );
    const noteStory = noteLine?.dataset['story'] ?? null;
    if (noteStory && noteStory !== this.editor.story) this.enterNote(noteStory);
    else if (!noteStory && /^(fn|en):/.test(this.editor.story ?? '')) this.exitStory();
    const textOf = this.shapeOfText(target);
    const object =
      target.closest<HTMLElement>('[data-obj]') ??
      textOf?.closest<HTMLElement>('[data-obj]') ??
      null;
    const ownText =
      this.inStoryShape(e.clientX, e.clientY) ||
      (!!this.editor.story?.startsWith('tb:') &&
        target.closest<HTMLElement>('.dx-line')?.dataset['story'] === this.editor.story);
    if (this.editor.story?.startsWith('tb:') && !ownText) this.exitStory();
    if (this.objects.selecting && !object) {
      this.objects.marquee(e);
      return;
    }
    if (object && !ownText && !this.inOtherPart(object)) {
      if (this.onObjectPointer(e, object, textOf)) return;
    } else this.selectObject(null);
    const handle = target.closest<HTMLElement>('.dx-grip');
    if (handle) {
      this.startTableDrag(e, handle);
      return;
    }
    this.selectField(null);
    const now = Date.now();
    const lp = this.lastPointer;
    const again =
      now - lp.time < 400 && Math.abs(e.clientX - lp.x) < 5 && Math.abs(e.clientY - lp.y) < 5;
    lp.count = again ? lp.count + 1 : 1;
    lp.time = now;
    lp.x = e.clientX;
    lp.y = e.clientY;
    const pos = this.hit(e.clientX, e.clientY);
    if (!pos) return;
    this.goalX = null;
    this.touchMode = e.pointerType !== 'mouse';
    if (e.pointerType === 'mouse') e.preventDefault();
    if ((e.ctrlKey || e.metaKey) && this.openLink(pos)) return;
    if (lp.count === 2 && this.switchStory(e.clientY)) return;
    const para = this.editor.para(pos.pid);
    if (lp.count === 2) {
      const [a, b] = this.editor.wordRange(para, pos.off);
      this.editor.setSelection({ pid: para.id, off: a }, { pid: para.id, off: b });
    } else if (lp.count >= 3) {
      this.editor.setSelection(
        { pid: para.id, off: 0 },
        { pid: para.id, off: paragraphLength(para) }
      );
    } else if (e.shiftKey) {
      this.editor.setSelection(this.editor.sel.anchor, pos);
    } else {
      this.editor.setSelection(pos);
      this.dragging = e.pointerType === 'mouse';
    }
    this.pointing = true;
    this.updateSelection(false);
    this.focus();
  }

  /** Caret and selection only, for the read-only modes. */
  private pointText(e: PointerEvent) {
    const lp = this.lastPointer;
    const now = Date.now();
    lp.count =
      now - lp.time < 400 && Math.abs(e.clientX - lp.x) < 5 && Math.abs(e.clientY - lp.y) < 5
        ? lp.count + 1
        : 1;
    lp.time = now;
    lp.x = e.clientX;
    lp.y = e.clientY;
    const pos = this.hit(e.clientX, e.clientY);
    if (!pos) return;
    this.goalX = null;
    this.touchMode = e.pointerType !== 'mouse';
    if (e.pointerType === 'mouse') e.preventDefault();
    const para = this.editor.para(pos.pid);
    if (lp.count === 2) {
      const [a, b] = this.editor.wordRange(para, pos.off);
      this.editor.setSelection({ pid: para.id, off: a }, { pid: para.id, off: b });
    } else if (lp.count >= 3)
      this.editor.setSelection(
        { pid: para.id, off: 0 },
        { pid: para.id, off: paragraphLength(para) }
      );
    else if (e.shiftKey) this.editor.setSelection(this.editor.sel.anchor, pos);
    else {
      this.editor.setSelection(pos);
      this.dragging = e.pointerType === 'mouse';
    }
    this.pointing = true;
    this.updateSelection(false);
    this.focus();
  }

  private startTableDrag(e: PointerEvent, handle: HTMLElement) {
    e.preventDefault();
    const id = +handle.dataset['table']!;
    const index = +handle.dataset['index']!;
    const col = handle.dataset['axis'] === 'col';
    const bidi = handle.dataset['bidi'] === '1';
    const base = this.editor.beginResize(id);
    const rowTop = col ? 0 : this.rowHeightAt(handle);
    const start = col ? e.clientX : e.clientY;
    let latest: PointerEvent | null = null;
    let cancelFrame: Cancel | null = null;
    let moved = false;
    const apply = () => {
      cancelFrame = null;
      const ev = latest;
      latest = null;
      if (!ev) return;
      const travel = (col ? ev.clientX : ev.clientY) - start;
      if (!moved && Math.abs(travel) < TABLE_DRAG_SLOP_PX) return;
      const delta = (travel / this.scale) * 15;
      moved = true;
      if (col) this.editor.dragColumn(id, base, index, bidi ? -delta : delta, false, ev.shiftKey);
      else this.editor.dragRow(id, index, rowTop * 15 + delta);
    };
    const move = (ev: PointerEvent) => {
      latest = ev;
      if (!cancelFrame) cancelFrame = scheduleFrame(apply);
    };
    const dragging = col ? 'dx-resizing-col' : 'dx-resizing-row';
    const up = (ev: PointerEvent) => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      this.host.classList.remove(dragging);
      cancelFrame?.();
      apply();
      if (col && moved) this.editor.endResize(id);
      if (!moved && ev.type === 'pointerup') this.caretAtPoint(e.clientX, e.clientY);
    };
    this.host.classList.add(dragging);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  }

  /** A press on a table border that never became a drag is a click in the text under it. */
  private caretAtPoint(x: number, y: number): void {
    const pos = this.hit(x, y);
    if (!pos) return;
    this.goalX = null;
    this.editor.setSelection(pos);
    this.updateSelection(false);
    this.focus();
  }

  /** Current height of the row above a row handle, from the cell rectangle it closes. */
  private rowHeightAt(handle: HTMLElement): number {
    const bottom = parseFloat(handle.style.top);
    let best = 0;
    for (const r of Array.from(handle.parentElement!.querySelectorAll<HTMLElement>('.dx-rect'))) {
      const top = parseFloat(r.style.top);
      const h = parseFloat(r.style.height);
      if (Math.abs(top + h - bottom) < 0.6) best = Math.max(best, h);
    }
    return best;
  }

  // ---- objects ----

  private inStoryShape(x: number, y: number): boolean {
    const story = this.editor.story;
    if (!story?.startsWith('tb:')) return false;
    const box = this.pagesEl.querySelector(`[data-shape="${story.slice(3)}"]`);
    if (!box) return false;
    const r = box.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  /**
   * The shape whose text line is under the pointer, when that text is not the story being edited.
   * A shape's lines are drawn in the page's text layer, outside the shape's own element.
   */
  private shapeOfText(target: HTMLElement): HTMLElement | null {
    const story = target.closest<HTMLElement>('.dx-line[data-story^="tb:"]')?.dataset['story'];
    if (!story || story === this.editor.story) return null;
    return (
      target
        .closest<HTMLElement>('.dx-page')
        ?.querySelector<HTMLElement>(`[data-shape="${story.slice(3)}"]`) ?? null
    );
  }

  /**
   * A picture of a header or footer that is not being edited is part of the band, as in Word: a click
   * there places the caret in the body and a double click opens the header or footer.
   */
  private inOtherPart(object: HTMLElement): boolean {
    const story = object.closest<HTMLElement>('[data-story]')?.dataset['story'];
    return !!story?.startsWith('part:') && story !== this.editor.story;
  }

  private onObjectPointer(
    e: PointerEvent,
    el: HTMLElement,
    shapeEl: HTMLElement | null = null
  ): boolean {
    const [pid, index] = el.dataset['obj']!.split(':').map(Number);
    const ref: ObjectRef = { pid, index };
    e.preventDefault();
    // A double click opens a text box's text even before the selection frame shows.
    const box = shapeEl ?? (e.target as HTMLElement).closest<HTMLElement>('[data-shape]') ?? el;
    if (this.objects.count(e) === 2 && this.enterShape(box, { x: e.clientX, y: e.clientY }))
      return true;
    // Shift+click adds floating objects to the selection, to group them.
    const add =
      e.shiftKey &&
      this.editor.objectInfo(ref)?.kind === 'anchor' &&
      this.editor.objectInfo(this.objects.primary ?? ref)?.kind === 'anchor';
    this.objects.select(ref, add);
    this.focus();
    return true;
  }

  /** Opens the text of a shape as a story, with the caret at the client point `at` when given. */
  private enterShape(el: HTMLElement, at?: { x: number; y: number }): boolean {
    if (el.dataset['text'] !== '1') {
      if (!el.dataset['obj'] || !this.editable) return false;
      const [pid, index] = el.dataset['obj'].split(':').map(Number);
      return this.editShapeText({ pid, index });
    }
    this.storyPage = +el.closest<HTMLElement>('.dx-page')!.dataset['page']! - 1;
    this.selectObject(null);
    this.editor.setStory('tb:' + el.dataset['shape']);
    this.renderAll();
    const pos = at && this.hit(at.x, at.y);
    if (pos) {
      this.editor.setSelection(pos);
      this.updateSelection(false);
    }
    this.events.document();
    this.focus();
    return true;
  }

  /** Word's Add Text and Edit Text: gives the shape a text story when it has none, then opens it. */
  editShapeText(ref: ObjectRef): boolean {
    let shape = this.editor.objectInfo(ref)?.shape;
    if (!shape) return false;
    if (!shape.blocks) {
      if (!this.editor.addShapeText(ref)) return false;
      shape = this.editor.objectInfo(ref)?.shape;
      this.renderAll();
    }
    const el = shape && this.pagesEl.querySelector<HTMLElement>(`[data-shape="${shape.id}"]`);
    return !!el && el.dataset['text'] === '1' && this.enterShape(el);
  }

  /** The floating objects drawn on a page with their names (wp:docPr name), top of the stack first. */
  pageObjects(
    page: number
  ): { ref: ObjectRef; name: string; hidden: boolean; kind: 'picture' | 'shape' | 'textBox' | 'group' | 'other' }[] {
    const draws = this.result.pages[page - 1]?.draws ?? [];
    const anchors = draws.filter(
      (d): d is Extract<Draw, { t: 'anchor' }> =>
        d.t === 'anchor' && !d.story && d.inline.kind === 'anchor'
    );
    return stackOrder(anchors)
      .reverse()
      .map(d => {
        const i = d.inline;
        const kind = i.group
          ? 'group'
          : i.shape
            ? i.shape.blocks && isTextBox(i.run)
              ? 'textBox'
              : 'shape'
            : i.src
              ? 'picture'
              : 'other';
        return { ref: { pid: d.para.id, index: d.index }, name: objectName(i.run), hidden: objectHidden(i.run), kind };
      });
  }

  selectObject(ref: ObjectRef | null) {
    this.objects.select(ref);
  }

  get selectedObject(): ObjectRef | null {
    return this.objects.primary;
  }

  /** Current page position of the selected object, for wrap changes. */
  selectedPosition(): { x: number; y: number } {
    const box = this.objects.primary && this.objects.box(this.objects.primary);
    return box ? { x: box.x, y: box.y } : { x: 96, y: 96 };
  }

  private openLink(pos: Pos): boolean {
    const link = this.editor.linkAt(pos);
    if (!link) return false;
    const id = link.wrap.el.getAttributeNS(
      'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
      'id'
    );
    const bookmark = link.wrap.el.getAttributeNS(
      'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
      'anchor'
    );
    const target = id ? this.editor.doc.linkTarget(id) : bookmark ? `#${bookmark}` : null;
    // Only http(s), mailto, tel and #bookmarks are followed; script and data addresses are dropped.
    const safe = safeLink(target);
    if (safe?.kind === 'url') window.open(safe.href, '_blank', 'noopener,noreferrer');
    else if (safe?.kind === 'bookmark') {
      const at = this.editor.bookmarkPos(safe.name);
      if (at) {
        this.editor.setSelection(at, at);
        this.revealPos(at);
      }
    }
    return !!target;
  }

  /** Opens a note's text; it sits on the page with its reference. */
  enterNote(key: string) {
    const page = this.result.pages.findIndex(p =>
      p.draws.some(d => d.t === 'line' && d.story === key)
    );
    this.storyPage = Math.max(page, 0);
    this.editor.setStory(key);
    this.renderAll();
    this.events.document();
    this.focus();
  }

  /** 1-based page of a body paragraph, for a table of contents. */
  pageOf = (p: Paragraph): number => {
    const mapped = this.paraPage.get(p.id);
    if (mapped !== undefined) return mapped + 1;
    const first = this.bodyLines.get(p.id)?.[0];
    if (first && this.result.pages[first.page]?.draws.includes(first.draw)) return first.page + 1;
    for (const page of this.result.pages) {
      if (page.draws.some(d => d.t === 'line' && d.para.id === p.id)) return page.index + 1;
    }
    return 1;
  };

  /** Double click in the margin opens that page's header or footer; in the body it returns there. */
  private switchStory(y: number): boolean {
    const index = this.pageIndexAt(y);
    const page = this.result.pages[index];
    if (!page) return false;
    const inPage = (y - this.pageRect(index).top) / this.scale;
    const zone = inPage < page.top ? 'header' : inPage > page.bottom ? 'footer' : null;
    if (zone) {
      this.editPart(zone, index);
      return true;
    }
    if (this.editor.story) {
      this.exitStory();
      return true;
    }
    return false;
  }

  /** Opens the header or footer of a page, creating one if the section has none. */
  editPart(kind: 'header' | 'footer', index = this.currentPage() - 1) {
    const page = this.result.pages[index];
    if (!page) return;
    const ed = this.editor;
    let ref = kind === 'header' ? page.headerRef : page.footerRef;
    if (!ref) {
      ed.setStory(null);
      ed.recordChange();
      ref = ed.doc.createPart(kind, page.source, ed.currentParaBidi(), page.partType);
    }
    this.storyPage = index;
    ed.setStory('part:' + ref);
    this.renderAll();
    this.events.document();
    this.focus();
  }

  /** The paragraph ending the section of the page in view, or of the header or footer being edited. */
  sectionOfPage(): Paragraph | null {
    const index = this.editor.story?.startsWith('part:') ? this.storyPage : this.currentPage() - 1;
    return this.result.pages[index]?.source ?? null;
  }

  /** After the header options change, edits the header or footer that now applies to the same page. */
  reopenPart() {
    const id = this.editor.story?.startsWith('part:') ? this.editor.story.slice(5) : null;
    const kind = id ? this.editor.doc.headers.get(id)?.kind : null;
    if (kind === 'header' || kind === 'footer') this.editPart(kind, this.storyPage);
  }

  exitStory() {
    this.editor.setStory(null);
    this.renderAll();
    this.events.document();
    this.focus();
  }

  private onHover(e: PointerEvent) {
    if (this.dragging || e.pointerType !== 'mouse' || this.editor.story) return;
    const over = e.target instanceof Element && !!e.target.closest('.dx-cm');
    if (!over && !this.hovering) return;
    this.hovering = over;
    this.events.hover?.(over ? this.hit(e.clientX, e.clientY) : null);
  }

  private onPointerMove(e: PointerEvent) {
    if (!this.dragging) return;
    const pos = this.hit(e.clientX, e.clientY);
    if (pos && !samePos(pos, this.editor.sel.focus)) {
      this.editor.sel = { anchor: this.editor.sel.anchor, focus: pos };
      this.updateSelection(false);
    }
    // A selection dragged to the top or bottom edge keeps going onto the pages out of view.
    this.selectScroll ??= edgeScroll(this.host, ev => this.onPointerMove(ev));
    this.selectScroll.at(e);
  }

  private onPointerUp(e: PointerEvent) {
    this.dragging = false;
    this.selectScroll?.stop();
    this.selectScroll = null;
    if (!this.pointing) return;
    this.pointing = false;
    // A touch double tap selects on its second gesture; let it settle first.
    if (e.pointerType === 'mouse') this.events.selectionEnd?.();
    else scheduleAfter(() => this.events.selectionEnd?.(), 0);
  }

  private onKeyDown(e: KeyboardEvent) {
    if (this.composition || e.isComposing) return;
    this.plainPaste = false;
    if (this.reading && this.readingKey(e)) {
      e.preventDefault();
      return;
    }
    if (this.events.shortcut?.(e)) {
      e.preventDefault();
      return;
    }
    if (this.fieldKey(e)) {
      e.preventDefault();
      return;
    }
    if (this.textMode && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
      e.preventDefault();
      const at = this.caretPoint();
      if (at) this.events.textMenu?.(at.x, at.y);
      return;
    }
    if (!this.textMode) return;
    if (!this.editable) {
      this.readOnlyKey(e);
      return;
    }
    if (this.gateRefuses(e.key, e.ctrlKey || e.metaKey) || this.lockRefusesKey(e)) {
      e.preventDefault();
      return;
    }
    const ed = this.editor;
    if (blockKey(this, e)) {
      e.preventDefault();
      return;
    }
    if (this.objects.key(e)) {
      e.preventDefault();
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key;
    let handled = true;
    if (this.extendLevel && key === 'Escape') {
      this.extendLevel = 0;
      e.preventDefault();
      return;
    }
    if (key !== 'F8' && !MOVE_KEYS.includes(key) && !MODIFIER_KEYS.includes(key)) this.extendLevel = 0;
    const extend = e.shiftKey || this.extendLevel > 0;
    if (e.altKey && this.altKey(e)) {
      e.preventDefault();
      return;
    }
    if (mod && !e.altKey && e.shiftKey && e.code === 'KeyC') {
      this.copiedFormat = ed.formatAt();
      e.preventDefault();
      return;
    }
    if (mod && !e.altKey && e.shiftKey && e.code === 'KeyV') {
      if (this.copiedFormat) {
        if (ed.pasteFormat(this.copiedFormat)) this.notifyFormat();
        e.preventDefault();
        return;
      }
      // The browser's own paste event follows and carries the clipboard without a permission prompt.
      this.plainPaste = true;
      return;
    }
    if (mod && !e.altKey) {
      const lower = key.toLowerCase();
      const code = e.code;
      if (this.softHyphenKey(e)) ed.insertSoftHyphen();
      else if (lower === 'z' || code === 'KeyZ') e.shiftKey ? ed.redo() : ed.undo();
      else if (lower === 'y' || code === 'KeyY') this.redoOrRepeat();
      else if ((lower === 'a' || code === 'KeyA') && !e.shiftKey) this.selectAll();
      else if (lower === 'b' || code === 'KeyB') {
        const s = ed.currentStyle();
        const on = s.rtl ? s.boldCs : s.bold;
        this.repeatable(() => ed.toggleRun(['b', 'bCs'], on));
      } else if (lower === 'i' || code === 'KeyI') {
        const s = ed.currentStyle();
        const on = s.rtl ? s.italicCs : s.italic;
        this.repeatable(() => ed.toggleRun(['i', 'iCs'], on));
      } else if (lower === 'u' || code === 'KeyU') {
        const on = !!ed.currentStyle().underline;
        this.repeatable(() => ed.toggleUnderline(on));
      } else if (this.formatKey(e)) {
        this.repeat = () => this.formatKey(e);
        this.notifyFormat();
      } else if (
        ![
          'ArrowLeft',
          'ArrowRight',
          'ArrowUp',
          'ArrowDown',
          'Home',
          'End',
          'PageUp',
          'PageDown',
          'Backspace',
          'Delete',
        ].includes(key)
      ) {
        handled = false;
      }
      if (
        handled &&
        ![
          'ArrowLeft',
          'ArrowRight',
          'ArrowUp',
          'ArrowDown',
          'Home',
          'End',
          'PageUp',
          'PageDown',
          'Backspace',
          'Delete',
        ].includes(key)
      ) {
        e.preventDefault();
        return;
      }
    }
    switch (key) {
      case 'Escape':
        if (ed.story) {
          const shape = ed.story.startsWith('tb:')
            ? this.pagesEl
                .querySelector(`[data-shape="${ed.story.slice(3)}"]`)
                ?.closest<HTMLElement>('[data-obj]')
            : null;
          this.exitStory();
          // Leaving a shape's text selects the shape, as Word does.
          if (shape?.dataset['obj']) {
            const [pid, index] = shape.dataset['obj'].split(':').map(Number);
            this.selectObject({ pid, index });
          }
        } else handled = false;
        break;
      case 'Enter':
        if (mod && e.shiftKey) ed.insertColumnBreak();
        else if (e.shiftKey) ed.lineBreak();
        else if (mod) ed.insertPageBreak();
        else {
          ed.autoLinkBeforeCaret();
          ed.enter();
        }
        break;
      case 'Backspace':
        if (ed.selectedWholeTable()) ed.tableDelete();
        else if (!ed.undoAutoCorrect()) ed.backspace(mod);
        break;
      case 'Delete':
        if (ed.selectedWholeTable()) ed.tableDelete();
        else ed.del(mod);
        break;
      case 'Insert':
        if (mod || e.shiftKey) handled = false;
        else this.toggleOvertype();
        break;
      case 'Tab':
        if (!ed.tabCell(e.shiftKey) && !ed.indentList(e.shiftKey ? -1 : 1)) ed.insertText('\t', '');
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
        this.moveHorizontal(key === 'ArrowLeft', mod, extend);
        break;
      case 'ArrowUp':
      case 'ArrowDown':
        if (mod) this.moveParagraph(key === 'ArrowDown' ? 1 : -1, extend);
        else this.moveVertical(key === 'ArrowDown' ? 1 : -1, extend);
        break;
      case 'Home':
      case 'End':
        this.moveLineEdge(key === 'End', mod, extend);
        break;
      case 'PageUp':
      case 'PageDown':
        this.movePage(key === 'PageDown' ? 1 : -1, mod || this.side, extend);
        break;
      case 'F3':
        if (e.shiftKey && ed.changeCase()) this.notifyFormat();
        else handled = e.shiftKey;
        break;
      case 'F4':
        if (mod || e.shiftKey || e.altKey) handled = false;
        else this.redoOrRepeat();
        break;
      case 'F5':
        if (e.shiftKey && !mod && !e.altKey) this.goToLastEdit();
        else handled = false;
        break;
      case 'F8':
        if (mod || e.altKey) handled = false;
        else if (e.shiftKey) this.extendLevel = Math.max(0, this.extendLevel - 1);
        else this.extendSelection();
        break;
      case 'F9':
        if (mod && e.shiftKey && !e.altKey) {
          if (ed.unlinkFields()) this.notifyFormat();
        } else handled = false;
        break;
      default:
        handled = false;
    }
    if (handled) e.preventDefault();
  }

  /**
   * Word's formatting keys with Ctrl: L, E, R, J align (L and R by the side they show on, also in
   * right-to-left paragraphs); ] and [ change the size by a point, Shift+. and Shift+, by a step of
   * the size list; = subscript, Shift+= superscript; Space clears character formatting, Q paragraph
   * formatting; M indents, Shift+M outdents; 1, 2 and 5 set the line spacing;
   * Shift+D, W and H underline double, underline words and hide; T and Shift+T hang the indent;
   * Shift+L bullets. True when the key was one of them.
   */
  private formatKey(e: KeyboardEvent): boolean {
    const ed = this.editor;
    const code = e.code;
    const align = ALIGN_KEYS[code];
    if (align && !e.shiftKey) {
      const rtl = ed.currentParaBidi();
      ed.setAlignment(
        align === 'visual-left'
          ? rtl
            ? 'right'
            : 'left'
          : align === 'visual-right'
            ? rtl
              ? 'left'
              : 'right'
            : align
      );
      return true;
    }
    if (
      code === 'BracketRight' ||
      code === 'BracketLeft' ||
      (e.shiftKey && (code === 'Period' || code === 'Comma'))
    ) {
      const up = code === 'BracketRight' || code === 'Period';
      ed.stepFontSize(size =>
        code.startsWith('Bracket')
          ? Math.min(1638, Math.max(1, Math.round(size) + (up ? 1 : -1)))
          : stepSize(size, up)
      );
      return true;
    }
    if (code === 'Equal') {
      ed.toggleVertAlign(e.shiftKey ? 'superscript' : 'subscript');
      return true;
    }
    if ((code === 'Space' || code === 'KeyQ') && !e.shiftKey) {
      const run = code === 'Space';
      void import('./style-edit').then(m => {
        m.clearFormatting(ed, false, { run, para: !run });
        this.notifyFormat();
      });
      return true;
    }
    if (code === 'KeyM') {
      ed.indent(e.shiftKey ? -1 : 1);
      return true;
    }
    if (e.shiftKey && (code === 'KeyA' || code === 'KeyK')) {
      const name = code === 'KeyA' ? 'caps' : 'smallCaps';
      const s = ed.currentStyle();
      ed.toggleRun([name], name === 'caps' ? s.caps : s.smallCaps);
      return true;
    }
    const spacing = e.shiftKey ? undefined : LINE_SPACING_KEYS[code];
    if (spacing) {
      ed.setLineSpacing(spacing);
      return true;
    }
    if (code === 'KeyT') {
      ed.hangingIndent(e.shiftKey ? -1 : 1);
      return true;
    }
    if (code === 'KeyL' && e.shiftKey) {
      ed.toggleList('bullet');
      return true;
    }
    if (e.shiftKey && (code === 'KeyD' || code === 'KeyW')) {
      ed.underlineAs(code === 'KeyD' ? 'double' : 'words');
      return true;
    }
    if (e.shiftKey && code === 'KeyH') {
      ed.toggleRun(['vanish'], !!ed.currentStyle().hidden);
      return true;
    }
    return false;
  }

  /**
   * Word's keys with Alt: Ctrl+Alt+C, R, T and period type ©, ®, ™ and …; Ctrl+Alt+H highlights;
   * Alt+Shift+D, T and P insert the
   * date, time and page number as fields; Alt+X turns hex digits into the character and back;
   * Alt+Backspace undoes. True when the key was one of them.
   */
  private altKey(e: KeyboardEvent): boolean {
    const ed = this.editor;
    const code = e.code;
    if (e.ctrlKey || e.metaKey) {
      if (e.shiftKey) return false;
      // AltGr arrives as Ctrl+Alt: a key that typed its own AltGr character is left to type it.
      const sym = SYMBOL_KEYS[code];
      if (sym && e.key.toLowerCase() === sym.key) {
        ed.insertText(sym.text, '');
        return true;
      }
      if (code === 'KeyH' && e.key.toLowerCase() === 'h') {
        ed.setRunValue('highlight', ed.highlightAt() ? null : { val: 'yellow' });
        this.notifyFormat();
        return true;
      }
      return false;
    }
    // On a Mac, Option with a letter types a character.
    if (isMac()) return false;
    if (e.shiftKey) {
      if (code === 'KeyD' || code === 'KeyT') {
        ed.insertDateTimeField(code === 'KeyT');
        return true;
      }
      if (code === 'KeyP') {
        const page = this.lineFor(ed.sel.focus)?.page ?? 0;
        ed.insertField('PAGE', String(page + 1));
        return true;
      }
      return false;
    }
    if (code === 'KeyX') return ed.toggleUnicode();
    if (code === 'Backspace') {
      ed.undo();
      return true;
    }
    return false;
  }

  /** F8: the first press starts extending the selection with the movement keys, then word, paragraph, all. */
  private extendLevel = 0;

  private extendSelection() {
    const ed = this.editor;
    this.extendLevel++;
    const pos = ed.sel.focus;
    const p = ed.para(pos.pid);
    if (this.extendLevel === 2) {
      const [a, b] = ed.wordRange(p, pos.off);
      if (b > a) ed.setSelection({ pid: p.id, off: a }, { pid: p.id, off: b });
    } else if (this.extendLevel === 3) {
      ed.setSelection({ pid: p.id, off: 0 }, { pid: p.id, off: paragraphLength(p) });
    } else if (this.extendLevel >= 4) {
      this.selectAll();
      return;
    } else return;
    this.updateSelection(true);
  }

  /** Shift+F5: back to where an earlier edit started; pressed again, the one before that. */
  private goToLastEdit() {
    const list = this.editor.recentEditPositions(3);
    if (!list.length) return;
    const at = list.findIndex(p => samePos(p, this.editor.sel.focus));
    this.moveTo(list[(at + 1) % list.length], false);
  }

  /** Ctrl+Shift+C keeps the caret's formatting here for Ctrl+Shift+V; until then Ctrl+Shift+V pastes plain text. */
  private copiedFormat: { rPr: Element | null; pPr: Element | null } | null = null;

  /** The last formatting key, for F4 and Ctrl+Y when there is nothing to redo. */
  private repeat: (() => void) | null = null;

  private repeatable(action: () => void) {
    this.repeat = action;
    action();
    this.notifyFormat();
  }

  private redoOrRepeat() {
    if (this.editor.canRedo) this.editor.redo();
    else if (this.repeat) {
      this.repeat();
      this.notifyFormat();
    }
  }

  /**
   * Ctrl+Up goes to the start of the paragraph, or of the one before when already there; Ctrl+Down
   * to the start of the next. With Shift, Down extends to the end of the paragraph instead, so a
   * selection grows a paragraph at a time.
   */
  private moveParagraph(dir: 1 | -1, extend: boolean) {
    this.goalX = null;
    const pos = this.editor.sel.focus;
    const list = this.editor.paragraphs();
    const i = this.rankOf(list, pos.pid);
    const p = list[i];
    if (!p) return;
    if (dir < 0) {
      const to = pos.off > 0 ? p : (list[i - 1] ?? p);
      this.moveTo({ pid: to.id, off: 0 }, extend);
      return;
    }
    const len = paragraphLength(p);
    const next = list[i + 1];
    if (extend) {
      const to = pos.off < len || !next ? p : next;
      this.moveTo({ pid: to.id, off: paragraphLength(to) }, true);
    } else this.moveTo(next ? { pid: next.id, off: 0 } : { pid: p.id, off: len }, false);
  }

  /** Moving and selecting still work when the text can't change. */
  private readOnlyKey(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key;
    if (mod && (key.toLowerCase() === 'a' || e.code === 'KeyA')) this.selectAll();
    else if (key === 'ArrowLeft' || key === 'ArrowRight')
      this.moveHorizontal(key === 'ArrowLeft', mod, e.shiftKey);
    else if ((key === 'ArrowUp' || key === 'ArrowDown') && mod)
      this.moveParagraph(key === 'ArrowDown' ? 1 : -1, e.shiftKey);
    else if (key === 'ArrowUp' || key === 'ArrowDown')
      this.moveVertical(key === 'ArrowDown' ? 1 : -1, e.shiftKey);
    else if (key === 'Home' || key === 'End') this.moveLineEdge(key === 'End', mod, e.shiftKey);
    else if (key === 'PageUp' || key === 'PageDown')
      this.movePage(key === 'PageDown' ? 1 : -1, mod || this.side, e.shiftKey);
    else if (mod || key === 'Tab' || key === 'Escape') return;
    // Typing keys are swallowed; there is nothing to type into.
    else if (key.length !== 1 && !['Enter', 'Backspace', 'Delete'].includes(key)) return;
    else this.events.readOnly?.();
    e.preventDefault();
  }

  private notifyFormat() {
    this.events.selection();
  }

  selectAll() {
    const list = this.editor.paragraphs();
    const last = list[list.length - 1];
    this.editor.setSelection(
      { pid: list[0].id, off: 0 },
      { pid: last.id, off: paragraphLength(last) }
    );
    this.updateSelection(false);
  }

  /** `atLineEnd`: the caret sits at the end of its wrapped line, not at the start of the next one. */
  private moveTo(pos: Pos, extend: boolean, atLineEnd = false) {
    this.lineEnd = atLineEnd ? pos : null;
    const sel = this.editor.sel;
    this.editor.setSelection(extend ? sel.anchor : pos, pos);
    this.updateSelection(true);
  }

  private neighbour(pos: Pos, forward: boolean): Pos {
    const p = this.editor.para(pos.pid);
    const list = this.editor.paragraphs();
    const i = this.rankOf(list, p.id);
    if (forward) {
      if (pos.off < paragraphLength(p)) return { pid: p.id, off: pos.off + 1 };
      return list[i + 1] ? { pid: list[i + 1].id, off: 0 } : pos;
    }
    if (pos.off > 0) return { pid: p.id, off: pos.off - 1 };
    const prev = list[i - 1];
    return prev ? { pid: prev.id, off: paragraphLength(prev) } : pos;
  }

  private ranks: { list: Paragraph[]; at: Map<number, number> } | null = null;

  /** Where a paragraph stands in the editor's list; the map is built again only when the list is a new array. */
  private rankOf(list: Paragraph[], pid: number): number {
    if (this.ranks?.list !== list)
      this.ranks = { list, at: new Map(list.map((x, i) => [x.id, i])) };
    return this.ranks.at.get(pid) ?? -1;
  }

  /** Arrow keys move visually: the candidate on the same line that lands on the requested side wins. */
  private moveHorizontal(left: boolean, word: boolean, extend: boolean) {
    this.goalX = null;
    const ed = this.editor;
    const pos = ed.sel.focus;
    if (!ed.collapsed && !extend) {
      const [a, b] = ed.ordered();
      const rtl = this.lineFor(a)?.draw.line.rtl ?? false;
      this.moveTo(left !== rtl ? a : b, false);
      return;
    }
    const ref = this.lineFor(pos);
    const rtlPara = ref?.draw.line.rtl ?? false;
    const forwardDefault = left === rtlPara;
    if (word) {
      const p = ed.para(pos.pid);
      const off = ed.wordBoundary(p, pos.off, forwardDefault ? 1 : -1);
      this.moveTo(
        off === pos.off ? this.neighbour(pos, forwardDefault) : { pid: p.id, off },
        extend
      );
      return;
    }
    let next = this.neighbour(pos, forwardDefault);
    if (ref) {
      const x0 = this.caretX(ref, pos.off);
      const l = ref.draw.line;
      const fits = (o: number) => o >= l.start && (o < l.end || (l.isLast && o <= l.end));
      const visual = (o: number) => {
        if (!fits(o)) return false;
        const x = this.caretX(ref, o);
        return left ? x < x0 - 0.25 : x > x0 + 0.25;
      };
      const logical = forwardDefault ? pos.off + 1 : pos.off - 1;
      const other = forwardDefault ? pos.off - 1 : pos.off + 1;
      if (!visual(logical) && visual(other)) next = { pid: pos.pid, off: other };
      else if (!visual(logical)) {
        // At the edge of a run of the other direction the visual neighbour is not off+-1: take the nearest offset on that side.
        let best = -1;
        let bestDist = Infinity;
        for (let o = l.start; o <= l.end; o++) {
          if (o === pos.off || !visual(o)) continue;
          const d = Math.abs(this.caretX(ref, o) - x0);
          if (d < bestDist) {
            bestDist = d;
            best = o;
          }
        }
        if (best >= 0) next = { pid: pos.pid, off: best };
      }
    }
    this.moveTo(next, extend);
  }

  /**
   * The line an Up or Down arrow reaches from inside a table cell: the next line of the same cell,
   * else the line of the row above or below nearest across, else the first line past the table.
   * Cell lines are drawn cell by cell along a row, so the next drawn line is the next cell, not the one below.
   */
  private cellTarget(ref: LineRef, pos: Pos, dir: 1 | -1, x: number): LineRef | undefined {
    const ed = this.editor;
    const here = ed.cellAt(pos);
    if (!here) return undefined;
    this.indexPage(ref.page);
    const list = this.pageRefs[ref.page]?.ordered ?? [];
    const at = list.indexOf(ref);
    if (at < 0) return undefined;
    const cellOf = (r: LineRef) => ed.cellAt({ pid: r.draw.para.id, off: 0 });
    const near = list[at + dir];
    if (near && cellOf(near)?.cell === here.cell) return near;
    let row = Infinity;
    for (const r of list) {
      const c = cellOf(r);
      if (c?.table === here.table && (c.rowIndex - here.rowIndex) * dir > 0)
        row = Math.min(row, Math.abs(c.rowIndex - here.rowIndex));
    }
    if (row < Infinity) {
      let best: LineRef | undefined;
      let bestScore = Infinity;
      for (const r of list) {
        const c = cellOf(r);
        if (c?.table !== here.table || c.rowIndex - here.rowIndex !== row * dir) continue;
        const box = r.el.getBoundingClientRect();
        const dx = x < box.left ? box.left - x : x > box.right ? x - box.right : 0;
        const score = dx * 100000 + (dir > 0 ? box.top : -box.top);
        if (score < bestScore) {
          bestScore = score;
          best = r;
        }
      }
      return best;
    }
    for (let k = at + dir; k >= 0 && k < list.length; k += dir)
      if (cellOf(list[k])?.table !== here.table) return list[k];
    return undefined;
  }

  private moveVertical(dir: 1 | -1, extend: boolean) {
    const pos = this.editor.sel.focus;
    const ref = this.lineFor(pos);
    if (!ref) return;
    const x = this.goalX ?? this.caretX(ref, pos.off);
    const target = this.cellTarget(ref, pos, dir, x) ?? this.nextRef(ref, dir);
    if (!target) return;
    const goal = x;
    this.moveTo({ pid: target.draw.para.id, off: this.offsetInLine(target, goal) }, extend);
    this.goalX = goal;
  }

  /**
   * PageDown and PageUp move the caret a screen down or up, keeping its column, and scroll with it;
   * with Ctrl they go to the start of the next or previous page, as Word's Browse by Page does.
   */
  private movePage(dir: 1 | -1, byPage: boolean, extend: boolean) {
    const pos = this.editor.sel.focus;
    const ref = this.lineFor(pos);
    if (!ref) return;
    if (byPage) {
      this.goalX = null;
      const page = ref.page + 1 + dir;
      const start = this.firstBodyLine(page);
      if (start) {
        this.moveTo(start, extend);
        this.scrollToPage(page);
      } else if (dir < 0 && page < 1) this.moveLineEdge(false, true, extend);
      else if (dir > 0 && page > this.result.pages.length) this.moveLineEdge(true, true, extend);
      return;
    }
    const x = this.goalX ?? this.caretX(ref, pos.off);
    const r = ref.el.getBoundingClientRect();
    const view = Math.max(this.host.clientHeight - 48, 120);
    const next = this.hit(x, r.top + r.height / 2 + dir * view);
    if (!next) return;
    if (samePos(next, pos)) {
      this.moveLineEdge(dir > 0, true, extend);
      return;
    }
    this.host.scrollTop += dir * view;
    this.moveTo(next, extend);
    this.goalX = x;
  }

  private moveLineEdge(end: boolean, doc: boolean, extend: boolean) {
    this.goalX = null;
    const ed = this.editor;
    if (doc) {
      const list = ed.paragraphs();
      const p = end ? list[list.length - 1] : list[0];
      this.moveTo({ pid: p.id, off: end ? paragraphLength(p) : 0 }, extend);
      return;
    }
    const pos = ed.sel.focus;
    const ref = this.lineFor(pos);
    if (!ref) {
      // A paragraph whose lines are not drawn (off screen): its own start and end.
      this.moveTo({ pid: pos.pid, off: end ? paragraphLength(ed.para(pos.pid)) : 0 }, extend);
      return;
    }
    const l: Line = ref.draw.line;
    // On a wrapped line, End goes after its last character, even when that is no space; the
    // offset equals the next line's start, so the caret is told which of the two lines it is on.
    this.moveTo({ pid: pos.pid, off: end ? l.end : l.start }, extend, end && !l.isLast);
  }

  // ---- placed fields ----

  setMode(mode: ViewMode) {
    this.mode = mode;
    this.store.selection = new Set();
    this.selectedField = null;
    this.pagesEl.dataset['mode'] = mode;
    // A read-only input keeps phone keyboards closed while the text can only be read.
    this.input.readOnly = !this.editable;
    this.ruler.update();
    this.renderFields();
    this.syncPeers();
    this.events.fields(null);
  }

  setFieldMode(on: boolean) {
    this.fieldMode = on;
    this.ruler.update();
    this.pagesEl.classList.toggle('dx-placing', on);
    if (!on) this.selectField(null);
  }

  setDecor(
    grid: boolean,
    rulers: boolean,
    marks = this.pagesEl.classList.contains('dx-show-marks')
  ) {
    this.pagesEl.classList.toggle('dx-show-grid', grid);
    this.pagesEl.classList.toggle('dx-show-rulers', rulers);
    this.ruler.show(rulers);
    this.pagesEl.classList.toggle('dx-show-marks', marks);
    this.syncPeers();
  }

  /** Lets table borders be dragged to resize, or leaves them out so a click near a border is always a click in the text. */
  setTableResize(on: boolean): void {
    this.pagesEl.classList.toggle('dx-no-table-resize', !on);
    this.syncPeers();
  }

  /** Shows or hides a dotted frame round the text area of each page (Word's text boundaries). */
  setTextBoundaries(on: boolean): void {
    if (this.lead) return this.lead.setTextBoundaries(on);
    this.pagesEl.classList.toggle('dx-show-bounds', on);
    this.syncPeers();
  }

  /** Shades the results of fields grey, as Word's field shading does. */
  setFieldShading(on: boolean): void {
    if (this.lead) return this.lead.setFieldShading(on);
    this.pagesEl.classList.toggle('dx-show-fields', on);
    this.syncPeers();
  }

  /** Page and point position under a client coordinate. */
  pointAt(x: number, y: number): { page: number; x: number; y: number } | null {
    // The holder has the page's box; measuring it does not lay out pages skipped off screen.
    const at = this.pageAtPoint(x, y);
    if (!at) return null;
    const r = at.rect;
    return {
      page: at.index + 1,
      x: pxToPt((x - r.left) / this.scale),
      y: pxToPt((y - r.top) / this.scale),
    };
  }

  /** The page element under a client point, for drop highlights. */
  pageElementAt(x: number, y: number): HTMLElement | null {
    const at = this.pointAt(x, y);
    return at ? (this.pages[at.page - 1]?.el ?? null) : null;
  }

  dropField(type: FieldType, x: number, y: number): SignatureField | null {
    const at = this.pointAt(x, y);
    return at ? this.store.create(type, at.page, at.x, at.y) : null;
  }

  /** Adds a field whose bottom sits on the caret line, starting at the caret: a signature over a signature line. */
  addFieldAtCaret(type: FieldType): SignatureField | null {
    const rect = this.caretRect(this.editor.sel.focus);
    if (!rect) return null;
    const pr = this.pageRect(rect.ref.page);
    const m = FIELD_META[type];
    const x = pxToPt((rect.x - pr.left) / this.scale);
    const bottom = pxToPt((rect.top + rect.height - pr.top) / this.scale);
    const along = this.editor.currentParaBidi() ? -m.width / 2 : m.width / 2;
    return this.store.create(type, rect.ref.page + 1, x + along, bottom - m.height / 2);
  }

  /** Adds a field in the middle of the page in view. */
  addField(type: FieldType): SignatureField | null {
    const page = this.visiblePage();
    const s = this.pageSizePt(page);
    return this.store.create(type, page, s.width / 2, s.height / 2);
  }

  visiblePage(): number {
    // Runs on every scroll: a binary search over the holders, whose boxes are known without laying
    // out the pages that content-visibility skips (measuring a page inside one forces its layout).
    const area = this.host.getBoundingClientRect();
    if (this.side) return this.pageIndexAcross(area.left + this.host.clientWidth / 2) + 1 || 1;
    const mid = area.top + this.host.clientHeight / 2;
    let lo = 0;
    let hi = this.pages.length - 1;
    if (hi < 0) return 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (this.pages[m].holder.getBoundingClientRect().bottom >= mid) hi = m;
      else lo = m + 1;
    }
    return lo + 1;
  }

  scrollToPage(page: number) {
    if (page > this.pages.length) this.layoutThroughPage(page);
    const v = this.pages[Math.min(Math.max(page, 1), this.pages.length) - 1];
    if (v && this.side) {
      const box = v.holder.getBoundingClientRect();
      const area = this.host.getBoundingClientRect();
      const spare = Math.max(16, (this.host.clientWidth - box.width) / 2);
      this.host.scrollLeft += box.left - area.left - spare;
    } else if (v)
      this.host.scrollTop +=
        v.el.getBoundingClientRect().top - this.host.getBoundingClientRect().top - 8;
  }

  revealField(f: SignatureField) {
    const v = this.pages[f.page - 1];
    if (!v) return;
    const r = v.el.getBoundingClientRect();
    this.host.scrollTop +=
      r.top +
      ptToPx(f.y) * this.scale -
      this.host.getBoundingClientRect().top -
      this.host.clientHeight / 3;
  }

  fitPage(): number {
    const h =
      this.result.pages[this.currentPage() - 1]?.height ?? this.result.pages[0]?.height ?? 1123;
    return Math.min(this.fitWidth(), (this.host.clientHeight - 32) / h);
  }

  /** One card per page, stacked down the rail: a scaled copy of the page with its number under it. */
  renderThumbs(rail: HTMLElement, pageLabel: (n: number) => string = String) {
    // Cards are kept between edits; a card's page copy is made only when it comes near the rail's
    // viewport, and made again only when that page changed, so long documents stay cheap.
    for (const other of [...this.thumbRails.keys()])
      if (other !== rail && !other.isConnected) this.releaseThumbs(other);
    let watch = this.thumbRails.get(rail);
    if (!watch) {
      rail.replaceChildren();
      const queue = new Set<HTMLElement>();
      watch = {
        observer: new IntersectionObserver(
          entries => {
            for (const e of entries) {
              if (e.isIntersecting) queue.add(e.target as HTMLElement);
              else queue.delete(e.target as HTMLElement);
            }
            this.fillThumbs(rail);
          },
          { root: rail, rootMargin: '600px 0px' }
        ),
        releaser: new IntersectionObserver(
          entries =>
            entries.forEach(e => {
              const item = e.target as HTMLElement;
              if (e.isIntersecting || !item.dataset['drawn']) return;
              (item.firstElementChild as HTMLElement).replaceChildren();
              delete item.dataset['drawn'];
            }),
          { root: rail, rootMargin: '4000px 0px' }
        ),
        stop: () => undefined,
        queue,
        stopFill: () => undefined,
      };
      this.thumbRails.set(rail, watch);
    }
    const { observer, releaser } = watch;
    watch.label = pageLabel;
    const n = this.pages.length;
    const cols = thumbColumns(rail);
    const [lo, hi] = this.thumbWindow(rail, cols);
    const windowed = n >= MANY_PAGES;
    if (windowed) {
      watch.spaceBefore ??= el('div', 'dx-thumb-space');
      watch.spaceAfter ??= el('div', 'dx-thumb-space');
      let top = 0;
      for (let i = 0; i < lo; i++) top += this.thumbCardHeight(this.result.pages[i]) / cols;
      let bot = 0;
      for (let i = hi; i < n; i++) bot += this.thumbCardHeight(this.result.pages[i]) / cols;
      watch.spaceBefore.style.height = `${Math.round(top)}px`;
      watch.spaceAfter.style.height = `${Math.round(bot)}px`;
      if (!watch.onScroll) {
        watch.onScroll = () => {
          watch.stopScroll?.();
          watch.stopScroll = scheduleFrame(() => this.renderThumbs(rail, watch.label ?? String));
        };
        rail.addEventListener('scroll', watch.onScroll, { passive: true });
      }
    } else if (watch.spaceBefore) {
      watch.spaceBefore.remove();
      watch.spaceAfter?.remove();
      watch.spaceBefore = watch.spaceAfter = undefined;
      if (watch.onScroll) rail.removeEventListener('scroll', watch.onScroll);
      watch.onScroll = undefined;
      watch.stopScroll?.();
    }
    const items = Array.from(rail.querySelectorAll<HTMLElement>('.dx-thumb'));
    const byPage = new Map(items.map(it => [Number(it.dataset['page']) - 1, it]));
    const keep = new Set<number>();
    const changed: HTMLElement[] = [];
    const ordered: HTMLElement[] = [];
    for (let i = lo; i < hi; i++) {
      keep.add(i);
      const p = this.result.pages[i];
      let item = byPage.get(i);
      if (!item) {
        item = this.makeThumb(i, pageLabel);
        observer.observe(item);
        releaser.observe(item);
      }
      const paper = item.firstElementChild as HTMLElement;
      const height = `${Math.round((p.height * THUMB_WIDTH) / p.width)}px`;
      if (paper.style.height !== height) {
        paper.style.height = height;
        item.style.containIntrinsicSize = `auto ${THUMB_WIDTH}px ${thumbContentHeight(p)}px`;
      }
      if (!paper.style.width) paper.style.width = `${THUMB_WIDTH}px`;
      this.paintThumbPaper(paper, this.pages[i].paper ?? '');
      if (item.dataset['drawn'] && item.dataset['drawn'] !== p.key) changed.push(item);
      ordered.push(item);
    }
    for (const item of items) {
      if (keep.has(Number(item.dataset['page']) - 1)) continue;
      observer.unobserve(item);
      releaser.unobserve(item);
      watch.queue.delete(item);
      item.remove();
    }
    placeInOrder(
      rail,
      watch.spaceBefore ? [watch.spaceBefore, ...ordered, watch.spaceAfter!] : ordered
    );
    // Changed pages are copied again once typing pauses: re-observing reports a card again if it is in view.
    watch.stop();
    watch.stop = () => undefined;
    if (changed.length)
      watch.stop = scheduleAfterIdle(
        () => {
          for (const item of changed) {
            observer.unobserve(item);
            observer.observe(item);
          }
        },
        THUMBS_IDLE_MS,
        THUMBS_IDLE_TIMEOUT_MS
      );
    this.markThumb(rail, watch.page ?? this.currentPage(), false);
  }

  /** Stops drawing a rail that is closed or gone: its observers, pending copies and cards are let go. */
  releaseThumbs(rail: HTMLElement) {
    const watch = this.thumbRails.get(rail);
    if (!watch) return;
    watch.observer.disconnect();
    watch.releaser.disconnect();
    watch.stop();
    watch.stopFill();
    watch.stopScroll?.();
    if (watch.onScroll) rail.removeEventListener('scroll', watch.onScroll);
    watch.queue.clear();
    this.thumbRails.delete(rail);
    rail.replaceChildren();
  }

  private thumbCardHeight(p: Page): number {
    return Math.round((p.height * THUMB_WIDTH) / p.width) + THUMB_CARD_EXTRA;
  }

  /** Cards around the current page and the rail's midpoint; every page on a short document. */
  private thumbWindow(rail: HTMLElement, cols: number): [number, number] {
    const n = this.pages.length;
    if (n < MANY_PAGES) return [0, n];
    const marked = this.thumbRails.get(rail)?.page ?? this.currentPage();
    const current = Math.min(Math.max(marked - 1, 0), n - 1);
    const mid = rail.scrollTop + (rail.clientHeight || 400) / 2;
    let y = 0;
    let at = current;
    for (let i = 0; i < n; i++) {
      y += this.thumbCardHeight(this.result.pages[i]) / cols;
      if (y >= mid) {
        at = i;
        break;
      }
    }
    const first = Math.max(0, Math.min(at, current) - THUMB_WINDOW * cols);
    const last = Math.min(n, Math.max(at, current) + THUMB_WINDOW * cols + 1);
    return [first - (first % cols), Math.min(n, Math.ceil(last / cols) * cols)];
  }

  private makeThumb(page: number, pageLabel: (n: number) => string): HTMLElement {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'dx-thumb';
    item.dataset['testid'] = 'thumbnail';
    item.dataset['page'] = String(page + 1);
    item.setAttribute('aria-label', pageLabel(page + 1));
    const label = document.createElement('span');
    label.className = 'dx-thumb-num';
    label.textContent = String(page + 1);
    item.append(el('span', 'dx-thumb-paper'), label);
    item.addEventListener('click', () => this.scrollToPage(page + 1));
    return item;
  }

  /** Copies the queued cards of a rail, leaving the rest for the next frame once a task's budget is spent. */
  private fillThumbs(rail: HTMLElement) {
    const watch = this.thumbRails.get(rail);
    if (!watch) return;
    watch.stopFill();
    watch.stopFill = () => undefined;
    const start = performance.now();
    for (const item of watch.queue) {
      watch.queue.delete(item);
      this.fillThumb(item);
      if (watch.queue.size && performance.now() - start >= THUMBS_FILL_BUDGET_MS) {
        watch.stopFill = scheduleFrame(() => this.fillThumbs(rail));
        return;
      }
    }
  }

  /** Gives a card the page's colour or fill at once, without copying the page again. */
  private paintThumbPaper(paper: HTMLElement, look: string) {
    if (this.thumbPaper.get(paper) === look) return;
    this.thumbPaper.set(paper, look);
    paper.style.background = look;
    const copy = paper.firstElementChild as HTMLElement | null;
    if (copy) copy.style.background = look;
  }

  private fillThumb(item: HTMLElement) {
    const i = Number(item.dataset['page']) - 1;
    const v = this.pages[i];
    const p = this.result.pages[i];
    this.ensurePage(i);
    if (!v || !p || item.dataset['drawn'] === p.key) return;
    item.dataset['drawn'] = p.key;
    const copy = v.el.cloneNode(true) as HTMLElement;
    copy.querySelector('.dx-overlay')?.replaceChildren();
    copy.style.transform = `scale(${THUMB_WIDTH / p.width})`;
    (item.firstElementChild as HTMLElement).replaceChildren(copy);
  }

  /** Highlights the current page's card and keeps it in view in the rail. */
  /**
   * Marks the card of the page being read and, with `reveal`, scrolls the rail so it is in view. A
   * long document's rail holds only the cards near where it is scrolled: when the page's card is
   * not among them, the rail is first scrolled to where that card goes and its window drawn there.
   */
  markThumb(rail: HTMLElement, page: number, reveal = true) {
    const watch = this.thumbRails.get(rail);
    if (watch) watch.page = page;
    // Runs on every scroll: nothing to do while the same page stays current.
    const current = rail.querySelector<HTMLElement>('.dx-thumb.dx-active');
    if (current?.dataset['page'] === String(page)) return;
    if (current) {
      current.classList.remove('dx-active');
      current.removeAttribute('aria-current');
    }
    let next = rail.querySelector<HTMLElement>(`.dx-thumb[data-page="${page}"]`);
    if (!next && reveal && watch?.spaceBefore && page >= 1 && page <= this.pages.length) {
      rail.scrollTop = Math.max(0, this.thumbOffset(rail, page) - rail.clientHeight / 3);
      this.renderThumbs(rail, watch.label ?? String);
      next = rail.querySelector<HTMLElement>(`.dx-thumb[data-page="${page}"]`);
    }
    if (!next) return;
    next.classList.add('dx-active');
    next.setAttribute('aria-current', 'page');
    if (reveal) next.scrollIntoView({ block: 'nearest' });
  }

  /** Where a page's card starts in the rail, in pixels, counting the cards before it. */
  private thumbOffset(rail: HTMLElement, page: number): number {
    const cols = thumbColumns(rail);
    let top = 0;
    for (let i = 0; i < page - 1 - ((page - 1) % cols); i++)
      top += this.thumbCardHeight(this.result.pages[i]) / cols;
    return Math.round(top);
  }

  /** Suggests fields next to label lines such as "التوقيع:". Skips a type already placed there. */
  detectFields(): number {
    let added = 0;
    this.editor.recordFields('');
    for (const ref of this.pageRefs.flatMap(r => r.ordered)) {
      const text = ref.el.textContent ?? '';
      const type = detectCue(text);
      if (!type) continue;
      const pr = this.pageRect(ref.page);
      const r = ref.el.getBoundingClientRect();
      const m = FIELD_META[type];
      const rtl = ref.draw.line.rtl;
      const size = this.pageSizePt(ref.page + 1);
      const x =
        pxToPt(((rtl ? r.left : r.right) - pr.left) / this.scale) + (rtl ? -m.width - 6 : 6);
      const y = pxToPt((r.top - pr.top) / this.scale);
      const box = {
        x: Math.min(Math.max(x, 0), size.width - m.width),
        y,
        width: m.width,
        height: m.height,
      };
      if (
        this.store.fields.some(
          f => f.page === ref.page + 1 && f.type === type && overlaps(f, box, 30)
        )
      )
        continue;
      if (this.store.create(type, ref.page + 1, box.x + m.width / 2, box.y + m.height / 2)) added++;
    }
    return added;
  }

  private hiddenField(f: SignatureField) {
    return this.store.hidden.has(f.signerId);
  }

  /** Sets the look of a field box from its recipient colour and its formatting. */
  private styleFieldBox(box: HTMLElement, f: SignatureField) {
    const fmt = f.formatting;
    box.style.setProperty('--signer', this.store.signer(f.signerId)?.color ?? FALLBACK_COLOR);
    if (fmt?.borderColor) box.style.setProperty('--border', fmt.borderColor);
    if (fmt?.color) box.style.setProperty('--fink', fmt.color);
    if (fmt?.background) box.style.backgroundColor = fmt.background;
    if (fmt?.fontFamily) box.style.fontFamily = `'${fmt.fontFamily}', var(--font-doc-ui)`;
    box.style.fontSize = `${ptToPx(f.fontSize)}px`;
    box.classList.toggle('dx-b', !!fmt?.bold);
    box.classList.toggle('dx-i', !!fmt?.italic);
    box.classList.toggle('dx-u', !!fmt?.underline);
    box.classList.add(`dx-align-${fmt?.align ?? 'start'}`);
    if (f.dir && f.dir !== 'auto') box.dir = f.dir;
    if (f.stampShape === 'circle') box.classList.add('dx-round');
    if (f.hint) box.title = f.hint;
  }

  /** The inside of a field: its tag while placing, its value or a call to action otherwise. */
  private fillFieldBox(box: HTMLElement, f: SignatureField, mine: boolean) {
    const t = this.fieldTexts;
    const filled = isFilled(f);
    const name = f.label || t.typeName(f.type);
    const required = () => {
      const b = el('b', 'dx-req');
      b.setAttribute('aria-hidden', 'true');
      b.textContent = '*';
      return b;
    };
    if (this.mode === 'edit') {
      if (f.type === 'Checkbox') {
        box.appendChild(maskGlyph(t.tick, 'dx-check-edit'));
        const label = el('span', 'dx-check-label');
        label.textContent = name;
        if (f.required) label.appendChild(required());
        box.appendChild(label);
        return;
      }
      const tag = el('span', 'dx-tag');
      const icon = t.icon(f.type);
      if (icon) tag.appendChild(maskGlyph(icon, 'dx-glyph'));
      const text = el('span', 'dx-tag-text');
      text.textContent = name;
      tag.appendChild(text);
      if (f.required) tag.appendChild(required());
      box.appendChild(tag);
      return;
    }
    const value = typeof f.value === 'string' ? f.value : '';
    if (f.type === 'Checkbox') {
      const mark = el('span', 'dx-check');
      mark.classList.toggle('dx-on', f.value === true);
      if (f.value === true) mark.appendChild(maskGlyph(t.tick, 'dx-glyph'));
      box.appendChild(mark);
      if (f.label) {
        const label = el('span', 'dx-check-label');
        label.textContent = f.label;
        box.appendChild(label);
      }
    } else if (f.type === 'RadioGroup' || f.type === 'MultiSelect') {
      const picked = multiValues(f.value);
      const list = el('span', f.type === 'MultiSelect' ? 'dx-options dx-multi' : 'dx-options');
      for (const o of f.options ?? []) {
        const row = el('span', 'dx-option');
        row.classList.toggle('dx-on', picked.includes(o));
        const dot = el('span', 'dx-dot');
        if (f.type === 'MultiSelect' && picked.includes(o))
          dot.appendChild(maskGlyph(t.tick, 'dx-glyph'));
        row.append(dot, document.createTextNode(o));
        list.appendChild(row);
      }
      box.appendChild(list);
    } else if (f.type === 'QrCode' || f.type === 'Barcode') {
      box.appendChild(el('span', f.type === 'QrCode' ? 'dx-code dx-qr' : 'dx-code'));
    } else if (DRAWN_TYPES.includes(f.type) && filled && value.startsWith('data:image/')) {
      const img = document.createElement('img');
      img.src = value;
      img.alt = '';
      img.draggable = false;
      box.appendChild(img);
    } else if (filled) {
      const text = el('span', 'dx-value');
      text.textContent = displayValue(f);
      box.appendChild(text);
    } else {
      const hold = el('span', 'dx-placeholder');
      const icon = t.icon(f.type);
      if (icon) hold.appendChild(maskGlyph(icon, 'dx-glyph'));
      const text = el('span', 'dx-tag-text');
      text.textContent = mine ? callToAction(f.type, t) : f.label || f.hint || t.typeName(f.type);
      hold.appendChild(text);
      box.appendChild(hold);
    }
    if (mine && f.required && !filled) {
      const flag = el('span', 'dx-flag');
      flag.setAttribute('aria-hidden', 'true');
      flag.textContent = t.tapToFill;
      box.appendChild(flag);
    }
  }

  /** What the field boxes on the pages were built from: equal inputs mean the same boxes. */
  private fieldPrint: FieldPrint | null = null;

  private fieldsDrawn(shown: FieldInput[]): boolean {
    const was = this.fieldPrint;
    if (!was || was.texts !== this.fieldTexts || was.boxes.length !== shown.length) return false;
    return shown.every(
      (s, i) =>
        s.f === was.shown[i].f &&
        s.overlay === was.shown[i].overlay &&
        s.key === was.shown[i].key &&
        was.boxes[i].parentElement === s.overlay
    );
  }

  private renderFields() {
    if (!this.editor.doc.signatureFields.length) {
      if (this.fieldPrint?.shown.length) {
        this.clearMarks('dx-field');
        this.fieldPrint = null;
      }
      return;
    }
    this.clearMarks('dx-marquee');
    const shown: FieldInput[] = [];
    for (const f of this.editor.doc.signatureFields) {
      const v = this.pages[f.page - 1];
      if (!v || this.hiddenField(f)) continue;
      const signer = this.store.signer(f.signerId);
      const active = this.store.selection.has(f.id) || f.id === this.selectedField;
      const mine = this.mode === 'sign' && f.signerId === this.store.activeSigner && !f.readOnly;
      const alone = this.store.selection.size <= 1;
      shown.push({
        f,
        overlay: v.overlay,
        key: `${this.mode}|${active}|${mine}|${alone}|${signer?.name}|${signer?.color}`,
      });
    }
    if (this.fieldsDrawn(shown)) return;
    this.clearMarks('dx-field');
    const fieldBoxes: HTMLElement[] = [];
    this.marks.set('dx-field', fieldBoxes);
    this.fieldPrint = { texts: this.fieldTexts, shown, boxes: fieldBoxes };
    for (const { f, overlay } of shown) {
      const box = el('div', 'dx-field');
      box.dataset['id'] = f.id;
      box.dataset['testid'] = 'signature-field';
      box.dataset['type'] = f.type;
      box.setAttribute('role', 'group');
      const signer = this.store.signer(f.signerId)?.name ?? '';
      box.setAttribute(
        'aria-label',
        `${f.label || this.fieldTexts.typeName(f.type)}, ${signer}${f.required ? ', ' + this.fieldTexts.required : ''}`
      );
      const active = this.store.selection.has(f.id) || f.id === this.selectedField;
      const filled = isFilled(f);
      const mine = this.mode === 'sign' && f.signerId === this.store.activeSigner && !f.readOnly;
      box.classList.toggle('dx-active', active);
      box.classList.toggle('dx-edit', this.mode === 'edit');
      box.classList.toggle('dx-required', f.required && !filled);
      box.classList.toggle('dx-filled', filled);
      box.classList.toggle('dx-locked', !!f.locked);
      box.classList.toggle('dx-mine', mine);
      box.classList.toggle('dx-faded', f.readOnly || (this.mode === 'sign' && !mine));
      box.classList.toggle('dx-missing-field', this.mode === 'review' && f.required && !filled);
      box.classList.toggle('dx-type-checkbox', f.type === 'Checkbox');
      box.style.cssText = fieldCss(f);
      this.styleFieldBox(box, f);
      this.fillFieldBox(box, f, mine);
      if (this.mode === 'edit') {
        if (active && this.store.selection.size <= 1 && !f.fixedSize && !f.locked) {
          // The south-east corner comes first: it is the one a quick resize grabs.
          for (const h of ['se', 'nw', 'n', 'ne', 'e', 's', 'sw', 'w']) {
            const handle = el('span', `dx-handle dx-h-${h}`);
            handle.dataset['h'] = h;
            box.appendChild(handle);
          }
        }
        box.addEventListener('pointerdown', e =>
          this.startFieldDrag(e, f, (e.target as HTMLElement).dataset['h'])
        );
        box.addEventListener('contextmenu', e => {
          e.preventDefault();
          e.stopPropagation();
          if (!this.store.selection.has(f.id)) this.selectField(f.id);
          this.openMenu(e);
        });
      } else {
        if (mine) {
          box.tabIndex = 0;
          box.addEventListener('keydown', e => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            e.stopPropagation();
            this.events.fieldClick?.(f.id);
          });
        }
        box.addEventListener('pointerdown', e => {
          e.preventDefault();
          e.stopPropagation();
          if (mine) this.events.fieldClick?.(f.id);
        });
      }
      overlay.appendChild(box);
      fieldBoxes.push(box);
    }
  }

  private openMenu(e: MouseEvent) {
    const at = this.pointAt(e.clientX, e.clientY);
    if (at) this.events.menu?.(e.clientX, e.clientY, at.page, at.x, at.y);
  }

  selectField(id: string | null, additive = false) {
    if (!id && !additive && !this.store.selection.size && this.selectedField === null) return;
    if (additive && id) {
      if (this.store.selection.has(id)) this.store.selection.delete(id);
      else this.store.selection.add(id);
    } else this.store.selection = new Set(id ? [id] : []);
    const single = this.store.selection.size === 1 ? [...this.store.selection][0] : null;
    this.selectedField = single;
    this.renderFields();
    this.events.fields(single);
  }

  setSelection(ids: string[]) {
    this.store.selection = new Set(ids);
    this.selectedField = ids.length === 1 ? ids[0] : null;
    this.renderFields();
    this.events.fields(this.selectedField);
  }

  refreshFields() {
    this.renderFields();
    this.events.fields(this.selectedField);
  }

  private guideEls: HTMLElement[] = [];

  private drawGuides(page: number, guides: Guide[]) {
    for (const g of this.guideEls) g.remove();
    this.guideEls = [];
    const overlay = this.pages[page - 1]?.overlay;
    for (const g of guides) {
      const e = el('div', `dx-guide dx-guide-${g.axis}`);
      e.style.cssText = g.axis === 'v' ? `left:${ptToPx(g.pos)}px` : `top:${ptToPx(g.pos)}px`;
      overlay?.appendChild(e);
      this.guideEls.push(e);
    }
  }

  private startFieldDrag(e: PointerEvent, f: SignatureField, handle: string | undefined) {
    e.preventDefault();
    e.stopPropagation();
    if (e.button !== 0) return;
    if (this.painter) {
      this.store.copyFormat(this.painter, [f.id]);
      return;
    }
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (additive || !this.store.selection.has(f.id)) this.selectField(f.id, additive);
    this.focus();
    if (additive || f.locked || f.readOnly) return;
    const group = handle ? [f] : this.store.selected().filter(x => !x.locked);
    const start = { x: e.clientX, y: e.clientY };
    const base = group.map(g => ({
      id: g.id,
      x: g.x,
      y: g.y,
      width: g.width,
      height: g.height,
      page: g.page,
    }));
    const size = this.pageSizePt(f.page);
    const boxes = new Map(
      group.map(g => [
        g.id,
        this.pagesEl.querySelector<HTMLElement>(`.dx-field[data-id="${g.id}"]`)!,
      ])
    );
    const toPt = (client: number) => pxToPt(client / this.scale);
    const others = this.store.fields.filter(
      o => o.page === f.page && !group.some(g => g.id === o.id)
    );
    const live = base.map(b => ({ ...b }));
    let moved = false;
    let last = start;
    const onMove = (ev: PointerEvent) => {
      if (!moved) boxes.forEach(b => b.classList.add('dx-dragging'));
      moved = true;
      last = { x: ev.clientX, y: ev.clientY };
      const dx = toPt(ev.clientX - start.x);
      const dy = toPt(ev.clientY - start.y);
      if (handle) {
        const b = base[0];
        const box = live[0];
        if (handle.includes('e')) box.width = clamp(b.width + dx, 14, size.width - b.x);
        if (handle.includes('s')) box.height = clamp(b.height + dy, 10, size.height - b.y);
        if (handle.includes('w')) {
          box.width = clamp(b.width - dx, 14, b.x + b.width);
          box.x = b.x + b.width - box.width;
        }
        if (handle.includes('n')) {
          box.height = clamp(b.height - dy, 10, b.y + b.height);
          box.y = b.y + b.height - box.height;
        }
      } else {
        let sx = dx;
        let sy = dy;
        if (this.snapping && !ev.altKey && group.length === 1) {
          const s = snap(
            { ...base[0], x: base[0].x + dx, y: base[0].y + dy },
            others,
            size.width,
            size.height
          );
          sx = s.x - base[0].x;
          sy = s.y - base[0].y;
          this.drawGuides(f.page, s.guides);
        }
        live.forEach((box, i) => {
          box.x = base[i].x + sx;
          box.y = base[i].y + sy;
        });
      }
      for (const box of live) {
        const css = boxes.get(box.id)!;
        css.style.left = `${ptToPx(box.x)}px`;
        css.style.top = `${ptToPx(box.y)}px`;
        css.style.width = `${ptToPx(box.width)}px`;
        css.style.height = `${ptToPx(box.height)}px`;
      }
      this.events.fields(f.id);
    };
    const up = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', up);
      this.drawGuides(f.page, []);
      if (!moved) return;
      const over = this.pointAt(last.x, last.y);
      const page = !handle && over && over.page !== f.page ? over.page : f.page;
      const byId = new Map(live.map(b => [b.id, b]));
      this.store.update(byId.keys(), x => {
        const b = byId.get(x.id)!;
        const s = this.pageSizePt(page);
        if (page !== x.page)
          return {
            page,
            x: clamp(over!.x - b.width / 2, 0, s.width - b.width),
            y: clamp(over!.y - b.height / 2, 0, s.height - b.height),
          };
        return {
          x: clamp(b.x, 0, s.width - b.width),
          y: clamp(b.y, 0, s.height - b.height),
          width: b.width,
          height: b.height,
        };
      });
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', up);
  }

  /** Rubber-band selection on a page while placing fields. */
  private startMarquee(e: PointerEvent) {
    const at = this.pointAt(e.clientX, e.clientY);
    if (!at) return;
    e.preventDefault();
    this.setSelection([]);
    const overlay = this.pages[at.page - 1].overlay;
    const box = this.mark('dx-marquee', overlay);
    box.dataset['testid'] = 'marquee';
    const rect = (x: number, y: number) => {
      const now = this.pointAt(x, y) ?? at;
      return {
        x: Math.min(at.x, now.x),
        y: Math.min(at.y, now.y),
        width: Math.abs(now.x - at.x),
        height: Math.abs(now.y - at.y),
      };
    };
    const move = (ev: PointerEvent) => {
      const r = rect(ev.clientX, ev.clientY);
      box.style.cssText = fieldCss(r);
    };
    const up = (ev: PointerEvent) => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      const r = rect(ev.clientX, ev.clientY);
      box.remove();
      this.setSelection(
        this.store.fields.filter(f => f.page === at.page && overlaps(f, r)).map(f => f.id)
      );
      this.focus();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
  }

  /** Ctrl+- (main keyboard) while typing inserts an optional hyphen, as in Word; elsewhere it zooms out. */
  private softHyphenKey(e: KeyboardEvent): boolean {
    return (
      (e.ctrlKey || e.metaKey) &&
      !e.shiftKey &&
      !e.altKey &&
      e.code === 'Minus' &&
      this.textMode &&
      this.editable &&
      !this.fieldMode &&
      !this.store.selection.size
    );
  }

  /** Ctrl+= and Ctrl+Shift+= while typing set subscript and superscript, as in Word; elsewhere they zoom in. */
  private vertAlignKey(e: KeyboardEvent): boolean {
    return (
      (e.ctrlKey || e.metaKey) &&
      !e.altKey &&
      e.code === 'Equal' &&
      this.textMode &&
      this.editable &&
      !this.fieldMode &&
      !this.store.selection.size
    );
  }

  /** Handles keys for selected fields. Returns true when the key was used. */
  private fieldKey(e: KeyboardEvent): boolean {
    const s = this.store;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && (key === '=' || key === '+') && !this.vertAlignKey(e)) return this.zoomStep(0.1);
    if (mod && key === '-' && !this.softHyphenKey(e)) return this.zoomStep(-0.1);
    if (mod && key === '0') {
      this.setScale(1);
      this.events.selection();
      return true;
    }
    const placing = this.fieldMode || s.selection.size > 0;
    if (!placing) return false;
    if (mod && key === 'z') {
      if (e.shiftKey) this.editor.redo();
      else this.editor.undo();
      return true;
    }
    if (mod && key === 'y') {
      this.editor.redo();
      return true;
    }
    const page = this.visiblePage();
    if (mod && key === 'a') {
      this.setSelection(s.fields.filter(f => f.page === page).map(f => f.id));
      return true;
    }
    if (mod && key === 'v' && s.clipboard.length) {
      s.paste(page);
      return true;
    }
    if (!s.selection.size) return false;
    if (mod && key === 'c') {
      s.copy();
      return true;
    }
    if (mod && key === 'd') {
      s.duplicate();
      return true;
    }
    if (key === 'escape') {
      this.setSelection([]);
      return true;
    }
    if (key === 'delete' || key === 'backspace') {
      s.remove();
      return true;
    }
    const arrows: Record<string, [number, number]> = {
      arrowleft: [-1, 0],
      arrowright: [1, 0],
      arrowup: [0, -1],
      arrowdown: [0, 1],
    };
    if (arrows[key]) {
      const step = e.shiftKey ? 10 : 1;
      s.nudge(arrows[key][0] * step, arrows[key][1] * step);
      return true;
    }
    if (key === 'tab') {
      const list = s.ordered();
      const i = list.findIndex(f => s.selection.has(f.id));
      const next = list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length];
      this.selectField(next.id);
      this.revealField(next);
      return true;
    }
    return false;
  }

  zoomStep(delta: number): boolean {
    this.setScale(Math.min(3, Math.max(0.3, Math.round((this.scale + delta) * 100) / 100)));
    this.events.selection();
    return true;
  }

  get zoomLevel() {
    return this.scale;
  }

  /**
   * Where floating objects dropped on a page at height `y` anchor: the body paragraph starting on
   * that page nearest to `y`, outside tables first (a repeated header row would repeat the object).
   * With none starting there, the end of the paragraph that ends there, unless a page break ends it.
   */
  anchorOn(pageEl: HTMLElement, y: number): Pos | null {
    const page = this.result.pages[+(pageEl.dataset['page'] ?? 0) - 1];
    let best: { pos: Pos; score: number } | null = null;
    for (const d of page?.draws ?? []) {
      if (d.t !== 'line' || d.story) continue;
      const pageBreak = d.para.inlines.some(i => i.kind === 'break' && i.breakType === 'page');
      const pos =
        d.line.start === 0
          ? { pid: d.para.id, off: 0 }
          : d.line.isLast && !pageBreak
            ? { pid: d.para.id, off: d.line.end }
            : null;
      if (!pos) continue;
      const score = Math.abs(d.y - y) + (pos.off ? 1e6 : 0) + (this.editor.cellAt(pos) ? 1e5 : 0);
      if (!best || score < best.score) best = { pos, score };
    }
    return best?.pos ?? null;
  }

  /** First body paragraph drawn on a page, used to anchor pictures positioned on it. */
  private firstBodyLine(page: number): Pos | null {
    for (const d of this.result.pages[page - 1]?.draws ?? []) {
      if (d.t === 'line' && !d.story) return { pid: d.para.id, off: d.line.start };
    }
    return null;
  }

  /** What's on a page, for page actions; null when no body text starts on it (a page of table rows). */
  pageRange(page: number): PageRange | null {
    const from = this.firstBodyLine(page);
    return from && { from, to: this.firstBodyLine(page + 1) };
  }

  firstParagraphOn(page: number): Paragraph | null {
    for (const d of this.result.pages[page - 1]?.draws ?? [])
      if (d.t === 'line' && !d.story) return d.para;
    return null;
  }

  /** The page holding the caret, for placing a new field where the user is working. */
  currentPage(): number {
    return (this.lineFor(this.editor.sel.focus)?.page ?? 0) + 1;
  }
}

/** Room left above a heading the Navigation pane scrolls to. */
const REVEAL_TOP_GAP = 48;

/** First index of a non-decreasing list whose value passes `value` (`above`) or reaches it; the length when none does. */
function firstAtLeast(list: Float64Array, value: number, above: boolean): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (above ? list[m] > value : list[m] >= value) hi = m;
    else lo = m + 1;
  }
  return lo;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(Math.max(v, lo), Math.max(lo, hi));
}

function fieldCss(f: { x: number; y: number; width: number; height: number }): string {
  return `left:${ptToPx(f.x)}px;top:${ptToPx(f.y)}px;width:${ptToPx(f.width)}px;height:${ptToPx(f.height)}px`;
}

/** From this many pages, pages away from the viewport are drawn in the background, nearest first. */
const MANY_PAGES = 12;
const MANY_PARAGRAPHS = 300;
/** Space between page holders (.dx-pages gap), to find pages near the viewport without measuring. */
const PAGE_GAP = 20;
/** Longest a background task spends drawing pending pages before letting input through. */
const DRAIN_SLICE_MS = 8;
/** Longest a step of a long document's first layout runs before the pages so far are shown. */
const LAYOUT_SLICE_MS = 30;
/** Shortest caret drawn from a text's own box; a shorter box falls back to the whole line. */
const MIN_CARET_PX = 4;
/** How far the pointer travels on a table border before the press becomes a drag of that border. */
const TABLE_DRAG_SLOP_PX = 3;
/** Pause in typing after which pages an edit left pending are drawn. */
const DRAIN_DELAY_MS = 400;
/** While edits land within this window, idle layout and page drain wait for the caret to paint. */
const EDIT_BURST_MS = 50;
/** Pause in scrolling after which the pages around the view are drawn and far ones released. */
const DRAIN_SCROLL_DELAY_MS = 120;
/** Quiet time after the last scroll before the pages on screen are drawn without waiting for a frame. */
const SCROLL_SETTLE_MS = 200;
/** Pages drawn beyond the ones near the viewport, and pages kept beyond those before release. */
const DRAW_AHEAD_PAGES = 4;
const KEEP_PAGES = 16;
/** Pause in resizing after which a flowing view (web, read) is laid out again. */
const RESIZE_SETTLE_MS = 150;
/** Colour of a field whose recipient no longer exists. */
const FALLBACK_COLOR = '#0f6b5c';

/**
 * A glyph from an icon file, drawn in the current text colour: the file is the mask, so its outline
 * takes the colour of the field around it.
 */
function maskGlyph(url: string, className: string): HTMLElement {
  const glyph = el('span', className);
  glyph.setAttribute('aria-hidden', 'true');
  glyph.style.setProperty('--dx-glyph', `url("${url}")`);
  return glyph;
}

/** What an empty field of the signer asks for. */
function callToAction(type: FieldType, t: FieldTexts): string {
  if (type === 'Signature') return t.signHere;
  if (type === 'Initials') return t.initialHere;
  if (type === 'Stamp') return t.stampHere;
  return t.tapToFill;
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

/** Reads the left and right of a client rectangle, turned for vertical lines. */
interface Axis {
  start(r: DOMRect): number;
  end(r: DOMRect): number;
}
const AXES: Record<string, Axis> = {
  '0': { start: r => r.left, end: r => r.right },
  '90': { start: r => r.top, end: r => r.bottom },
  '-90': { start: r => r.bottom, end: r => r.top },
};
function axis(rot: number | undefined): Axis {
  return AXES[String(rot ?? 0)];
}

/** Text node and offset for an offset into a segment's text, which kashida marks may split. */
function textPoint(span: HTMLElement, offset: number): [Node, number] | null {
  let last: Text | null = null;
  for (const n of Array.from(span.childNodes)) {
    if (n.nodeType !== 3) continue;
    last = n as Text;
    if (offset <= last.length) return [last, offset];
    offset -= last.length;
  }
  return last ? [last, last.length] : null;
}

let scratch: Range | null = null;

/**
 * The one Range used to measure text. A Range stays registered with the document until it is
 * collected, and every node removal updates all of them, so a new one per measurement slows the
 * next page redraw by the number of measurements before it.
 */
function scratchRange(): Range {
  return (scratch ??= document.createRange());
}

/**
 * Where the caret stands within its line: the glyph box of the text at `off`, which a wide line
 * spacing does not stretch, kept inside the line. Null when the line has no text to measure.
 */
function caretSpan(probe: LineProbe, off: number): CaretSpan | null {
  const { spans, rect: line } = probe;
  const span =
    spans.find(s => s.a < s.b && s.b === off) ?? spans.find(s => s.a <= off && off <= s.b);
  if (!span) return null;
  const r = scratchRange();
  r.selectNodeContents(span.el);
  const box = r.getClientRects()[0] ?? span.el.getClientRects()[0];
  if (!box) return null;
  const top = Math.max(box.top, line.top);
  const height = Math.min(box.bottom, line.bottom) - top;
  return height >= MIN_CARET_PX ? { top, height } : null;
}

function textEdge(span: HTMLElement, offset: number, rtl: boolean, ax: Axis): number | null {
  const at = textPoint(span, offset);
  if (!at) return null;
  const r = scratchRange();
  r.setStart(...at);
  r.setEnd(...at);
  const rect = r.getClientRects()[0];
  if (rect) return ax.start(rect);
  const next = textPoint(span, offset + 1);
  if (!next) return null;
  r.setEnd(...next);
  const box = r.getClientRects()[0];
  return box ? (rtl ? ax.end(box) : ax.start(box)) : null;
}

/** Caret on the outer edge of a segment; `atEnd` picks its logical end. */
function spanEdge(
  span: HTMLElement,
  length: number,
  atEnd: boolean,
  rtl: boolean,
  ax: Axis
): number | null {
  const at = textPoint(span, atEnd ? length : 0);
  if (at) {
    const value = span.textContent ?? '';
    const r = scratchRange();
    r.setStart(...at);
    r.setEnd(...at);
    const rect = r.getClientRects()[0];
    if (rect) return ax.start(rect);
    r.setStart(...textPoint(span, atEnd ? Math.max(length - 1, 0) : 0)!);
    r.setEnd(...textPoint(span, atEnd ? length : Math.min(1, value.length))!);
    const box = r.getClientRects()[0];
    if (!box) return null;
    const charRtl = strongDirection(value) === 'rtl' || (strongDirection(value) === null && rtl);
    return atEnd !== charRtl ? ax.end(box) : ax.start(box);
  }
  const rect = span.getBoundingClientRect();
  return atEnd !== rtl ? ax.end(rect) : ax.start(rect);
}

/** What a line's element shows besides its laid-out line. */
function lineShell(d: Extract<Draw, { t: 'line' }>): string {
  return `${d.para.id}.${d.para.rev}|${d.story ?? ''}`;
}

/** The last render's element for the same laid-out line, moved to `css` if the line moved. */
function takeLine(
  d: Extract<Draw, { t: 'line' }>,
  css: string,
  old: PageView['drawn']
): HTMLElement | undefined {
  const prev = old.lines.get(d.line);
  if (!prev || prev.shell !== lineShell(d)) return undefined;
  old.lines.delete(d.line);
  if (prev.css !== css) prev.el.style.cssText = css;
  return prev.el;
}

/** First class of the element each kind of draw is drawn as; objects are always drawn anew. */
const DRAW_CLASS: Partial<Record<Draw['t'], string>> = {
  line: 'dx-line',
  rect: 'dx-rect',
  handle: 'dx-grip',
  num: 'dx-lnnum',
};

/** The host's elements no draw kept, by first class, in document order. */
function spareElements(
  host: HTMLElement,
  kept: readonly (HTMLElement | undefined)[]
): Map<string, HTMLElement[]> {
  const used = new Set(kept);
  const spare = new Map<string, HTMLElement[]>();
  for (const c of Array.from(host.children) as HTMLElement[]) {
    if (used.has(c)) continue;
    const kind = c.classList[0] ?? '';
    const list = spare.get(kind);
    if (list) list.push(c);
    else spare.set(kind, [c]);
  }
  return spare;
}

/** A draw's element: a spare element of its kind made over into it, or a new one. */
function renderDraw(d: Draw, key: string, spare: Map<string, HTMLElement[]>): HTMLElement {
  const fresh =
    d.t === 'line' ? renderLine(d, key) : d.t === 'anchor' ? renderAnchor(d) : renderPlain(d);
  const kind = DRAW_CLASS[d.t];
  const target = kind ? spare.get(kind)?.shift() : undefined;
  return target ? morphInto(target, fresh) : fresh;
}

/** Gives `target` the attributes and children of `fresh`, so it shows the same without being moved. */
export function morphInto(target: HTMLElement, fresh: HTMLElement): HTMLElement {
  if (target.tagName !== fresh.tagName) return fresh;
  for (const a of Array.from(target.attributes))
    if (!fresh.hasAttribute(a.name)) target.removeAttribute(a.name);
  for (const a of Array.from(fresh.attributes))
    if (target.getAttribute(a.name) !== a.value) target.setAttribute(a.name, a.value);
  target.replaceChildren(...Array.from(fresh.childNodes));
  return target;
}

function takeDrawn(old: PageView['drawn'], key: string): HTMLElement | undefined {
  return old.others.get(key)?.pop();
}

function keepDrawn(drawn: PageView['drawn'], key: string, e: HTMLElement): HTMLElement {
  const list = drawn.others.get(key);
  if (list) list.push(e);
  else drawn.others.set(key, [e]);
  return e;
}

function renderPlain(d: Exclude<Draw, { t: 'line' } | { t: 'anchor' }>): HTMLElement {
  if (d.t === 'rect') return renderRect(d);
  if (d.t === 'handle') return renderHandle(d);
  return renderNum(d);
}

/**
 * Makes `want` the host's children in that order, moving only what moved: elements no longer
 * wanted go first, so removing one does not shift every element after it.
 */
export function placeChildren(host: HTMLElement, want: readonly HTMLElement[]): void {
  if (!host.firstElementChild) {
    const frag = document.createDocumentFragment();
    frag.append(...want);
    host.appendChild(frag);
    return;
  }
  const keep = new Set<Element>(want);
  for (let c: Element | null = host.firstElementChild; c; ) {
    const next: Element | null = c.nextElementSibling;
    if (!keep.has(c)) c.remove();
    c = next;
  }
  let cur: Element | null = host.firstElementChild;
  for (const e of want) {
    if (e === cur) cur = cur.nextElementSibling;
    else host.insertBefore(e, cur);
  }
}

function renderRect(d: Extract<Draw, { t: 'rect' }>): HTMLElement {
  const e = el('div', 'dx-rect');
  let css = `left:${d.x}px;top:${d.y}px;width:${d.w}px;height:${d.h}px;`;
  css += turnCss(d);
  if (d.fill) css += `background:${d.fill};`;
  const b: BorderSet = d.borders ?? {};
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const v = b[side];
    if (v) css += `border-${side}:${borderCss(v)};`;
  }
  const lines = [diagonalLayer(b.diagDown, true, d, 'to bottom left'), diagonalLayer(b.diagUp, false, d, 'to bottom right')].filter(Boolean);
  if (lines.length) css += `background-image:${lines.join(',')};background-repeat:no-repeat;`;
  e.style.cssText = css;
  return e;
}

/** One diagonal of a cell as a CSS background layer: a gradient stripe when solid and single, else a drawn line. */
function diagonalLayer(b: Border | undefined, down: boolean, d: { w: number; h: number }, toward: string): string | null {
  const stroke = b && diagonalStroke(b);
  if (!b || !stroke) return null;
  return isPlainStroke(stroke) ? diagonalCss(b, toward) : diagonalSvgUrl(b, down, d.w, d.h);
}

/** A diagonal line across a cell as a gradient with a thin hard stripe along the corner-to-corner line. */
function diagonalCss(b: Border, toward: string): string | null {
  if (b.style === 'none' || b.style === 'nil') return null;
  const half = Math.max(b.size / 6, 0.75) / 2;
  return `linear-gradient(${toward},transparent calc(50% - ${half}px),${b.color} calc(50% - ${half}px),${b.color} calc(50% + ${half}px),transparent calc(50% + ${half}px))`;
}

function borderCss(b: Border): string {
  if (b.style === 'none' || b.style === 'nil') return 'none';
  const width = Math.max(b.size / 6, 0.75);
  const map: Record<string, string> = {
    dashed: 'dashed',
    dashSmallGap: 'dashed',
    dotted: 'dotted',
    double: 'double',
    dotDash: 'dashed',
    dashDotStroked: 'dashed',
    triple: 'double',
    thinThickSmallGap: 'double',
    thickThinSmallGap: 'double',
  };
  const width2 = b.style === 'double' ? Math.max(width, 3) : width;
  return `${width2}px ${map[b.style] ?? 'solid'} ${b.color}`;
}

function renderHandle(d: Extract<Draw, { t: 'handle' }>): HTMLElement {
  const e = el('div', `dx-grip dx-grip-${d.axis}`);
  e.dataset['axis'] = d.axis;
  e.dataset['table'] = String(d.table);
  e.dataset['index'] = String(d.index);
  e.dataset['bidi'] = d.bidi ? '1' : '0';
  e.style.cssText =
    d.axis === 'col'
      ? `left:${d.x}px;top:${d.y}px;height:${d.len}px`
      : `left:${d.x}px;top:${d.y}px;width:${d.len}px`;
  return e;
}

function renderAnchor(d: Extract<Draw, { t: 'anchor' }>): HTMLElement {
  const e = objectElement(d.inline, d.x, d.y);
  if (d.inline.kind === 'anchor' && objectHidden(d.inline.run)) e.style.visibility = 'hidden';
  if (d.inline.kind === 'anchor' && d.inline.noSelect) e.style.pointerEvents = 'none';
  else e.dataset['obj'] = `${d.para.id}:${d.index}`;
  if (d.story) e.dataset['story'] = d.story;
  return e;
}

/** CSS for the text of a turned object: each turn about its pivot, then the line's own turn. */
function turnCss(d: { rot?: number; turn?: Turn[] }): string {
  let t = (d.turn ?? [])
    .map(x => `translate(${x.ox}px,${x.oy}px) rotate(${x.deg}deg) translate(${-x.ox}px,${-x.oy}px)`)
    .join(' ');
  if (d.rot) t += ` rotate(${d.rot}deg)`;
  return t ? `transform:${t.trim()};transform-origin:0 0;` : '';
}

/**
 * A line number on its line's baseline. CSS puts a line's baseline where its tallest font, centred in
 * the line height, needs it, so the number carries an empty span in each of the line's fonts and
 * pictures and lines up as the line's own text does.
 */
function renderNum(d: Extract<Draw, { t: 'num' }>): HTMLElement {
  const e = el('div', 'dx-lnnum');
  e.style.cssText = `left:${d.x}px;top:${d.y}px;width:${d.w}px;height:${d.h}px;line-height:${d.h}px`;
  const seen = new Set<string>();
  for (const s of d.line.segs) {
    const css =
      s.kind === 'image'
        ? `display:inline-block;width:0;height:${s.height ?? 0}px;vertical-align:baseline`
        : s.style.vertAlign?.endsWith('script') || s.math
          ? ''
          : segFontCss(s.font);
    if (!css || seen.has(css)) continue;
    seen.add(css);
    const strut = document.createElement('span');
    strut.style.cssText = css;
    e.appendChild(strut);
  }
  const text = document.createElement('span');
  text.style.cssText = segFontCss(d.font);
  text.textContent = d.text;
  e.appendChild(text);
  return e;
}

/** The font of a span of text, leaving its line height to the line. */
function segFontCss(f: FontSpec): string {
  let css = `font-family:${f.family.replace(/"/g, "'")};font-size:${f.sizePt}pt;`;
  if (f.bold) css += 'font-weight:bold;';
  if (f.italic) css += 'font-style:italic;';
  return css;
}

/** The line's box on its page; the only part of a line's element that moving the line changes. */
function lineCss(d: Extract<Draw, { t: 'line' }>): string {
  const l = d.line;
  let css = `left:${d.x}px;top:${d.y}px;width:${l.natural}px;height:${l.height}px;line-height:${l.height}px;`;
  if (l.wordSpacing) css += `word-spacing:${l.wordSpacing}px;`;
  if (l.letterSpacing) css += `letter-spacing:${l.letterSpacing}px;`;
  css += turnCss(d);
  if (d.story?.startsWith('tb:')) css += d.behind ? 'z-index:-1;' : 'z-index:3;';
  return css;
}

function renderLine(d: Extract<Draw, { t: 'line' }>, css = lineCss(d)): HTMLElement {
  const l = d.line;
  const e = el('div', 'dx-line');
  e.dir = l.rtl ? 'rtl' : 'ltr';
  e.dataset['p'] = String(d.para.id);
  if (d.story) e.dataset['story'] = d.story;
  const outline = d.index === 0 && !d.story ? d.attrs?.outlineLvl : undefined;
  if (outline !== undefined && outline < 9) {
    e.dataset['outline'] = String(outline);
    e.dataset['fold'] = foldedParagraphs.has(d.para.id) ? 'closed' : 'open';
  }
  e.style.cssText = css;
  for (const s of l.segs) e.appendChild(renderSeg(s, l.rtl, d.para.id));
  const mark = lineMark(d);
  if (mark) {
    e.dataset['mark'] = mark.kind;
    if (mark.label) e.dataset['markLabel'] = mark.label;
  }
  return e;
}

const SECTION_MARKS: Record<string, string> = {
  continuous: 'WORD_EDITOR_MARK_CONTINUOUS',
  evenPage: 'WORD_EDITOR_MARK_EVEN_PAGE',
  oddPage: 'WORD_EDITOR_MARK_ODD_PAGE',
};

/** The formatting mark Word shows after a line: paragraph end, or the break that ends it. */
function lineMark(d: Extract<Draw, { t: 'line' }>): { kind: string; label: string | null } | null {
  const l = d.line;
  if (l.isLast) {
    const sect = d.para.pPr
      ? Array.from(d.para.pPr.children).find(c => c.localName === 'sectPr')
      : null;
    if (!sect) return { kind: 'para', label: null };
    const type = Array.from(sect.children)
      .find(c => c.localName === 'type')
      ?.getAttribute('w:val');
    return {
      kind: 'section',
      label: t('WORD_EDITOR_MARK_SECTION', {
        kind: t(SECTION_MARKS[type ?? ''] ?? 'WORD_EDITOR_MARK_NEXT_PAGE'),
      }),
    };
  }
  if (l.pageBreakAfter) return { kind: 'page', label: t('WORD_EDITOR_MARK_PAGE_BREAK') };
  if (l.columnBreakAfter) return { kind: 'column', label: t('WORD_EDITOR_MARK_COLUMN_BREAK') };
  return null;
}

/**
 * CSS for a w:u value (17.18.99). CSS has no dot-dash line, so those draw dashed; "Heavy" values
 * and thick draw a thicker line; words leaves the spaces bare (layout splits them off).
 */
export function underlineCss(val: string): string {
  const heavy = val === 'thick' || val.endsWith('Heavy');
  let style = 'solid';
  if (val === 'double') style = 'double';
  else if (val.startsWith('dotted')) style = 'dotted';
  else if (val.startsWith('dash') || val.startsWith('dot')) style = 'dashed';
  else if (val.startsWith('wav') || val === 'wave') style = 'wavy';
  let css = style === 'solid' ? '' : `text-decoration-style:${style};`;
  if (heavy) css += 'text-decoration-thickness:0.12em;';
  else if (style === 'double' || style === 'wavy') css += 'text-decoration-thickness:1px;';
  return css;
}

function renderSeg(s: Seg, lineRtl: boolean, paraId: number): HTMLElement {
  if (s.math) return mathSegment(s as Seg & { math: NonNullable<Seg['math']> });
  if (s.kind === 'image') {
    const box = el('span', 'dx-atom');
    box.dataset['s'] = String(s.start);
    box.dataset['e'] = String(s.end);
    if (!s.shape) box.dataset['obj'] = `${paraId}:${s.object}`;
    let inner: HTMLElement;
    if (s.src && !s.shape) inner = inlinePicture(s.obj, s.src, s.width, s.height ?? s.width);
    else {
      inner = el('span', s.shape ? 'dx-shape-gap' : 'dx-missing');
      inner.style.cssText = `display:inline-block;width:${s.width}px;height:${s.height}px;vertical-align:baseline`;
    }
    box.appendChild(inner);
    return box;
  }
  const span = document.createElement('span');
  span.dataset['s'] = String(s.start);
  span.dataset['e'] = String(s.end);
  const st = s.style;
  let css = segFontCss(s.font);
  if (st.color) css += `color:${st.color};`;
  if (st.transparency) css += `color:${withTransparency(st.color, st.transparency)};`;
  if (st.background) css += `background:${st.background};`;
  if (st.border) css += `outline:0.5pt solid ${st.border};outline-offset:0;`;
  if (st.raise) css += `position:relative;top:${-st.raise / 2}pt;`;
  const deco: string[] = [];
  const underline =
    st.underline && !(st.underline === 'words' && s.kind === 'text' && !s.text.trim())
      ? st.underline
      : null;
  if (underline) deco.push('underline');
  if (st.strike || st.dstrike) deco.push('line-through');
  if (deco.length) {
    css += `text-decoration:${deco.join(' ')};`;
    if (underline) css += underlineCss(underline);
    if (st.underlineColor && underline) css += `text-decoration-color:${st.underlineColor};`;
  }
  css += effectsCss(st.effects);
  if (st.vertAlign === 'superscript') css += 'vertical-align:super;line-height:0;';
  if (st.vertAlign === 'subscript') css += 'vertical-align:sub;line-height:0;';
  if (st.caps) css += 'text-transform:uppercase;';
  if (st.smallCaps) css += 'font-variant:small-caps;';
  const scale = s.font.scale;
  if (st.letterSpacing) css += `letter-spacing:${st.letterSpacing / (scale ?? 1)}px;`;
  if (scale && s.kind === 'text') css += scaledCss(s.width, scale, lineRtl);
  if (s.kind === 'tab') {
    css += `display:inline-block;width:${s.width}px;height:1em;`;
    if (s.leader === 'dot') css += 'border-bottom:1px dotted currentColor;';
    else if (s.leader === 'hyphen') css += 'border-bottom:1px dashed currentColor;';
    else if (s.leader === 'underscore' || s.leader === 'heavy')
      css += 'border-bottom:1px solid currentColor;';
    span.classList.add('dx-tab');
  } else {
    // Kashidas are drawn by CSS between the text nodes, so offsets and the copied text stay the model's.
    let at = 0;
    for (const [k, n] of s.kashida ?? []) {
      span.append(s.text.slice(at, k));
      const mark = el('span', 'dx-kash');
      mark.dataset['k'] = TATWEEL.repeat(n);
      span.append(mark);
      at = k;
    }
    span.append(s.text.slice(at));
    if (s.hyphen) span.classList.add('dx-hy');
    if (s.style.noProof) span.dataset['noproof'] = '1';
    const glyph = MARK_GLYPHS.get(s.text);
    if (glyph) {
      span.classList.add('dx-fm');
      span.dataset['fm'] = glyph;
    }
    // An embedding at the line's own direction would raise the level and reverse neighbouring runs.
    if (s.rtl && !lineRtl) {
      span.dir = 'rtl';
      css += 'unicode-bidi:embed;';
    }
    if (s.placeholder) span.classList.add('dx-ph');
    if (s.xe) {
      span.classList.add('dx-xe');
      span.dataset['xe'] = `{ ${s.xe} }`;
    }
    if (s.hidden) {
      span.classList.add('dx-hid');
      span.dataset['hid'] = s.hidden;
    }
    if (s.field) {
      span.classList.add('dx-fld');
      span.dataset['fld'] = s.field;
    }
    if (s.control) {
      span.classList.add('dx-ctl');
      span.dataset['ctl'] = s.control;
    }
    if (s.comment) span.classList.add('dx-cm');
    if (s.rev) {
      span.classList.add(s.rev.type === 'ins' ? 'dx-ins' : 'dx-del');
      css += `color:${s.rev.color};text-decoration-color:${s.rev.color};`;
    }
  }
  span.style.cssText = css;
  if (s.placeholder) span.dataset['testid'] = 'placeholder-mark';
  return span;
}

/**
 * Scaled characters (w:w): the run is drawn at its natural width and squeezed or stretched from
 * the side the line starts on, with the margin taking back the difference, so the box keeps the
 * width layout measured.
 */
export function scaledCss(width: number, scale: number, lineRtl: boolean): string {
  const side = lineRtl ? 'left' : 'right';
  const back = +(width - width / scale).toFixed(3);
  return `display:inline-block;white-space:pre;transform:scaleX(${scale});transform-origin:${lineRtl ? 'right' : 'left'};margin-${side}:${back}px;`;
}

/** The checkable part of a token: punctuation around it dropped; links, addresses and numbers skipped. */
function spellWord(token: string): { text: string; start: number } | null {
  if (/[@/:_]|^www\./i.test(token) || /\p{N}/u.test(token) || /\p{L}\.\p{L}/u.test(token))
    return null;
  const m = /[\p{L}\p{M}](?:[\p{L}\p{M}'’-]*[\p{L}\p{M}])?/u.exec(token);
  return m && m[0].length > 1 ? { text: m[0], start: m.index } : null;
}

/** Ctrl+L, E, R and J: L and R name the side the text lines up on; the others are w:jc values. */
const ALIGN_KEYS: Record<string, string> = {
  KeyL: 'visual-left',
  KeyE: 'center',
  KeyR: 'visual-right',
  KeyJ: 'both',
};

/** Ctrl+1, Ctrl+2 and Ctrl+5: single, double and one-and-a-half line spacing. */
const LINE_SPACING_KEYS: Record<string, number> = { Digit1: 1, Digit2: 2, Digit5: 1.5 };

/** Ctrl+Alt with these keys types Word's AutoCorrect symbols; `key` is the character the key types on its own. */
const SYMBOL_KEYS: Record<string, { key: string; text: string }> = {
  KeyC: { key: 'c', text: '©' },
  KeyR: { key: 'r', text: '®' },
  KeyT: { key: 't', text: '™' },
  Period: { key: '.', text: '…' },
};

/** Keys that move the caret, which keep F8's extend mode on. */
const MOVE_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];
const MODIFIER_KEYS = ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'];

function isMac(): boolean {
  return /Mac|iPhone|iPad|iPod/i.test(globalThis.navigator?.platform ?? '');
}

/** Word's font size list, which Ctrl+Shift+. and Ctrl+Shift+, step through; past 72 it steps by 10. */
const SIZE_STEPS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];

export function stepSize(size: number, up: boolean): number {
  if (up) return SIZE_STEPS.find(s => s > size) ?? Math.min(1638, Math.floor(size / 10) * 10 + 10);
  if (size > 72) return Math.max(72, Math.ceil(size / 10) * 10 - 10);
  return [...SIZE_STEPS].reverse().find(s => s < size) ?? Math.max(1, Math.ceil(size) - 1);
}
