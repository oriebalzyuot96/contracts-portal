import { justifyBody } from './vertical-justify';
import { turnedSection, turnPage, type TurnBox } from './section-turn';
import { borderShadow, bordersShown, readPageBorders, type PageBorderDisplay } from './page-borders';
import { DocxDocument } from './document';
import { spreadPara, spreadRun } from './read-spacing';
import {
  AnchorInline,
  Block,
  GroupItem,
  Inline,
  ObjectInline,
  objectShapes,
  Paragraph,
  ShapeInfo,
  Table,
  TableCell,
  TableRow,
  walkParagraphs,
} from './model';
import {
  LayoutInputs,
  PageMark,
  PauseHit,
  planResume,
  RESUME_FAILED,
  ResumePlan,
  sameBodyBlock,
  SyncHit,
} from './layout-resume';
import { turnedSize, turnPoint, xformCss } from './xform';
import { lineShiftFits, shiftLineNumbers } from './line-number-shift';
import { anchorOrigin } from './anchor-origin';
import { authorColor, isDeleted, revisionWrap } from './revisions';
import { docCounts } from './doc-counts';
import { documentFieldText } from './doc-fields';
import { fieldName, fieldSpans } from './references';
import { MARK_GLYPHS } from './special-chars';
import { formatNumber, ListLabel } from './numbering';
import { noteMark } from './note-settings';
import { headingLevelOf, hiddenByFolds } from './fold-state';
import { PlaceholderSyntax, placeholderSource } from './placeholders';
import { controlKind } from './content-controls';
import {
  Border,
  BorderSet,
  mergeParaAttrs,
  ParaAttrs,
  readBorder,
  readParaAttrs,
  readShade,
  RunStyle,
} from './styles';
import { rowSlots } from './table-ops';
import { conditions, readLook, type TableLook } from './table-conditions';
import { hyphenPoints, kashidaShare, kashidaSlots, TATWEEL } from './text-fit';
import { Exclusion, freeSegments } from './wrap';
import { attr, child, childrenNamed, numAttr, onOff, twip } from './xml';
import { fontName } from './safe';
import { COMBINING, LTR_CHAR, RTL_CHAR } from './direction';
import { PartType } from './document.types.enum';
import { hiddenRunText } from './char-format';
import { M_NS } from './equation-symbols';
import { displayMathAlign, layoutMath, type MathBox } from './math-layout';
import { WINGDINGS_PUA } from './pdf-text-export/symbol-font-translate';

export interface FontSpec {
  family: string;
  sizePt: number;
  bold: boolean;
  italic: boolean;
  css: string;
  /** Character scale (w:w) as a factor, when not 1. */
  scale?: number;
}

export interface Seg {
  /** Author colour and kind of a tracked change on this text. */
  rev: { type: 'ins' | 'del'; color: string } | null;
  comment: boolean;
  kind: 'text' | 'tab' | 'image' | 'label' | 'sym';
  start: number;
  end: number;
  text: string;
  width: number;
  font: FontSpec;
  style: RunStyle;
  rtl: boolean;
  placeholder: boolean;
  /** Kind of the content control this text belongs to. */
  control?: string;
  /** Name of the field (PAGE, DATE, FORMTEXT...) whose result this text is. */
  field?: string;
  src?: string | null;
  height?: number;
  object?: number;
  shape?: boolean;
  leader?: string;
  tabVal?: string;
  tabStop?: number;
  /** Kashidas to draw: offset inside `text` after which they go, and how many. */
  kashida?: [number, number][];
  /** The line breaks after this segment with a hyphen. */
  hyphen?: boolean;
  /** The inline object of an image segment, for its own size and transform inside its turned box. */
  obj?: ObjectInline;
  /** Code of an index entry (XE) field, shown only with formatting marks. */
  xe?: string;
  /** Hidden text (w:vanish) at this point, shown only with formatting marks. */
  hidden?: string;
  /** The laid out equation of an OMML segment, drawn in place of its text. */
  math?: MathBox;
}

export interface Line {
  start: number;
  end: number;
  segs: Seg[];
  /** Inline indexes rather than objects: undo restores copies while cached lines stay valid. */
  anchors: number[];
  /** How far along the line, from its start, each anchor stands. */
  anchorAt?: number[];
  inlineShapes: { index: number; offset: number }[];
  /** Blank space above the line, left by a top-and-bottom wrapped object. */
  pushDown: number;
  natural: number;
  height: number;
  x: number;
  wordSpacing: number;
  letterSpacing: number;
  /** Continues the row of the previous line on the other side of a floating object. */
  cont: boolean;
  rtl: boolean;
  /** Footnotes referenced on this line. */
  notes: string[];
  pageBreakAfter: boolean;
  columnBreakAfter: boolean;
  isLast: boolean;
}

export interface ParaLayout {
  key: string;
  /** The list label the lines were broken with; a new label of the same width is patched into them. */
  labelText?: string;
  lines: Line[];
  attrs: ParaAttrs;
  before: number;
  after: number;
}

/** Vertical text turns lines and boxes about their top left corner (tbRl is 90, btLr is -90). */
export type Rotation = 90 | -90;

/** A turned object's text turns with it: degrees about a pivot at (ox, oy) from the draw's corner. */
export interface Turn {
  deg: number;
  ox: number;
  oy: number;
}

export type Draw =
  /** `w` and `attrs`: width of the column or cell the paragraph fills, and its resolved properties, for the ruler. */
  | {
      t: 'line';
      x: number;
      y: number;
      para: Paragraph;
      index: number;
      line: Line;
      story: string | null;
      rot?: Rotation;
      turn?: Turn[];
      w?: number;
      attrs?: ParaAttrs;
      /** The line is text of a shape that sits behind the body text (a watermark): it is drawn behind it too. */
      behind?: boolean;
    }
  | {
      t: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      fill?: string;
      borders?: BorderSet;
      /** The box of a table cell: an edge it shares with the next cell carries one border, not one from each cell. */
      cell?: boolean;
      rot?: Rotation;
      turn?: Turn[];
    }
  /** A line number in the margin (17.6.8). */
  /**
   * A line number; `line` is the numbered line, whose baseline the number sits on. `seg` counts the
   * restarts of the count on its page before it, and `rtl` puts it in the right margin.
   */
  | { t: 'num'; x: number; y: number; w: number; h: number; text: string; font: FontSpec; line: Line; seg: number; rtl: boolean }
  | {
      t: 'anchor';
      x: number;
      y: number;
      inline: ObjectInline;
      para: Paragraph;
      index: number;
      placed: boolean;
      inner: Draw[];
      story: string | null;
      /** The table cell the object is laid out in, in its row's pixels, for positions measured from the cell. */
      cell?: { x: number; y: number };
    }
  /** Invisible drag target on a table border. `index` is a grid column or a row number. */
  | {
      t: 'handle';
      axis: 'col' | 'row';
      x: number;
      y: number;
      len: number;
      table: number;
      index: number;
      bidi: boolean;
    };

interface FlowItem {
  h: number;
  before: number;
  after: number;
  draws: Draw[];
  glue: boolean;
  breakBefore: boolean;
  breakAfter: boolean | 'column';
  split?: (space: number) => [FlowItem, FlowItem] | null;
  notes?: string[];
  /** First line of a drop cap paragraph: the text after it flows beside the letter. `gap` is in pixels. */
  dropCap?: { margin: boolean; gap: number };
  /** Body paragraph line: lets the paginator break the rest of the paragraph again for a column or around objects. */
  src?: LineSource;
  /** Lines were broken around floating objects. */
  narrowed?: boolean;
  /** Counts for line numbering. */
  counted?: boolean;
  frame?: FrameBox;
  header?: FlowItem[];
  /** Body index of the block the item comes from. */
  blk?: number;
  /** For an item as the block's flow made it: its line's start offset, or its table row. */
  head?: number;
}

interface PartFit {
  h: number;
  /** Where the part's wrapping objects keep the body text away, on the page. */
  exclusions: Exclusion[];
}

/** Flow items made on demand: need(n) makes items up to index n when the blocks have them. */
interface FlowStream {
  items: FlowItem[];
  need(n: number): void;
}

const fixedStream = (items: FlowItem[]): FlowStream => ({ items, need: () => undefined });

interface FlowState {
  prev: { para: Paragraph; attrs: ParaAttrs } | null;
}

interface PageInfo {
  sect: Sect;
  first: boolean;
  number: number;
}

interface Paginated {
  pages: Page[];
  infos: PageInfo[];
  marks: PageMark[];
  /** Body draws of each page, before headers, footers and notes. */
  bodies: Draw[][];
  /** Pages paginated in this pass: [from, to). */
  fresh: [number, number];
  /** Reused pages whose line numbers moved on, and by how many lines. */
  relined: Map<number, number>;
  /** The number each kept page had in the saved layout; -1 for fresh pages. */
  oldNumbers: number[];
  /** Where pagination stopped at its deadline, to go on from; null when it reached the end. */
  next: NextPage | null;
}

/** The page a paused layout goes on with: how it starts and its place in the document. */
interface NextPage {
  mark: PageMark;
  info: PageInfo;
}

/** The last layout, kept so the next one can start where an edit begins to matter. */
interface Saved {
  inputs: LayoutInputs;
  marks: PageMark[];
  infos: PageInfo[];
  bodies: Draw[][];
  result: LayoutResult;
  total: number;
  sections: Sect[];
  /** The final w:sectPr the sections were read with; replaced, never edited in place. */
  finalSectPr: Element | null;
  state: BlockState;
  /** Set while the layout is paused: it covers the pages before this one only. */
  next: NextPage | null;
}

/** A paragraph of a table as laid out: the object, its revision (-1: has drawings) and properties. */
type InnerPara = [Paragraph, number, Element | null];

/**
 * Revision and properties of each body block as laid out, kept in arrays so the next edit is
 * found by comparing numbers and references rather than by looking every paragraph up.
 */
interface BlockState {
  /** Paragraph revision; -1 for a table, another block, or a paragraph with drawings. */
  revs: number[];
  pPrs: (Element | null)[];
  /** The paragraphs of each table, by body index. */
  inner: Map<number, InnerPara[]>;
}

interface SyncTable {
  bySig: Map<string, number>;
  marks: PageMark[];
  /** Body index where the blocks the edit left alone begin. */
  suffix: number;
  delta: number;
}

interface SigMemo {
  rev: number;
  pPr: Element | null;
  label: string;
  depth: number;
  /** Display numbers of the notes the paragraph refers to. */
  notes: string;
  /** Paragraph style definitions the layout read, see styleKey. */
  style: string;
  objects: boolean;
  sig: string;
  /** The preparation pass the label, depth, note numbers and style were read in; see LayoutEngine.pass. */
  pass: number;
}

interface ParaFlags {
  rev: number;
  sym: boolean;
  comments: boolean;
  fields: boolean;
  /** A field other than PAGE, whose result can depend on the page count. */
  count: boolean;
}

/** Header and footer paragraphs with fields are cached per page; the cache starts again at this size. */
const PAGE_CACHE_LIMIT = 20000;

interface ParaFacts {
  rev: number;
  /** Note keys referenced, in order. */
  notes: string[];
  /** Comment range starts (1) and ends (-1) by comment id. */
  marks: [string, number][];
}

/** State of one pagination pass, read where pages start. */
interface RunState {
  marks: PageMark[];
  infos: PageInfo[];
  expect: Page | null;
  sync: SyncTable | null;
  sections: number;
  sects: Sect[];
  balancing: number;
  /** Pages up to this index are laid out before the layout may pause. */
  minPage: number;
}

interface LineSource {
  para: Paragraph;
  x: number;
  ctx: Ctx;
  /** Model offset of this line's start. */
  from: number;
  /** Items of the paragraph from this one to its end. */
  rest: number;
  first: boolean;
  anchors: AnchorInline[];
}

/** A table's flow items and what they were laid out from. */
interface TableLayout {
  key: string;
  /** Everything but the rows: place, width, context and definitions. */
  frame: string;
  tblPr: Element | null;
  tblGrid: Element | null;
  items: FlowItem[];
  rows: CachedRow[];
}

/** Cache lookup for a table: `items` is set when the last layout still holds. */
interface TablePrep {
  t: Table;
  x: number;
  ctx: Ctx;
  slot: number | string;
  frame: string;
  reuse: CachedRow[] | null;
  rowKeys: string[];
  key: string;
  items?: FlowItem[];
}

interface TableEnv {
  layRow: (row: TableRow, rowIndex: number) => RowRuntime;
}

/** In-progress layout of a huge body table, a few rows per flow step. */
interface TableStream {
  prep: TablePrep;
  blk: number;
  env: TableEnv;
  runtimes: RowRuntime[];
  items: FlowItem[];
  emitted: number;
  headers: FlowItem[];
  settled: Set<string>;
  done: boolean;
}

/** A row's flow item with the row parts it was laid out from, which edits replace rather than change. */
interface CachedRow {
  row: TableRow;
  trPr: Element | null;
  cells: TableCell[];
  tcPrs: (Element | null)[];
  key: string;
  item: FlowItem;
}

function cachedRow(row: TableRow, key: string, item: FlowItem): CachedRow {
  return {
    row,
    trPr: row.trPr,
    cells: row.cells.slice(),
    tcPrs: row.cells.map(c => c.tcPr),
    key,
    item,
  };
}

function sameRow(old: CachedRow, row: TableRow): boolean {
  return (
    old.row === row &&
    old.trPr === row.trPr &&
    old.cells.length === row.cells.length &&
    row.cells.every((c, i) => c === old.cells[i] && c.tcPr === old.tcPrs[i])
  );
}

/**
 * Body tables this large are laid a few rows at a time, so a layout deadline can pause at a page
 * start inside the table. Smaller tables stay one step: a 40-row time-slice made Azm slower.
 */
const HUGE_TABLE_ROWS = 50;
const TABLE_ROW_BATCH = 8;

/** First row whose height can still change: a vMerge restart whose continue chain has not ended. */
function tableHold(rows: RowRuntime[]): number {
  let hold = rows.length;
  for (let r = 0; r < rows.length; r++) {
    for (const c of rows[r].cells) {
      if (c.merge !== 'restart') continue;
      let last = r;
      while (rows[last + 1]?.cells.some(o => o.gridIndex === c.gridIndex && o.merge === 'continue'))
        last++;
      const open =
        last === rows.length - 1 &&
        (last === r ||
          rows[last].cells.some(o => o.gridIndex === c.gridIndex && o.merge === 'continue'));
      if (open) hold = Math.min(hold, r);
    }
  }
  return hold;
}

function settleMerges(rows: RowRuntime[], settled: Set<string>, limit: number) {
  for (let r = 0; r < limit; r++) {
    for (const c of rows[r].cells) {
      if (c.merge !== 'restart') continue;
      const id = `${r}:${c.gridIndex}`;
      if (settled.has(id)) continue;
      let last = r;
      while (rows[last + 1]?.cells.some(o => o.gridIndex === c.gridIndex && o.merge === 'continue'))
        last++;
      if (last >= limit) continue;
      let have = 0;
      for (let k = r; k <= last; k++) have += rows[k].height;
      if (c.need > have) rows[last].height += c.need - have;
      for (let k = r; k < last; k++) rows[k].glue = true;
      settled.add(id);
    }
  }
}

const isHeaderRow = (trPr: Element | null) => onOff(child(trPr, 'tblHeader')) === true;

/** Paragraphs of a w:framePr text frame, laid out at the frame's own width. */
interface FrameBox {
  draws: Draw[];
  w: number;
  h: number;
  spec: FrameSpec;
}

export interface Page {
  notes: string[];
  noteWidth: number;
  noteX: number;
  index: number;
  width: number;
  height: number;
  draws: Draw[];
  key: string;
  top: number;
  bottom: number;
  headerRef: string | null;
  footerRef: string | null;
  /** Which of the section's headers and footers this page shows: first page, even page or default. */
  partType: PartType;
  /** Paragraph that ends this page's section, null for the last section. */
  source: Paragraph | null;
  /** In a flowing layout, the break that started this slice of the surface. */
  flowBreak?: 'page' | 'section';
}

/**
 * Web layout, draft view and read mode: the body flows down one surface cut into slices instead of
 * printed pages. Slices have no headers, footers, footnotes, page borders or line numbers, one column,
 * and only `pad` of margin at the sides; their tops and bottoms meet with no margin.
 */
export interface FlowLayout {
  /** Width of the surface in layout pixels; null keeps each section's own text width (draft view). */
  width: number | null;
  pad: number;
  /** Height of a slice in layout pixels. */
  height: number;
  /** Each slice ends where its content ends, so the slices read as one continuous surface. */
  trim: boolean;
  /** Read mode's text spacing: wider letters and words and taller lines, on screen only. */
  spread?: boolean;
}

/** Narrowest text a flowing layout breaks lines to, however small the window. */
export const MIN_FLOW_TEXT = 160;
/** Shortest slice a trimmed flowing layout keeps, so an empty one can still take the caret. */
const MIN_FLOW_SLICE = 24;

export interface LayoutResult {
  pages: Page[];
}

/** How far past the paper edge a negative indent may reach, in layout pixels (about 27 pt): a line a little wider than the page runs off it as in Word rather than wrapping. */
const PAPER_OVERHANG = 36;

interface Ctx {
  width: number;
  tableStyle: string | null;
  cond?: string[];
  story: string | null;
  pageNumber: number | null;
  pageCount: number | null;
  /** Number format of the section's page numbers (w:pgNumType w:fmt), for PAGE fields. */
  pageFmt?: string | null;
  /** Pages of the section the page belongs to, for SECTIONPAGES fields in headers and footers. */
  sectionPages?: number | null;
  nested?: boolean;
  /** Room between the column and the paper's left and right edges; a negative indent never reaches past them. */
  paper?: { left: number; right: number };
}

export { strongDirection } from './direction';

function cssFamily(name: string): string {
  return `"${fontName(name, 'Arial')}", Arial, "Segoe UI", "Noto Naskh Arabic", sans-serif`;
}

const specCache = new Map<string, FontSpec>();
const styleSpecs = new WeakMap<RunStyle, [FontSpec | undefined, FontSpec | undefined]>();
export function fontFor(style: RunStyle, complex: boolean): FontSpec {
  let pair = styleSpecs.get(style);
  if (!pair) styleSpecs.set(style, (pair = [undefined, undefined]));
  const slot = complex ? 1 : 0;
  return (pair[slot] ??= resolveFont(style, complex));
}

function resolveFont(style: RunStyle, complex: boolean): FontSpec {
  const name = complex ? style.fontCs : style.font;
  let size = complex ? style.sizeCs : style.size;
  if (style.vertAlign === 'superscript' || style.vertAlign === 'subscript') size *= 0.65;
  const bold = complex ? style.boldCs : style.bold;
  const italic = complex ? style.italicCs : style.italic;
  const scale = style.scale ? style.scale / 100 : 1;
  const key = `${name}|${size}|${bold}|${italic}|${scale}`;
  let f = specCache.get(key);
  if (!f) {
    const family = cssFamily(name);
    f = {
      family,
      sizePt: size,
      bold,
      italic,
      css: `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${(size * 96) / 72}px ${family}`,
    };
    if (scale !== 1) f.scale = scale;
    specCache.set(key, f);
  }
  return f;
}

const canvas = document.createElement('canvas').getContext('2d')!;
let widthCache = new Map<string, Map<string, number>>();
function measure(text: string, font: FontSpec, spacing: number): number {
  let m = widthCache.get(font.css);
  if (!m) widthCache.set(font.css, (m = new Map()));
  let w = m.get(text);
  if (w === undefined) {
    canvas.font = font.css;
    w = canvas.measureText(text).width;
    if (m.size >= WIDTH_CACHE_LIMIT) m.clear();
    m.set(text, w);
  }
  return w * (font.scale ?? 1) + spacing * text.length;
}

/** Each font's width cache starts again once it holds this many strings. */
const WIDTH_CACHE_LIMIT = 50000;

/** Measures a trial fragment (a prefix probed while splitting) without remembering it. */
function measureProbe(text: string, font: FontSpec, spacing: number): number {
  let w = widthCache.get(font.css)?.get(text);
  if (w === undefined) {
    canvas.font = font.css;
    w = canvas.measureText(text).width;
  }
  return w + spacing * text.length;
}

const heightCache = new Map<string, number>();
let specRatios = new WeakMap<FontSpec, number>();
/** Natural line height ratio including the font's line gap, which canvas metrics leave out. */
function lineRatio(font: FontSpec): number {
  let r = specRatios.get(font);
  if (r !== undefined) return r;
  const key = `${font.family}|${font.bold}|${font.italic}`;
  r = heightCache.get(key);
  if (r === undefined) {
    const probe = document.createElement('span');
    probe.textContent = 'Hgمج';
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;line-height:normal;font:${font.italic ? 'italic ' : ''}${font.bold ? 'bold ' : ''}100px/normal ${font.family}`;
    document.body.appendChild(probe);
    r = probe.getBoundingClientRect().height / 100 || 1.2;
    probe.remove();
    heightCache.set(key, r);
  }
  specRatios.set(font, r);
  return r;
}

/**
 * Fonts can finish loading after a first layout; callers clear measurements then. Returns whether
 * text measures differently now (a sample of the cached widths and line heights is measured again),
 * so laid out lines need breaking again.
 */
export function resetMeasurements(): boolean {
  const widths: [string, string, number][] = [];
  for (const [css, m] of widthCache) {
    let n = 0;
    for (const [text, w] of m) {
      widths.push([css, text, w]);
      if (++n >= 8) break;
    }
  }
  const heights = [...heightCache];
  widthCache = new Map();
  heightCache.clear();
  specRatios = new WeakMap();
  const font = (css: string) => ({ css }) as FontSpec;
  if (widths.some(([css, text, w]) => measure(text, font(css), 0) !== w)) return true;
  return heights.some(([key, r]) => {
    const [family, bold, italic] = key.split('|');
    return (
      lineRatio({
        family,
        bold: bold === 'true',
        italic: italic === 'true',
        css: '',
        sizePt: 0,
      }) !== r
    );
  });
}

const SYMBOL_BULLETS: Record<number, string> = WINGDINGS_PUA;
const labelIds = new WeakMap<object, number>();
let labelCount = 0;
const labelId = (o: object | null | undefined): number => {
  if (!o) return 0;
  let id = labelIds.get(o);
  if (!id) labelIds.set(o, (id = ++labelCount));
  return id;
};

/** Everything of a list label but its text that the lines of a paragraph depend on. */
function labelClass(label: ListLabel | undefined): string {
  if (!label) return '';
  return `${label.text ? 'T' : 'E'}.${label.suff}.${label.numFmt}.${labelId(label.rPr)}.${labelId(label.indent)}`;
}

/**
 * The layout with another label text in its first line, when the new text measures exactly as wide as
 * the old one, so no line breaks or tab stops move; null when it cannot be done safely.
 */
function relabel(hit: ParaLayout, text: string): ParaLayout | null {
  const first = hit.lines[0];
  if (!first || hit.labelText === undefined) return null;
  const old = cleanLabel(hit.labelText);
  const at = first.segs.findIndex(s => s.kind === 'label');
  const seg = first.segs[at];
  if (!seg || seg.text !== old) return null;
  const next = cleanLabel(text);
  if (measure(next, seg.font, seg.style.letterSpacing) !== seg.width) return null;
  const segs = first.segs.slice();
  segs[at] = { ...seg, text: next };
  return { ...hit, labelText: text, lines: [{ ...first, segs }, ...hit.lines.slice(1)] };
}

function cleanLabel(text: string): string {
  return text.replace(/[-]/g, c => SYMBOL_BULLETS[c.charCodeAt(0)] ?? '•');
}

/** A tab piece remembers the stop it reached, for drawing its leader. */
interface TabInfo {
  val: string;
  leader: string;
  px: number;
}

type TabPiece = Piece & { tabInfo?: TabInfo };

const SOFT_HYPHEN = '­';
const OVERFLOW = new Error('column overflow');

interface Piece {
  hyphen?: boolean;
  kind: 'text' | 'space' | 'tab' | 'break' | 'image' | 'sym' | 'anchor' | 'label';
  start: number;
  end: number;
  text: string;
  width: number;
  font: FontSpec;
  style: RunStyle;
  rtl: boolean;
  placeholder: boolean;
  control?: string;
  field?: string;
  rev?: Seg['rev'];
  comment?: boolean;
  /** No line break opportunity between this piece and the one before it. */
  glued: boolean;
  inline?: Inline;
  index?: number;
  note?: string;
  page?: boolean;
  column?: boolean;
  /** A text-wrapping break: the next line starts below the floating objects beside the text. */
  clear?: boolean;
  xe?: string;
  hidden?: string;
  math?: MathBox;
}

/**
 * What the editor knows about the edits since the last layout: the paragraphs whose revision or
 * properties changed (null when it lost track) and its structure epoch, which changes whenever blocks
 * are added, removed or replaced. With a hint the engine looks only at the touched paragraphs'
 * blocks; without one, or when the epoch moved, it compares every block.
 */
export interface LayoutHint {
  touched: readonly Paragraph[] | null;
  epoch: number;
}

export class LayoutEngine {
  /**
   * Paragraph line-break cache (body `cache`, header/footer `pageCache`, tables `tableCache`).
   * Hot path: incremental layout with `LayoutHint.touched` — compare with canvas-word warm relayout;
   * full invalidation via `invalidate()` / `PAGE_CACHE_LIMIT` on per-page headers.
   */
  /** Body paragraphs by id; header and footer paragraphs by id and page, since page fields differ per page. */
  private cache = new Map<number | string, ParaLayout>();
  private partHeights = new Map<string, PartFit>();
  /** Footnote heights by key, x and width; valid for one layout() call, since edits come between calls. */
  private noteHeights = new Map<string, number>();
  /** Headers and footers without fields, flowed once per part and width; valid for one layout() call. */
  private staticParts = new Map<string, FlowItem[]>();
  private partFields = new Map<string, boolean>();
  /** Header and footer paragraphs whose fields show the page number or count, by id and page. */
  private pageCache = new Map<number | string, ParaLayout>();
  private paraFlags = new WeakMap<Paragraph, ParaFlags>();
  private markMemo = new WeakMap<Paragraph, { rev: number; re: RegExp; marks: [number, number][] }>();
  private tableCache = new Map<number | string, TableLayout>();
  private labels = new Map<Paragraph, ListLabel>();
  private openComments = new Map<Paragraph, number>();
  /** Comments whose text is not shaded (resolved ones while they are hidden), and a cache key for them. */
  private hiddenComments = new Set<string>();
  private hiddenKey = '';
  /** Display number of each referenced note, in document order. */
  private noteNumbers = new Map<string, string>();
  /** Footnotes numbered again on each page: the place of each note among its page's notes, from the last pass. */
  private pageNumbers = new Map<string, number>();
  /** Body blocks hidden under folded headings, read from the fold state at each full pass. */
  private folded = new Map<Block, Paragraph>();
  private noteKey = '';
  private placeholderMarks = placeholderSource();
  placeholderRe = new RegExp(this.placeholderMarks, 'g');
  /** Lines counted so far for line numbering. */
  private lineNo = 0;
  /** Restarts of the line count on the current page after its start. */
  private lineSeg = 0;
  private saved: Saved | null = null;
  /** Last row laid out again in each table of this pass; Infinity when the rows are not independent. */
  private tableFresh = new Map<number | string, number>();
  private owner: Map<Paragraph, number> | null = null;
  private hintEpoch = -1;
  private hinted = false;
  /**
   * Counts the full preparations. Labels, comment depths, note numbers and style definitions only
   * change in one, so a paragraph's signature and row key stay valid across passes that kept the
   * last pass's preparation while its revision and properties are the same.
   */
  private pass = 0;
  private rowMemo = new WeakMap<Paragraph, { pass: number; rev: number; pPr: Element | null; key: string }>();
  private parity = false;
  /** Styles and numbering versions of the last preparation: labels hold while both match. */
  private prepKey = '';
  /** Notes and parts changed since the last layout, whose pages are drawn again. */
  private changedParts: Set<string> | null = null;
  private globalMemo: { token: string; key: string } | null = null;
  private sigMemo = new WeakMap<Paragraph, SigMemo>();
  private facts = new WeakMap<Paragraph, ParaFacts>();
  private forceFull = false;
  private deadline = Infinity;
  private run: RunState | null = null;
  private flowing: FlowLayout | null = null;

  constructor(private doc: DocxDocument) {}

  get flowLayout(): FlowLayout | null {
    return this.flowing;
  }

  /** Switches between printed pages (null) and a flowing surface; true when that changed the layout. */
  setFlow(flow: FlowLayout | null): boolean {
    const same =
      flow && this.flowing
        ? flow.width === this.flowing.width &&
          flow.pad === this.flowing.pad &&
          flow.height === this.flowing.height &&
          flow.trim === this.flowing.trim &&
          !!flow.spread === !!this.flowing.spread
        : flow === this.flowing;
    if (same) return false;
    this.flowing = flow ? { ...flow } : null;
    this.invalidate();
    return true;
  }

  /**
   * Lays the document out. Paragraph line breaks are cached; pagination starts again at the first
   * page an edit can change and stops as soon as a page starts exactly like one of the old layout,
   * whose pages from there on are reused. Changes it cannot bound lay everything out again.
   *
   * With a deadline (a performance.now() time) pagination may pause at the first page that starts
   * cleanly after it, past at least one new page: the result then holds the pages before it, and
   * `paused` is true until later calls, edits or not, have gone on to the end.
   */
  layout(until = Infinity, hint?: LayoutHint): LayoutResult {
    let result = this.layoutPass(until, hint);
    // Footnotes numbered again on each page need the pages first: lay out again with the numbers the pages gave.
    for (let round = 0; round < 3 && this.pageRestart(); round++) {
      const ordinals = pageOrdinals(result.pages);
      if (sameOrdinals(ordinals, this.pageNumbers)) break;
      this.pageNumbers = ordinals;
      this.invalidate();
      result = this.layoutPass(until);
    }
    return result;
  }

  /** Whether footnote marks start again on each page. */
  private pageRestart(): boolean {
    const foot = this.doc.noteSettings.foot;
    return !this.flowing && foot.restart === 'eachPage' && foot.pos !== 'sectEnd';
  }

  private layoutPass(until: number, hint?: LayoutHint): LayoutResult {
    this.noteHeights.clear();
    this.staticParts.clear();
    this.partFields.clear();
    this.tableFresh.clear();
    this.hinted = false;
    let quick = this.quickInputs(hint);
    if (!quick) {
      this.pass++;
      this.prepare();
      const all = this.splitSections();
      quick = { sections: all, inputs: this.inputs(all), state: this.blockState() };
    }
    const { sections, inputs, state } = quick;
    const saved = this.saved;
    // Blank pages before even and odd page sections depend on the parity of the page number there, which page starts record.
    this.parity = sections.some(s => s.type === 'oddPage' || s.type === 'evenPage');
    const plan =
      this.forceFull
        ? ({ kind: 'full' } as const)
        : planResume(
            saved?.inputs ?? null,
            saved?.marks ?? [],
            inputs,
            blk => this.firstChangedRow(blk, saved?.state, state),
            parts => this.firstPartPage(parts)
          );
    this.changedParts = plan.kind === 'resume' ? (plan.parts ?? null) : null;
    this.forceFull = false;
    if (plan.kind === 'same' && saved && !saved.next) return saved.result;
    this.deadline = until;
    let out: Paginated | null = null;
    try {
      if (plan.kind === 'same' && saved?.next) {
        const going = {
          ...saved,
          marks: [...saved.marks, saved.next.mark],
          infos: [...saved.infos, saved.next.info],
        };
        out = this.paginateAll(sections, going, { page: saved.marks.length, suffix: 0, delta: 0 });
      } else if (plan.kind === 'resume' && saved) {
        const res = this.undoRollback(saved, plan, inputs);
        try {
          out = this.paginateAll(sections, res.saved, res.plan);
        } catch (e) {
          if (e !== RESUME_FAILED) throw e;
        }
      }
      out ??= this.paginateAll(sections, null, null);
    } finally {
      this.deadline = Infinity;
    }
    const result = this.finish(out, saved);
    if (!hint) this.owner = null;
    else {
      if (!this.hinted) this.owner = this.ownerIndex();
      this.hintEpoch = hint.epoch;
    }
    this.saved = {
      inputs,
      marks: out.marks,
      infos: out.infos,
      bodies: out.bodies,
      result,
      total: result.pages.length,
      sections,
      finalSectPr: this.doc.finalSectPr,
      state,
      next: out.next,
    };
    return result;
  }

  /** The last layout paused at its deadline and does not reach the end of the document yet. */
  get paused(): boolean {
    return !!this.saved?.next;
  }

  /**
   * Marks placeholders written with these marks; false when they are the marks already in use.
   * Otherwise the caller lays the document out again.
   */
  setPlaceholderSyntax(syntax: PlaceholderSyntax): boolean {
    const source = placeholderSource(syntax);
    if (source === this.placeholderMarks) return false;
    this.placeholderMarks = source;
    this.placeholderRe = new RegExp(source, 'g');
    this.invalidate();
    return true;
  }

  /** Forgets the last layout and cached line breaks, so the next one is laid out in full (after fonts load, for one). */
  invalidate() {
    this.forceFull = true;
    this.globalMemo = null;
    this.cache.clear();
    this.pageCache.clear();
    this.tableCache.clear();
  }

  /** Pages laid out again in the last layout() call, for tests and diagnostics. */
  lastWork = { from: 0, to: 0, reused: 0 };

  /** Numbering labels, note numbers and comment depths for this pass. */
  private layoutPrepKey(doc = this.doc): string {
    return `${doc.stylesVersion}|${doc.numberingVersion}`;
  }

  private prepare() {
    const doc = this.doc;
    this.prepKey = this.layoutPrepKey(doc);
    this.partHeights.clear();
    this.labels = doc.numbering.computeLabels(doc.body, doc.styles);
    for (const part of doc.headers.values()) {
      for (const [p, l] of doc.numbering.computeLabels(part.blocks, doc.styles))
        this.labels.set(p, l);
    }
    this.noteNumbers = new Map();
    const notes = doc.noteSettings;
    const counter = { fn: notes.foot.start - 1, en: notes.end.start - 1 };
    this.openComments = new Map();
    this.hiddenComments = new Set(
      doc.showResolved ? [] : doc.comments.filter(c => c.done).map(c => c.id)
    );
    this.hiddenKey = [...this.hiddenComments].join(',');
    let depth = 0;
    eachParagraph(doc.body, p => {
      const f = this.factsOf(p);
      this.openComments.set(p, depth);
      for (const n of f.notes) {
        const foot = n.startsWith('fn:');
        const own = foot && this.pageRestart() ? this.pageNumbers.get(n) : undefined;
        const number = own !== undefined ? own + notes.foot.start - 1 : foot ? ++counter.fn : ++counter.en;
        this.noteNumbers.set(n, noteMark(number, (foot ? notes.foot : notes.end).fmt, formatNumber));
      }
      if (child(p.pPr, 'sectPr')) {
        if (notes.foot.restart === 'eachSect') counter.fn = notes.foot.start - 1;
        if (notes.end.restart === 'eachSect') counter.en = notes.end.start - 1;
      }
      for (const [id, step] of f.marks)
        if (!this.hiddenComments.has(id)) depth = Math.max(0, depth + step);
    });
    this.noteKey = [...this.noteNumbers].join(',');
    this.folded = hiddenByFolds(doc.body, p => headingLevelOf(doc.styles, p));
  }

  /** Signatures of everything the body layout reads, to find what an edit changed. */
  private inputs(sections: Sect[], sigs?: string[]): LayoutInputs {
    const doc = this.doc;
    return {
      sigs: sigs ?? doc.body.map(b => this.blockSig(b)),
      blocks: doc.body.slice(),
      global: this.globalKey(),
      sects: sections.map(s => s.sig),
      starts: sections.map(s => s.base),
      parts: this.partsMap(),
    };
  }

  /**
   * After undo a block's revision drops; resume must not match tail page marks from the longer layout,
   * and must not resume mid-paragraph when the mark still reflects the edit.
   */
  private undoRollback(
    saved: Saved,
    plan: Extract<ResumePlan, { kind: 'resume' }>,
    inputs: LayoutInputs
  ): { saved: Saved; plan: Extract<ResumePlan, { kind: 'resume' }> } {
    const prevSigs = saved.inputs.sigs;
    const sigs = inputs.sigs;
    let ch = 0;
    const min = Math.min(prevSigs.length, sigs.length);
    while (ch < min && prevSigs[ch] === sigs[ch]) ch++;
    if (ch >= min) return { saved, plan };
    const blk = inputs.blocks[ch];
    if (blk.type !== 'p' || blk.rev >= saved.state.revs[ch]) return { saved, plan };
    return { saved, plan: { ...plan, tailSync: false } };
  }

  /** Everything outside the body blocks the body layout reads. */
  private globalToken(): string {
    const doc = this.doc;
    const parts: string[] = [
      this.hiddenKey,
      doc.styles.commonSig(),
      String(doc.numberingVersion),
      noteSettingsKey(doc.noteSettings),
      String(doc.showResolved),
      String(doc.evenAndOdd),
      String(doc.mirrorMargins),
      String(doc.gutterAtTop),
      String(doc.defaultTabPx),
      hyphenationKey(doc.hyphenation),
      String(doc.defsVersion),
    ];
    for (const b of this.folded.keys()) parts.push(`fold${b.id}`);
    return parts.join('|');
  }

  private globalKey(): string {
    const token = this.globalToken();
    const hit = this.globalMemo;
    if (hit?.token === token) return hit.key;
    const key = token;
    this.globalMemo = { token, key };
    return key;
  }

  /**
   * What the layout of a paragraph reads from the definitions, beyond what every paragraph shares:
   * its paragraph style chain by content, the default tab, and the document's title, properties and
   * file name for a paragraph with fields.
   */
  private styleKey(p: Paragraph, fields: boolean): string {
    const sheet = this.doc.styles;
    const a = sheet.para(p.pPr);
    const numbered = !!(a.numId && a.numId !== '0');
    return `${sheet.styleSig(sheet.paragraphStyleId(p.pPr))}.${sheet.commonSig()}.${this.doc.defaultTabPx}.s${this.doc.stylesVersion}${numbered ? `.l${this.doc.numberingVersion}` : ''}${fields ? `.m${this.doc.defsVersion}` : ''}`;
  }

  /** Identity, revision and style definitions of the paragraphs of a note, header or text box. */
  private partRevs(blocks: Block[]): string {
    let s = '';
    for (const p of walkParagraphs(blocks)) s += `${p.id}.${p.rev}.${this.styleKey(p, this.flagsOf(p).fields)},`;
    return s;
  }

  /** The paragraph revisions of every note and header or footer part, to find which of them an edit changed. */
  private partsMap(): Map<string, string> {
    const out = new Map<string, string>();
    for (const [k, n] of this.doc.notes) out.set(`n:${k}`, this.partRevs(n.blocks));
    for (const [k, h] of this.doc.headers) out.set(`h:${k}`, this.partRevs(h.blocks));
    return out;
  }

  /** The first page of the last layout that shows one of the changed parts; see planResume. */
  private firstPartPage(parts: Set<string>): number | null {
    const pages = this.saved?.result.pages ?? [];
    let first = -1;
    for (const key of parts) {
      let at = -1;
      if (key.startsWith('h:')) {
        const ref = key.slice(2);
        at = pages.findIndex(p => p.headerRef === ref || p.footerRef === ref);
      } else {
        const note = key.slice(2);
        at = pages.findIndex(p => p.notes.includes(note));
        if (at < 0) return null;
      }
      if (at >= 0 && (first < 0 || at < first)) first = at;
    }
    return first;
  }

  /**
   * The inputs after an edit that kept every body block in place and changed only the text of
   * some paragraphs: no paragraph properties, list membership, note references or comment marks.
   * List labels, note numbers and comment depths of the last pass still hold, so only the edited
   * blocks get a new signature, instead of a pass over every paragraph per keystroke. Null when
   * the edit needs the full preparation.
   */
  /** Row of the table at body index `blk` that holds its first changed paragraph; null when rows are not independent or nothing is known. */
  private firstChangedRow(blk: number, was: BlockState | undefined, now: BlockState): number | null {
    const t = this.doc.body[blk];
    if (!was || t?.type !== 'tbl') return null;
    const a = was.inner.get(blk);
    const b = now.inner.get(blk);
    if (!a || !b || a.length !== b.length) return null;
    let k = 0;
    while (k < a.length && a[k][0] === b[k][0] && a[k][1] === b[k][1] && a[k][2] === b[k][2]) k++;
    if (k === a.length) return null;
    let n = 0;
    for (let r = 0; r < t.rows.length; r++) {
      let count = 0;
      for (const c of t.rows[r].cells) eachParagraph(c.blocks, () => count++);
      if (k < n + count) return r;
      n += count;
    }
    return null;
  }

  /** Body index of every paragraph, table cells included, valid while the editor's structure epoch is the one in `hintEpoch`. */
  private ownerIndex(): Map<Paragraph, number> {
    const owner = new Map<Paragraph, number>();
    this.doc.body.forEach((b, i) => eachParagraph([b], p => owner.set(p, i)));
    return owner;
  }

  private quickInputs(hint?: LayoutHint): { sections: Sect[]; inputs: LayoutInputs; state: BlockState } | null {
    const saved = this.saved;
    const doc = this.doc;
    if (!saved || this.forceFull) return null;
    const prev = saved.inputs;
    const st = saved.state;
    const body = doc.body;
    if (this.prepKey !== this.layoutPrepKey(doc)) return null;
    if (prev.blocks.length !== body.length) return this.splicedInputs();
    let hidden = '';
    if (!doc.showResolved) {
      let n = 0;
      for (const c of doc.comments) if (c.done) hidden += (n++ ? ',' : '') + c.id;
    }
    if (hidden !== this.hiddenKey) return null;
    const changed: number[] = [];
    let ok = true;
    let near: Set<number> | null = null;
    if (hint?.touched && this.owner && hint.epoch === this.hintEpoch && doc.finalSectPr === saved.finalSectPr) {
      near = new Set<number>();
      for (const p of hint.touched) {
        const at = this.owner.get(p);
        if (at === undefined) {
          near = null;
          break;
        }
        near.add(at);
      }
    }
    /** True when the paragraph changed since its signature; clears `ok` unless only its text did. */
    const check = (p: Paragraph): boolean => {
      const m = this.sigMemo.get(p);
      if (m && m.rev === p.rev && m.pPr === p.pPr && !m.objects) return false;
      const before = this.facts.get(p);
      const after = this.factsOf(p);
      if (!m || m.pPr !== p.pPr || !before || !sameFacts(before, after)) ok = false;
      return true;
    };
    const scan = near ? [...near].sort((a, b) => a - b) : null;
    for (let k = 0; k < (scan ? scan.length : body.length) && ok; k++) {
      const i = scan ? scan[k] : k;
      const b = body[i];
      if (!sameBodyBlock(prev.blocks[i], b)) return null;
      if (b.type === 'p') {
        if ((b.rev !== st.revs[i] || b.pPr !== st.pPrs[i]) && check(b)) changed.push(i);
      } else if (b.type === 'tbl') {
        const list = st.inner.get(i) ?? [];
        let n = 0;
        let dirty = false;
        eachParagraph([b], p => {
          const e = list[n++];
          if (!e || e[0] !== p) ok = false;
          else if (e[1] !== p.rev || e[2] !== p.pPr) dirty = check(p) || dirty;
        });
        if (n !== list.length) ok = false;
        if (dirty) changed.push(i);
      }
    }
    if (!ok || this.globalKey() !== prev.global) return null;
    this.hinted = !!scan;
    this.partHeights.clear();
    const sigs = prev.sigs.slice();
    for (const i of changed) sigs[i] = this.blockSig(body[i]);
    const sections = doc.finalSectPr === saved.finalSectPr ? saved.sections : this.splitSections();
    return { sections, inputs: this.inputs(sections, sigs), state: this.blockState(st, changed) };
  }

  /**
   * quickInputs for an edit that added or removed whole plain paragraphs, as Enter, Backspace across
   * a paragraph mark and pasting lines do: blocks before and after the changed run keep their
   * signatures and state, the later ones shifted by the change in length. Plain means no list
   * membership, note reference, comment mark or section break, in the paragraphs that went and the
   * ones that came, so no label, note number or comment depth of any other paragraph can change.
   * Null when anything else changed, or the body has several sections.
   */
  private splicedInputs(): { sections: Sect[]; inputs: LayoutInputs; state: BlockState } | null {
    const saved = this.saved;
    const doc = this.doc;
    if (!saved || saved.next || saved.sections.length !== 1 || saved.sections[0].source) return null;
    if (doc.finalSectPr !== saved.finalSectPr || this.prepKey !== this.layoutPrepKey(doc)) return null;
    const prev = saved.inputs;
    const st = saved.state;
    const body = doc.body;
    const oldLen = prev.blocks.length;
    const newLen = body.length;
    let hidden = '';
    if (!doc.showResolved) {
      let n = 0;
      for (const c of doc.comments) if (c.done) hidden += (n++ ? ',' : '') + c.id;
    }
    if (hidden !== this.hiddenKey) return null;
    const min = Math.min(oldLen, newLen);
    let head = 0;
    while (head < min && body[head] === prev.blocks[head]) head++;
    let tail = 0;
    while (tail < min - head && body[newLen - 1 - tail] === prev.blocks[oldLen - 1 - tail]) tail++;
    const plain = (p: Paragraph, gone: boolean): boolean => {
      if (sectPrOf(p.pPr)) return false;
      const numId = doc.styles.para(p.pPr).numId;
      if (numId && numId !== '0') return false;
      if (gone && this.labels.has(p)) return false;
      const f = gone ? this.facts.get(p) : this.factsOf(p);
      return !!f && !f.notes.length && !f.marks.length;
    };
    for (let i = head; i < oldLen - tail; i++) {
      const b = prev.blocks[i];
      if (b.type !== 'p' || !plain(b, true)) return null;
    }
    for (let i = head; i < newLen - tail; i++) {
      const b = body[i];
      if (b.type !== 'p' || !plain(b, false)) return null;
    }
    const delta = newLen - oldLen;
    const changed: number[] = [];
    let ok = true;
    const check = (p: Paragraph): boolean => {
      const m = this.sigMemo.get(p);
      if (m && m.rev === p.rev && m.pPr === p.pPr && !m.objects) return false;
      const before = this.facts.get(p);
      const after = this.factsOf(p);
      if (!m || m.pPr !== p.pPr || !before || !sameFacts(before, after)) ok = false;
      return true;
    };
    const visit = (b: Block, now: number, was: number) => {
      if (b.type === 'p') {
        if ((b.rev !== st.revs[was] || b.pPr !== st.pPrs[was]) && check(b)) changed.push(now);
      } else if (b.type === 'tbl') {
        const list = st.inner.get(was) ?? [];
        let n = 0;
        let dirty = false;
        eachParagraph([b], p => {
          const e = list[n++];
          if (!e || e[0] !== p) ok = false;
          else if (e[1] !== p.rev || e[2] !== p.pPr) dirty = check(p) || dirty;
        });
        if (n !== list.length) ok = false;
        if (dirty) changed.push(now);
      }
    };
    for (let i = 0; i < head && ok; i++) visit(body[i], i, i);
    for (let i = newLen - tail; i < newLen && ok; i++) visit(body[i], i, i - delta);
    if (!ok || this.globalKey() !== prev.global) return null;
    let depth = 0;
    if (head) {
      let last: Paragraph | null = null;
      const before = body[head - 1];
      if (before.type === 'p') last = before;
      else if (before.type === 'tbl') eachParagraph([before], p => (last = p));
      if (!last) return null;
      depth = this.openComments.get(last) ?? 0;
      for (const [id, step] of this.factsOf(last).marks)
        if (!this.hiddenComments.has(id)) depth = Math.max(0, depth + step);
    }
    const added = newLen - tail - head;
    for (let i = head; i < head + added; i++) {
      this.openComments.set(body[i] as Paragraph, depth);
      changed.push(i);
    }
    this.partHeights.clear();
    const cut = oldLen - tail;
    const gap = <T>(list: T[], fill: T): T[] => list.slice(0, head).concat(new Array<T>(added).fill(fill), list.slice(cut));
    const inner = new Map<number, InnerPara[]>();
    for (const [k, v] of st.inner) inner.set(k < head ? k : k + delta, v);
    const shifted: BlockState = { revs: gap(st.revs, -1), pPrs: gap(st.pPrs, null), inner };
    const sigs = gap(prev.sigs, '');
    for (const i of changed) sigs[i] = this.blockSig(body[i]);
    const sections = [{ ...saved.sections[0], blocks: body.slice() }];
    return { sections, inputs: this.inputs(sections, sigs), state: this.blockState(shifted, changed) };
  }

  /**
   * The block state of the body as just signed: from scratch, or from the previous state with the
   * changed blocks read again.
   */
  private blockState(prev?: BlockState, changed: number[] = []): BlockState {
    const body = this.doc.body;
    const revOf = (p: Paragraph) => (this.sigMemo.get(p)?.objects ? -1 : p.rev);
    const st: BlockState = prev
      ? { revs: prev.revs.slice(), pPrs: prev.pPrs.slice(), inner: new Map(prev.inner) }
      : {
          revs: new Array<number>(body.length).fill(-1),
          pPrs: new Array<Element | null>(body.length).fill(null),
          inner: new Map(),
        };
    const indexes = prev ? changed : body.map((_, i) => i);
    for (const i of indexes) {
      const b = body[i];
      if (b.type === 'p') {
        st.revs[i] = revOf(b);
        st.pPrs[i] = b.pPr;
      } else if (b.type === 'tbl') {
        const list: InnerPara[] = [];
        eachParagraph([b], p => list.push([p, revOf(p), p.pPr]));
        st.inner.set(i, list);
      }
    }
    return st;
  }

  private blockSig(b: Block): string {
    if (b.type === 'tbl') {
      let s = `t${b.id}`;
      eachParagraph([b], p => (s += `,${this.paraSig(p)}`));
      return s;
    }
    return b.type === 'p' ? this.paraSig(b) : `r${b.id}`;
  }

  /**
   * Identity, revision, list label, comment depth and section properties of a paragraph, and the
   * paragraphs of its text boxes. Remembered per paragraph object while those stay the same.
   */
  private paraSig(p: Paragraph): string {
    const memo = this.sigMemo.get(p);
    if (memo && memo.pass === this.pass && memo.rev === p.rev && memo.pPr === p.pPr && !memo.objects) return memo.sig;
    const label = this.labels.get(p)?.text ?? '';
    const depth = this.openComments.get(p) ?? 0;
    const style = this.styleKey(p, this.flagsOf(p).fields);
    const refs = this.factsOf(p).notes;
    const notes = refs.length ? refs.map(k => this.noteNumbers.get(k) ?? '').join(',') : '';
    let m = this.sigMemo.get(p);
    if (m && m.rev === p.rev && m.pPr === p.pPr && m.label === label && m.depth === depth && m.notes === notes && m.style === style) m.pass = this.pass;
    else {
      const sect = sectPrOf(p.pPr);
      const base = `${p.id}.${p.rev}.${label}.${depth}${notes ? `.n${notes}` : ''}.${style}`;
      const objects = p.inlines.some(i => i.kind === 'image' || i.kind === 'anchor');
      m = {
        rev: p.rev,
        pPr: p.pPr,
        label,
        depth,
        notes,
        style,
        objects,
        sig: sect ? `${base}§${xmlText(sect)}` : base,
        pass: this.pass,
      };
      this.sigMemo.set(p, m);
    }
    if (!m.objects) return m.sig;
    let s = m.sig;
    for (const i of p.inlines) {
      if (i.kind !== 'image' && i.kind !== 'anchor') continue;
      for (const shape of objectShapes(i)) if (shape.blocks) s += `[${this.partRevs(shape.blocks)}]`;
    }
    return s;
  }

  /** Note references and comment range marks of a paragraph, remembered while it is unchanged. */
  private factsOf(p: Paragraph): ParaFacts {
    let f = this.facts.get(p);
    if (f?.rev === p.rev) return f;
    f = { rev: p.rev, notes: [], marks: [] };
    for (const i of p.inlines) {
      if (i.kind === 'sym') {
        const fn = attr(child(i.run, 'footnoteReference'), 'id');
        const en = attr(child(i.run, 'endnoteReference'), 'id');
        if (fn) f.notes.push('fn:' + fn);
        if (en) f.notes.push('en:' + en);
      } else if (
        i.kind === 'hidden' &&
        (i.el.localName === 'commentRangeStart' || i.el.localName === 'commentRangeEnd')
      ) {
        f.marks.push([attr(i.el, 'id') ?? '', i.el.localName === 'commentRangeStart' ? 1 : -1]);
      }
    }
    this.facts.set(p, f);
    return f;
  }

  /**
   * Paginates the sections. With a saved layout and a plan, pages before the plan's page are kept,
   * pagination starts at that page's recorded start, and stops at the first new page that starts
   * like a page of the saved layout after the edit; the saved pages from there on are reused.
   */
  private paginateAll(
    sections: Sect[],
    saved: Saved | null,
    plan: { page: number; suffix: number; delta: number; tailSync?: boolean } | null
  ): Paginated {
    const keep = saved && plan ? plan.page : 0;
    const resume = saved && keep > 0 ? saved.marks[keep] : null;
    const pages: Page[] = saved ? saved.result.pages.slice(0, keep) : [];
    const infos: PageInfo[] = saved ? saved.infos.slice(0, keep) : [];
    const marks: PageMark[] = saved ? saved.marks.slice(0, keep) : [];
    const bodies: Draw[][] = saved ? saved.bodies.slice(0, keep) : [];
    const oldNumbers = infos.map(i => i.number);
    let sync: SyncTable | null = null;
    if (saved && plan) {
      const tailSync = plan.tailSync !== false;
      const bySig = new Map<string, number>();
      if (tailSync) {
        saved.marks.forEach((m, i) => {
          if (i > keep && m.sig) bySig.set(m.sig, i);
        });
      }
      sync = { bySig, marks: saved.marks, suffix: plan.suffix, delta: plan.delta };
    }
    let cur: PageCursor | null = null;
    let number = keep ? infos[keep - 1].number : 0;

    const newPage = (s: Sect, firstOfSection: boolean): PageCursor => {
      number++;
      const recount = s.lnNum?.restart === 'newPage' || !s.lnNum;
      if (recount) this.lineNo = 0;
      this.lineSeg = 0;
      const hdr = this.partFit(s, 'header', firstOfSection, number);
      const ftr = this.partFit(s, 'footer', firstOfSection, number);
      const hdrH = hdr?.h ?? 0;
      const ftrH = ftr?.h ?? 0;
      const top = s.top < 0 ? -s.top : Math.max(s.top, s.headerDist + hdrH);
      const bottom = s.h - Math.max(Math.abs(s.bottom), s.footerDist + ftrH);
      const page: Page = {
        index: pages.length,
        width: s.w,
        height: s.h,
        draws: [],
        key: '',
        top,
        bottom,
        source: s.source,
        notes: [],
        noteWidth: s.w - s.left - s.right,
        noteX: s.left,
        headerRef: this.partRef(s, 'header', firstOfSection, number),
        footerRef: this.partRef(s, 'footer', firstOfSection, number),
        partType:
          firstOfSection && s.titlePg
            ? PartType.First
            : this.doc.evenAndOdd && number % 2 === 0
              ? PartType.Even
              : PartType.Default,
      };
      pages.push(page);
      infos.push({ sect: s, first: firstOfSection, number });
      marks.push({
        sig: null,
        blk: -1,
        from: 0,
        k: s.k,
        first: firstOfSection,
        lineNo: 0,
        chained: !recount,
        cut: false,
        suppress: false,
        seen: -1,
        hdr: false,
      });
      if (this.run) this.run.expect = page;
      return {
        page,
        y: top,
        top,
        bottom,
        x: s.left,
        start: true,
        column: 0,
        dx: 0,
        colTop: top,
        maxY: top,
        suppressGap: false,
        pendingAfter: 0,
        // Body text wraps around the header's and footer's wrapping objects as around its own.
        exclusions: [...(hdr?.exclusions ?? []), ...(ftr?.exclusions ?? [])],
      };
    };

    this.lineNo = 0;
    this.run = {
      marks,
      infos,
      expect: null,
      sync,
      sections: sections.length,
      sects: sections,
      balancing: 0,
      minPage: keep,
    };
    let hit: SyncHit | null = null;
    let pause: PauseHit | null = null;
    const startK = resume ? resume.k : 0;
    try {
      for (let k = startK; k < sections.length; k++) {
        const s = sections[k];
        const x = colX(s, 0);
        const ctx: Ctx = {
          width: s.colW[0],
          tableStyle: null,
          story: null,
          pageNumber: null,
          pageCount: null,
          paper: s.colW.length === 1 ? { left: x, right: s.w - x - s.colW[0] } : undefined,
        };
        const last = k === sections.length - 1;
        let stream: FlowStream;
        if (resume && k === startK && !resume.first) {
          // A page inside the section, as turning to it would have made it.
          number = saved!.infos[keep].number - 1;
          cur = newPage(s, false);
          cur.suppressGap = resume.suppress;
          this.resumeLines(resume, cur);
          stream = this.stream(s, x, ctx, resume.blk - s.base, resume.from, last);
        } else {
          if (s.pageStart !== null) number = s.pageStart - 1;
          const sameGeometry = cur && cur.page.width === s.w && cur.page.height === s.h;
          const opened = !cur || s.type !== 'continuous' || !sameGeometry;
          if (!cur || opened) {
            const after = !!cur;
            const wantsOdd = s.type === 'oddPage';
            if (
              after &&
              !this.flowing &&
              (wantsOdd || s.type === 'evenPage') &&
              (number + 1) % 2 === (wantsOdd ? 0 : 1)
            )
              newPage(s, false);
            cur = newPage(s, true);
            if (after && this.flowing) cur.page.flowBreak = 'section';
          }
          if (s.lnNum?.restart === 'newSection') this.restartLines(marks[cur.page.index], opened);
          if (resume && k === startK) this.resumeLines(resume, cur);
          stream = this.stream(s, x, ctx, 0, 0, last);
          cur.column = 0;
          cur.dx = 0;
          cur.colTop = cur.y;
          cur.maxY = cur.y;
        }
        // Columns above a continuous section break end level with each other (17.18.77).
        const next = sections[k + 1];
        const balance =
          s.cols > 1 && next?.type === 'continuous' && next.w === s.w && next.h === s.h;
        cur = this.paginate(stream, cur, s, newPage, balance, !!resume && k === startK && !resume.first && resume.hdr);
        if (s.cols > 1) cur.y = cur.maxY;
      }
    } catch (e) {
      if (e instanceof PauseHit) pause = e;
      else if (e instanceof SyncHit) hit = e;
      else throw e;
    } finally {
      this.run = null;
    }
    let next: NextPage | null = null;
    if (pause) {
      next = { mark: marks[pause.page], info: infos[pause.page] };
      pages.length = infos.length = marks.length = pause.page;
    }
    const fresh: [number, number] = [keep, hit ? hit.newPage : pages.length];
    const relined = new Map<number, number>();
    for (let i = fresh[0]; i < fresh[1]; i++) {
      bodies[i] = pages[i].draws;
      oldNumbers[i] = -1;
    }
    if (hit && saved && plan) {
      pages.length = infos.length = marks.length = bodies.length = oldNumbers.length = hit.newPage;
      let n = hit.newPage ? infos[hit.newPage - 1].number : 0;
      const renumber = (info: PageInfo) =>
        (n = info.first && info.sect.pageStart !== null ? info.sect.pageStart : n + 1);
      const lines = hit.lines;
      let counting = lines !== 0;
      const shift = (m: PageMark, counted = false): PageMark => ({
        ...m,
        k: m.k + sections.length - saved.inputs.sects.length,
        blk: m.blk < 0 ? m.blk : m.blk + plan.delta,
        seen: m.seen < 0 ? m.seen : m.seen + plan.delta,
        lineNo: counted ? m.lineNo + lines : m.lineNo,
      });
      for (let i = hit.oldPage; i < saved.marks.length; i++) {
        const info = saved.infos[i];
        const old = saved.marks[i];
        counting &&= i === hit.oldPage || old.chained;
        const body = counting ? shiftLineNumbers(saved.bodies[i], lines, (t, f) => measure(t, f, 0)) : null;
        if (body) relined.set(pages.length, lines);
        pages.push(saved.result.pages[i]);
        infos.push({ ...info, number: renumber(info) });
        marks.push(shift(old, counting));
        counting &&= !old.cut;
        bodies.push(body ?? saved.bodies[i]);
        oldNumbers.push(info.number);
      }
      const later = saved.next;
      if (later)
        next = {
          mark: shift(later.mark, counting && later.mark.chained),
          info: { ...later.info, number: renumber(later.info) },
        };
    }
    this.lastWork = { from: fresh[0], to: fresh[1], reused: pages.length - (fresh[1] - fresh[0]) };
    return { pages, infos, marks, bodies, fresh, relined, oldNumbers, next };
  }

  /**
   * Headers, footers, footnotes and page borders over the body of each page. Kept pages keep their
   * drawing unless their number or the page count changed and a header or footer shows fields.
   */
  private finish(out: Paginated, saved: Saved | null): LayoutResult {
    const total = out.pages.length;
    // While paused the count is not final; pages showing it are drawn again once it is.
    const oldTotal = out.next ? total : (saved?.total ?? -1);
    const varies = new Map<string | null, boolean>();
    const shows = (ref: string | null) => {
      let v = varies.get(ref);
      if (v === undefined)
        varies.set(ref, (v = !!ref && hasFields(this.doc.headers.get(ref)?.blocks ?? [])));
      return v;
    };
    const counted = new Map<string | null, boolean>();
    const showsCount = (ref: string | null) => {
      let v = counted.get(ref);
      if (v === undefined) {
        v = false;
        if (ref) for (const q of walkParagraphs(this.doc.headers.get(ref)?.blocks ?? [])) v = v || this.flagsOf(q).count;
        counted.set(ref, v);
      }
      return v;
    };
    const sectionPages = new Map<Sect, number>();
    for (const info of out.infos) sectionPages.set(info.sect, (sectionPages.get(info.sect) ?? 0) + 1);
    const pages = out.pages.map((p, i) => {
      const info = out.infos[i];
      const isFresh = i >= out.fresh[0] && i < out.fresh[1];
      const renumbered = out.oldNumbers[i] !== info.number;
      const recounted = total !== oldTotal;
      const furniture = info.sect.mirror || info.sect.vAlign !== 'top';
      const redraw =
        !!this.changedParts &&
        (this.changedParts.has(`h:${p.headerRef}`) || this.changedParts.has(`h:${p.footerRef}`));
      const redrawn =
        redraw ||
        ((renumbered || recounted) && furniture) ||
        (renumbered && (shows(p.headerRef) || shows(p.footerRef))) ||
        (recounted && (showsCount(p.headerRef) || showsCount(p.footerRef)));
      const lines = out.relined.get(i);
      if (!isFresh && !redrawn && !lines) return p.index === i ? p : withIndex(p, i);
      if (!isFresh && !redrawn && lines && !info.sect.turn) {
        const moved = Object.assign(withIndex(p, i), { draws: shiftLineNumbers(p.draws, lines, (t, f) => measure(t, f, 0)) ?? p.draws });
        lazyKey(moved, `|${this.hiddenKey}|${this.doc.defsVersion}`);
        return moved;
      }
      const page: Page = isFresh ? p : Object.assign(withIndex(p, i), { notes: p.notes.slice() });
      const sect = info.sect;
      if (sect.turn) Object.assign(page, { width: sect.w, height: sect.h });
      const shift =
        !this.flowing && sect.mirror && info.number % 2 === 0 ? sect.right - sect.left : 0;
      const side = shift ? { ...sect, left: sect.left + shift, right: sect.right - shift } : sect;
      page.noteX = side.left;
      const body = this.alignBody(out.bodies[i], page, sect, shift);
      const framed = sect.pageBorders && bordersShown(sect.borderDisplay, info.first) ? [sect.pageBorders, ...(sect.pageShadow ? [sect.pageShadow] : [])] : [];
      const frame = framed.length && shift && sect.borderFromText ? shiftDraws(framed, shift, 0) : framed;
      const border = frame[0] ?? null;
      page.draws = [...frame, ...body];
      const inSection = sectionPages.get(sect) ?? total;
      this.drawPart(page, side, 'header', info.first, info.number, total, inSection);
      this.drawPart(page, side, 'footer', info.first, info.number, total, inSection);
      this.drawNotes(page, side, contentBottom(body));
      if (sect.turn) turnPage(page, sect.turn, border);
      if (this.flowing?.trim)
        page.height = Math.max(MIN_FLOW_SLICE, Math.ceil(contentBottom(page.draws)));
      lazyKey(page, `|${this.hiddenKey}|${this.doc.defsVersion}`);
      return page;
    });
    return { pages };
  }

  private paginate(
    source: FlowStream,
    start: PageCursor,
    s: Sect,
    newPage: (s: Sect, first: boolean) => PageCursor,
    balance = false,
    headersFirst = false
  ): PageCursor {
    const items = source.items;
    let cur = start;
    /** The page about to start was reached by keep-with-next pulling lines off the last one. */
    let pulled = false;
    let pageStart = 0;
    const counts: number[] = [];
    const noteCounts: number[] = [];
    const lineNos: number[] = [];
    const checked = new Set<FlowItem>();
    /** Where this section's part of the current page starts, for balancing its columns. */
    const mark = (i: number) => ({
      i,
      draws: cur.page.draws.length,
      notes: cur.page.notes.length,
      lineNo: this.lineNo,
      y: cur.y,
      start: cur.start,
      suppress: cur.suppressGap,
      after: cur.pendingAfter,
      excl: cur.exclusions.length,
    });
    let seg = mark(0);
    let newSeg = false;
    const notesHeight = (extra: string[] | undefined) => {
      const own = cur.page.notes;
      if (!own.length && !extra?.length) return 0;
      const { noteX, noteWidth } = cur.page;
      let h = 14;
      for (const k of own) h += this.noteHeight(k, noteX, noteWidth);
      if (extra)
        for (const k of extra) if (!own.includes(k)) h += this.noteHeight(k, noteX, noteWidth);
      return h;
    };
    const place = (it: FlowItem, gap: number) => {
      cur.y += gap;
      counts.push(cur.page.draws.length);
      noteCounts.push(cur.page.notes.length);
      lineNos.push(this.lineNo);
      if (!this.flowing)
        for (const n of it.notes ?? []) if (!cur.page.notes.includes(n)) cur.page.notes.push(n);
      if (it.frame) this.placeFrame(it.frame, cur, s);
      for (const d of it.draws) emit(cur.page, d, cur, s);
      if (it.counted && s.lnNum) this.lineNumber(it, cur, s);
      cur.y += it.h;
      cur.maxY = Math.max(cur.maxY, cur.y);
      cur.pendingAfter = it.after;
      cur.start = false;
      if (it.dropCap) {
        const line = it.draws.find(d => d.t === 'line');
        const box = line?.t === 'line' ? line : null;
        if (box) {
          const { margin, gap } = it.dropCap;
          const left = box.x + cur.dx - (box.line.rtl ? gap : 0) - 4;
          const right = box.x + cur.dx + box.line.natural + (box.line.rtl ? 0 : gap) + 4;
          if (!margin)
            cur.exclusions.push({
              left,
              right,
              top: cur.y - it.h,
              bottom: cur.y,
              side: 'bothSides',
            });
          cur.y -= it.h;
        }
      }
    };
    /** Keep-with-next looks back over the items of the current page or column only. */
    const restart = () => {
      counts.length = 0;
      noteCounts.length = 0;
      lineNos.length = 0;
    };
    const turn = (next: FlowItem | undefined, natural = true, wholePage = false) => {
      if (next) checked.delete(next);
      if (!wholePage && cur.column < s.cols - 1) {
        cur.column++;
        cur.dx = colX(s, cur.column) - colX(s, 0);
        cur.y = cur.colTop;
        cur.start = true;
        cur.suppressGap = true;
        cur.pendingAfter = 0;
        restart();
        return;
      }
      this.separators(cur, s);
      cur = newPage(s, false);
      if (!natural && this.flowing) cur.page.flowBreak = 'page';
      cur.colTop = cur.y;
      cur.suppressGap = natural;
      counts.length = 0;
      if (next?.header) for (const h of next.header) place(h, 0);
      cur.headerDraws = cur.page.draws.length;
      cur.start = true;
      cur.pendingAfter = 0;
      restart();
      newSeg = true;
    };
    let i = 0;
    if (headersFirst) {
      source.need(1);
      const first = items[0];
      if (first?.header) for (const h of first.header) place(h, 0);
      cur.headerDraws = cur.page.draws.length;
      cur.start = true;
      cur.pendingAfter = 0;
      restart();
      seg = mark(0);
    }
    for (;;) {
      source.need(i + 1);
      if (i >= items.length) break;
      if (newSeg) {
        seg = mark(i);
        newSeg = false;
      }
      const head = items[i];
      const run = this.run;
      if (run) {
        if (run.expect === cur.page) {
          run.expect = null;
          this.markStart(head, cur, s, pulled);
        }
        pulled = false;
        const m = run.marks[cur.page.index];
        if (m && head.blk !== undefined && head.blk > m.seen) m.seen = head.blk;
      }
      if (head.src && !checked.has(head)) {
        // The paragraph's last line keeps the spacing the next block's contextual spacing leaves it.
        source.need(i + head.src.rest);
        const gapHere = cur.start && cur.suppressGap ? 0 : cur.pendingAfter + head.before;
        const redone = this.relayout(
          head,
          items[i + head.src.rest - 1]?.after ?? 0,
          cur,
          s,
          gapHere
        );
        if (redone) {
          for (const n of redone) n.blk = head.blk;
          items.splice(i, head.src.rest, ...redone);
        }
        checked.add(items[i]);
      }
      const it = items[i];
      if (it.breakBefore && !(cur.start && cur.page.draws.length === 0)) {
        turn(it, false, true);
        pageStart = i;
        if (!checked.has(it)) continue;
      }
      const gap = cur.start && cur.suppressGap ? 0 : cur.pendingAfter + it.before;
      const limit = cur.bottom - notesHeight(this.flowing ? [] : it.notes);
      if (cur.y + gap + it.h > limit + 0.01) {
        const space = limit - cur.y - gap;
        const parts = space > 0 ? it.split?.(space) : null;
        if (parts) {
          parts[0].blk = parts[1].blk = it.blk;
          place(parts[0], gap);
          items[i] = parts[1];
          parts[1].header = it.header;
          turn(parts[1]);
          pageStart = i;
          continue;
        }
        let j = i;
        while (j > pageStart && items[j - 1].glue) j--;
        if (j > pageStart && j < i) {
          cur.page.draws.length = counts[j - pageStart];
          cur.page.notes.length = noteCounts[j - pageStart];
          this.lineNo = lineNos[j - pageStart];
          i = j;
          pulled = true;
          turn(items[i]);
          pageStart = i;
          continue;
        }
        if (i > pageStart || !cur.start) {
          turn(it);
          pageStart = i;
          continue;
        }
      }
      place(it, gap);
      if (it.breakAfter) {
        turn(items[i + 1], false, it.breakAfter !== 'column');
        pageStart = i + 1;
      }
      i++;
    }
    if (balance && seg.i < items.length) {
      if (this.run) this.run.balancing++;
      try {
        return this.balance(items.slice(seg.i), seg, cur, s, newPage);
      } finally {
        if (this.run) this.run.balancing--;
      }
    }
    this.separators(cur, s);
    return cur;
  }

  /**
   * Records how a page starts. A clean start gets a signature of the state pagination carries into
   * it; when it equals the start of a page of the old layout after the edited blocks, everything
   * from there on comes out the same, so pagination stops.
   */
  private markStart(head: FlowItem, cur: PageCursor, s: Sect, pulled: boolean) {
    const run = this.run!;
    const index = cur.page.index;
    const m = run.marks[index];
    const info = run.infos[index];
    m.k = s.k;
    m.blk = head.blk ?? -1;
    m.from = head.head ?? 0;
    m.lineNo = this.lineNo;
    m.suppress = cur.suppressGap;
    const own = cur.headerDraws ?? 0;
    m.hdr = own > 0;
    const clean =
      head.head !== undefined &&
      m.blk >= 0 &&
      !pulled &&
      !run.balancing &&
      cur.start &&
      cur.page.draws.length === own &&
      info.sect === s;
    if (!clean) return;
    const parity = this.doc.evenAndOdd || this.parity ? info.number % 2 : '';
    const blk = this.doc.body[m.blk];
    const id = blk.id;
    let hdrRows = '';
    if (m.hdr && blk.type === 'tbl') {
      let hc = 0;
      while (hc < blk.rows.length && isHeaderRow(blk.rows[hc].trPr)) hc++;
      hdrRows = `|h${hc}`;
    }
    m.sig = `${run.sections - s.k}|${info.first ? 1 : 0}|${cur.page.headerRef}|${cur.page.footerRef}|${cur.top}|${cur.bottom}|${m.suppress ? 1 : 0}|${parity}|${id}|${m.from}|${own}|${own ? cur.y : 0}${hdrRows}`;
    const found = run.sync?.bySig.get(m.sig);
    const lines = found === undefined ? 0 : this.lineNo - run.sync!.marks[found].lineNo;
    const sync = lines && !lineShiftFits(run.sects, lines) ? null : run.sync;
    const old = sync ? found : undefined;
    // The block before the page start must be unchanged too: its spacing can reach this page.
    if (
      sync &&
      old !== undefined &&
      m.blk > sync.suffix &&
      sync.marks[old].blk === m.blk - sync.delta
    )
      throw new SyncHit(index, old, lines);
    // A page inside the one edited table that starts after its last changed row: the rows from there on are the old ones.
    const table = sync && old !== undefined ? this.doc.body[m.blk] : null;
    if (
      sync &&
      old !== undefined &&
      table?.type === 'tbl' &&
      m.blk === sync.suffix - 1 &&
      sync.delta === 0 &&
      sync.marks[old].blk === m.blk &&
      m.from > (this.tableFresh.get(table.id) ?? Infinity)
    )
      throw new SyncHit(index, old, lines);
    if (index > run.minPage && performance.now() > this.deadline) throw new PauseHit(index);
  }

  /**
   * Re-flows the last page of a section with the shortest column height that still holds its
   * content, so the columns end level with each other.
   */
  private balance(
    rest: FlowItem[],
    seg: {
      draws: number;
      notes: number;
      lineNo: number;
      y: number;
      start: boolean;
      suppress: boolean;
      after: number;
      excl: number;
    },
    cur: PageCursor,
    s: Sect,
    newPage: (s: Sect, first: boolean) => PageCursor
  ): PageCursor {
    const page = cur.page;
    const bottom = cur.bottom;
    const at = (h: number, p: Page): PageCursor => ({
      ...cur,
      page: p,
      y: seg.y,
      column: 0,
      dx: 0,
      colTop: seg.y,
      maxY: seg.y,
      bottom: seg.y + h,
      start: seg.start,
      suppressGap: seg.suppress,
      pendingAfter: seg.after,
      exclusions: cur.exclusions.slice(0, seg.excl),
    });
    const fits = (h: number): boolean => {
      this.lineNo = seg.lineNo;
      try {
        const probe = at(h, { ...page, draws: [], notes: page.notes.slice(0, seg.notes) });
        return (
          this.paginate(fixedStream(rest.slice()), probe, s, () => {
            throw OVERFLOW;
          }).maxY <=
          seg.y + h + 0.01
        );
      } catch (e) {
        if (e !== OVERFLOW) throw e;
        return false;
      }
    };
    let lo = 0;
    let hi = bottom - seg.y;
    for (let k = 0; k < 16 && hi - lo > 0.5; k++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    page.draws.length = seg.draws;
    page.notes.length = seg.notes;
    this.lineNo = seg.lineNo;
    const out = this.paginate(fixedStream(rest.slice()), at(hi, page), s, newPage);
    out.bottom = bottom;
    return out;
  }

  /** w:sep: a rule down the middle of each gap between columns, as tall as the longest column. */
  private separators(cur: PageCursor, s: Sect) {
    if (!s.sep || s.cols < 2 || cur.maxY <= cur.colTop) return;
    for (let c = 0; c < s.cols - 1; c++) {
      const x = s.bidi ? colX(s, c) - s.colGap[c] / 2 : colX(s, c) + s.colW[c] + s.colGap[c] / 2;
      cur.page.draws.push({
        t: 'rect',
        x,
        y: cur.colTop,
        w: 0,
        h: cur.maxY - cur.colTop,
        borders: { left: { style: 'single', size: 4, color: '#000000', space: 0 } },
      });
    }
  }

  /** Numbers every countBy-th body line in the margin beside its column (17.6.8). */
  private lineNumber(it: FlowItem, cur: PageCursor, s: Sect) {
    const n = s.lnNum!;
    const value = n.start + ++this.lineNo;
    const line = it.draws.find(d => d.t === 'line');
    if (value % n.by || line?.t !== 'line') return;
    const font = fontFor(this.doc.styles.run(null, null), false);
    const text = String(value);
    const w = measure(text, font, 0);
    const left = colX(s, cur.column);
    const x = s.bidi ? left + s.colW[cur.column] + n.dist : left - n.dist - w;
    cur.page.draws.push({ t: 'num', x, y: cur.y + line.y, w, h: line.line.height, text, font, line: line.line, seg: this.lineSeg, rtl: s.bidi });
  }

  /** A section restarting the count: at the top of the page it opened, or partway down a page. */
  private restartLines(mark: PageMark, opened: boolean) {
    this.lineNo = 0;
    if (opened) mark.chained = false;
    else {
      this.lineSeg++;
      mark.cut = true;
    }
  }

  /** The count as the page a resumed layout starts at had it. */
  private resumeLines(mark: PageMark, cur: PageCursor) {
    this.lineNo = mark.lineNo;
    this.run!.marks[cur.page.index].chained = mark.chained;
  }

  /** Places a text frame: page, margin or column relative, then keeps the following text off it. */
  private placeFrame(box: FrameBox, cur: PageCursor, s: Sect) {
    const f = box.spec;
    const colLeft = colX(s, cur.column);
    const [hx, hw] =
      f.hAnchor === 'page'
        ? [0, s.w]
        : f.hAnchor === 'margin'
          ? [s.left, s.w - s.left - s.right]
          : [colLeft, s.colW[cur.column]];
    const [vy, vh] =
      f.vAnchor === 'page'
        ? [0, s.h]
        : f.vAnchor === 'margin'
          ? [cur.top, cur.bottom - cur.top]
          : [cur.y, 0];
    const align = (a: string | null, origin: number, room: number, size: number, offset: number) =>
      a === 'center'
        ? origin + (room - size) / 2
        : a === 'right' || a === 'bottom' || a === 'outside'
          ? origin + room - size
          : a
            ? origin
            : origin + offset;
    const x = align(f.xAlign, hx, hw, box.w, f.x);
    const y = f.vAnchor === 'text' ? vy + f.y : align(f.yAlign, vy, vh, box.h, f.y);
    for (const d of box.draws) cur.page.draws.push({ ...d, x: d.x + x, y: d.y + y } as Draw);
    if (f.wrap === 'none') return;
    cur.exclusions.push({
      left: x - f.hSpace,
      right: x + box.w + f.hSpace,
      top: y - f.vSpace,
      bottom: y + box.h + f.vSpace,
      side: f.wrap === 'notBeside' ? 'full' : 'bothSides',
    });
  }

  /**
   * Breaks the rest of a paragraph again from one of its lines: at the width of the column it
   * lands in and around the floating objects on the page, its own included.
   */
  private relayout(
    it: FlowItem,
    lastAfter: number,
    cur: PageCursor,
    s: Sect,
    gap: number
  ): FlowItem[] | null {
    const src = it.src!;
    const width = s.colW[cur.column] ?? src.ctx.width;
    const y = cur.y + gap;
    const x = src.x + cur.dx;
    for (const a of src.first ? src.anchors : []) {
      if (a.wrapping !== 'none' && !a.behind)
        cur.exclusions.push(anchorExclusion(a, placeAnchor(a, x, y, cur, s)));
    }
    const near = cur.exclusions.some(e => e.bottom > y && e.top < cur.bottom);
    if (!near && width === src.ctx.width && !it.narrowed) return null;
    const ctx = width === src.ctx.width ? src.ctx : { ...src.ctx, width };
    const para = src.para;
    const label = this.labels.get(para);
    const attrs = this.effective(para, ctx, label);
    const narrow = near
      ? (top: number, h: number) => freeSegments(cur.exclusions, y + top, h, x, width)
      : undefined;
    const lines = this.breakLines(para, attrs, label, ctx, narrow, src.from);
    const pl: ParaLayout = {
      key: '',
      lines,
      attrs,
      before: twip(attrs.before ?? 0),
      after: twip(attrs.after ?? 0),
    };
    const items = this.paragraphItems(para, pl, src.x, ctx, src.from);
    items[0].before = it.before;
    items[items.length - 1].after = lastAfter;
    for (const n of items) n.narrowed = near;
    return items;
  }
  private noteCtx(key: string, width: number): Ctx {
    return { width, tableStyle: null, story: key, pageNumber: null, pageCount: null, nested: true };
  }

  private noteHeight(key: string, x: number, width: number): number {
    const slot = `${key}|${x}|${width}`;
    let h = this.noteHeights.get(slot);
    if (h === undefined) {
      const note = this.doc.notes.get(key);
      h = note ? stackHeight(this.flow(note.blocks, x, this.noteCtx(key, width))) : 0;
      this.noteHeights.set(slot, h);
    }
    return h;
  }

  /** Footnotes sit above the bottom margin, under a short rule. */
  /** The body draws of a page moved sideways for a mirrored page, down for a centred or bottom aligned one and spread for a justified one (17.6.23). */
  private alignBody(body: Draw[], page: Page, s: Sect, dx: number): Draw[] {
    let dy = 0;
    if (!this.flowing && s.vAlign !== 'top' && body.length) {
      const notes = page.notes.length
        ? page.notes.reduce((h, k) => h + this.noteHeight(k, page.noteX, page.noteWidth), 14)
        : 0;
      const free = page.bottom - notes - contentBottom(body);
      if (free > 0 && s.vAlign === 'both') return justifyBody(dx ? shiftDraws(body, dx, 0) : body, free, (d, by) => shiftDraws([d], 0, by)[0]);
      if (free > 0) dy = s.vAlign === 'center' ? free / 2 : free;
    }
    return dx || dy ? shiftDraws(body, dx, dy) : body.slice();
  }

  private drawNotes(p: Page, s: Sect, textBottom: number) {
    if (!p.notes.length) return;
    const total = p.notes.reduce((h, k) => h + this.noteHeight(k, p.noteX, p.noteWidth), 14);
    let y = p.bottom - total;
    if (this.doc.noteSettings.foot.pos === 'beneathText') y = Math.min(y, textBottom + NOTE_GAP);
    const ruleX = s.bidi ? p.noteX + p.noteWidth - 200 : p.noteX;
    p.draws.push({
      t: 'rect',
      x: ruleX,
      y: y + 6,
      w: 200,
      h: 1,
      borders: { top: { style: 'single', size: 4, color: '#000000', space: 0 } },
    });
    y += 14;
    const cursor = { top: s.top, bottom: s.h - s.bottom, dx: 0 } as PageCursor;
    for (const k of p.notes) {
      const note = this.doc.notes.get(k);
      if (!note) continue;
      const items = this.flow(note.blocks, p.noteX, this.noteCtx(k, p.noteWidth));
      let after = 0;
      items.forEach((it, i) => {
        y += i ? after + it.before : 0;
        cursor.y = y;
        for (const d of it.draws) emit(p, d, cursor, s);
        y += it.h;
        after = it.after;
      });
    }
  }

  /** Notes that stand at the end of a section: endnotes follow the last paragraph of the document unless set to the end of each section. */
  private sectionNoteKeys(s: Sect, last: boolean): string[] {
    const { foot, end } = this.doc.noteSettings;
    if (foot.pos !== 'sectEnd' && end.pos !== 'sectEnd')
      return last ? [...this.noteNumbers.keys()].filter(k => k.startsWith('en:')) : [];
    const keys: string[] = [];
    eachParagraph(s.blocks, p => {
      for (const k of this.factsOf(p).notes) {
        const own = k.startsWith('fn:') ? foot.pos === 'sectEnd' : end.pos === 'sectEnd';
        if (own) keys.push(k);
      }
    });
    if (last && end.pos !== 'sectEnd') keys.push(...[...this.noteNumbers.keys()].filter(k => k.startsWith('en:')));
    return keys;
  }

  /** The notes under a short rule, in order of their references; the rule starts at the right in a right-to-left section. */
  private sectionNotes(keys: string[], x: number, ctx: Ctx, rtl: boolean): FlowItem[] {
    if (!keys.length) return [];
    const rule: FlowItem = {
      h: 14,
      before: 12,
      after: 0,
      glue: true,
      breakBefore: false,
      breakAfter: false,
      draws: [
        {
          t: 'rect',
          x: rtl ? x + ctx.width - 200 : x,
          y: 6,
          w: 200,
          h: 1,
          borders: { top: { style: 'single', size: 4, color: '#000000', space: 0 } },
        },
      ],
    };
    const out = [rule];
    for (const k of keys) {
      const note = this.doc.notes.get(k);
      if (note) out.push(...this.flow(note.blocks, x, this.noteCtx(k, ctx.width)));
    }
    return out;
  }

  private pageOptions(): PageOptions {
    return { mirrorMargins: this.doc.mirrorMargins, gutterAtTop: this.doc.gutterAtTop };
  }

  private splitSections(): Sect[] {
    const out: Sect[] = [];
    let blocks: Block[] = [];
    for (const b of this.doc.body) {
      blocks.push(b);
      const sect = b.type === 'p' ? sectPrOf(b.pPr) : null;
      if (sect) {
        out.push(this.shape(readSection(sect, blocks, b as Paragraph, this.pageOptions())));
        blocks = [];
      }
    }
    if (blocks.length || !out.length)
      out.push(this.shape(readSection(this.doc.finalSectPr, blocks, null, this.pageOptions())));
    // Sections without their own header or footer of a kind use the previous section's.
    const prev = { header: new Map<string, string>(), footer: new Map<string, string>() };
    let base = 0;
    out.forEach((s, k) => {
      s.k = k;
      s.base = base;
      base += s.blocks.length;
      for (const kind of ['header', 'footer'] as const) {
        for (const t of ['default', 'first', 'even']) {
          if (s.refs[kind][t]) prev[kind].set(t, s.refs[kind][t]!);
          else if (prev[kind].has(t)) s.refs[kind][t] = prev[kind].get(t)!;
        }
      }
    });
    return out;
  }

  /** A section as a flowing layout lays it out: its text width (or the surface's), one column, no page furniture. */
  private shape(s: Sect): Sect {
    const flow = this.flowing;
    if (!flow) return turnedSection(s);
    const text = Math.max(
      MIN_FLOW_TEXT,
      flow.width === null ? s.w - s.left - s.right : flow.width - 2 * flow.pad
    );
    return {
      ...s,
      w: text + 2 * flow.pad,
      h: flow.height,
      top: 0,
      bottom: 0,
      left: flow.pad,
      right: flow.pad,
      headerDist: 0,
      footerDist: 0,
      cols: 1,
      colW: [text],
      colGap: [0],
      sep: false,
      lnNum: null,
      pageBorders: null,
      pageShadow: null,
    };
  }

  private partRef(
    s: Sect,
    kind: 'header' | 'footer',
    first: boolean,
    number: number
  ): string | null {
    if (this.flowing) return null;
    const refs = s.refs[kind];
    if (first && s.titlePg) return refs['first'] ?? null;
    if (this.doc.evenAndOdd && number % 2 === 0) return refs['even'] ?? null;
    return refs['default'] ?? null;
  }

  private partItems(
    ref: string,
    s: Sect,
    number: number | null,
    total: number | null,
    sectionPages: number | null = null
  ): FlowItem[] {
    const part = this.doc.headers.get(ref);
    if (!part) return [];
    const ctx: Ctx = {
      width: s.w - s.left - s.right,
      tableStyle: null,
      story: 'part:' + ref,
      pageNumber: number ?? 1,
      pageCount: total ?? 1,
      pageFmt: s.pageFmt,
      sectionPages,
      paper: { left: s.left, right: s.right },
    };
    return this.flow(part.blocks, s.left, ctx);
  }

  /** The height of a header or footer and the room its wrapping objects keep the body text from. */
  private partFit(s: Sect, kind: 'header' | 'footer', first: boolean, number: number): PartFit | null {
    const ref = this.partRef(s, kind, first, number);
    if (!ref) return null;
    // Measured once per part and page geometry in a layout pass, not once per page.
    const key = `${kind}|${partKey(ref, s)}`;
    let fit = this.partHeights.get(key);
    if (fit === undefined) {
      const items = this.wrapPart(this.partItems(ref, s, null, null), s, kind);
      const h = stackHeight(items);
      fit = { h, exclusions: this.partExclusions(items, s, partTop(s, kind, h)) };
      this.partHeights.set(key, fit);
    }
    return fit;
  }

  /**
   * A header or footer with its text broken around its own wrapping objects. A footer stands on its
   * bottom, so its objects move when wrapping makes it taller: a few rounds settle where they go.
   */
  private wrapPart(items: FlowItem[], s: Sect, kind: 'header' | 'footer'): FlowItem[] {
    let out = items;
    for (let round = 0; round < 3; round++) {
      const h = stackHeight(out);
      const top = partTop(s, kind, h);
      const exclusions = this.partExclusions(out, s, top);
      if (!exclusions.length) return items;
      const next = this.breakPartAround(items, exclusions, top);
      if (stackHeight(next) === h) return next;
      out = next;
    }
    return out;
  }

  /** Where the wrapping objects of a header or footer laid out from `top` keep text away. */
  private partExclusions(items: FlowItem[], s: Sect, top: number): Exclusion[] {
    const out: Exclusion[] = [];
    const cur = partCursor(s);
    stackTops(items, top, (it, y) => {
      for (const d of it.draws) {
        if (d.t !== 'anchor' || d.placed || d.cell || d.inline.kind !== 'anchor') continue;
        const a = d.inline as AnchorInline;
        if (a.wrapping === 'none' || a.behind) continue;
        cur.y = y;
        out.push(anchorExclusion(a, placeAnchor(a, d.x, y + d.y, cur, s)));
      }
    });
    return out;
  }

  /** Breaks each paragraph of a header or footer laid out from `top` again around `exclusions`. */
  private breakPartAround(items: FlowItem[], exclusions: Exclusion[], top: number): FlowItem[] {
    const out: FlowItem[] = [];
    let y = top;
    let after = 0;
    for (let i = 0; i < items.length; ) {
      const it = items[i];
      const gap = out.length ? after + it.before : 0;
      let next: FlowItem[] = [it];
      let used = 1;
      const src = it.src;
      if (src?.first) {
        const lineTop = y + gap;
        used = src.rest;
        if (exclusions.some(e => e.bottom > lineTop)) {
          const label = this.labels.get(src.para);
          const attrs = this.effective(src.para, src.ctx, label);
          const width = src.ctx.width;
          const narrow = (t: number, h: number) => freeSegments(exclusions, lineTop + t, h, src.x, width);
          const lines = this.breakLines(src.para, attrs, label, src.ctx, narrow, 0);
          const pl: ParaLayout = {
            key: '',
            lines,
            attrs,
            before: twip(attrs.before ?? 0),
            after: twip(attrs.after ?? 0),
          };
          next = this.paragraphItems(src.para, pl, src.x, src.ctx);
          next[0].before = it.before;
          next[next.length - 1].after = items[i + used - 1]?.after ?? 0;
        } else next = items.slice(i, i + used);
      }
      for (const n of next) {
        y += out.length ? after + n.before : 0;
        y += n.h;
        after = n.after;
        out.push(n);
      }
      i += used;
    }
    return out;
  }

  private drawPart(
    p: Page,
    s: Sect,
    kind: 'header' | 'footer',
    first: boolean,
    number: number,
    total: number,
    sectionPages: number
  ) {
    const ref = this.partRef(s, kind, first, number);
    if (!ref) return;
    let fields = this.partFields.get(ref);
    if (fields === undefined)
      this.partFields.set(ref, (fields = !staticPart(this.doc.headers.get(ref)?.blocks ?? [])));
    let items: FlowItem[] | undefined;
    if (fields) items = this.wrapPart(this.partItems(ref, s, number, total, sectionPages), s, kind);
    else {
      const key = `${kind}|${partKey(ref, s)}`;
      items = this.staticParts.get(key);
      if (!items)
        this.staticParts.set(key, (items = this.wrapPart(this.partItems(ref, s, number, total), s, kind)));
    }
    const cursor = partCursor(s);
    stackTops(items, partTop(s, kind, stackHeight(items)), (it, y) => {
      cursor.y = y;
      for (const d of it.draws) emit(p, d, cursor, s);
    });
  }

  /** Turns blocks into unbreakable vertical items. `x` is the left edge of the container. */
  private flow(blocks: Block[], x: number, ctx: Ctx): FlowItem[] {
    const items: FlowItem[] = [];
    const st: FlowState = { prev: null };
    for (let k = 0; k < blocks.length; ) k = this.flowBlock(blocks, k, x, ctx, items, st);
    return items;
  }

  /**
   * A section's body flow from block `start`, made as pagination asks for it. With `from`, the
   * first block starts at the line beginning at that offset, or at that table row.
   */
  private stream(
    s: Sect,
    x: number,
    ctx: Ctx,
    start: number,
    from: number,
    last: boolean
  ): FlowStream {
    const items: FlowItem[] = [];
    const st: FlowState = { prev: this.prevBefore(s.blocks, start, ctx) };
    let k = start;
    let tail = false;
    let skip = from > 0;
    let tableWork: TableStream | null = null;

    const stamp = (n0: number, blk: number, head0: number, table: boolean) => {
      for (let j = n0; j < items.length; j++) {
        const it = items[j];
        it.blk = blk;
        it.head = table ? head0 + (j - n0) : (it.src?.from ?? 0);
      }
    };

    const takeSkip = (n0: number): boolean => {
      if (!skip) return true;
      let at = n0;
      while (at < items.length && items[at].head !== from) at++;
      if (at < items.length) {
        items.splice(n0, at - n0);
        skip = false;
        return true;
      }
      items.length = n0;
      return false;
    };

    const step = (): boolean => {
      if (tableWork) {
        const n0 = items.length;
        const head0 = tableWork.emitted;
        const more = this.tableAdvance(tableWork);
        items.push(...more);
        stamp(n0, tableWork.blk, head0, true);
        tableWork.emitted += more.length;
        const found = takeSkip(n0);
        if (tableWork.done) {
          k += 1;
          st.prev = null;
          tableWork = null;
          if (skip) throw RESUME_FAILED;
        }
        return found || !!tableWork;
      }
      if (k >= s.blocks.length) {
        if (tail) return false;
        tail = true;
        const notes = this.sectionNotes(this.sectionNoteKeys(s, last), x, ctx, s.bidi);
        for (const it of notes) it.blk = s.base + s.blocks.length;
        items.push(...notes);
        return notes.length > 0;
      }
      const b = s.blocks[k];
      const blk = s.base + k;
      if (
        b.type === 'tbl' &&
        b.rows.length >= HUGE_TABLE_ROWS &&
        this.deadline < Infinity &&
        !ctx.nested &&
        !ctx.story
      ) {
        const prep = this.tablePrep(b, x, ctx);
        if (!prep.items && !prep.reuse) {
          tableWork = {
            prep,
            blk,
            env: this.tableEnv(b, x, ctx),
            runtimes: [],
            items: [],
            emitted: 0,
            headers: [],
            settled: new Set(),
            done: false,
          };
          return step();
        }
        const n0 = items.length;
        const all = prep.items ?? this.tableFinish(prep);
        items.push(...all);
        stamp(n0, blk, 0, true);
        k += 1;
        st.prev = null;
        if (!takeSkip(n0) && skip) throw RESUME_FAILED;
        return true;
      }
      const n0 = items.length;
      const table = b.type === 'tbl';
      k = this.flowBlock(s.blocks, k, x, ctx, items, st);
      stamp(n0, blk, 0, table);
      if (!takeSkip(n0) && skip) throw RESUME_FAILED;
      return true;
    };
    return {
      items,
      need: n => {
        while (items.length <= n && step());
      },
    };
  }

  /** What flow() remembers from the blocks before `start` for contextual spacing. */
  private prevBefore(blocks: Block[], start: number, ctx: Ctx): FlowState['prev'] {
    let k = start - 1;
    while (k >= 0 && blocks[k].type === 'raw') k--;
    const b = blocks[k];
    if (b?.type !== 'p') return null;
    const pl = this.paragraph(b, ctx);
    return pl.attrs.frame && !ctx.nested && !ctx.story ? null : { para: b, attrs: pl.attrs };
  }

  /** Adds the items of block `k`, with the paragraphs that share its frame; returns the next block. */
  private flowBlock(
    blocks: Block[],
    k: number,
    x: number,
    ctx: Ctx,
    items: FlowItem[],
    st: FlowState
  ): number {
    const b = blocks[k];
    if (this.folded.size && this.folded.has(b)) return k + 1;
    if (b.type === 'p') {
      const pl = this.paragraph(b, ctx);
      const frame = !ctx.nested && !ctx.story ? pl.attrs.frame : undefined;
      if (frame) {
        // Neighbouring paragraphs with the same frame properties share one frame.
        const group = [b];
        const key = frameKey(frame);
        for (
          let n = blocks[k + 1];
          n?.type === 'p' && frameKey(this.paragraph(n, ctx).attrs.frame) === key;
          n = blocks[k + 1]
        ) {
          group.push(n);
          k++;
        }
        items.push(this.frameItem(group, frame, ctx));
        st.prev = null;
        return k + 1;
      }
      const lineItems = this.paragraphItems(b, pl, x, ctx);
      const prev = st.prev;
      const sameStyle =
        prev &&
        (pl.attrs.contextualSpacing || prev.attrs.contextualSpacing) &&
        this.doc.styles.paragraphStyleId(prev.para.pPr) === this.doc.styles.paragraphStyleId(b.pPr);
      if (sameStyle && pl.attrs.contextualSpacing && lineItems.length) lineItems[0].before = 0;
      if (sameStyle && prev!.attrs.contextualSpacing && items.length)
        items[items.length - 1].after = 0;
      items.push(...lineItems);
      st.prev = { para: b, attrs: pl.attrs };
    } else if (b.type === 'tbl') {
      items.push(...this.table(b, x, ctx));
      st.prev = null;
    }
    return k + 1;
  }

  /** A w:framePr frame: its paragraphs at the frame width, or the width of their longest line. */
  private frameItem(blocks: Paragraph[], el: Element, ctx: Ctx): FlowItem {
    const spec = readFrame(el);
    const inner = (width: number) => ({ ...ctx, width, nested: true });
    let w = spec.w;
    if (!w) {
      for (const p of blocks) {
        const pl = this.paragraph(p, inner(ctx.width));
        for (const l of pl.lines)
          w = Math.max(w, l.natural + twip((pl.attrs.left ?? 0) + (pl.attrs.right ?? 0)));
      }
      w = Math.ceil(w) + 1;
    }
    const { draws, h: content } = stackDraws(this.flow(blocks, 0, inner(w)), 0, d => d);
    const h =
      spec.rule === 'exact'
        ? spec.h
        : spec.rule === 'atLeast'
          ? Math.max(spec.h, content)
          : content;
    return {
      h: 0,
      before: 0,
      after: 0,
      draws: [],
      glue: false,
      breakBefore: false,
      breakAfter: false,
      frame: { draws, w, h, spec },
    };
  }

  private paragraphItems(p: Paragraph, pl: ParaLayout, x: number, ctx: Ctx, from = 0): FlowItem[] {
    const a = pl.attrs;
    const rows: Line[][] = [];
    for (const l of pl.lines) {
      if (l.cont && rows.length) rows[rows.length - 1].push(l);
      else rows.push([l]);
    }
    const n = rows.length;
    const body = !ctx.story && !ctx.nested;
    const wraps = body || (!ctx.nested && !!ctx.story?.startsWith('part:'));
    const hasBox = !!a.shade || (a.borders && Object.values(a.borders).some(realBorder));
    const anchors =
      wraps && !from ? pl.lines.flatMap(l => l.anchors.map(i => p.inlines[i] as AnchorInline)) : [];
    let lineIndex = 0;
    return rows.map((row, i) => {
      const draws: Draw[] = [];
      const first = row[0];
      const h = Math.max(...row.map(l => l.height + l.pushDown));
      if (hasBox) {
        const startInd = twip(a.left ?? 0);
        const endInd = twip(a.right ?? 0);
        const left = a.bidi ? endInd : startInd;
        const right = a.bidi ? startInd : endInd;
        const b = a.borders ?? {};
        draws.push({
          t: 'rect',
          x: x + left,
          y: 0,
          w: ctx.width - left - right,
          h: h - first.pushDown,
          fill: a.shade,
          borders: {
            left: b.left,
            right: b.right,
            top: i === 0 && !from ? b.top : undefined,
            bottom: i === n - 1 ? b.bottom : undefined,
          },
        });
      }
      const base = { t: 'anchor', para: p, story: ctx.story } as const;
      const cap =
        i === 0 && !from && !!a.dropCap && !ctx.nested && !ctx.story
          ? { margin: !!a.dropCapMargin, gap: twip(a.dropCapGap ?? 0) }
          : undefined;
      for (const line of row) {
        // A drop cap in the margin stands outside the text column, on the side the paragraph starts.
        const lx = cap?.margin
          ? line.rtl
            ? ctx.width + cap.gap
            : -line.natural - cap.gap
          : line.x;
        draws.push({
          t: 'line',
          x: x + lx,
          y: line.pushDown,
          para: p,
          index: lineIndex++,
          line,
          story: ctx.story,
          w: ctx.width,
          attrs: a,
        });
        line.anchors.forEach((index, k) => {
          const inline = p.inlines[index] as AnchorInline;
          const o = anchorOrigin(inline, line, line.anchorAt?.[k] ?? 0);
          draws.push({
            ...base,
            x: x + o.x,
            y: o.y,
            inline,
            index,
            placed: false,
            inner: this.shapeDraws(inline, ctx),
          });
        });
        for (const { index, offset } of line.inlineShapes) {
          const inline = p.inlines[index] as ObjectInline;
          // A turned object takes its turned box in the line and turns about the middle of it.
          const box = turnedSize(inline.widthPx, inline.heightPx, inline.xf.rot);
          const lx =
            (line.rtl ? line.x + line.natural - offset - box.w : line.x + offset) +
            (box.w - inline.widthPx) / 2;
          const y =
            line.pushDown + Math.max(0, line.height - box.h) + (box.h - inline.heightPx) / 2;
          draws.push({
            ...base,
            x: x + lx,
            y,
            inline,
            index,
            placed: true,
            inner: this.shapeDraws(inline, ctx),
          });
        }
      }
      // Widow and orphan control keep the first two and the last two lines together (17.3.1.44).
      const keepWithNextLine =
        a.keepLines || (a.widowControl && ((i === 0 && !from) || i === n - 2));
      const notes = this.doc.noteSettings.foot.pos === 'sectEnd' ? [] : row.flatMap(l => l.notes);
      return {
        notes: notes.length ? notes : undefined,
        dropCap: cap,
        h,
        src: wraps
          ? {
              para: p,
              x,
              ctx,
              from: first.start,
              rest: n - i,
              first: i === 0 && !from,
              anchors: i === 0 ? anchors : [],
            }
          : undefined,
        counted: body && !a.noLineNumbers,
        before: i === 0 && !from ? pl.before : 0,
        after: i === n - 1 ? pl.after : 0,
        draws,
        glue: i < n - 1 ? !!keepWithNextLine : !!a.keepNext,
        breakBefore: i === 0 && !from && !!a.pageBreakBefore,
        breakAfter: row.some(l => l.columnBreakAfter) ? 'column' : row.some(l => l.pageBreakAfter),
      };
    });
  }

  /** Lines of a text box, relative to the shape's corner; bodyPr/@vert turns them (20.1.10.83). */
  private shapeDraws(inline: ObjectInline, ctx: Ctx): Draw[] {
    const own = inline.shape?.blocks
      ? this.boxText(inline.shape, inline.widthPx, inline.heightPx, ctx)
      : [];
    const kids = this.groupText(inline.group, ctx);
    return turnDraws([...own, ...kids], inline.xf.rot, inline.widthPx / 2, inline.heightPx / 2);
  }

  /** Lines of the text boxes in a group, relative to the group's corner, each turned with its box. */
  private groupText(items: GroupItem[] | null, ctx: Ctx): Draw[] {
    return (items ?? []).flatMap(g => {
      const inner = g.shape?.blocks
        ? this.boxText(g.shape, g.w, g.h, ctx)
        : this.groupText(g.items, ctx);
      return turnDraws(inner, g.xf.rot, g.w / 2, g.h / 2).map(d => ({
        ...d,
        x: d.x + g.x,
        y: d.y + g.y,
      }));
    });
  }

  private boxText(shape: ShapeInfo, w: number, h: number, ctx: Ctx): Draw[] {
    if (shape.fontwork) return [];
    const pad = shape.pad;
    const across = Math.max(w - pad.left - pad.right, 10);
    const rot = shape.vert || null;
    const width = rot ? Math.max(h - pad.top - pad.bottom, 10) : across;
    const unwrapped = !!shape.noWrap && !rot;
    const room = unwrapped ? width + UNWRAPPED_ROOM : width;
    const laid = this.flow(shape.blocks!, rot ? 0 : pad.left, {
      ...ctx,
      width: room,
      tableStyle: null,
      story: 'tb:' + shape.id,
      nested: true,
    });
    const items = unwrapped ? unwrappedBack(laid, pad.left, room, UNWRAPPED_ROOM) : laid;
    if (!rot) {
      const stack = stackDraws(items, pad.top, d => d);
      const spare = Math.max(0, h - pad.top - pad.bottom - stack.h);
      const dy = shape.anchor === 'ctr' ? spare / 2 : shape.anchor === 'b' ? spare : 0;
      return dy ? stack.draws.map(d => ({ ...d, y: d.y + dy })) : stack.draws;
    }
    return stackDraws(items, 0, d => turned(d, rot, pad.left, pad.top, across, width)).draws;
  }
  /** Effective paragraph attributes with numbering indents placed between style and direct values. */
  private effective(p: Paragraph, ctx: Ctx, label: ListLabel | undefined): ParaAttrs {
    const styles = this.doc.styles;
    const plain = styles.para(p.pPr, ctx.tableStyle, ctx.cond);
    const a = this.flowing?.spread ? spreadPara(plain) : plain;
    if (!label) return a;
    const base = styles.styleOnlyPara(p.pPr);
    const merged = mergeParaAttrs(mergeParaAttrs(base, label.indent), directParaAttrs(p.pPr));
    return {
      ...a,
      left: merged.left,
      right: merged.right,
      firstLine: merged.firstLine,
      hanging: merged.hanging,
      tabs: merged.tabs,
    };
  }

  paragraph(p: Paragraph, ctx: Ctx): ParaLayout {
    const label = this.labels.get(p);
    const flags = this.flagsOf(p);
    // Note marks show their note's number, which notes added before them change.
    const notes = flags.sym ? this.noteKey : '';
    // Only fields show the page number or count, and only comment ranges read the hidden comments.
    const paged = flags.fields;
    const open = (this.openComments.get(p) ?? 0) > 0;
    const hidden = flags.comments || open ? `${open}:${this.hiddenKey}` : '';
    const pages = paged
      ? `${ctx.pageNumber}|${flags.count ? `${ctx.pageCount}|${ctx.sectionPages}` : ''}|${ctx.pageFmt}`
      : '';
    const key = `${p.rev}|${ctx.width}|${ctx.tableStyle}|${ctx.cond}|${labelClass(label)}|${pages}|${hidden}|${this.styleKey(p, flags.fields)}|${notes}`;
    const perPage = paged && !!ctx.story?.startsWith('part:');
    const cache = perPage ? this.pageCache : this.cache;
    const slot = perPage ? `${p.id}|${pages}` : p.id;
    const hit = cache.get(slot);
    if (hit?.key === key) {
      if (!label?.text || hit.labelText === label.text) return hit;
      const patched = relabel(hit, label.text);
      if (patched) {
        cache.set(slot, patched);
        return patched;
      }
    }
    const attrs = this.effective(p, ctx, label);
    const lines = this.breakLines(p, attrs, label, ctx);
    const layout: ParaLayout = {
      key,
      labelText: label?.text,
      lines,
      attrs,
      before: twip(attrs.before ?? 0),
      after: twip(attrs.after ?? 0),
    };
    if (perPage && cache.size >= PAGE_CACHE_LIMIT) cache.clear();
    cache.set(slot, layout);
    return layout;
  }

  /** Which page, note and comment inputs a paragraph's lines can read, per revision. */
  private flagsOf(p: Paragraph): ParaFlags {
    let f = this.paraFlags.get(p);
    if (f?.rev === p.rev) return f;
    f = { rev: p.rev, sym: false, comments: false, fields: false, count: false };
    for (const i of p.inlines) {
      if (i.kind === 'sym') f.sym = true;
      else if (i.kind === 'hidden') {
        const name = i.el.localName;
        if (name === 'commentRangeStart' || name === 'commentRangeEnd') f.comments = true;
        else if (child(i.el, 'fldChar') || child(i.el, 'instrText')) f.fields = true;
      }
      if (i.wrap?.el.localName === 'fldSimple') f.fields = true;
    }
    if (f.fields) f.count = !onlyPageFields(p);
    this.paraFlags.set(p, f);
    return f;
  }

  private markStyle(p: Paragraph, ctx: Ctx): RunStyle {
    return this.doc.styles.run(child(p.pPr, 'rPr'), p.pPr, ctx.tableStyle, ctx.cond);
  }

  private pieces(p: Paragraph, attrs: ParaAttrs, label: ListLabel | undefined, ctx: Ctx): Piece[] {
    const styles = this.doc.styles;
    const out: Piece[] = [];
    const bidi = !!attrs.bidi;
    if (label && label.text) {
      const style = label.rPr
        ? styles.run(label.rPr, p.pPr, ctx.tableStyle, ctx.cond)
        : this.markStyle(p, ctx);
      const text = cleanLabel(label.text);
      const font = fontFor(style, bidi);
      out.push({
        kind: 'label',
        start: 0,
        end: 0,
        text,
        width: measure(text, font, style.letterSpacing),
        font,
        style,
        rtl: bidi,
        placeholder: false,
        glued: false,
      });
    }
    let off = 0;
    let fieldDepth = 0;
    let fieldCode = '';
    let inResult = false;
    const marks = this.placeholderMarksOf(p);
    const commentSpans = this.commentSpans(p);
    let prevWord = false;
    for (const [index, inl] of p.inlines.entries()) {
      const plain = styles.run(inl.rPr, p.pPr, ctx.tableStyle, ctx.cond);
      const style = this.flowing?.spread
        ? spreadRun(plain, inl.kind === 'text' ? inl.text : '')
        : plain;
      const rw = revisionWrap(inl.wrap);
      const rev: Seg['rev'] = rw
        ? {
            type: isDeleted(inl.wrap) ? 'del' : 'ins',
            color: authorColor(attr(rw.el, 'author') ?? ''),
          }
        : null;
      const base = {
        style,
        rtl: style.rtl,
        placeholder: false,
        glued: false,
        text: '',
        width: 0,
        rev,
      };
      if (inl.kind === 'hidden') {
        const fc = child(inl.el, 'fldChar');
        const type = attr(fc, 'fldCharType');
        if (type === 'begin') (fieldDepth++, (fieldCode = ''), (inResult = false));
        else if (type === 'separate') inResult = true;
        else if (type === 'end') {
          if (/^\s*XE\b/i.test(fieldCode))
            out.push({
              ...base,
              kind: 'label',
              start: off,
              end: off,
              font: fontFor(style, style.rtl),
              xe: fieldCode.trim(),
            });
          (fieldDepth--, (inResult = false), (fieldCode = ''));
        }
        const instr = child(inl.el, 'instrText');
        if (instr && fieldDepth) fieldCode += instr.textContent ?? '';
        const hidden = fieldDepth && !inResult ? null : hiddenRunText(inl.el);
        if (hidden)
          out.push({
            ...base,
            kind: 'label',
            start: off,
            end: off,
            font: fontFor(style, style.rtl),
            hidden,
          });
        continue;
      }
      if (inl.kind === 'text') {
        let text = inl.text;
        const code =
          fieldDepth && inResult
            ? fieldCode
            : inl.wrap?.el.localName === 'fldSimple'
              ? (attr(inl.wrap.el, 'instr') ?? '')
              : '';
        if (code && ctx.pageNumber !== null) {
          const name = code.trim().split(/\s+/)[0].toUpperCase();
          if (name === 'PAGE') text = formatNumber(ctx.pageNumber, pageFormat(code, ctx.pageFmt));
          else if (name === 'NUMPAGES') text = String(ctx.pageCount);
          else if (name === 'SECTIONPAGES') text = String(ctx.sectionPages ?? ctx.pageCount);
        }
        if (code) {
          const known = documentFieldText(code, this.doc.title, this.doc.props, this.doc.fileName, () =>
            docCounts(this.doc.body)
          );
          if (known !== null) text = known;
        }
        const control = controlKind(inl.wrap) ?? undefined;
        for (const piece of tokens(text, off, style, bidi, marks, commentSpans)) {
          piece.rev = rev;
          piece.control = control;
          piece.field = code.trim() ? code.trim().split(/\s+/)[0].toUpperCase() : undefined;
          piece.glued = prevWord && piece.kind === 'text';
          prevWord = piece.kind === 'text';
          out.push(piece);
        }
        off += inl.text.length;
        continue;
      }
      const wasWord = prevWord;
      prevWord = false;
      const font = fontFor(style, style.rtl);
      switch (inl.kind) {
        case 'tab':
          out.push({ ...base, kind: 'tab', start: off, end: off + 1, font });
          off++;
          break;
        case 'break':
          out.push({
            ...base,
            kind: 'break',
            start: off,
            end: off + 1,
            font,
            page: inl.breakType === 'page',
            column: inl.breakType === 'column',
            clear: !!inl.clear,
          });
          off++;
          break;
        case 'image':
          out.push({
            ...base,
            kind: 'image',
            start: off,
            end: off + 1,
            font,
            width: turnedSize(inl.widthPx, inl.heightPx, inl.xf.rot).w,
            inline: inl,
            index,
          });
          off++;
          break;
        case 'sym': {
          const f = fontFor(style, style.rtl);
          const fn = attr(child(inl.run, 'footnoteReference'), 'id');
          const en = attr(child(inl.run, 'endnoteReference'), 'id');
          const note = fn ? 'fn:' + fn : en ? 'en:' + en : null;
          const own = child(inl.run, 'footnoteRef') || child(inl.run, 'endnoteRef');
          const shown = note
            ? (this.noteNumbers.get(note) ?? inl.display)
            : own
              ? (this.noteNumbers.get(ctx.story ?? '') ?? inl.display)
              : inl.display;
          // Symbols, note marks and hyphens stay with the word before; a soft hyphen allows a break after it.
          // A soft hyphen takes no room unless the line breaks there (the line sets its width then).
          const math = inl.run.namespaceURI === M_NS ? layoutMath(inl.run, (f.sizePt * 96) / 72) : undefined;
          const width = math ? math.w : shown === SOFT_HYPHEN ? 0 : measure(shown, f, 0);
          out.push({
            ...base,
            kind: 'sym',
            start: off,
            end: off + 1,
            font: f,
            text: shown,
            width,
            note: note ?? undefined,
            glued: wasWord,
            math,
          });
          prevWord = shown !== SOFT_HYPHEN && shown !== ' ';
          off++;
          break;
        }
        case 'anchor':
          out.push({ ...base, kind: 'anchor', start: off, end: off, font, inline: inl, index });
          break;
      }
    }
    return out;
  }

  /** Placeholder ranges of a paragraph, remembered per revision and placeholder syntax. Shared: do not change them. */
  private placeholderMarksOf(p: Paragraph): [number, number][] {
    const memo = this.markMemo.get(p);
    if (memo && memo.rev === p.rev && memo.re === this.placeholderRe) return memo.marks;
    const fullText = p.inlines
      .map(i =>
        i.kind === 'text'
          ? i.text
          : '\u0001'.repeat(i.kind === 'hidden' || i.kind === 'anchor' ? 0 : 1)
      )
      .join('');
    const marks: [number, number][] = [];
    const re = this.placeholderRe;
    re.lastIndex = 0;
    for (let m = re.exec(fullText); m; m = re.exec(fullText)) {
      marks.push([m.index, m.index + m[0].length]);
    }
    this.markMemo.set(p, { rev: p.rev, re, marks });
    return marks;
  }

  /** Offsets of a paragraph covered by comment ranges, which may start in an earlier paragraph. */
  private commentSpans(p: Paragraph): [number, number][] {
    const out: [number, number][] = [];
    let open = this.openComments.get(p) ?? 0;
    if (open === 0 && !this.flagsOf(p).comments) return out;
    let from = open > 0 ? 0 : -1;
    let off = 0;
    for (const i of p.inlines) {
      if (i.kind === 'hidden' && this.hiddenComments.has(attr(i.el, 'id') ?? '')) continue;
      if (i.kind === 'hidden' && i.el.localName === 'commentRangeStart') {
        if (open++ === 0) from = off;
      } else if (i.kind === 'hidden' && i.el.localName === 'commentRangeEnd' && open > 0) {
        if (--open === 0) out.push([from, off]);
      }
      off +=
        i.kind === 'text'
          ? i.text.length
          : i.kind === 'tab' || i.kind === 'break' || i.kind === 'image' || i.kind === 'sym'
            ? 1
            : 0;
    }
    if (open > 0) out.push([from, off]);
    return out;
  }

  /**
   * Breaks a paragraph into lines. `narrow` reports the free stretches beside floating objects at a
   * height; `from` starts at a model offset, for the rest of a paragraph that moved column or page.
   */
  private breakLines(
    p: Paragraph,
    a: ParaAttrs,
    label: ListLabel | undefined,
    ctx: Ctx,
    narrow?: (top: number, height: number) => { segs: [number, number][]; skip: number },
    from = 0
  ): Line[] {
    let pieces = this.pieces(p, a, from ? undefined : label, ctx);
    if (from) pieces = pieces.filter(q => q.end > from || (q.kind === 'anchor' && q.start >= from));
    if (from && pieces[0]) {
      if (pieces[0].start < from) pieces[0] = splitPiece(pieces[0], from - pieces[0].start);
      pieces[0].glued = false;
    }
    const bidi = !!a.bidi;
    const W = ctx.width;
    const paper = ctx.nested ? undefined : ctx.paper;
    const startInd = Math.max(twip(a.left ?? 0), paper ? -(bidi ? paper.right : paper.left) - PAPER_OVERHANG : -Infinity);
    const endInd = Math.max(twip(a.right ?? 0), paper ? -(bidi ? paper.left : paper.right) - PAPER_OVERHANG : -Infinity);
    const hanging = twip(a.hanging ?? 0);
    const firstOffset = from ? 0 : a.hanging ? -hanging : twip(a.firstLine ?? 0);
    const mark = this.markStyle(p, ctx);
    const justify =
      a.jc === 'both' ||
      a.jc === 'distribute' ||
      a.jc === 'mediumKashida' ||
      a.jc === 'highKashida' ||
      a.jc === 'lowKashida';
    const align = (!a.jc && displayMathAlign(p.inlines, bidi)) || (justify
      ? 'justify'
      : a.jc === 'center'
        ? 'center'
        : a.jc === 'right' || a.jc === 'end'
          ? 'end'
          : 'start');
    const hy = this.doc.hyphenation;
    const hyphenW = measure('-', fontFor(mark, false), 0);

    const lines: Line[] = [];
    let cur: Piece[] = [];
    let x = 0;
    let lineStart = 0;
    let avail = 0;
    let offset = from;
    let lineTop = 0;
    let pushDown = 0;
    let rowH = 0;
    let cont = false;
    let narrowed = false;
    let hyphenRun = 0;
    let row: [number, number][] = [];
    const estimate =
      a.lineRule === 'exact' ? twip(a.line ?? 240) : ((fontFor(mark, bidi).sizePt * 96) / 72) * 1.3;
    /** Next free stretch of the current row, in reading order. */
    const enterSeg = () => {
      const [s0, s1] = row.shift()!;
      const first = lines.length === 0 ? firstOffset : 0;
      lineStart = Math.max(bidi ? W - s1 : s0, startInd + first);
      avail = Math.min(bidi ? W - s0 : s1, W - endInd) - lineStart;
      narrowed = avail < W - endInd - startInd - first - 0.5;
    };
    const openRow = (down = 0, clear = false) => {
      pushDown = down;
      const leftInd = bidi ? endInd : startInd;
      const rightInd = bidi ? startInd : endInd;
      row = [[Math.min(0, leftInd), W - Math.min(0, rightInd)]];
      for (let k = 0; narrow && k < (clear ? 400 : 50); k++) {
        const r = narrow(lineTop + pushDown, estimate);
        if (!r.skip) {
          if (clear && (r.segs.length !== 1 || r.segs[0][0] > 0.5 || r.segs[0][1] < W - 0.5)) {
            pushDown += estimate / 2;
            continue;
          }
          row = bidi ? r.segs.reverse() : r.segs;
          break;
        }
        pushDown += r.skip;
      }
      cont = false;
      rowH = 0;
      enterSeg();
    };
    openRow();

    const tabStops: TabInfo[] = [];
    for (const t of a.tabs ?? [])
      if (t.val !== 'clear') tabStops.push({ val: t.val, leader: t.leader, px: twip(t.pos) });
    const tabWidth = (at: number, piece: Piece): number => {
      const abs = lineStart + at;
      let stop: TabInfo | undefined;
      let beforeIndent = false;
      for (const t of tabStops) {
        if (t.px <= abs + 0.5) continue;
        stop ??= t;
        if (t.px <= startInd) beforeIndent = true;
      }
      if (lines.length === 0 && a.hanging && startInd > abs + 0.5 && !beforeIndent) {
        return startInd - abs;
      }
      if (stop) {
        (piece as TabPiece).tabInfo = { val: stop.val, leader: stop.leader, px: stop.px };
        return stop.px - abs;
      }
      const d = this.doc.defaultTabPx;
      const next = (Math.floor(abs / d + 1e-6) + 1) * d;
      return next - abs;
    };

    const finish = (
      end: number,
      pageBreak: boolean,
      last: boolean,
      columnBreak = false,
      lineBreak = false,
      clear = false
    ) => {
      const line = makeLine(cur, offset, end, {
        mark,
        a,
        bidi,
        align,
        avail,
        lineStart,
        width: W,
        last,
        pageBreak,
      });
      line.pushDown = pushDown;
      line.cont = cont;
      line.columnBreakAfter = columnBreak;
      lines.push(line);
      hyphenRun = line.segs[line.segs.length - 1]?.hyphen ? hyphenRun + 1 : 0;
      rowH = Math.max(rowH, line.height);
      cur = [];
      x = 0;
      offset = end;
      if (row.length && !pageBreak && !columnBreak && !lineBreak && !last) {
        cont = true;
        enterSeg();
        return;
      }
      lineTop += rowH + pushDown;
      openRow(0, clear);
    };

    /** Where to hyphenate a word that does not fit (17.15.1.10), or 0. */
    const hyphenAt = (piece: Piece): number => {
      if (!hy.auto || a.noHyphens || piece.kind !== 'text' || piece.style.noProof || (hy.limit && hyphenRun >= hy.limit))
        return 0;
      let trailing = 0;
      for (let k = cur.length - 1; k >= 0 && cur[k].kind === 'space'; k--) trailing += cur[k].width;
      if (avail - x + trailing < hy.zone) return 0;
      const word = /^[A-Za-z]+/.exec(piece.text)?.[0] ?? '';
      if (!hy.caps && word.length > 1 && word === word.toUpperCase()) return 0;
      const room = avail - x - hyphenW;
      const points = hyphenPoints(word);
      for (let k = points.length - 1; k >= 0; k--) {
        const prefix = piece.text.slice(0, points[k]);
        if (measureProbe(prefix, piece.font, piece.style.letterSpacing) <= room) return points[k];
      }
      return 0;
    };

    let i = 0;
    let guard = 0;
    while (i < pieces.length) {
      const piece = pieces[i];
      if (piece.kind === 'break') {
        cur.push(piece);
        finish(piece.end, !!piece.page, false, !!piece.column, true, !!piece.clear);
        i++;
        continue;
      }
      if (piece.kind === 'anchor') {
        cur.push(piece);
        i++;
        continue;
      }
      if (piece.kind === 'tab' || piece.kind === 'label') {
        if (piece.kind === 'tab') piece.width = alignedTabWidth(pieces, i, tabWidth(x, piece));
        cur.push(piece);
        x += piece.width;
        i++;
        if (piece.kind === 'label' && !piece.xe && label && label.suff !== 'nothing') {
          const gap: Piece = { ...piece, kind: 'tab', text: '', width: 0 };
          gap.width = label.suff === 'space' ? measure(' ', piece.font, 0) : tabWidth(x, gap);
          cur.push(gap);
          x += gap.width;
        }
        continue;
      }
      if (piece.kind === 'space') {
        cur.push(piece);
        x += piece.width;
        i++;
        continue;
      }
      let j = i + 1;
      let w = piece.width;
      while (j < pieces.length && pieces[j].glued) w += pieces[j++].width;
      // A soft hyphen ending the word shows as a hyphen when the line breaks there.
      const need =
        w + (pieces[j - 1].kind === 'sym' && pieces[j - 1].text === SOFT_HYPHEN ? hyphenW : 0);
      if (x + need > avail + 0.01 && hasContent(cur)) {
        const at = hyphenAt(piece);
        if (at) {
          const rest = splitPiece(piece, at);
          piece.hyphen = true;
          piece.width += hyphenW;
          pieces.splice(i + 1, 0, rest);
          cur.push(piece);
          finish(piece.end, false, false);
          i++;
          continue;
        }
        finish(piece.start, false, false);
        continue;
      }
      if (need > avail && !hasContent(cur) && narrowed && guard++ < 50) {
        // The word does not fit beside an object: try the next free stretch, then the next row.
        if (row.length) enterSeg();
        else openRow(pushDown + estimate);
        continue;
      }
      if (w > avail) {
        // A word wider than the line breaks where its characters run out of room, even when it is
        // several glued runs that each fit alone.
        let used = x;
        let k = i;
        while (k < j && used + pieces[k].width <= avail + 0.01) used += pieces[k++].width;
        if (k < j && pieces[k].kind === 'text') {
          const fit = fitChars(pieces[k], avail - used);
          if (fit > 0 && fit < pieces[k].text.length) {
            const rest = splitPiece(pieces[k], fit);
            pieces.splice(k + 1, 0, rest);
            for (let m = i; m <= k; m++) cur.push(pieces[m]);
            finish(pieces[k].end, false, false);
            i = k + 1;
            continue;
          }
          if (fit === 0 && k > i) {
            for (let m = i; m < k; m++) cur.push(pieces[m]);
            finish(pieces[k].start, false, false);
            i = k;
            continue;
          }
        }
      }
      for (let k = i; k < j; k++) cur.push(pieces[k]);
      x += w;
      i = j;
    }
    let end = offset;
    for (const q of pieces) if (q.end > end) end = q.end;
    finish(pieces.length ? end : from, false, true);
    return lines;
  }

  /**
   * A table's flow items, reused while none of its paragraphs changed (every table edit touches
   * them) and its place, width, numbering labels and definitions are the same.
   */
  private table(t: Table, x: number, ctx: Ctx): FlowItem[] {
    const prep = this.tablePrep(t, x, ctx);
    return prep.items ?? this.tableFinish(prep);
  }

  private tablePrep(t: Table, x: number, ctx: Ctx): TablePrep {
    const frame = `${x}|${ctx.width}|${ctx.tableStyle}|${ctx.cond?.join(' ')}|${ctx.story}|${ctx.pageNumber}|${ctx.pageCount}|${ctx.pageFmt}|${ctx.nested}|${this.hiddenKey}|${this.doc.styles.commonSig()}|${this.doc.defaultTabPx}|${t.rows.length}`;
    const rowKeys = t.rows.map(r => this.rowKey(r));
    const key = `${frame},${rowKeys.join(',')}`;
    const slot = ctx.story ? `${t.id}|${ctx.story}|${ctx.pageNumber}` : t.id;
    const hit = this.tableCache.get(slot);
    if (hit?.key === key)
      return { t, x, ctx, slot, frame, reuse: null, rowKeys, key, items: hit.items };
    const same = hit && hit.frame === frame && hit.tblPr === t.tblPr && hit.tblGrid === t.tblGrid;
    const reuse = same ? hit.rows : null;
    return { t, x, ctx, slot, frame, reuse, rowKeys, key };
  }

  private tableFinish(prep: TablePrep): FlowItem[] {
    const items = this.layTable(prep.t, prep.x, prep.ctx, prep.reuse, prep.rowKeys);
    this.tableStore(prep, items);
    return items;
  }

  private tableStore(prep: TablePrep, items: FlowItem[]) {
    const rows = prep.t.rows.map((row, i) => cachedRow(row, prep.rowKeys[i], items[i]));
    this.tableCache.set(prep.slot, {
      key: prep.key,
      frame: prep.frame,
      tblPr: prep.t.tblPr,
      tblGrid: prep.t.tblGrid,
      items,
      rows,
    });
  }

  /** What a row's layout reads from the row itself: its properties, cells and paragraphs. */
  private rowKey(r: TableRow): string {
    let key = '';
    for (const c of r.cells)
      eachParagraph(c.blocks, p => {
        let m = this.rowMemo.get(p);
        if (!m || m.pass !== this.pass || m.rev !== p.rev || m.pPr !== p.pPr) {
          const key = `${p.id}.${p.rev}.${this.labels.get(p)?.text ?? ''}.${this.styleKey(p, this.flagsOf(p).fields)};`;
          m = { pass: this.pass, rev: p.rev, pPr: p.pPr, key };
          this.rowMemo.set(p, m);
        }
        key += m.key;
      });
    return key;
  }

  private tableEnv(t: Table, x: number, ctx: Ctx): TableEnv {
    const styles = this.doc.styles;
    const styleId = attr(child(t.tblPr, 'tblStyle'), 'val');
    const chain = styles.tableStyleChain(styleId);
    const prop = (name: string): Element | null => {
      const direct = child(t.tblPr, name);
      if (direct) return direct;
      for (let i = chain.length - 1; i >= 0; i--) {
        const v = child(chain[i].tblPr, name);
        if (v) return v;
      }
      return null;
    };
    const bidi = onOff(child(t.tblPr, 'bidiVisual')) === true;
    const bordersEl = prop('tblBorders');
    const tableBorders = {
      top: readBorder(child(bordersEl, 'top')),
      bottom: readBorder(child(bordersEl, 'bottom')),
      left: readBorder(child(bordersEl, 'left') ?? child(bordersEl, 'start')),
      right: readBorder(child(bordersEl, 'right') ?? child(bordersEl, 'end')),
      insideH: readBorder(child(bordersEl, 'insideH')),
      insideV: readBorder(child(bordersEl, 'insideV')),
    };
    const marEl = prop('tblCellMar');
    const defaultMar = {
      top: twip(numAttr(child(marEl, 'top'), 'w') ?? 0),
      bottom: twip(numAttr(child(marEl, 'bottom'), 'w') ?? 0),
      left: twip(numAttr(child(marEl, 'left') ?? child(marEl, 'start'), 'w') ?? 108),
      right: twip(numAttr(child(marEl, 'right') ?? child(marEl, 'end'), 'w') ?? 108),
    };

    let grid = childrenNamed(t.tblGrid, 'gridCol').map(g => twip(numAttr(g, 'w') ?? 0));
    let columnCount = grid.length;
    for (const r of t.rows) {
      const n = r.cells.reduce((n, c) => n + (numAttr(child(c.tcPr, 'gridSpan'), 'val') ?? 1), 0);
      if (n > columnCount) columnCount = n;
    }
    if (grid.length < columnCount || grid.every(g => !g)) {
      const each = ctx.width / Math.max(columnCount, 1);
      grid = Array.from({ length: columnCount }, () => each);
    }
    const tblW = child(t.tblPr, 'tblW');
    const wType = attr(tblW, 'type');
    let total = grid.reduce((s, g) => s + g, 0);
    const scale = (target: number) => {
      grid = grid.map(g => (g * target) / total);
      total = target;
    };
    if (wType === 'pct') scale(((numAttr(tblW, 'w') ?? 5000) / 5000) * ctx.width);
    else if (total > ctx.width && attr(child(t.tblPr, 'tblLayout'), 'type') !== 'fixed')
      scale(ctx.width);

    const ind = twip(numAttr(prop('tblInd'), 'w') ?? 0);
    // A floating table set to the centre (w:tblpPr) is centred; it is laid out in the flow, without text beside it.
    const floatsCentred = attr(prop('tblpPr'), 'tblpXSpec') === 'center';
    const jc = floatsCentred ? 'center' : attr(prop('jc'), 'val');
    let tx = x + (bidi ? ctx.width - total - ind : ind);
    if (jc === 'center') tx = x + (ctx.width - total) / 2;
    else if (jc === 'right' || jc === 'end') tx = bidi ? x + ind : x + ctx.width - total;
    const starts = [0];
    for (let i = 0; i < grid.length; i++) starts.push(starts[i] + grid[i]);
    const colLeft = (i: number, span: number) => {
      const before = starts[Math.max(0, Math.min(i, grid.length))];
      let w = 0;
      for (let k = Math.max(0, i), end = Math.min(i + span, grid.length); k < end; k++) w += grid[k];
      return { left: tx + (bidi ? total - before - w : before), w };
    };
    const look = readLook(t.tblPr);
    const columns = t.rows[0] ? rowSlots(t.rows[0]).reduce((n, s) => n + s.span, 0) : 0;
    return {
      layRow: (row, rowIndex) => {
        const meta = { table: t.id, row: rowIndex, bidi, x: tx, w: total };
        return this.tableRow(
          row,
          rowIndex,
          t,
          colLeft,
          tableBorders,
          defaultMar,
          styleId,
          ctx,
          meta,
          look,
          columns
        );
      },
    };
  }

  private tableAdvance(work: TableStream): FlowItem[] {
    const t = work.prep.t;
    const start = work.items.length;
    if (work.runtimes.length < t.rows.length) this.tableLayBatch(work);
    let allLaid = work.runtimes.length >= t.rows.length;
    this.tableEmit(work, allLaid);
    while (work.items.length === start && work.runtimes.length < t.rows.length) {
      this.tableLayBatch(work);
      allLaid = work.runtimes.length >= t.rows.length;
      this.tableEmit(work, allLaid);
    }
    if (work.runtimes.length >= t.rows.length) {
      this.tableEmit(work, true);
      this.tableStore(work.prep, work.items);
      work.done = true;
    }
    return work.items.slice(start);
  }

  private tableLayBatch(work: TableStream) {
    const t = work.prep.t;
    let n = 0;
    while (work.runtimes.length < t.rows.length && n < TABLE_ROW_BATCH) {
      if (n > 0 && performance.now() > this.deadline) break;
      const i = work.runtimes.length;
      work.runtimes.push(work.env.layRow(t.rows[i], i));
      n++;
    }
  }

  private tableEmit(work: TableStream, allLaid: boolean) {
    const rows = work.runtimes;
    const limit = allLaid ? rows.length : tableHold(rows);
    settleMerges(rows, work.settled, limit);
    let headerCount = 0;
    while (headerCount < work.prep.t.rows.length && isHeaderRow(work.prep.t.rows[headerCount].trPr))
      headerCount++;
    for (let i = work.items.length; i < limit; i++) {
      const item = rows[i].item();
      if (i < headerCount) {
        item.glue = true;
        work.headers.push(item);
      } else if (work.headers.length) item.header = work.headers;
      work.items.push(item);
    }
  }

  private layTable(
    t: Table,
    x: number,
    ctx: Ctx,
    reuse: CachedRow[] | null = null,
    rowKeys: string[] = []
  ): FlowItem[] {
    const layRow = this.tableEnv(t, x, ctx).layRow;
    if (reuse) {
      const fresh = new Set<number>();
      const items = t.rows.map((row, i) => {
        const old = reuse[i];
        if (old && sameRow(old, row) && old.key === rowKeys[i]) return old.item;
        fresh.add(i);
        return layRow(row, i).item();
      });
      // Header rows repeat on later pages: rows laid again get them, and every row gets the new ones when they changed.
      let headerCount = 0;
      while (headerCount < t.rows.length && isHeaderRow(t.rows[headerCount].trPr)) headerCount++;
      let wasCount = 0;
      while (wasCount < reuse.length && isHeaderRow(reuse[wasCount].trPr)) wasCount++;
      let headersChanged = headerCount !== wasCount;
      for (let i = 0; i < headerCount && !headersChanged; i++) headersChanged = fresh.has(i);
      const headers = items.slice(0, headerCount);
      for (const h of headers) h.glue = true;
      this.tableFresh.set(t.id, headersChanged ? Infinity : Math.max(-1, ...fresh));
      const later = headersChanged ? items.slice(headerCount) : [...fresh].filter(i => i >= headerCount).map(i => items[i]);
      for (const it of later) it.header = headerCount ? headers : undefined;
      return items;
    }
    const rows = t.rows.map(layRow);
    // A vertically merged cell's height goes into the last row it spans.
    for (let r = 0; r < rows.length; r++) {
      for (const c of rows[r].cells) {
        if (c.merge !== 'restart') continue;
        let last = r;
        while (
          rows[last + 1]?.cells.some(o => o.gridIndex === c.gridIndex && o.merge === 'continue')
        )
          last++;
        let have = 0;
        for (let k = r; k <= last; k++) have += rows[k].height;
        if (c.need > have) rows[last].height += c.need - have;
        for (let k = r; k < last; k++) rows[k].glue = true;
      }
    }
    const items = rows.map(r => r.item());
    const headers: FlowItem[] = [];
    for (let i = 0; i < rows.length && rows[i].isHeader; i++) {
      headers.push(items[i]);
      items[i].glue = true;
    }
    if (headers.length) items.slice(headers.length).forEach(it => (it.header = headers));
    return items;
  }

  private tableRow(
    row: TableRow,
    rowIndex: number,
    t: Table,
    colLeft: (i: number, span: number) => { left: number; w: number },
    tb: Record<string, Border | undefined>,
    mar: { top: number; bottom: number; left: number; right: number },
    styleId: string | null,
    ctx: Ctx,
    meta: RowMeta,
    look: TableLook,
    columns: number
  ): RowRuntime {
    const trPr = row.trPr;
    const lastRow = rowIndex === t.rows.length - 1;
    let gridIndex = numAttr(child(trPr, 'gridBefore'), 'val') ?? 0;
    const hEl = child(trPr, 'trHeight');
    const rule = attr(hEl, 'hRule');
    const declared = twip(numAttr(hEl, 'val') ?? 0);
    const cells: CellRuntime[] = [];
    for (const cell of row.cells) {
      const span = numAttr(child(cell.tcPr, 'gridSpan'), 'val') ?? 1;
      const { left, w } = colLeft(gridIndex, span);
      const cond = styleId
        ? conditions(look, rowIndex, t.rows.length, gridIndex, span, columns)
        : [];
      cells.push(
        this.tableCell(
          cell,
          gridIndex,
          span,
          left,
          w,
          rowIndex === 0,
          lastRow,
          tb,
          mar,
          styleId,
          ctx,
          cond,
          { declared, exact: rule === 'exact' },
          meta.bidi
        )
      );
      gridIndex += span;
    }
    let height = declared;
    if (rule !== 'exact') for (const c of cells) if (!c.merge) height = Math.max(height, c.need);
    // Turned text cannot be cut between pages.
    const canSplit =
      onOff(child(trPr, 'cantSplit')) !== true && rule !== 'exact' && !cells.some(c => c.turned);
    const runtime: RowRuntime = {
      cells,
      height,
      glue: false,
      isHeader: onOff(child(trPr, 'tblHeader')) === true,
      item: () => rowItem(cells, runtime.height, canSplit, runtime.glue, meta, true),
    };
    return runtime;
  }

  private tableCell(
    cell: TableCell,
    gridIndex: number,
    span: number,
    left: number,
    w: number,
    firstRow: boolean,
    lastRow: boolean,
    tb: Record<string, Border | undefined>,
    mar: { top: number; bottom: number; left: number; right: number },
    styleId: string | null,
    ctx: Ctx,
    cond: string[],
    rowH: { declared: number; exact: boolean },
    bidi = false
  ): CellRuntime {
    const tcPr = cell.tcPr;
    const styleTcPr = (name: string): Element | null => {
      const sheet = this.doc.styles;
      let memo = tcPrMemo.get(sheet);
      if (!memo) tcPrMemo.set(sheet, (memo = new Map()));
      const key = `${styleId}|${cond.join()}|${name}`;
      let found = memo.get(key);
      if (found !== undefined) return found;
      found = null;
      for (const s of sheet.tableStyleChain(styleId)) {
        found = child(s.tcPr, name) ?? found;
        for (const c of cond) found = child(child(s.conditional.get(c), 'tcPr'), name) ?? found;
      }
      memo.set(key, found);
      return found;
    };
    const vm = child(tcPr, 'vMerge');
    const merge = vm ? (attr(vm, 'val') === 'restart' ? 'restart' : 'continue') : null;
    const own = child(tcPr, 'tcBorders');
    const styled = styleTcPr('tcBorders');
    const side = (
      name: 'top' | 'bottom' | 'left' | 'right',
      alt: string,
      fallback: Border | undefined
    ) =>
      readBorder(child(own, name) ?? child(own, alt)) ??
      readBorder(child(styled, name) ?? child(styled, alt)) ??
      fallback;
    const borders: BorderSet = {
      top: side('top', 'top', firstRow ? tb['top'] : tb['insideH']),
      bottom: side('bottom', 'bottom', lastRow ? tb['bottom'] : tb['insideH']),
      left: side('left', bidi ? 'end' : 'start', tb['insideV']),
      right: side('right', bidi ? 'start' : 'end', tb['insideV']),
      ...diagonals(own),
    };
    const m = child(tcPr, 'tcMar');
    const pad = {
      top: twip(numAttr(child(m, 'top'), 'w') ?? mar.top * 15),
      bottom: twip(numAttr(child(m, 'bottom'), 'w') ?? mar.bottom * 15),
      left: twip(numAttr(child(m, 'left') ?? child(m, 'start'), 'w') ?? mar.left * 15),
      right: twip(numAttr(child(m, 'right') ?? child(m, 'end'), 'w') ?? mar.right * 15),
    };
    const fill = readShade(child(tcPr, 'shd')) ?? readShade(styleTcPr('shd'));
    const inner = Math.max(w - pad.left - pad.right, 1);
    const stack: Stacked[] = [];
    let y = pad.top;
    let need = pad.top + pad.bottom;
    const vAlign = attr(child(tcPr, 'vAlign'), 'val') ?? 'top';
    const rot = TURNS[attr(child(tcPr, 'textDirection'), 'val') ?? ''] ?? null;
    if (rot && merge !== 'continue') {
      // Vertical text (17.4.72): lines run down the cell, as long as the row is tall; an auto row
      // grows to hold the longest line. Lines stack from the right for tbRl, from the left for btLr.
      const cellCtx = (width: number): Ctx => ({
        ...ctx,
        width,
        tableStyle: styleId,
        cond,
        nested: true,
      });
      let along = rowH.declared - pad.top - pad.bottom;
      if (!rowH.exact) {
        for (const b of cell.blocks) {
          if (b.type !== 'p') continue;
          const pl = this.paragraph(b, cellCtx(4000));
          for (const l of pl.lines)
            along = Math.max(
              along,
              Math.ceil(l.natural + twip((pl.attrs.left ?? 0) + (pl.attrs.right ?? 0))) + 1
            );
        }
      }
      along = Math.max(along, 1);
      const items = this.flow(cell.blocks, 0, cellCtx(along));
      const across = stackHeight(items);
      const shift =
        vAlign === 'center' ? (inner - across) / 2 : vAlign === 'bottom' ? inner - across : 0;
      const { draws } = stackDraws(items, shift, d =>
        turned(d, rot, left + pad.left, pad.top, inner, along)
      );
      stack.push({ y: 0, h: 0, draws, notes: items.flatMap(it => it.notes ?? []) });
      return {
        gridIndex,
        span,
        left,
        w,
        borders,
        fill,
        stack,
        need: along + pad.top + pad.bottom,
        pad,
        merge,
        vAlign: 'top',
        turned: true,
      };
    }
    if (merge !== 'continue') {
      const items = this.flow(cell.blocks, left + pad.left, {
        ...ctx,
        width: inner,
        tableStyle: styleId,
        cond,
        nested: true,
      });
      let after = 0;
      items.forEach((it, i) => {
        y += i ? after + it.before : it.before;
        stack.push({ y, h: it.h, draws: it.draws, notes: it.notes });
        y += it.h;
        after = it.after;
      });
      need = y + pad.bottom;
    }
    return {
      gridIndex,
      span,
      left,
      w,
      borders,
      fill,
      stack,
      need,
      pad,
      merge,
      vAlign,
      turned: false,
    };
  }
}

/** w:textDirection values that turn the text (transitional and strict names). */
const TURNS: Record<string, Rotation> = {
  tbRl: 90,
  tbRlV: 90,
  rl: 90,
  rlV: 90,
  btLr: -90,
  lr: -90,
};

/**
 * Turns a draw laid out horizontally (x along the line, y across the lines) into a box of size
 * `across` by `along` at (x0, y0), rotating about the draw's top left corner.
 */
function turned(
  d: Draw,
  rot: Rotation,
  x0: number,
  y0: number,
  across: number,
  along: number
): Draw {
  if (d.t !== 'line' && d.t !== 'rect') return d;
  return rot === 90
    ? { ...d, rot, x: x0 + across - d.y, y: y0 + d.x }
    : { ...d, rot, x: x0 + d.y, y: y0 + along - d.x };
}

/** Stacks items from `y0` with their spacing, mapping each draw; returns the draws and the height used. */
function stackDraws(
  items: FlowItem[],
  y0: number,
  map: (d: Draw) => Draw
): { draws: Draw[]; h: number } {
  const draws: Draw[] = [];
  let y = y0;
  let after = 0;
  items.forEach((it, i) => {
    y += i ? after + it.before : it.before;
    for (const d of it.draws) draws.push(map({ ...d, y: d.y + y } as Draw));
    y += it.h;
    after = it.after;
  });
  return { draws, h: y - y0 };
}

/** Extra width an unwrapped text box lays its lines out in, so none breaks. */
const UNWRAPPED_ROOM = 4000;

/**
 * Lines laid out in a box widened by `extra`, moved back into the real box: a line set against the
 * right edge stays against it, a centred one stays centred, and the rest start at the left.
 */
function unwrappedBack(items: FlowItem[], left: number, room: number, extra: number): FlowItem[] {
  const shift = (d: Draw): number => {
    if (d.t !== 'line') return 0;
    const gapLeft = d.x - left;
    const gapRight = left + room - (d.x + d.line.natural);
    if (gapLeft < 2) return 0;
    return gapRight < 2 ? -extra : -extra / 2;
  };
  return items.map(it => ({ ...it, draws: it.draws.map(d => ({ ...d, x: d.x + shift(d) }) as Draw) }));
}

interface FrameSpec {
  w: number;
  h: number;
  rule: string;
  x: number;
  y: number;
  xAlign: string | null;
  yAlign: string | null;
  hAnchor: string;
  vAnchor: string;
  wrap: string;
  hSpace: number;
  vSpace: number;
}

/** w:framePr (17.3.1.11). Anchors default to the page; wrap defaults to around. */
function readFrame(el: Element): FrameSpec {
  const n = (name: string) => twip(numAttr(el, name) ?? 0);
  return {
    w: n('w'),
    h: n('h'),
    rule: attr(el, 'hRule') ?? (numAttr(el, 'h') ? 'atLeast' : 'auto'),
    x: n('x'),
    y: n('y'),
    xAlign: attr(el, 'xAlign'),
    yAlign: attr(el, 'yAlign'),
    hAnchor: attr(el, 'hAnchor') ?? 'page',
    vAnchor: attr(el, 'vAnchor') ?? 'page',
    wrap: attr(el, 'wrap') ?? 'around',
    hSpace: n('hSpace'),
    vSpace: n('vSpace'),
  };
}

/** Cell properties a table style gives each condition set; the sheet is rebuilt whenever styles change. */
const tcPrMemo = new WeakMap<DocxDocument['styles'], Map<string, Element | null>>();

const frameKeys = new WeakMap<Element, string>();
function frameKey(el: Element | undefined): string {
  if (!el) return '';
  let key = frameKeys.get(el);
  if (key === undefined) {
    key = Array.from(el.attributes, a => a.name + '=' + a.value)
      .sort()
      .join();
    frameKeys.set(el, key);
  }
  return key;
}

const isTrue = (v: string | null) => v === '1' || v === 'true' || v === 'on';

/** Left edge of a section's column; columns run from the right in a right-to-left section. */
function colX(s: Sect, i: number): number {
  let before = 0;
  for (let k = 0; k < i; k++) before += s.colW[k] + s.colGap[k];
  return s.bidi ? s.w - s.right - before - s.colW[i] : s.left + before;
}

/** Turns the draws of a turned object's text about the object's middle (cx, cy from its corner). */
function turnDraws(draws: Draw[], deg: number, cx: number, cy: number): Draw[] {
  if (!deg) return draws;
  return draws.map(d =>
    d.t === 'line' || d.t === 'rect'
      ? { ...d, turn: [{ deg, ox: cx - d.x, oy: cy - d.y }, ...(d.turn ?? [])] }
      : d
  );
}

/**
 * Text keeps this far from a wrapped object: its box plus the wrap distances, or its outline. A
 * turned object keeps text from the box around it as turned, as Word does.
 */
function anchorExclusion(a: AnchorInline, at: { x: number; y: number }): Exclusion {
  const d = a.dist;
  const box = turnedSize(a.widthPx, a.heightPx, a.xf.rot);
  const x = at.x + (a.widthPx - box.w) / 2;
  const y = at.y + (a.heightPx - box.h) / 2;
  const e: Exclusion = {
    left: x - d.l,
    right: x + box.w + d.r,
    top: y - d.t,
    bottom: y + box.h + d.b,
    side: a.wrapping === 'topBottom' ? 'full' : a.wrapSide,
  };
  if ((a.wrapping === 'tight' || a.wrapping === 'through') && a.polygon) {
    const mid = { x: at.x + a.widthPx / 2, y: at.y + a.heightPx / 2 };
    e.poly = a.polygon.map(([px, py]) =>
      turnPoint(at.x + px * a.widthPx, at.y + py * a.heightPx, mid.x, mid.y, a.xf.rot)
    );
    e.dl = d.l;
    e.dr = d.r;
    e.top = Math.min(...e.poly.map(q => q.y));
    e.bottom = Math.max(...e.poly.map(q => q.y));
  }
  return e;
}

interface PageCursor {
  page: Page;
  y: number;
  top: number;
  bottom: number;
  x: number;
  start: boolean;
  column: number;
  dx: number;
  colTop: number;
  /** Lowest point reached on this page by the current section's columns. */
  maxY: number;
  suppressGap: boolean;
  pendingAfter: number;
  exclusions: Exclusion[];
  /** Draws on the page once repeated table header rows were placed at its start. */
  headerDraws?: number;
}

interface Stacked {
  y: number;
  h: number;
  draws: Draw[];
  notes?: string[];
}
interface CellRuntime {
  gridIndex: number;
  span: number;
  left: number;
  w: number;
  borders: BorderSet;
  fill?: string;
  stack: Stacked[];
  need: number;
  pad: { top: number; bottom: number; left: number; right: number };
  merge: 'restart' | 'continue' | null;
  vAlign: string;
  turned: boolean;
}
interface RowRuntime {
  cells: CellRuntime[];
  height: number;
  glue: boolean;
  isHeader: boolean;
  item: () => FlowItem;
}

interface RowMeta {
  table: number;
  row: number;
  bidi: boolean;
  x: number;
  w: number;
}

function rowItem(
  cells: CellRuntime[],
  height: number,
  canSplit: boolean,
  glue: boolean,
  meta: RowMeta,
  rowEnd: boolean
): FlowItem {
  const draws: Draw[] = [];
  for (const c of cells) {
    draws.push({ t: 'rect', x: c.left, y: 0, w: c.w, h: height, fill: c.fill, borders: c.borders,
      cell: true,
    });
  }
  for (const c of cells) {
    const shift = c.merge
      ? 0
      : c.vAlign === 'center'
        ? (height - c.need) / 2
        : c.vAlign === 'bottom'
          ? height - c.need
          : 0;
    for (const s of c.stack)
      for (const d of s.draws) {
        const y = d.y + s.y + shift;
        if (d.t !== 'anchor' || d.placed) draws.push({ ...d, y } as Draw);
        else draws.push({ ...d, y, cell: d.cell ? { x: d.cell.x, y: d.cell.y + s.y + shift } : { x: c.left, y: 0 } });
      }
  }
  for (const c of cells) {
    const x = meta.bidi ? c.left : c.left + c.w;
    draws.push({
      t: 'handle',
      axis: 'col',
      x,
      y: 0,
      len: height,
      table: meta.table,
      index: c.gridIndex + c.span - 1,
      bidi: meta.bidi,
    });
  }
  if (rowEnd)
    draws.push({
      t: 'handle',
      axis: 'row',
      x: meta.x,
      y: height,
      len: meta.w,
      table: meta.table,
      index: meta.row,
      bidi: meta.bidi,
    });
  const split = (space: number): [FlowItem, FlowItem] | null => {
    const head: CellRuntime[] = [];
    const tail: CellRuntime[] = [];
    let moved = false;
    let needRest = 0;
    let used = false;
    for (const c of cells) {
      const limit = space - c.pad.bottom;
      const keep = c.stack.filter(s => s.y + s.h <= limit);
      const rest = c.stack.filter(s => s.y + s.h > limit);
      if (keep.length && rest.length) moved = true;
      if (keep.length) used = true;
      const base = rest[0]?.y ?? 0;
      const shifted = rest.map(s => ({ ...s, y: s.y - base + c.pad.top }));
      const need = shifted.length
        ? shifted[shifted.length - 1].y + shifted[shifted.length - 1].h + c.pad.bottom
        : c.pad.top + c.pad.bottom;
      needRest = Math.max(needRest, need);
      head.push({ ...c, stack: keep, vAlign: 'top', need: space });
      tail.push({ ...c, stack: shifted, need, vAlign: 'top' });
    }
    if (!used || (!moved && !cells.some(c => c.stack.some(s => s.y + s.h > space)))) return null;
    return [
      rowItem(head, space, false, false, meta, false),
      rowItem(tail, Math.max(needRest, 1), true, glue, meta, true),
    ];
  };
  const notes = cells.flatMap(c => c.stack.flatMap(s => s.notes ?? []));
  return {
    h: height,
    before: 0,
    after: 0,
    draws,
    glue,
    breakBefore: false,
    breakAfter: false,
    notes: notes.length ? notes : undefined,
    split: canSplit ? split : undefined,
  };
}

interface Sect {
  /** Index of the section, body index of its first block, and its properties as text. */
  k: number;
  base: number;
  sig: string;
  blocks: Block[];
  source: Paragraph | null;
  w: number;
  h: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  headerDist: number;
  footerDist: number;
  type: string;
  cols: number;
  /** Column widths and the space after each (17.6.3, 17.6.4). */
  colW: number[];
  colGap: number[];
  sep: boolean;
  lnNum: { by: number; start: number; dist: number; restart: string } | null;
  bidi: boolean;
  pageBorders: Draw | null;
  /** Word's shadow along the right and bottom of the page border. */
  pageShadow: Draw | null;
  /** Which pages of the section show the page border (w:display). */
  borderDisplay: PageBorderDisplay;
  titlePg: boolean;
  pageStart: number | null;
  pageFmt: string | null;
  vAlign: 'top' | 'center' | 'bottom' | 'both';
  /** w:textDirection of the section, and the real page when its text runs vertically. */
  textDir: string | null;
  turn?: TurnBox;
  /** Even pages swap the left and right margins (w:mirrorMargins). */
  mirror: boolean;
  /** The page border is measured from the text, so it moves with the margins of a mirrored page. */
  borderFromText: boolean;
  refs: { header: Record<string, string | undefined>; footer: Record<string, string | undefined> };
}

/** Word's page size limits: 0.1 inch to 22 inches. */
const MIN_PAGE_TWIPS = 144;
const MAX_PAGE_TWIPS = 31680;
/** Least text area left between the margins, in pixels. */
const MIN_TEXT_PX = 48;
const clampPage = (v: number) => Math.min(MAX_PAGE_TWIPS, Math.max(MIN_PAGE_TWIPS, v));

/** Keeps the two margins of an axis from leaving less than `min` of text between them. */
function fitMargins(size: number, a: number, b: number): [number, number] {
  const min = Math.min(MIN_TEXT_PX, size / 2);
  const total = Math.abs(a) + Math.abs(b);
  if (total <= size - min) return [a, b];
  const k = (size - min) / total;
  return [a < 0 ? a : a * k, b < 0 ? b : b * k];
}

export interface PageOptions {
  mirrorMargins: boolean;
  gutterAtTop: boolean;
}

function readSection(
  sect: Element | null,
  blocks: Block[],
  source: Paragraph | null,
  opts: PageOptions
): Sect {
  const size = child(sect, 'pgSz');
  const mar = child(sect, 'pgMar');
  const gutter = twip(numAttr(mar, 'gutter') ?? 0);
  const gutterRight = onOff(child(sect, 'rtlGutter')) === true;
  const refs: Sect['refs'] = { header: Object.create(null), footer: Object.create(null) };
  const colsEl = child(sect, 'cols');
  const colList = childrenNamed(colsEl, 'col');
  const unequal = colList.length > 0 && !isTrue(attr(colsEl, 'equalWidth'));
  const cols = unequal ? colList.length : Math.max(1, numAttr(colsEl, 'num') ?? colList.length);
  const pb = child(sect, 'pgBorders');
  const w = twip(clampPage(numAttr(size, 'w') ?? 11906));
  const h = twip(clampPage(numAttr(size, 'h') ?? 16838));
  const atTop = opts.gutterAtTop && gutter > 0;
  const gutterLeft = atTop || gutterRight ? 0 : gutter;
  const gutterEnd = !atTop && gutterRight ? gutter : 0;
  const [marginLeft, marginRight] = fitMargins(
    w,
    twip(numAttr(mar, 'left') ?? 1440) + gutterLeft,
    twip(numAttr(mar, 'right') ?? 1440) + gutterEnd
  );
  const [marginTop, marginBottom] = fitMargins(
    h,
    twip(numAttr(mar, 'top') ?? 1440) + (atTop ? gutter : 0),
    twip(numAttr(mar, 'bottom') ?? 1440)
  );
  const space = twip(numAttr(colsEl, 'space') ?? 720);
  const each = Math.max(8, (w - marginLeft - marginRight - space * (cols - 1)) / cols);
  const ln = child(sect, 'lnNumType');
  const lnBy = numAttr(ln, 'countBy') ?? 1;
  const vAlignText = attr(child(sect, 'vAlign'), 'val');
  let pageBorders: Draw | null = null;
  const borderModel = readPageBorders(sect);
  if (pb) {
    const fromPage = attr(pb, 'offsetFrom') === 'page';
    const inset = (name: string, margin: number) => {
      const space = (numAttr(child(pb, name), 'space') ?? 0) * (96 / 72);
      return fromPage ? space : margin - space;
    };
    const left = inset('left', marginLeft);
    const top = inset('top', marginTop);
    const right = inset('right', marginRight);
    const bottom = inset('bottom', marginBottom);
    pageBorders = {
      t: 'rect',
      x: left,
      y: top,
      w: w - left - right,
      h: h - top - bottom,
      borders: {
        top: readBorder(child(pb, 'top')),
        bottom: readBorder(child(pb, 'bottom')),
        left: readBorder(child(pb, 'left')),
        right: readBorder(child(pb, 'right')),
      },
    };
  }
  const RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  for (const kind of ['header', 'footer'] as const) {
    for (const r of childrenNamed(sect, kind + 'Reference')) {
      refs[kind][attr(r, 'type') ?? 'default'] = r.getAttributeNS(RNS, 'id') ?? undefined;
    }
  }
  return {
    k: 0,
    base: 0,
    sig: sect ? xmlText(sect) : '',
    blocks,
    source,
    w,
    h,
    cols,
    colW: unequal
      ? colList.map(c => twip(numAttr(c, 'w') ?? 0))
      : Array.from({ length: cols }, () => each),
    colGap: unequal
      ? colList.map(c => twip(numAttr(c, 'space') ?? 0))
      : Array.from({ length: cols }, () => space),
    sep: isTrue(attr(colsEl, 'sep')),
    // Word stores "start at" less one: w:start="0" numbers from 1.
    lnNum:
      ln && lnBy > 0
        ? {
            by: lnBy,
            start: numAttr(ln, 'start') ?? 0,
            dist: twip(numAttr(ln, 'distance') ?? 360),
            restart: attr(ln, 'restart') ?? 'newPage',
          }
        : null,
    bidi: onOff(child(sect, 'bidi')) === true,
    pageBorders,
    pageShadow: pageBorders?.t === 'rect' && borderModel?.shadow ? borderShadow(pageBorders) : null,
    borderDisplay: borderModel?.display ?? 'allPages',
    top: marginTop,
    bottom: marginBottom,
    left: marginLeft,
    right: marginRight,
    headerDist: twip(numAttr(mar, 'header') ?? 708),
    footerDist: twip(numAttr(mar, 'footer') ?? 708),
    type: attr(child(sect, 'type'), 'val') ?? 'nextPage',
    titlePg: onOff(child(sect, 'titlePg')) === true,
    pageStart: numAttr(child(sect, 'pgNumType'), 'start'),
    pageFmt: attr(child(sect, 'pgNumType'), 'fmt') ?? null,
    vAlign: vAlignText === 'center' || vAlignText === 'bottom' || vAlignText === 'both' ? vAlignText : 'top',
    textDir: attr(child(sect, 'textDirection'), 'val') ?? null,
    mirror: opts.mirrorMargins,
    borderFromText: !!pb && attr(pb, 'offsetFrom') !== 'page',
    refs,
  };
}

/** Calls `at` with each item and the y it starts at when the items are stacked from `top`. */
function stackTops(items: FlowItem[], top: number, at: (it: FlowItem, y: number) => void) {
  let y = top;
  let after = 0;
  items.forEach((it, i) => {
    y += i ? after + it.before : 0;
    at(it, y);
    y += it.h;
    after = it.after;
  });
}

/** A header stands at its distance from the top of the page, a footer on its distance from the bottom. */
const partTop = (s: Sect, kind: 'header' | 'footer', h: number) =>
  kind === 'header' ? s.headerDist : s.h - s.footerDist - h;

/** Everything about a section that moves a header or footer or its objects. */
const partKey = (ref: string, s: Sect) =>
  `${ref}|${s.w}|${s.h}|${s.left}|${s.right}|${s.top}|${s.bottom}|${s.headerDist}|${s.footerDist}`;

/** A header or footer is placed against the page and its margins, in one column of its own. */
const partCursor = (s: Sect) =>
  ({ top: s.top, bottom: s.h - s.bottom, x: s.left, column: 0, dx: 0, exclusions: [] }) as unknown as PageCursor;

function stackHeight(items: FlowItem[]): number {
  let h = 0;
  let after = 0;
  items.forEach((it, i) => {
    h += (i ? after + it.before : 0) + it.h;
    after = it.after;
  });
  return h;
}

function emit(page: Page, source: Draw, cur: PageCursor, s: Sect) {
  // Object.assign copies: this runs for every draw of every page on each edit, and spread is lowered
  // to a slow helper by the build.
  if (source.t !== 'anchor') {
    const copy = Object.assign({}, source);
    if (cur.dx) copy.x += cur.dx;
    copy.y += cur.y;
    page.draws.push(copy);
    return;
  }
  const d = cur.dx ? { ...source, x: source.x + cur.dx } : source;
  const at = d.placed
    ? { x: d.x, y: d.y + cur.y }
    : placeAnchor(d.inline as AnchorInline, d.x, cur.y + d.y, cur, s, d.cell && { x: d.cell.x + cur.dx, y: d.cell.y + cur.y });
  page.draws.push({ ...d, ...at });
  const behind = d.inline.kind === 'anchor' && d.inline.behind;
  for (const inner of d.inner)
    page.draws.push({ ...inner, x: inner.x + at.x, y: inner.y + at.y, ...(behind && inner.t === 'line' ? { behind } : {}) } as Draw);
}

/** References that are already measured inside a table cell: the cell's column, its text and its lines. */
const CELL_LOCAL = new Set(['column', 'character', 'paragraph', 'line']);

function placeAnchor(
  inl: AnchorInline,
  localX: number,
  localY: number,
  cur: PageCursor,
  s: Sect,
  cell?: { x: number; y: number }
): { x: number; y: number } {
  // Laid out in a table cell, a position from the page or its margins is measured from the cell (layoutInCell).
  const fromCell = (a: typeof inl.h) => !!cell && inl.inCell !== false && a.offsetPx !== null && !CELL_LOCAL.has(a.from);
  if (cell && (fromCell(inl.h) || fromCell(inl.v)))
    return {
      x: fromCell(inl.h) ? cell.x + inl.h.offsetPx! : placeAnchor(inl, localX, localY, cur, s).x,
      y: fromCell(inl.v) ? cell.y + inl.v.offsetPx! : placeAnchor(inl, localX, localY, cur, s).y,
    };
  const axis = (
    a: typeof inl.h,
    size: number,
    pageEdge: number,
    contentEdge: number,
    contentSize: number,
    local: number
  ) => {
    const origin = a.from === 'page' ? 0 : a.from === 'margin' ? contentEdge : local;
    if (a.offsetPx !== null) return origin + a.offsetPx;
    const room = a.from === 'page' ? pageEdge : contentSize;
    if (a.align === 'center') return origin + (room - size) / 2;
    if (a.align === 'right' || a.align === 'bottom' || a.align === 'outside')
      return origin + room - size;
    return origin;
  };
  return {
    x: axis(inl.h, inl.widthPx, s.w, s.left, s.w - s.left - s.right, localX),
    y: axis(inl.v, inl.heightPx, s.h, cur.top, cur.bottom - cur.top, localY),
  };
}

function realBorder(b: Border | undefined): boolean {
  return !!b && b.style !== 'none' && b.style !== 'nil';
}

const turnKey = (t: Turn[] | undefined) =>
  t ? t.map(x => `/${x.deg},${x.ox.toFixed(1)},${x.oy.toFixed(1)}`).join('') : '';
/** Field results in header and footer lines (page numbers, totals) change without the paragraph changing. */
const fieldTextKey = (line: Line): string =>
  line.segs.reduce((k, s) => (s.field ? `${k}|${s.text}` : k), '');
const shapeKey = (i: ObjectInline): string => {
  const s = i.shape;
  const stacking = i.kind === 'anchor' ? `${i.behind},${i.wrapping},${i.wrapSide},${i.z ?? ''}` : '';
  if (!s) return stacking;
  return `${stacking},${JSON.stringify([s.fill, s.stroke, s.strokeWidth, s.dash, s.head, s.tail, s.alpha, s.shadow, s.fillStyle, !!s.blocks, s.text, s.vert, s.anchor, s.noWrap, s.picture])}`;
};
const groupKey = (items: GroupItem[] | null): string =>
  items
    ? items
        .map(
          g =>
            `[${g.x.toFixed(1)},${g.y.toFixed(1)},${g.w.toFixed(1)},${g.h.toFixed(1)},${xformCss(g.xf)}${groupKey(g.items)}]`
        )
        .join('')
    : '';

/** Lowest point anything on a page reaches, floating objects included. */
const NOTE_GAP = 6;

/** The diagonal borders of a cell (w:tl2br from top left to bottom right, w:tr2bl the other way), when it has them. */
function diagonals(own: Element | null): BorderSet {
  const down = readBorder(child(own, 'tl2br'));
  const up = readBorder(child(own, 'tr2bl'));
  return { ...(down ? { diagDown: down } : {}), ...(up ? { diagUp: up } : {}) };
}

/** The place of each note among the notes of its page, from 1. */
function pageOrdinals(pages: readonly Page[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const page of pages) page.notes.forEach((k, i) => out.set(k, i + 1));
  return out;
}

function sameOrdinals(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): boolean {
  return a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
}

export function contentBottom(draws: readonly Draw[]): number {
  let bottom = 0;
  for (const d of draws) {
    const end =
      d.t === 'line'
        ? d.y + d.line.height
        : d.t === 'rect' || d.t === 'num'
          ? d.y + d.h
          : d.t === 'anchor'
            ? d.y + d.inline.heightPx
            : d.axis === 'col'
              ? d.y + d.len
              : d.y;
    if (end > bottom) bottom = end;
  }
  return bottom;
}

const FIELD_FORMATS: Record<string, string> = {
  ROMAN: 'upperRoman',
  roman: 'lowerRoman',
  ALPHABETIC: 'upperLetter',
  alphabetic: 'lowerLetter',
  ARABIC: 'decimal',
  Arabic: 'decimal',
  arabic: 'decimal',
};

/** The number format of a PAGE field: its own \* switch, else the section's page number format. */
function pageFormat(code: string, section: string | null | undefined): string {
  const switchName = /\\\*\s*(\w+)/.exec(code)?.[1];
  return (switchName && FIELD_FORMATS[switchName]) || section || 'decimal';
}

function shiftDraws(draws: Draw[], dx: number, dy: number): Draw[] {
  const turned = (t: Turn[]) => t.map(k => ({ ...k, ox: k.ox + dx, oy: k.oy + dy }));
  return draws.map(d => {
    const c = Object.assign({}, d, { x: d.x + dx, y: d.y + dy });
    if ((c.t === 'line' || c.t === 'rect') && c.turn) c.turn = turned(c.turn);
    return c;
  });
}

/**
 * Gives a page its key when the key is first read. An edit early in a long document lays out every
 * page after it again, and only the few pages near the view are ever compared.
 */
function lazyKey(page: Page, suffix: string) {
  Object.defineProperty(page, 'key', {
    configurable: true,
    enumerable: true,
    get(this: Page): string {
      const key = pageKey(this) + suffix;
      setKey(this, key);
      return key;
    },
    set(this: Page, key: string) {
      setKey(this, key);
    },
  });
}

function setKey(page: Page, key: string) {
  Object.defineProperty(page, 'key', {
    value: key,
    writable: true,
    configurable: true,
    enumerable: true,
  });
}

/** The page at another index; a key not read yet is still read lazily. */
function withIndex(p: Page, index: number): Page {
  const copy = Object.defineProperties({}, Object.getOwnPropertyDescriptors(p)) as Page;
  copy.index = index;
  return copy;
}

function pageKey(p: Page): string {
  const parts: string[] = [`${p.width}x${p.height}`];
  for (const d of p.draws) parts.push(drawKey(d));
  return parts.join(';');
}

/** What a draw looks like on its page: draws with the same key are drawn the same. */
export function drawKey(d: Draw): string {
  // Rounded integers rather than toFixed: this runs for every line of every page on each edit.
  if (d.t === 'line')
    return `l${d.para.id}.${d.para.rev}.${d.index}@${Math.round(d.x * 100)},${Math.round(d.y * 100)},${d.rot ?? 0},${d.line.start},${Math.round(d.line.natural * 10)}${d.turn ? turnKey(d.turn) : ''}${d.story ? fieldTextKey(d.line) : ''}`;
  if (d.t === 'rect')
    return `r${d.x.toFixed(1)},${d.y.toFixed(1)},${d.w.toFixed(1)},${d.h.toFixed(1)},${d.fill},${d.rot ?? 0},${bordersKey(d.borders)}${turnKey(d.turn)}`;
  if (d.t === 'num') return `n${d.text}@${d.x.toFixed(1)},${d.y.toFixed(1)},${d.h.toFixed(1)},${d.line.segs.map(s => s.font.css).join('|')}`;
  if (d.t === 'handle')
    return `h${d.axis}${d.table}.${d.index}@${d.x.toFixed(1)},${d.y.toFixed(1)},${d.len.toFixed(1)}`;
  const crop = d.inline.crop;
  const cropKey = crop ? `${crop.l},${crop.t},${crop.r},${crop.b}` : '0';
  return `a${d.x},${d.y},${d.inline.widthPx},${d.inline.heightPx},${d.inline.relId},${d.inline.shape?.geom},${d.index},${d.para.id},${xformCss(d.inline.xf)},${groupKey(d.inline.group)},${cropKey},${d.inline.alt ?? ''},${shapeKey(d.inline)}`;
}

const borderKeys = new WeakMap<object, string>();
function bordersKey(b: object | undefined): string {
  if (!b) return '0';
  let key = borderKeys.get(b);
  if (key === undefined) borderKeys.set(b, (key = borderSig(b as Record<string, unknown>)));
  return key;
}

function borderSig(o: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const k of Object.keys(o).sort()) {
    const v = o[k];
    parts.push(v && typeof v === 'object' ? `${k}(${borderSig(v as Record<string, unknown>)})` : `${k}:${v}`);
  }
  return parts.join(',');
}

function noteKindKey(k: { fmt: string; start: number; restart: string; pos: string }): string {
  return `${k.fmt},${k.start},${k.restart},${k.pos}`;
}

function noteSettingsKey(n: { foot: { fmt: string; start: number; restart: string; pos: string }; end: { fmt: string; start: number; restart: string; pos: string } }): string {
  return `${noteKindKey(n.foot)};${noteKindKey(n.end)}`;
}

function hyphenationKey(h: { auto: boolean; zone: number; limit: number; caps: boolean } | null | undefined): string {
  if (!h) return '';
  return `${h.auto},${h.zone},${h.limit},${h.caps}`;
}

function isComplex(ch: string): boolean {
  return RTL_CHAR.test(ch);
}

/** Splits a run into words, spaces, script changes and placeholder boundaries. */
function tokens(
  text: string,
  offset: number,
  style: RunStyle,
  bidi: boolean,
  marks: [number, number][],
  spans: [number, number][]
): Piece[] {
  const out: Piece[] = [];
  let i = 0;
  let complexMode = style.rtl || style.cs || (bidi && !LTR_CHAR.test(text[0] ?? ''));
  // Both lists are sorted and do not overlap, and `abs` only grows, so each is walked once.
  let mi = 0;
  let si = 0;
  while (i < text.length) {
    const start = i;
    const space = text[i] === ' ' || text[i] === '　';
    const abs = offset + i;
    while (mi < marks.length && marks[mi][1] <= abs && marks[mi][0] <= abs) mi++;
    while (si < spans.length && spans[si][1] <= abs && spans[si][0] <= abs) si++;
    const [mark, nextMark] = around(marks, mi, abs);
    const [span, nextSpan] = around(spans, si, abs);
    const stopAt =
      Math.min(
        mark ? mark[1] : (nextMark?.[0] ?? Infinity),
        span ? span[1] : (nextSpan?.[0] ?? Infinity)
      ) - offset;
    if (!space && !style.rtl && !style.cs) {
      if (isComplex(text[i])) complexMode = true;
      else if (LTR_CHAR.test(text[i])) complexMode = false;
    }
    i++;
    const alone = MARK_GLYPHS.has(text[start]);
    while (!alone && i < text.length && i < stopAt) {
      const c = text[i];
      const isSpace = c === ' ' || c === '　';
      if (isSpace !== space || MARK_GLYPHS.has(c)) break;
      if (!space && !style.rtl && !style.cs) {
        if (complexMode ? LTR_CHAR.test(c) : isComplex(c)) break;
      }
      if (!space && text[i - 1] === '-') break;
      i++;
    }
    const value = text.slice(start, i);
    const font = fontFor(style, complexMode);
    out.push({
      kind: space ? 'space' : 'text',
      start: offset + start,
      end: offset + i,
      text: value,
      width: measure(value, font, style.letterSpacing),
      font,
      style,
      rtl: style.rtl,
      placeholder: !!mark,
      comment: !!span,
      glued: false,
    });
  }
  return out;
}

/**
 * In a sorted list of ranges that do not overlap, with `at` the first range not wholly before
 * `abs`: the range holding `abs`, and the first range starting after it.
 */
function around(
  list: [number, number][],
  at: number,
  abs: number
): [[number, number] | undefined, [number, number] | undefined] {
  const here = list[at];
  if (!here) return [undefined, undefined];
  return here[0] <= abs ? [here, list[at + 1]] : [undefined, here];
}

function fitChars(p: Piece, space: number): number {
  let lo = 0;
  let hi = p.text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measureProbe(p.text.slice(0, mid), p.font, p.style.letterSpacing) <= space) lo = mid;
    else hi = mid - 1;
  }
  while (
    lo > 0 &&
    lo < p.text.length &&
    (COMBINING.test(p.text[lo]) || /[\uDC00-\uDFFF]/.test(p.text[lo]))
  )
    lo--;
  return lo;
}

function splitPiece(p: Piece, at: number): Piece {
  const rest: Piece = { ...p, text: p.text.slice(at), start: p.start + at, glued: false };
  rest.width = measure(rest.text, p.font, p.style.letterSpacing);
  p.text = p.text.slice(0, at);
  p.end = p.start + at;
  p.width = measure(p.text, p.font, p.style.letterSpacing);
  return rest;
}

function hasContent(pieces: Piece[]): boolean {
  return pieces.some(p => p.kind !== 'anchor');
}

interface LineOpts {
  mark: RunStyle;
  a: ParaAttrs;
  bidi: boolean;
  align: string;
  avail: number;
  lineStart: number;
  width: number;
  last: boolean;
  pageBreak: boolean;
}

function makeLine(pieces: Piece[], start: number, end: number, o: LineOpts): Line {
  const segs: Seg[] = [];
  const anchors: number[] = [];
  const anchorAt: number[] = [];
  let spaces = 0;
  for (const p of pieces) {
    if (p.kind === 'anchor') {
      anchors.push(p.index!);
      anchorAt.push(segs.reduce((n, s) => n + s.width, 0));
      continue;
    }
    if (p.kind === 'break') continue;
    const last = segs[segs.length - 1];
    const textual = p.kind === 'text' || p.kind === 'space';
    if (
      textual &&
      last?.kind === 'text' &&
      !MARK_GLYPHS.has(p.text) &&
      !MARK_GLYPHS.has(last.text) &&
      last.font === p.font &&
      last.style === p.style &&
      last.placeholder === p.placeholder &&
      last.control === p.control &&
      last.field === p.field &&
      last.end === p.start &&
      last.comment === !!p.comment &&
      last.rev?.type === p.rev?.type &&
      last.rev?.color === p.rev?.color &&
      (p.style.underline !== 'words' || (p.kind === 'space') === !last.text.trim())
    ) {
      last.text += p.text;
      last.end = p.end;
      last.width += p.width;
      last.hyphen = p.hyphen;
    } else {
      const info = (p as TabPiece).tabInfo;
      segs.push({
        rev: p.rev ?? null,
        comment: !!p.comment,
        kind: textual
          ? 'text'
          : p.kind === 'tab'
            ? 'tab'
            : p.kind === 'image'
              ? 'image'
              : p.kind === 'sym'
                ? 'sym'
                : 'label',
        start: p.start,
        end: p.end,
        text: p.text,
        width: p.width,
        font: p.font,
        style: p.style,
        rtl: p.rtl,
        placeholder: p.placeholder,
        control: p.control,
        field: p.field,
        src: p.inline?.kind === 'image' ? p.inline.src : undefined,
        height:
          p.inline?.kind === 'image'
            ? turnedSize(p.inline.widthPx, p.inline.heightPx, p.inline.xf.rot).h
            : undefined,
        object: p.index,
        shape: p.inline?.kind === 'image' && !!(p.inline.shape || p.inline.group),
        obj: p.inline?.kind === 'image' ? p.inline : undefined,
        leader: info?.leader,
        tabVal: info?.val,
        tabStop: info?.px,
        hyphen: p.hyphen,
        xe: p.xe,
        hidden: p.hidden,
        math: p.math,
      });
    }
  }
  const ended = !o.last && !o.pageBreak && pieces[pieces.length - 1]?.kind !== 'break';
  const soft = segs[segs.length - 1];
  if (ended && soft?.kind === 'sym' && soft.text === SOFT_HYPHEN) {
    soft.hyphen = true;
    soft.width = measure('-', soft.font, 0);
  }
  alignTabs(segs, o.lineStart);
  let natural = 0;
  for (const s of segs) natural += s.width;
  // Spaces at the end of a line hang past the margin and take no part in alignment.
  const tail = segs[segs.length - 1];
  if (tail?.kind === 'text') {
    const trimmed = tail.text.replace(/ +$/, '');
    const count = tail.text.length - trimmed.length;
    if (count) natural -= (tail.width / tail.text.length) * count;
  }
  for (const s of segs) if (s.kind === 'text') spaces += countSpaces(s.text);
  if (tail?.kind === 'text') spaces -= tail.text.length - tail.text.replace(/ +$/, '').length;

  let textH = 0;
  let imgH = 0;
  let descent = 0;
  let mathAsc = 0;
  let mathDesc = 0;
  for (const s of segs) {
    const size = (s.font.sizePt * 96) / 72;
    if (s.math) {
      mathAsc = Math.max(mathAsc, s.math.asc);
      mathDesc = Math.max(mathDesc, s.math.desc);
    }
    if (s.kind === 'image') imgH = Math.max(imgH, s.height ?? 0);
    else {
      textH = Math.max(textH, size * lineRatio(s.font));
      descent = Math.max(descent, size * 0.25);
    }
  }
  if (!textH) {
    const f = fontFor(o.mark, o.mark.rtl || o.bidi);
    textH = ((f.sizePt * 96) / 72) * lineRatio(f);
    descent = ((f.sizePt * 96) / 72) * 0.25;
  }
  const rule = o.a.lineRule ?? 'auto';
  const lineVal = o.a.line ?? 240;
  let height: number;
  // A picture on the line needs its height plus the descent under it; a line of text alone follows its spacing, however small.
  const pictureFloor = Math.max(imgH > 0 ? imgH + descent : 0, mathAsc ? mathAsc + Math.max(mathDesc, descent) : 0);
  if (rule === 'exact') height = twip(lineVal);
  else if (rule === 'atLeast') height = Math.max(twip(lineVal), textH, pictureFloor);
  else height = Math.max((textH * lineVal) / 240, pictureFloor);

  const free = o.avail - natural;
  let wordSpacing = 0;
  let letterSpacing = 0;
  let offset = 0;
  const distribute = o.a.jc === 'distribute';
  if (o.align === 'center') offset = free / 2;
  else if (o.align === 'end') offset = free;
  else if (o.align === 'justify' && (ended || (distribute && o.last)) && free > 0) {
    // Arabic stretches words with kashidas first (17.18.44); spaces, or letters for distribute, take the rest.
    const stretched = addKashidas(segs, free * kashidaShare(o.a.jc));
    const room = free - stretched;
    const letters = segs.reduce(
      (n, s) => n + (s.kind === 'text' ? s.text.replace(/ +$/, '').length : 0),
      0
    );
    if (spaces > 0) wordSpacing = room / spaces;
    else if (distribute && letters > 1) letterSpacing = room / letters;
    natural += stretched + (spaces > 0 || letterSpacing ? room : 0);
  }
  const fromStart = o.lineStart + offset;
  const x = o.bidi ? o.width - fromStart - natural : fromStart;
  const inlineShapes: Line['inlineShapes'] = [];
  let run = 0;
  for (const s of segs) {
    if (s.shape) {
      const piece = pieces.find(p => p.kind === 'image' && p.start === s.start);
      if (piece) inlineShapes.push({ index: piece.index!, offset: run });
    }
    run += s.width;
  }
  const notes: string[] = [];
  for (const p of pieces) if (p.note?.startsWith('fn:')) notes.push(p.note);
  return {
    pushDown: 0,
    inlineShapes,
    columnBreakAfter: false,
    notes,
    start,
    end,
    segs,
    anchors,
    anchorAt,
    natural,
    height,
    x,
    wordSpacing,
    letterSpacing,
    cont: false,
    rtl: o.bidi,
    pageBreakAfter: o.pageBreak,
    isLast: o.last,
  };
}

/** Spreads up to `budget` pixels of tatweels over the kashida points of the Arabic text; returns the width added. */
function addKashidas(segs: Seg[], budget: number): number {
  const slots: { seg: Seg; at: number; w: number; n: number }[] = [];
  for (const s of segs) {
    if (s.kind !== 'text' || !RTL_CHAR.test(s.text)) continue;
    const w = measure(TATWEEL, s.font, 0);
    if (w > 0) for (const at of kashidaSlots(s.text)) slots.push({ seg: s, at, w, n: 0 });
  }
  let used = 0;
  for (let added = true; added; ) {
    added = false;
    for (const k of slots) {
      if (used + k.w > budget + 0.01) continue;
      k.n++;
      used += k.w;
      added = true;
    }
  }
  for (const k of slots) {
    if (!k.n) continue;
    (k.seg.kashida ??= []).push([k.at, k.n]);
    k.seg.width += k.n * k.w;
  }
  return used;
}

function countSpaces(text: string): number {
  let n = 0;
  for (let k = text.indexOf(' '); k >= 0; k = text.indexOf(' ', k + 1)) n++;
  return n;
}

/**
 * The width of the tab at `i` while the line is broken: a right, centre or decimal stop leaves room
 * for the text after it up to the next tab, so a page number after a leader fits at the stop.
 */
function alignedTabWidth(pieces: Piece[], i: number, toStop: number): number {
  const info = (pieces[i] as TabPiece).tabInfo;
  if (!info || info.val === 'left' || info.val === 'start') return toStop;
  let follow = 0;
  for (let k = i + 1; k < pieces.length && pieces[k].kind !== 'tab' && pieces[k].kind !== 'break'; k++)
    follow += pieces[k].width;
  return Math.max(toStop - (info.val === 'center' ? follow / 2 : follow), 0);
}

/** Right, centre and decimal tab stops pull the text that follows them back from the stop. */
function alignTabs(segs: Seg[], lineStart: number) {
  if (!segs.some(s => s.kind === 'tab')) return;
  // Width of the segs after each one up to the next tab; only tabs change width below.
  const follows = new Array<number>(segs.length).fill(0);
  let tab = -1;
  for (let k = 0; k < segs.length; k++) {
    if (segs[k].kind === 'tab') tab = k;
    else if (tab >= 0) follows[tab] += segs[k].width;
  }
  let x = lineStart;
  segs.forEach((s, i) => {
    if (
      s.kind === 'tab' &&
      s.tabVal &&
      s.tabVal !== 'left' &&
      s.tabVal !== 'start' &&
      s.tabStop !== undefined
    ) {
      const follow = follows[i];
      const target = s.tabVal === 'center' ? s.tabStop - follow / 2 : s.tabStop - follow;
      s.width = Math.max(target - x, 0);
    }
    x += s.width;
  });
}

/*
 * Property elements are never changed in place (edits replace them with changed copies), so what
 * is read from one can be remembered for as long as the element lives.
 */
const serializer = new XMLSerializer();
const texts = new WeakMap<Element, string>();
function xmlText(el: Element): string {
  let t = texts.get(el);
  if (t === undefined) texts.set(el, (t = serializer.serializeToString(el)));
  return t;
}

const directAttrs = new WeakMap<Element, ParaAttrs>();
const NO_ATTRS: ParaAttrs = Object.freeze({});
function directParaAttrs(pPr: Element | null): ParaAttrs {
  if (!pPr) return NO_ATTRS;
  let a = directAttrs.get(pPr);
  if (!a) directAttrs.set(pPr, (a = readParaAttrs(pPr)));
  return a;
}

const sects = new WeakMap<Element, Element | null>();
function sectPrOf(pPr: Element | null): Element | null {
  if (!pPr) return null;
  let s = sects.get(pPr);
  if (s === undefined) sects.set(pPr, (s = child(pPr, 'sectPr')));
  return s;
}

/** Whether every field of the paragraph is a PAGE field, so its text cannot depend on the page count. */
function onlyPageFields(p: Paragraph): boolean {
  let begins = 0;
  for (const i of p.inlines) {
    if (i.wrap?.el.localName === 'fldSimple' && fieldName(attr(i.wrap.el, 'instr') ?? '') !== 'PAGE') return false;
    if (i.kind !== 'hidden') continue;
    const mark = i.el.localName === 'fldChar' ? i.el : child(i.el, 'fldChar');
    if (mark && attr(mark, 'fldCharType') === 'begin') begins++;
  }
  const spans = fieldSpans(p);
  return spans.length === begins && spans.every(f => fieldName(f.code) === 'PAGE');
}

/** Whether a header or footer shows a field, which can show the page number or count. */
function hasFields(blocks: Block[]): boolean {
  for (const p of walkParagraphs(blocks)) {
    for (const i of p.inlines) {
      if (i.wrap?.el.localName === 'fldSimple') return true;
      if (i.kind === 'hidden' && (child(i.el, 'fldChar') || child(i.el, 'instrText'))) return true;
    }
  }
  return false;
}

/** Whether a header or footer draws the same on every page: no fields, and no text boxes that could hold one. */
function staticPart(blocks: Block[]): boolean {
  if (hasFields(blocks)) return false;
  for (const p of walkParagraphs(blocks)) {
    for (const i of p.inlines)
      if ((i.kind === 'image' || i.kind === 'anchor') && (i.shape?.blocks || i.group)) return false;
  }
  return true;
}

/** Calls `fn` for every paragraph of the blocks, table cells included, in document order. */
/** Same note references and comment marks, in the same order. */
function sameFacts(a: ParaFacts, b: ParaFacts): boolean {
  if (a === b) return true;
  return (
    a.notes.length === b.notes.length &&
    a.marks.length === b.marks.length &&
    a.notes.every((n, i) => n === b.notes[i]) &&
    a.marks.every(([id, step], i) => id === b.marks[i][0] && step === b.marks[i][1])
  );
}

function eachParagraph(blocks: Block[], fn: (p: Paragraph) => void) {
  for (const b of blocks) {
    if (b.type === 'p') fn(b);
    else if (b.type === 'tbl')
      for (const r of b.rows) for (const c of r.cells) eachParagraph(c.blocks, fn);
  }
}
