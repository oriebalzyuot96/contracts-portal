import { XForm } from './xform';
import type { Fontwork } from './fontwork';
import type { FillStyle } from './shape-fill';
import type { FreeformPath } from './freeform';

/**
 * In-memory document model.
 *
 * Property containers (w:rPr, w:pPr, w:tblPr...) stay as the original XML elements and are never
 * mutated, only replaced. That keeps unknown properties intact on save and lets undo snapshots share
 * them. Anything the editor does not understand is kept in `hidden` inlines or `raw` blocks.
 */
export interface Wrap {
  /** Detached copy of the wrapping element (w:hyperlink, w:sdt, w:ins...) without its run content. */
  el: Element;
  parent: Wrap | null;
}

/** Text box or drawn shape carried by a drawing. `blocks` is an editable story of its own. */
export interface ShapeInfo {
  id: number;
  geom: string;
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  /** Outline pattern (a:prstDash): solid, dash, sysDot or dashDot; absent for solid. */
  dash?: string;
  /** Arrowheads at the start and the end of the outline (a:headEnd, a:tailEnd): none, triangle, stealth, oval or arrow. */
  head?: string;
  tail?: string;
  /** Outline of a freeform shape (a:custGeom); `geom` is then 'custom'. */
  path?: FreeformPath;
  /** Gradient or pattern fill; `fill` then holds its first colour. */
  fillStyle?: FillStyle;
  /** Opacity of the fill from 0 to 1; absent for opaque. */
  alpha?: number;
  /** The shape has an outer shadow (a:effectLst). */
  shadow?: boolean;
  pad: { left: number; top: number; right: number; bottom: number };
  blocks: Block[] | null;
  /** Plain text of a VML watermark. */
  text: string | null;
  /** Font of a VML watermark's text (v:textpath font-family). */
  textFont?: string;
  /** Text rotation from a:bodyPr/@vert: 90 for vert and eaVert, -90 for vert270. */
  vert: 90 | -90 | 0;
  /** Vertical place of the text in the box (a:bodyPr anchor): top, middle or bottom. */
  anchor?: 't' | 'ctr' | 'b';
  /** The text never wraps (a:bodyPr wrap="none"): each line runs past the box from the side it is aligned to. */
  noWrap?: boolean;
  /** The shape is filled with its object's picture (a:blipFill in wps:spPr). */
  picture?: boolean;
  /** Text bent to a warp (WordArt); drawn as a whole instead of laid out as lines. */
  fontwork?: Fontwork | null;
  dirty: boolean;
}

/** A shape, picture or nested group inside a group shape (wpg:wgp, 20.4 and [MS-ODRAWXML] 2.4). */
export interface GroupItem {
  /** Box in pixels from the group's top-left corner, at the group's current size, before turning. */
  x: number;
  y: number;
  w: number;
  h: number;
  xf: XForm;
  shape: ShapeInfo | null;
  src: string | null;
  /** Relationship of a picture's blip or a chart, for its src. */
  rel: string;
  items: GroupItem[] | null;
}

/** How much of a picture is cut off at each edge, as fractions of its size (a:srcRect). */
export interface Crop {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** Fields every drawing object has, inline or floating. */
interface ObjectFields {
  /** Alternative text for screen readers (wp:docPr descr). */
  alt?: string;
  /** The picture's crop; absent or null when it shows whole. */
  crop?: Crop | null;
  /** The picture is washed out, as Word's picture watermarks are (v:imagedata gain and blacklevel). */
  washout?: boolean;
  run: Element;
  relId: string;
  src: string | null;
  widthPx: number;
  heightPx: number;
  shape: ShapeInfo | null;
  /** Rotation and flips of the object's transform. */
  xf: XForm;
  /** The object has an a:xfrm that can turn (pictures, shapes, groups; not charts or VML). */
  turnable: boolean;
  /** Children of a group shape; null for anything else. */
  group: GroupItem[] | null;
}

interface InlineBase {
  rPr: Element | null;
  wrap: Wrap | null;
}
export interface TextInline extends InlineBase {
  kind: 'text';
  text: string;
}
export interface TabInline extends InlineBase {
  kind: 'tab';
}
export interface BreakInline extends InlineBase {
  kind: 'break';
  breakType: 'line' | 'page' | 'column';
  /** A text-wrapping break (w:br w:clear): the next line starts below the floating objects on this side. */
  clear?: 'left' | 'right' | 'all';
}
/** An inline w:drawing with a picture. */
export interface ImageInline extends InlineBase, ObjectFields {
  kind: 'image';
}
/** A floating wp:anchor picture. Zero length: it has no caret position of its own. */
export interface AnchorInline extends InlineBase, ObjectFields {
  kind: 'anchor';
  behind: boolean;
  /** a:picLocks noSelect: a click goes through to the text, as on a page's converted background. */
  noSelect?: boolean;
  h: AnchorAxis;
  v: AnchorAxis;
  wrapping: 'none' | 'square' | 'tight' | 'through' | 'topBottom';
  /** wrapText of square, tight and through wrapping (20.4.2.17): bothSides, left, right or largest. */
  wrapSide: string;
  /** Stacking order among floating objects (relativeHeight, or the VML z-index); higher draws on top. */
  z?: number;
  /** Distance from the text in pixels (distT, distB, distL, distR). */
  dist: { t: number; b: number; l: number; r: number };
  /** wp:wrapPolygon points as fractions of the extent, where 21600 is the full size. */
  polygon: [number, number][] | null;
  /** layoutInCell: in a table cell, a position from the page or its margins is measured from the cell instead. */
  inCell?: boolean;
}
export type ObjectInline = ImageInline | AnchorInline;
export interface AnchorAxis {
  from: string;
  offsetPx: number | null;
  align: string | null;
}
/** A single visible character stored as XML of its own: w:sym, w:noBreakHyphen, w:footnoteReference. */
export interface SymInline extends InlineBase {
  kind: 'sym';
  run: Element;
  display: string;
}
/** Preserved, invisible, zero-length XML: bookmarks, field characters, comments, tracked deletions. */
export interface HiddenInline extends InlineBase {
  kind: 'hidden';
  el: Element;
}
export type Inline =
  | TextInline
  | TabInline
  | BreakInline
  | ImageInline
  | AnchorInline
  | SymInline
  | HiddenInline;

export interface Paragraph {
  type: 'p';
  id: number;
  /** Bumped by every mutation; layout caches compare it. */
  rev: number;
  /** Shallow copy of the w:p element, kept for its attributes. */
  shell: Element | null;
  pPr: Element | null;
  inlines: Inline[];
  wrap: Wrap | null;
}

export interface TableCell {
  shell: Element;
  tcPr: Element | null;
  blocks: Block[];
}
export interface TableRow {
  shell: Element;
  /** Row-level siblings of w:tc that are preserved in order at the row start (w:tblPrEx, w:trPr). */
  head: Element[];
  trPr: Element | null;
  cells: TableCell[];
}
export interface Table {
  type: 'tbl';
  id: number;
  shell: Element;
  tblPr: Element | null;
  tblGrid: Element | null;
  rows: TableRow[];
  wrap: Wrap | null;
  /** Bumped when any cell paragraph changes, so undo can reuse an unchanged table copy. */
  gen?: number;
}
export interface RawBlock {
  type: 'raw';
  id: number;
  el: Element;
  wrap: Wrap | null;
}
export type Block = Paragraph | Table | RawBlock;

export interface Pos {
  pid: number;
  off: number;
}

/** A stretch of a story from where it was started to where it ends, in either order. */
export interface Range {
  anchor: Pos;
  focus: Pos;
}
export interface Selection {
  anchor: Pos;
  focus: Pos;
}

/** Every shape of an object: its own, and those inside its group, in document order. */
export function objectShapes(i: ObjectInline): ShapeInfo[] {
  const out: ShapeInfo[] = i.shape ? [i.shape] : [];
  const walk = (items: GroupItem[] | null) =>
    items?.forEach(g => {
      if (g.shape) out.push(g.shape);
      walk(g.items);
    });
  walk(i.group);
  return out;
}

const cloneItems = (items: GroupItem[] | null): GroupItem[] | null =>
  items?.map(g => ({
    ...g,
    shape: g.shape?.blocks ? { ...g.shape, blocks: cloneBlocks(g.shape.blocks) } : g.shape,
    items: cloneItems(g.items),
  })) ?? null;

let nextId = 1;
export const newId = () => nextId++;
let nextRev = 1;
export const newRev = () => nextRev++;

const REV_LOG_KEPT = 8192;
const revLog: Paragraph[] = [];
let revLogBase = 0;

/** Gives the paragraph a new revision and remembers it for `changedSince`. */
export function bumpRev(p: Paragraph): void {
  p.rev = newRev();
  revLog.push(p);
  if (revLog.length > REV_LOG_KEPT) {
    revLog.splice(0, REV_LOG_KEPT / 2);
    revLogBase += REV_LOG_KEPT / 2;
  }
}

/** Replaces the paragraph's properties and remembers it for `changedSince`. */
export function setPPr(p: Paragraph, pPr: Element | null): void {
  p.pPr = pPr;
  revLog.push(p);
  if (revLog.length > REV_LOG_KEPT) {
    revLog.splice(0, REV_LOG_KEPT / 2);
    revLogBase += REV_LOG_KEPT / 2;
  }
}

/** Token for the end of the log now. */
export const revToken = (): number => revLogBase + revLog.length;

/** The paragraphs given a new revision or properties since the token, or null when the log no longer reaches back that far. */
export function changedSince(token: number): { paragraphs: Paragraph[] | null; token: number } {
  const end = revLogBase + revLog.length;
  if (token < revLogBase) return { paragraphs: null, token: end };
  return { paragraphs: [...new Set(revLog.slice(token - revLogBase))], token: end };
}

export function newParagraph(pPr: Element | null = null, shell: Element | null = null): Paragraph {
  return { type: 'p', id: newId(), rev: newRev(), shell, pPr, inlines: [], wrap: null };
}

export function inlineLength(i: Inline): number {
  switch (i.kind) {
    case 'text':
      return i.text.length;
    case 'tab':
    case 'break':
    case 'image':
    case 'sym':
      return 1;
    default:
      return 0;
  }
}

export function paragraphLength(p: Paragraph): number {
  let n = 0;
  for (const i of p.inlines) n += inlineLength(i);
  return n;
}

/** Plain text with one placeholder character per atom, so offsets match model positions exactly. */
export function paragraphText(p: Paragraph): string {
  let s = '';
  for (const i of p.inlines) {
    if (i.kind === 'text') s += i.text;
    else if (i.kind === 'tab') s += '\t';
    else if (i.kind === 'break') s += '\n';
    else if (i.kind === 'image') s += '￼';
    else if (i.kind === 'sym') s += i.display[0] ?? '￼';
  }
  return s;
}

const texts = new WeakMap<Paragraph, { rev: number; inlines: Inline[]; text: string }>();

/**
 * `paragraphText`, kept until the paragraph's rev or inline array changes. Only for reading the
 * document between edits: an edit may change an inline in place before it bumps the rev.
 */
export function cachedParagraphText(p: Paragraph): string {
  const hit = texts.get(p);
  if (hit && hit.rev === p.rev && hit.inlines === p.inlines) return hit.text;
  const text = paragraphText(p);
  texts.set(p, { rev: p.rev, inlines: p.inlines, text });
  return text;
}

export function* walkParagraphs(blocks: Block[]): Generator<Paragraph> {
  for (const b of blocks) {
    if (b.type === 'p') yield b;
    else if (b.type === 'tbl') {
      for (const r of b.rows) for (const c of r.cells) yield* walkParagraphs(c.blocks);
    }
  }
}

/** Every table of the blocks, outer tables before the tables nested in their cells. */
export function* walkTables(blocks: Block[]): Generator<Table> {
  for (const b of blocks) {
    if (b.type !== 'tbl') continue;
    yield b;
    for (const r of b.rows) for (const c of r.cells) yield* walkTables(c.blocks);
  }
}

/** The paragraphs of the blocks in document order, as walkParagraphs yields them, in one array. */
export function paragraphList(blocks: Block[], out: Paragraph[] = []): Paragraph[] {
  for (const b of blocks) {
    if (b.type === 'p') out.push(b);
    else if (b.type === 'tbl')
      for (const r of b.rows) for (const c of r.cells) paragraphList(c.blocks, out);
  }
  return out;
}

/** Deep copy of the structure. XML property elements are shared because they are immutable here. */
export function cloneBlocks(blocks: Block[]): Block[] {
  return blocks.map(cloneBlock);
}

function collectLiveBlocks(
  blocks: Block[],
  liveP: Map<number, Paragraph>,
  liveT: Map<number, Table>,
  liveR: Map<number, RawBlock>
): void {
  for (const b of blocks) {
    if (b.type === 'p') liveP.set(b.id, b);
    else if (b.type === 'tbl') {
      liveT.set(b.id, b);
      for (const r of b.rows) for (const c of r.cells) collectLiveBlocks(c.blocks, liveP, liveT, liveR);
    } else if (b.type === 'raw') liveR.set(b.id, b);
  }
}

function tableShapeMatches(a: Table, b: Table): boolean {
  if (a.rows.length !== b.rows.length) return false;
  for (let ri = 0; ri < a.rows.length; ri++) if (a.rows[ri].cells.length !== b.rows[ri].cells.length) return false;
  return true;
}

function restoreParagraphInPlace(cur: Paragraph, snap: Paragraph): void {
  cur.shell = snap.shell;
  cur.pPr = snap.pPr;
  cur.wrap = snap.wrap;
  cur.inlines = snap.inlines.map(cloneInline);
  cur.rev = snap.rev;
}

function restoreTableInPlace(
  cur: Table,
  snap: Table,
  liveP: Map<number, Paragraph>,
  liveT: Map<number, Table>,
  liveR: Map<number, RawBlock>
): void {
  cur.shell = snap.shell;
  cur.tblPr = snap.tblPr;
  cur.tblGrid = snap.tblGrid;
  cur.wrap = snap.wrap;
  cur.gen = snap.gen;
  for (let ri = 0; ri < snap.rows.length; ri++) {
    const cr = cur.rows[ri];
    const sr = snap.rows[ri];
    cr.shell = sr.shell;
    cr.head = sr.head;
    cr.trPr = sr.trPr;
    for (let ci = 0; ci < sr.cells.length; ci++) {
      cr.cells[ci].shell = sr.cells[ci].shell;
      cr.cells[ci].tcPr = sr.cells[ci].tcPr;
      cr.cells[ci].blocks = restoreBodyFromSnapshot(cr.cells[ci].blocks, sr.cells[ci].blocks, liveP, liveT, liveR);
    }
  }
}

function restoreBlockFromSnapshot(
  snap: Block,
  liveP: Map<number, Paragraph>,
  liveT: Map<number, Table>,
  liveR: Map<number, RawBlock>
): Block {
  if (snap.type === 'p') {
    const cur = liveP.get(snap.id);
    if (!cur) return cloneBlock(snap);
    if (cur.rev === snap.rev && cur.wrap === snap.wrap && cur.pPr === snap.pPr && cur.shell === snap.shell) return cur;
    restoreParagraphInPlace(cur, snap);
    return cur;
  }
  if (snap.type === 'tbl') {
    const cur = liveT.get(snap.id);
    if (cur && tableShapeMatches(cur, snap)) {
      restoreTableInPlace(cur, snap, liveP, liveT, liveR);
      return cur;
    }
    return cloneBlock(snap);
  }
  if (snap.type === 'raw') {
    const cur = liveR.get(snap.id);
    if (cur) {
      cur.el = snap.el;
      cur.wrap = snap.wrap;
      return cur;
    }
    return cloneBlock(snap);
  }
  return cloneBlock(snap);
}

/**
 * The blocks of an undo step applied to the live body. Paragraphs and tables with the same id keep
 * their object when possible so layout caches stay valid; only paragraphs that changed are copied
 * onto the live instance.
 */
export function restoreBodyFromSnapshot(
  liveBody: Block[],
  saved: Block[],
  liveP = new Map<number, Paragraph>(),
  liveT = new Map<number, Table>(),
  liveR = new Map<number, RawBlock>()
): Block[] {
  liveP.clear();
  liveT.clear();
  liveR.clear();
  collectLiveBlocks(liveBody, liveP, liveT, liveR);
  return saved.map(b => restoreBlockFromSnapshot(b, liveP, liveT, liveR));
}

/** The copy last made of a paragraph, valid while the paragraph's rev and parts stay the same. */
export type ParagraphCopies = WeakMap<
  Paragraph,
  { rev: number; pPr: Element | null; inlines: Inline[]; wrap: Wrap | null; copy: Paragraph }
>;

/** The copy last made of a table, valid while its generation is unchanged. */
export type TableCopies = WeakMap<Table, { gen: number; copy: Table }>;

/**
 * Copies of the blocks for a history step. A paragraph unchanged since its last copy shares that
 * copy, so a step costs the paragraphs that changed; the copies are never edited, only cloned again
 * when a step is restored.
 */
export function cloneBlocksShared(
  blocks: Block[],
  copies: ParagraphCopies,
  tables: TableCopies = new WeakMap()
): Block[] {
  return blocks.map(b => {
    if (b.type === 'p') {
      const hit = copies.get(b);
      if (hit && hit.rev === b.rev && hit.pPr === b.pPr && hit.inlines === b.inlines && hit.wrap === b.wrap)
        return hit.copy;
      const copy = cloneBlock(b) as Paragraph;
      copies.set(b, { rev: b.rev, pPr: b.pPr, inlines: b.inlines, wrap: b.wrap, copy });
      return copy;
    }
    if (b.type === 'tbl') {
      const gen = b.gen ?? 0;
      const hit = tables.get(b);
      if (hit && hit.gen === gen) return hit.copy;
      const rows = b.rows.map(r =>
        Object.assign({}, r, {
          cells: r.cells.map(c => Object.assign({}, c, { blocks: cloneBlocksShared(c.blocks, copies, tables) })),
        })
      );
      const copy = Object.assign({}, b, { rows }) as Table;
      tables.set(b, { gen, copy });
      return copy;
    }
    return Object.assign({}, b);
  });
}

// Object.assign rather than spread: this runs for every block of the document on each undo step,
// and spread is lowered to a slow helper by the build.
function cloneBlock(b: Block): Block {
  if (b.type === 'p') return Object.assign({}, b, { inlines: b.inlines.map(cloneInline) });
  if (b.type === 'tbl') {
    const rows = b.rows.map(r =>
      Object.assign({}, r, {
        cells: r.cells.map(c => Object.assign({}, c, { blocks: cloneBlocks(c.blocks) })),
      })
    );
    return Object.assign({}, b, { rows });
  }
  return Object.assign({}, b);
}

function cloneInline(i: Inline): Inline {
  if (i.kind !== 'image' && i.kind !== 'anchor') return Object.assign({}, i);
  const shape = i.shape?.blocks
    ? Object.assign({}, i.shape, { blocks: cloneBlocks(i.shape.blocks) })
    : i.shape;
  return Object.assign({}, i, { shape, group: cloneItems(i.group) });
}

/** Copy for repeating content: same formatting, new identities. */
export function duplicateBlock<T extends Block>(b: T): T {
  const copy = cloneBlocks([b])[0] as T;
  const refresh = (x: Block) => {
    x.id = newId();
    if (x.type === 'p') bumpRev(x);
    if (x.type === 'tbl')
      for (const r of x.rows) for (const c of r.cells) c.blocks.forEach(refresh);
  };
  refresh(copy);
  return copy;
}

export const samePos = (a: Pos, b: Pos) => a.pid === b.pid && a.off === b.off;
