import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { joinPhrase, spokenPieces, type DictationLang } from '../../../word/engine/dictation-text';
import { TextAlign } from '../../enums/text-align.enum';
import { PdfEditorContext } from '../context/pdf-context.service';
import { PdfEngine } from '../engine/pdf-engine.service';
import type { PageOverlay } from '../../models/page-ops-page-overlay.model';
import { drawInk, drawStamp, inkBounds, shiftInk, CharTransform, type StampKind } from '../../pdf-annotations';
import { STAMP_COLORS } from '../../constants/annotations.constants';
import { type InkStroke } from '../../models/annotations-ink-stroke.model';
import { checkLines, fixLine } from '../../pdf-text-check';
import { type TextIssue } from '../../models/text-check-text-issue.model';
import { countWords } from '../../pdf-text-suggest';
import { shapeEntry, shapeStyleFor } from '../../features/shapes/shape-catalogue';
import { addRow, cropFrame, drawImage, drawShape, drawTable, fitImage, newTable, nextCell, parseGrid, pasteGrid, shapeHoldsText, shapeTextRect, ShapeType } from '../../pdf-objects';
import { DEFAULT_SHAPE } from '../../constants/objects.constants';
import { type ImageAdjust } from '../../models/objects-image-adjust.model';
import { type ShapeStyle } from '../../models/objects-shape-style.model';
import { type TableCellText } from '../../models/objects-table-cell-text.model';
import { type TableData } from '../../models/objects-table-data.model';
import { selectedTextRect } from '../../pdf-link-rect';
import { boxChangesPage, cssFont, boxFromLine, changeCase, countMatches, drawTextBox, groupTextLines, hexToRgb, lineIsBold, type ListKind, newBox, replaceAll, sampleColors, type TextCase, textDirection, toggleList, widenedRect } from '../../pdf-text-edit';
import { DEFAULT_TEXT_STYLE } from '../../constants/text-edit.constants';
import { type FindOptions } from '../../models/text-edit-find-options.model';
import { type PageTextLine } from '../../models/text-edit-page-text-line.model';
import { type TextBox } from '../../models/text-edit-text-box.model';
import { type TextStyle } from '../../models/text-edit-text-style.model';
import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import { mergeLines, splitParagraph } from '../../pdf-paragraph';
import { applyRunStyle, clearRunKeys, diffText, inheritStyle, insertRuns as insertRunsAt, pickRunStyle, replaceRange, runsOf, type RunStyleKey, settleRuns, styleAt, styleForInsert } from '../../pdf-text-runs';
import { type RunStyleState } from '../../types/text-runs-run-style-state.types';
import { type TextRun } from '../../models/text-runs-text-run.model';
import type {
  DocumentStats,
  ReplaceEdit,
  SpeechRecognitionLike,
  SpeechWindow,
} from '../../types/pdf-text.types';
import { fitSize } from '../../features/find-replace/find-replace.logic';
import { PDF_EDITOR_FEATURES } from '../../constants/features.constants';
import { yieldToUi } from '../../features/editor-port/event-loop.util';
import { clampChart } from '../../features/charts/chart-grid';
import { chartNeedsFont, chartOverlay } from '../../features/charts/chart-overlay';
import { CHART_DEFAULT_SIZE, CHART_TEXT_STYLE } from '../../constants/charts-2.constants';
import type { ChartData } from '../../types/charts-chart.types';
import type { TextFontFile } from '../../enums/text-replace-text-font-file.enum';
import { ScriptPosition } from '../../enums/script-position.enum';
import { TEXT_FONT_LOADER } from '../../features/text-replace/text-font-loader.token';
import {
  fontFileFor,
  standardFontFor,
  isTextBox,
  overlayTextFor,
  tableCellOverlays,
} from '../../features/text-replace/text-replace.plan';
import type { OverlayText, TextEraseReport } from '../../types/text-replace.types';
import { FontCoverageCache } from './pdf-font-coverage';
import { coversOriginalText, fontMatchFor } from './pdf-font-match';
import { type FontMatch } from '../../models/text-font-match.model';
import { checkOverflow, growPlan, pushPlan, shrinkPlan, withPlan } from './pdf-overflow';
import { lineIndexOf, lineObstacles } from './pdf-line-obstacles';
import { freeSpot } from './pdf-free-spot';
import type { OverflowObstacle } from '../../types/text-overflow-obstacle.types';
import { OverflowFix } from '../../enums/text-overflow-fix.enum';
import { type OverflowCheck } from '../../models/text-overflow-check.model';
import { type OverflowPlan } from '../../models/text-overflow-plan.model';
export type { DocumentStats } from '../../types/pdf-text.types';

/** How far each new object lands from one already at the same place, in points. */
const PLACE_STEP = 16;
/** A sticky note's size on the page, in points. */
const NOTE_WIDTH = 150;
const NOTE_HEIGHT = 120;
/** Step of the search for a clear spot for a new object, in points. */
const CLEAR_STEP = 24;
/** How far a duplicate sits below and after its original, in points. */
const DUPLICATE_STEP = 10;

/**
 * Editing the PDF's own text: lines of the page open as boxes, new boxes can be added anywhere,
 * each with its own formatting, and everything is written into the PDF in one go. Also runs the
 * document check, whose fixes open as boxes with the corrected text.
 */
@Injectable()
export class PdfTextService {
  private readonly context = inject(PdfEditorContext);
  private readonly engine = inject(PdfEngine);
  private readonly features = inject(PDF_EDITOR_FEATURES);
  private readonly loadFont = inject(TEXT_FONT_LOADER);
  private readonly fontCoverage = new FontCoverageCache(this.loadFont);
  private readonly lines = new Map<number, Promise<PageTextLine[]>>();
  /** Text this editor drew into the PDF as a picture (a signatures page), offered like real lines. */
  private readonly drawnLines = new Map<number, PageTextLine[]>();
  /** The lines of each page once read, for the checks that cannot wait for a promise. */
  private readonly readyLines = new Map<number, PageTextLine[]>();
  private readonly linesReady = signal(0);
  private linesOf: unknown = null;
  /** The shown document each box opened on a line of the page was made against. */
  private readonly openedOn = new Map<string, unknown>();
  /** The look and place each box opened on a line of the page started with. */
  private readonly openedAs = new Map<string, Pick<TextBox, 'style' | 'rect'>>();
  private counter = 0;

  /** Text editing is on: fields step back and the pages' text can be clicked. */
  readonly active = signal(false);
  readonly boxes = signal<readonly TextBox[]>([]);
  readonly selectedId = signal<string | null>(null);
  /** Where the caret goes in a box just opened by a press on its line, in page points. */
  readonly caretPoint = signal<{ boxId: string; x: number; y: number } | null>(null);
  /** Counts the times the caret was asked back into the text box being typed in. */
  readonly focusRequest = signal(0);
  /** The chart whose data the dialog edits; null when it adds a new one. */
  readonly chartEditId = signal<string | null>(null);
  /** Returns true when redaction boxes must be reviewed first; set by the editor. */
  redactionGate: (() => boolean) | null = null;
  /** The caret or selected range in the box being typed in, kept while toolbar controls take the focus. */
  readonly selection = signal<{
    readonly boxId: string;
    readonly start: number;
    readonly end: number;
  } | null>(null);
  private get caret(): { boxId: string; start: number; end: number } | null {
    return this.selection();
  }
  private set caret(value: { boxId: string; start: number; end: number } | null) {
    this.selection.set(value);
  }
  /** The selected range inside the selected text box, or null when nothing is selected in it. */
  readonly range = computed(() => {
    const box = this.selected();
    const sel = this.selection();
    if (!box || (box.kind && box.kind !== 'text') || sel?.boxId !== box.id) return null;
    const start = Math.min(sel.start, box.text.length);
    const end = Math.min(sel.end, box.text.length);
    return end > start ? { start, end } : null;
  });
  /** Each character style over the selected range (the whole box without one), or 'mixed'. */
  readonly runState = computed<RunStyleState | null>(() => {
    const box = this.selected();
    if (!box) return null;
    const range = this.range();
    if (!box.runs?.length) return styleAt([], 0, 0, box.style);
    return range
      ? styleAt(box.runs, range.start, range.end, box.style)
      : styleAt(box.runs, 0, box.text.length, box.style);
  });
  /** The pen or highlighter in hand; clicks on a page then draw instead of adding text. */
  readonly inkTool = signal<{
    readonly highlighter: boolean;
    readonly color: string;
    readonly width: number;
  } | null>(null);
  /** The pen box being drawn into on each page while the pen stays in hand. */
  private readonly inkBoxes = new Map<number, string>();
  /** The format painter: the style picked up, given to the next box clicked. */
  readonly painterStyle = signal<TextStyle | null>(null);
  /** Pages being rewritten as pictures after Apply (redaction). */
  readonly flattening = signal(false);
  /** The table cell being typed in, for the table tools. */
  readonly activeCell = signal<{ boxId: string; row: number; col: number } | null>(null);
  readonly selected = computed(
    () => this.boxes().find(box => box.id === this.selectedId()) ?? null
  );
  /** The style new boxes start with: the last one used. */
  readonly lastStyle = signal<TextStyle | null>(null);
  readonly applying = signal(false);
  /** 0–1 while {@link apply} prepares overlay items; null when idle. */
  readonly applyProgress = signal<number | null>(null);
  readonly pending = computed(() => this.boxes().filter(box => this.changesPage(box)).length);
  /** Blank pages added since text editing began, as page indexes; Discard takes them out again. */
  readonly addedPages = signal<readonly number[]>([]);

  readonly checkOpen = signal(false);
  readonly checking = signal<{ done: number; total: number } | null>(null);
  readonly issues = signal<readonly TextIssue[]>([]);
  readonly ignored = signal<ReadonlySet<string>>(new Set());
  readonly openIssues = computed(() =>
    this.issues().filter(issue => !this.ignored().has(issue.id))
  );

  /** Undo and redo of every change to the boxes, typing grouped as Word groups it. */
  private readonly past = signal<readonly (readonly TextBox[])[]>([]);
  private readonly future = signal<readonly (readonly TextBox[])[]>([]);
  readonly canUndo = computed(() => this.past().length > 0);
  readonly canRedo = computed(() => this.future().length > 0);
  private lastTyping: { id: string; at: number } | null = null;
  /** A box just added and not used yet: it enters the undo history with the first change made in it. */
  private freshId: string | null = null;

  readonly findOpen = signal(false);
  /** The author's switch for word suggestions while typing, within what the screen offers. */
  readonly suggestWords = signal(true);

  /** Words of the open PDF and their counts, for suggestions while typing. */
  private wordCounts: Promise<Map<string, number>> | null = null;
  private wordsOf: unknown = null;

  /** Speech recognition, when the browser has it (Chrome, Edge, Safari). */
  readonly dictationSupported =
    (typeof window !== 'undefined' && !!(window as SpeechWindow).SpeechRecognition) ||
    !!(window as SpeechWindow).webkitSpeechRecognition;
  readonly listening = signal(false);
  /** Words heard but not settled yet, shown while speaking. */
  readonly heard = signal('');
  readonly dictationError = signal<string | null>(null);
  private recognition: SpeechRecognitionLike | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopDictation());
    effect(() => {
      const id = this.selectedId();
      untracked(() => this.discardEmptyExcept(id));
    });
  }

  /**
   * Text boxes left without any text go away, outside the undo history, so a click that only
   * meant to leave a box never becomes a step to undo: every empty one but the selected box, so
   * none is left behind however quickly the selection moved on. A box opened on a line of the page
   * stays: emptying it removes the line's text.
   */
  private discardEmptyExcept(keep: string | null): void {
    const empty = (b: TextBox): boolean =>
      b.id !== keep && (!b.kind || b.kind === 'text') && !b.cover && !b.text.trim();
    const gone = new Set(
      this.boxes()
        .filter(empty)
        .map(b => b.id)
    );
    if (!gone.size) return;
    if (this.freshId && gone.has(this.freshId)) this.freshId = null;
    this.boxes.update(list => list.filter(b => !gone.has(b.id)));
    if (this.caret && gone.has(this.caret.boxId)) this.caret = null;
  }

  start(): void {
    this.active.set(true);
  }

  /** Leaves text editing, dropping boxes not applied. */
  stop(): void {
    this.stopDictation();
    this.active.set(false);
    this.boxes.set([]);
    this.openedOn.clear();
    this.openedAs.clear();
    this.selectedId.set(null);
    this.checkOpen.set(false);
    this.findOpen.set(false);
    this.selection.set(null);
    this.past.set([]);
    this.future.set([]);
    this.freshId = null;
    this.addedPages.set([]);
    this.noteColor.set(null);
  }

  /** Deletes the blank pages added in this session, last page first so the indexes hold. */
  async removeAddedPages(): Promise<void> {
    const pages = [...this.addedPages()].sort((a, b) => b - a);
    this.addedPages.set([]);
    for (const page of pages) await this.context.editPages({ kind: 'delete', page }, true);
  }

  /** The PDF changed (a new file, a page edit): what was read from it no longer holds. */
  documentChanged(): void {
    this.lines.clear();
    this.readyLines.clear();
    this.linesOf = null;
    this.issues.set([]);
    this.ignored.set(new Set());
  }

  /** The lines of text on a page, read once per document. */
  pageLines(page: number): Promise<PageTextLine[]> {
    const shown = this.engine.shownDocument();
    if (shown !== this.linesOf) {
      this.lines.clear();
      this.readyLines.clear();
      this.linesOf = shown;
      this.dropStaleLineBoxes();
    }
    let lines = this.lines.get(page);
    if (!lines) {
      const reading: Promise<PageTextLine[]> = this.engine
        .pageTextRuns(page)
        .then(groupTextLines)
        .catch(() => [] as PageTextLine[])
        .then(found => [...found, ...(this.drawnLines.get(page) ?? [])])
        .then(all => {
          if (this.lines.get(page) === reading) {
            this.readyLines.set(page, all);
            this.linesReady.update(n => n + 1);
          }
          return all;
        });
      lines = reading;
      this.lines.set(page, lines);
    }
    return lines;
  }

  /** The words of the whole PDF with their counts, read once per document, boxes included. */
  async documentWords(): Promise<Map<string, number>> {
    const shown = this.engine.shownDocument();
    if (!this.wordCounts || shown !== this.wordsOf) {
      this.wordsOf = shown;
      this.wordCounts = (async () => {
        const texts: string[] = [];
        for (let page = 0; page < Math.min(this.engine.pagesCount(), 200); page++) {
          texts.push(...(await this.pageLines(page)).map(line => line.text));
        }
        return countWords(texts);
      })();
    }
    const counts = new Map(await this.wordCounts);
    for (const [word, n] of countWords(this.boxes().map(box => box.text)))
      counts.set(word, (counts.get(word) ?? 0) + n);
    return counts;
  }

  /** Offers the texts drawn on a page (a new signatures page) for editing, like the PDF's own lines. */
  registerDrawnLines(page: number, lines: readonly PageTextLine[]): void {
    this.drawnLines.set(page, [...lines]);
    this.lines.delete(page);
    this.readyLines.delete(page);
  }

  /** Pages moved or changed: drawn texts no longer sit where they were recorded. */
  clearDrawnLines(): void {
    this.drawnLines.clear();
    this.lines.clear();
    this.readyLines.clear();
  }

  /** Opens a line of the page as a box, in the page's colours, unless a box already covers it. */
  openLine(page: number, line: PageTextLine, text?: string, record = true): TextBox {
    const existing = this.boxes().find(
      box => box.page === page && box.cover && overlaps(box.cover, line)
    );
    if (existing) {
      if (text !== undefined && text !== existing.text) {
        if (record) this.update(existing.id, { text });
        else
          this.boxes.update(list =>
            list.map(b => (b.id === existing.id ? withRuns(b, { text }) : b))
          );
      }
      this.selectedId.set(existing.id);
      return existing;
    }
    const size = this.engine.pageSize(page);
    const box = {
      ...boxFromLine(this.nextId(), page, line, this.colorsAround(page, line), size?.width ?? 595),
      text: text ?? line.text,
    };
    if (record) this.record();
    if (this.linesOf) this.openedOn.set(box.id, this.linesOf);
    this.openedAs.set(box.id, { style: box.style, rect: box.rect });
    this.boxes.update(list => [...list, box]);
    this.selectedId.set(box.id);
    return box;
  }

  /**
   * Lets go of the boxes opened on a line and left as it was, in a document that has since been
   * replaced (a stamp or number written, a step undone): their line is no longer there to cover,
   * and applying them would draw the old text back onto the page.
   */
  private dropStaleLineBoxes(): void {
    if (!this.openedOn.size) return;
    const shown = this.engine.shownDocument();
    const stale = (box: TextBox): boolean =>
      box.original !== null &&
      box.text === box.original &&
      this.openedOn.has(box.id) &&
      this.openedOn.get(box.id) !== shown;
    if (!this.boxes().some(stale)) return;
    this.boxes.update(list => list.filter(box => !stale(box)));
    const selected = this.selectedId();
    if (selected && !this.boxes().some(box => box.id === selected)) this.selectedId.set(null);
  }

  /** The edits with each line marked bold where the page sets it in a bold font, so it keeps it. */
  async withBoldLines(edits: readonly ReplaceEdit[]): Promise<ReplaceEdit[]> {
    const boldRuns = new Map<number, PdfRect[]>();
    for (const edit of edits) {
      if (edit.kind === 'line' && !boldRuns.has(edit.page))
        boldRuns.set(edit.page, await this.engine.pageBoldRuns(edit.page));
    }
    return edits.map(edit =>
      edit.kind === 'line' && lineIsBold(edit.line, boldRuns.get(edit.page) ?? [])
        ? { ...edit, line: { ...edit.line, bold: true } }
        : edit
    );
  }

  /**
   * Applies a find and replace's changes. Lines open as boxes in their own look and boxes keep their
   * formatting around the replaced words. With `record` the whole batch is one step back; pass
   * false for the later chunks of a batch already recorded.
   */
  replaceMatches(edits: readonly ReplaceEdit[], record = true): void {
    if (!edits.length) return;
    this.start();
    if (record) this.record();
    for (const edit of edits) {
      if (edit.kind === 'box') {
        this.boxes.update(list =>
          list.map(box => (box.id === edit.id ? replaceInBox(box, edit) : box))
        );
        continue;
      }
      const opened = this.openLine(edit.page, edit.line, edit.text, false);
      const width = this.engine.pageSize(edit.page)?.width ?? 595;
      this.boxes.update(list => list.map(b => (b.id === opened.id ? fitReplaced(b, width) : b)));
    }
    this.selectedId.set(null);
  }

  /** Adds an empty box where the person clicked, in the last style used. */
  addAt(page: number, at: { x: number; y: number }, width?: number): TextBox {
    const size = this.engine.pageSize(page) ?? { width: 595, height: 842 };
    const base = newBox(
      this.nextId(),
      page,
      at,
      size,
      this.context.lang() === 'ar' ? 'rtl' : 'ltr'
    );
    const last = this.lastStyle();
    const styled = last ? { ...base, style: { ...last, align: base.style.align } } : base;
    const box = width ? { ...styled, rect: { ...styled.rect, width } } : styled;
    this.boxes.update(list => [...list, box]);
    this.freshId = box.id;
    this.selectedId.set(box.id);
    return box;
  }

  /**
   * Changes a box. A new `text` without `runs` keeps the box's runs in step: the edit is found by
   * comparing the old and new text, so lists, case, replace and dictation keep the formatting
   * around what they change.
   */
  update(id: string, change: Partial<Omit<TextBox, 'id' | 'page'>>, typed = false): void {
    // A burst of typing in one box is one step back, like Word.
    const typing =
      typed ||
      (Object.keys(change).every(key => key === 'text' || key === 'rect' || key === 'runs') &&
        'text' in change);
    const now = Date.now();
    const sameBurst = typing && this.lastTyping?.id === id && now - this.lastTyping.at < 1500;
    if (!sameBurst) this.record();
    this.lastTyping = typing ? { id, at: now } : null;
    this.boxes.update(list => list.map(box => (box.id === id ? withRuns(box, change) : box)));
  }

  /** Replaces the characters from `start` to `end` of a box with `inserted`, in the look of where it goes. */
  editText(id: string, start: number, end: number, inserted: string, rect?: TextBox['rect']): void {
    const box = this.boxes().find(b => b.id === id);
    if (!box) return;
    const runs = replaceRange(runsOf(box), start, end, inserted);
    const text = box.text.slice(0, start) + inserted + box.text.slice(end);
    const fitted = this.lineRoom(box, text, rect ?? box.rect);
    this.update(id, fitted !== box.rect ? { text, runs, rect: fitted } : { text, runs });
    const caret = start + inserted.length;
    this.caret = { boxId: id, start: caret, end: caret };
  }

  /**
   * A line of the page being typed on stays one line: its box widens towards the page edge as the
   * text grows, instead of wrapping the new words (and their leading space) to a line below.
   */
  private lineRoom(box: TextBox, text: string, rect: PdfRect): PdfRect {
    if (!box.cover || (box.kind && box.kind !== 'text') || text.includes('\n')) return rect;
    const measured = measureLine(box.style, text);
    if (!measured) return rect;
    const pageWidth = this.engine.pageSize(box.page)?.width ?? 595;
    const wide = widenedRect({ ...box, rect, text }, measured, pageWidth);
    if (wide.width <= rect.width) return rect;
    return { ...wide, height: Math.min(rect.height, box.rect.height) };
  }

  /** The wider rect a line of the page needs in a new look, so a larger size does not wrap it. */
  private roomFor(box: TextBox, style: TextStyle): Pick<Partial<TextBox>, 'rect'> {
    const rect = this.lineRoom({ ...box, style }, box.text, box.rect);
    return rect === box.rect ? {} : { rect };
  }

  /** Joins the lines of the selected text box into paragraphs, one step back. False when it has no line breaks to join. */
  mergeParagraphLines(): boolean {
    const box = this.selected();
    if (!box || (box.kind && box.kind !== 'text')) return false;
    const merged = mergeLines(box);
    if (!merged) return false;
    // A step of its own, not part of the typing burst before it.
    this.lastTyping = null;
    this.update(box.id, { text: merged.text, runs: merged.runs });
    this.caret = null;
    return true;
  }

  /**
   * Cuts the selected text box at the caret into two boxes, the second right below the first, one
   * step back. False without a caret inside the words.
   */
  splitBoxAtCaret(): boolean {
    const box = this.selected();
    const caret = box && this.caret?.boxId === box.id ? this.caret : null;
    if (!box || !caret || (box.kind && box.kind !== 'text')) return false;
    const halves = splitParagraph(box, caret.start);
    if (!halves) return false;
    const lineBox = box.style.size * box.style.lineHeight;
    const firstHeight = Math.min(
      box.rect.height,
      Math.max(lineBox, (box.rect.height * halves.first.text.length) / box.text.length)
    );
    const gap = Math.max(0, box.style.paragraphSpacing ?? 0);
    const second: TextBox = {
      ...box,
      id: this.nextId(),
      text: halves.second.text,
      cover: null,
      original: null,
      replaces: undefined,
      rect: {
        ...box.rect,
        y: box.rect.y + firstHeight + gap,
        height: Math.max(lineBox, box.rect.height - firstHeight),
      },
    };
    const secondBox = halves.second.runs.length
      ? { ...second, runs: halves.second.runs }
      : (({ runs: _runs, ...rest }) => rest)(second);
    this.record();
    this.boxes.update(list =>
      list.flatMap(b =>
        b.id === box.id
          ? [
              {
                ...b,
                text: halves.first.text,
                runs: halves.first.runs,
                rect: { ...b.rect, height: firstHeight },
              },
              secondBox,
            ]
          : [b]
      )
    );
    this.selectedId.set(secondBox.id);
    this.caret = null;
    return true;
  }

  /** Pastes formatted runs over the selection of the selected box (or at its caret). */
  insertRuns(runs: readonly TextRun[]): void {
    const box = this.selected();
    if (!box || (box.kind && box.kind !== 'text')) return;
    const sel =
      this.caret?.boxId === box.id ? this.caret : { start: box.text.length, end: box.text.length };
    const start = Math.min(sel.start, box.text.length);
    const end = Math.max(start, Math.min(sel.end, box.text.length));
    const current = runsOf(box);
    const placed = inheritStyle(runs, styleForInsert(current, start, end));
    const next = insertRunsAt(current, start, end, placed);
    const inserted = placed.map(run => run.text).join('');
    this.update(box.id, {
      text: box.text.slice(0, start) + inserted + box.text.slice(end),
      runs: next,
    });
    this.caret = { boxId: box.id, start: start + inserted.length, end: start + inserted.length };
  }

  /**
   * Changes the selected box's style. With characters selected in it, the character formatting
   * (bold, italic, lines, colours, size, font) goes to them alone; otherwise to the whole box,
   * and the next new box starts with it.
   */
  setStyle(change: Partial<TextStyle>): void {
    const box = this.selected();
    if (!box) return;
    const range = this.range();
    const runChange = pickRunStyle(change);
    const runKeys = Object.keys(runChange) as RunStyleKey[];
    if (range && runKeys.length) {
      const rest: Partial<Record<keyof TextStyle, unknown>> = { ...change };
      for (const key of runKeys) delete rest[key];
      const style = { ...box.style, ...(rest as Partial<TextStyle>) };
      const settled = settleRuns(
        applyRunStyle(runsOf(box), range.start, range.end, runChange),
        style
      );
      this.update(box.id, {
        style: settled.style,
        runs: settled.runs,
        ...this.roomFor(box, settled.style),
      });
      return;
    }
    const style = { ...box.style, ...change };
    const settled = box.runs?.length
      ? settleRuns(clearRunKeys(box.runs, runKeys), style)
      : { style, runs: undefined };
    this.update(box.id, {
      style: settled.style,
      runs: settled.runs,
      ...this.roomFor(box, settled.style),
    });
    this.lastStyle.set(settled.style);
  }

  /** Bold, italic, underline or strikethrough on and off, as Word's buttons: a mixed range turns it on. */
  toggleFlag(key: 'bold' | 'italic' | 'underline' | 'strike'): void {
    const state = this.runState()?.[key];
    this.setStyle({ [key]: state !== true });
  }

  remove(id: string): void {
    if (this.freshId === id) this.freshId = null;
    else this.record();
    this.boxes.update(list => list.filter(box => box.id !== id));
    if (this.selectedId() === id) this.selectedId.set(null);
  }

  undo(): void {
    const past = this.past();
    if (!past.length) return;
    this.future.update(list => [this.settledBoxes(), ...list].slice(0, 100));
    this.past.set(past.slice(0, -1));
    this.restore(past[past.length - 1]);
  }

  redo(): void {
    const [next, ...rest] = this.future();
    if (!next) return;
    this.past.update(list => [...list, this.settledBoxes()].slice(-100));
    this.future.set(rest);
    this.restore(next);
  }

  private record(): void {
    const before = this.settledBoxes();
    this.freshId = null;
    this.past.update(list => [...list, before].slice(-100));
    this.future.set([]);
    this.lastTyping = null;
  }

  /** The boxes as the history keeps them: without a box just added and not used yet. */
  private settledBoxes(): readonly TextBox[] {
    const fresh = this.freshId;
    const boxes = this.boxes();
    return fresh ? boxes.filter(box => box.id !== fresh) : boxes;
  }

  private restore(boxes: readonly TextBox[]): void {
    this.freshId = null;
    this.lastTyping = null;
    this.boxes.set(boxes);
    if (!boxes.some(box => box.id === this.selectedId()))
      this.selectedId.set(boxes[boxes.length - 1]?.id ?? null);
  }

  /** Word's list buttons on the selected box: bullets or numbers, pressed again to remove. */
  toggleList(kind: ListKind): void {
    const box = this.selected();
    if (box) this.update(box.id, { text: toggleList(box.text, kind) });
  }

  changeCase(to: TextCase): void {
    const box = this.selected();
    if (box) this.update(box.id, { text: changeCase(box.text, to) });
  }

  /** Back to the default look, keeping the size, colour and direction the box was opened with. */
  clearFormatting(): void {
    const box = this.selected();
    if (!box) return;
    const origin = this.openedAs.get(box.id)?.style;
    this.setStyle({
      ...DEFAULT_TEXT_STYLE,
      size: origin?.size ?? box.style.size,
      color: origin?.color ?? DEFAULT_TEXT_STYLE.color,
      dir: box.style.dir,
      font: origin?.font ?? box.style.font,
    });
  }

  /**
   * Adds a blank page after the page on screen, the same size, and opens a box on it to write in.
   * Boxes not applied yet are applied first, since page numbers move.
   */
  async addBlankPage(): Promise<boolean> {
    const after = this.engine.currentPage();
    if (this.pending() && !(await this.apply())) return false;
    if (!(await this.context.editPages({ kind: 'blank', after }, true))) return false;
    this.start();
    const page = after + 1;
    this.addedPages.update(list => [...list.map(p => (p >= page ? p + 1 : p)), page]);
    const size = this.engine.pageSize(page) ?? { width: 595, height: 842 };
    const margin = 72;
    const box = this.addAt(page, { x: margin, y: margin });
    this.boxes.update(list =>
      list.map(b =>
        b.id === box.id
          ? { ...b, rect: { ...b.rect, x: margin, y: margin, width: size.width - margin * 2 } }
          : b
      )
    );
    this.past.set([]);
    return true;
  }

  /** Every line of the PDF (and every box) where `query` appears, with how many times. */
  async find(
    query: string,
    options: FindOptions
  ): Promise<
    { page: number; line: PageTextLine | null; boxId: string | null; text: string; count: number }[]
  > {
    if (!query) return [];
    const results: {
      page: number;
      line: PageTextLine | null;
      boxId: string | null;
      text: string;
      count: number;
    }[] = [];
    const boxes = this.boxes();
    for (const box of boxes) {
      const count = countMatches(box.text, query, options);
      if (count) results.push({ page: box.page, line: null, boxId: box.id, text: box.text, count });
    }
    for (let page = 0; page < this.engine.pagesCount(); page++) {
      for (const line of await this.pageLines(page)) {
        if (boxes.some(box => box.page === page && box.cover && overlaps(box.cover, line)))
          continue;
        const count = countMatches(line.text, query, options);
        if (count) results.push({ page, line, boxId: null, text: line.text, count });
      }
    }
    return results;
  }

  /** Replaces the matches in one found place: a box, or a line it opens as a box. */
  replaceIn(
    found: { page: number; line: PageTextLine | null; boxId: string | null },
    query: string,
    replacement: string,
    options: FindOptions
  ): void {
    this.start();
    if (found.boxId) {
      const box = this.boxes().find(b => b.id === found.boxId);
      if (box) {
        this.update(box.id, { text: replaceAll(box.text, query, replacement, options) });
        this.selectedId.set(box.id);
      }
      return;
    }
    if (found.line) {
      this.openLine(
        found.page,
        found.line,
        replaceAll(found.line.text, query, replacement, options)
      );
      this.engine.revealRect(found.page, found.line);
    }
  }

  /** Speaks into the selected box: each settled phrase is typed in, in Arabic or English. */
  startDictation(lang?: string): void {
    const box = this.selected();
    const Recognition =
      (window as SpeechWindow).SpeechRecognition ??
      (window as SpeechWindow).webkitSpeechRecognition;
    if (!box || !Recognition || this.listening()) return;
    const recognition = new Recognition();
    recognition.lang =
      lang ??
      (textDirection(box.text || ' ', box.style.dir) === 'rtl' || this.context.lang() === 'ar'
        ? 'ar-SA'
        : 'en-US');
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = event => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const words = result[0].transcript.trim();
        if (!words) continue;
        if (result.isFinal) {
          const target = this.selected();
          if (!target) continue;
          this.update(target.id, {
            text: dictatedText(
              target.text,
              words,
              recognition.lang === 'ar-SA' ? 'ar-SA' : 'en-US'
            ),
          });
        } else {
          interim += words + ' ';
        }
      }
      this.heard.set(interim.trim());
    };
    recognition.onerror = event => {
      this.dictationError.set(
        event.error === 'not-allowed' || event.error === 'service-not-allowed'
          ? 'PDF_EDITOR_DICTATE_BLOCKED'
          : 'PDF_EDITOR_DICTATE_FAILED'
      );
    };
    recognition.onend = () => {
      this.listening.set(false);
      this.heard.set('');
      this.recognition = null;
    };
    this.dictationError.set(null);
    this.recognition = recognition;
    this.listening.set(true);
    try {
      recognition.start();
    } catch {
      this.listening.set(false);
      this.recognition = null;
      this.dictationError.set('PDF_EDITOR_DICTATE_FAILED');
    }
  }

  /** Takes the pen or highlighter, or puts it down (null). */
  setInkTool(tool: { highlighter: boolean; color: string; width: number } | null): void {
    this.inkTool.set(tool);
    this.inkBoxes.clear();
    if (tool) this.start();
  }

  /**
   * Adds a finished stroke (points in page coordinates) to the page's pen box, which grows to hold
   * every stroke drawn there while the pen stays in hand.
   */
  addInkStroke(page: number, stroke: InkStroke): void {
    if (stroke.points.length === 0) return;
    const existing = this.boxes().find(b => b.id === this.inkBoxes.get(page) && b.kind === 'ink');
    const strokes = [
      ...(existing?.ink ? shiftInk(existing.ink, existing.rect.x, existing.rect.y) : []),
      stroke,
    ];
    const bounds = inkBounds(strokes);
    if (!bounds) return;
    const ink = shiftInk(strokes, -bounds.x, -bounds.y);
    if (existing) {
      this.record();
      this.boxes.update(list =>
        list.map(b => (b.id === existing.id ? { ...b, rect: bounds, ink } : b))
      );
    } else {
      const box = this.addObject({
        kind: 'ink',
        page,
        rect: bounds,
        style: DEFAULT_TEXT_STYLE,
        ink,
      });
      this.inkBoxes.set(page, box.id);
      this.selectedId.set(null);
    }
  }

  /** A sticky note of this colour waits for a click on a page to be placed there. */
  readonly noteColor = signal<string | null>(null);

  armNote(color: string): void {
    this.noteColor.set(color);
    this.start();
  }

  cancelNote(): void {
    this.noteColor.set(null);
  }

  /** Puts the waiting note with its top-left corner at a point of a page, kept on the page. */
  placeNote(at: { page: number; x: number; y: number }): TextBox | null {
    const color = this.noteColor();
    if (!color) return null;
    this.noteColor.set(null);
    const size = this.engine.pageSize(at.page) ?? { width: 595, height: 842 };
    const width = Math.min(NOTE_WIDTH, size.width - 16);
    const rect = {
      x: Math.min(Math.max(8, at.x), size.width - width - 8),
      y: Math.min(Math.max(8, at.y), size.height - NOTE_HEIGHT - 8),
      width,
      height: NOTE_HEIGHT,
    };
    return this.addObject({
      kind: 'note',
      page: at.page,
      rect,
      style: DEFAULT_TEXT_STYLE,
      note: { text: '', color },
    });
  }

  /** A sticky note on the page on screen. */
  addNote(color: string): TextBox {
    const { page, rect } = this.placeOnPage(NOTE_WIDTH, NOTE_HEIGHT);
    return this.addObject({
      kind: 'note',
      page,
      rect,
      style: DEFAULT_TEXT_STYLE,
      note: { text: '', color },
    });
  }

  setNote(change: Partial<NonNullable<TextBox['note']>>): void {
    const box = this.selected();
    if (!box?.note) return;
    const typed = Object.keys(change).every(key => key === 'text');
    this.update(box.id, { note: { ...box.note, ...change } }, typed);
  }

  /**
   * A redaction box. On Apply what is under it is removed from the page content and the area is
   * filled black as a vector rectangle, so the text is gone from the file, not just hidden.
   */
  addRedaction(): TextBox {
    const selected = this.selected();
    if (selected && (!selected.kind || selected.kind === 'text') && selected.cover) {
      return this.addObject({
        kind: 'redact',
        page: selected.page,
        rect: { ...selected.cover },
        style: DEFAULT_TEXT_STYLE,
      });
    }
    const { page, rect } = this.placeOnPage(180, 22);
    return this.addObject({ kind: 'redact', page, rect, style: DEFAULT_TEXT_STYLE });
  }

  /** A redaction box over a given area of a page, such as a search match. */
  addRedactionAt(page: number, rect: PdfRect): TextBox {
    return this.addObject({ kind: 'redact', page, rect: { ...rect }, style: DEFAULT_TEXT_STYLE });
  }

  /** A link over the selected text box, or a link area to move over what should open it. */
  addLink(url: string): TextBox {
    const selected = this.selected();
    if (selected && (!selected.kind || selected.kind === 'text')) {
      const caret = this.caret?.boxId === selected.id ? this.caret : null;
      const el = caret ? document.querySelector<HTMLElement>(`[data-box="${selected.id}"]`) : null;
      const part = caret && el ? selectedTextRect(el, caret.start, caret.end, selected.rect) : null;
      return this.addObject({
        kind: 'link',
        page: selected.page,
        rect: part ?? { ...selected.rect },
        style: DEFAULT_TEXT_STYLE,
        link: url,
      });
    }
    const { page, rect } = this.placeOnPage(160, 22);
    return this.addObject({ kind: 'link', page, rect, style: DEFAULT_TEXT_STYLE, link: url });
  }

  /** A ready-made stamp (approved, received and so on) as a picture on the page on screen. */
  async addStamp(kind: StampKind, label: string, lines: readonly string[]): Promise<TextBox> {
    const drawn = await drawStamp(
      { kind, label, lines, color: STAMP_COLORS[kind] },
      getComputedStyle(document.body).fontFamily
    );
    const src = URL.createObjectURL(new Blob([drawn.png as BlobPart], { type: 'image/png' }));
    const { page, rect } = this.placeOnPage(drawn.width, drawn.height);
    return this.addObject({
      kind: 'image',
      page,
      rect: { ...rect, width: drawn.width, height: drawn.height },
      style: DEFAULT_TEXT_STYLE,
      image: { src, opacity: 1 },
    });
  }

  /** Turns, mirrors or crops the selected picture; a quarter turn swaps its width and height. */
  adjustImage(change: Partial<ImageAdjust>): void {
    const box = this.selected();
    if (!box?.image) return;
    const before = box.image.rotate ?? 0;
    const image = { ...box.image, ...change };
    const swap = change.rotate !== undefined && (Math.abs(change.rotate - before) / 90) % 2 === 1;
    const turned = swap ? { ...box.rect, width: box.rect.height, height: box.rect.width } : box.rect;
    this.update(box.id, {
      image,
      rect: change.crop ? cropFrame(turned, box.image, image) : turned,
    });
  }

  /**
   * Superscript, subscript or small caps on the selected words (or the whole box without a
   * selection), as Word's buttons: the characters stay as they are, the look is kept on the run,
   * and the same button turns it off again.
   */
  transformSelection(to: CharTransform): void {
    const box = this.selected();
    if (!box || (box.kind && box.kind !== 'text')) return;
    const state = this.runState();
    if (to === CharTransform.SmallCaps) this.setStyle({ smallCaps: state?.smallCaps !== true });
    else if (to === CharTransform.Plain)
      this.setStyle({ script: ScriptPosition.Normal, smallCaps: false });
    else {
      const on = to === CharTransform.Superscript ? ScriptPosition.Super : ScriptPosition.Sub;
      this.setStyle({ script: state?.script === on ? ScriptPosition.Normal : on });
    }
  }

  /** Forgets every undo and redo step; the boxes stay as they are. */
  clearHistory(): void {
    this.past.set([]);
    this.future.set([]);
    this.lastTyping = null;
  }

  /** Picks up the selected box's style for the format painter, or puts the painter down. */
  togglePainter(): void {
    const box = this.selected();
    this.painterStyle.set(this.painterStyle() || !box ? null : box.style);
  }

  /** Gives the painter's style to a box (one click), then puts the painter down. */
  paintBox(id: string): boolean {
    const style = this.painterStyle();
    const box = this.boxes().find(b => b.id === id);
    if (!style || !box || (box.kind && box.kind !== 'text' && box.kind !== 'table')) return false;
    this.update(id, { style, runs: undefined });
    this.painterStyle.set(null);
    return true;
  }

  /** Draws a page as a picture at print quality, from the PDF as it is now. */
  async rasterPage(page: number, scale = 2.5): Promise<Uint8Array | null> {
    const doc = this.engine.shownDocument();
    if (!doc) return null;
    const pdfPage = await doc.getPage(page + 1);
    const viewport = pdfPage.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await pdfPage.render({ canvasContext: ctx, viewport, canvas } as Parameters<
      typeof pdfPage.render
    >[0]).promise;
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  }

  /** Rewrites pages as pictures of themselves, removing any text hidden on them for good. */
  async flattenPages(pages: readonly number[]): Promise<boolean> {
    if (!pages.length) return false;
    this.flattening.set(true);
    try {
      const items: { page: number; png: Uint8Array }[] = [];
      for (const page of [...new Set(pages)]) {
        const png = await this.rasterPage(page);
        if (png) items.push({ page, png });
      }
      if (!items.length) return false;
      const done = await this.context.editPages({ kind: 'flatten', items }, true);
      if (done) this.documentChanged();
      return done;
    } finally {
      this.flattening.set(false);
    }
  }

  /** Puts the caret back in the text box being typed in, where it was, once a toolbar action is done. */
  returnFocus(): void {
    const box = this.selected();
    if (box && (!box.kind || box.kind === 'text')) this.focusRequest.update(n => n + 1);
  }

  /** Notes where the caret is in the box being typed in, before a toolbar button takes the focus. */
  rememberCaret(): void {
    const box = this.selected();
    const el = document.activeElement as HTMLElement | null;
    const selection = getSelection();
    if (
      !box ||
      !el?.isContentEditable ||
      !selection?.rangeCount ||
      !el.contains(selection.anchorNode)
    ) {
      if (this.caret?.boxId !== box?.id) this.caret = null;
      return;
    }
    const range = selection.getRangeAt(0);
    const before = document.createRange();
    before.selectNodeContents(el);
    before.setEnd(range.startContainer, range.startOffset);
    const start = before.toString().length;
    this.caret = { boxId: box.id, start, end: start + range.toString().length };
  }

  private readonly lastCover = new Map<string, TextBox['cover']>();

  /** Turns the cover behind the selected box off, or back on with the colour it had last. */
  toggleCover(): void {
    const box = this.selected();
    if (!box) return;
    if (box.cover) {
      this.lastCover.set(box.id, box.cover);
      this.update(box.id, { cover: null });
    } else {
      this.update(box.id, { cover: this.lastCover.get(box.id) ?? null });
    }
  }

  setCoverColor(color: string): void {
    const box = this.selected();
    if (!box?.cover) return;
    const cover = { ...box.cover, color };
    this.lastCover.set(box.id, cover);
    this.update(box.id, { cover });
  }

  /** Types text into the selected box where the caret was (replacing a selection), or at its end. */
  insertText(text: string): boolean {
    const box = this.selected();
    if (!box || (box.kind && box.kind !== 'text' && !this.holdsShapeText(box))) return false;
    const caret = this.caret?.boxId === box.id ? this.caret : null;
    const start = Math.min(caret?.start ?? box.text.length, box.text.length);
    const end = Math.max(start, Math.min(caret?.end ?? start, box.text.length));
    this.update(box.id, {
      text: box.text.slice(0, start) + text + box.text.slice(end),
      runs: replaceRange(runsOf(box), start, end, text),
    });
    this.caret = { boxId: box.id, start: start + text.length, end: start + text.length };
    return true;
  }

  /** How the box's words get their font when written; null for boxes without words. */
  fontMatchOf(box: TextBox): FontMatch | null {
    return fontMatchFor(box, this.openedAs.get(box.id)?.style ?? null, this.fontCoverage.missing);
  }

  /** Switches the box to the embedded font that has the letters its current font lacks. */
  useCoveringFont(id: string): void {
    const box = this.boxes().find(b => b.id === id);
    const font = box && this.fontMatchOf(box)?.suggestion;
    if (box && font) this.update(id, { style: { ...box.style, font } });
  }

  /** Apply can only hide the original words of this box, not remove them from the file. */
  coversOriginal(box: TextBox): boolean {
    return coversOriginalText(box, this.features.realTextReplace);
  }

  /** Whether `contentHeight` points of the box's text stay on the page and clear of the boxes below. */
  overflowOf(box: TextBox, contentHeight: number): OverflowCheck {
    return checkOverflow(box, this.obstaclesFor(box.page), this.pageHeight(box.page), contentHeight);
  }

  /** What each overflow action would do to the box and the ones below it. */
  overflowPlan(box: TextBox, how: OverflowFix, contentHeight: number): OverflowPlan {
    const plans = {
      [OverflowFix.Grow]: growPlan,
      [OverflowFix.Shrink]: shrinkPlan,
      [OverflowFix.Push]: pushPlan,
    };
    return plans[how](box, this.obstaclesFor(box.page), this.pageHeight(box.page), contentHeight);
  }

  /**
   * Makes the box's text fit by growing the box, shrinking the font or pushing what is below it
   * down; a line of the page that is pushed opens as a box first, so the move is written on Apply.
   */
  fitOverflow(id: string, how: OverflowFix, contentHeight: number): boolean {
    const box = this.boxes().find(b => b.id === id);
    if (!box) return false;
    const plan = this.overflowPlan(box, how, contentHeight);
    if (!plan.fits) return false;
    this.record();
    const moves = this.openPushedLines(box.page, plan.moves);
    this.boxes.update(list =>
      list.map(b => {
        if (b.id === id) return { ...b, ...withPlan(b, plan) };
        const top = moves.get(b.id);
        return top === undefined ? b : { ...b, rect: { ...b.rect, y: top } };
      })
    );
    return true;
  }

  /** The edited boxes and the page's lines no box covers: what text growing downward must clear. */
  private obstaclesFor(page: number): OverflowObstacle[] {
    this.linesReady();
    const lines = this.readyLines.get(page) ?? [];
    return [...this.boxes(), ...lineObstacles(page, lines, this.boxes())];
  }

  /** The moves with each page line replaced by the box opened on it, left as it was before the move. */
  private openPushedLines(page: number, moves: ReadonlyMap<string, number>): Map<string, number> {
    const lines = this.readyLines.get(page) ?? [];
    const selected = this.selectedId();
    const opened = new Map<string, number>();
    for (const [id, top] of moves) {
      const index = lineIndexOf(id, page);
      if (index === null) opened.set(id, top);
      else if (lines[index]) opened.set(this.openLine(page, lines[index], undefined, false).id, top);
    }
    this.selectedId.set(selected);
    return opened;
  }

  private pageHeight(page: number): number {
    return this.engine.pageSize(page)?.height ?? 842;
  }

  /** Word's word count: the PDF's own text plus the new text boxes. */
  async stats(): Promise<DocumentStats> {
    const texts: string[] = [];
    for (let page = 0; page < this.engine.pagesCount(); page++) {
      texts.push(...(await this.pageLines(page)).map(line => line.text));
    }
    texts.push(
      ...this.boxes()
        .filter(box => box.original === null && (!box.kind || box.kind === 'text'))
        .map(box => box.text)
    );
    return documentStats(this.engine.pagesCount(), texts);
  }

  stopDictation(): void {
    this.recognition?.stop();
    this.recognition = null;
    this.listening.set(false);
    this.heard.set('');
  }

  /** Writes every box into the PDF through the screen, then leaves text editing. */
  async apply(): Promise<boolean> {
    this.dropStaleLineBoxes();
    const boxes = this.boxes().filter(box => this.changesPage(box));
    if (!boxes.length || this.applying()) return false;
    if (boxes.some(box => box.kind === 'redact') && this.redactionGate?.()) return false;
    this.applying.set(true);
    this.applyProgress.set(0);
    try {
      const app = getComputedStyle(document.body).fontFamily;
      const realText = this.features.realTextReplace;
      const vectorShapes = this.features.vectorShapes;
      const fonts = realText ? await this.textFonts(boxes) : new Map<TextFontFile, Uint8Array>();
      const items: PageOverlay[] = [];
      let prepared = 0;
      for (const box of boxes) {
        if (box.kind === 'redact') continue;
        const asVector = vectorShapes && box.kind === 'shape';
        const words = asVector ? await this.shapeWords(box, app) : null;
        const image: Awaited<ReturnType<PdfTextService['drawBox']>> = asVector
          ? (words?.image ?? null)
          : box.kind === 'chart'
            ? null
            : await this.drawBox(box, app);
        const font = fonts.get(fontFileFor(box.style)) ?? null;
        const standard = realText && !!standardFontFor(box.style, box.text);
        items.push({
          page: box.page,
          cover: box.cover ? { ...box.cover, color: hexToRgb(box.cover.color) } : null,
          image,
          vector: asVector && box.shape ? { style: box.shape, rect: box.rect } : null,
          link: box.kind === 'link' && box.link ? { rect: box.rect, url: box.link } : null,
          note:
            box.kind === 'note' && box.note
              ? {
                  rect: box.rect,
                  text: box.note.text,
                  color: hexToRgb(box.note.color),
                  resolved: box.note.resolved,
                }
              : null,
          erase: realText && box.replaces && !this.isDrawnLine(box) ? box.replaces : null,
          text:
            words && image && (font || standard)
              ? { ...overlayTextFor(words.box, image.rect, font, true), ...shapeTurn(box) }
              : isTextBox(box) && image && (font || standard)
                ? overlayTextFor(box, image.rect, font)
                : null,
          chart:
            box.kind === 'chart' && box.chart
              ? chartOverlay(box.chart, box.rect, fonts.get(fontFileFor(CHART_TEXT_STYLE)) ?? null)
              : null,
          cells:
            box.kind === 'table' && image?.cells && font
              ? tableCellOverlays(box, image.cells, image.rect, font)
              : null,
        });
        prepared++;
        this.applyProgress.set(Math.min(0.85, prepared / boxes.length));
        if (prepared % 4 === 0) await yieldToUi();
      }
      const redacted = boxes
        .filter(b => b.kind === 'redact')
        .map(b => ({ page: b.page, rect: b.rect }));
      const report: TextEraseReport = { notRemoved: 0 };
      if (items.length) {
        this.applyProgress.set(0.92);
        if (!(await this.context.editPages({ kind: 'overlay', items, report }, true))) return false;
        if (report.notRemoved) this.context.notify('PDF_EDITOR_TEXT_NOT_REMOVED');
        else if (boxes.some(box => this.coversOriginal(box)))
          this.context.notify('PDF_EDITOR_TEXT_COVERS_ORIGINAL');
      }
      if (
        redacted.length &&
        !(await this.context.editPages({ kind: 'redact', items: redacted }, true))
      )
        return false;
      // A drawn text that was rewritten is now the new text, at the box's place.
      for (const box of boxes) {
        const drawn = this.drawnLines.get(box.page);
        if (!drawn || !box.cover) continue;
        const index = drawn.findIndex(line => overlaps(box.cover!, line));
        if (index >= 0)
          drawn[index] = { ...drawn[index], text: box.text, x: box.rect.x, width: box.rect.width };
      }
      this.applyProgress.set(1);
      this.stop();
      this.documentChanged();
      return true;
    } finally {
      this.applying.set(false);
      this.applyProgress.set(null);
    }
  }

  /**
   * Whether applying the box changes the page. A line opened and left exactly as it was changes
   * nothing: writing it would only take the line out and draw it again in a substitute font.
   */
  private changesPage(box: TextBox): boolean {
    if (!boxChangesPage(box)) return false;
    const opened = this.openedAs.get(box.id);
    return !(
      opened &&
      box.original !== null &&
      box.text === box.original &&
      !box.runs?.length &&
      sameLook(box.style, opened.style) &&
      sameRect(box.rect, opened.rect)
    );
  }

  /** The font files the text boxes are written in; one that cannot be loaded leaves its boxes as pictures. */
  private async textFonts(boxes: readonly TextBox[]): Promise<Map<TextFontFile, Uint8Array>> {
    const files = new Set(
      boxes
        .filter(
          box =>
            (isTextBox(box) && box.text.trim()) ||
            box.kind === 'table' ||
            box.kind === 'chart' ||
            (this.holdsShapeText(box) && box.text.trim())
        )
        .filter(box => box.kind === 'table' || this.needsEmbeddedFont(box))
        .map(box => fontFileFor(box.style))
    );
    const fonts = new Map<TextFontFile, Uint8Array>();
    for (const file of files) {
      const bytes = await this.loadFont(file).catch(() => null);
      if (bytes?.length) fonts.set(file, bytes);
    }
    return fonts;
  }

  /** The box was opened on text this editor drew as a picture, which has no text to remove. */
  private isDrawnLine(box: TextBox): boolean {
    const area = box.replaces;
    return !!area && (this.drawnLines.get(box.page) ?? []).some(line => overlaps(area, line));
  }

  private needsEmbeddedFont(box: TextBox): boolean {
    return box.kind === 'chart' && box.chart
      ? chartNeedsFont(box.chart)
      : !standardFontFor(box.style, box.text);
  }

  /** A shape that can hold words, while shapes are saved as vectors (the words go on top as text). */
  holdsShapeText(box: TextBox): boolean {
    return box.kind === 'shape' && this.features.vectorShapes && shapeHoldsText(box.shape);
  }

  /** The words typed in a shape: a text box over the room inside it, centred in the shape. */
  private async shapeWords(
    box: TextBox,
    app: string
  ): Promise<{ box: TextBox; image: { rect: TextBox['rect']; png: Uint8Array } } | null> {
    if (!this.holdsShapeText(box) || !box.text.trim()) return null;
    const room = shapeTextRect(box.shape!, box.rect);
    const inner: TextBox = { ...box, kind: 'text', rect: room, shape: undefined };
    const drawn = await this.textPicture(inner, app);
    const rect = { ...room, y: room.y + (room.height - drawn.height) / 2, height: drawn.height };
    return { box: inner, image: { rect, png: drawn.png } };
  }

  private textPicture(box: TextBox, app: string): Promise<{ png: Uint8Array; height: number }> {
    return drawTextBox(box, app);
  }

  /** The picture a box is written into the PDF as, by what it holds. */
  private async drawBox(
    box: TextBox,
    app: string
  ): Promise<{ rect: TextBox['rect']; png: Uint8Array; cells?: TableCellText[] } | null> {
    switch (box.kind) {
      case 'image':
        return box.image
          ? {
              rect: box.rect,
              png: await drawImage(
                box.image.src,
                box.rect.width,
                box.rect.height,
                box.image.opacity,
                3,
                box.image
              ),
            }
          : null;
      case 'ink':
        return box.ink?.length
          ? { rect: box.rect, png: await drawInk(box.ink, box.rect.width, box.rect.height) }
          : null;
      case 'note':
        return null;
      case 'redact':
        return {
          rect: box.rect,
          png: await drawShape(
            {
              type: ShapeType.Rect,
              fill: '#000000',
              stroke: '#000000',
              strokeWidth: 0,
              dashed: false,
            },
            box.rect.width,
            box.rect.height
          ),
        };
      case 'link':
      case 'chart':
        return null;
      case 'shape':
        return box.shape
          ? { rect: box.rect, png: await drawShape(box.shape, box.rect.width, box.rect.height) }
          : null;
      case 'table': {
        if (!box.table) return null;
        const drawn = await drawTable(box.table, box.rect.width, box.style, app);
        return { rect: { ...box.rect, height: drawn.height }, png: drawn.png, cells: drawn.cells };
      }
      default: {
        if (!box.text.trim()) return null;
        const drawn = await drawTextBox(box, app);
        return { rect: { ...box.rect, height: drawn.height }, png: drawn.png };
      }
    }
  }

  /** Where a new object goes: the middle of the page on screen, kept on it. */
  private placeOnPage(width: number, height: number): { page: number; rect: TextBox['rect'] } {
    const page = this.engine.currentPage();
    const size = this.engine.pageSize(page) ?? { width: 595, height: 842 };
    const w = Math.min(width, size.width - 16);
    let x = Math.max(8, (size.width - width) / 2);
    let y = Math.max(8, (size.height - height) / 3);
    const covers = (b: TextBox): boolean => {
      const objectOver =
        (b.kind === 'image' || b.kind === 'note') &&
        x < b.rect.x + b.rect.width &&
        b.rect.x < x + w &&
        y < b.rect.y + b.rect.height &&
        b.rect.y < y + height;
      return objectOver || (Math.abs(b.rect.x - x) < 1 && Math.abs(b.rect.y - y) < 1);
    };
    const taken = (): boolean => this.boxes().some(b => b.page === page && covers(b));
    for (let i = 0; i < 20 && taken(); i++) {
      x = x + PLACE_STEP + w > size.width - 8 ? 8 : x + PLACE_STEP;
      y = y + PLACE_STEP + height > size.height - 8 ? 8 : y + PLACE_STEP;
    }
    return { page, rect: { x, y, width: w, height } };
  }

  /** Like `placeOnPage`, but on the first spot clear of the page's other objects (charts, tables, pictures, shapes, notes) when there is one. */
  private placeClearOfObjects(width: number, height: number): { page: number; rect: TextBox['rect'] } {
    const placed = this.placeOnPage(width, height);
    const size = this.engine.pageSize(placed.page) ?? { width: 595, height: 842 };
    const taken = this.boxes()
      .filter(b => b.page === placed.page && b.kind && b.kind !== 'text' && b.kind !== 'redact' && b.kind !== 'link')
      .map(b => b.rect);
    const spot = freeSpot(size, placed.rect.width, placed.rect.height, placed.rect, taken, CLEAR_STEP);
    return spot ? { page: placed.page, rect: { ...placed.rect, ...spot } } : placed;
  }

  /** An object `width` × `height` centred on a point of a page, kept on it. */
  private placeAround(
    at: { page: number; x: number; y: number },
    width: number,
    height: number
  ): { page: number; rect: TextBox['rect'] } {
    const size = this.engine.pageSize(at.page) ?? { width: 595, height: 842 };
    const w = Math.min(width, size.width);
    const h = Math.min(height, size.height);
    return {
      page: at.page,
      rect: {
        x: Math.max(0, Math.min(at.x - w / 2, size.width - w)),
        y: Math.max(0, Math.min(at.y - h / 2, size.height - h)),
        width: w,
        height: h,
      },
    };
  }

  /** A copy of an object (not a text box) a little below and after it, on the page, selected. */
  duplicate(id: string): TextBox | null {
    const box = this.boxes().find(b => b.id === id);
    if (!box?.kind || box.kind === 'text' || box.cover) return null;
    const size = this.engine.pageSize(box.page) ?? { width: 595, height: 842 };
    const x = Math.max(0, Math.min(box.rect.x + DUPLICATE_STEP, size.width - box.rect.width));
    const y = Math.max(0, Math.min(box.rect.y + DUPLICATE_STEP, size.height - box.rect.height));
    const copy: TextBox = { ...box, id: this.nextId(), rect: { ...box.rect, x, y } };
    this.record();
    this.boxes.update(list => [...list, copy]);
    this.selectedId.set(copy.id);
    return copy;
  }

  private addObject(
    box: Omit<TextBox, 'id' | 'text' | 'cover' | 'original'> & Partial<Pick<TextBox, 'text'>>
  ): TextBox {
    const full: TextBox = { text: '', cover: null, original: null, ...box, id: this.nextId() };
    this.start();
    this.record();
    this.boxes.update(list => [...list, full]);
    this.selectedId.set(full.id);
    return full;
  }

  /**
   * Places a picture (a data URL), at most 220 points on its longer side: centred on `at` (a
   * paste or a drop there), or on the page on screen.
   */
  addImage(
    src: string,
    natural: { width: number; height: number },
    at?: { page: number; x: number; y: number }
  ): TextBox {
    const size = fitImage(natural);
    const { page, rect } = at
      ? this.placeAround(at, size.width, size.height)
      : this.placeOnPage(size.width, size.height);
    return this.addObject({
      kind: 'image',
      page,
      rect,
      style: DEFAULT_TEXT_STYLE,
      image: { src, opacity: 1 },
    });
  }

  /** Places a shape of the gallery (`id` is a catalogue entry; unknown ids give a rectangle). */
  addShape(id: ShapeType | string): TextBox {
    const entry = shapeEntry(id) ?? shapeEntry(ShapeType.Rect)!;
    const shape = shapeStyleFor(entry, DEFAULT_SHAPE);
    const line = shape.type === ShapeType.Line || shape.type === ShapeType.Arrow;
    const { page, rect } = this.placeOnPage(line ? 180 : 140, line ? 24 : 90);
    return this.addObject({
      kind: 'shape',
      page,
      rect,
      style: { ...DEFAULT_TEXT_STYLE, align: TextAlign.Center },
      shape,
    });
  }

  /** A table of `rows` × `cols`, the width of the page's text area, in the last text style used. */
  addTable(rows: number, cols: number): TextBox {
    const style = {
      ...(this.lastStyle() ?? DEFAULT_TEXT_STYLE),
      size: 10,
      lineHeight: 1.2,
      align: TextAlign.Start,
    };
    const { page, rect } = this.placeOnPage(460, rows * 22);
    return this.addObject({ kind: 'table', page, rect, style, table: newTable(rows, cols) });
  }

  /** A chart of `data` (kept inside what a chart can show), placed like any object and selected. */
  addChart(data: ChartData): TextBox {
    const { page, rect } = this.placeClearOfObjects(
      CHART_DEFAULT_SIZE.width,
      CHART_DEFAULT_SIZE.height
    );
    return this.addObject({
      kind: 'chart',
      page,
      rect,
      style: CHART_TEXT_STYLE,
      chart: clampChart(data),
    });
  }

  /** Gives the chart a box already placed new data, as one step back. */
  setChart(id: string, data: ChartData): void {
    if (this.boxes().find(b => b.id === id)?.kind === 'chart') this.update(id, { chart: clampChart(data) });
  }

  /** Turns the selected shape into another of the gallery, keeping its colours and outline. */
  setShapeKind(id: string): void {
    const box = this.selected();
    const entry = shapeEntry(id);
    if (box?.shape && entry) this.update(box.id, { shape: shapeStyleFor(entry, box.shape) });
  }

  setShape(change: Partial<ShapeStyle>): void {
    const box = this.selected();
    if (box?.shape) this.update(box.id, { shape: { ...box.shape, ...change } });
  }

  setTable(change: (table: TableData) => TableData): void {
    const box = this.selected();
    if (box?.table) this.update(box.id, { table: change(box.table) });
  }

  /**
   * Tab (or Shift+Tab) in a table cell: the cell to go to. Tab in the last cell adds a row first,
   * as one step back. Shift+Tab in the first cell stays where it is (`null`).
   */
  moveInTable(id: string, row: number, col: number, backwards: boolean): { row: number; col: number } | null {
    const table = this.boxes().find(b => b.id === id)?.table;
    if (!table) return null;
    const next = nextCell(table, row, col, backwards);
    if (next) return next;
    if (backwards) return null;
    this.update(id, { table: addRow(table, table.rows.length - 1) });
    return { row: table.rows.length, col: 0 };
  }

  /**
   * Pastes tab separated or CSV text into a table from a cell on, one step back. Returns false for
   * plain text, which pastes into the cell as usual.
   */
  pasteInTable(id: string, row: number, col: number, clipboard: string): boolean {
    const table = this.boxes().find(b => b.id === id)?.table;
    const grid = table && parseGrid(clipboard);
    if (!table || !grid) return false;
    this.update(id, { table: pasteGrid(table, row, col, grid) });
    return true;
  }

  setImageOpacity(opacity: number): void {
    const box = this.selected();
    if (box?.image) this.update(box.id, { image: { ...box.image, opacity } });
  }

  /** Reads every page and lists the problems in its text. */
  async runCheck(): Promise<void> {
    const total = this.engine.pagesCount();
    if (!total || this.checking()) return;
    this.checkOpen.set(true);
    this.ignored.set(new Set());
    const pages: { page: number; lines: PageTextLine[] }[] = [];
    try {
      for (let page = 0; page < total; page++) {
        this.checking.set({ done: page, total });
        pages.push({ page, lines: await this.pageLines(page) });
        if (page % 10 === 9) await new Promise(resolve => setTimeout(resolve));
      }
      this.issues.set(checkLines(pages));
    } finally {
      this.checking.set(null);
    }
  }

  /** Corrects an issue's line in a box (with any other fixable problem on it) and shows it. */
  fix(issue: TextIssue): void {
    const sameLine = this.openIssues().filter(
      other => other.page === issue.page && other.line === issue.line
    );
    this.start();
    this.openLine(issue.page, issue.line, fixLine(issue.line.text, sameLine));
    this.ignored.update(
      set => new Set([...set, ...sameLine.filter(i => i.fixed !== null).map(i => i.id)])
    );
    this.engine.revealRect(issue.page, issue.line);
  }

  /** Opens an issue's line as it is, for the person to correct. */
  edit(issue: TextIssue): void {
    this.start();
    this.openLine(issue.page, issue.line);
    this.engine.revealRect(issue.page, issue.line);
  }

  /** Fixes every fixable issue of the list. */
  fixAll(issues: readonly TextIssue[]): void {
    for (const issue of issues) {
      if (issue.fixed !== null && !this.ignored().has(issue.id)) this.fix(issue);
    }
  }

  ignore(issue: TextIssue): void {
    this.ignored.update(set => new Set([...set, issue.id]));
  }

  private colorsAround(page: number, line: PageTextLine): { text: string; background: string } {
    const fallback = { text: '#1a1a1a', background: '#ffffff' };
    const canvas = this.engine.pageCanvas(page);
    const size = this.engine.pageSize(page);
    const pageBox = this.engine.pageElement(page)?.getBoundingClientRect();
    if (!canvas?.width || !size || !pageBox?.width) return fallback;
    try {
      // The drawn canvas may be offset or scaled inside the page (pdf.js output scale, detail
      // canvases), so the line is mapped through where the canvas actually sits on screen.
      const shown = canvas.getBoundingClientRect();
      if (!shown.width || !shown.height) return fallback;
      const toScreen = pageBox.width / size.width;
      const k = (canvas.width / shown.width) * toScreen;
      const offsetX = (shown.left - pageBox.left) / toScreen;
      const offsetY = (shown.top - pageBox.top) / toScreen;
      const x = Math.max(0, Math.floor((line.x - offsetX - 3) * k));
      const y = Math.max(0, Math.floor((line.y - offsetY - 3) * k));
      const w = Math.min(canvas.width - x, Math.ceil((line.width + 6) * k));
      const h = Math.min(canvas.height - y, Math.ceil((line.height + 6) * k));
      const pixels = canvas.getContext('2d')?.getImageData(x, y, w, h);
      if (!pixels) return fallback;
      const ring = Math.round(3 * k);
      return readable(
        sampleColors(pixels, { x: ring, y: ring, width: w - ring * 2, height: h - ring * 2 }),
        fallback.text
      );
    } catch {
      return fallback;
    }
  }

  private nextId(): string {
    this.counter += 1;
    return `text-${this.counter}`;
  }
}

/** The sampled colours, with the text colour replaced when it would not show on the background. */
function readable(
  colors: { text: string; background: string },
  fallback: string
): { text: string; background: string } {
  return contrast(colors.text, colors.background) < 2.5
    ? { ...colors, text: contrast(fallback, colors.background) >= 2.5 ? fallback : '#ffffff' }
    : colors;
}

function contrast(a: string, b: string): number {
  const luminance = (hex: string): number => {
    const { r, g, b: blue } = hexToRgb(hex);
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(blue);
  };
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** The box after a change, with its runs kept in step with its text and folded away when one look covers it. */
function withRuns(box: TextBox, change: Partial<Omit<TextBox, 'id' | 'page'>>): TextBox {
  const next: TextBox = { ...box, ...change };
  let runs: readonly TextRun[] | undefined;
  if ('runs' in change) runs = change.runs;
  else if (change.text !== undefined && change.text !== box.text && box.runs?.length) {
    const newText = change.text;
    if (newText.length === box.text.length) {
      // Same length (change case, same-length replace): every character keeps its own look.
      let pos = 0;
      runs = box.runs.map(run => ({ ...run, text: newText.slice(pos, (pos += run.text.length)) }));
    } else {
      const edit = diffText(box.text, newText);
      runs = replaceRange(box.runs, edit.start, edit.end, edit.inserted);
    }
  } else return next;
  const { runs: _dropped, ...plain } = next;
  if (!runs?.length) return plain;
  const settled = settleRuns(runs, next.style);
  return settled.runs
    ? { ...plain, style: settled.style, runs: settled.runs }
    : { ...plain, style: settled.style };
}
function replaceInBox(box: TextBox, edit: Extract<ReplaceEdit, { kind: 'box' }>): TextBox {
  if (box.kind && box.kind !== 'text') return box;
  let runs = runsOf(box);
  let text = box.text;
  for (const { start, end } of [...edit.ranges].sort((a, b) => b.start - a.start)) {
    runs = replaceRange(runs, start, end, edit.replacement);
    text = text.slice(0, start) + edit.replacement + text.slice(end);
  }
  return withRuns(box, { text, runs });
}

/** A replaced line given room to grow towards the page edge, then a smaller size if it still does not fit. */
function fitReplaced(box: TextBox, pageWidth: number): TextBox {
  if (box.text.includes('\n') || box.kind) return box;
  const { size } = box.style;
  const measured = measureLine(box.style, box.text);
  if (!measured) return box;
  const rect = widenedRect(box, measured, pageWidth);
  const fitted = fitSize(size, measured, rect.width - size * 0.5);
  return { ...box, rect, style: fitted === size ? box.style : { ...box.style, size: fitted } };
}

/** How long one line of `text` is in the box's look, in points; 0 when it cannot be measured. */
function measureLine(style: TextStyle, text: string): number {
  try {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return 0;
    ctx.font = cssFont(style, style.size, '');
    return ctx.measureText(text).width + text.length * style.letterSpacing;
  } catch {
    return 0;
  }
}

function sameLook(a: TextStyle, b: TextStyle): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof TextStyle>;
  return [...keys].every(key => a[key] === b[key]);
}

function sameRect(a: PdfRect, b: PdfRect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Counts as Word does: words are runs of letters or digits, Arabic and English alike. */
export function documentStats(pages: number, texts: readonly string[]): DocumentStats {
  let words = 0;
  let characters = 0;
  let charactersNoSpaces = 0;
  let lines = 0;
  for (const text of texts) {
    if (!text.trim()) continue;
    lines += text.split('\n').filter(line => line.trim()).length;
    words += text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).length;
    characters += [...text.replace(/\n/g, '')].length;
    charactersNoSpaces += [...text.replace(/\s/g, '')].length;
  }
  return { pages, words, characters, charactersNoSpaces, lines };
}

/**
 * A heard phrase added to a box's text the way the Word editor's dictation does it: spoken
 * punctuation ("نقطة", "فاصلة", "period", "comma"...) becomes the mark, "new line" / "سطر جديد"
 * and "new paragraph" / "فقرة جديدة" break the line, and words join with the right spacing.
 */
export function dictatedText(current: string, heard: string, lang: DictationLang): string {
  let text = current;
  for (const piece of spokenPieces(heard, lang)) {
    if ('command' in piece) text = text.replace(/[ \t]+$/, '') + '\n';
    else text += joinPhrase(text.slice(text.lastIndexOf('\n') + 1), piece.text, lang);
  }
  return text;
}

/** The turn of a shape's box, for the words written inside it; nothing for an upright shape. */
function shapeTurn(box: TextBox): Pick<OverlayText, 'turn'> {
  const degrees = box.shape?.rotation ?? 0;
  if (!degrees) return {};
  return {
    turn: { degrees, cx: box.rect.x + box.rect.width / 2, cy: box.rect.y + box.rect.height / 2 },
  };
}
