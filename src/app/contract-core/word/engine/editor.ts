import { t } from './i18n';
import { FindOptions, findInText, REGEX_BUDGET_MS, replacementFor } from './find-text';
import { DefsState } from './defs.types';
import { DocxDocument } from './document';
import { addInstance } from './list-defs';
import type { DocProps } from './core-props';
import { strongDirection } from './layout';
import { cellStyleContext } from './table-conditions';
import {
  Block,
  cloneBlocks,
  cloneBlocksShared,
  TableCopies,
  paragraphList,
  Crop,
  duplicateBlock,
  GroupItem,
  Inline,
  inlineLength,
  newId,
  newParagraph,
  ObjectInline,
  ShapeInfo,
  objectShapes,
  Paragraph,
  paragraphLength,
  ParagraphCopies,
  paragraphText,
  cachedParagraphText,
  restoreBodyFromSnapshot,
  Pos,
  Range,
  Selection,
  Table,
  TableRow,
  TextInline,
  walkParagraphs,
  walkTables,
  Wrap, setPPr, bumpRev } from './model';
import {
  DEFAULT_PLACEHOLDER_SYNTAX,
  FillData,
  fillBlocks,
  FillHost,
  hitsIn,
  outline,
  PlaceholderSyntax,
  placeholderText,
  TemplateOutline,
} from './placeholders';
import { freshShell } from './serializer';
import { freshTableCopy } from './table-clipboard';
import { cellBlock, pasteCells as overwriteCells } from './table-paste';
import { pasteCleanHtml, PasteMode } from './paste-html';
import { Signer } from './fields';
import { SignatureField } from './signature-fields';
import { Comment, newParaId } from './comments';
import { applyBlockOps, blockKey, blockKeyOf, BlockOp, ensureBlockKeys } from './collab';
import {
  PageGeometry,
  readPageGeometry,
  readSectionExtras,
  readSectionLayout,
  SectionExtras,
  SectionLayout,
  withPageGeometry,
  withSectionExtras,
  withSectionLayout,
  withSectionType,
} from './page-setup';
import {
  buildIndex,
  CaptionSpec,
  captionLabel,
  captionParagraph,
  captionText,
  fieldInlines,
  fieldResult,
  fieldSpans,
  figuresCode,
  indexCode,
  IndexEntry,
  IndexMark,
  IndexOptions,
  indexParagraphs,
  numberSeqFields,
  readXe,
  switchArg,
  usedLabels,
  xeCode,
} from './references';
import {
  AuthorityCategory,
  AuthorityEntry,
  AuthorityMark,
  authorityParagraphs,
  buildAuthorities,
  isToaCode,
  readTa,
  taCode,
  taShortCode,
  toaCategory,
  toaCode,
  usedAuthorityCategories,
} from './authorities';
import {
  DEFAULT_TOC,
  isFiguresCode,
  isTocCode,
  manualTocParagraphs,
  readTocOptions,
  tocCode,
  tocTitleParagraph,
  tocLeaderOf,
  TocLeader,
  TocOptions,
  tocShowsPages,
} from './toc';
import {
  bibliographyCode,
  bibliographyLang,
  bibliographyParagraphs,
  CitationStyle,
  citationCode,
  formatCitation,
  isBibliography,
  isPlaceholder,
  newSource,
  placeholderTag,
  readCitation,
  Source,
  SourceKind,
} from './bibliography';
import { ensureBuiltin } from './style-builtins';
import type { CombineGap } from './combine';
import type { FontworkLook } from './fontwork';
import type { NoteSettings } from './note-settings';
import { type CellBorderSpec, setCellBorders } from './cell-borders';
import { eachBlockRange } from './block-select';
import { addItem, itemBlocks, itemCount, newRepeatingSection, removeItem, repeatingItemOf } from './repeating-section';
import type { PageFill } from './page-fill';
import { sectionForReplace } from './document-replace';
import type { ReplacedPageSettings } from './document-replace.types';
import { liveText, textCounts, type TextCounts } from './doc-counts';
import { newPictureControlWrap, newTextControlWrap, plainEnter, stripPlainFormatting, withBlipSource } from './control-kinds';
import { type TableLookOptions, ensureTableStyle, setTableStyleId, settleTableLook, writeTableLook } from './table-styles';
import { type ThemeChange, themeNames } from './doc-theme';
import { filterByFormat, formatActive, formattedSpans } from './find-format';
import { type DrawPoint, type FreeformKind, freeformGeometry } from './freeform';
import {
  DEFAULT_TEXT_WATERMARK,
  pictureWatermarkInline,
  stripWatermarks,
  textWatermarkInline,
  watermarkSpec,
  watermarkText,
  type PictureWatermark,
  type TextWatermark,
  type WatermarkSpec,
} from './watermark';
import {
  ControlInfo,
  ControlKind,
  ControlOption,
  ControlProps,
  controlText,
  controlWrap,
  editable,
  newControlWrap,
  outsideLockedControl,
  readControl,
  UNCHECKED,
  withControlProps,
  withControlValue,
} from './content-controls';
import {
  canHoldText,
  drawingObject,
  GROUPABLE,
  anchoredToCharacter,
  anchoredToParagraph,
  moved,
  resized,
  ShapeLook,
  EMU,
  nextDrawingId,
  turned,
  withPictureLook,
  withRelativeHeight,
  withShapeLook,
  withShapeText,
  WrapKind,
} from './objects';
import { NO_XFORM, Rect, XForm } from './xform';
import {
  DateCalendar,
  DateLang,
  dateFieldCode,
  formatDate as formatFieldDate,
  readDateField,
  styleOfResult,
} from './date-formats';
import {
  DropCapSpec,
  dropCapSpec,
  foldDropCap,
  isDropCap,
  makeDropCap,
  NO_DROP_CAP,
  QuickTable,
  quickTable,
  Separator,
  SignatureLineSpec,
  signatureLineTable,
  tableToText,
  textToTable,
} from './insert-blocks';
import type { ChildChange, ObjectAccess } from './group-ops';
import {
  acceptParaChange,
  acceptRunChange,
  clearMark,
  isDeleted,
  listRevisions,
  rejectParaChange,
  rejectRunChange,
  Revision,
  revisionElement,
  revisionWrap,
  setMark,
  trackParaChange,
  trackRunChange,
  withoutRevision,
} from './revisions';
import { parseObjectRun, parseRunForInsert, reparseObject } from './parser';
import { RunStyle, TabStop } from './styles';
import { applyEffectPreset, EffectPreset } from './text-effects';
import {
  applyCharFormat,
  CharFormat,
  hiddenRunText,
  hideText,
  readCharFormat,
  revealHidden,
  vanishes,
} from './char-format';
import type { BorderSet } from './styles.types';
import {
  CellSlot,
  deleteColumn,
  deleteRow,
  gridOf,
  insertColumn,
  insertRow,
  isTableBidi,
  mergeCells,
  newTable,
  resizeColumn,
  setCellWidths,
  setGrid,
  rowSlots,
  setCellShade,
  setCellDirection,
  setRowHeight,
  setTableBidi,
  setTableBorders,
  setTableBorderSpec,
  setCellVAlign,
  tableBorderSpec,
  TableBorderSpec,
  splitCell,
  toggleHeaderRow,
  unmergeCell,
} from './table-ops';
import { rowsAreIndependent, sortRows, TableSortSpec } from './table-sort';
import { langAttributes, LanguageScope } from './language';
import { CaseMode, convertCase } from './change-case';
import { orderOf, SortKind } from './table-sort';
import { evaluateFormula, formatPicture, isFormulaError } from './formula';
import { isDisplayMath, ommlLinear, ommlToLatex } from './equation';
import { MASK, redactionRanges, RedactSpec } from './redact';
import {
  addressRange,
  AutoCorrectOptions,
  correctTyped,
  listMarker,
  NO_AUTOCORRECT,
} from './autocorrect';
import {
  distributeColumns,
  distributeRows,
  mergeTables,
  optimalColumns,
  setHeaderRows,
  setRowsBreak,
  setTableAlign,
  setTableIndent,
  splitTableAt,
  TableAlign,
  tableIndent,
  RowHeight,
  rowHeightOf,
  setRowHeights,
  setTableWidth,
  TableWidth,
  tableWidth,
  tableAlign,
  HeightRule,
  WidthMode,
} from './table-arrange';
import {
  attr,
  child,
  kids,
  make,
  numAttr,
  onOff,
  R_NS,
  W_NS,
  withProp,
  WP_NS,
  XML_NS,
} from './xml';
import { parseAmount, tafqeet, TafqeetLang } from './tafqeet';
import { AmountLink, amountOf, amountWrap, figureAt } from './amount-words';
import { ClauseRule, conditionOf, ruleWrap, validRule, withRule } from './conditions';
import { bilingualTable, bilingualWrap, isBilingual, pairParagraphs } from './bilingual';
import type { VariableSpec } from './variables';
import { StackMove, RemovedKind } from './editor.enum';
import { TableLang } from './insert-blocks.enum';
import { DropCapMode } from './insert-blocks.enum';
import { CaptionPosition } from './references.enum';
import { RevisionType } from './revisions.enum';
import { PlaceholderKind } from './placeholders.enum';
import { NoteKind, PartType } from './document.types.enum';
import { isChartRun } from './chart-ns';
import { formulaCode, previewFormula, tableFormulaEdits } from './table-formula';
import { wordDate } from './word-date';

export { StackMove, RemovedKind };

interface Snapshot {
  /** Paragraphs plus inlines cloned for this step, a measure of the memory it holds. */
  weight: number;
  signers: Signer[];
  notes: Map<string, Block[]>;
  comments: Comment[];
  body: Block[];
  parts: Map<string, Block[]>;
  story: string | null;
  sel: Selection;
  fields: SignatureField[];
  finalSectPr: Element | null;
  defs: DefsState;
  evenAndOdd: boolean;
  mirrorMargins: boolean;
  gutterAtTop: boolean;
  defaultTabPx: number;
  pageColor: string | null;
  pageFill: PageFill | null;
  autoHyphenation: boolean;
  hyphenation: { auto: boolean; zone: number; limit: number; caps: boolean };
  noteSettings: NoteSettings;
  sources: Source[];
  citationStyle: CitationStyle;
  title: string;
  props: DocProps;
  variables: VariableSpec[];
}

type RunEdit = (rPr: Element | null) => Element | null;

/** A paragraph's settings in Word's Paragraph dialog; lengths in twips, line in 240ths of a line. */
export interface ParagraphFormat {
  before: number;
  after: number;
  line: number;
  start: number;
  end: number;
  /** Positive: first-line indent; negative: hanging indent. */
  firstLine: number;
  keepNext: boolean;
  keepLines: boolean;
  pageBreakBefore: boolean;
  widowControl: boolean;
  /** A box around the paragraph in this hex colour (w:pBdr), or null. */
  border: string | null;
  /** The paragraph's background colour (w:shd fill), or null. */
  shading: string | null;
}

export interface ObjectRef {
  pid: number;
  index: number;
}

export interface CellRef {
  table: Table;
  rowIndex: number;
  grid: number;
  cell: CellSlot['cell'];
}

/** Pasted HTML larger than this is taken as plain text. */
const PASTE_HTML_LIMIT = 4_000_000;
/** Word's bookmark names: a letter, then letters, digits or underscores, 40 at most. */
const BOOKMARK_NAME = /^\p{L}[\p{L}\p{N}_]{0,39}$/u;
const WORD_CHAR = /[\p{L}\p{N}\p{M}_]/u;
const CLUSTER_WINDOW = 32;
/** Undo steps beyond this many cloned paragraphs and inlines in all are dropped, oldest first. */
const TOUCHED_KEPT = 256;
const HISTORY_BUDGET = 4_000_000;

const TOGGLE_STYLE_KEYS: Record<string, 'bold' | 'boldCs' | 'italic' | 'italicCs' | 'strike' | 'caps' | 'smallCaps'> = {
  b: 'bold',
  bCs: 'boldCs',
  i: 'italic',
  iCs: 'italicCs',
  strike: 'strike',
  caps: 'caps',
  smallCaps: 'smallCaps',
};

export function setRunFlag(rPr: Element | null, names: string[], on: boolean): Element | null {
  let out = rPr;
  for (const n of names) out = withProp(out, 'rPr', n, on ? make(n) : null);
  return out;
}

const rtlOn = new WeakMap<Element, Element>();
const rtlOff = new WeakMap<Element, Element | null>();
let rtlOnly: Element | null = null;

/** Direction of typed text lives in w:rtl; variants are shared so adjacent characters merge into one run. */
function withRtl(rPr: Element | null, rtl: boolean): Element | null {
  const has = onOff(child(rPr, 'rtl')) === true;
  if (has === rtl) return rPr;
  if (!rPr) return (rtlOnly ??= setRunFlag(null, ['rtl'], true));
  const cache = rtl ? rtlOn : rtlOff;
  if (cache.has(rPr)) return cache.get(rPr) as Element;
  const v = setRunFlag(rPr, ['rtl'], rtl);
  if (rtl) rtlOn.set(rPr, v!);
  else rtlOff.set(rPr, v);
  return v;
}

/**
 * Splits text into chunks of one direction; neutral characters stay with the chunk before them,
 * except the spaces that end a right-to-left chunk when left-to-right text follows: those belong
 * to the left-to-right chunk, or they would be drawn on the wrong side of the Arabic words.
 */
function directionChunks(text: string): { text: string; dir: 'rtl' | 'ltr' | null }[] {
  const out: { text: string; dir: 'rtl' | 'ltr' | null }[] = [];
  for (const ch of text) {
    const d = strongDirection(ch);
    const last = out[out.length - 1];
    if (last && (!d || !last.dir || last.dir === d)) {
      last.text += ch;
      last.dir ??= d;
    } else {
      let lead = '';
      if (last?.dir === 'rtl' && d === 'ltr') {
        const spaces = /\s+$/.exec(last.text)?.[0] ?? '';
        lead = spaces;
        last.text = last.text.slice(0, last.text.length - spaces.length);
      }
      out.push({ text: lead + ch, dir: d });
    }
  }
  return out;
}

export class Editor implements FillHost {
  sel: Selection;
  /** Story being edited: null for the body, otherwise a header, footer or other text container. */
  story: string | null = null;
  /** Formatting chosen at a collapsed caret, applied to the next typed text. */
  private pending: RunEdit[] = [];
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private lastGroup = '';
  private lastTime = 0;
  private order: Paragraph[] = [];
  private byId = new Map<number, Paragraph>();
  private place = new Map<number, { list: Block[]; index: number }>();
  private cells = new Map<number, CellRef>();
  private paraTable = new WeakMap<Paragraph, Table>();
  private tables = new Map<number, { table: Table; list: Block[] }>();
  /** The table each indexed cell's block list belongs to. */
  private cellOwner = new Map<Block[], Table>();
  /** Paragraph id to its position in `order`; built on demand and dropped whenever `order` changes. */
  private ranks: Map<number, number> | null = null;
  private rankScans: { order: Paragraph[]; n: number } = { order: [], n: 0 };
  private indexValid = false;
  private changeListener: (structural: boolean) => void = () => {};
  /** Bumped by every structural change notice, so readers of the block structure know to rebuild. */
  structureEpoch = 0;
  private touched = new Set<Paragraph>();
  private touchedOverflow = false;
  private readonly notify = (structural: boolean) => {
    if (structural) this.structureEpoch++;
    this.changeListener(structural);
  };
  get onChange(): (structural: boolean) => void {
    return this.notify;
  }
  set onChange(listener: (structural: boolean) => void) {
    this.changeListener = listener;
  }
  /** The paragraphs edited since the last call, or null when more were edited than are kept. */
  drainTouched(): Paragraph[] | null {
    const out = this.touchedOverflow ? null : [...this.touched];
    this.touched.clear();
    this.touchedOverflow = false;
    return out;
  }
  /** Called after the user deleted something, as the last step of the undo history. */
  onRemoved: (kind: RemovedKind, count: number) => void = () => {};
  keepScroll = false;
  author = 'User';
  /** Review roles that must track every edit set this; the document setting is left as it is. */
  forceTracking = false;
  /** Bumped by every recorded edit, undo and redo, so the app can tell unsaved changes. */
  changes = 0;
  /** Set while one command runs several edits that should be a single undo step. */
  private hold = false;

  private get tracking() {
    return this.forceTracking || this.doc.trackRevisions;
  }

  get isTracking() {
    return this.tracking;
  }

  constructor(readonly doc: DocxDocument) {
    const first = this.paragraphs()[0];
    this.sel = { anchor: { pid: first.id, off: 0 }, focus: { pid: first.id, off: 0 } };
  }

  // ---- lookup ----

  private shapeSeen: { story: string; epoch: number; body: Block[]; shape: ReturnType<DocxDocument['findShape']> } | null = null;

  /** The text box being edited, found once per structural change. */
  private storyShape(story: string) {
    const seen = this.shapeSeen;
    if (seen && seen.story === story && seen.epoch === this.structureEpoch && seen.body === this.doc.body)
      return seen.shape;
    const shape = this.doc.findShape(+story.slice(3));
    this.shapeSeen = { story, epoch: this.structureEpoch, body: this.doc.body, shape };
    return shape;
  }

  get blocks(): Block[] {
    if (this.story?.startsWith('tb:')) return this.storyShape(this.story)?.blocks ?? this.doc.body;
    return this.doc.storyBlocks(this.story);
  }

  /** Switches the edited story; the caret goes to the end of its first paragraph. */
  setStory(story: string | null, pos?: Pos) {
    this.story = story;
    this.indexValid = false;
    const list = this.paragraphs();
    const at = pos ?? { pid: list[0].id, off: paragraphLength(list[0]) };
    this.setSelection(at);
  }

  private reindex() {
    if (this.indexValid) return;
    this.order = paragraphList(this.blocks);
    this.ranks = null;
    this.byId = new Map();
    for (const p of this.order) this.byId.set(p.id, p);
    this.place = new Map();
    this.cells = new Map();
    this.paraTable = new WeakMap();
    this.tables = new Map();
    this.cellOwner = new Map();
    const visit = (list: Block[], ref: CellRef | null) => {
      list.forEach((b, index) => {
        if (b.type === 'p') {
          this.place.set(b.id, { list, index });
          if (ref) {
            this.cells.set(b.id, ref);
            this.paraTable.set(b, ref.table);
          }
        } else if (b.type === 'tbl') {
          this.tables.set(b.id, { table: b, list });
          b.rows.forEach((row, rowIndex) => {
            for (const s of rowSlots(row)) {
              this.cellOwner.set(s.cell.blocks, b);
              visit(s.cell.blocks, { table: b, rowIndex, grid: s.start, cell: s.cell });
            }
          });
        }
      });
    };
    visit(this.blocks, null);
    this.indexValid = true;
  }

  /**
   * The index entry of a paragraph. Split and merge patch the index without renumbering the
   * siblings that follow, so a stale `index` is found again here.
   */
  private placeOf(pid: number): { list: Block[]; index: number } | undefined {
    const at = this.place.get(pid);
    if (at && (at.list[at.index] as Block | undefined)?.id !== pid) {
      const p = this.byId.get(pid);
      at.index = p ? at.list.indexOf(p) : -1;
    }
    return at;
  }

  private bulk = 0;
  private bulkOrder: Paragraph[] | null = null;
  private rankHint = -1;

  /**
   * Runs a loop of paragraph splits that nothing reads in between: the paragraph order is copied
   * once and edited in place, not copied again for every split. It is a new array when the loop ends.
   */
  private splitting<T>(fn: () => T): T {
    this.bulk++;
    try {
      return fn();
    } finally {
      if (--this.bulk === 0) {
        this.bulkOrder = null;
        this.rankHint = -1;
      }
    }
  }

  /** Records `tail`, just spliced into its list right after `p`, without rebuilding the index. */
  private indexInserted(p: Paragraph, tail: Paragraph, list: Block[], index: number) {
    if (!this.indexValid) return;
    const hinted = this.bulk > 0 && this.order[this.rankHint] === p;
    const r = hinted ? this.rankHint : this.order.indexOf(p);
    if (r < 0) {
      this.indexValid = false;
      return;
    }
    if (this.bulk > 0) {
      if (this.bulkOrder !== this.order) this.order = this.bulkOrder = this.order.slice();
      this.order.splice(r + 1, 0, tail);
      this.rankHint = r + 1;
    } else {
      const order = this.order.slice();
      order.splice(r + 1, 0, tail);
      this.order = order;
    }
    this.ranks = null;
    this.byId.set(tail.id, tail);
    this.place.set(tail.id, { list, index });
    const cell = this.cells.get(p.id);
    if (cell) this.cells.set(tail.id, cell);
  }

  /** Forgets a paragraph just removed from its list, without rebuilding the index. */
  private indexRemoved(p: Paragraph) {
    if (!this.indexValid) return;
    const r = this.order.indexOf(p);
    if (r < 0) {
      this.indexValid = false;
      return;
    }
    const order = this.order.slice();
    order.splice(r, 1);
    this.order = order;
    this.ranks = null;
    this.byId.delete(p.id);
    this.place.delete(p.id);
    this.cells.delete(p.id);
  }

  paragraphs(): Paragraph[] {
    this.reindex();
    return this.order;
  }

  para(id: number): Paragraph {
    this.reindex();
    return this.byId.get(id)!;
  }

  private rank(pos: Pos): number {
    return this.rankOf(pos.pid);
  }

  /** Position of a paragraph in `paragraphs()`, -1 when it is not in the edited story. */
  private rankOf(pid: number): number {
    this.reindex();
    if (!this.ranks) {
      // A few lookups after a structural edit are cheaper as scans than as a new map.
      if (this.order !== this.rankScans.order) this.rankScans = { order: this.order, n: 0 };
      if (++this.rankScans.n <= 8) {
        const p = this.byId.get(pid);
        return p ? this.order.indexOf(p) : -1;
      }
      const ranks = new Map<number, number>();
      this.order.forEach((p, i) => ranks.set(p.id, i));
      this.ranks = ranks;
    }
    return this.ranks.get(pid) ?? -1;
  }

  /** The top-level block of `top` that holds paragraph `pid`, -1 when none does. */
  private topIndexOf(top: Block[], pid: number): number {
    this.reindex();
    if (top === this.blocks) {
      const at = this.placeOf(pid);
      if (!at) return -1;
      let list = at.list;
      let index = at.index;
      while (list !== top) {
        const table = this.cellOwner.get(list);
        const entry = table ? this.tables.get(table.id) : undefined;
        if (!table || !entry) return -1;
        list = entry.list;
        index = list.indexOf(table);
      }
      return index;
    }
    return top.findIndex(b => {
      if (b.type === 'p') return b.id === pid;
      if (b.type !== 'tbl') return false;
      for (const p of walkParagraphs([b])) if (p.id === pid) return true;
      return false;
    });
  }

  compare(a: Pos, b: Pos): number {
    if (a.pid === b.pid) return a.off - b.off;
    return this.rank(a) - this.rank(b);
  }

  ordered(): [Pos, Pos] {
    const { anchor, focus } = this.sel;
    return this.compare(anchor, focus) <= 0 ? [anchor, focus] : [focus, anchor];
  }

  get collapsed(): boolean {
    return this.sel.anchor.pid === this.sel.focus.pid && this.sel.anchor.off === this.sel.focus.off;
  }

  /** A block selection beside the single selection: one range per line, the first being `sel`; empty when there is none. */
  block: { from: Pos; to: Pos }[] = [];

  setSelection(anchor: Pos, focus: Pos = anchor) {
    if (!this.inTargets) this.targetRanges = null;
    this.block = [];
    this.sel = { anchor, focus };
    this.pending = [];
    this.lastGroup = '';
  }

  private targetRanges: Range[] | null = null;
  private inTargets = false;

  /** The ranges selected together, as Word selects all text with similar formatting; null for a single selection. */
  get targets(): readonly Range[] | null {
    return this.targetRanges;
  }

  /** Selects several ranges at once: the first is the selection, and formatting edits reach them all. */
  selectRanges(ranges: Range[]) {
    if (!ranges.length) return;
    this.setSelection(ranges[0].anchor, ranges[0].focus);
    this.targetRanges = ranges.length > 1 ? ranges : null;
    this.onChange(false);
  }

  /**
   * Runs an edit once on each selected range as one undo step and one change notice, so the layout
   * runs once however many ranges there are. False when there is a single selection, or the edit is
   * already running range by range.
   */
  acrossTargets(edit: () => void): boolean {
    const all = this.targetRanges;
    if (!all || this.inTargets) return false;
    const { anchor, focus } = this.sel;
    const listener = this.changeListener;
    let structural = false;
    this.inTargets = true;
    this.changeListener = s => (structural ||= s);
    try {
      this.group(() => {
        for (const r of all) {
          if (!this.byId.has(r.anchor.pid) || !this.byId.has(r.focus.pid)) continue;
          this.setSelection(r.anchor, r.focus);
          edit();
        }
      });
      if (this.byId.has(anchor.pid) && this.byId.has(focus.pid)) this.setSelection(anchor, focus);
    } finally {
      this.inTargets = false;
      this.changeListener = listener;
    }
    listener(structural);
    return true;
  }

  selectedText(): string {
    const [a, b] = this.ordered();
    const list = this.paragraphs();
    const from = this.rankOf(a.pid);
    const to = this.rankOf(b.pid);
    const parts: string[] = [];
    for (let i = from; i <= to; i++) {
      const t = paragraphText(list[i]);
      parts.push(t.slice(i === from ? a.off : 0, i === to ? b.off : t.length));
    }
    return parts.join('\n');
  }

  // ---- history ----

  private record(group: string) {
    const now = Date.now();
    if (this.story?.startsWith('part:')) this.doc.headers.get(this.story.slice(5))!.dirty = true;
    if (this.story?.startsWith('tb:')) this.storyShape(this.story)!.dirty = true;
    if (this.story && /^(fn|en):/.test(this.story)) this.doc.markNote(this.story);
    this.changes++;
    if (this.hold) return;
    if (group && group === this.lastGroup && now - this.lastTime < 1500) {
      this.lastTime = now;
      return;
    }
    this.undoStack.push(this.snapshot());
    let size = 0;
    for (const s of this.undoStack) size += s.weight;
    while (
      this.undoStack.length > 1 &&
      (this.undoStack.length > 200 || size > HISTORY_BUDGET)
    )
      size -= this.undoStack.shift()!.weight;
    this.redoStack = [];
    this.lastGroup = group;
    this.lastTime = now;
  }

  private paragraphCopies: ParagraphCopies = new WeakMap();
  private tableCopies: TableCopies = new WeakMap();
  /** Running weight estimate for undo stack budget; updated per touch instead of scanning the body. */
  private undoWeight = 0;
  private undoWeightReady = false;
  private paraUndoWeight = new WeakMap<Paragraph, number>();

  /** True when the caret sits in a table and the index already knows it (no reindex). */
  caretInTable(): boolean {
    return this.indexValid && this.cells.has(this.sel.focus.pid);
  }

  private snapshot(): Snapshot {
    return {
      weight: this.snapshotWeight(),
      body: cloneBlocksShared(this.doc.body, this.paragraphCopies, this.tableCopies),
      parts: new Map(
        [...this.doc.headers].map(([id, p]) => [
          id,
          cloneBlocksShared(p.blocks, this.paragraphCopies, this.tableCopies),
        ])
      ),
      story: this.story,
      sel: { anchor: { ...this.sel.anchor }, focus: { ...this.sel.focus } },
      fields: this.doc.signatureFields.map(f => ({ ...f })),
      signers: this.doc.signers.map(s => ({ ...s })),
      comments: this.doc.comments.map(c => ({ ...c })),
      finalSectPr: this.doc.finalSectPr,
      evenAndOdd: this.doc.evenAndOdd,
      mirrorMargins: this.doc.mirrorMargins,
      gutterAtTop: this.doc.gutterAtTop,
      defaultTabPx: this.doc.defaultTabPx,
      pageColor: this.doc.pageColor,
      pageFill: this.doc.pageFill,
      autoHyphenation: this.doc.hyphenation.auto,
      hyphenation: this.doc.hyphenation,
      noteSettings: this.doc.noteSettings,
      notes: new Map(
        [...this.doc.notes].map(([k, n]) => [
          k,
          cloneBlocksShared(n.blocks, this.paragraphCopies, this.tableCopies),
        ])
      ),
      defs: this.doc.defs,
      sources: this.doc.sources,
      citationStyle: this.doc.citationStyle,
      title: this.doc.title,
      props: this.doc.props,
      variables: this.doc.variables,
    };
  }

  /** The blocks of an undo step applied again, reusing live objects where the snapshot allows. */
  private bodyFrom(saved: Block[]): Block[] {
    return restoreBodyFromSnapshot(this.doc.body, saved);
  }

  private restore(s: Snapshot) {
    this.doc.body = this.bodyFrom(s.body);
    for (const [id, blocks] of s.parts) this.doc.headers.get(id)!.blocks = cloneBlocks(blocks);
    this.story = s.story;
    this.doc.signatureFields = s.fields;
    this.doc.signers = s.signers;
    this.doc.comments = s.comments;
    this.doc.finalSectPr = s.finalSectPr;
    if (this.doc.evenAndOdd !== s.evenAndOdd) this.doc.setEvenAndOdd(s.evenAndOdd);
    if (this.doc.mirrorMargins !== s.mirrorMargins) this.doc.setMirrorMargins(s.mirrorMargins);
    if (this.doc.gutterAtTop !== s.gutterAtTop) this.doc.setGutterAtTop(s.gutterAtTop);
    if (this.doc.defaultTabPx !== s.defaultTabPx) this.doc.setDefaultTab(s.defaultTabPx * 15);
    if (this.doc.pageColor !== s.pageColor || this.doc.pageFill !== s.pageFill) this.doc.setPageColor(s.pageColor, s.pageFill);
    if (
      this.doc.hyphenation.auto !== s.hyphenation.auto ||
      this.doc.hyphenation.zone !== s.hyphenation.zone ||
      this.doc.hyphenation.limit !== s.hyphenation.limit ||
      this.doc.hyphenation.caps !== s.hyphenation.caps
    )
      this.doc.setHyphenation(s.hyphenation);
    if (
      this.doc.noteSettings.foot.fmt !== s.noteSettings.foot.fmt ||
      this.doc.noteSettings.foot.start !== s.noteSettings.foot.start ||
      this.doc.noteSettings.foot.restart !== s.noteSettings.foot.restart ||
      this.doc.noteSettings.foot.pos !== s.noteSettings.foot.pos ||
      this.doc.noteSettings.end.fmt !== s.noteSettings.end.fmt ||
      this.doc.noteSettings.end.start !== s.noteSettings.end.start ||
      this.doc.noteSettings.end.restart !== s.noteSettings.end.restart ||
      this.doc.noteSettings.end.pos !== s.noteSettings.end.pos
    )
      this.doc.setNoteSettings(s.noteSettings);
    this.doc.restoreDefs(s.defs);
    this.doc.sources = s.sources;
    this.doc.citationStyle = s.citationStyle;
    if (this.doc.title !== s.title) this.doc.title = s.title;
    if (this.doc.props !== s.props) this.doc.props = s.props;
    if (this.doc.variables !== s.variables) this.doc.variables = s.variables;
    for (const [k, blocks] of s.notes) {
      const note = this.doc.notes.get(k);
      if (note) note.blocks = cloneBlocks(blocks);
    }
    this.sel = s.sel;
    this.invalidateUndoWeight();
    this.indexValid = false;
    this.keepSelectionInStory();
    this.pending = [];
    this.lastGroup = '';
    this.onChange(true);
  }

  /** A restored selection can name a paragraph the restored story no longer has; it falls back to the story's start. */
  private keepSelectionInStory() {
    this.reindex();
    const { anchor, focus } = this.sel;
    if (this.byId.has(anchor.pid) && this.byId.has(focus.pid)) return;
    const first = this.order[0];
    if (first) this.sel = { anchor: { pid: first.id, off: 0 }, focus: { pid: first.id, off: 0 } };
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }

  undo() {
    const s = this.undoStack.pop();
    if (!s) return;
    this.changes++;
    this.redoStack.push(this.snapshot());
    this.restore(s);
  }

  redo() {
    const s = this.redoStack.pop();
    if (!s) return;
    this.changes++;
    this.undoStack.push(this.snapshot());
    this.restore(s);
  }

  /** Records a signature field edit so undo covers it too. */
  recordFields(group: string) {
    this.record(group);
  }

  recordChange() {
    this.record('');
  }

  /** Runs several edits, style and list definition changes included, as one undo step. */
  group(fn: () => void) {
    this.record('');
    const outer = this.hold;
    this.hold = true;
    try {
      fn();
    } finally {
      this.hold = outer;
    }
    this.onChange(true);
  }

  // ---- co-editing ----

  /** Gives every body paragraph a unique key (w14:paraId); see collab.ts. */
  ensureBlockKeys(): boolean {
    return ensureBlockKeys(this.doc.body);
  }

  /**
   * Applies someone else's changes to the body. The caret stays in its block, or moves to the start
   * of the block now in its place. Undo history is dropped: restoring an older body would undo the
   * other person's work as well.
   */
  applyRemote(ops: BlockOp[]): boolean {
    const caret = this.story === null ? this.sel.focus : null;
    const key = caret ? blockKeyOf(this.doc.body, caret.pid) : null;
    const index = key ? this.doc.body.findIndex(b => blockKey(b) === key) : -1;
    if (!applyBlockOps(this.doc.body, ops)) return false;
    this.indexValid = false;
    this.resetHistory();
    this.changes++;
    if (caret) this.reindex();
    if (caret && !this.byId.has(caret.pid)) {
      const block =
        (key && this.doc.body.find(b => blockKey(b) === key)) ||
        this.doc.body.slice(Math.max(0, index)).find(b => b.type !== 'raw');
      const target = (block && walkParagraphs([block]).next().value) || this.paragraphs()[0];
      this.setSelection({
        pid: target.id,
        off: block && blockKey(block) === key ? Math.min(caret.off, paragraphLength(target)) : 0,
      });
    }
    this.onChange(true);
    return true;
  }

  /** Forgets undo and redo, after someone else's changes made the recorded bodies stale. */
  resetHistory() {
    this.undoStack = [];
    this.redoStack = [];
    this.lastGroup = '';
  }

  /** Puts new top-level body blocks in place (the same blocks reordered, for one) as one undo step. */
  replaceBody(blocks: Block[]) {
    if (this.story) this.setStory(null);
    this.record('');
    this.doc.body = blocks;
    for (const p of walkParagraphs(blocks)) this.touch(p);
    this.afterStructure();
  }

  /**
   * Lets a command edit the body's blocks in place as one undo step. `change` must call `touch` on
   * every paragraph it alters, and on a paragraph of every table or block list it alters.
   */
  editBody(change: (touch: (p: Paragraph) => void) => void) {
    if (this.story) this.setStory(null);
    this.reindex();
    this.record('');
    change(p => this.touch(p));
    for (const pos of [this.sel.anchor, this.sel.focus]) {
      const p = this.byId.get(pos.pid);
      if (p) pos.off = Math.min(pos.off, paragraphLength(p));
    }
    this.afterStructure();
  }

  /** Puts another document's body and page settings in place of this one's, as one undo step. */
  replaceDocument(blocks: Block[], page: ReplacedPageSettings) {
    if (this.story) this.setStory(null);
    this.record('');
    this.doc.body = blocks;
    this.doc.finalSectPr = sectionForReplace(page.finalSectPr, this.doc.finalSectPr);
    if (this.doc.mirrorMargins !== page.mirrorMargins) this.doc.setMirrorMargins(page.mirrorMargins);
    if (this.doc.gutterAtTop !== page.gutterAtTop) this.doc.setGutterAtTop(page.gutterAtTop);
    if (this.doc.pageColor !== page.pageColor || this.doc.pageFill !== page.pageFill)
      this.doc.setPageColor(page.pageColor, page.pageFill);
    for (const p of walkParagraphs(blocks)) this.touch(p);
    this.afterStructure();
  }

  currentParaBidi(): boolean {
    return !!this.doc.styles.para(this.currentPara().pPr).bidi;
  }

  // ---- inline primitives ----

  private invalidateUndoWeight() {
    this.undoWeightReady = false;
    this.paraUndoWeight = new WeakMap();
  }

  private paragraphUndoWeight(p: Paragraph): number {
    return 1 + p.inlines.length;
  }

  private addWalkWeight(blocks: Block[], weight: { n: number }) {
    for (const p of walkParagraphs(blocks)) {
      const w = this.paragraphUndoWeight(p);
      weight.n += w;
      this.paraUndoWeight.set(p, w);
    }
    for (const t of walkTables(blocks)) {
      for (const r of t.rows) weight.n += r.cells.length;
    }
  }

  private snapshotWeight(): number {
    if (this.undoWeightReady) return this.undoWeight;
    const weight = { n: 0 };
    this.addWalkWeight(this.doc.body, weight);
    for (const p of this.doc.headers.values()) this.addWalkWeight(p.blocks, weight);
    for (const n of this.doc.notes.values()) this.addWalkWeight(n.blocks, weight);
    this.undoWeight = weight.n;
    this.undoWeightReady = true;
    return this.undoWeight;
  }

  private touch(p: Paragraph) {
    if (this.undoWeightReady) {
      const was = this.paraUndoWeight.get(p);
      const now = this.paragraphUndoWeight(p);
      if (was !== undefined) this.undoWeight += now - was;
      else this.invalidateUndoWeight();
      if (this.undoWeightReady) this.paraUndoWeight.set(p, now);
    }
    bumpRev(p);
    const table = this.paraTable.get(p);
    if (table) table.gen = (table.gen ?? 0) + 1;
    if (this.touchedOverflow) return;
    this.touched.add(p);
    if (this.touched.size > TOUCHED_KEPT) {
      this.touched.clear();
      this.touchedOverflow = true;
    }
  }

  /** Makes an inline boundary at `off`; returns the index of the first inline at or after it. */
  private boundary(p: Paragraph, off: number): number {
    let pos = 0;
    for (let i = 0; i < p.inlines.length; i++) {
      const inl = p.inlines[i];
      const len = inlineLength(inl);
      if (off === pos) return i;
      if (off < pos + len && inl.kind === 'text') {
        const right: TextInline = { ...inl, text: inl.text.slice(off - pos) };
        inl.text = inl.text.slice(0, off - pos);
        p.inlines.splice(i + 1, 0, right);
        return i + 1;
      }
      pos += len;
    }
    return p.inlines.length;
  }

  private normalize(p: Paragraph) {
    const out: Inline[] = [];
    for (const inl of p.inlines) {
      const last = out[out.length - 1];
      if (inl.kind === 'text') {
        if (!inl.text) continue;
        if (last?.kind === 'text' && sameProps(last.rPr, inl.rPr) && last.wrap === inl.wrap) {
          last.text += inl.text;
          continue;
        }
      }
      out.push(inl);
    }
    p.inlines = out;
  }

  private inlineAt(p: Paragraph, off: number): Inline | null {
    let pos = 0;
    for (const inl of p.inlines) {
      const len = inlineLength(inl);
      if (!len) continue;
      if (off === 0 || off <= pos + len) return inl;
      pos += len;
    }
    return null;
  }

  /** The run properties new text takes at a position, and the wrapper it joins. */
  private typingAttrs(p: Paragraph, off: number): { rPr: Element | null; wrap: Inline['wrap'] } {
    const near = this.inlineAt(p, off);
    if (near) return { rPr: near.rPr, wrap: off > 0 ? outsideLockedControl(near.wrap) : null };
    return { rPr: child(p.pPr, 'rPr'), wrap: null };
  }

  private insertInto(
    p: Paragraph,
    off: number,
    text: string,
    rPr: Element | null,
    wrap: Inline['wrap']
  ) {
    if (!text) return;
    let i = this.boundary(p, off);
    // Text typed right after a field goes after its end marker, not into the cached result;
    // text typed where an editable range starts goes inside it, as in Word.
    while (isFieldEnd(p.inlines[i]) || isPermStart(p.inlines[i]) || isEmptyAmountLink(p, i)) i++;
    p.inlines.splice(i, 0, { kind: 'text', text, rPr, wrap });
    this.mergeAround(p, i);
    this.touch(p);
  }

  /** normalize() for a paragraph that changed only at inline `i`: joins it with like neighbours. */
  private mergeAround(p: Paragraph, i: number) {
    const list = p.inlines;
    const joins = (a: Inline | undefined, b: Inline | undefined) =>
      a?.kind === 'text' && b?.kind === 'text' && sameProps(a.rPr, b.rPr) && a.wrap === b.wrap;
    let at = i;
    if (joins(list[at - 1], list[at])) {
      (list[at - 1] as TextInline).text += (list[at] as TextInline).text;
      list.splice(at, 1);
      at--;
    }
    if (joins(list[at], list[at + 1])) {
      (list[at] as TextInline).text += (list[at + 1] as TextInline).text;
      list.splice(at + 1, 1);
    }
    p.inlines = list.slice();
  }

  /** Removes [from, to) of a paragraph; invisible preserved markers such as bookmarks stay. */
  private removeRange(p: Paragraph, from: number, to: number) {
    if (from >= to) return;
    const i = this.boundary(p, from);
    const j = this.boundary(p, to);
    p.inlines.splice(i, j - i, ...p.inlines.slice(i, j).filter(x => !inlineLength(x)));
    this.normalize(p);
    this.touch(p);
  }

  // ---- text editing ----

  insertText(text: string, group = 'typing', overwrite = false) {
    const clean = text
      .replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    if (!clean) return;
    if (clean.includes('\n') && this.plainEnterAt() === 'none') {
      this.insertText(clean.replace(/\n+/g, ' '), group, overwrite);
      return;
    }
    this.record(this.collapsed ? group : '');
    if (!this.collapsed) this.deleteSelectionRaw();
    else if (overwrite && !this.tracking) this.eraseAhead(clean.length);
    this.lastGroup = group;
    const lines = clean.split('\n');
    this.splitting(() =>
      lines.forEach((line, i) => {
        if (i) this.splitAtCaret();
        this.insertLine(line);
      })
    );
    this.onChange(lines.length > 1);
  }

  /** Overtype: removes up to `count` characters after the caret, within its paragraph, for the typed text to replace. */
  private eraseAhead(count: number) {
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const len = paragraphLength(p);
    let to = pos.off;
    for (let i = 0; i < count && to < len; i++) to = this.clusterAfter(p, to);
    if (to > pos.off) this.erase(p, pos.off, to);
  }

  private insertLine(line: string) {
    const parts = line.split('\t');
    parts.forEach((part, i) => {
      const pos = this.sel.focus;
      const p = this.para(pos.pid);
      if (i) {
        const at = this.typingAttrs(p, pos.off);
        const idx = this.boundary(p, pos.off);
        p.inlines.splice(idx, 0, { kind: 'tab', rPr: at.rPr, wrap: at.wrap });
        this.touch(p);
        this.moveCaret({ pid: p.id, off: pos.off + 1 });
      }
      this.insertPlain(part);
    });
  }

  private insertPlain(text: string) {
    if (!text) return;
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const at = this.typingAttrs(p, pos.off);
    let rPr = at.rPr;
    for (const edit of this.pending) rPr = edit(rPr);
    let off = pos.off;
    const wrap = this.insertionWrap(at.wrap);
    for (const chunk of directionChunks(text)) {
      const dir = chunk.dir;
      const props = dir ? withRtl(rPr, dir === 'rtl') : rPr;
      this.insertInto(p, off, chunk.text, props, wrap);
      off += chunk.text.length;
    }
    this.pending = [];
    this.moveCaret({ pid: p.id, off });
  }

  /** New text under tracking joins the author's open insertion, or starts one. */
  private insertionWrap(near: Inline['wrap']): Inline['wrap'] {
    const rev = revisionWrap(near);
    if (!this.tracking) return rev ? withoutRevision(near) : near;
    if (rev?.el.localName === 'ins' && attr(rev.el, 'author') === this.author) return near;
    return { el: revisionElement('ins', this.author), parent: withoutRevision(near) };
  }

  /** Marks text as deleted instead of removing it; the author's own insertions really go. */
  private trackDelete(p: Paragraph, from: number, to: number) {
    if (from >= to) return;
    const i = this.boundary(p, from);
    const j = this.boundary(p, to);
    const made = new Map<Inline['wrap'], Inline['wrap']>();
    const before = p.inlines[i - 1];
    const after = p.inlines[j];
    for (const n of [before, after]) {
      const r = n && revisionWrap(n.wrap);
      if (r?.el.localName === 'del' && attr(r.el, 'author') === this.author) made.set(r.parent, r);
    }
    const kept: Inline[] = [];
    for (const inl of p.inlines.slice(i, j)) {
      const rev = revisionWrap(inl.wrap);
      if (
        inlineLength(inl) &&
        rev?.el.localName === 'ins' &&
        attr(rev.el, 'author') === this.author
      )
        continue;
      if (inlineLength(inl) && !isDeleted(inl.wrap)) {
        let del = made.get(inl.wrap);
        if (!del)
          made.set(inl.wrap, (del = { el: revisionElement('del', this.author), parent: inl.wrap }));
        inl.wrap = del;
      }
      kept.push(inl);
    }
    p.inlines.splice(i, j - i, ...kept);
    this.normalize(p);
    this.touch(p);
  }

  private erase(p: Paragraph, from: number, to: number) {
    if (this.tracking) this.trackDelete(p, from, to);
    else this.removeRange(p, from, to);
  }

  private moveCaret(pos: Pos) {
    if (!this.inTargets) this.targetRanges = null;
    this.block = [];
    this.sel = { anchor: pos, focus: pos };
  }

  /** Composition replaces its own interim text; the whole composition is one undo step. */
  replaceComposition(start: Pos, length: number, text: string) {
    this.record('typing');
    const p = this.para(start.pid);
    this.removeRange(p, start.off, start.off + length);
    this.moveCaret(start);
    this.insertPlain(text);
    this.lastGroup = 'typing';
    this.onChange(false);
  }

  private deleteSelectionRaw() {
    const [a, b] = this.ordered();
    this.moveCaret(a);
    if (a.pid === b.pid) {
      const p = this.para(a.pid);
      const before = paragraphLength(p);
      this.erase(p, a.off, b.off);
      if (this.tracking)
        this.moveCaret({ pid: p.id, off: a.off + b.off - a.off - (before - paragraphLength(p)) });
      return;
    }
    const first = this.para(a.pid);
    const last = this.para(b.pid);
    const pa = this.placeOf(first.id)!;
    const pb = this.placeOf(last.id)!;
    if (this.tracking) {
      const list = this.paragraphs();
      const from = this.rankOf(first.id);
      const to = this.rankOf(last.id);
      for (let i = from; i <= to; i++) {
        const p = list[i];
        this.trackDelete(p, i === from ? a.off : 0, i === to ? b.off : paragraphLength(p));
        if (i < to) {
          setPPr(p, setMark(p.pPr, 'del', this.author));
          this.touch(p);
        }
      }
      this.moveCaret(b);
      return;
    }
    if (pa.list === pb.list) {
      this.removeRange(first, a.off, paragraphLength(first));
      this.removeRange(last, 0, b.off);
      this.appendParagraph(first, last, true);
      pa.list.splice(pa.index + 1, pb.index - pa.index);
      this.indexValid = false;
    } else {
      // The selection crosses table cells: clear the text and keep the structure.
      const list = this.paragraphs();
      const from = this.rankOf(first.id);
      const to = this.rankOf(last.id);
      for (let i = from; i <= to; i++) {
        const p = list[i];
        this.removeRange(p, i === from ? a.off : 0, i === to ? b.off : paragraphLength(p));
      }
    }
  }

  /**
   * Moves the content of `next` to the end of `p`. A section break on `next` must survive. With
   * `joining`, a section break on `p` is removed, so the text takes the section that follows it.
   */
  private appendParagraph(p: Paragraph, next: Paragraph, joining = false) {
    p.inlines.push(...next.inlines);
    const sect = child(next.pPr, 'sectPr');
    if (joining && child(p.pPr, 'sectPr'))
      setPPr(p, withProp(p.pPr, 'pPr', 'sectPr', sect ? (sect.cloneNode(true) as Element) : null));
    else if (sect && !child(p.pPr, 'sectPr'))
      setPPr(p, withProp(p.pPr, 'pPr', 'sectPr', sect.cloneNode(true) as Element));
    this.normalize(p);
    this.touch(p);
  }

  deleteSelection() {
    if (this.collapsed) return;
    this.record('');
    this.deleteSelectionRaw();
    this.onChange(true);
  }

  backspace(wordwise = false) {
    if (!this.collapsed) return this.deleteSelection();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    if (pos.off > 0) {
      const from = wordwise ? this.wordBoundary(p, pos.off, -1) : this.clusterBefore(p, pos.off);
      this.record('delete');
      this.erase(p, from, pos.off);
      this.moveCaret({ pid: p.id, off: from });
      this.onChange(false);
      return;
    }
    if (this.listLevel(p)) {
      this.record('');
      this.leaveList(p);
      this.onChange(true);
      return;
    }
    this.reindex();
    const at = this.placeOf(p.id)!;
    const prev = at.list[at.index - 1];
    if (prev?.type !== 'p') return;
    this.record('');
    const off = paragraphLength(prev);
    if (this.tracking) {
      setPPr(prev, setMark(prev.pPr, 'del', this.author));
      this.touch(prev);
      this.moveCaret({ pid: prev.id, off });
      this.onChange(true);
      return;
    }
    this.appendParagraph(prev, p, true);
    at.list.splice(at.index, 1);
    this.indexRemoved(p);
    this.moveCaret({ pid: prev.id, off });
    this.onChange(true);
  }

  del(wordwise = false) {
    if (!this.collapsed) return this.deleteSelection();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const len = paragraphLength(p);
    if (pos.off < len) {
      const to = wordwise ? this.wordBoundary(p, pos.off, 1) : this.clusterAfter(p, pos.off);
      this.record('delete-forward');
      this.erase(p, pos.off, to);
      if (this.tracking) this.moveCaret({ pid: p.id, off: to - (len - paragraphLength(p)) });
      this.onChange(false);
      return;
    }
    this.reindex();
    const at = this.placeOf(p.id)!;
    const next = at.list[at.index + 1];
    if (next?.type !== 'p') return;
    this.record('');
    if (this.tracking) {
      setPPr(p, setMark(p.pPr, 'del', this.author));
      this.touch(p);
      this.moveCaret({ pid: next.id, off: 0 });
      this.onChange(true);
      return;
    }
    this.appendParagraph(p, next, true);
    at.list.splice(at.index + 1, 1);
    this.indexRemoved(next);
    this.onChange(true);
  }

  private clusterBefore(p: Paragraph, off: number): number {
    let i = off - 1;
    if (i > 0 && /[\uDC00-\uDFFF]/.test(textSlice(p, i, i + 1))) i--;
    return i;
  }

  private clusterAfter(p: Paragraph, off: number): number {
    const near = textSlice(p, off + 1, off + 1 + CLUSTER_WINDOW);
    if (near.length < CLUSTER_WINDOW) {
      let k = 0;
      if (k < near.length && /[\uDC00-\uDFFF]/.test(near[k])) k++;
      while (k < near.length && /\p{M}/u.test(near[k])) k++;
      return off + 1 + k;
    }
    const t = paragraphText(p);
    let i = off + 1;
    if (i < t.length && /[\uDC00-\uDFFF]/.test(t[i])) i++;
    while (i < t.length && /\p{M}/u.test(t[i])) i++;
    return i;
  }

  wordBoundary(p: Paragraph, off: number, dir: 1 | -1): number {
    const t = paragraphText(p);
    let i = off;
    if (dir > 0) {
      while (i < t.length && !WORD_CHAR.test(t[i])) i++;
      while (i < t.length && WORD_CHAR.test(t[i])) i++;
    } else {
      while (i > 0 && !WORD_CHAR.test(t[i - 1])) i--;
      while (i > 0 && WORD_CHAR.test(t[i - 1])) i--;
    }
    return i;
  }

  wordRange(p: Paragraph, off: number): [number, number] {
    const t = paragraphText(p);
    let a = off;
    let b = off;
    while (a > 0 && WORD_CHAR.test(t[a - 1])) a--;
    while (b < t.length && WORD_CHAR.test(t[b])) b++;
    return [a, b];
  }

  private splitAtCaret() {
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    this.reindex();
    const at = this.placeOf(p.id)!;
    const idx = this.boundary(p, pos.off);
    const tailInlines = p.inlines.splice(idx);
    const styles = this.doc.styles;
    let tailPr = p.pPr;
    if (pageBreakDirect(tailPr)) tailPr = withProp(tailPr, 'pPr', 'pageBreakBefore', null);
    if (!tailInlines.some(inlineLength)) {
      const def = styles.styles.get(styles.paragraphStyleId(p.pPr) ?? '');
      if (def?.next && def.next !== def.id) {
        tailPr = withProp(tailPr, 'pPr', 'pStyle', make('pStyle', { val: def.next }));
      }
    }
    const tail = newParagraph(tailPr, freshShell(p.shell));
    tail.wrap = p.wrap;
    tail.inlines = tailInlines;
    if (child(p.pPr, 'sectPr')) setPPr(p, withProp(p.pPr, 'pPr', 'sectPr', null));
    if (this.tracking) setPPr(p, setMark(p.pPr, 'ins', this.author));
    this.touch(p);
    at.list.splice(at.index + 1, 0, tail);
    this.indexInserted(p, tail, at.list, at.index + 1);
    this.moveCaret({ pid: tail.id, off: 0 });
  }

  /** Enter in a plain text control: nothing in a single-line one, a line break in a multi-line one; null elsewhere. */
  private plainEnterAt(): 'none' | 'break' | null {
    const pos = this.sel.focus;
    return plainEnter(this.typingAttrs(this.para(pos.pid), pos.off).wrap);
  }

  enter() {
    const plain = this.plainEnterAt();
    if (plain === 'none') return;
    if (plain === 'break') return this.lineBreak();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const level = this.collapsed && !paragraphLength(p) ? this.listLevel(p) : null;
    if (level) {
      // An empty item ends its list, as in Word: a nested one first steps out a level.
      if (level.ilvl > 0 && child(p.pPr, 'numPr')) return void this.indentList(-1);
      this.record('');
      this.leaveList(p);
      this.onChange(true);
      return;
    }
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    this.splitAtCaret();
    this.onChange(true);
  }

  /** The list level a paragraph is numbered at, by direct formatting or through its style; null outside a list. */
  private listLevel(p: Paragraph): { ilvl: number } | null {
    const a = this.doc.styles.para(p.pPr);
    return a.numId && a.numId !== '0' ? { ilvl: a.ilvl ?? 0 } : null;
  }

  /** Takes a paragraph out of its list: numbering it has directly goes, numbering from its style is overridden with numId 0 (17.9.18). */
  private leaveList(p: Paragraph) {
    const own = child(p.pPr, 'numPr');
    setPPr(p, withProp(p.pPr, 'pPr', 'numPr', null));
    if (this.listLevel(p)) {
      const none = make('numPr');
      none.appendChild(make('numId', { val: '0' }));
      setPPr(p, withProp(p.pPr, 'pPr', 'numPr', none));
    } else if (!own) return;
    this.touch(p);
  }

  lineBreak() {
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const at = this.typingAttrs(p, pos.off);
    p.inlines.splice(this.boundary(p, pos.off), 0, {
      kind: 'break',
      breakType: 'line',
      rPr: at.rPr,
      wrap: at.wrap,
    });
    this.touch(p);
    this.moveCaret({ pid: p.id, off: pos.off + 1 });
    this.onChange(true);
  }

  // ---- pages ----

  /** Breaks at the caret, in the body outside tables, where a page break means something. */
  private insertPageBreaks(count: number): boolean {
    if (this.story || this.cellAt()) return false;
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const at = this.typingAttrs(p, pos.off);
    const breaks = Array.from(
      { length: count },
      (): Inline => ({ kind: 'break', breakType: 'page', rPr: at.rPr, wrap: at.wrap })
    );
    p.inlines.splice(this.boundary(p, pos.off), 0, ...breaks);
    this.touch(p);
    this.moveCaret({ pid: p.id, off: pos.off + count });
    this.onChange(true);
    return true;
  }

  /** What follows the caret starts a new page. */
  insertPageBreak() {
    return this.insertPageBreaks(1);
  }

  /** Orders the selected paragraphs (one list of siblings) by their text, as one undo step; false when they cannot be ordered. */
  sortSelectedParagraphs(kind: SortKind, ascending: boolean): boolean {
    if (this.collapsed || this.tracking) return false;
    this.reindex();
    const [a, b] = this.ordered();
    const first = this.place.get(a.pid);
    const last = this.place.get(b.pid);
    if (!first || !last || first.list !== last.list || last.index <= first.index) return false;
    const chunk = first.list.slice(first.index, last.index + 1);
    if (!chunk.every((x): x is Paragraph => x.type === 'p')) return false;
    this.record('');
    const order = orderOf(chunk.map(p => paragraphText(p)), kind, ascending);
    first.list.splice(first.index, chunk.length, ...order.map(i => chunk[i]));
    this.indexValid = false;
    for (const p of chunk) this.touch(p);
    this.onChange(true);
    return true;
  }

  /** Works out the selected expression and writes " = result" after it; returns the result, or null when it is not a calculation. */
  calculateSelection(): string | null {
    const { anchor, focus } = this.sel;
    if (this.collapsed || anchor.pid !== focus.pid || this.tracking) return null;
    const p = this.para(focus.pid);
    const from = Math.min(anchor.off, focus.off);
    const to = Math.max(anchor.off, focus.off);
    const text = paragraphText(p).slice(from, to).replace(/=\s*$/, '').trim();
    if (!text) return null;
    const value = evaluateFormula('=' + text, { cell: () => null });
    if (isFormulaError(value)) return null;
    const result = formatPicture(value, null);
    this.setSelection({ pid: p.id, off: to });
    this.insertText(' = ' + result, '');
    return result;
  }

  /** A text-wrapping break: what follows the caret starts on a new line below the floating objects beside it. */
  insertWrapBreak(): boolean {
    if (this.story && !this.collapsed) return false;
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const at = this.typingAttrs(p, pos.off);
    p.inlines.splice(this.boundary(p, pos.off), 0, { kind: 'break', breakType: 'line', clear: 'all', rPr: at.rPr, wrap: at.wrap });
    this.touch(p);
    this.moveCaret({ pid: p.id, off: pos.off + 1 });
    this.onChange(true);
    return true;
  }

  /** What follows the caret starts the next column of its section. */
  insertColumnBreak(): boolean {
    if (this.story || this.cellAt()) return false;
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const at = this.typingAttrs(p, pos.off);
    p.inlines.splice(this.boundary(p, pos.off), 0, { kind: 'break', breakType: 'column', rPr: at.rPr, wrap: at.wrap });
    this.touch(p);
    this.moveCaret({ pid: p.id, off: pos.off + 1 });
    this.onChange(true);
    return true;
  }

  /** A paragraph of its own under the caret's with a rule along its bottom edge, and the caret after it; one undo step. */
  insertHorizontalLine(): boolean {
    this.reindex();
    const at = this.place.get(this.sel.focus.pid);
    if (!at) return false;
    this.record('');
    const rule = newParagraph();
    const border = make('pBdr');
    border.appendChild(make('bottom', { val: 'single', sz: '6', space: '1', color: 'auto' }));
    setPPr(rule, withProp(rule.pPr, 'pPr', 'pBdr', border));
    at.list.splice(at.index + 1, 0, rule);
    const after = newParagraph();
    at.list.splice(at.index + 2, 0, after);
    this.indexValid = false;
    this.touch(rule);
    this.moveCaret({ pid: after.id, off: 0 });
    this.onChange(true);
    return true;
  }

  /** An empty page at the caret, the way Word does it: two page breaks. */
  insertBlankPage() {
    return this.insertPageBreaks(2);
  }

  /**
   * Ends the section at the caret's paragraph. The paragraph before the break takes a copy of the
   * section's properties, so both halves keep the same page setup; `w:type` belongs to the section
   * that follows (17.6.22), so that is where the start kind is written.
   */
  insertSectionBreak(kind: 'nextPage' | 'continuous' | 'evenPage' | 'oddPage'): boolean {
    if (this.story || this.cellAt()) return false;
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    const head = this.para(this.sel.focus.pid);
    const source = this.sectionSource(head.id);
    const current = (source ? child(source.pPr, 'sectPr') : this.doc.finalSectPr) ?? make('sectPr');
    const ended = withSectionType(current, attr(child(current, 'type'), 'val'));
    const following = withSectionType(current, kind === 'nextPage' ? null : kind);
    this.splitAtCaret();
    setPPr(head, withProp(head.pPr, 'pPr', 'sectPr', ended));
    this.touch(head);
    if (source && source !== head) {
      setPPr(source, withProp(source.pPr, 'pPr', 'sectPr', following));
      this.touch(source);
    } else if (!source) this.doc.finalSectPr = following;
    else {
      const tail = this.para(this.sel.focus.pid);
      setPPr(tail, withProp(tail.pPr, 'pPr', 'sectPr', following));
      this.touch(tail);
    }
    this.onChange(true);
    return true;
  }

  /** The top-level blocks of a page; a paragraph shared with the next page counts as on this one. */
  private pageBlocks(range: PageRange): { from: number; to: number } | null {
    this.reindex();
    const start = this.placeOf(range.from.pid);
    const end = range.to ? this.placeOf(range.to.pid) : null;
    if (!start || start.list !== this.blocks || (range.to && end?.list !== this.blocks))
      return null;
    return {
      from: start.index,
      to: !end ? this.blocks.length : range.to!.off ? end.index + 1 : end.index,
    };
  }

  /** Copies a page's blocks after it, on a page of their own. */
  duplicatePage(range: PageRange): boolean {
    if (this.story || !this.pageBlocks(range)) return false;
    this.record('');
    // A page can end inside a paragraph; split there so the copy lands right after this page.
    let to = range.to;
    if (to?.off) {
      this.moveCaret(to);
      this.splitAtCaret();
      to = { pid: this.sel.focus.pid, off: 0 };
    }
    const blocks = this.pageBlocks({ from: range.from, to })!;
    const copies = this.blocks.slice(blocks.from, blocks.to).map(b => duplicateBlock(b));
    for (const c of copies) {
      if (c.type !== 'p') continue;
      c.shell = freshShell(c.shell);
      setPPr(c, withProp(c.pPr, 'pPr', 'sectPr', null));
    }
    const first = copies[0];
    if (first.type === 'p' && range.from.off) this.removeRange(first, 0, range.from.off);
    if (first.type === 'p')
      setPPr(first, withProp(first.pPr, 'pPr', 'pageBreakBefore', make('pageBreakBefore')));
    const next = this.blocks[blocks.to];
    const last = copies[copies.length - 1];
    const endsWithBreak =
      last.type === 'p' &&
      last.inlines.at(-1)?.kind === 'break' &&
      (last.inlines.at(-1) as { breakType: string }).breakType === 'page';
    if (next?.type === 'p' && !endsWithBreak) {
      setPPr(next, withProp(next.pPr, 'pPr', 'pageBreakBefore', make('pageBreakBefore')));
      this.touch(next);
    }
    this.blocks.splice(blocks.to, 0, ...copies);
    this.indexValid = false;
    const caret = copies.find((c): c is Paragraph => c.type === 'p');
    if (caret) this.moveCaret({ pid: caret.id, off: 0 });
    this.onChange(true);
    return true;
  }

  /** Removes a page's content, so the pages after it move up. */
  deletePage(range: PageRange): boolean {
    if (this.story) return false;
    const blocks = this.pageBlocks(range);
    const whole =
      blocks &&
      !this.tracking &&
      !range.from.off &&
      !range.to?.off &&
      blocks.to - blocks.from < this.blocks.length &&
      !this.blocks
        .slice(blocks.from, blocks.to)
        .some(b => b.type === 'p' && child(b.pPr, 'sectPr'));
    if (!whole) {
      const list = this.paragraphs();
      const last = list[list.length - 1];
      const { pid, off } = range.from;
      // The last page starting after a break inside a paragraph: the break goes too.
      const from =
        !range.to && off && this.inlineAt(this.para(pid), off)?.kind === 'break'
          ? { pid, off: off - 1 }
          : range.from;
      this.setSelection(from, range.to ?? { pid: last.id, off: paragraphLength(last) });
      this.deleteSelection();
      this.onRemoved(RemovedKind.Page, 1);
      return true;
    }
    this.record('');
    this.blocks.splice(blocks.from, blocks.to - blocks.from);
    // The last page: the break that led to it would leave an empty page behind.
    const before = this.blocks[blocks.from - 1];
    if (blocks.from === this.blocks.length && before?.type === 'p') {
      if (before.inlines.at(-1)?.kind === 'break') before.inlines.pop();
      this.touch(before);
      this.indexValid = false;
      this.moveCaret({ pid: before.id, off: paragraphLength(before) });
    }
    this.afterStructure();
    this.onRemoved(RemovedKind.Page, 1);
    return true;
  }

  // ---- formatting ----

  /** Direct formatting over the selection, or pending on the next typed text at a caret. */
  applyRun(edit: RunEdit) {
    if (this.acrossTargets(() => this.applyRun(edit))) return;
    if (this.block.length > 1) return eachBlockRange(this, () => this.applyRun(edit));
    const [a, b] = this.ordered();
    if (this.collapsed) {
      const p = this.para(a.pid);
      this.pending.push(edit);
      if (!paragraphLength(p)) {
        this.record('');
        this.setMark(p, edit);
        this.onChange(false);
      }
      return;
    }
    this.record('');
    const list = this.paragraphs();
    const from = this.rankOf(a.pid);
    const to = this.rankOf(b.pid);
    const seen = new Map<Element | null, Element | null>();
    const mapped = (rPr: Element | null) => {
      if (!seen.has(rPr))
        seen.set(rPr, this.tracking ? trackRunChange(rPr, edit(rPr), this.author) : edit(rPr));
      return seen.get(rPr) as Element | null;
    };
    for (let i = from; i <= to; i++) {
      const p = list[i];
      const len = paragraphLength(p);
      const start = i === from ? a.off : 0;
      const end = i === to ? b.off : len;
      const first = this.boundary(p, start);
      const last = this.boundary(p, end);
      for (let k = first; k < last; k++) {
        const inl = p.inlines[k];
        if (inlineLength(inl)) inl.rPr = mapped(inl.rPr);
      }
      if (end === len && !this.tracking) this.setMark(p, edit);
      stripPlainFormatting(p);
      this.normalize(p);
      this.touch(p);
    }
    this.onChange(false);
  }

  private setMark(p: Paragraph, edit: RunEdit) {
    const old = child(p.pPr, 'rPr');
    const next = edit(old);
    if (next !== old) setPPr(p, withProp(p.pPr, 'pPr', 'rPr', next));
    this.touch(p);
  }

  applyPara(edit: (pPr: Element | null, p: Paragraph) => Element | null) {
    if (this.acrossTargets(() => this.applyPara(edit))) return;
    this.record('');
    const [a, b] = this.ordered();
    const list = this.paragraphs();
    const from = this.rankOf(a.pid);
    const to = this.rankOf(b.pid);
    for (let i = from; i <= to; i++) {
      const old = list[i].pPr;
      const next = edit(old, list[i]);
      if (!this.tracking && (next === old || (!!next && !!old && next.isEqualNode(old)))) continue;
      setPPr(list[i], this.tracking ? trackParaChange(old, next, this.author) : next);
      this.touch(list[i]);
    }
    this.onChange(true);
  }

  /** Style at the caret or selection start, for toolbar state. */
  currentStyle(): RunStyle {
    const [a] = this.ordered();
    const p = this.para(a.pid);
    const inl = this.inlineAt(p, this.collapsed ? a.off : a.off + 1);
    let rPr = inl ? inl.rPr : child(p.pPr, 'rPr');
    for (const edit of this.pending) rPr = edit(rPr);
    return this.runStyleIn(rPr, p, a);
  }

  /** The style of a run as drawn where the paragraph sits: its table's style and conditional parts count. */
  private runStyleIn(rPr: Element | null, p: Paragraph, at: Pos): RunStyle {
    const cell = this.cellAt(at);
    if (!cell) return this.doc.styles.run(rPr, p.pPr);
    const span = numAttr(child(cell.cell.tcPr, 'gridSpan'), 'val') ?? 1;
    const { tableStyle, cond } = cellStyleContext(cell.table, cell.rowIndex, cell.grid, span);
    return this.doc.styles.run(rPr, p.pPr, tableStyle, cond);
  }

  currentPara(): Paragraph {
    return this.para(this.ordered()[0].pid);
  }

  toggleRun(names: string[], current: boolean) {
    if (current) return this.applyRun(this.withoutStyled(names));
    this.applyRun(r => setRunFlag(r, names, true));
  }

  /** Underline on or off; off is written as w:u none when a style underlines the text, so the style does not win. */
  toggleUnderline(current: boolean) {
    if (!current) return this.applyRun(r => withProp(r, 'rPr', 'u', make('u', { val: 'single' })));
    const style = this.runStyleFor();
    this.applyRun(r => {
      const styled = style(withProp(r, 'rPr', 'u', null)).underline;
      return withProp(r, 'rPr', 'u', styled ? make('u', { val: 'none' }) : null);
    });
  }

  /** The style of a run where the selection starts, for deciding what a style still gives it. */
  private runStyleFor(): (rPr: Element | null) => RunStyle {
    const [a] = this.ordered();
    const p = this.para(a.pid);
    return rPr => this.runStyleIn(rPr, p, a);
  }

  /** Turns the flags off; a flag the style still gives the run is written as 0 rather than dropped. */
  private withoutStyled(names: string[]): RunEdit {
    const style = this.runStyleFor();
    return r => {
      let out = r;
      for (const n of names) {
        const cleared = withProp(out, 'rPr', n, null);
        const key = TOGGLE_STYLE_KEYS[n];
        out = key && style(cleared)[key] ? withProp(out, 'rPr', n, make(n, { val: '0' })) : cleared;
      }
      return out;
    };
  }

  setRunValue(name: string, attrs: Record<string, string> | null) {
    this.applyRun(r => withProp(r, 'rPr', name, attrs ? make(name, attrs) : null));
  }

  /** Underline style (w:u val, 'none' removes it) and colour (w:color, null for automatic); what is not given stays. */
  setUnderline(change: { val?: string; color?: string | null }) {
    const now = this.currentStyle();
    this.applyRun(r => {
      const own = child(r, 'u');
      const val = change.val ?? attr(own, 'val') ?? now.underline ?? 'single';
      if (val === 'none') return withProp(r, 'rPr', 'u', null);
      const color = change.color !== undefined ? change.color : attr(own, 'color');
      return withProp(
        r,
        'rPr',
        'u',
        make('u', color && color !== 'auto' ? { val, color } : { val })
      );
    });
  }

  /** Word's Text Effects: a preset outline, shadow or glow (w14 run properties), or Clear. */
  setTextEffect(preset: EffectPreset) {
    this.applyRun(r => applyEffectPreset(r, preset));
  }

  /** The Font dialog's values at the caret or selection start; hidden when it holds hidden text. */
  characterFormat(): CharFormat {
    const f = readCharFormat(this.currentStyle());
    return this.hiddenRunsInSelection().length ? { ...f, hidden: true } : f;
  }

  /**
   * The Font dialog's changed settings, as one undo step. Hidden text leaves the flow as preserved
   * runs (shown only with formatting marks); clearing Hidden brings back the hidden text in the
   * selection, or next to the caret.
   */
  setCharacterFormat(change: Partial<CharFormat>) {
    const now = this.characterFormat();
    const { hidden, ...rest } = change;
    const runEdit = Object.keys(rest).length > 0;
    if (this.collapsed && (hidden !== false || !this.hiddenRunsInSelection().length)) {
      if (runEdit) this.applyRun(r => applyCharFormat(r, rest, now));
      return;
    }
    if (hidden === undefined) return this.applyRun(r => applyCharFormat(r, rest, now));
    this.group(() => {
      if (hidden === false) this.revealHiddenRuns();
      this.applyRun(r => applyCharFormat(r, this.collapsed ? rest : change, now));
      if (hidden === true) this.hideVanishedRuns();
    });
  }

  /** Hidden-text runs inside the selection, or touching the caret. */
  private hiddenRunsInSelection(): { p: Paragraph; index: number; off: number }[] {
    const [a, b] = this.ordered();
    const list = this.paragraphs();
    const from = list.findIndex(p => p.id === a.pid);
    const to = list.findIndex(p => p.id === b.pid);
    const out: { p: Paragraph; index: number; off: number }[] = [];
    for (let i = from; i >= 0 && i <= to; i++) {
      const p = list[i];
      const start = i === from ? a.off : 0;
      const end = i === to ? b.off : Infinity;
      let off = 0;
      for (const [index, inl] of p.inlines.entries()) {
        if (off > end) break;
        if (inl.kind === 'hidden' && off >= start && hiddenRunText(inl.el) !== null)
          out.push({ p, index, off });
        off += inlineLength(inl);
      }
    }
    return out;
  }

  /** Turns the hidden-text runs of the selection back into text, and selects it with the rest. */
  private revealHiddenRuns() {
    const [a, b] = this.ordered();
    let grow = 0;
    const found = this.hiddenRunsInSelection();
    for (const { p, index } of found.reverse()) {
      const inl = p.inlines[index];
      const shown = inl.kind === 'hidden' ? revealHidden(inl) : null;
      if (!shown) continue;
      p.inlines.splice(index, 1, ...shown);
      if (p.id === b.pid) grow += shown.reduce((n, x) => n + inlineLength(x), 0);
      this.touch(p);
    }
    this.setSelection(a, { pid: b.pid, off: b.off + grow });
  }

  /** Takes text that now carries w:vanish out of the flow in the selected paragraphs. */
  private hideVanishedRuns() {
    const [a, b] = this.ordered();
    const list = this.paragraphs();
    const from = list.findIndex(p => p.id === a.pid);
    const to = list.findIndex(p => p.id === b.pid);
    for (let i = from; i >= 0 && i <= to; i++) {
      const p = list[i];
      const hides = (x: Inline) => (x.kind === 'text' || x.kind === 'tab') && vanishes(x.rPr);
      if (!p.inlines.some(hides)) continue;
      p.inlines = p.inlines.map(x =>
        (x.kind === 'text' || x.kind === 'tab') && vanishes(x.rPr) ? hideText(x) : x
      );
      this.touch(p);
    }
    this.setSelection(a);
  }

  /** Run and paragraph properties at the caret, for the format painter. */
  /** The Word highlight colour name (w:highlight) at the caret or selection start, or null. */
  highlightAt(): string | null {
    const [a] = this.ordered();
    const p = this.para(a.pid);
    const inl = this.inlineAt(p, this.collapsed ? a.off : a.off + 1);
    let rPr = inl ? inl.rPr : child(p.pPr, 'rPr');
    for (const edit of this.pending) rPr = edit(rPr);
    const v = attr(child(rPr, 'highlight'), 'val');
    return v && v !== 'none' ? v : null;
  }

  formatAt(): { rPr: Element | null; pPr: Element | null } {
    const [a] = this.ordered();
    const p = this.para(a.pid);
    const inl = this.inlineAt(p, this.collapsed ? a.off : a.off + 1);
    return { rPr: inl ? inl.rPr : child(p.pPr, 'rPr'), pPr: p.pPr };
  }

  /**
   * Applies copied formatting to the selection as one undo step. The text's own direction
   * (w:rtl, w:lang) and the paragraph's section and mark stay, so Arabic stays Arabic.
   */
  paintFormat(f: { rPr: Element | null; pPr: Element | null }) {
    if (this.collapsed) return;
    const strip = (el: Element | null, names: string[]) => {
      if (!el) return null;
      const copy = el.cloneNode(true) as Element;
      for (const c of kids(copy)) if (names.includes(c.localName)) copy.removeChild(c);
      return copy;
    };
    const runProps = strip(f.rPr, ['rPrChange', 'rtl', 'lang']);
    const paraProps = strip(f.pPr, ['sectPr', 'rPr', 'pPrChange']);
    this.record('');
    this.hold = true;
    try {
      this.applyRun(r => {
        let out =
          runProps && runProps.children.length ? (runProps.cloneNode(true) as Element) : null;
        for (const keep of ['rtl', 'lang']) {
          const own = child(r, keep);
          if (own) out = withProp(out, 'rPr', keep, own.cloneNode(true) as Element);
        }
        return out;
      });
      this.applyPara(pPr => {
        let out =
          paraProps && paraProps.children.length ? (paraProps.cloneNode(true) as Element) : null;
        for (const keep of ['sectPr', 'rPr']) {
          const own = child(pPr, keep);
          if (own) out = withProp(out, 'pPr', keep, own.cloneNode(true) as Element);
        }
        return out;
      });
    } finally {
      this.hold = false;
    }
  }

  /** Ctrl+Shift+V after Ctrl+Shift+C: copied formatting onto the selection, or onto the word at a caret. */
  pasteFormat(f: { rPr: Element | null; pPr: Element | null }): boolean {
    if (this.collapsed) {
      const pos = this.sel.focus;
      const [a, b] = this.wordRange(this.para(pos.pid), pos.off);
      if (b <= a) return false;
      this.setSelection({ pid: pos.pid, off: a }, { pid: pos.pid, off: b });
    }
    this.paintFormat(f);
    return true;
  }

  /** Ctrl+Shift+D double and Ctrl+Shift+W words-only underline; pressed again where the selection has it, the underline comes off. */
  underlineAs(kind: 'double' | 'words') {
    if (this.currentStyle().underline === kind) return this.toggleUnderline(true);
    this.applyRun(r => withProp(r, 'rPr', 'u', make('u', { val: kind })));
  }

  /**
   * Ctrl+Shift+F9: the fields of the selected paragraphs (the caret's when nothing is selected)
   * become their shown text. Returns false, changing nothing, when a field starts or ends outside them.
   */
  unlinkFields(): boolean {
    const [a, b] = this.ordered();
    const list = this.paragraphs();
    const from = this.rankOf(a.pid);
    const to = this.rankOf(b.pid);
    const marker = (x: Inline) =>
      x.kind === 'hidden' && (x.el.localName === 'fldChar' || x.el.localName === 'instrText' || !!child(x.el, 'fldChar') || !!child(x.el, 'instrText'));
    const isSimple = (w: Wrap | null): boolean => !!w && (w.el.localName === 'fldSimple' || isSimple(w.parent));
    let depth = 0;
    let found = false;
    for (let i = from; i <= to; i++)
      for (const x of list[i].inlines) {
        if (isSimple(x.wrap)) found = true;
        if (x.kind !== 'hidden' || !marker(x)) continue;
        found = true;
        const type = attr(x.el.localName === 'fldChar' ? x.el : child(x.el, 'fldChar'), 'fldCharType');
        if (type === 'begin') depth++;
        else if (type === 'end' && --depth < 0) return false;
      }
    if (!found || depth !== 0) return false;
    this.record('');
    const memo = new Map<Wrap, Wrap | null>();
    const strip = (w: Wrap | null): Wrap | null => {
      if (!w) return null;
      if (memo.has(w)) return memo.get(w)!;
      const parent = strip(w.parent);
      const out = w.el.localName === 'fldSimple' ? parent : parent === w.parent ? w : { el: w.el, parent };
      memo.set(w, out);
      return out;
    };
    for (let i = from; i <= to; i++) {
      const p = list[i];
      let inCode = false;
      p.inlines = p.inlines.filter(x => {
        if (x.kind === 'hidden' && marker(x)) {
          const type = attr(x.el.localName === 'fldChar' ? x.el : child(x.el, 'fldChar'), 'fldCharType');
          if (type === 'begin') inCode = true;
          else if (type === 'separate' || type === 'end') inCode = false;
          return false;
        }
        return !(inCode && inlineLength(x) === 0);
      });
      for (const x of p.inlines) x.wrap = strip(x.wrap);
      this.normalize(p);
      this.touch(p);
    }
    this.onChange(true);
    return true;
  }

  /** Alt+Shift+D and Alt+Shift+T: today's date or the time as a DATE or TIME field, in the paragraph's language. */
  insertDateTimeField(time: boolean, now = new Date()) {
    const ar = this.currentParaBidi();
    const picture = time ? 'HH:mm' : 'dd/MM/yyyy';
    const style = { calendar: DateCalendar.Gregory, lang: ar ? DateLang.Ar : DateLang.En, arabicDigits: ar };
    this.insertField(dateFieldCode(picture, DateCalendar.Gregory), formatFieldDate(picture, now, style));
  }

  /**
   * Alt+X: the hex digits before the caret (optionally after U+) become that character; with no
   * digits there, the character before the caret becomes its code. Returns false with nothing to change.
   */
  toggleUnicode(): boolean {
    if (!this.collapsed) return false;
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const before = paragraphText(p).slice(0, pos.off);
    const hex = /(?:U\+)?([0-9a-fA-F]{2,6})$/.exec(before);
    const code = hex ? parseInt(hex[1], 16) : NaN;
    if (hex && code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)) {
      this.replaceOne(p, pos.off - hex[0].length, pos.off, String.fromCodePoint(code));
      return true;
    }
    const ch = before ? String.fromCodePoint(before.codePointAt(before.length - (/[\udc00-\udfff]/.test(before.slice(-1)) ? 2 : 1))!) : '';
    if (!ch) return false;
    this.replaceOne(p, pos.off - ch.length, pos.off, ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0'));
    return true;
  }

  /** Shift+F5: where the last few edits started in the story being edited, newest first and each place once. */
  recentEditPositions(count = 3): Pos[] {
    this.reindex();
    const out: Pos[] = [];
    for (let i = this.undoStack.length - 1; i >= 0 && out.length < count; i--) {
      const s = this.undoStack[i];
      const pos = s.sel.focus;
      const p = s.story === this.story ? this.byId.get(pos.pid) : undefined;
      if (!p) continue;
      const at = { pid: p.id, off: Math.min(pos.off, paragraphLength(p)) };
      if (!out.some(o => o.pid === at.pid && o.off === at.off)) out.push(at);
    }
    return out;
  }

  /** Writes a font size to both w:sz and w:szCs, or a font to all four w:rFonts slots. */
  setFontSize(points: number) {
    const val = String(Math.round(points * 2));
    this.applyRun(r =>
      withProp(withProp(r, 'rPr', 'sz', make('sz', { val })), 'rPr', 'szCs', make('szCs', { val }))
    );
  }

  /** Gives each run its own next size, so a selection of mixed sizes steps every run from its own size. */
  stepFontSize(next: (size: number) => number) {
    const pPr = this.currentPara().pPr;
    this.applyRun(r => {
      const val = String(Math.round(next(this.doc.styles.run(r, pPr).size || 11) * 2));
      return withProp(withProp(r, 'rPr', 'sz', make('sz', { val })), 'rPr', 'szCs', make('szCs', { val }));
    });
  }

  setFont(name: string) {
    this.setRunValue('rFonts', { ascii: name, hAnsi: name, cs: name, eastAsia: name });
  }

  setAlignment(jc: string) {
    this.applyPara(pPr => withProp(pPr, 'pPr', 'jc', make('jc', { val: jc })));
  }

  setBidi(on: boolean) {
    this.applyPara(pPr =>
      withProp(pPr, 'pPr', 'bidi', on ? make('bidi') : make('bidi', { val: '0' }))
    );
  }

  setLineSpacing(multiple: number) {
    this.applyPara(pPr => {
      const old = child(pPr, 'spacing');
      const el = (old ? old.cloneNode(true) : make('spacing')) as Element;
      el.setAttributeNS(W_NS, 'w:line', String(Math.round(multiple * 240)));
      el.setAttributeNS(W_NS, 'w:lineRule', 'auto');
      return withProp(pPr, 'pPr', 'spacing', el);
    });
  }

  /**
   * Ctrl+T and Ctrl+Shift+T: the start indent moves by half an inch while the first line stays
   * where it starts, so the hanging part grows or shrinks; never past the first line or below zero.
   */
  hangingIndent(delta: 1 | -1) {
    this.applyPara(pPr => {
      const a = this.doc.styles.para(pPr);
      const left = a.left ?? 0;
      const firstAt = left + (a.hanging ? -a.hanging : (a.firstLine ?? 0));
      const target = left + delta * 720;
      const start = delta > 0 ? target : Math.max(target, Math.min(left, firstAt), 0);
      if (start === left) return pPr;
      const el = (child(pPr, 'ind')?.cloneNode(true) as Element | undefined) ?? make('ind');
      for (const name of ['start', 'firstLine', 'hanging']) el.removeAttributeNS(W_NS, name);
      el.setAttributeNS(W_NS, 'w:left', String(start));
      const first = firstAt - start;
      el.setAttributeNS(W_NS, first < 0 ? 'w:hanging' : 'w:firstLine', String(Math.abs(first)));
      return withProp(pPr, 'pPr', 'ind', el);
    });
  }

  /** The caret paragraph's spacing, indents (twips) and pagination, as its styles and direct formatting resolve them. */
  paragraphFormat(): ParagraphFormat {
    const a = this.doc.styles.para(this.currentPara().pPr);
    return {
      before: a.before ?? 0,
      after: a.after ?? 0,
      line: a.lineRule === 'auto' || !a.lineRule ? (a.line ?? 240) : 240,
      start: a.left ?? 0,
      end: a.right ?? 0,
      firstLine: a.hanging ? -a.hanging : (a.firstLine ?? 0),
      keepNext: !!a.keepNext,
      keepLines: !!a.keepLines,
      pageBreakBefore: !!a.pageBreakBefore,
      widowControl: a.widowControl !== false,
      border: paraBorderColor(a.borders),
      shading: a.shade && a.shade !== 'auto' ? a.shade.replace('#', '').toUpperCase() : null,
    };
  }

  /**
   * Word's Paragraph dialog: writes only the given settings on the selected paragraphs, as one undo
   * step, so the others keep following the style. A negative first line is a hanging indent; a
   * switch turned off is written as off, so it also overrides a style that turns it on.
   */
  setParagraphFormat(f: Partial<ParagraphFormat>) {
    this.applyPara(pPr => {
      let next = pPr;
      if (f.before !== undefined || f.after !== undefined || f.line !== undefined) {
        const el =
          (child(next, 'spacing')?.cloneNode(true) as Element | undefined) ?? make('spacing');
        if (f.before !== undefined)
          el.setAttributeNS(W_NS, 'w:before', String(Math.max(0, Math.round(f.before))));
        if (f.after !== undefined)
          el.setAttributeNS(W_NS, 'w:after', String(Math.max(0, Math.round(f.after))));
        if (f.line !== undefined) {
          el.setAttributeNS(W_NS, 'w:line', String(Math.round(f.line)));
          el.setAttributeNS(W_NS, 'w:lineRule', 'auto');
        }
        next = withProp(next, 'pPr', 'spacing', el);
      }
      if (f.start !== undefined || f.end !== undefined || f.firstLine !== undefined) {
        const el = (child(next, 'ind')?.cloneNode(true) as Element | undefined) ?? make('ind');
        if (f.start !== undefined) {
          el.removeAttributeNS(W_NS, 'start');
          el.setAttributeNS(W_NS, 'w:left', String(Math.round(f.start)));
        }
        if (f.end !== undefined) {
          el.removeAttributeNS(W_NS, 'end');
          el.setAttributeNS(W_NS, 'w:right', String(Math.round(f.end)));
        }
        if (f.firstLine !== undefined) {
          el.removeAttributeNS(W_NS, 'firstLine');
          el.removeAttributeNS(W_NS, 'hanging');
          el.setAttributeNS(
            W_NS,
            f.firstLine < 0 ? 'w:hanging' : 'w:firstLine',
            String(Math.abs(Math.round(f.firstLine)))
          );
        }
        next = withProp(next, 'pPr', 'ind', el);
      }
      for (const name of ['keepNext', 'keepLines', 'pageBreakBefore', 'widowControl'] as const) {
        const on = f[name];
        if (on !== undefined)
          next = withProp(next, 'pPr', name, on ? make(name) : make(name, { val: '0' }));
      }
      if (f.border !== undefined) {
        const box = f.border ? make('pBdr') : null;
        for (const side of ['top', 'left', 'bottom', 'right'])
          box?.appendChild(make(side, { val: 'single', sz: '4', space: '4', color: f.border! }));
        next = withProp(next, 'pPr', 'pBdr', box);
      }
      if (f.shading !== undefined)
        next = withProp(
          next,
          'pPr',
          'shd',
          f.shading ? make('shd', { val: 'clear', color: 'auto', fill: f.shading }) : null
        );
      return next;
    });
  }

  /** The ranges the spec would black out in the story being edited, paragraph by paragraph. */
  redactionMatches(spec: RedactSpec): { para: Paragraph; ranges: [number, number][] }[] {
    return this.paragraphs()
      .map(para => ({ para, ranges: redactionRanges(paragraphText(para), spec) }))
      .filter(m => m.ranges.length);
  }

  /** Replaces every match of the spec with block characters, for good: the text is gone from the file. Returns how many. */
  redact(spec: RedactSpec): number {
    const hits = this.redactionMatches(spec);
    const count = hits.reduce((n, h) => n + h.ranges.length, 0);
    if (!count || this.tracking) return 0;
    this.record('');
    for (const { para, ranges } of hits)
      for (const [a, b] of [...ranges].reverse()) this.replaceRange(para, a, b, MASK.repeat(b - a));
    this.fixSelection();
    this.onChange(true);
    return count;
  }

  /** Blacks out the selected text of one paragraph the same way. */
  redactSelection(): boolean {
    const { anchor, focus } = this.sel;
    if (this.collapsed || anchor.pid !== focus.pid || this.tracking) return false;
    const para = this.para(focus.pid);
    const a = Math.min(anchor.off, focus.off);
    const b = Math.max(anchor.off, focus.off);
    this.record('');
    this.replaceRange(para, a, b, MASK.repeat(b - a));
    this.setSelection({ pid: para.id, off: b });
    this.onChange(true);
    return true;
  }

  /** The equation the selection is, or the one right next to the caret: where it is, its linear input and whether it is on its own line; null when none. */
  equationAt(): { pid: number; index: number; latex: string; display: boolean } | null {
    const { pid, off } = this.sel.focus;
    const p = this.para(pid);
    const from = this.collapsed ? off : Math.min(this.sel.anchor.off, off);
    const to = this.collapsed ? off : Math.max(this.sel.anchor.off, off);
    if (!this.collapsed && this.sel.anchor.pid !== pid) return null;
    let at = 0;
    for (const [index, inl] of p.inlines.entries()) {
      const end = at + inlineLength(inl);
      if (inl.kind === 'sym' && inl.run.localName.startsWith('oMath')) {
        const hit = this.collapsed ? from === at || from === end : from === at && to === end;
        if (hit) return { pid, index, latex: ommlToLatex(inl.run), display: isDisplayMath(inl.run) };
      }
      at = end;
    }
    return null;
  }

  /** Puts an equation (m:oMath) in at the caret, over the selection, or in place of the one being edited; one undo step. */
  insertEquation(omml: Element, target: { pid: number; index: number } | null = null) {
    this.record('');
    const sym: Inline = { kind: 'sym', run: omml, display: ommlLinear(omml), rPr: null, wrap: null };
    if (target) {
      const p = this.para(target.pid);
      p.inlines[target.index] = sym;
      this.touch(p);
    } else {
      if (!this.collapsed) this.deleteSelection();
      const { pid, off } = this.sel.focus;
      const p = this.para(pid);
      p.inlines.splice(this.boundary(p, off), 0, sym);
      this.touch(p);
      this.setSelection({ pid, off: off + 1 });
    }
    this.onChange(true);
  }

  /** The word to look up at the caret, or the selected text of one paragraph, with where it is; null when there is none. */
  thesaurusTarget(): { pid: number; start: number; end: number; text: string } | null {
    const { pid, off } = this.sel.focus;
    if (!this.byId.has(pid) && !this.paragraphs().some(p => p.id === pid)) return null;
    const p = this.para(pid);
    const [start, end] = this.collapsed
      ? this.wordRange(p, off)
      : this.sel.anchor.pid === pid
        ? [Math.min(this.sel.anchor.off, off), Math.max(this.sel.anchor.off, off)]
        : [0, 0];
    const text = paragraphText(p).slice(start, end);
    return text.trim() ? { pid, start, end, text } : null;
  }

  /** The language tag of the text around the caret (w:lang), for the script the caret types in; null when none is set. */
  languageAtCaret(): string | null {
    const p = this.currentPara();
    const complex = this.currentStyle().rtl;
    for (const inl of p.inlines) {
      const lang = inl.kind === 'text' ? child(inl.rPr, 'lang') : null;
      const tag = lang ? (attr(lang, complex ? 'bidi' : 'val') ?? attr(lang, complex ? 'val' : 'bidi')) : null;
      if (tag) return tag;
    }
    return null;
  }

  /** Sets the language of the selection, the caret's paragraph or every paragraph of the story, as one undo step. */
  setLanguage(tag: string, scope: LanguageScope) {
    const saved = this.sel;
    if (scope !== LanguageScope.Selection || this.collapsed) {
      const list = this.paragraphs();
      const here = this.currentPara();
      const first = scope === LanguageScope.Document ? list[0] : here;
      const last = scope === LanguageScope.Document ? list[list.length - 1] : here;
      this.setSelection({ pid: first.id, off: 0 }, { pid: last.id, off: paragraphLength(last) });
    }
    this.applyRun(r => {
      const now = child(r, 'lang');
      return withProp(r, 'rPr', 'lang', make('lang', langAttributes(tag, { val: attr(now, 'val'), bidi: attr(now, 'bidi') })));
    });
    this.setSelection(saved.anchor, saved.focus);
  }

  /** Applies a colour scheme and/or font scheme to the document theme, as one undo step. */
  applyTheme(change: ThemeChange): void {
    this.record('');
    this.doc.applyTheme(change);
    this.onChange(true);
  }

  /** The names of the theme's colour scheme and font scheme. */
  themeNames(): { colors: string; fonts: string } {
    return themeNames(this.doc.themeDocument);
  }

  /** How footnote and endnote marks are numbered. */
  noteSettings(): NoteSettings {
    return this.doc.noteSettings;
  }

  /** Sets the numbering format, first number and restart of footnotes and endnotes, as one undo step. */
  setNoteSettings(settings: NoteSettings): void {
    this.record('');
    this.doc.setNoteSettings(settings);
    this.onChange(true);
  }

  /** The document's default tab stop in twips (w:defaultTabStop). */
  defaultTabTwips(): number {
    return Math.round(this.doc.defaultTabPx * 15);
  }

  /** Sets the document's default tab stop, as one undo step. */
  setDefaultTab(twips: number) {
    if (twips === this.defaultTabTwips()) return;
    this.record('');
    this.doc.setDefaultTab(twips);
    this.onChange(true);
  }

  /** The caret paragraph's tab stops (twips from the start edge of its column or cell), from its style and its own w:tabs. */
  paragraphTabs(): TabStop[] {
    return (this.doc.styles.para(this.currentPara().pPr).tabs ?? []).filter(t => t.val !== 'clear');
  }

  /**
   * The ruler's tab stops: the selected paragraphs end up with exactly these stops, as one undo
   * step. A stop their style sets but the list leaves out is written as a clear (17.3.1.37), and a
   * paragraph left with nothing of its own drops its w:tabs.
   */
  setTabs(stops: TabStop[]) {
    const want = new Map<number, TabStop>();
    for (const s of stops)
      if (s.val !== 'clear') want.set(Math.round(s.pos), { ...s, pos: Math.round(s.pos) });
    this.applyPara(pPr => {
      const inherited = (
        this.doc.styles.para(withProp(pPr, 'pPr', 'tabs', null)).tabs ?? []
      ).filter(t => t.val !== 'clear');
      const own = new Map(want);
      const clears: TabStop[] = [];
      for (const t of inherited) {
        const kept = own.get(t.pos);
        if (!kept) clears.push({ pos: t.pos, val: 'clear', leader: 'none' });
        else if (kept.val === t.val && (kept.leader || 'none') === (t.leader || 'none'))
          own.delete(t.pos);
      }
      const list = [...own.values(), ...clears].sort((a, b) => a.pos - b.pos);
      if (!list.length) return pPr ? withProp(pPr, 'pPr', 'tabs', null) : null;
      const tabs = make('tabs');
      for (const t of list) {
        tabs.appendChild(
          make('tab', {
            val: t.val,
            ...(t.leader && t.leader !== 'none' ? { leader: t.leader } : {}),
            pos: String(t.pos),
          })
        );
      }
      return withProp(pPr, 'pPr', 'tabs', tabs);
    });
  }

  /**
   * Ctrl+M and Ctrl+Shift+M: a list item moves a level; another paragraph's start indent moves by
   * half an inch (720 twips), never below zero. Hanging and first-line indents are kept.
   */
  indent(delta: 1 | -1) {
    if (this.indentList(delta)) return;
    this.applyPara(pPr => {
      const old = child(pPr, 'ind');
      const el = (old ? old.cloneNode(true) : make('ind')) as Element;
      const start = numAttr(el, 'start') ?? numAttr(el, 'left') ?? 0;
      el.removeAttributeNS(W_NS, 'start');
      el.setAttributeNS(W_NS, 'w:left', String(Math.max(0, start + delta * 720)));
      return withProp(pPr, 'pPr', 'ind', el);
    });
  }

  /** Ctrl+= and Ctrl+Shift+=: sets subscript or superscript, or takes it off when the selection has it. */
  toggleVertAlign(kind: 'subscript' | 'superscript') {
    this.setRunValue('vertAlign', this.currentStyle().vertAlign === kind ? null : { val: kind });
  }

  /**
   * Shift+F3: the selection, or the word at the caret, goes lower case → UPPER CASE → Title Case →
   * lower case, keeping its formatting. Letters without case (Arabic) stay as they are, and so does a
   * letter whose other case is longer (ß), so offsets never move. Returns false with nothing to change.
   */
  changeCase(forced?: CaseMode): boolean {
    if (this.tracking) return false;
    if (this.collapsed) {
      const pos = this.sel.focus;
      const [a, b] = this.wordRange(this.para(pos.pid), pos.off);
      if (b <= a) return false;
      this.setSelection({ pid: pos.pid, off: a }, { pid: pos.pid, off: b });
    }
    const [a, b] = this.ordered();
    const list = this.paragraphs();
    const from = this.rankOf(a.pid);
    const to = this.rankOf(b.pid);
    const runs: { p: Paragraph; inline: TextInline }[] = [];
    this.record('');
    for (let i = from; i <= to; i++) {
      const p = list[i];
      const first = this.boundary(p, i === from ? a.off : 0);
      const last = this.boundary(p, i === to ? b.off : paragraphLength(p));
      for (let k = first; k < last; k++) {
        const inline = p.inlines[k];
        if (inline.kind === 'text') runs.push({ p, inline });
      }
    }
    const text = runs.map(r => r.inline.text).join('');
    if (text.toLocaleLowerCase() === text.toLocaleUpperCase()) return false;
    const mode =
      forced ??
      (text === text.toLocaleLowerCase()
        ? CaseMode.Upper
        : text === text.toLocaleUpperCase()
          ? CaseMode.Title
          : CaseMode.Lower);
    const converted = convertCase(text, mode);
    let at = 0;
    for (const { p, inline } of runs) {
      inline.text = converted.slice(at, at + inline.text.length);
      at += inline.text.length;
      this.normalize(p);
      this.touch(p);
    }
    this.onChange(false);
    return true;
  }

  toggleList(kind: 'bullet' | 'number') {
    const numId = this.doc.ensureList(kind);
    const first = this.currentPara();
    // Pressing the button of the list kind the paragraph already has removes it, whichever definition it uses.
    const a = this.doc.styles.para(first.pPr);
    const lvl =
      child(first.pPr, 'numPr') && a.numId && a.numId !== '0'
        ? this.doc.numbering.level(a.numId, a.ilvl ?? 0)
        : null;
    const isSame = lvl
      ? (lvl.numFmt === 'bullet') === (kind === 'bullet')
      : attr(child(child(first.pPr, 'numPr'), 'numId'), 'val') === numId;
    const apply = (id: string) =>
      this.applyPara(pPr => {
        if (isSame) return withProp(pPr, 'pPr', 'numPr', null);
        const numPr = make('numPr');
        numPr.appendChild(make('ilvl', { val: '0' }));
        numPr.appendChild(make('numId', { val: id }));
        return withProp(pPr, 'pPr', 'numPr', numPr);
      });
    if (isSame || kind === 'bullet' || this.targets || !this.restartsNumbering(numId)) {
      apply(numId);
      return;
    }
    this.group(() => {
      const abstractId = this.doc.numbering.abstractOf(numId)!;
      const start = this.doc.numbering.level(numId, 0)?.start ?? 1;
      apply(this.doc.editDefs(d => addInstance(d.numbering(), abstractId, { ilvl: 0, value: start })));
    });
  }

  /**
   * Whether a numbered list started at the selection must count from its start, as Word does: the
   * definition already numbers other paragraphs, and the paragraph just before is not one of them.
   */
  private restartsNumbering(numId: string): boolean {
    const numbering = this.doc.numbering;
    const abstractId = numbering.abstractOf(numId);
    const list = this.paragraphs();
    const sharesList = (p: Paragraph | undefined) => {
      const a = p ? this.doc.styles.para(p.pPr) : null;
      return !!a?.numId && a.numId !== '0' && numbering.abstractOf(a.numId) === abstractId;
    };
    const from = this.rankOf(this.ordered()[0].pid);
    const to = this.rankOf(this.ordered()[1].pid);
    if (sharesList(list[from - 1])) return false;
    return list.some((p, i) => (i < from || i > to) && sharesList(p));
  }

  /** Tab inside a list moves the item one level. Returns false when not in a list. */
  indentList(delta: 1 | -1): boolean {
    const p = this.currentPara();
    const numPr = child(p.pPr, 'numPr');
    if (!numPr) {
      // A heading numbered through its style moves to the style linked to the next level (17.9.23).
      const a = this.doc.styles.para(p.pPr);
      const next =
        a.numId && a.numId !== '0'
          ? this.doc.numbering.level(a.numId, (a.ilvl ?? 0) + delta)?.pStyle
          : null;
      if (next) this.setParagraphStyle(next);
      return !!next;
    }
    const lvl = Math.min(8, Math.max(0, (numAttr(child(numPr, 'ilvl'), 'val') ?? 0) + delta));
    this.applyPara(pPr => {
      const n = child(pPr, 'numPr');
      if (!n) return pPr;
      const copy = make('numPr');
      copy.appendChild(make('ilvl', { val: String(lvl) }));
      copy.appendChild(child(n, 'numId')!.cloneNode(true));
      return withProp(pPr, 'pPr', 'numPr', copy);
    });
    return true;
  }

  /** Inserts a complex field (17.16.2) with a cached result. */
  insertField(code: string, result: string) {
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const { rPr } = this.typingAttrs(p, pos.off);
    const marker = (child: Element): Inline => {
      const r = make('r');
      if (rPr) r.appendChild(rPr.cloneNode(true));
      r.appendChild(child);
      return { kind: 'hidden', el: r, rPr, wrap: null };
    };
    const instr = make('instrText');
    instr.setAttributeNS(XML_NS, 'xml:space', 'preserve');
    instr.textContent = ` ${code} `;
    // A caret right after a field's result sits before that field's end mark; the new field goes
    // after the mark, or it would be part of that result and leave with it on the next update.
    let at = this.boundary(p, pos.off);
    for (const f of fieldSpans(p))
      if (f.begin < at && at <= f.end && !p.inlines.slice(at, f.end).some(inlineLength))
        at = Math.max(at, f.end + 1);
    p.inlines.splice(
      at,
      0,
      marker(make('fldChar', { fldCharType: 'begin' })),
      marker(instr),
      marker(make('fldChar', { fldCharType: 'separate' })),
      { kind: 'text', text: result, rPr, wrap: null },
      marker(make('fldChar', { fldCharType: 'end' }))
    );
    this.touch(p);
    this.moveCaret({ pid: p.id, off: pos.off + result.length });
    this.onChange(false);
  }

  /** Inserts inlines built from the run properties at the caret as one undo step; the caret ends `advance` characters on. */
  insertInlines(build: (rPr: Element | null) => Inline[], advance: number) {
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    p.inlines.splice(this.boundary(p, pos.off), 0, ...build(this.typingAttrs(p, pos.off).rPr));
    this.touch(p);
    this.moveCaret({ pid: p.id, off: pos.off + advance });
    this.onChange(false);
  }

  /** Changes the inlines of one paragraph in place as one undo step. */
  editInlines(p: Paragraph, change: () => void) {
    this.record('');
    change();
    this.touch(p);
    this.onChange(false);
  }

  // ---- pictures and shapes ----

  /** Locates an object by paragraph and inline index, in any story. */
  private object(ref: ObjectRef): { para: Paragraph; inline: ObjectInline } | null {
    const search = (blocks: Block[]): Paragraph | null => {
      for (const p of walkParagraphs(blocks)) {
        if (p.id === ref.pid) return p;
        for (const i of p.inlines) {
          if (i.kind !== 'image' && i.kind !== 'anchor') continue;
          for (const shape of objectShapes(i)) {
            const inner = shape.blocks && search(shape.blocks);
            if (inner) return inner;
          }
        }
      }
      return null;
    };
    let para: Paragraph | null = null;
    if (!this.story || /^(part|tb):/.test(this.story)) {
      this.reindex();
      para = this.byId.get(ref.pid) ?? null;
    }
    if (!para) para = search(this.doc.body);
    if (!para)
      for (const h of this.doc.headers.values()) if ((para = search(h.blocks))) break;
    const inline = para?.inlines[ref.index];
    return para && (inline?.kind === 'image' || inline?.kind === 'anchor')
      ? { para, inline }
      : null;
  }

  private replaceObject(ref: ObjectRef, run: (i: ObjectInline) => Element) {
    const o = this.object(ref);
    if (o) this.replaceObjectAt(o, ref.index, run);
  }

  private replaceObjectAt(
    o: { para: Paragraph; inline: ObjectInline },
    index: number,
    run: (i: ObjectInline) => Element
  ) {
    o.para.inlines[index] = reparseObject(run(o.inline), o.inline);
    this.touch(o.para);
    this.markPartOf(o.para);
  }

  private markPartOf(p: Paragraph) {
    if (!this.doc.headers.size) return;
    if (!this.story && this.indexValid && this.byId.get(p.id) === p) return;
    for (const part of this.doc.headers.values())
      if (holdsParagraph(part.blocks, p)) part.dirty = true;
  }

  objectInfo(ref: ObjectRef): ObjectInline | null {
    return this.object(ref)?.inline ?? null;
  }

  /** Inserts a picture run at the caret; a floating (wp:anchor) run anchors to the caret paragraph. */
  insertInlineObject(run: Element, src: string, relId: string, w: number, h: number): ObjectRef {
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const at = this.typingAttrs(p, pos.off);
    const floating = run.getElementsByTagNameNS(WP_NS, 'anchor').length > 0;
    const index = this.boundary(p, pos.off);
    p.inlines.splice(
      index,
      0,
      floating
        ? parseObjectRun(run, new Map([[relId, src]]), at.rPr, at.wrap)
        : {
            kind: 'image',
            run,
            relId,
            src,
            alt: run.getElementsByTagNameNS(WP_NS, 'docPr')[0]?.getAttribute('descr') ?? '',
            widthPx: w,
            heightPx: h,
            shape: null,
            rPr: at.rPr,
            wrap: at.wrap,
            xf: NO_XFORM,
            turnable: !isChartRun(run),
            group: null,
          }
    );
    this.touch(p);
    this.moveCaret({ pid: p.id, off: pos.off + (floating ? 0 : 1) });
    this.onChange(true);
    return { pid: p.id, index };
  }

  /** Adds a floating shape anchored to the caret paragraph and returns its reference. */
  async insertShape(geom: string, textBox: boolean, x: number, y: number, look?: ShapeLook): Promise<ObjectRef> {
    const { shapeRun } = await import('./object-make');
    this.record('');
    const p = this.para(this.sel.focus.pid);
    const straight = geom === 'line' || geom.startsWith('straightConnector');
    const w = straight ? 200 : 220;
    const h = straight ? 0 : 110;
    const made = shapeRun(geom, textBox, x, y, w, h, !!this.doc.styles.para(p.pPr).bidi);
    const run = look ? withShapeLook(made, look) : made;
    const parsed: Inline[] = [];
    parseRunForInsert(run, parsed);
    p.inlines.push(...parsed);
    this.touch(p);
    this.onChange(true);
    return { pid: p.id, index: p.inlines.length - 1 };
  }

  /** Adds a floating freeform shape (polygon, polyline or curve through the points) with its box at x, y. */
  async insertFreeform(points: readonly DrawPoint[], kind: FreeformKind, x: number, y: number): Promise<ObjectRef> {
    const { shapeRun } = await import('./object-make');
    this.record('');
    const p = this.para(this.sel.focus.pid);
    const free = freeformGeometry(points, kind);
    const run = shapeRun('custom', false, x, y, free.w, free.h, !!this.doc.styles.para(p.pPr).bidi, free);
    const parsed: Inline[] = [];
    parseRunForInsert(run, parsed);
    p.inlines.push(...parsed);
    this.touch(p);
    this.onChange(true);
    return { pid: p.id, index: p.inlines.length - 1 };
  }

  /** Adds a floating drawing run the caller built (a designed text box, a group of shapes) to the caret paragraph, as one undo step. */
  insertDrawingRun(run: Element): ObjectRef {
    this.record('');
    const p = this.para(this.sel.focus.pid);
    const parsed: Inline[] = [];
    parseRunForInsert(run, parsed);
    p.inlines.push(...parsed);
    this.touch(p);
    this.onChange(true);
    return { pid: p.id, index: p.inlines.length - 1 };
  }

  /** Adds a floating Fontwork shape anchored to the caret paragraph and returns its reference. */
  async insertFontwork(text: string, look: FontworkLook, x: number, y: number, w: number, h: number): Promise<ObjectRef> {
    const { fontworkRun } = await import('./object-make');
    this.record('');
    const p = this.para(this.sel.focus.pid);
    const parsed: Inline[] = [];
    parseRunForInsert(fontworkRun(text, look, x, y, w, h), parsed);
    p.inlines.push(...parsed);
    this.touch(p);
    this.onChange(true);
    return { pid: p.id, index: p.inlines.length - 1 };
  }

  /** New text and look for a Fontwork shape, as one undo step. */
  async setFontwork(ref: ObjectRef, text: string, look: FontworkLook): Promise<boolean> {
    const { withFontwork } = await import('./object-make');
    const o = this.object(ref);
    const run = o && withFontwork(o.inline.run, text, look);
    if (!run) return false;
    this.record('');
    this.replaceObject(ref, () => run);
    this.quietChange();
    return true;
  }

  beginObjectEdit() {
    this.record('');
  }

  resizeObject(ref: ObjectRef, w: number, h: number) {
    this.replaceObject(ref, i => resized(i.run, w, h));
    this.quietChange();
  }

  /** Alternative text and crop of a picture, as one undo step. */
  setPictureLook(ref: ObjectRef, look: { alt?: string; crop?: Crop | null }) {
    this.record('');
    this.replaceObject(ref, i => withPictureLook(i.run, look));
    this.quietChange();
  }

  /** Replaces an object's run with what `change` returns from it, as one undo step. */
  editObjectRun(ref: ObjectRef, change: (run: Element) => Element) {
    this.record('');
    this.replaceObject(ref, i => change(i.run));
    this.quietChange();
  }

  moveObject(ref: ObjectRef, x: number, y: number) {
    this.replaceObject(ref, i => moved(i.run, x, y));
    this.quietChange();
  }

  /** Moves several objects with one change notice, for a drag of a multiple selection. */
  moveObjects(moves: { ref: ObjectRef; x: number; y: number }[]) {
    for (const m of moves) this.replaceObject(m.ref, i => moved(i.run, m.x, m.y));
    this.quietChange();
  }

  /** Anchors a floating object to its paragraph, `y` pixels below the paragraph's top, so it moves with the text. */
  anchorObjectToParagraph(ref: ObjectRef, x: number, y: number) {
    this.replaceObject(ref, i => anchoredToParagraph(i.run, x, y));
    this.quietChange();
  }

  /** Anchors a floating object to its character: `dx` from that character and `dy` below the top of its line. */
  anchorObjectToCharacter(ref: ObjectRef, dx: number, dy: number) {
    this.replaceObject(ref, i => anchoredToCharacter(i.run, dx, dy));
    this.quietChange();
  }

  async wrapObject(ref: ObjectRef, kind: WrapKind, x: number, y: number) {
    const { withWrap } = await import('./object-make');
    this.record('');
    this.replaceObject(ref, i => withWrap(i.run, kind, x, y));
    this.quietChange();
  }

  /** Sets the rotation and flips of an object (a:xfrm); `record` false continues a drag's undo step. */
  turnObject(ref: ObjectRef, xf: XForm, record = true) {
    const o = this.object(ref);
    if (!o?.inline.turnable) return;
    if (record) this.record('');
    this.replaceObjectAt(o, ref.index, i => turned(i.run, xf, i.widthPx, i.heightPx));
    this.quietChange();
  }

  /** A shape without text that can take some (not a line, picture or group), for Add Text. */
  canAddShapeText(ref: ObjectRef): boolean {
    const i = this.object(ref)?.inline;
    return !!i?.shape && !i.shape.blocks && canHoldText(i.run);
  }

  /** Word's Add Text: gives a shape an empty paragraph to type in, in the direction of its anchor paragraph. */
  addShapeText(ref: ObjectRef): boolean {
    const o = this.object(ref);
    if (!o || !this.canAddShapeText(ref)) return false;
    const bidi = !!this.doc.styles.para(o.para.pPr).bidi;
    this.record('');
    this.replaceObjectAt(o, ref.index, i => withShapeText(i.run, bidi));
    this.quietChange();
    return true;
  }

  /** Fill colour, outline colour and outline width of a shape, as one undo step. */
  setShapeLook(ref: ObjectRef, look: ShapeLook) {
    const o = this.object(ref);
    if (!o?.inline.shape) return;
    this.record('');
    this.replaceObjectAt(o, ref.index, i => withShapeLook(i.run, look));
    this.quietChange();
  }

  /**
   * Points a chart object at another chart part (DocxDocument.addChart), as one undo step. `run`
   * is the object's run already pointing at `relId` (chart-write `withChartRel`).
   */
  replaceChart(ref: ObjectRef, run: Element, relId: string, src: string) {
    const o = this.object(ref);
    if (!o) return;
    this.record('');
    this.replaceObjectAt(o, ref.index, () => run);
    this.setObjectSource(o.para, ref.index, relId, src);
    this.quietChange();
  }

  /** Fills a shape with a picture already added to the package (DocxDocument.addImage). */
  fillShapeWithPicture(ref: ObjectRef, relId: string, src: string) {
    const o = this.object(ref);
    if (!o?.inline.shape) return;
    this.record('');
    this.replaceObjectAt(o, ref.index, i => withShapeLook(i.run, { picture: relId }));
    this.setObjectSource(o.para, ref.index, relId, src);
    this.quietChange();
  }

  private setObjectSource(para: Paragraph, index: number, relId: string, src: string) {
    const inline = para.inlines[index];
    if (inline?.kind === 'image' || inline?.kind === 'anchor') {
      inline.relId = relId;
      inline.src = src;
    }
  }

  /**
   * Word's Bring Forward, Send Backward, Bring to Front and Send to Back among the floating objects
   * of the object's story. The heights are renumbered in steps of 1024 from the lowest one, as
   * Word does, and only objects whose height changes are rewritten. False when nothing moves.
   */
  arrangeObject(ref: ObjectRef, to: StackMove): boolean {
    const o = this.object(ref);
    if (o?.inline.kind !== 'anchor') return false;
    const root = this.rootStoryOf(o.para);
    if (!root) return false;
    const list: { ref: ObjectRef; z: number }[] = [];
    for (const p of walkParagraphs(root))
      p.inlines.forEach(
        (i, index) => i.kind === 'anchor' && list.push({ ref: { pid: p.id, index }, z: i.z ?? 0 })
      );
    const order = [...list].sort((a, b) => a.z - b.z);
    const k = order.findIndex(x => x.ref.pid === ref.pid && x.ref.index === ref.index);
    const last = order.length - 1;
    const target =
      to === StackMove.Front
        ? last
        : to === StackMove.Back
          ? 0
          : to === StackMove.Forward
            ? Math.min(k + 1, last)
            : Math.max(k - 1, 0);
    if (k < 0 || target === k) return false;
    order.splice(target, 0, ...order.splice(k, 1));
    const base = Math.max(
      0,
      order.reduce((m, x) => Math.min(m, x.z), Infinity)
    );
    this.record('');
    order.forEach((x, n) => {
      const z = base + n * 1024;
      if (z !== x.z) this.replaceObject(x.ref, i => withRelativeHeight(i.run, z));
    });
    this.quietChange();
    return true;
  }

  private groupOps: typeof import('./group-ops') | null = null;

  /** Group editing loads on first use; a selected group loads it ahead of a drag. */
  async loadGroupOps() {
    this.groupOps ??= await import('./group-ops');
    return this.groupOps;
  }

  /** A floating picture, shape or group that can join a group. */
  canGroup(ref: ObjectRef): boolean {
    const i = this.object(ref)?.inline;
    return i?.kind === 'anchor' && GROUPABLE.has(drawingObject(i.run)?.localName ?? '');
  }

  /** What the group code needs of the editor's internals. */
  private get objectAccess(): ObjectAccess {
    return (this.access ??= {
      find: ref => this.object(ref),
      record: () => this.record(''),
      changed: (p, normalize) => {
        if (normalize) this.normalize(p);
        this.touch(p);
        this.markPartOf(p);
      },
      done: () => {
        this.fixSelection();
        this.quietChange();
      },
      part: p => {
        const root = this.rootStoryOf(p);
        return (
          [...this.doc.headers.values()].find(x => x.blocks === root) ?? this.doc.body
        );
      },
      canGroup: ref => this.canGroup(ref),
    });
  }

  private access: ObjectAccess | null = null;

  /** Groups floating objects of one part at their page boxes; null when they can't group. */
  async groupObjects(list: { ref: ObjectRef; box: Rect }[]): Promise<ObjectRef | null> {
    return (await this.loadGroupOps()).groupObjects(this.objectAccess, list);
  }

  /** Splits a group into floating objects where its children show; returns them. */
  async ungroupObject(ref: ObjectRef, box: Rect): Promise<ObjectRef[]> {
    return (await this.loadGroupOps()).ungroupObject(this.objectAccess, ref, box);
  }

  /**
   * Moves, resizes or turns one child of a group, once the group code has loaded (a drag continues
   * the undo step begun with beginObjectEdit). Returns the group's new page box.
   */
  editGroupChild(ref: ObjectRef, child: number, change: ChildChange, box: Rect): Rect | null {
    return this.groupOps?.editGroupChild(this.objectAccess, ref, child, change, box) ?? null;
  }

  /** Moves an inline object to a new text position. */
  moveInlineObject(ref: ObjectRef, target: Pos): ObjectRef | null {
    const o = this.object(ref);
    if (!o || o.inline.kind !== 'image') return null;
    const dest = this.para(target.pid);
    if (!dest) return null;
    this.record('');
    o.para.inlines.splice(ref.index, 1);
    this.normalize(o.para);
    this.touch(o.para);
    let off = target.off;
    if (dest === o.para) off = Math.min(off, paragraphLength(dest));
    const i = this.boundary(dest, off);
    dest.inlines.splice(i, 0, o.inline);
    this.touch(dest);
    this.quietChange();
    return { pid: dest.id, index: i };
  }

  /** True for an object anchored in the body text, not in a header, footer or text box. */
  inBody(ref: ObjectRef): boolean {
    if (!this.story) {
      this.reindex();
      return this.byId.has(ref.pid);
    }
    for (const p of walkParagraphs(this.doc.body)) if (p.id === ref.pid) return true;
    return false;
  }

  /** The body or the header or footer whose paragraphs (not text boxes) hold `p`, or undefined. */
  private rootStoryOf(p: Paragraph): Block[] | undefined {
    if (!this.story) {
      this.reindex();
      if (this.byId.get(p.id) === p) return this.doc.body;
    } else if (holdsParagraph(this.doc.body, p)) return this.doc.body;
    for (const h of this.doc.headers.values()) if (holdsParagraph(h.blocks, p)) return h.blocks;
    return undefined;
  }

  /**
   * Moves floating objects into the paragraph at `target`, so they show on that paragraph's page,
   * at the given page positions. Continues the undo step begun with beginObjectEdit; returns the
   * new references, or an empty list when one of them can't move.
   */
  reanchorObjects(moves: { ref: ObjectRef; x: number; y: number }[], target: Pos): ObjectRef[] {
    const dest = this.para(target.pid);
    const found = moves.map(m => ({ m, o: this.object(m.ref) }));
    if (
      !dest ||
      !found.length ||
      found.some(f => f.o?.inline.kind !== 'anchor' || !this.inBody(f.m.ref))
    )
      return [];
    const placed = found.map(({ m, o }) => {
      const { para, inline } = o!;
      para.inlines.splice(para.inlines.indexOf(inline), 1);
      this.normalize(para);
      this.touch(para);
      return reparseObject(moved(inline.run, m.x, m.y), inline);
    });
    dest.inlines.splice(
      this.boundary(dest, Math.min(target.off, paragraphLength(dest))),
      0,
      ...placed
    );
    this.touch(dest);
    this.quietChange();
    return placed.map(i => ({ pid: dest.id, index: dest.inlines.indexOf(i) }));
  }

  removeObject(ref: ObjectRef) {
    const o = this.object(ref);
    if (!o) return;
    this.record('');
    o.para.inlines.splice(ref.index, 1);
    this.normalize(o.para);
    this.touch(o.para);
    this.markPartOf(o.para);
    for (const k of ['anchor', 'focus'] as const) {
      const pos = this.sel[k];
      if (pos.pid === o.para.id) pos.off = Math.min(pos.off, paragraphLength(o.para));
    }
    this.quietChange();
  }

  // ---- tables ----

  /** The table cell holding the caret. */
  cellAt(pos: Pos = this.sel.focus): CellRef | null {
    this.reindex();
    return this.cells.get(pos.pid) ?? null;
  }

  private tableEdit(fn: (ref: CellRef, other: CellRef) => boolean | void) {
    if (this.acrossTargets(() => this.tableEdit(fn))) return;
    const ref = this.cellAt();
    if (!ref) return;
    const other = this.cellAt(this.sel.anchor);
    this.record('');
    const keep = fn(ref, other?.table === ref.table ? other : ref);
    // Table layouts are cached by their paragraphs' revisions, so any table change touches them.
    if (keep === false) this.removeTable(ref.table);
    else this.touchTable(ref.table);
    this.afterStructure();
  }

  private removeTable(t: Table) {
    this.reindex();
    const entry = this.tables.get(t.id)!;
    const i = entry.list.indexOf(t);
    entry.list.splice(i, 1);
    if (!entry.list.some(b => b.type === 'p')) entry.list.splice(i, 0, newParagraph());
  }

  /** Puts the caret back on a live paragraph after blocks were removed. */
  private afterStructure() {
    this.invalidateUndoWeight();
    const focus = this.byId.get(this.sel.focus.pid);
    const rank = this.ranks?.get(this.sel.focus.pid) ?? (focus ? this.order.indexOf(focus) : -1);
    this.indexValid = false;
    const list = this.paragraphs();
    const alive = (pos: Pos) => this.byId.has(pos.pid);
    if (!alive(this.sel.focus) || !alive(this.sel.anchor)) {
      const p = list[Math.min(Math.max(rank, 0), list.length - 1)];
      this.moveCaret({ pid: p.id, off: 0 });
    }
    this.onChange(true);
  }

  insertTable(rows: number, cols: number) {
    this.placeTable((bidi, width) => newTable(rows, cols, width, bidi));
  }

  /** One of the Quick Tables, in Arabic in a right-to-left paragraph and in English otherwise. */
  insertQuickTable(kind: QuickTable, now = new Date()) {
    this.placeTable((bidi, width) =>
      quickTable(kind, bidi ? TableLang.Ar : TableLang.En, width, now)
    );
  }

  /** A signature line block where a table would go; the caret lands on its line. */
  insertSignatureLine(spec: SignatureLineSpec) {
    this.placeTable(() => signatureLineTable(spec));
  }

  /** Puts a table built for the caret paragraph's direction and the text width where insertTable would. */
  private placeTable(build: (bidi: boolean, width: number) => Table) {
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    const p = this.para(this.sel.focus.pid);
    this.reindex();
    const at = this.placeOf(p.id)!;
    const table = build(!!this.doc.styles.para(p.pPr).bidi, this.doc.contentWidthTwips());
    const empty = !paragraphLength(p) && !child(p.pPr, 'sectPr');
    at.list.splice(empty ? at.index : at.index + 1, empty ? 1 : 0, table);
    const tail = empty ? p : newParagraph(p.pPr ? withProp(p.pPr, 'pPr', 'sectPr', null) : null);
    if (!(at.list[at.list.indexOf(table) + 1]?.type === 'p'))
      at.list.splice(at.list.indexOf(table) + 1, 0, tail);
    this.indexValid = false;
    const first = table.rows[0].cells[0].blocks[0];
    this.moveCaret({ pid: first.id, off: 0 });
    this.onChange(true);
  }

  /** The caret paragraph's drop cap paragraph and the paragraph it belongs to, either one holding the caret. */
  private dropCapPair(): { cap: Paragraph | null; text: Paragraph | null; list: Block[] } {
    this.reindex();
    const p = this.para(this.sel.focus.pid);
    const { list, index } = this.placeOf(p.id)!;
    if (isDropCap(p)) {
      const next = list[index + 1];
      return { cap: p, text: next?.type === 'p' ? next : null, list };
    }
    const prev = list[index - 1];
    return { cap: isDropCap(prev) ? prev : null, text: p, list };
  }

  /** The drop cap of the caret paragraph, as the Drop Cap dialog shows it. */
  dropCapAt(): DropCapSpec {
    const { cap } = this.dropCapPair();
    return cap ? dropCapSpec(cap) : NO_DROP_CAP;
  }

  /**
   * Word's Drop Cap: the paragraph's first letter goes into a framePr paragraph of its own before
   * it, sized to drop the given lines; 'none' puts the letter back. False when nothing changed.
   */
  setDropCap(spec: DropCapSpec): boolean {
    const { cap, text, list } = this.dropCapPair();
    if (!text || this.cellAt({ pid: text.id, off: 0 }) || (!cap && spec.mode === DropCapMode.None))
      return false;
    const trial = { ...text, inlines: text.inlines.map(i => ({ ...i })) };
    if (cap) foldDropCap(cap, trial);
    const next = makeDropCap(
      trial,
      spec,
      this.doc.styles.run(trial.inlines.find(i => i.kind === 'text')?.rPr ?? null, text.pPr).size
    );
    if (!next && spec.mode !== DropCapMode.None) return false;
    this.record('');
    if (cap) list.splice(list.indexOf(cap), 1);
    text.inlines = trial.inlines;
    if (next) list.splice(list.indexOf(text), 0, next);
    this.normalize(text);
    this.touch(text);
    this.indexValid = false;
    this.moveCaret({ pid: text.id, off: 0 });
    this.onChange(true);
    return true;
  }

  /**
   * Puts whole blocks at the caret: an empty paragraph there gives way to them, otherwise they go
   * before or after its paragraph, split at the caret first. With `page` they start a page of their
   * own and what follows starts the next one; pages are refused in tables and headers.
   */
  insertBlocks(blocks: Block[], page = false): boolean {
    if (!blocks.length || (page && (this.story || this.cellAt()))) return false;
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    const pos = this.sel.focus;
    if (pos.off > 0 && pos.off < paragraphLength(this.para(pos.pid))) this.splitAtCaret();
    const p = this.para(this.sel.focus.pid);
    this.reindex();
    const at = this.placeOf(p.id)!;
    const empty = !paragraphLength(p) && !child(p.pPr, 'sectPr');
    const index = empty || this.sel.focus.off === 0 ? at.index : at.index + 1;
    at.list.splice(index, empty ? 1 : 0, ...blocks);
    const first = blocks[0];
    const last = blocks[blocks.length - 1];
    let next = at.list[index + blocks.length];
    if (page) {
      if (index > 0 && first.type === 'p')
        setPPr(first, withProp(first.pPr, 'pPr', 'pageBreakBefore', make('pageBreakBefore')));
      if (next?.type === 'p') {
        setPPr(next, withProp(next.pPr, 'pPr', 'pageBreakBefore', make('pageBreakBefore')));
        this.touch(next);
      } else if (next && last.type === 'p')
        last.inlines.push({ kind: 'break', breakType: 'page', rPr: null, wrap: null });
    }
    if (last.type !== 'p' && next?.type !== 'p') {
      next = newParagraph();
      at.list.splice(index + blocks.length, 0, next);
    }
    this.indexValid = false;
    this.moveCaret(
      last.type === 'p' ? { pid: last.id, off: paragraphLength(last) } : { pid: next!.id, off: 0 }
    );
    this.onChange(true);
    return true;
  }

  /** The paragraphs Convert Text to Table would take: the selected ones, side by side outside tables, or null. */
  textToTableSource(): Paragraph[] | null {
    const [a, b] = this.ordered();
    this.reindex();
    if (this.cellAt(a) || this.cellAt(b)) return null;
    const from = this.placeOf(a.pid)!;
    const to = this.placeOf(b.pid)!;
    if (from.list !== to.list) return null;
    const blocks = from.list.slice(from.index, to.index + 1);
    if (blocks.some(x => x.type !== 'p' || isDropCap(x))) return null;
    return blocks as Paragraph[];
  }

  /** Word's Convert Text to Table: the selected paragraphs become one table of `cols` columns. */
  convertTextToTable(sep: Separator, cols: number): boolean {
    const paras = this.textToTableSource();
    if (!paras) return false;
    this.record('');
    const { list } = this.placeOf(paras[0].id)!;
    const index = list.indexOf(paras[0]);
    const last = paras[paras.length - 1];
    const table = textToTable(
      paras,
      sep,
      Math.max(1, Math.round(cols)),
      this.doc.contentWidthTwips(),
      !!this.doc.styles.para(paras[0].pPr).bidi
    );
    list.splice(index, paras.length, table);
    // A section break on the last paragraph stays on an empty paragraph after the table.
    const after = list[index + 1];
    if (child(last.pPr, 'sectPr') || after?.type !== 'p')
      list.splice(index + 1, 0, newParagraph(child(last.pPr, 'sectPr') ? last.pPr : null));
    this.indexValid = false;
    const first = [...walkParagraphs([table])][0];
    this.moveCaret({ pid: first.id, off: 0 });
    this.onChange(true);
    return true;
  }

  /** Word's Convert Table to Text: the table at the caret becomes paragraphs, cells joined by the separator. */
  convertTableToText(sep: Separator): boolean {
    const ref = this.cellAt();
    if (!ref) return false;
    this.record('');
    this.reindex();
    const { list } = this.tables.get(ref.table.id)!;
    const paras = tableToText(ref.table, sep);
    if (!paras.length) paras.push(newParagraph());
    list.splice(list.indexOf(ref.table), 1, ...paras);
    paras.forEach(p => this.normalize(p));
    this.indexValid = false;
    this.moveCaret({ pid: paras[0].id, off: 0 });
    this.onChange(true);
    return true;
  }

  /** Copies of the top-level blocks the selection covers, its first and last paragraphs cut at its ends. */
  selectedBlocks(): Block[] {
    const [a, b] = this.ordered();
    const from = this.topIndexOf(this.blocks, a.pid);
    const to = this.topIndexOf(this.blocks, b.pid);
    if (from < 0 || to < 0) return [];
    const out = this.blocks.slice(from, to + 1).map(x => duplicateBlock(x));
    for (const p of walkParagraphs(out)) {
      p.shell = freshShell(p.shell);
      setPPr(p, withProp(p.pPr, 'pPr', 'sectPr', null));
    }
    const head = out[0];
    const tail = out[out.length - 1];
    if (tail.type === 'p' && this.blocks[to].type === 'p')
      this.removeRange(tail, b.off, paragraphLength(tail));
    if (head.type === 'p' && this.blocks[from].type === 'p') this.removeRange(head, 0, a.off);
    return out;
  }

  /** The paragraphs of a new table of contents over the body's headings, for building a page around it. */
  tocBlocks(pageOf: (p: Paragraph) => number): Paragraph[] {
    return this.tocParagraphs(' TOC \\o "1-3" \\h \\z \\u ', pageOf);
  }

  rowInsert(after: boolean) {
    this.tableEdit(r => {
      const at = insertRow(r.table, r.rowIndex, after);
      if (this.tracking) {
        const row = r.table.rows[at];
        row.trPr = withProp(row.trPr, 'trPr', 'ins', revisionElement('ins', this.author));
      }
    });
  }

  rowDelete() {
    this.tableEdit(r => {
      if (!this.tracking) return deleteRow(r.table, r.rowIndex);
      const row = r.table.rows[r.rowIndex];
      row.trPr = withProp(row.trPr, 'trPr', 'del', revisionElement('del', this.author));
      this.touchTable(r.table);
      return true;
    });
  }
  columnInsert(after: boolean) {
    this.tableEdit(r => insertColumn(r.table, r.grid, after));
  }
  columnDelete() {
    this.tableEdit(r => deleteColumn(r.table, r.grid));
  }
  tableDelete() {
    this.tableEdit(() => false);
  }
  merge() {
    this.tableEdit((r, o) => {
      const cell = mergeCells(r.table, r.rowIndex, r.grid, o.rowIndex, o.grid);
      const first = cell && [...walkParagraphs(cell.blocks)][0];
      if (first) this.moveCaret({ pid: first.id, off: 0 });
    });
  }
  unmerge() {
    this.tableEdit(r => unmergeCell(r.table, r.rowIndex, r.grid));
  }
  cellSplit() {
    this.tableEdit(r => splitCell(r.table, r.rowIndex, r.grid));
  }
  tableDirection() {
    this.tableEdit(r => setTableBidi(r.table, !isTableBidi(r.table)));
  }
  /** What is tidied as the user types; the shell sets it from the AutoCorrect options. */
  autoCorrect: AutoCorrectOptions = NO_AUTOCORRECT;
  private lastCorrection: { pid: number; end: number; rev: number; original: string; length: number } | null = null;

  /**
   * Tidies the character just typed at the caret: curly quotes, the replacement table, a capital at
   * the start of a sentence, a list from "* " or "1. ", a link from a typed address. Backspace right
   * after puts back what was typed (undoAutoCorrect).
   */
  autoCorrectTyped(typed: string) {
    if (typed.length !== 1 || !this.collapsed || this.isTracking) return;
    const { pid, off } = this.sel.focus;
    const p = this.para(pid);
    const text = paragraphText(p);
    const before = text.slice(0, off);
    const o = this.autoCorrect;
    this.lastCorrection = null;
    const edit = correctTyped(before, o);
    if (edit) {
      const start = off - edit.remove;
      const original = before.slice(start);
      this.setSelection({ pid, off: start }, { pid, off });
      this.insertText(edit.insert, '');
      this.lastCorrection = { pid, end: start + edit.insert.length, rev: this.para(pid).rev, original, length: edit.insert.length };
      return;
    }
    if (o.lists && typed === ' ' && before.length === text.length) {
      const kind = listMarker(before);
      if (kind && !child(p.pPr, 'numPr')) {
        this.setSelection({ pid, off: 0 }, { pid, off });
        this.deleteSelection();
        this.toggleList(kind);
        return;
      }
    }
    if (o.links && /\s/.test(typed)) this.linkAddressBefore(pid, before.slice(0, -1), off);
  }

  /** Makes a web address that ends at the caret a link, as Enter is pressed after it. */
  autoLinkBeforeCaret() {
    if (!this.autoCorrect.links || !this.collapsed || this.isTracking) return;
    const { pid, off } = this.sel.focus;
    this.linkAddressBefore(pid, paragraphText(this.para(pid)).slice(0, off), off);
  }

  private linkAddressBefore(pid: number, head: string, caret: number) {
    const hit = addressRange(head);
    if (!hit) return;
    this.setSelection({ pid, off: hit.start }, { pid, off: hit.end });
    this.setLink(hit.url);
    this.setSelection({ pid, off: caret });
  }

  /** Puts back the text an automatic correction replaced, when the caret is still right after it. */
  undoAutoCorrect(): boolean {
    const last = this.lastCorrection;
    this.lastCorrection = null;
    if (!last || !this.collapsed) return false;
    const { pid, off } = this.sel.focus;
    if (pid !== last.pid || off !== last.end || !this.byId.has(pid) || this.para(pid).rev !== last.rev) return false;
    this.setSelection({ pid, off: off - last.length }, { pid, off });
    this.insertText(last.original, '');
    return true;
  }

  /** Rows the selection covers in the table at the caret, as first and last index. */
  private rowSpan(r: CellRef, o: CellRef): [number, number] {
    return [Math.min(r.rowIndex, o.rowIndex), Math.max(r.rowIndex, o.rowIndex)];
  }

  /** Selects the row, the column or the whole table around the caret's cell, as Word's Select menu does. */
  tableSelect(what: 'row' | 'column' | 'table'): boolean {
    const ref = this.cellAt();
    if (!ref) return false;
    const rows = ref.table.rows;
    const edge = (rowIndex: number, pick: (s: CellSlot[]) => CellSlot | undefined) => {
      const slot = pick(rowSlots(rows[rowIndex]));
      return slot ? paragraphList(slot.cell.blocks) : [];
    };
    const at = (g: number) => (s: CellSlot[]) => s.find(x => x.start <= g && g < x.start + x.span);
    const first = (s: CellSlot[]) => s[0];
    const last = (s: CellSlot[]) => s[s.length - 1];
    const [top, bottom] = what === 'row' ? [ref.rowIndex, ref.rowIndex] : [0, rows.length - 1];
    const from = edge(top, what === 'column' ? at(ref.grid) : first);
    const to = edge(bottom, what === 'column' ? at(ref.grid) : last);
    if (!from.length || !to.length) return false;
    this.setSelection(
      { pid: from[0].id, off: 0 },
      { pid: to[to.length - 1].id, off: paragraphLength(to[to.length - 1]) }
    );
    this.onChange(false);
    return true;
  }

  /** Selects every cell of a table, as a click on its corner handle does. */
  selectWholeTable(id: number): boolean {
    const t = this.table(id);
    const first = t && walkParagraphs([t]).next().value;
    if (!first) return false;
    this.setSelection({ pid: first.id, off: 0 });
    return this.tableSelect('table');
  }

  /** The table whose every cell the selection covers, from its first paragraph's start to its last one's end. */
  selectedWholeTable(): Table | null {
    if (this.collapsed) return null;
    const a = this.cellAt(this.sel.anchor);
    const f = this.cellAt(this.sel.focus);
    if (!a || !f || a.table !== f.table) return null;
    const paras = [...walkParagraphs([a.table])];
    const first = paras[0];
    const last = paras[paras.length - 1];
    const starts = (p: Pos) => p.pid === first.id && p.off === 0;
    const ends = (p: Pos) => p.pid === last.id && p.off === paragraphLength(last);
    const { anchor, focus } = this.sel;
    return (starts(anchor) && ends(focus)) || (starts(focus) && ends(anchor)) ? a.table : null;
  }

  /** Puts the caret in the cell of a table's row that covers grid column `grid` (its last cell when none does). */
  private caretInCell(id: number, row: number, grid: number): boolean {
    const tableRow = this.table(id)?.rows[row];
    if (!tableRow) return false;
    const slots = rowSlots(tableRow);
    const slot = slots.find(x => x.start <= grid && grid < x.start + x.span) ?? slots[slots.length - 1];
    const first = slot && paragraphList(slot.cell.blocks)[0];
    if (!first) return false;
    this.setSelection({ pid: first.id, off: 0 });
    return true;
  }

  /** Selects a row of a table by its index, as a click beside the row does. */
  selectTableRow(id: number, row: number): boolean {
    return this.caretInCell(id, row, 0) && this.tableSelect('row');
  }

  /** Selects a column of a table by its grid column, as a click above the column does. */
  selectTableColumn(id: number, grid: number): boolean {
    return this.caretInCell(id, 0, grid) && this.tableSelect('column');
  }

  /** Adds a row after a row of a table, as the plus mark at the row's edge does. */
  insertTableRowAfter(id: number, row: number) {
    if (this.caretInCell(id, row, 0)) this.rowInsert(true);
  }

  /** Adds a column after a grid column of a table, as the plus mark at the column's edge does. */
  insertTableColumnAfter(id: number, grid: number) {
    if (this.caretInCell(id, 0, grid)) this.columnInsert(true);
  }

  /** Sizes a table's columns to their text, keeping its width, as a double click on a column border does. */
  autoFitTable(id: number) {
    const t = this.table(id);
    if (!t) return;
    this.record('');
    optimalColumns(t);
    this.touchTable(t);
    this.quietChange();
  }

  /**
   * Scales a table as its corner handle does, as one undo step: every column by `fx`, and the rows
   * by `fy`. `drawn.width` is the table's drawn width in twips, which the columns scale from when
   * given, since a table can be drawn narrower than its grid. `drawn.heights` are drawn row heights
   * in twips by row index, which rows grow from when stretched taller than their set height.
   */
  scaleTable(id: number, fx: number, fy = 1, drawn: { width?: number; heights?: readonly (number | undefined)[] } = {}): boolean {
    const t = this.table(id);
    const grid = t ? gridOf(t) : [];
    if (!t || !grid.length || !(fx > 0) || !(fy > 0) || (fx === 1 && fy === 1)) return false;
    this.record('');
    if (fx !== 1) {
      const total = grid.reduce((a, b) => a + b, 0) || 1;
      const target = (drawn.width && drawn.width > 0 ? drawn.width : total) * fx;
      setGrid(
        t,
        grid.map(w => (w / total) * target)
      );
      setTableWidth(t, { mode: WidthMode.Absolute, value: target });
    }
    if (fy !== 1)
      t.rows.forEach((row, i) => {
        const set = rowHeightOf(row);
        const base = fy > 1 ? Math.max(set.twips, drawn.heights?.[i] ?? 0) : set.twips;
        if (base > 0)
          setRowHeights(t, i, i, { rule: set.rule === HeightRule.Exact ? HeightRule.Exact : HeightRule.AtLeast, twips: base * fy });
      });
    this.touchTable(t);
    this.quietChange();
    return true;
  }

  /**
   * Moves a table as a drag of its move handle does, as one undo step: `by` twips towards its end
   * side (rightwards in a left-to-right table), and, with `to`, before or after a paragraph outside
   * it. A table that is not aligned to the start becomes so, standing where `drawn` (its drawn start
   * edge, in twips from the page's start edge) puts it when it lies in the body. False when nothing
   * changes, or when `to` is not a place the table may go (see canMoveTable).
   */
  moveTable(id: number, change: { by?: number; drawn?: number; to?: { pid: number; after: boolean } }): boolean {
    const t = this.table(id);
    const entry = this.tables.get(id);
    if (!t || !entry) return false;
    const land = change.to ? this.tableLanding(id, change.to.pid, change.to.after) : null;
    if (change.to && !land) return false;
    let indent = tableIndent(t);
    if (tableAlign(t) !== TableAlign.Start) {
      indent = 0;
      if (change.drawn !== undefined && entry.list === this.doc.body) {
        const first = walkParagraphs([t]).next().value;
        const page = this.pageGeometry(first ? this.sectionSource(first.id) : null);
        indent = change.drawn - (isTableBidi(t) ? page.right : page.left);
      }
    }
    const nextIndent = Math.max(0, Math.round(indent + (change.by ?? 0)));
    const shifts = nextIndent !== tableIndent(t) || tableAlign(t) !== TableAlign.Start;
    if (!land?.target && !shifts) return false;
    this.record('');
    if (shifts) {
      setTableAlign(t, TableAlign.Start);
      setTableIndent(t, nextIndent);
    }
    if (land?.target) {
      entry.list.splice(entry.list.indexOf(t), 1);
      entry.list.splice(entry.list.indexOf(land.target) + (change.to!.after ? 1 : 0), 0, t);
      this.indexValid = false;
    }
    this.touchTable(t);
    this.quietChange();
    return true;
  }

  /**
   * Whether a body table may move before or after a body paragraph outside it: the table must not
   * end up last in the body, which closes with a paragraph, nor against another table, which Word
   * would join to it. Its own place counts as allowed.
   */
  /** A copy of a table, with identities of its own, to hold on the clipboard; null for an unknown table. */
  tableCopy(id: number): Table | null {
    const t = this.table(id);
    return t ? freshTableCopy(t) : null;
  }

  /** Inserts a copy of a held table at the caret, as Insert Table places a new one, as one undo step. */
  pasteTable(t: Table) {
    this.placeTable(() => freshTableCopy(t));
  }

  /** The selected cells as a table of their own, when the selection spans two or more cells of one table. */
  selectedCellBlock(): Table | null {
    if (this.collapsed) return null;
    const a = this.cellAt(this.sel.anchor);
    const f = this.cellAt(this.sel.focus);
    if (!a || !f || a.table !== f.table || a.cell === f.cell) return null;
    const rows: [number, number] = [Math.min(a.rowIndex, f.rowIndex), Math.max(a.rowIndex, f.rowIndex)];
    return cellBlock(a.table, rows, [Math.min(a.grid, f.grid), Math.max(a.grid, f.grid)]);
  }

  /**
   * Pastes a held table's cells over the cells from the caret's cell, or from the top left of the
   * selected cells, as one undo step. False outside a table.
   */
  pasteCells(source: Table): boolean {
    const f = this.cellAt();
    if (!f) return false;
    const a = this.cellAt(this.sel.anchor);
    const corner = a?.table === f.table ? a : f;
    this.record('');
    const filled = overwriteCells(f.table, Math.min(f.rowIndex, corner.rowIndex), Math.min(f.grid, corner.grid), freshTableCopy(source));
    this.touchTable(f.table);
    this.indexValid = false;
    const first = filled[0] && paragraphList(filled[0].blocks)[0];
    if (!first) {
      this.afterStructure();
      return true;
    }
    this.reindex();
    this.moveCaret({ pid: first.id, off: 0 });
    this.onChange(true);
    return true;
  }

  /**
   * Inserts a copy of `source` (by default the table itself) right after a table, with an empty
   * paragraph between them so they stay two tables, as one undo step. False for an unknown table.
   */
  insertTableAfter(id: number, source?: Table): boolean {
    const t = this.table(id);
    const entry = this.tables.get(id);
    if (!t || !entry) return false;
    this.record('');
    const copy = freshTableCopy(source ?? t);
    const at = entry.list.indexOf(t) + 1;
    entry.list.splice(at, 0, newParagraph(), copy);
    if (entry.list[at + 2]?.type !== 'p') entry.list.splice(at + 2, 0, newParagraph());
    this.indexValid = false;
    const first = walkParagraphs([copy]).next().value!;
    this.moveCaret({ pid: first.id, off: 0 });
    this.onChange(true);
    return true;
  }

  canMoveTable(id: number, pid: number, after: boolean): boolean {
    return this.tableLanding(id, pid, after) !== null;
  }

  /** Where a moved table lands: beside `target`, or where it stands (no target); null when it may not go there. */
  private tableLanding(id: number, pid: number, after: boolean): { target?: Block } | null {
    const t = this.table(id);
    const body = this.doc.body;
    const at = this.placeOf(pid);
    if (!t || this.tables.get(id)?.list !== body || !at || at.list !== body || at.index < 0) return null;
    const target = body[at.index];
    const rest = body.filter(b => b !== t);
    const i = rest.indexOf(target) + (after ? 1 : 0);
    if (i >= rest.length || rest[i - 1]?.type === 'tbl' || rest[i]?.type === 'tbl') return null;
    return i === body.indexOf(t) ? {} : { target };
  }

  /** Deletes a table whole, wherever the caret is. */
  removeTableById(id: number) {
    const t = this.table(id);
    const first = t && walkParagraphs([t]).next().value;
    if (!first) return;
    this.setSelection({ pid: first.id, off: 0 });
    this.tableDelete();
  }

  /** Makes the columns of the table equally wide, or the selected rows (all rows when one) equally tall. */
  tableDistribute(what: 'columns' | 'rows') {
    this.tableEdit((r, o) => {
      if (what === 'columns') return distributeColumns(r.table);
      const [a, b] = this.rowSpan(r, o);
      if (a === b) distributeRows(r.table);
      else distributeRows(r.table, a, b);
    });
  }

  /** Sizes the columns to their text, keeping the table's width. */
  tableAutoFit() {
    this.tableEdit(r => optimalColumns(r.table));
  }

  /** Aligns the table in the text area and moves it in from the margin. */
  tableAlignment(align: TableAlign) {
    this.tableEdit(r => {
      setTableAlign(r.table, align);
      if (align !== TableAlign.Start) setTableIndent(r.table, 0);
    });
  }

  /** Moves the table in from the margin by `delta` twips; it keeps to the start side while indented. */
  tableIndentBy(delta: number) {
    this.tableEdit(r => {
      setTableAlign(r.table, TableAlign.Start);
      setTableIndent(r.table, tableIndent(r.table) + delta);
    });
  }

  /** Sets the border of chosen sides, diagonals included, of the selected cells, and optionally their shading, as one undo step. */
  tableCellLook(spec: { borders?: CellBorderSpec; shade?: string | null }) {
    this.tableEdit((r, o) =>
      this.eachSelectedCell(r, o, cell => {
        if (spec.borders) setCellBorders(cell, spec.borders);
        if (spec.shade !== undefined) setCellShade(cell, spec.shade);
      })
    );
  }

  /** Changes the table at the caret through `fn` as one undo step. */
  restyleTable(fn: (t: Table) => void) {
    this.tableEdit(r => fn(r.table));
  }

  /** Gives the table at the caret a gallery style and/or look options as one undo step. */
  tableStyleLook(spec: { style?: string | null; look?: TableLookOptions }) {
    if (this.acrossTargets(() => this.tableStyleLook(spec))) return;
    const ref = this.cellAt();
    if (!ref) return;
    this.group(() => {
      if (spec.style) this.doc.editDefs(d => ensureTableStyle(d.styles(), spec.style!));
      this.tableEdit(r => {
        if (spec.style !== undefined) setTableStyleId(r.table, spec.style);
        if (spec.look) writeTableLook(r.table, spec.look);
        else if (spec.style) settleTableLook(r.table);
      });
    });
  }

  /** Turns the text of the selected cells: across, down (tbRl) or up (btLr). */
  tableTextDirection(dir: 'lrTb' | 'tbRl' | 'btLr') {
    this.tableEdit((r, o) => this.eachSelectedCell(r, o, cell => setCellDirection(cell, dir)));
  }

  /** Lets the selected rows break across pages, or keeps each on one page. */
  tableRowsBreak(allow: boolean) {
    this.tableEdit((r, o) => {
      const [a, b] = this.rowSpan(r, o);
      setRowsBreak(r.table, a, b, allow);
    });
  }

  /** Repeats the selected rows at the top of every page, or stops repeating them when all already do. */
  tableHeaderRows() {
    this.tableEdit((r, o) => {
      const [a, b] = this.rowSpan(r, o);
      const all = r.table.rows
        .slice(a, b + 1)
        .every(row => onOff(child(row.trPr, 'tblHeader')) === true);
      setHeaderRows(r.table, a, b, !all);
    });
  }

  /** The preferred width of the table at the caret and the height of the first selected row, for the Table size dialog. */
  tableSizeInfo(): { width: TableWidth; height: RowHeight; rows: number } | null {
    const ref = this.cellAt();
    if (!ref) return null;
    const other = this.cellAt(this.sel.anchor);
    const [a, b] = this.rowSpan(ref, other?.table === ref.table ? other : ref);
    return { width: tableWidth(ref.table), height: rowHeightOf(ref.table.rows[a]), rows: b - a + 1 };
  }

  /** Sets the preferred width of the table and the height of the selected rows, as one undo step. */
  setTableSize(width: TableWidth, height: RowHeight) {
    this.tableEdit((r, o) => {
      const [a, b] = this.rowSpan(r, o);
      setTableWidth(r.table, width);
      setRowHeights(r.table, a, b, height);
    });
  }

  /** Cuts the table above the caret's row into two tables with a paragraph between them. */
  tableSplit(): boolean {
    const ref = this.cellAt();
    if (!ref || ref.rowIndex === 0) return false;
    const entry = this.tables.get(ref.table.id);
    const lower = entry && splitTableAt(ref.table, ref.rowIndex, newId());
    if (!entry || !lower) return false;
    this.record('');
    entry.list.splice(entry.list.indexOf(ref.table) + 1, 0, newParagraph(), lower);
    this.touchTable(ref.table);
    this.touchTable(lower);
    this.afterStructure();
    return true;
  }

  /** Joins the table with the one below it, when only an empty paragraph lies between and the columns match. */
  tableMergeNext(): boolean {
    const ref = this.cellAt();
    const entry = ref && this.tables.get(ref.table.id);
    if (!ref || !entry) return false;
    const i = entry.list.indexOf(ref.table);
    const gap = entry.list[i + 1];
    const between = gap?.type === 'p' && paragraphLength(gap) === 0 ? 1 : 0;
    const next = entry.list[i + 1 + between];
    if (next?.type !== 'tbl' || !mergeTables(ref.table, next)) return false;
    this.record('');
    entry.list.splice(i + 1, between + 1);
    this.touchTable(ref.table);
    this.afterStructure();
    return true;
  }

  /** What the Sort dialog needs of the table at the caret: its grid columns, the caret's column and whether row 1 repeats as a heading. */
  tableSortInfo(): { columns: number; column: number; heading: boolean; sortable: boolean } | null {
    const ref = this.cellAt();
    if (!ref) return null;
    const rows = ref.table.rows;
    return {
      columns: gridOf(ref.table).length,
      column: ref.grid,
      heading: onOff(child(rows[0]?.trPr ?? null, 'tblHeader')) === true,
      sortable: rowsAreIndependent(rows),
    };
  }
  /** Orders the rows of the table at the caret by one column, as one undo step; false when nothing could move. */
  tableSort(spec: TableSortSpec): boolean {
    const info = this.tableSortInfo();
    if (!info || !info.sortable) return false;
    this.tableEdit(r => {
      sortRows(r.table, spec);
    });
    return true;
  }
  headerRow() {
    this.tableEdit(r => toggleHeaderRow(r.table, r.rowIndex));
  }
  tableBorders(on: boolean) {
    this.tableEdit(r => setTableBorders(r.table, on));
  }

  /** Shades every cell in the rectangle between the anchor and focus cells. */
  shade(fill: string | null) {
    this.tableEdit((r, o) => this.eachSelectedCell(r, o, cell => setCellShade(cell, fill)));
  }

  /**
   * Word's Table Properties for the table at the caret: its borders, and the vertical alignment
   * and shading of the selected cells, as one undo step. Settings left undefined stay as they are.
   */
  tableProperties(p: {
    borders?: TableBorderSpec;
    vAlign?: 'top' | 'center' | 'bottom';
    shade?: string | null;
  }) {
    this.tableEdit((r, o) => {
      if (p.borders) setTableBorderSpec(r.table, p.borders);
      this.eachSelectedCell(r, o, cell => {
        if (p.vAlign) setCellVAlign(cell, p.vAlign);
        if (p.shade !== undefined) setCellShade(cell, p.shade);
      });
    });
  }

  /** The table at the caret as the Table properties dialog shows it, or null outside tables. */
  tableInfo(): {
    borders: TableBorderSpec;
    vAlign: 'top' | 'center' | 'bottom';
    shade: string | null;
  } | null {
    const ref = this.cellAt();
    if (!ref) return null;
    const v = attr(child(ref.cell.tcPr, 'vAlign'), 'val');
    const fill = attr(child(ref.cell.tcPr, 'shd'), 'fill');
    return {
      borders: tableBorderSpec(ref.table),
      vAlign: v === 'center' || v === 'bottom' ? v : 'top',
      shade: fill && fill !== 'auto' ? fill : null,
    };
  }

  private eachSelectedCell(r: CellRef, o: CellRef, fn: (cell: CellRef['cell']) => void) {
    const [top, bottom] = [Math.min(r.rowIndex, o.rowIndex), Math.max(r.rowIndex, o.rowIndex)];
    const [left, right] = [Math.min(r.grid, o.grid), Math.max(r.grid, o.grid)];
    for (let i = top; i <= bottom; i++) {
      for (const s of rowSlots(r.table.rows[i]))
        if (s.start >= left && s.start <= right) fn(s.cell);
    }
  }

  private touchTable(t: Table) {
    for (const p of walkParagraphs([t])) this.touch(p);
  }

  /** A change made away from the caret, such as a drag, must not scroll back to the caret. */
  private quietChange() {
    this.keepScroll = true;
    this.onChange(true);
    this.keepScroll = false;
  }

  table(id: number): Table | null {
    this.reindex();
    return this.tables.get(id)?.table ?? null;
  }

  /** Starts a border drag: one undo step, and widths measured from the state at the start. */
  beginResize(id: number): number[] {
    this.record('');
    return gridOf(this.table(id)!);
  }

  /**
   * A tick of a column border drag. With `cells` false only the grid changes, which is all layout
   * reads; the drag then ends with `endResize`, which writes the cell widths once.
   */
  dragColumn(id: number, base: number[], g: number, delta: number, cells = true, alone = false) {
    const t = this.table(id)!;
    resizeColumn(t, base, g, delta, cells, alone);
    this.touchTable(t);
    this.quietChange();
  }

  /** The end of a column drag that left the cell widths alone: writes them from the grid. */
  endResize(id: number) {
    const t = this.table(id)!;
    setCellWidths(t, gridOf(t));
    this.quietChange();
  }

  dragRow(id: number, index: number, twips: number) {
    setRowHeight(this.table(id)!.rows[index], twips);
    this.touchTable(this.table(id)!);
    this.quietChange();
  }

  /** Tab moves between cells and adds a row after the last one. Returns false outside tables. */
  tabCell(back: boolean): boolean {
    const ref = this.cellAt();
    if (!ref) return false;
    const t = ref.table;
    let row = t.rows[ref.rowIndex]?.cells.includes(ref.cell)
      ? ref.rowIndex
      : t.rows.findIndex(r => r.cells.includes(ref.cell));
    let col = row < 0 ? -1 : t.rows[row].cells.indexOf(ref.cell);
    const step = () => {
      col += back ? -1 : 1;
      while (row >= 0 && row < t.rows.length && (col < 0 || col >= t.rows[row].cells.length)) {
        row += back ? -1 : 1;
        if (row >= 0 && row < t.rows.length) col = back ? t.rows[row].cells.length - 1 : 0;
      }
    };
    const at = () => (row >= 0 && row < t.rows.length ? t.rows[row].cells[col] : undefined);
    if (row < 0) {
      if (back) return true;
      row = 0;
    }
    step();
    for (
      let c = at();
      c && child(c.tcPr, 'vMerge') && attr(child(c.tcPr, 'vMerge'), 'val') !== 'restart';
      c = at()
    )
      step();
    if (row < 0) return true;
    if (row >= t.rows.length) {
      this.record('');
      insertRow(t, t.rows.length - 1, true);
      this.indexValid = false;
      row = t.rows.length - 1;
      col = 0;
    }
    const first = walkParagraphs(t.rows[row].cells[col].blocks).next().value!;
    this.setSelection({ pid: first.id, off: 0 }, { pid: first.id, off: paragraphLength(first) });
    this.onChange(true);
    return true;
  }

  setParagraphStyle(id: string) {
    this.applyPara(pPr => withProp(pPr, 'pPr', 'pStyle', make('pStyle', { val: id })));
  }

  // ---- notes and contents ----

  /** Adds a footnote or endnote reference at the caret and returns its story. */
  insertNote(kind: NoteKind): string {
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const { key, id } = this.doc.createNote(kind, !!this.doc.styles.para(p.pPr).bidi);
    const rPr = withProp(null, 'rPr', 'vertAlign', make('vertAlign', { val: 'superscript' }));
    const run = make('r');
    run.appendChild(rPr!.cloneNode(true));
    run.appendChild(make(`${kind}Reference`, { id }));
    p.inlines.splice(this.boundary(p, pos.off), 0, {
      kind: 'sym',
      run,
      display: '1',
      rPr,
      wrap: null,
    });
    this.touch(p);
    this.moveCaret({ pid: p.id, off: pos.off + 1 });
    this.onChange(true);
    return key;
  }

  /** Body headings in order (Word outline levels or heading styles), for the navigation pane. */
  headings(): { pid: number; level: number; text: string }[] {
    const out: { pid: number; level: number; text: string }[] = [];
    for (const p of walkParagraphs(this.doc.body)) {
      const { level, text } = this.headingInfo(p);
      if (level !== null && text) out.push({ pid: p.id, level, text });
    }
    return out;
  }

  /** The heading the paragraph `pid` falls under (itself when it is one), or null before the first. */
  headingAt(pid: number): number | null {
    if (!this.story && this.paragraphs() && this.byId.has(pid)) {
      const list = this.order;
      for (let i = this.rankOf(pid); i >= 0; i--) {
        const h = this.headingInfo(list[i]);
        if (h.level !== null && h.shown) return list[i].id;
      }
      return null;
    }
    let last: number | null = null;
    for (const p of walkParagraphs(this.doc.body)) {
      const h = this.headingInfo(p);
      if (h.level !== null && h.shown) last = p.id;
      if (p.id === pid) return last;
    }
    return null;
  }

  private headingMemo = new WeakMap<
    Paragraph,
    {
      pPr: Element | null;
      styles: DocxDocument['styles'];
      rev: number;
      inlines: Inline[];
      level: number | null;
      text: string;
      shown: boolean;
    }
  >();

  /** headingLevel and the heading's text, kept per paragraph until its properties, text or the styles change. */
  private headingInfo(p: Paragraph): { level: number | null; text: string; shown: boolean } {
    const styles = this.doc.styles;
    let m = this.headingMemo.get(p);
    if (!m || m.pPr !== p.pPr || m.styles !== styles || m.rev !== p.rev || m.inlines !== p.inlines) {
      const level = this.headingLevel(p);
      const raw = level === null ? '' : paragraphText(p);
      m = {
        pPr: p.pPr,
        styles,
        rev: p.rev,
        inlines: p.inlines,
        level,
        text: raw.replace(/[\t\n￼]/g, ' ').trim(),
        shown: !!raw.trim(),
      };
      this.headingMemo.set(p, m);
    }
    return m;
  }

  headingLevel(p: Paragraph): number | null {
    const a = this.doc.styles.para(p.pPr);
    if (a.outlineLvl !== undefined && a.outlineLvl < 9) return a.outlineLvl;
    const id = this.doc.styles.paragraphStyleId(p.pPr) ?? '';
    const m = /^heading\s*(\d)$/i.exec(this.doc.styles.styles.get(id)?.name ?? id);
    return m ? +m[1] - 1 : null;
  }

  /** Entries of a TOC field: headings, or with \c "Label" the captions of that label (a table of figures). */
  private tocEntries(code: string): { p: Paragraph; level: number; text: string; style: string }[] {
    const figures = switchArg(code, 'c');
    const out: { p: Paragraph; level: number; text: string; style: string }[] = [];
    if (figures !== null) {
      for (const p of walkParagraphs(this.doc.body)) {
        const label = captionLabel(p);
        const text = captionText(p);
        if (label && label.toLowerCase() === figures.toLowerCase() && text)
          out.push({ p, level: 0, text, style: 'TableofFigures' });
      }
      return out;
    }
    const limit = /\\o\s+"\d-(\d)"/.exec(code);
    const max = limit ? +limit[1] : 3;
    for (const h of walkParagraphs(this.doc.body)) {
      const level = this.headingLevel(h);
      const text = paragraphText(h)
        .replace(/[\t\n￼]/g, ' ')
        .trim();
      if (level !== null && level < max && text)
        out.push({ p: h, level, text, style: `TOC${level + 1}` });
    }
    return out;
  }

  private tocParagraphs(
    code: string,
    pageOf: (p: Paragraph) => number,
    leader: TocLeader = TocLeader.Dot
  ): Paragraph[] {
    const stop = String(this.doc.contentWidthTwips());
    const pages = tocShowsPages(code);
    const out: Paragraph[] = [];
    for (const { p: h, level, text, style } of this.tocEntries(code)) {
      let pPr: Element | null = null;
      if (this.doc.styles.styles.has(style))
        pPr = withProp(pPr, 'pPr', 'pStyle', make('pStyle', { val: style }));
      if (pages) {
        const tabs = make('tabs');
        tabs.appendChild(make('tab', { val: 'right', leader, pos: stop }));
        pPr = withProp(pPr, 'pPr', 'tabs', tabs);
      }
      const bidi = !!this.doc.styles.para(h.pPr).bidi;
      if (bidi) pPr = withProp(pPr, 'pPr', 'bidi', make('bidi'));
      if (level) pPr = withProp(pPr, 'pPr', 'ind', make('ind', { left: String(240 * level) }));
      const entry = newParagraph(pPr);
      const rtl = strongDirection(text) === 'rtl' ? setRunFlag(null, ['rtl'], true) : null;
      entry.inlines.push({ kind: 'text', text, rPr: rtl, wrap: null });
      if (pages)
        entry.inlines.push(
          { kind: 'tab', rPr: null, wrap: null },
          { kind: 'text', text: String(pageOf(h)), rPr: null, wrap: null }
        );
      out.push(entry);
    }
    return this.asBlockField(
      code,
      out,
      switchArg(code, 'c') !== null ? 'WORD_EDITOR_NO_CAPTIONS' : 'WORD_EDITOR_NO_HEADINGS'
    );
  }

  /** Wraps result paragraphs in one field spanning them; an empty result says `empty` instead. */
  private asBlockField(code: string, out: Paragraph[], empty: string): Paragraph[] {
    if (!out.length) {
      const p = newParagraph();
      p.inlines.push({
        kind: 'text',
        text: t(empty),
        rPr: setRunFlag(null, ['rtl'], true),
        wrap: null,
      });
      out.push(p);
    }
    const [begin, instr, sep, , end] = fieldInlines(code, '');
    out[0].inlines.unshift(begin, instr, sep);
    out[out.length - 1].inlines.push(end);
    return out;
  }

  /**
 * Puts the paragraphs of a block field before the caret paragraph, or in its place when it is empty.
 * A caret inside another block field's paragraphs places it after that field instead of nested in it.
 */
  private placeBlockField(blocks: Paragraph[]): boolean {
    if (this.story) return false;
    this.record('');
    const p = this.para(this.sel.focus.pid);
    this.reindex();
    const at = this.placeOf(p.id)!;
    let index = at.index;
    if (at.list === this.doc.body) {
      const inside = this.blockFieldRanges(() => true).find(r => index > r.from && index <= r.to);
      if (inside) index = inside.to + 1;
    }
    const replace = index === at.index && !paragraphLength(p) && !child(p.pPr, 'sectPr');
    at.list.splice(index, replace ? 1 : 0, ...blocks);
    this.indexValid = false;
    const first = this.paragraphs()[0];
    if (!this.byId.has(this.sel.focus.pid)) this.moveCaret({ pid: first.id, off: 0 });
    this.onChange(true);
    return true;
  }

  insertToc(
    pageOf: (p: Paragraph) => number,
    code = ' TOC \\o "1-3" \\h \\z \\u ',
    leader: TocLeader = TocLeader.Dot
  ) {
    this.placeBlockField(this.tocParagraphs(code, pageOf, leader));
  }

  /** Word's Automatic Table: a "Table of Contents" title, then the contents field under it. */
  insertTitledToc(pageOf: (p: Paragraph) => number) {
    const arabic = !!this.doc.styles.para(this.para(this.sel.focus.pid).pPr).bidi;
    this.placeBlockField([
      tocTitleParagraph(arabic, this.styleIf('TOCHeading')),
      ...this.tocParagraphs(tocCode(DEFAULT_TOC), pageOf),
    ]);
  }

  /** Word's Manual Table: a title and sample entries to type over; plain text, so Update leaves it alone. */
  insertManualToc() {
    const arabic = !!this.doc.styles.para(this.para(this.sel.focus.pid).pPr).bidi;
    this.placeBlockField(
      manualTocParagraphs(arabic, this.doc.contentWidthTwips(), id => this.styleIf(id))
    );
  }

  /** Word's Custom Table of Contents: the body's first one takes the options, or a new one goes in at the caret. */
  applyTocOptions(o: TocOptions, pageOf: (p: Paragraph) => number): void {
    const own = (code: string) => isTocCode(code) && !isFiguresCode(code);
    const first = this.blockFieldRanges(own)[0];
    if (!first) return this.insertToc(pageOf, tocCode(o), o.leader);
    let seen = 0;
    this.batch(() => {
      this.rebuildBlockFields(
        code => own(code) && !seen++,
        () => this.tocParagraphs(tocCode(o), pageOf, o.leader)
      );
      return 1;
    });
  }

  /** The options of the body's first table of contents, or null without one. */
  tocOptions(): TocOptions | null {
    const r = this.blockFieldRanges(code => isTocCode(code) && !isFiguresCode(code))[0];
    return r ? readTocOptions(r.code, this.doc.body[r.from] as Paragraph) : null;
  }

  /** Word's Remove Table of Contents: every table of contents leaves the body; tables of figures stay. Returns how many left. */
  removeToc(): number {
    return this.batch(() => {
      const ranges = this.blockFieldRanges(code => isTocCode(code) && !isFiguresCode(code));
      const list = this.doc.body;
      for (const r of [...ranges].reverse()) {
        const sect = child((list[r.to] as Paragraph).pPr, 'sectPr');
        const keep = sect || list.length === r.to - r.from + 1 ? [newParagraph()] : [];
        if (sect) setPPr(keep[0], withProp(null, 'pPr', 'sectPr', sect));
        list.splice(r.from, r.to - r.from + 1, ...keep);
      }
      return ranges.length;
    });
  }

  /**
   * Word's Add Text: the selected paragraphs show in the table of contents at `level` (0 is level 1),
   * or with null read as body text again. Written as the paragraph's own outline level, which the
   * contents field's \u switch reads. A heading style lists its paragraphs whatever their outline
   * level, so Do Not Show takes the heading style off, as Word does.
   */
  setTocLevel(level: number | null) {
    if (level !== null) {
      const val = String(Math.min(8, Math.max(0, level)));
      return this.applyPara(pPr => withProp(pPr, 'pPr', 'outlineLvl', make('outlineLvl', { val })));
    }
    this.applyPara(pPr => {
      const id = this.doc.styles.paragraphStyleId(pPr) ?? '';
      const heading = /^heading\s*\d$/i.test(this.doc.styles.styles.get(id)?.name ?? id);
      const plain = withProp(heading ? withProp(pPr, 'pPr', 'pStyle', null) : pPr, 'pPr', 'outlineLvl', null);
      const inherited = this.doc.styles.para(plain).outlineLvl;
      return inherited !== undefined && inherited < 9
        ? withProp(plain, 'pPr', 'outlineLvl', make('outlineLvl', { val: '9' }))
        : plain;
    });
  }

  /**
   * Word's Next / Previous Footnote: the caret goes just after the nearest note reference of `kind`
   * past it in the body; going back with `here`, a reference the caret already sits after counts.
   * Returns the note's story key, or null when there is none that way.
   */
  goToNote(kind: NoteKind, forward = true, here = false): string | null {
    if (this.story) return null;
    const list = this.paragraphs();
    const at = list.findIndex(p => p.id === this.sel.focus.pid);
    const refs: { pid: number; off: number; key: string; rank: number }[] = [];
    list.forEach((p, rank) => {
      let off = 0;
      for (const inl of p.inlines) {
        const ref = inl.kind === 'sym' ? child(inl.run, `${kind}Reference`) : null;
        off += inlineLength(inl);
        if (ref) refs.push({ pid: p.id, off, key: `${kind === NoteKind.Footnote ? 'fn' : 'en'}:${attr(ref, 'id')}`, rank });
      }
    });
    const off = this.sel.focus.off;
    const next = forward
      ? refs.find(r => r.rank > at || (r.rank === at && r.off > off))
      : refs.reverse().find(r => r.rank < at || (r.rank === at && (here ? r.off <= off : r.off < off)));
    if (!next) return null;
    this.moveCaret({ pid: next.pid, off: next.off });
    return next.key;
  }

  /** Word's Insert Table of Figures: the captions of one label with their pages, as TOC \c "Label". */
  insertTableOfFigures(label: string, pageOf: (p: Paragraph) => number) {
    this.ensureStyles(['TableofFigures']);
    this.insertToc(pageOf, ` ${figuresCode(label)} `);
  }

  /** Rebuilds every table of contents and table of figures in the body. Returns how many were found. */
  updateToc(pageOf: (p: Paragraph) => number): number {
    return this.batch(() =>
      this.rebuildBlockFields(
        code => /^\s*TOC\b/i.test(code),
        (code, first) => this.tocParagraphs(code, pageOf, tocLeaderOf(first))
      )
    );
  }

  /**
   * Runs several edits as one undo step; the step is dropped again when `fn` reports nothing done.
   * Returns what `fn` returned.
   */
  private batch(fn: () => number): number {
    if (this.hold) return fn();
    this.record('');
    const changes = this.changes;
    this.hold = true;
    let n = 0;
    try {
      n = fn();
    } finally {
      this.hold = false;
    }
    if (!n) {
      this.undoStack.pop();
      this.changes = changes - 1;
      return 0;
    }
    this.indexValid = false;
    this.afterStructure();
    return n;
  }

  /** Body ranges of top-level paragraphs holding one field each whose code passes `test`. */
  private blockFieldRanges(
    test: (code: string) => boolean
  ): { from: number; to: number; code: string }[] {
    const list = this.doc.body;
    const events = (b: Block) => (b.type === 'p' ? b.inlines : []);
    const kind = (inl: Inline) =>
      inl.kind === 'hidden'
        ? attr(inl.el.localName === 'fldChar' ? inl.el : child(inl.el, 'fldChar'), 'fldCharType')
        : null;
    const ranges: { from: number; to: number; code: string }[] = [];
    for (let i = 0; i < list.length; i++) {
      const inls = events(list[i]);
      const begin = inls.findIndex(x => kind(x) === 'begin');
      if (begin < 0) continue;
      let code = '';
      for (let k = begin + 1; k < inls.length && kind(inls[k]) === null; k++) {
        const x = inls[k];
        if (x.kind === 'hidden')
          code +=
            (x.el.localName === 'instrText' ? x.el : child(x.el, 'instrText'))?.textContent ?? '';
      }
      if (!test(code)) continue;
      let depth = 0;
      for (let j = i; j < list.length; j++) {
        const run = events(list[j]);
        for (let k = j === i ? begin : 0; k < run.length; k++) {
          const type = kind(run[k]);
          if (type === 'begin') depth++;
          else if (type === 'end') depth--;
          if (depth <= 0) break;
        }
        if (depth <= 0) {
          ranges.push({ from: i, to: j, code });
          i = j;
          break;
        }
      }
    }
    return ranges;
  }

  /** Replaces each matching block field with a fresh result; a section break at its end stays. */
  private rebuildBlockFields(
    test: (code: string) => boolean,
    build: (code: string, first: Paragraph) => Paragraph[]
  ): number {
    const ranges = this.blockFieldRanges(test);
    const list = this.doc.body;
    for (const r of [...ranges].reverse()) {
      const old = list[r.to] as Paragraph;
      const fresh = build(r.code, list[r.from] as Paragraph);
      const sect = child(old.pPr, 'sectPr');
      if (sect) {
        const last = fresh[fresh.length - 1];
        setPPr(last, withProp(last.pPr, 'pPr', 'sectPr', sect));
      }
      list.splice(r.from, r.to - r.from + 1, ...fresh);
    }
    this.indexValid = false;
    return ranges.length;
  }

  /** Adds Word's built-in styles the references write (Caption, index levels...) when the document lacks them. */
  private ensureStyles(ids: string[]) {
    const missing = ids.filter(id => !this.doc.styles.styles.has(id));
    if (!missing.length) return;
    this.doc.editDefs(d => missing.forEach(id => ensureBuiltin(d.styles(), this.doc.styles, id)));
  }

  private styleIf(id: string): string | null {
    return this.doc.styles.styles.has(id) ? id : null;
  }

  // ---- captions ----

  /** What a caption would go with at the caret: the table around it, a selected picture's paragraph, or the paragraph. */
  private captionTarget(object: ObjectRef | null): {
    list: Block[];
    index: number;
    bidi: boolean;
    kind: 'table' | 'picture' | 'text';
  } {
    this.reindex();
    if (object) {
      const at = this.placeOf(object.pid);
      if (at)
        return {
          ...at,
          bidi: !!this.doc.styles.para(this.para(object.pid).pPr).bidi,
          kind: 'picture',
        };
    }
    const cell = this.cellAt();
    if (cell) {
      const entry = this.tables.get(cell.table.id)!;
      let table: Table = cell.table;
      let list = entry.list;
      // A nested table's caption goes with the outermost table.
      for (let up = this.tableOfList(list); up; up = this.tableOfList(list)) {
        table = up.table;
        list = up.list;
      }
      return { list, index: list.indexOf(table), bidi: isTableBidi(table), kind: 'table' };
    }
    const p = this.para(this.sel.focus.pid);
    const at = this.placeOf(p.id)!;
    const pic = p.inlines.some(i => i.kind === 'image' || i.kind === 'anchor');
    return { ...at, bidi: !!this.doc.styles.para(p.pPr).bidi, kind: pic ? 'picture' : 'text' };
  }

  private tableOfList(list: Block[]): { table: Table; list: Block[] } | null {
    const table = this.cellOwner.get(list);
    return (table && this.tables.get(table.id)) || null;
  }

  /** The label Word would suggest: Table in a table, Figure for a picture, in Arabic when the text there is. */
  suggestedCaptionLabel(object: ObjectRef | null = null): string {
    if (this.story) return 'Figure';
    const target = this.captionTarget(object);
    const table = target.kind === 'table';
    return target.bidi ? (table ? 'جدول' : 'شكل') : table ? 'Table' : 'Figure';
  }

  /**
   * Word's Insert Caption: a Caption paragraph "Label N: text" with a SEQ field, above or below the
   * table, picture or paragraph at the caret; every caption is renumbered after it. Body only.
   */
  insertCaption(spec: CaptionSpec, object: ObjectRef | null = null): boolean {
    if (this.story || !spec.label.trim()) return false;
    this.group(() => {
      this.ensureStyles(['Caption']);
      const target = this.captionTarget(object);
      const p = captionParagraph(spec, '1', this.styleIf('Caption'), target.bidi);
      target.list.splice(
        spec.position === CaptionPosition.Above ? target.index : target.index + 1,
        0,
        p
      );
      this.indexValid = false;
      this.renumberSeqRaw();
      this.moveCaret({ pid: p.id, off: paragraphLength(p) });
    });
    return true;
  }

  /** Caption labels in use in the document, for the label list. */
  captionLabels(): string[] {
    return usedLabels(walkParagraphs(this.doc.body));
  }

  /** The captions of the body in order, for Cross-reference: each caption paragraph and its whole text. */
  captions(): { pid: number; text: string }[] {
    const out: { pid: number; text: string }[] = [];
    for (const p of walkParagraphs(this.doc.body)) {
      const text = captionLabel(p) ? captionText(p) : '';
      if (text) out.push({ pid: p.id, text });
    }
    return out;
  }

  /** Brings every SEQ result up to date; returns how many changed. */
  private renumberSeqRaw(): number {
    const edits = numberSeqFields(walkParagraphs(this.doc.body))
      .filter(r => fieldResult(r.p, r.field) !== r.text)
      .map(r => ({ p: r.p, from: r.field.sep + 1, to: r.field.end, text: r.text }));
    this.replaceResults(edits);
    return edits.length;
  }

  /** Replaces field results inside paragraphs, keeping the first result run's formatting. */
  private replaceResults(edits: { p: Paragraph; from: number; to: number; text: string }[]) {
    const sorted = [...edits].sort((a, b) => (a.p === b.p ? b.from - a.from : 0));
    for (const e of sorted) {
      const first = e.p.inlines.slice(e.from, e.to).find(x => x.kind === 'text');
      e.p.inlines.splice(
        e.from,
        e.to - e.from,
        ...(e.text
          ? [
              {
                kind: 'text' as const,
                text: e.text,
                rPr: first?.rPr ?? null,
                wrap: first?.wrap ?? null,
              },
            ]
          : [])
      );
      this.normalize(e.p);
      this.touch(e.p);
    }
  }

  // ---- index ----

  /**
   * Word's Mark Entry: an XE field after the selection (or at the caret) with the main entry and an
   * optional subentry; with `all`, after the first occurrence of the selected text in every body
   * paragraph. Returns how many entries were marked.
   */
  markIndexEntry(mark: IndexMark, all = false): number {
    if (this.story || !mark.main.trim()) return 0;
    const code = xeCode(mark);
    const [, b] = this.ordered();
    const word = this.collapsed ? '' : this.selectedText();
    const spots: { p: Paragraph; off: number }[] = [];
    if (all && word && !word.includes('\n')) {
      for (const p of walkParagraphs(this.doc.body)) {
        const i = paragraphText(p).indexOf(word);
        if (i >= 0) spots.push({ p, off: i + word.length });
      }
    } else spots.push({ p: this.para(b.pid), off: b.off });
    this.record('');
    for (const s of spots) {
      s.p.inlines.splice(this.boundary(s.p, s.off), 0, ...fieldInlines(code, null));
      this.normalize(s.p);
      this.touch(s.p);
    }
    this.onChange(true);
    return spots.length;
  }

  /** Every XE entry of the body with the page it is on. */
  private indexEntries(pageOf: (p: Paragraph) => number): IndexEntry[] {
    const out: IndexEntry[] = [];
    for (const p of walkParagraphs(this.doc.body)) {
      for (const f of fieldSpans(p)) {
        const xe = readXe(f.code);
        if (xe) out.push({ ...xe, page: pageOf(p) });
      }
    }
    return out;
  }

  private indexParagraphsFor(code: string, pageOf: (p: Paragraph) => number): Paragraph[] {
    const arabicFirst = switchArg(code, 'z') === '1025';
    const out = indexParagraphs(buildIndex(this.indexEntries(pageOf), arabicFirst), {
      heading: this.styleIf('IndexHeading'),
      level1: this.styleIf('Index1'),
      level2: this.styleIf('Index2'),
    });
    return this.asBlockField(code, out, 'WORD_EDITOR_NO_INDEX_ENTRIES');
  }

  /**
   * Word's Insert Index: an INDEX field listing the marked entries with their pages. Two to four
   * columns put the index in a continuous section of its own, as Word does.
   */
  insertIndex(o: IndexOptions, pageOf: (p: Paragraph) => number): boolean {
    if (this.story || this.cellAt()) return false;
    const bidi = !!this.doc.styles.para(this.para(this.sel.focus.pid).pPr).bidi;
    let done = false;
    this.group(() => {
      this.ensureStyles(['IndexHeading', 'Index1', 'Index2']);
      const blocks = this.indexParagraphsFor(` ${indexCode(o, bidi)} `, pageOf);
      done = this.placeBlockField(blocks);
      if (done && o.columns > 1) this.indexColumns(blocks, o.columns);
    });
    return done;
  }

  /** Ends the section before and after the index paragraphs so they alone run in `columns` columns. */
  private indexColumns(blocks: Paragraph[], columns: number) {
    const first = blocks[0];
    const last = blocks[blocks.length - 1];
    const source = this.sectionSource(last.id);
    const current = (source ? child(source.pPr, 'sectPr') : this.doc.finalSectPr) ?? make('sectPr');
    const list = this.doc.body;
    const before = newParagraph(
      withProp(null, 'pPr', 'sectPr', withSectionType(current, attr(child(current, 'type'), 'val')))
    );
    list.splice(list.indexOf(first), 0, before);
    const cols = withSectionLayout(current, { ...readSectionLayout(current), columns });
    setPPr(last, withProp(last.pPr, 'pPr', 'sectPr', withSectionType(cols, 'continuous')));
    const following = withSectionType(current, 'continuous');
    if (source) setPPr(source, withProp(source.pPr, 'pPr', 'sectPr', following));
    else this.doc.finalSectPr = following;
    this.indexValid = false;
  }

  /** Rebuilds every index; returns how many were found. */
  updateIndex(pageOf: (p: Paragraph) => number): number {
    return this.batch(() =>
      this.rebuildBlockFields(
        code => /^\s*INDEX\b/i.test(code),
        code => this.indexParagraphsFor(code, pageOf)
      )
    );
  }

  // ---- table of authorities ----

  /**
   * Word's Mark Citation: a TA field after the selection with the long citation, its short form and
   * category; with `all`, every other body paragraph that holds the selected text or the short form
   * gets a short TA field after its first occurrence. Returns how many citations were marked.
   */
  markAuthority(mark: AuthorityMark, all = false): number {
    if (this.story || !mark.long.trim()) return 0;
    const [, b] = this.ordered();
    const here = this.para(b.pid);
    const short = mark.short.trim() || mark.long.trim();
    const word = this.collapsed ? '' : this.selectedText();
    const needles = [word, short].filter(w => w && !w.includes('\n'));
    const spots: { p: Paragraph; off: number; code: string }[] = [
      { p: here, off: b.off, code: taCode(mark) },
    ];
    if (all)
      for (const p of walkParagraphs(this.doc.body)) {
        if (p === here) continue;
        const text = paragraphText(p);
        const hit = needles.map(w => ({ w, i: text.indexOf(w) })).find(x => x.i >= 0);
        if (hit) spots.push({ p, off: hit.i + hit.w.length, code: taShortCode(short) });
      }
    this.record('');
    for (const s of spots) {
      s.p.inlines.splice(this.boundary(s.p, s.off), 0, ...fieldInlines(s.code, null));
      this.normalize(s.p);
      this.touch(s.p);
    }
    this.onChange(true);
    return spots.length;
  }

  /** Every TA citation of the body with the page it is on. */
  private authorityEntries(pageOf: (p: Paragraph) => number): AuthorityEntry[] {
    const out: AuthorityEntry[] = [];
    for (const p of walkParagraphs(this.doc.body)) {
      for (const f of fieldSpans(p)) {
        const ta = readTa(f.code);
        if (ta) out.push({ ...ta, page: pageOf(p) });
      }
    }
    return out;
  }

  /** The categories that have a marked citation, for the Table of Authorities dialog. */
  authorityCategories(): AuthorityCategory[] {
    return usedAuthorityCategories(this.authorityEntries(() => 0));
  }

  private authorityParagraphsFor(
    code: string,
    pageOf: (p: Paragraph) => number,
    arabic: boolean
  ): Paragraph[] {
    const items = buildAuthorities(this.authorityEntries(pageOf), toaCategory(code), arabic);
    const out = authorityParagraphs(code, items, {
      arabic,
      widthTwips: this.doc.contentWidthTwips(),
      heading: this.styleIf('TOAHeading'),
      entry: this.styleIf('TableofAuthorities'),
    });
    return this.asBlockField(code, out, 'WORD_EDITOR_NO_AUTHORITIES');
  }

  /**
   * Word's Insert Table of Authorities: one TOA field per category, as Word writes them. With
   * `category` null every category that has a citation gets its table, in Word's order.
   */
  insertAuthorities(category: AuthorityCategory | null, pageOf: (p: Paragraph) => number): boolean {
    if (this.story || this.cellAt()) return false;
    const arabic = !!this.doc.styles.para(this.para(this.sel.focus.pid).pPr).bidi;
    const used = this.authorityCategories();
    const list = category === null ? (used.length ? used : [AuthorityCategory.Cases]) : [category];
    let done = false;
    this.group(() => {
      const blocks = list.flatMap(c =>
        this.authorityParagraphsFor(` ${toaCode(c)} `, pageOf, arabic)
      );
      done = this.placeBlockField(blocks);
    });
    return done;
  }

  /** Rebuilds every table of authorities; returns how many were found. */
  updateAuthorities(pageOf: (p: Paragraph) => number): number {
    return this.batch(() =>
      this.rebuildBlockFields(isToaCode, (code, first) =>
        this.authorityParagraphsFor(code, pageOf, !!this.doc.styles.para(first.pPr).bidi)
      )
    );
  }

  // ---- citations and bibliography ----

  /** Replaces the document's sources (Manage Sources) and the citation style, as one undo step. */
  setSources(sources: Source[], style: CitationStyle = this.doc.citationStyle) {
    this.record('');
    this.doc.sources = sources.map(s => ({ ...s }));
    this.doc.citationStyle = style;
    this.updateCitationsRaw();
    this.onChange(true);
  }

  /** Inserts a CITATION field for a source at the caret, written in the document's citation style. */
  insertCitation(tag: string): boolean {
    const s = this.doc.sources.find(x => x.tag === tag);
    if (!s) return false;
    this.insertField(citationCode(s), formatCitation(s, this.doc.citationStyle));
    return true;
  }

  /** Word's Add New Placeholder: a source with only a tag joins the list and is cited at the caret, as one undo step. Returns its tag. */
  insertPlaceholderCitation(lang: 'ar' | 'en' = 'en'): string {
    const tag = placeholderTag(this.doc.sources.map(s => s.tag));
    this.group(() => {
      this.doc.sources = [...this.doc.sources, { ...newSource(SourceKind.Book, lang), tag }];
      this.insertCitation(tag);
    });
    return tag;
  }

  /** Tags of the sources cited in the body, in order of first citation. */
  citedTags(): string[] {
    const tags: string[] = [];
    for (const p of walkParagraphs(this.doc.body)) {
      for (const f of fieldSpans(p)) {
        const c = readCitation(f.code);
        if (c && !tags.includes(c.tag)) tags.push(c.tag);
      }
    }
    return tags;
  }

  private bibliographyFor(code: string): Paragraph[] {
    const cited = this.citedTags();
    const list = this.doc.sources.filter(s => cited.includes(s.tag) && !isPlaceholder(s));
    const style =
      bibliographyLang(code) === 'ar' && this.doc.citationStyle === CitationStyle.Arabic
        ? CitationStyle.Arabic
        : this.doc.citationStyle;
    return this.asBlockField(
      code,
      bibliographyParagraphs(list, style, this.styleIf('Bibliography')),
      'WORD_EDITOR_NO_CITATIONS'
    );
  }

  /** Word's Insert Bibliography: a BIBLIOGRAPHY field listing the cited sources, sorted. */
  insertBibliography(): boolean {
    if (this.story || this.cellAt()) return false;
    let done = false;
    this.group(() => {
      this.ensureStyles(['Bibliography']);
      done = this.placeBlockField(
        this.bibliographyFor(` ${bibliographyCode(this.doc.citationStyle)} `)
      );
    });
    return done;
  }

  private updateCitationsRaw(): number {
    const edits: { p: Paragraph; from: number; to: number; text: string }[] = [];
    for (const p of walkParagraphs(this.doc.body)) {
      for (const f of fieldSpans(p)) {
        const c = readCitation(f.code);
        const s = c && this.doc.sources.find(x => x.tag === c.tag);
        if (!s || f.sep < 0) continue;
        const text = formatCitation(s, this.doc.citationStyle);
        if (text !== fieldResult(p, f)) edits.push({ p, from: f.sep + 1, to: f.end, text });
      }
    }
    this.replaceResults(edits);
    return (
      edits.length +
      this.rebuildBlockFields(
        code => isBibliography(code),
        code => this.bibliographyFor(code)
      )
    );
  }

  /**
   * The References part of Update Fields: SEQ numbers, citations, and every bibliography, index and
   * table of figures rebuilt, as one undo step. Returns how many fields were refreshed.
   */
  updateReferenceFields(pageOf: (p: Paragraph) => number): number {
    return this.batch(() => this.referenceFieldsRaw(pageOf));
  }

  /** Update Fields (F9): cross-references, dates and the References fields, as one undo step. */
  updateAllFields(pageOf: (p: Paragraph) => number, now = new Date()): number {
    return this.batch(
      () =>
        this.updateReferences(pageOf, now) +
        this.referenceFieldsRaw(pageOf) +
        this.rewriteAmounts() +
        this.tableFormulasRaw()
    );
  }

  /** Word's Table > Formula: an = field in the caret's cell that shows its result now. */
  insertTableFormula(expr: string, picture: string | null): boolean {
    const ref = this.cellAt();
    if (!ref) return false;
    this.insertField(formulaCode(expr, picture), previewFormula(ref.table, ref.grid, ref.rowIndex, expr, picture));
    return true;
  }

  /**
   * Excel-like recalculation after an edit: the caret's table brings its = field results up to
   * date, in the same undo step as the edit. Only that table is read, so typing anywhere else
   * costs nothing; the caret's own paragraph is left for Update Fields so the caret never jumps.
   */
  recalcTableAtCaret(): boolean {
    const ref = this.cellAt();
    if (!ref) return false;
    if (!this.hasFields(ref.table)) return false;
    const caret = this.sel.focus.pid;
    const edits = tableFormulaEdits(ref.table).filter(e => e.p.id !== caret);
    if (!edits.length) return false;
    this.replaceResults(edits);
    return true;
  }

  private fieldMemo = new WeakMap<Paragraph, { rev: number; inlines: Inline[]; has: boolean }>();

  /** Whether any paragraph of the table holds a field character, which every formula needs. */
  private hasFields(t: Table): boolean {
    for (const p of walkParagraphs([t])) {
      let m = this.fieldMemo.get(p);
      if (!m || m.rev !== p.rev || m.inlines !== p.inlines) {
        m = { rev: p.rev, inlines: p.inlines, has: p.inlines.some(holdsFieldChar) };
        this.fieldMemo.set(p, m);
      }
      if (m.has) return true;
    }
    return false;
  }

  /** Recalculates the = fields of every table, as one undo step. Returns how many results changed. */
  updateTableFormulas(): number {
    return this.batch(() => this.tableFormulasRaw());
  }

  private tableFormulasRaw(): number {
    let n = 0;
    for (const table of walkTables(this.doc.body)) {
      const edits = tableFormulaEdits(table);
      if (!edits.length) continue;
      this.replaceResults(edits);
      this.touchTable(table);
      n += edits.length;
    }
    return n;
  }

  private referenceFieldsRaw(pageOf: (p: Paragraph) => number): number {
    const index = (code: string) => /^\s*INDEX\b/i.test(code);
    const figures = (code: string) => /^\s*TOC\b/i.test(code) && switchArg(code, 'c') !== null;
    return (
      this.renumberSeqRaw() +
      this.updateCitationsRaw() +
      this.rebuildBlockFields(index, code => this.indexParagraphsFor(code, pageOf)) +
      this.rebuildBlockFields(figures, code => this.tocParagraphs(code, pageOf)) +
      this.rebuildBlockFields(isToaCode, (code, first) =>
        this.authorityParagraphsFor(code, pageOf, !!this.doc.styles.para(first.pPr).bidi)
      )
    );
  }

  // ---- accessibility quick fixes ----

  /** Sets the document title of the core properties, as an undo step. */
  setTitle(title: string) {
    this.record('');
    this.doc.title = title.trim();
    this.onChange(false);
  }

  /** Sets the title and the descriptive properties from the Document properties dialog, as one undo step. */
  setProperties(title: string, props: DocProps) {
    this.record('');
    this.doc.title = title.trim();
    this.doc.props = { ...props, custom: props.custom.filter(c => c.name.trim()).map(c => ({ ...c })) };
    this.onChange(false);
  }

  /** Marks the first row of a table as a header row that repeats on every page (w:tblHeader). */
  setHeaderRow(tableId: number): boolean {
    const found = this.table(tableId);
    if (!found) return false;
    this.record('');
    const row = found.rows[0];
    row.trPr = withProp(row.trPr, 'trPr', 'tblHeader', make('tblHeader'));
    this.touchTable(found);
    this.onChange(true);
    return true;
  }

  // ---- links ----

  /**
   * Wraps the selection in a hyperlink: to an external address, or with `anchor` to a bookmark of
   * this document (w:anchor). `tip` is Word's ScreenTip (w:tooltip).
   */
  setLink(url: string, more: { anchor?: string; tip?: string } = {}) {
    if (this.collapsed) return;
    const [a, b] = this.ordered();
    if (a.pid !== b.pid) return;
    this.record('');
    const p = this.para(a.pid);
    const el = make('hyperlink', {
      ...(more.anchor ? { anchor: more.anchor } : {}),
      ...(more.tip ? { tooltip: more.tip } : {}),
      history: '1',
    });
    if (!more.anchor) el.setAttributeNS(R_NS, 'r:id', this.doc.addLink(url));
    const wrapById = new Map<Inline['wrap'], Inline['wrap']>();
    const first = this.boundary(p, a.off);
    const last = this.boundary(p, b.off);
    const style = this.doc.styles.styles.has('Hyperlink');
    for (let i = first; i < last; i++) {
      const inl = p.inlines[i];
      let w = wrapById.get(inl.wrap);
      if (!w) wrapById.set(inl.wrap, (w = { el, parent: inl.wrap }));
      inl.wrap = w;
      if (!inlineLength(inl)) continue;
      inl.rPr = style
        ? withProp(inl.rPr, 'rPr', 'rStyle', make('rStyle', { val: 'Hyperlink' }))
        : withProp(
            withProp(inl.rPr, 'rPr', 'color', make('color', { val: '0563C1' })),
            'rPr',
            'u',
            make('u', { val: 'single' })
          );
    }
    this.normalize(p);
    this.touch(p);
    this.onChange(false);
  }

  linkAt(pos: Pos = this.sel.focus): { wrap: NonNullable<Inline['wrap']>; inline: Inline } | null {
    const inl = this.inlineAt(this.para(pos.pid), pos.off);
    for (let w = inl?.wrap ?? null; w; w = w.parent)
      if (w.el.localName === 'hyperlink') return { wrap: w, inline: inl! };
    return null;
  }

  /** Body position of a bookmark (w:bookmarkStart w:name), for internal #links. */
  bookmarkPos(name: string): Pos | null {
    for (const p of walkParagraphs(this.doc.body)) {
      let off = 0;
      for (const inl of p.inlines) {
        if (
          inl.kind === 'hidden' &&
          inl.el.localName === 'bookmarkStart' &&
          attr(inl.el, 'name') === name
        )
          return { pid: p.id, off };
        off += inlineLength(inl);
      }
    }
    return null;
  }

  // ---- bookmarks and cross-references ----

  /** Every body bookmark with where it starts and ends; `hidden` ones (_Ref, _Toc, _GoBack) are Word's own. */
  private bookmarkRanges(): {
    id: string;
    name: string;
    start: Pos;
    end: Pos | null;
    hidden: boolean;
  }[] {
    const found = new Map<
      string,
      { id: string; name: string; start: Pos; end: Pos | null; hidden: boolean }
    >();
    for (const p of walkParagraphs(this.doc.body)) {
      let off = 0;
      for (const inl of p.inlines) {
        if (inl.kind === 'hidden' && inl.el.localName === 'bookmarkStart') {
          const id = attr(inl.el, 'id') ?? '';
          const name = attr(inl.el, 'name') ?? '';
          found.set(id, {
            id,
            name,
            start: { pid: p.id, off },
            end: null,
            hidden: name.startsWith('_'),
          });
        } else if (inl.kind === 'hidden' && inl.el.localName === 'bookmarkEnd') {
          const b = found.get(attr(inl.el, 'id') ?? '');
          if (b && !b.end) b.end = { pid: p.id, off };
        }
        off += inlineLength(inl);
      }
    }
    return [...found.values()];
  }

  /** The text a bookmark covers, joined across paragraphs and trimmed. */
  private rangeText(start: Pos, end: Pos | null): string {
    if (!end) return '';
    const list = this.paragraphs();
    const from = this.rankOf(start.pid);
    const to = this.rankOf(end.pid);
    if (from < 0 || to < from) return '';
    const parts: string[] = [];
    for (let i = from; i <= to; i++) {
      const text = paragraphText(list[i]);
      parts.push(text.slice(i === from ? start.off : 0, i === to ? end.off : text.length));
    }
    return parts
      .join(' ')
      .replace(/[\t\n￼]/g, ' ')
      .trim();
  }

  /** The document's own bookmarks (not Word's hidden ones), with the text each covers. */
  bookmarkList(): { name: string; text: string }[] {
    return this.bookmarkRanges()
      .filter(b => !b.hidden)
      .map(b => ({ name: b.name, text: this.rangeText(b.start, b.end) }));
  }

  /**
   * Marks the selection (or the caret) as a bookmark with Word's w:bookmarkStart / w:bookmarkEnd.
   * A name already used moves to the new place, as in Word. Returns false for a name Word refuses:
   * a letter first, then letters, digits or underscores, at most 40.
   */
  insertBookmark(name: string): boolean {
    if (!BOOKMARK_NAME.test(name)) return false;
    this.record('');
    const ranges = this.bookmarkRanges();
    const removed = this.removeBookmarkRaw(name, ranges);
    const id = nextBookmarkIdOf(ranges.filter(r => !removed.has(r.id)));
    const [a, b] = this.ordered();
    const end = this.para(b.pid);
    end.inlines.splice(this.boundary(end, b.off), 0, {
      kind: 'hidden',
      el: make('bookmarkEnd', { id }),
      rPr: null,
      wrap: null,
    });
    const start = this.para(a.pid);
    start.inlines.splice(this.boundary(start, a.off), 0, {
      kind: 'hidden',
      el: make('bookmarkStart', { id, name }),
      rPr: null,
      wrap: null,
    });
    this.touch(start);
    this.touch(end);
    this.onChange(true);
    return true;
  }

  removeBookmark(name: string) {
    this.record('');
    this.removeBookmarkRaw(name);
    this.onChange(true);
  }

  /** Removes the bookmark's markers; returns the ids that went. */
  private removeBookmarkRaw(name: string, ranges = this.bookmarkRanges()): Set<string> {
    const ids = new Set(ranges.filter(b => b.name === name).map(b => b.id));
    if (!ids.size) return ids;
    const gone = (inl: Inline) =>
      inl.kind === 'hidden' &&
      (inl.el.localName === 'bookmarkStart' || inl.el.localName === 'bookmarkEnd') &&
      ids.has(attr(inl.el, 'id') ?? '');
    for (const p of walkParagraphs(this.doc.body)) {
      if (!p.inlines.some(gone)) continue;
      p.inlines = p.inlines.filter(inl => !gone(inl));
      this.normalize(p);
      this.touch(p);
    }
    return ids;
  }

  /**
   * The bookmark a cross-reference to a heading points at: the hidden _Ref bookmark Word puts around
   * the heading's text, made when the heading has none.
   */
  headingBookmark(pid: number): string {
    const p = this.para(pid);
    const ranges = this.bookmarkRanges();
    const own = ranges.find(b => b.hidden && b.name.startsWith('_Ref') && b.start.pid === pid);
    if (own) return own.name;
    const name = `_Ref${Date.now() % 1e9}${Math.floor(Math.random() * 1e3)}`;
    const id = nextBookmarkIdOf(ranges);
    p.inlines.splice(this.boundary(p, paragraphLength(p)), 0, {
      kind: 'hidden',
      el: make('bookmarkEnd', { id }),
      rPr: null,
      wrap: null,
    });
    p.inlines.splice(this.boundary(p, 0), 0, {
      kind: 'hidden',
      el: make('bookmarkStart', { id, name }),
      rPr: null,
      wrap: null,
    });
    this.touch(p);
    return name;
  }

  /**
   * Inserts a cross-reference at the caret: the bookmark's text (REF) or its page number (PAGEREF),
   * with \h so Word makes it a link. `pageOf` gives the page a paragraph is on.
   */
  insertCrossReference(name: string, kind: 'text' | 'page', pageOf: (p: Paragraph) => number) {
    const b = this.bookmarkRanges().find(x => x.name === name);
    if (!b) return;
    const result =
      kind === 'page'
        ? String(pageOf(this.para(b.start.pid)))
        : this.rangeText(b.start, b.end) || name;
    this.insertField(`${kind === 'page' ? 'PAGEREF' : 'REF'} ${name} \\h`, result);
  }

  /**
   * F9: brings every REF and PAGEREF result up to date with its bookmark's text and page, as one
   * undo step. Returns how many changed; a reference to a missing bookmark keeps its text.
   */
  updateReferences(pageOf: (p: Paragraph) => number, now = new Date()): number {
    const marks = new Map(this.bookmarkRanges().map(b => [b.name, b]));
    const fieldChar = (inl: Inline) =>
      inl.kind === 'hidden' && inl.el.firstElementChild
        ? attr(inl.el.getElementsByTagNameNS(W_NS, 'fldChar')[0], 'fldCharType')
        : null;
    const instr = (inl: Inline) =>
      inl.kind === 'hidden'
        ? (inl.el.getElementsByTagNameNS(W_NS, 'instrText')[0]?.textContent ?? null)
        : null;
    const edits: { p: Paragraph; from: number; to: number; text: string }[] = [];
    for (const p of walkParagraphs(this.doc.body)) {
      const after = (from: number, type: string) => {
        for (let k = from; k < p.inlines.length; k++)
          if (fieldChar(p.inlines[k]) === type) return k;
        return -1;
      };
      for (let i = 0; i < p.inlines.length; i++) {
        if (fieldChar(p.inlines[i]) !== 'begin') continue;
        const source = instr(p.inlines[i + 1]) ?? '';
        const code = /^\s*(REF|PAGEREF)\s+(\S+)/i.exec(source);
        const date = readDateField(source);
        if (!code && !date) continue;
        const sep = after(i + 1, 'separate');
        const end = sep < 0 ? -1 : after(sep + 1, 'end');
        if (sep < 0 || end < 0) continue;
        const shown = p.inlines
          .slice(sep + 1, end)
          .map(x => (x.kind === 'text' ? x.text : ''))
          .join('');
        let text: string;
        if (date) text = formatFieldDate(date.picture, now, styleOfResult(shown, date.calendar));
        else {
          const b = marks.get(code![2]);
          if (!b) continue;
          text =
            code![1].toUpperCase() === 'PAGEREF'
              ? String(pageOf(this.para(b.start.pid)))
              : this.rangeText(b.start, b.end);
        }
        if (text && text !== shown) edits.push({ p, from: sep + 1, to: end, text });
        i = end;
      }
    }
    if (!edits.length) return 0;
    this.record('');
    for (const e of edits.reverse()) {
      const first = e.p.inlines.slice(e.from, e.to).find(x => x.kind === 'text');
      e.p.inlines.splice(e.from, e.to - e.from, {
        kind: 'text',
        text: e.text,
        rPr: first?.rPr ?? null,
        wrap: first?.wrap ?? null,
      });
      this.normalize(e.p);
      this.touch(e.p);
    }
    this.fixSelection();
    this.onChange(true);
    return edits.length;
  }

  removeLink() {
    const link = this.linkAt();
    if (!link) return;
    this.record('');
    const p = this.para(this.sel.focus.pid);
    for (const inl of p.inlines) {
      if (inl.wrap === link.wrap) {
        inl.wrap = link.wrap.parent;
        if (attr(child(inl.rPr, 'rStyle'), 'val') === 'Hyperlink')
          inl.rPr = withProp(inl.rPr, 'rPr', 'rStyle', null);
        else if (inlineLength(inl))
          inl.rPr = withProp(withProp(inl.rPr, 'rPr', 'color', null), 'rPr', 'u', null);
      }
    }
    this.normalize(p);
    this.touch(p);
    this.onChange(false);
  }

  // ---- find and replace ----

  findAll(
    query: string,
    opts: FindOptions = {}
  ): { para: Paragraph; start: number; end: number }[] {
    const format = formatActive(opts.format) ? opts.format : null;
    if (!query && !format) return [];
    const out: { para: Paragraph; start: number; end: number }[] = [];
    // A pattern the backtracking check lets through may still be slow over a long document.
    const deadline = opts.regex ? performance.now() + REGEX_BUDGET_MS : Infinity;
    for (const p of this.paragraphs()) {
      if (performance.now() > deadline) break;
      if (!query) {
        for (const h of formattedSpans(p, format!, this.doc.styles)) out.push({ para: p, ...h });
        continue;
      }
      const found = findInText(cachedParagraphText(p), query, opts, deadline).map(h => ({
        para: p,
        start: h.start,
        end: h.end,
      }));
      out.push(...(format ? filterByFormat(p, found, format, this.doc.styles) : found));
    }
    return out;
  }

  /**
   * WPS-style text clean-up of the body, as one undo step; returns how many places changed. Empty
   * paragraphs go only when they hold nothing at all (no picture, break, field or section end), are
   * not in a table, and are not the last paragraph. Not offered under tracked changes, which Word
   * could not record as one edit.
   */
  tidy(kind: 'emptyParagraphs' | 'spaces' | 'trailing'): number {
    if (this.tracking) return 0;
    let n = 0;
    // The undo step is taken just before the first change, so a tidy that finds nothing leaves none.
    let recorded = false;
    const record = () => {
      if (!recorded) this.record('');
      recorded = true;
    };
    if (kind === 'emptyParagraphs') {
      const list = this.doc.body;
      const gone = new Uint8Array(list.length);
      for (let i = 0; i < list.length - 1; i++) {
        const b = list[i];
        if (b.type !== 'p' || child(b.pPr, 'sectPr') || child(b.pPr, 'numPr')) continue;
        if (b.inlines.every(x => x.kind === 'text' && !x.text.trim() && !x.text.includes('\n'))) {
          gone[i] = 1;
          n++;
        }
      }
      if (n) {
        record();
        let w = 0;
        for (let i = 0; i < gone.length; i++) if (!gone[i]) list[w++] = list[i];
        list.length = w;
      }
    } else {
      for (const p of walkParagraphs(this.doc.body)) {
        let changed = false;
        if (kind === 'spaces') {
          for (const x of p.inlines) {
            if (x.kind !== 'text' || !/ {2,}/.test(x.text)) continue;
            record();
            n += (x.text.match(/ {2,}/g) ?? []).length;
            x.text = x.text.replace(/ {2,}/g, ' ');
            changed = true;
          }
        } else {
          let last: Inline | undefined;
          for (let k = p.inlines.length - 1; k >= 0 && !last; k--) {
            const x = p.inlines[k];
            if (x.kind === 'text' || inlineLength(x) > 0) last = x;
          }
          if (last?.kind === 'text' && /[ \t]+$/.test(last.text)) {
            record();
            last.text = last.text.replace(/[ \t]+$/, '');
            n++;
            changed = true;
          }
        }
        if (changed) {
          this.normalize(p);
          this.touch(p);
        }
      }
    }
    if (n && kind === 'emptyParagraphs') this.afterStructure();
    else if (n) {
      this.fixSelection();
      this.onChange(true);
    }
    return n;
  }

  replaceAll(query: string, value: string, opts: FindOptions = {}): number {
    if (!query) return 0;
    const hits = this.findAll(query, opts);
    if (!hits.length) return 0;
    this.record('');
    // Hits run from the end, so a paragraph's text before its current hit is still as it was found.
    let para: Paragraph | null = null;
    let found = '';
    for (const h of hits.reverse()) {
      if (h.para !== para) {
        para = h.para;
        found = paragraphText(para);
      }
      const text = replacementFor(found.slice(h.start, h.end), query, value, opts);
      if (this.tracking) this.trackedReplace(h.para, h.start, h.end, text);
      else this.replaceRange(h.para, h.start, h.end, text);
    }
    this.fixSelection();
    this.onChange(true);
    return hits.length;
  }

  replaceOne(para: Paragraph, start: number, end: number, value: string) {
    this.record('');
    const off = this.tracking
      ? this.trackedReplace(para, start, end, value)
      : (this.replaceRange(para, start, end, value), start + value.length);
    this.moveCaret({ pid: para.id, off });
    this.onChange(true);
  }

  /** Under tracking the old text stays as a deletion and the new text follows it as an insertion. */
  private trackedReplace(p: Paragraph, start: number, end: number, value: string): number {
    const at = this.typingAttrs(p, start + 1);
    const before = paragraphLength(p);
    this.trackDelete(p, start, end);
    // The author's own insertions really go, so the paragraph may have shrunk.
    const off = end - (before - paragraphLength(p));
    const wrap = this.insertionWrap(withoutRevision(at.wrap));
    let pos = off;
    for (const chunk of directionChunks(value.replace(/\n/g, ' '))) {
      this.insertInto(
        p,
        pos,
        chunk.text,
        chunk.dir ? withRtl(at.rPr, chunk.dir === 'rtl') : at.rPr,
        wrap
      );
      pos += chunk.text.length;
    }
    return pos;
  }

  private fixSelection() {
    for (const k of ['anchor', 'focus'] as const) {
      const pos = this.sel[k];
      pos.off = Math.min(pos.off, paragraphLength(this.para(pos.pid)));
    }
  }

  /** Inserts a placeholder marker at the caret. */
  insertPlaceholder(key: string) {
    this.insertText(placeholderText(key, this.placeholderSyntax), '');
  }

  // ---- content controls ----

  /** Inserts a check box, drop-down list or date picker at the caret, as Word's Developer tab does. */
  insertControl(
    kind: Exclude<ControlKind, 'text' | 'picture'>,
    title: string,
    options: ControlOption[] = [],
    today = new Date()
  ) {
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const { rPr } = this.typingAttrs(p, pos.off);
    let wrap = newControlWrap(kind, title, options);
    let text: string;
    if (kind === ControlKind.Checkbox) text = UNCHECKED;
    else if (kind === ControlKind.Dropdown) {
      text = options[0]?.text || t('WORD_EDITOR_CONTROL_CHOOSE');
      if (options[0]) wrap = withControlValue(wrap, { value: options[0].value });
    } else {
      const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      wrap = withControlValue(wrap, { date: iso });
      text = controlText(readControl(wrap)) ?? iso;
    }
    let i = this.boundary(p, pos.off);
    while (isFieldEnd(p.inlines[i]) || isPermStart(p.inlines[i])) i++;
    p.inlines.splice(i, 0, { kind: 'text', text, rPr, wrap });
    this.touch(p);
    this.moveCaret({ pid: p.id, off: pos.off + text.length });
    this.onChange(false);
  }

  /** Inserts a plain or rich text control around the selected text, or around a prompt that is left selected for typing over. */
  insertTextControl(rich: boolean, title: string, prompt: string, multiLine = false) {
    this.record('');
    const [a, b] = this.ordered();
    const text = this.collapsed || a.pid !== b.pid ? prompt : this.selectedText();
    if (!this.collapsed) this.deleteSelectionRaw();
    const pos = this.sel.focus;
    const p = this.para(pos.pid);
    const { rPr } = this.typingAttrs(p, pos.off);
    let i = this.boundary(p, pos.off);
    while (isFieldEnd(p.inlines[i]) || isPermStart(p.inlines[i])) i++;
    p.inlines.splice(i, 0, { kind: 'text', text, rPr: rich ? rPr : null, wrap: newTextControlWrap(rich, title, multiLine) });
    this.touch(p);
    this.setSelection({ pid: p.id, off: pos.off }, { pid: p.id, off: pos.off + text.length });
    this.onChange(false);
  }

  /** Inserts a picture (an inline picture run already added to the package) inside a new picture control. */
  insertPictureControl(run: Element, src: string, relId: string, w: number, h: number, title: string) {
    const ref = this.insertInlineObject(run, src, relId, w, h);
    const o = this.object(ref);
    if (o) {
      o.inline.wrap = newPictureControlWrap(title);
      this.touch(o.para);
    }
    this.quietChange();
  }

  /** Shows another package picture in the picture control at `pos`, keeping the control's frame, as one undo step. */
  setPictureControlSource(pos: Pos, relId: string, src: string, ratio?: number): boolean {
    const c = this.controlAt(pos);
    if (c?.kind !== ControlKind.Picture || !editable(c.lock)) return false;
    const index = c.para.inlines.findIndex(i => i.kind === 'image' && controlWrap(i.wrap)?.el === c.wrap.el);
    const o = index < 0 ? null : this.object({ pid: c.para.id, index });
    if (!o) return false;
    this.record('');
    this.replaceObjectAt(o, index, i => {
      const run = withBlipSource(i.run, relId);
      return ratio ? resized(run, i.widthPx, i.widthPx * ratio) : run;
    });
    this.setObjectSource(o.para, index, relId, src);
    this.quietChange();
    return true;
  }

  /** The content control at a position, with the paragraph range its text covers. */
  controlAt(
    pos: Pos = this.sel.focus
  ): (ControlInfo & { para: Paragraph; from: number; to: number }) | null {
    const p = this.blocksPara(pos.pid);
    if (!p) return null;
    let off = 0;
    for (const inl of p.inlines) {
      const len = inlineLength(inl);
      const wrap = controlWrap(inl.wrap);
      if (wrap && len && pos.off >= off && pos.off <= off + len) {
        let from = Infinity;
        let to = 0;
        let at = 0;
        for (const other of p.inlines) {
          const n = inlineLength(other);
          if (n && controlWrap(other.wrap) === wrap) {
            from = Math.min(from, at);
            to = Math.max(to, at + n);
          }
          at += n;
        }
        return { ...readControl(wrap), para: p, from, to };
      }
      off += len;
    }
    return null;
  }

  private blocksPara(pid: number): Paragraph | null {
    try {
      return this.para(pid);
    } catch {
      return null;
    }
  }

  /** Fills a content control: ticks a check box, picks a list item or a date, as one undo step. A content-locked control refuses. */
  setControlValue(pos: Pos, change: { checked?: boolean; option?: ControlOption; date?: string }) {
    const c = this.controlAt(pos);
    if (!c || !editable(c.lock)) return false;
    let wrap: Wrap;
    if (change.checked !== undefined) wrap = withControlValue(c.wrap, { checked: change.checked });
    else if (change.option) wrap = withControlValue(c.wrap, { value: change.option.value });
    else if (change.date) wrap = withControlValue(c.wrap, { date: change.date });
    else return false;
    const text = change.option ? change.option.text : (controlText(readControl(wrap)) ?? '');
    this.record('');
    this.replaceControl(c, wrap, text);
    return true;
  }

  /**
   * Writes the control properties dialog's settings, as one undo step. The shown text follows:
   * the check box symbol, the default list item, the date in its new format and calendar, or the
   * placeholder while the control has no value.
   */
  setControlProps(pos: Pos, props: ControlProps) {
    const c = this.controlAt(pos);
    if (!c) return false;
    const current = this.controlTextOf(c);
    const empty =
      c.showingPlaceholder ||
      (c.kind === ControlKind.Dropdown && !c.value) ||
      (c.kind === ControlKind.Date && !c.date) ||
      (c.kind === ControlKind.Text && !current.trim());
    const placeholder = props.placeholder.trim();
    const showPlaceholder =
      !!placeholder && empty && !(c.kind === ControlKind.Dropdown && props.defaultValue);
    const wrap = withControlProps(c.wrap, props, showPlaceholder);
    const shown = showPlaceholder
      ? placeholder
      : (controlText(readControl(wrap)) ??
        (c.kind === ControlKind.Dropdown && empty ? t('WORD_EDITOR_CONTROL_CHOOSE') : current));
    this.record('');
    this.replaceControl(c, wrap, shown || ' ');
    return true;
  }

  /** The text a content control covers now. */
  controlTextOf(c: { para: Paragraph; from: number; to: number }): string {
    return paragraphText(c.para).slice(c.from, c.to);
  }

  private replaceControl(
    c: { para: Paragraph; from: number; to: number },
    wrap: Wrap,
    text: string
  ) {
    const p = c.para;
    const i = this.boundary(p, c.from);
    const j = this.boundary(p, c.to);
    const first = p.inlines.slice(i, j).find(x => x.kind === 'text') ?? p.inlines[i];
    const keep = p.inlines.slice(i, j).filter(x => !inlineLength(x));
    p.inlines.splice(i, j - i, { kind: 'text', text, rPr: first?.rPr ?? null, wrap }, ...keep);
    this.touch(p);
    this.sel = {
      anchor: { pid: p.id, off: c.from + text.length },
      focus: { pid: p.id, off: c.from + text.length },
    };
    this.onChange(false);
  }

  /** Adds a floating image anchored to a paragraph, positioned on the page. */
  burnImage(para: Paragraph, run: Element, src: string, relId: string, w: number, h: number) {
    para.inlines.push({
      kind: 'image',
      run,
      relId,
      src,
      widthPx: w,
      heightPx: h,
      shape: null,
      rPr: null,
      wrap: null,
      xf: NO_XFORM,
      turnable: true,
      group: null,
    });
    this.replaceObject({ pid: para.id, index: para.inlines.length - 1 }, i => i.run);
  }

  undoSilently() {
    const s = this.undoStack.pop();
    if (!s) {
      this.redoStack.pop();
      return;
    }
    this.changes++;
    this.restore(s);
  }

  // ---- rich clipboard ----

  /** Formatted copy of the selection, one inline list per paragraph. */
  copySlice(): Inline[][] {
    const [a, b] = this.ordered();
    const list = this.paragraphs();
    const from = this.rankOf(a.pid);
    const to = this.rankOf(b.pid);
    const out: Inline[][] = [];
    for (let i = from; i <= to; i++) {
      const copy = { ...list[i], inlines: list[i].inlines.map(x => ({ ...x })) };
      // The start boundary may split a run, so it is taken before the end boundary is indexed.
      const start = this.boundary(copy, i === from ? a.off : 0);
      const end = this.boundary(copy, i === to ? b.off : paragraphLength(copy));
      out.push(
        copy.inlines
          .slice(start, end)
          .filter(inlineLength)
          .map(x => ({ ...x, wrap: null }))
      );
    }
    return out;
  }

  /** The selected drawing objects as a slice to paste, in one paragraph. */
  objectSlice(refs: ObjectRef[]): Inline[][] {
    const list = refs.map(r => this.object(r)?.inline).filter((i): i is ObjectInline => !!i);
    return list.length ? [list.map(i => ({ ...i, wrap: null }))] : [];
  }

  /**
   * Pastes a slice at the caret; each drawing object in it is pasted as a new copy, moved `shiftPx`
   * when floating. Returns the pasted objects.
   */
  pasteSlice(slice: Inline[][], shiftPx = 0): ObjectRef[] {
    const pasted: { p: Paragraph; inline: Inline }[] = [];
    this.record('');
    if (!this.collapsed) this.deleteSelectionRaw();
    // Under tracking the whole paste is one insertion by the current author.
    const ins = this.tracking ? revisionElement('ins', this.author) : null;
    const wraps = new Map<Inline['wrap'], Inline['wrap']>();
    const tracked = (w: Inline['wrap']) => {
      const base = withoutRevision(w);
      if (!wraps.has(base)) wraps.set(base, { el: ins!, parent: base });
      return wraps.get(base)!;
    };
    const place = (inlines: Inline[], i: number) => {
      if (i) this.splitAtCaret();
      const pos = this.sel.focus;
      const p = this.para(pos.pid);
      const copy = inlines.map(x => {
        const one = x.kind === 'image' || x.kind === 'anchor' ? copyOfObject(x, shiftPx) : x;
        const out = { ...one, wrap: ins ? tracked(x.wrap) : x.wrap };
        if (out.kind === 'image' || out.kind === 'anchor') pasted.push({ p, inline: out });
        return out;
      });
      p.inlines.splice(this.boundary(p, pos.off), 0, ...copy);
      this.normalize(p);
      this.touch(p);
      this.moveCaret({ pid: p.id, off: pos.off + copy.reduce((n, x) => n + inlineLength(x), 0) });
    };
    this.splitting(() => slice.forEach(place));
    this.onChange(true);
    return pasted
      .map(({ p, inline }) => ({ pid: p.id, index: p.inlines.indexOf(inline) }))
      .filter(r => r.index >= 0);
  }

  /** Paste Text Only: the text takes the formatting at the caret, as typed text would. */
  pasteText(text: string) {
    this.insertText(text, '');
  }

  /** Word's optional hyphen (w:softHyphen, Ctrl+-): it shows, as a hyphen, only where a line breaks at it. */
  insertSoftHyphen() {
    const [pos] = this.ordered();
    let { rPr } = this.typingAttrs(this.para(pos.pid), pos.off);
    for (const edit of this.pending) rPr = edit(rPr);
    const run = make('r');
    if (rPr) run.appendChild(rPr.cloneNode(true));
    run.appendChild(make('softHyphen'));
    this.pasteSlice([[{ kind: 'sym', run, display: '­', rPr, wrap: null }]]);
  }

  /**
   * Pasted HTML, cleaned and mapped to the document's styles (see paste-html.ts), as one undo step.
   * `onPasted` hears of it, so the paste options can offer another way to paste the same thing.
   */
  pasteHtml(html: string, plain = '', mode: PasteMode = PasteMode.Match) {
    if (html.length > PASTE_HTML_LIMIT) return plain ? this.insertText(plain, '') : undefined;
    const before = this.changes;
    pasteCleanHtml(this, html, mode);
    if (this.changes !== before) this.onPasted?.({ html, plain, mode, changes: this.changes });
  }

  /** The last HTML paste, for the paste options chip; null when nobody listens. */
  onPasted:
    | ((paste: { html: string; plain: string; mode: PasteMode; changes: number }) => void)
    | null = null;

  // ---- tracked changes ----

  revisions(): Revision[] {
    return listRevisions(this.blocks);
  }

  setTracking(on: boolean) {
    this.doc.setTracking(on);
    this.onChange(false);
  }

  resolveRevision(key: string, accept: boolean) {
    const rev = this.revisions().find(r => r.key === key);
    if (!rev) return;
    this.record('');
    this.applyRevision(rev, accept);
    this.afterStructure();
    this.onRemoved(accept ? RemovedKind.Accepted : RemovedKind.Rejected, 1);
  }

  resolveAll(accept: boolean) {
    this.record('');
    const first = this.revisions();
    // Applied from the last to the first, a revision only changes what comes after it, so one
    // listing serves them all; table rows and anything a merge left behind go through the loop below.
    if (!first.some(r => r.row)) {
      this.reindex();
      this.keepIndex = true;
      try {
        for (let i = first.length - 1; i >= 0; i--) this.applyRevision(first[i], accept);
      } finally {
        this.keepIndex = false;
        this.indexValid = false;
      }
      this.afterStructure();
      return;
    }
    let guard = 0;
    const budget = first.length + 1;
    for (let list = first; list.length && guard++ < budget; list = this.revisions()) {
      this.applyRevision(list[list.length - 1], accept);
      this.indexValid = false;
    }
    this.afterStructure();
  }

  private keepIndex = false;

  /**
   * Compare documents: marks how the body differs from an older version as tracked changes by
   * `author`, in one undo step, and returns how many changes there are. Accepting them all gives
   * the current text, rejecting them all the old one.
   */
  async compareWith(old: DocxDocument, author: string): Promise<number> {
    const { compareBlocks, compareMedia } = await import('./compare');
    const media = await compareMedia(old, this.doc);
    if (this.story) this.setStory(null);
    this.record('');
    this.doc.body = compareBlocks(old.body, this.doc.body, author, media);
    for (const p of walkParagraphs(this.doc.body)) {
      this.normalize(p);
      this.touch(p);
    }
    this.afterStructure();
    return listRevisions(this.doc.body).filter(r => r.author === author).length;
  }

  /**
   * Review > Combine: the other version's differences become tracked changes by `author`, one undo
   * step. Returns how many changes came in and what tracked changes could not carry.
   */
  async combineWith(
    other: DocxDocument,
    author: string
  ): Promise<{ count: number; gaps: CombineGap[] }> {
    const [{ compareBlocks, compareMedia }, { combineGaps, dropEmbeddedObjects, swapRevisions }] = await Promise.all([
      import('./compare'),
      import('./combine'),
    ]);
    const media = await compareMedia(other, this.doc);
    let unshown = 0;
    for (const p of walkParagraphs(other.body))
      for (const i of p.inlines)
        if (i.kind === 'image' && i.relId && !media.adopt(i.relId)) unshown++;
    const droppedObjects = dropEmbeddedObjects(other.body);
    if (this.story) this.setStory(null);
    this.record('');
    const marker = `combine:${Date.now()}:${Math.random()}`;
    this.doc.body = compareBlocks(other.body, this.doc.body, marker, media);
    swapRevisions(this.doc.body, marker, author);
    for (const p of walkParagraphs(this.doc.body)) {
      this.normalize(p);
      this.touch(p);
    }
    this.afterStructure();
    const count = listRevisions(this.doc.body).filter(r => r.author === author).length;
    return { count, gaps: combineGaps(this.doc, other, unshown, droppedObjects) };
  }

  private applyRevision(rev: Revision, accept: boolean) {
    const p = rev.para;
    if (rev.row) {
      const remove = (rev.type === RevisionType.RowInsert) !== accept;
      const row = rev.row.table.rows[rev.row.index];
      if (remove) {
        if (!deleteRow(rev.row.table, rev.row.index)) this.removeTable(rev.row.table);
      } else
        row.trPr = withProp(
          row.trPr,
          'trPr',
          rev.type === RevisionType.RowInsert ? 'ins' : 'del',
          null
        );
      this.touchTable(rev.row.table);
      return;
    }
    if (!p) return;
    if (rev.type === RevisionType.Insert || rev.type === RevisionType.Delete) {
      const remove = (rev.type === RevisionType.Insert) !== accept;
      p.inlines = p.inlines.filter(inl => {
        if (revisionWrap(inl.wrap) !== rev.wrap) return true;
        if (remove && inlineLength(inl)) return false;
        inl.wrap = withoutRevision(inl.wrap);
        return true;
      });
    } else if (rev.type === RevisionType.Format) {
      if (rev.inline)
        rev.inline.rPr = accept ? acceptRunChange(rev.inline.rPr) : rejectRunChange(rev.inline.rPr);
      else setPPr(p, accept ? acceptParaChange(p.pPr) : rejectParaChange(p.pPr));
    } else {
      const name = rev.type === RevisionType.ParagraphInsert ? 'ins' : 'del';
      setPPr(p, clearMark(p.pPr, name));
      if ((name === 'ins') !== accept) {
        this.reindex();
        const at = this.placeOf(p.id)!;
        const next = at.list[at.index + 1];
        if (next?.type === 'p') {
          // A paragraph left with no text takes the properties of the one it joins, as in Word.
          if (!p.inlines.some(i => inlineLength(i) && survives(i.wrap, accept))) {
            const sect = child(p.pPr, 'sectPr');
            p.pPr = sect
              ? withProp(next.pPr, 'pPr', 'sectPr', sect.cloneNode(true) as Element)
              : next.pPr;
          }
          this.appendParagraph(p, next);
          at.list.splice(at.index + 1, 1);
        }
      }
    }
    this.normalize(p);
    this.touch(p);
    if (!this.keepIndex) this.indexValid = false;
  }

  // ---- comments ----

  private commentMarkers(id: string): Inline[] {
    const refRun = make('r');
    refRun.appendChild(make('commentReference', { id }));
    return [
      { kind: 'hidden', el: make('commentRangeEnd', { id }), rPr: null, wrap: null },
      { kind: 'hidden', el: refRun, rPr: null, wrap: null },
    ];
  }

  /** Adds a comment on the selection, or on the word at the caret. */
  addComment(text: string): string {
    this.record('');
    let [a, b] = this.ordered();
    if (this.collapsed) {
      const p = this.para(a.pid);
      const [x, y] = this.wordRange(p, a.off);
      a = { pid: p.id, off: x };
      b = { pid: p.id, off: y };
    }
    const id = this.nextCommentId();
    const endPara = this.para(b.pid);
    endPara.inlines.splice(this.boundary(endPara, b.off), 0, ...this.commentMarkers(id));
    const startPara = this.para(a.pid);
    startPara.inlines.splice(this.boundary(startPara, a.off), 0, {
      kind: 'hidden',
      el: make('commentRangeStart', { id }),
      rPr: null,
      wrap: null,
    });
    this.touch(startPara);
    this.touch(endPara);
    const list = this.paragraphs();
    const last = this.rankOf(endPara.id);
    for (let i = this.rankOf(startPara.id); i <= last; i++) this.touch(list[i]);
    this.doc.comments = [...this.doc.comments, this.commentRecord(id, text, null)];
    this.onChange(false);
    return id;
  }

  private nextCommentId(): string {
    let max = -1;
    for (const c of this.doc.comments) max = Math.max(max, +c.id);
    return String(max + 1);
  }

  private commentRecord(id: string, text: string, parent: string | null): Comment {
    return {
      id,
      text,
      parent,
      el: null,
      done: false,
      author: this.author,
      initials: this.author.trim().slice(0, 2),
      date: wordDate(),
      paraId: newParaId(),
    };
  }

  reply(parent: string, text: string) {
    this.record('');
    const id = this.nextCommentId();
    this.doc.comments = [...this.doc.comments, this.commentRecord(id, text, parent)];
    // A reply repeats the range of its parent in the document, as Word writes it.
    for (const p of walkParagraphs(this.doc.body)) {
      const start = p.inlines.findIndex(i => isMarker(i, 'commentRangeStart', parent));
      if (start >= 0) {
        p.inlines.splice(start + 1, 0, {
          kind: 'hidden',
          el: make('commentRangeStart', { id }),
          rPr: null,
          wrap: null,
        });
        this.touch(p);
      }
      const end = p.inlines.findIndex(i => isMarker(i, 'commentRangeEnd', parent));
      if (end >= 0) {
        p.inlines.splice(end + 2, 0, ...this.commentMarkers(id));
        this.touch(p);
      }
    }
    this.onChange(false);
  }

  editComment(id: string, text: string) {
    this.record('');
    this.doc.comments = this.doc.comments.map(c =>
      c.id === id ? { ...c, text, el: null, edited: true, paraId: c.paraId || newParaId() } : c
    );
    this.onChange(false);
  }

  resolveComment(id: string, done: boolean) {
    this.record('');
    this.doc.comments = this.doc.comments.map(c => {
      if (c.id === id || c.parent === id)
        return { ...c, done, paraId: c.paraId || newParaId(), el: c.paraId ? c.el : null };
      return c;
    });
    this.onChange(false);
  }

  deleteComment(id: string) {
    const reply = !!this.doc.comments.find(c => c.id === id)?.parent;
    if (this.deleteComments([id])) this.onRemoved(reply ? RemovedKind.Reply : RemovedKind.Comment, 1);
  }

  /** Deletes comments with their replies and range marks as one undo step, without a notice. */
  deleteComments(ids: string[]): boolean {
    const asked = new Set(ids);
    if (!this.doc.comments.some(c => asked.has(c.id))) return false;
    this.record('');
    const remove = new Set([...asked, ...this.doc.comments.filter(c => c.parent && asked.has(c.parent)).map(c => c.id)]);
    this.doc.comments = this.doc.comments.filter(c => !remove.has(c.id));
    const listed = (v: string | null | undefined) => v != null && remove.has(v);
    const marks = (i: Inline) => {
      if (i.kind !== 'hidden') return false;
      const name = i.el.localName;
      if ((name === 'commentRangeStart' || name === 'commentRangeEnd') && listed(attr(i.el, 'id')))
        return true;
      return listed(attr(child(i.el, 'commentReference'), 'id'));
    };
    for (const p of walkParagraphs(this.doc.body)) {
      if (!p.inlines.some(marks)) continue;
      p.inlines = p.inlines.filter(i => !marks(i));
      this.touch(p);
    }
    this.onChange(false);
    return true;
  }

  /** Where a comment's range starts, and the text it covers. */
  commentRange(id: string): { para: Paragraph; start: number; end: number; text: string } | null {
    let start: { para: Paragraph; off: number } | null = null;
    let text = '';
    for (const p of walkParagraphs(this.doc.body)) {
      let off = 0;
      for (const i of p.inlines) {
        if (isMarker(i, 'commentRangeStart', id)) start = { para: p, off };
        if (isMarker(i, 'commentRangeEnd', id) && start) {
          return {
            para: start.para,
            start: start.off,
            end: start.para === p ? off : paragraphLength(start.para),
            text,
          };
        }
        if (start && i.kind === 'text') text += i.text;
        off += inlineLength(i);
      }
    }
    return null;
  }

  /** Placeholders and repeat blocks of the body, for the text fields panel. */
  outline(): TemplateOutline {
    return outline(this.doc.body, this.placeholderSyntax);
  }

  /** The quoted text of every comment in one pass over the body (commentRange per comment is quadratic). */
  commentQuotes(): Map<string, string> {
    const open = new Map<string, string>();
    const out = new Map<string, string>();
    for (const p of walkParagraphs(this.doc.body)) {
      for (const i of p.inlines) {
        if (i.kind === 'hidden') {
          const id = attr(i.el, 'id');
          if (id === null) continue;
          if (i.el.localName === 'commentRangeStart' && !out.has(id)) open.set(id, '');
          else if (i.el.localName === 'commentRangeEnd' && open.has(id)) {
            out.set(id, open.get(id)!);
            open.delete(id);
          }
        } else if (i.kind === 'text' && open.size)
          for (const [id, t] of open) open.set(id, t + i.text);
      }
    }
    return out;
  }

  /** Wraps a body range in a pair of zero-length markers, such as an editable range (w:permStart / w:permEnd). */
  wrapRange(from: Pos, to: Pos, start: Element, end: Element) {
    if (this.story) return;
    this.record('');
    const a = this.para(from.pid);
    const b = this.para(to.pid);
    // The end goes in first so the start's offset in a shared paragraph stays right.
    b.inlines.splice(this.boundary(b, to.off), 0, {
      kind: 'hidden',
      el: end,
      rPr: null,
      wrap: null,
    });
    a.inlines.splice(this.boundary(a, from.off), 0, {
      kind: 'hidden',
      el: start,
      rPr: null,
      wrap: null,
    });
    this.touch(a);
    this.touch(b);
    this.onChange(true);
  }

  /** Removes zero-length markers of the body (in paragraphs and between blocks) that the test picks. */
  removeMarkers(test: (el: Element) => boolean) {
    this.record('');
    const sweep = (blocks: Block[]) => {
      for (let i = blocks.length - 1; i >= 0; i--) {
        const b = blocks[i];
        if (b.type === 'raw' && test(b.el)) blocks.splice(i, 1);
        else if (b.type === 'tbl') {
          for (const row of b.rows) {
            row.head = row.head.filter(h => !test(h));
            for (const c of row.cells) sweep(c.blocks);
          }
        } else if (b.type === 'p') {
          const kept = b.inlines.filter(x => x.kind !== 'hidden' || !test(x.el));
          if (kept.length !== b.inlines.length) {
            b.inlines = kept;
            this.touch(b);
          }
        }
      }
    };
    sweep(this.doc.body);
    this.indexValid = false;
    this.onChange(true);
  }

  private commentMarks = new WeakMap<
    Paragraph,
    { rev: number; inlines: Inline[]; marks: { start: boolean; id: string; off: number }[] }
  >();

  /** The comment range marks of a paragraph, kept while the paragraph's rev and inlines stay the same. */
  private marksOf(p: Paragraph) {
    const hit = this.commentMarks.get(p);
    if (hit && hit.rev === p.rev && hit.inlines === p.inlines) return hit.marks;
    const marks: { start: boolean; id: string; off: number }[] = [];
    let off = 0;
    for (const i of p.inlines) {
      if (i.kind === 'hidden' && i.el.localName === 'commentRangeStart')
        marks.push({ start: true, id: attr(i.el, 'id') ?? '', off });
      else if (i.kind === 'hidden' && i.el.localName === 'commentRangeEnd')
        marks.push({ start: false, id: attr(i.el, 'id') ?? '', off });
      off += inlineLength(i);
    }
    this.commentMarks.set(p, { rev: p.rev, inlines: p.inlines, marks });
    return marks;
  }

  /** Start and end of every comment range in the body, in one pass. */
  commentSpans(): { id: string; from: Pos; to: Pos }[] {
    const open = new Map<string, Pos>();
    const out: { id: string; from: Pos; to: Pos }[] = [];
    for (const p of walkParagraphs(this.doc.body)) {
      for (const m of this.marksOf(p)) {
        if (m.start) open.set(m.id, { pid: p.id, off: m.off });
        else {
          const from = open.get(m.id);
          if (from) out.push({ id: m.id, from, to: { pid: p.id, off: m.off } });
          open.delete(m.id);
        }
      }
    }
    return out;
  }

  // ---- page setup ----

  /** The paragraph that ends the section holding a body position; null for the last section. */
  sectionSource(pid: number): Paragraph | null {
    const body = this.doc.body;
    const at = this.topIndexOf(body, pid);
    for (let i = Math.max(0, at); i < body.length; i++) {
      const b = body[i];
      if (b.type === 'p' && child(b.pPr, 'sectPr')) return b;
    }
    return null;
  }

  /** Every section, in order, by the paragraph that ends it (null for the last one). */
  sectionSources(): (Paragraph | null)[] {
    const ends = this.doc.body.filter(
      (b): b is Paragraph => b.type === 'p' && !!child(b.pPr, 'sectPr')
    );
    return [...ends, null];
  }

  pageGeometry(source: Paragraph | null): PageGeometry {
    return readPageGeometry(source ? child(source.pPr, 'sectPr') : this.doc.finalSectPr);
  }

  /** Sets the page size, orientation and margins of some sections, as one undo step. */
  /** Whether the section has its own first-page header and footer, and the document its own even-page ones. */
  headerOptions(source: Paragraph | null): { firstPage: boolean; evenOdd: boolean } {
    const sect = source ? child(source.pPr, 'sectPr') : this.doc.finalSectPr;
    return { firstPage: onOff(child(sect, 'titlePg')) === true, evenOdd: this.doc.evenAndOdd };
  }

  /**
   * Word's Different First Page (w:titlePg on the section) and Different Odd & Even Pages
   * (w:evenAndOddHeaders in the settings), as one undo step.
   */
  setHeaderOptions(source: Paragraph | null, o: { firstPage?: boolean; evenOdd?: boolean }) {
    this.record('');
    if (o.firstPage !== undefined) {
      if (source) {
        source.pPr = withProp(
          source.pPr,
          'pPr',
          'sectPr',
          withTitlePage(child(source.pPr, 'sectPr'), o.firstPage)
        );
        this.touch(source);
      } else this.doc.finalSectPr = withTitlePage(this.doc.finalSectPr, o.firstPage);
    }
    if (o.evenOdd !== undefined && o.evenOdd !== this.doc.evenAndOdd)
      this.doc.setEvenAndOdd(o.evenOdd);
    this.onChange(true);
  }

  /** Which pages a header or footer part is for, from the first section that references it. */
  /** Design > Page Color (w:background); null is No Color. One undo step. */
  setPageColor(hex: string | null) {
    this.setPageFill(hex, hex ? this.doc.pageFill : null);
  }

  /** The page background as a colour with a gradient or picture over it, as one undo step; both null is No Color. */
  setPageFill(hex: string | null, fill: PageFill | null) {
    const color = hex ? hex.replace('#', '').toUpperCase() : null;
    if (color === this.doc.pageColor && fill === this.doc.pageFill) return;
    this.record('');
    this.doc.setPageColor(color, fill);
    this.onChange(false);
  }

  /** Layout > Hyphenation: Automatic or None (w:autoHyphenation in the settings). One undo step. */
  setAutoHyphenation(on: boolean) {
    if (on === this.doc.hyphenation.auto) return;
    this.record('');
    this.doc.setAutoHyphenation(on);
    this.onChange(true);
  }

  /** Hyphenation Options: automatic, the zone (pixels), the limit of consecutive hyphens and words in capitals. One undo step. */
  setHyphenation(h: { auto: boolean; zone: number; limit: number; caps: boolean }) {
    this.record('');
    this.doc.setHyphenation(h);
    this.onChange(true);
  }

  partType(id: string): PartType {
    for (const source of this.sectionSources()) {
      const sect = source ? child(source.pPr, 'sectPr') : this.doc.finalSectPr;
      for (const ref of kids(sect)) {
        if (
          (ref.localName === 'headerReference' || ref.localName === 'footerReference') &&
          ref.getAttributeNS(R_NS, 'id') === id
        ) {
          const t = attr(ref, 'type');
          return t === PartType.First || t === PartType.Even ? t : PartType.Default;
        }
      }
    }
    return PartType.Default;
  }

  /** Columns, line numbers and the page border of the given sections (w:cols, w:lnNumType, w:pgBorders). */
  setSectionLayout(sources: (Paragraph | null)[], l: SectionLayout) {
    this.record('');
    for (const p of sources) {
      if (p) {
        setPPr(p, withProp(p.pPr, 'pPr', 'sectPr', withSectionLayout(child(p.pPr, 'sectPr'), l)));
        this.touch(p);
      } else this.doc.finalSectPr = withSectionLayout(this.doc.finalSectPr, l);
    }
    this.onChange(true);
  }

  /** Rewrites the properties of the given sections with `change`, which returns a new w:sectPr; one undo step. */
  updateSections(sources: (Paragraph | null)[], change: (sect: Element | null) => Element) {
    this.record('');
    for (const p of sources) {
      if (p) {
        setPPr(p, withProp(p.pPr, 'pPr', 'sectPr', change(child(p.pPr, 'sectPr'))));
        this.touch(p);
      } else this.doc.finalSectPr = change(this.doc.finalSectPr);
    }
    this.onChange(true);
  }

  sectionExtras(source: Paragraph | null): SectionExtras {
    return readSectionExtras(source ? child(source.pPr, 'sectPr') : this.doc.finalSectPr);
  }

  setSectionExtras(sources: (Paragraph | null)[], e: SectionExtras) {
    this.record('');
    for (const p of sources) {
      if (p) {
        setPPr(p, withProp(p.pPr, 'pPr', 'sectPr', withSectionExtras(child(p.pPr, 'sectPr'), e)));
        this.touch(p);
      } else this.doc.finalSectPr = withSectionExtras(this.doc.finalSectPr, e);
    }
    this.onChange(true);
  }

  /** Document-wide page options: facing pages with mirrored margins, and the gutter at the top. */
  pageOptions(): { mirrorMargins: boolean; gutterAtTop: boolean } {
    return { mirrorMargins: this.doc.mirrorMargins, gutterAtTop: this.doc.gutterAtTop };
  }

  setPageOptions(o: { mirrorMargins: boolean; gutterAtTop: boolean }) {
    if (o.mirrorMargins === this.doc.mirrorMargins && o.gutterAtTop === this.doc.gutterAtTop)
      return;
    this.record('');
    this.doc.setMirrorMargins(o.mirrorMargins);
    this.doc.setGutterAtTop(o.gutterAtTop);
    this.onChange(true);
  }

  /**
   * Ends the section at the caret (or around the selection) so a page setup can apply to only part of
   * the document, as one undo step with whatever the caller does inside. Returns the sections that
   * now start at the caret, or from the selection to its end.
   */
  splitSectionsFor(scope: 'here' | 'selection'): (Paragraph | null)[] | null {
    if (this.story || this.cellAt()) return null;
    if (scope === 'selection' && !this.collapsed) {
      const [from, to] = this.ordered();
      this.moveCaret(to);
      if (!this.insertSectionBreak('nextPage')) return null;
      const after = this.sel.focus;
      this.moveCaret(from);
      if (!this.insertSectionBreak('nextPage')) return null;
      const start = this.sectionSource(this.sel.focus.pid);
      const all = this.sectionSources();
      const at = all.indexOf(start);
      this.moveCaret(after);
      return at < 0 ? null : [all[at]];
    }
    if (!this.insertSectionBreak('nextPage')) return null;
    const all = this.sectionSources();
    const at = all.indexOf(this.sectionSource(this.sel.focus.pid));
    return at < 0 ? null : all.slice(at);
  }

  setPageGeometry(sources: (Paragraph | null)[], g: PageGeometry, group = '') {
    this.record(group);
    for (const p of sources) {
      if (p) {
        setPPr(p, withProp(p.pPr, 'pPr', 'sectPr', withPageGeometry(child(p.pPr, 'sectPr'), g)));
        this.touch(p);
      } else this.doc.finalSectPr = withPageGeometry(this.doc.finalSectPr, g);
    }
    this.onChange(true);
  }

  // ---- watermark ----

  /** Every header a section references (default, first page, even pages), once each. */
  private watermarkHeaders(): string[] {
    const ids: string[] = [];
    for (const source of this.sectionSources()) {
      const sect = source ? child(source.pPr, 'sectPr') : this.doc.finalSectPr;
      for (const ref of kids(sect)) {
        if (ref.localName !== 'headerReference') continue;
        const id = ref.getAttributeNS(R_NS, 'id');
        if (id && this.doc.headers.has(id) && !ids.includes(id)) ids.push(id);
      }
    }
    return ids;
  }

  /** The watermark text of the document, from the first section header that has one. */
  watermark(): string | null {
    for (const id of this.watermarkHeaders()) {
      const text = watermarkText(this.doc.headers.get(id)!.blocks);
      if (text) return text;
    }
    return null;
  }

  /**
   * Puts a text watermark on every page, or removes it with null, as one undo step. Sections that
   * inherit the previous section's header show it through that header; a document with no header
   * gets one on its first section, which the others inherit.
   */
  setWatermark(text: string | null, color = '#c0c0c0') {
    this.setTextWatermark(text ? { ...DEFAULT_TEXT_WATERMARK, text, color } : null);
  }

  /** The settings of the document's watermark, from the first section header that has one. */
  watermarkSpec(): WatermarkSpec | null {
    for (const id of this.watermarkHeaders()) {
      const spec = watermarkSpec(this.doc.headers.get(id)!.blocks);
      if (spec) return spec;
    }
    return null;
  }

  /** Puts a text watermark with its font, size, layout and transparency on every page, or removes it with null. */
  setTextWatermark(spec: TextWatermark | null) {
    this.setStory(null);
    this.record('');
    const ids = this.watermarkTargets(!!spec?.text);
    let n = 1;
    this.placeWatermarks(ids, spec?.text ? () => textWatermarkInline(spec, n++) : null);
    this.onChange(true);
  }

  /**
   * Puts a picture behind the text of every page, as one undo step. Each header holding it gets
   * its own relationship to the picture, which Word needs to show it.
   */
  async setPictureWatermark(spec: PictureWatermark, image: Blob, name: string): Promise<void> {
    this.setStory(null);
    this.record('');
    const ids = this.watermarkTargets(true);
    const pictures = await Promise.all(ids.map(id => this.doc.addImage(image, name, 'part:' + id)));
    let k = 0;
    this.placeWatermarks(ids, () => {
      const pic = pictures[k];
      return pictureWatermarkInline(spec, pic.relId, pic.src, ++k);
    });
    this.onChange(true);
  }

  /** The headers that carry the watermark; a document with none gets one on its first section when `create` is set. */
  private watermarkTargets(create: boolean): string[] {
    const ids = this.watermarkHeaders();
    if (ids.length || !create) return ids;
    return [this.doc.createPart('header', this.sectionSources()[0], this.currentParaBidi())];
  }

  /** Takes the old watermark out of each header and, with `make`, puts a new one first in its first paragraph. */
  private placeWatermarks(ids: string[], make: (() => Inline) | null) {
    for (const id of ids) {
      const part = this.doc.headers.get(id)!;
      const removed = stripWatermarks(part.blocks);
      let first = part.blocks.find((b): b is Paragraph => b.type === 'p');
      if (make && !first) part.blocks.unshift((first = newParagraph()));
      if (make && first) first.inlines.unshift(make());
      if (removed || make) {
        part.dirty = true;
        for (const p of walkParagraphs(part.blocks)) this.touch(p);
      }
    }
  }

  // ---- statistics ----

  /** Word and character counts of the body, or of the selection; deleted revisions don't count. */
  stats(selection = false): {
    words: number;
    chars: number;
    charsNoSpaces: number;
    paragraphs: number;
  } {
    const total: TextCounts = { words: 0, chars: 0, charsNoSpaces: 0, paragraphs: 0 };
    const add = (c: TextCounts) => {
      total.words += c.words;
      total.chars += c.chars;
      total.charsNoSpaces += c.charsNoSpaces;
      total.paragraphs += c.paragraphs;
    };
    if (selection && !this.collapsed) {
      const [a, b] = this.ordered();
      const list = this.paragraphs();
      const from = this.rankOf(a.pid);
      const to = this.rankOf(b.pid);
      for (let i = from; i <= to; i++)
        add(
          i > from && i < to
            ? this.paragraphCounts(list[i])
            : textCounts(liveText(list[i], i === from ? a.off : 0, i === to ? b.off : Infinity))
        );
    } else {
      for (const p of walkParagraphs(this.doc.body)) add(this.paragraphCounts(p));
    }
    return total;
  }

  private paragraphCounts(p: Paragraph): TextCounts {
    let m = this.countMemo.get(p);
    if (!m || m.rev !== p.rev || m.inlines !== p.inlines) {
      m = { rev: p.rev, inlines: p.inlines, counts: textCounts(liveText(p, 0, Infinity)) };
      this.countMemo.set(p, m);
    }
    return m.counts;
  }

  private countMemo = new WeakMap<Paragraph, { rev: number; inlines: Inline[]; counts: TextCounts }>();

  // ---- placeholders ----

  // ---- contract tools ----

  /** The figure the selection covers or the caret touches. */
  figureAtCaret(): { para: Paragraph; start: number; end: number; value: number } | null {
    const [a, b] = this.ordered();
    if (a.pid !== b.pid) return null;
    const p = this.para(a.pid);
    const text = paragraphText(p);
    if (!this.collapsed) {
      const value = parseAmount(text.slice(a.off, b.off));
      return value === null ? null : { para: p, start: a.off, end: b.off, value };
    }
    const f = figureAt(text, a.off);
    return f ? { para: p, ...f } : null;
  }

  /** The value placeholder the caret is in or touches. */
  placeholderAtCaret(): { para: Paragraph; start: number; end: number; key: string } | null {
    const { pid, off } = this.sel.focus;
    const p = this.para(pid);
    const h = hitsIn(p, this.placeholderSyntax).find(
      x => x.kind === PlaceholderKind.Value && x.start <= off && off <= x.end
    );
    return h ? { para: p, start: h.start, end: h.end, key: h.key } : null;
  }

  private nextBookmarkId(): string {
    return nextBookmarkIdOf(this.bookmarkRanges());
  }

  /**
   * Writes the amount at the caret in words after it, in brackets, as one undo step. Linked words
   * sit in a content control: on a figure, a bookmark goes around it and F9 rewrites the words from
   * it; on a placeholder, the words follow its variable (`sample` is shown until it is filled).
   */
  writeAmountInWords(lang: TafqeetLang, linked: boolean, alias: string, sample = 0): boolean {
    const ph = this.placeholderAtCaret();
    const fig = ph ? null : this.figureAtCaret();
    const target = fig ?? (ph && linked ? ph : null);
    if (!target) return false;
    this.record('');
    const p = target.para;
    const words = tafqeet(fig ? fig.value : sample, { lang });
    let link: AmountLink | null = null;
    if (linked && fig) {
      const id = this.nextBookmarkId();
      const name = `_WceAmt${id}`;
      p.inlines.splice(this.boundary(p, fig.end), 0, {
        kind: 'hidden',
        el: make('bookmarkEnd', { id }),
        rPr: null,
        wrap: null,
      });
      p.inlines.splice(this.boundary(p, fig.start), 0, {
        kind: 'hidden',
        el: make('bookmarkStart', { id, name }),
        rPr: null,
        wrap: null,
      });
      link = { lang, ref: name };
    } else if (linked && ph) link = { lang, variable: ph.key };
    const at = this.typingAttrs(p, target.end);
    const base = this.insertionWrap(at.wrap);
    let i = this.boundary(p, target.end);
    while (
      p.inlines[i]?.kind === 'hidden' &&
      (p.inlines[i] as { el: Element }).el.localName === 'bookmarkEnd'
    )
      i++;
    const wordsWrap = link ? amountWrap(link, alias, base) : base;
    p.inlines.splice(
      i,
      0,
      { kind: 'text', text: ' (', rPr: at.rPr, wrap: base },
      { kind: 'text', text: words, rPr: withRtl(at.rPr, lang === TafqeetLang.Ar), wrap: wordsWrap },
      { kind: 'text', text: ')', rPr: at.rPr, wrap: base }
    );
    this.normalize(p);
    this.touch(p);
    this.moveCaret({ pid: p.id, off: target.end + words.length + 3 });
    this.onChange(false);
    return true;
  }

  /**
   * Writes every linked amount in words again from its bookmark, or from `values` for amounts that
   * follow a variable. Not an undo step of its own: F9 and the preview call it inside theirs.
   */
  rewriteAmounts(values: Record<string, string | number> = {}): number {
    let marks: Map<string, { start: Pos; end: Pos | null }> | null = null;
    let n = 0;
    for (const p of walkParagraphs(this.doc.body)) {
      for (let i = 0; i < p.inlines.length; i++) {
        const a = amountOf(p.inlines[i].wrap);
        if (!a) continue;
        marks ??= new Map(this.bookmarkRanges().map(b => [b.name, b]));
        let last = i;
        while (last + 1 < p.inlines.length && amountOf(p.inlines[last + 1].wrap)?.wrap === a.wrap)
          last++;
        const mark = a.link.ref ? marks.get(a.link.ref) : undefined;
        const source = mark
          ? this.rangeText(mark.start, mark.end)
          : a.link.variable !== undefined
            ? values[a.link.variable]
            : undefined;
        const value = source === undefined ? null : parseAmount(String(source));
        const span = p.inlines.slice(i, last + 1);
        const text = value === null ? null : tafqeet(value, { lang: a.link.lang });
        if (text !== null && span.map(x => (x.kind === 'text' ? x.text : '')).join('') !== text) {
          const first = span.find(x => x.kind === 'text') ?? span[0];
          p.inlines.splice(i, span.length, {
            kind: 'text',
            text,
            rPr: first.rPr,
            wrap: first.wrap,
          });
          this.touch(p);
          n++;
        } else i = last;
      }
    }
    if (n) this.fixSelection();
    return n;
  }

  /** The blocks the selection spans in one list: a cell's own, or the body's around a table. */
  private selectedBlockRange(): { list: Block[]; from: number; to: number } | null {
    const [a, b] = this.ordered();
    this.reindex();
    const pa = this.placeOf(a.pid);
    const pb = this.placeOf(b.pid);
    if (!pa || !pb) return null;
    if (pa.list === pb.list) return { list: pa.list, from: pa.index, to: pb.index };
    const top = this.blocks;
    const from = this.topIndexOf(top, a.pid);
    const to = this.topIndexOf(top, b.pid);
    return from < 0 || to < 0 ? null : { list: top, from, to };
  }

  /** The conditional clause around a position: its paragraph's, or that of a table it is in. */
  conditionAt(pos: Pos = this.sel.focus): { wrap: Wrap; rule: ClauseRule } | null {
    if (this.story) return null;
    this.reindex();
    const own = conditionOf(this.byId.get(pos.pid)?.wrap ?? null);
    if (own) return own;
    let outer: { wrap: Wrap; rule: ClauseRule } | null = null;
    for (let t = this.cells.get(pos.pid)?.table; t; ) {
      outer = conditionOf(t.wrap) ?? outer;
      const entry = this.tables.get(t.id);
      t = entry && this.cellOwner.get(entry.list);
    }
    return outer;
  }

  /** Swaps one block wrapper for another (or for its parent, to remove it) in every chain that has it. */
  private replaceBlockWrap(old: Wrap, next: Wrap | null) {
    const memo = new Map<Wrap, Wrap | null>();
    const rebuild = (w: Wrap | null): Wrap | null => {
      if (!w) return null;
      if (w === old) return next;
      if (memo.has(w)) return memo.get(w)!;
      const parent = rebuild(w.parent);
      const out = parent === w.parent ? w : { el: w.el, parent };
      memo.set(w, out);
      return out;
    };
    // A table whose wrapper changes has its paragraphs touched too: table layouts are keyed on them.
    const visit = (list: Block[], inChanged: boolean) => {
      for (const b of list) {
        const wrap = rebuild(b.wrap);
        const changed = wrap !== b.wrap;
        b.wrap = wrap;
        if (b.type === 'p' && (changed || inChanged)) this.touch(b);
        if (b.type === 'tbl')
          for (const r of b.rows) for (const c of r.cells) visit(c.blocks, changed || inChanged);
      }
    };
    visit(this.doc.body, false);
  }

  /**
   * Makes the selected blocks a conditional clause with `rule`, or changes the rule of the clause
   * at the caret. Blocks under different wrappers cannot share one control, so that is refused.
   */
  setConditionalRule(rule: ClauseRule, alias: string): boolean {
    if (this.story || !validRule(rule)) return false;
    const existing = this.conditionAt();
    if (existing && this.collapsed) {
      this.record('');
      this.replaceBlockWrap(existing.wrap, withRule(existing.wrap, rule));
      this.onChange(true);
      return true;
    }
    const sel = this.selectedBlockRange();
    if (!sel) return false;
    const blocks = sel.list.slice(sel.from, sel.to + 1);
    const base = blocks[0].wrap;
    if (blocks.some(b => b.wrap !== base)) return false;
    this.record('');
    const wrap = ruleWrap(rule, alias, base);
    for (const b of blocks) {
      b.wrap = wrap;
      if (b.type === 'p') this.touch(b);
    }
    this.onChange(true);
    return true;
  }

  removeConditionalRule(): boolean {
    const c = this.conditionAt();
    if (!c) return false;
    this.record('');
    this.replaceBlockWrap(c.wrap, c.wrap.parent);
    this.onChange(true);
    return true;
  }

  /** Makes the selected blocks the first item of a repeating section control; false when they sit under different wrappers. */
  insertRepeatingSection(alias: string): boolean {
    const sel = this.story ? null : this.selectedBlockRange();
    if (!sel) return false;
    const blocks = sel.list.slice(sel.from, sel.to + 1);
    if (blocks.some(b => b.wrap !== blocks[0].wrap)) return false;
    this.record('');
    const wrap = newRepeatingSection(alias, blocks[0].wrap);
    for (const b of blocks) {
      b.wrap = wrap;
      if (b.type === 'p') this.touch(b);
    }
    this.onChange(true);
    return true;
  }

  /** The repeating section item around the caret, its section, and the list its blocks are in. */
  repeatingAt(): { item: Wrap; section: Wrap; list: Block[] } | null {
    if (this.story) return null;
    this.reindex();
    const place = this.placeOf(this.sel.focus.pid);
    const own = place && repeatingItemOf(place.list[place.index]?.wrap ?? null);
    if (place && own) return { ...own, list: place.list };
    for (let t = this.cells.get(this.sel.focus.pid)?.table; t; ) {
      const entry = this.tables.get(t.id);
      const found = repeatingItemOf(t.wrap);
      if (found && entry) return { ...found, list: entry.list };
      t = entry && this.cellOwner.get(entry.list);
    }
    return null;
  }

  /** Adds another item to the repeating section at the caret: a copy of the current one, with the caret in it. */
  addRepeatingItem(): boolean {
    const at = this.repeatingAt();
    if (!at) return false;
    this.record('');
    const copies = addItem(at.list, at.item);
    this.indexValid = false;
    for (const b of copies) if (b.type === 'p') this.touch(b);
    const first = [...walkParagraphs(copies)][0];
    if (first) this.moveCaret({ pid: first.id, off: 0 });
    this.onChange(true);
    return true;
  }

  /** Removes the repeating section item at the caret; false for the section's only item. */
  removeRepeatingItem(): boolean {
    const at = this.repeatingAt();
    if (!at || itemCount(at.list, at.section) < 2) return false;
    this.record('');
    const index = at.list.indexOf(itemBlocks(at.list, at.item).blocks[0]);
    removeItem(at.list, at.item, at.section);
    this.indexValid = false;
    const next = at.list[Math.min(index, at.list.length - 1)];
    const first = next && [...walkParagraphs([next])][0];
    if (first) this.moveCaret({ pid: first.id, off: 0 });
    this.onChange(true);
    return true;
  }

  /** Bilingual layout: the selected paragraphs become an Arabic and English two-column table. */
  convertToBilingual(alias: string): boolean {
    const paras = this.textToTableSource();
    if (!paras || this.story) return false;
    const rows = pairParagraphs(paras);
    if (!rows.length) return false;
    this.record('');
    const { list } = this.placeOf(paras[0].id)!;
    const index = list.indexOf(paras[0]);
    const last = paras[paras.length - 1];
    const table = bilingualTable(rows, this.doc.contentWidthTwips());
    table.wrap = bilingualWrap(alias, paras[0].wrap);
    list.splice(index, paras.length, table);
    const after = list[index + 1];
    if (child(last.pPr, 'sectPr') || after?.type !== 'p')
      list.splice(index + 1, 0, newParagraph(child(last.pPr, 'sectPr') ? last.pPr : null));
    this.indexValid = false;
    const first = [...walkParagraphs([table])][0];
    this.moveCaret({ pid: first.id, off: 0 });
    this.onChange(true);
    return true;
  }

  /** The caret is in a bilingual table. */
  inBilingualTable(): boolean {
    const ref = this.cellAt();
    return !!ref && isBilingual(ref.table);
  }

  /**
   * Enter in a bilingual table: a clause added on one side gets a new row with an empty cell on
   * the other, so the two languages stay aligned. The caret goes to the same column of the new row.
   */
  bilingualEnter(): boolean {
    const ref = this.cellAt();
    if (!ref || !isBilingual(ref.table)) return false;
    this.tableEdit(r => {
      const at = insertRow(r.table, r.rowIndex, true);
      const row = r.table.rows[at];
      if (this.tracking)
        row.trPr = withProp(row.trPr, 'trPr', 'ins', revisionElement('ins', this.author));
      const slot = rowSlots(row).find(s => s.start === r.grid) ?? rowSlots(row)[0];
      const p = slot ? [...walkParagraphs(slot.cell.blocks)][0] : undefined;
      if (p) this.moveCaret({ pid: p.id, off: 0 });
    });
    return true;
  }

  /** Sets (or with null removes) a typed variable's settings, as an undo step. */
  setVariable(key: string, spec: VariableSpec | null) {
    this.record('');
    const rest = this.doc.variables.filter(v => v.key !== key);
    this.doc.variables = spec ? [...rest, spec] : rest;
    this.onChange(false);
  }

  /** The marks placeholders are found and inserted with. */
  placeholderSyntax: PlaceholderSyntax = DEFAULT_PLACEHOLDER_SYNTAX;

  fill(data: FillData): number {
    this.record('');
    const filled = fillBlocks(this.doc.body, [data], this);
    this.indexValid = false;
    const list = this.paragraphs();
    if (!this.byId.has(this.sel.focus.pid) || !this.byId.has(this.sel.anchor.pid)) {
      this.moveCaret({ pid: list[0].id, off: 0 });
    } else {
      for (const k of ['anchor', 'focus'] as const) {
        const pos = this.sel[k];
        pos.off = Math.min(pos.off, paragraphLength(this.para(pos.pid)));
      }
    }
    this.onChange(true);
    return filled;
  }

  replaceRange(p: Paragraph, start: number, end: number, value: string) {
    const at = this.typingAttrs(p, start + 1);
    this.removeRange(p, start, end);
    let off = start;
    value.split('\n').forEach((line, i) => {
      if (i) {
        p.inlines.splice(this.boundary(p, off), 0, {
          kind: 'break',
          breakType: 'line',
          rPr: at.rPr,
          wrap: at.wrap,
        });
        off++;
      }
      for (const chunk of directionChunks(line)) {
        const props = chunk.dir ? withRtl(at.rPr, chunk.dir === 'rtl') : at.rPr;
        this.insertInto(p, off, chunk.text, props, at.wrap);
        off += chunk.text.length;
      }
    });
    this.touch(p);
  }

  /** Repeats the inline range [start, end) `count` times in place. */
  splitForRepeat(
    p: Paragraph,
    start: number,
    end: number,
    count: number,
    fill: (copy: Paragraph, index: number) => void
  ) {
    const si = this.boundary(p, start);
    const section = p.inlines.slice(si, this.boundary(p, end));
    const results: Inline[] = [];
    for (let n = 0; n < count; n++) {
      const copy = newParagraph();
      copy.inlines = section.map(x => ({ ...x }));
      fill(copy, n);
      results.push(...copy.inlines);
    }
    p.inlines.splice(si, section.length, ...results);
    this.normalize(p);
    this.touch(p);
  }

  copyBlock<T extends Block>(b: T): T {
    return duplicateBlock(b);
  }

  copyRow(r: TableRow): TableRow {
    return {
      ...r,
      cells: r.cells.map(c => ({ ...c, blocks: c.blocks.map(b => duplicateBlock(b)) })),
    };
  }
}

/** A page's content: from its first line to the first line of the next page (null on the last page). */
export interface PageRange {
  from: Pos;
  to: Pos | null;
}

/**
 * An independent copy of a drawing object for a paste: its own wp:docPr ids, and shapes with their
 * own ids and text, so the copy and the original never share a text story. A floating copy moves
 * `shiftPx` right and down, as Word offsets a pasted shape from the one it copies.
 */
export function copyOfObject(i: ObjectInline, shiftPx = 0): ObjectInline {
  const run = i.run.cloneNode(true) as Element;
  for (const d of Array.from(run.getElementsByTagNameNS(WP_NS, 'docPr')))
    d.setAttribute('id', String(nextDrawingId()));
  if (shiftPx && i.kind === 'anchor')
    for (const axis of ['positionH', 'positionV']) {
      const off = run
        .getElementsByTagNameNS(WP_NS, axis)[0]
        ?.getElementsByTagNameNS(WP_NS, 'posOffset')[0];
      if (off) off.textContent = String(Math.round(Number(off.textContent) + shiftPx * EMU));
    }
  const drawn = run.getElementsByTagNameNS(W_NS, 'drawing').length
    ? (reparseObject(run, i) as ObjectInline)
    : { ...i, run };
  const shape = (s: ShapeInfo | null): ShapeInfo | null =>
    s && {
      ...s,
      id: newId(),
      blocks: s.blocks?.map(b => duplicateBlock(b)) ?? null,
      dirty: !!s.blocks,
    };
  const items = (list: GroupItem[] | null): GroupItem[] | null =>
    list?.map(g => ({ ...g, shape: shape(g.shape), items: items(g.items) })) ?? null;
  return { ...drawn, shape: shape(drawn.shape), group: items(drawn.group), wrap: i.wrap };
}

function isMarker(i: Inline, name: string, id: string) {
  return i.kind === 'hidden' && i.el.localName === name && attr(i.el, 'id') === id;
}

function isPermStart(i: Inline | undefined): boolean {
  return i?.kind === 'hidden' && i.el.localName === 'permStart';
}

/** The start of an amount's bookmark whose figure was just replaced: new digits go inside it. */
function isEmptyAmountLink(p: Paragraph, index: number): boolean {
  const start = p.inlines[index];
  const end = p.inlines[index + 1];
  return (
    start?.kind === 'hidden' &&
    start.el.localName === 'bookmarkStart' &&
    (attr(start.el, 'name') ?? '').startsWith('_WceAmt') &&
    end?.kind === 'hidden' &&
    end.el.localName === 'bookmarkEnd' &&
    attr(end.el, 'id') === attr(start.el, 'id')
  );
}

function isFieldEnd(i: Inline | undefined) {
  return i?.kind === 'hidden' && attr(child(i.el, 'fldChar'), 'fldCharType') === 'end';
}

/** Property elements are never changed in place (see cloneBlocks), so a comparison stays true. */
const equalProps = new WeakMap<Element, WeakMap<Element, boolean>>();

function sameProps(a: Element | null, b: Element | null) {
  if (a === b) return true;
  if (!a || !b) return false;
  let known = equalProps.get(a);
  const hit = known?.get(b);
  if (hit !== undefined) return hit;
  const same = a.isEqualNode(b);
  if (!known) equalProps.set(a, (known = new WeakMap()));
  known.set(b, same);
  return same;
}

/** paragraphText(p).slice(from, to), built from the inlines that overlap the range only. */
function textSlice(p: Paragraph, from: number, to: number): string {
  let s = '';
  let pos = 0;
  for (const inl of p.inlines) {
    if (pos >= to) break;
    const len = inlineLength(inl);
    if (len && pos + len > from) {
      const t =
        inl.kind === 'text'
          ? inl.text
          : inl.kind === 'tab'
            ? '\t'
            : inl.kind === 'break'
              ? '\n'
              : inl.kind === 'image'
                ? '￼'
                : inl.kind === 'sym'
                  ? (inl.display[0] ?? '￼')
                  : '';
      s += t.slice(Math.max(0, from - pos), to - pos);
    }
    pos += len;
  }
  return s;
}

/** One more than the highest numeric bookmark id, 1 when there is none. */
function nextBookmarkIdOf(ranges: { id: string }[]): string {
  let max = 0;
  for (const b of ranges) max = Math.max(max, +b.id || 0);
  return String(max + 1);
}

function holdsParagraph(blocks: Block[], p: Paragraph): boolean {
  for (const q of walkParagraphs(blocks)) if (q === p) return true;
  return false;
}

/** A w:fldChar inline, found the way references.ts fieldChar finds one. */
function holdsFieldChar(inl: Inline): boolean {
  return (
    inl.kind === 'hidden' &&
    (inl.el.localName === 'fldChar' || inl.el.getElementsByTagNameNS(W_NS, 'fldChar').length > 0)
  );
}

/** Whether an inline is still there once tracked changes are accepted (or rejected). */
function survives(wrap: Inline['wrap'], accept: boolean) {
  const gone = accept ? ['del', 'moveFrom'] : ['ins', 'moveTo'];
  for (let w = wrap; w; w = w.parent) if (gone.includes(w.el.localName)) return false;
  return true;
}

function pageBreakDirect(pPr: Element | null) {
  return onOff(child(pPr, 'pageBreakBefore')) === true;
}

/** CT_SectPr children that come after w:titlePg (ECMA-376 Part 1 17.6.17). */
const AFTER_TITLE_PG = [
  'textDirection',
  'bidi',
  'rtlGutter',
  'docGrid',
  'printerSettings',
  'sectPrChange',
];

/** A copy of the section properties with w:titlePg set or removed, in its schema place. */
function withTitlePage(sect: Element | null, on: boolean): Element {
  const copy = (sect?.cloneNode(true) as Element | undefined) ?? make('sectPr');
  child(copy, 'titlePg')?.remove();
  if (on)
    copy.insertBefore(
      make('titlePg'),
      Array.from(kids(copy)).find(c => AFTER_TITLE_PG.includes(c.localName)) ?? null
    );
  return copy;
}

/** The colour of a paragraph box (all four sides set), as hex without #, or null when the paragraph has none. */
function paraBorderColor(b: BorderSet | undefined): string | null {
  const sides = [b?.top, b?.left, b?.bottom, b?.right];
  if (sides.some(x => !x || x.style === 'none' || x.style === 'nil')) return null;
  return b!.top!.color.replace('#', '').toUpperCase();
}
