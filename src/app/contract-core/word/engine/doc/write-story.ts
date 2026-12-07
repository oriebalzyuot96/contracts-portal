/**
 * The flow as the pieces of a Word 97-2003 text stream: the characters, the character runs and
 * paragraphs with their property modifiers, the fonts and the pictures. Cell marks are 0x07,
 * paragraph marks 0x0D, line breaks 0x0B and pictures 0x01 with a pointer into the Data stream.
 * Bookmarks, fields, note and comment references are logged by character position for the tables
 * the document writer builds from them.
 */
import {
  FlowAlign,
  type FlowBlock,
  type FlowDocument,
  type FlowParagraph,
  type FlowPicture,
  type FlowRun,
  type FlowTable,
} from '../export/flow';
import type { FlowMark } from '../export/flow';
import { ByteSink, colorRef, Sprm, SprmList } from './write-bytes';
import { pictureRecord } from './write-picture';
import { brc80Of, chpOf, dttmOf, paraOf } from './write-format';

const TWIPS_PER_PT = 20;
/** Most cells Word allows in a row. */
export const MAX_COLUMNS = 63;
const BORDER = [4, 1, 0, 0];
/** Modifiers of a paragraph longer than this go to the Data stream (sprmPHugePapx); a page of the file holds 510 bytes. */
const HUGE_PROPS = 400;
const VERT_RESTART = 3 << 5;
const VERT_CONTINUE = 1 << 5;
const FIELD_TYPES: Record<string, number> = { PAGE: 33, NUMPAGES: 26, DATE: 31, HYPERLINK: 88, TIME: 32, REF: 3, PAGEREF: 37, TOC: 13 };

export interface Span {
  start: number;
  end: number;
  props: Uint8Array;
}

/** Positions (in the whole text stream) of what the tables of the file point at. */
export class Marks {
  readonly fields: { cp: number; ch: number; flags: number }[] = [];
  readonly bookmarks = new Map<string, { name: string; start: number; end: number | null }>();
  readonly notes: { footnote: number[]; endnote: number[] } = { footnote: [], endnote: [] };
  readonly comments = new Map<number, { ref: number | null; start: number | null; end: number | null }>();
  /** Character position just after each section break of the main text. */
  readonly sectionEnds: number[] = [];
  /** Anchor characters of the text boxes, by box index. */
  readonly boxes = new Map<number, number>();
}

/** One story: its characters and the character and paragraph property runs over them. */
export class Story {
  text = '';
  readonly chp: Span[] = [];
  readonly pap: Span[] = [];
  readonly marks = new Marks();

  get length(): number {
    return this.text.length;
  }

  /** Appends characters; `props` is the grpprl of the run, when it has any. */
  add(chars: string, props: Uint8Array | null): void {
    if (props && props.length && chars) this.chp.push({ start: this.text.length, end: this.text.length + chars.length, props });
    this.text += chars;
  }

  /** Ends a paragraph with `mark`, giving it its property modifiers. */
  end(mark: string, istd: number, props: Uint8Array): void {
    const props2 = new ByteSink().u16(istd).raw(props).toBytes();
    this.pap.push({ start: this.lastEnd(), end: this.text.length + 1, props: props2 });
    this.text += mark;
  }

  private lastEnd(): number {
    return this.pap.length ? this.pap[this.pap.length - 1].end : 0;
  }
}

/** Fonts and pictures shared by all the stories of a document, and the style and list numbers the paragraphs name. */
export class Shared {
  readonly fonts: string[] = [];
  readonly data = new ByteSink();
  /** istd by style id, set once the style sheet is laid out. */
  readonly istd = new Map<string, number>();
  /** ilfo (1-based) by numId. */
  readonly ilfo = new Map<string, number>();
  /** Authors of tracked changes, in the order of the revision author table. */
  readonly authors: string[] = [];

  author(name: string): number {
    const known = this.authors.indexOf(name);
    if (known >= 0) return known;
    this.authors.push(name);
    return this.authors.length - 1;
  }

  font(name: string): number {
    const known = this.fonts.indexOf(name);
    if (known >= 0) return known;
    this.fonts.push(name);
    return this.fonts.length - 1;
  }
}

function runProps(r: FlowRun, shared: Shared): Uint8Array {
  const istd = r.charStyle ? shared.istd.get(r.charStyle) : undefined;
  return chpOf(
    {
      bold: r.bold,
      italic: r.italic,
      strike: r.strike,
      underline: r.underline,
      vertAlign: r.vertAlign,
      color: r.color,
      background: r.background,
      sizePt: r.sizePt,
      font: r.font || 'Arial',
      rtl: r.rtl,
      istd,
      rev: r.rev ? { del: r.rev.type === 'del', ibst: shared.author(r.rev.author || 'Unknown'), dttm: dttmOf(r.rev.date) } : undefined,
    },
    shared
  ).toBytes();
}

export const jcOf = (align: FlowAlign, rtl: boolean): number => {
  if (align === FlowAlign.Center) return 1;
  if (align === FlowAlign.Justify) return 3;
  const start = align === FlowAlign.Start;
  // Word's left and right mirror in a right-to-left paragraph.
  return start === rtl ? 2 : 0;
};

function paragraphProps(p: FlowParagraph, inCell: boolean, shared: Shared): SprmList {
  const s = p.spacing;
  const ilfo = p.list ? shared.ilfo.get(p.list.numId) : undefined;
  return paraOf({
    rtl: p.rtl,
    jc: jcOf(p.align, p.rtl),
    pageBreakBefore: p.pageBreakBefore,
    inTable: inCell,
    indentTw: Math.round(p.indentPt * TWIPS_PER_PT),
    outline: p.heading ? p.heading - 1 : undefined,
    ...(s ? { before: s.before, after: s.after, line: s.line, lineRule: s.lineRule, firstTw: s.firstTw, keepNext: s.keepNext, keepLines: s.keepLines } : {}),
    ...(ilfo ? { ilfo, ilvl: p.list!.level } : {}),
    tabs: p.tabs,
    borders: p.borders,
  });
}


export class StoryWriter {
  private pendingNoteMark = false;

  constructor(
    private readonly flow: FlowDocument,
    private readonly shared: Shared,
    private readonly story: Story,
    /** Bookmarks, notes and comments are only logged for the main text. */
    private readonly main = false
  ) {}

  blocks(list: FlowBlock[]): void {
    for (const b of list) {
      if (b.type === 'p') this.paragraph(b, '\r', false);
      else this.table(b);
    }
    if (!list.length) this.story.end('\r', 0, new Uint8Array(0));
  }

  /** One note's story: its own reference mark first, then its blocks. */
  noteStory(list: FlowBlock[]): void {
    this.pendingNoteMark = true;
    this.blocks(list);
    this.pendingNoteMark = false;
  }

  /** One comment's story: the annotation reference mark and the paragraphs of text. */
  commentStory(paragraphs: string[]): void {
    const spec = new SprmList().byte(Sprm.CSpecial, 1).toBytes();
    paragraphs.forEach((text, i) => {
      if (!i) this.story.add('\u0005', spec);
      if (text) this.story.add(text.replace(/[\r\n\u0007\u0001]/g, ' '), null);
      this.story.end('\r', 0, new Uint8Array(0));
    });
  }

  /** Ends a paragraph; modifiers too long for a page of the file are kept in the Data stream. */
  private end(mark: string, istd: number, props: Uint8Array): void {
    if (props.length <= HUGE_PROPS) return this.story.end(mark, istd, props);
    const at = this.shared.data.length;
    this.shared.data.u16(props.length).raw(props);
    this.story.end(mark, istd, new SprmList().dword(Sprm.PHuge, at).toBytes());
  }

  private picture(p: FlowPicture): void {
    const image = this.flow.pictures[p.id];
    if (!image) return;
    const at = pictureRecord(this.shared.data, image, p.widthPx, p.heightPx);
    if (at < 0) return;
    const props = new SprmList().dword(Sprm.CPicLocation, at).byte(Sprm.CSpecial, 1).toBytes();
    this.story.add('\u0001', props);
  }

  private mark(m: FlowMark): void {
    const story = this.story;
    const logs = story.marks;
    const spec = new SprmList().byte(Sprm.CSpecial, 1).toBytes();
    switch (m.type) {
      case 'field':
        if (m.phase === 'begin') {
          const word = /[A-Za-z]+/.exec(m.instr)?.[0]?.toUpperCase() ?? '';
          logs.fields.push({ cp: story.length, ch: 0x13, flags: FIELD_TYPES[word] ?? 0 });
          story.add('\u0013', null);
          story.add(m.instr.replace(/[\r\n\u0013-\u0015]/g, ' '), null);
        } else if (m.phase === 'separate') {
          logs.fields.push({ cp: story.length, ch: 0x14, flags: 0 });
          story.add('\u0014', null);
        } else {
          logs.fields.push({ cp: story.length, ch: 0x15, flags: 0x80 });
          story.add('\u0015', null);
        }
        return;
      case 'bookmarkStart':
        if (this.main && m.name) logs.bookmarks.set(m.id, { name: m.name, start: story.length, end: null });
        return;
      case 'bookmarkEnd': {
        const b = this.main ? logs.bookmarks.get(m.id) : undefined;
        if (b && b.end === null) b.end = story.length;
        return;
      }
      case 'note':
        if (!this.main) return;
        logs.notes[m.kind].push(story.length);
        story.add('\u0002', spec);
        return;
      case 'textBox':
        if (!this.main) return;
        logs.boxes.set(m.index, story.length);
        story.add('\u0008', spec);
        return;
      case 'commentStart':
      case 'commentEnd':
      case 'commentRef': {
        if (!this.main) return;
        const c = logs.comments.get(m.index) ?? { ref: null, start: null, end: null };
        logs.comments.set(m.index, c);
        if (m.type === 'commentStart') c.start = story.length;
        else if (m.type === 'commentEnd') c.end = story.length;
        else {
          c.ref = story.length;
          story.add('\u0005', spec);
        }
      }
    }
  }

  private paragraph(p: FlowParagraph, mark: string, inCell: boolean): void {
    const label = p.list && this.shared.ilfo.has(p.list.numId) ? null : p.label;
    const plain: FlowRun = { text: '', bold: false, italic: false, underline: false, strike: false, color: null, background: null, sizePt: 11, font: 'Arial', vertAlign: null, rtl: p.rtl };
    if (this.pendingNoteMark) {
      this.pendingNoteMark = false;
      this.story.add('\u0002', new SprmList().byte(Sprm.CSpecial, 1).toBytes());
    }
    if (label) this.story.add(`${label}\t`, runProps({ ...plain, text: label }, this.shared));
    for (const i of p.inlines) {
      if (i.kind === 'text') this.story.add(i.text.replace(/[\r\n\u0007\u0001\u0013-\u0015]/g, ' '), runProps(i, this.shared));
      else if (i.kind === 'break') this.story.add('\u000b', null);
      else if (i.kind === 'tab') this.story.add('\t', null);
      else if (i.kind === 'mark') this.mark(i.mark);
      else this.picture(i);
    }
    const istd = (p.style ? this.shared.istd.get(p.style) : undefined) ?? 0;
    const sectionBreak = !!p.sectionEnd && this.main && !inCell;
    if (sectionBreak) this.story.marks.sectionEnds.push(this.story.length + 1);
    this.end(sectionBreak ? '\f' : mark, istd, paragraphProps(p, inCell, this.shared).toBytes());
  }

  /** A cell's paragraphs, the last ending in the cell mark; tables inside are written as their paragraphs. */
  private cell(blocks: FlowBlock[]): void {
    const paragraphs: FlowParagraph[] = [];
    const take = (list: FlowBlock[]) => {
      for (const b of list) {
        if (b.type === 'p') paragraphs.push(b);
        else for (const r of b.rows) for (const c of r.cells) take(c.blocks);
      }
    };
    take(blocks);
    if (!paragraphs.length) {
      this.story.end('\u0007', 0, new SprmList().byte(Sprm.PInTable, 1).toBytes());
      return;
    }
    paragraphs.forEach((p, i) => this.paragraph(p, i === paragraphs.length - 1 ? '\u0007' : '\r', true));
  }

  private table(t: FlowTable): void {
    const g = this.flow.page;
    const width = Math.max(1000, g.width - g.left - g.right);
    const columns = Math.min(MAX_COLUMNS, Math.max(1, ...t.rows.map(r => r.cells.reduce((n, c) => n + c.span, 0))));
    const unit = Math.floor(width / columns);
    for (const row of t.rows) {
      for (const c of row.cells) this.cell(c.blocks);
      const spans = row.cells.slice(0, MAX_COLUMNS);
      const sized = spans.length > 0 && spans.every(c => c.width);
      const centers = [0];
      for (const c of spans) centers.push(centers[centers.length - 1] + (sized ? c.width! : unit * c.span));
      const def = new ByteSink().u8(spans.length);
      for (const x of centers) def.u16(x);
      for (const c of spans) {
        def.u16(c.vMerge === 'restart' ? VERT_RESTART : c.vMerge === 'continue' ? VERT_CONTINUE : 0).u16(0);
        for (const side of ['top', 'left', 'bottom', 'right'] as const) def.raw(c.borders ? brc80Of(c.borders[side]) : BORDER);
      }
      const props = new SprmList().byte(Sprm.PInTable, 1).byte(Sprm.PTtp, 1);
      if (t.rtl) props.word(Sprm.TBiDi90, 1).word(Sprm.TBiDi, 1);
      if (row.header) props.byte(Sprm.THeader, 1);
      props.table(Sprm.TDefTable, def.toBytes());
      this.end('\u0007', 0, props.toBytes());
    }
  }
}

export { colorRef };
