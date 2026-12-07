/**
 * The document as a flow of resolved paragraphs, tables and pictures: styles, list numbers and
 * directions worked out once, so each export format (HTML, EPUB, ODT, text) only has to write
 * it out. Page layout is not part of the flow; reflowable formats lay the text out themselves.
 */
import type { DocxDocument } from '../document';
import { type AnchorInline, Block, Paragraph, Table } from '../model';
import { drawDeferred, isDeferred } from '../render/deferred';
import { type PageGeometry, readPageGeometry } from '../page-setup';
import type { ParaAttrs, RunAttrs } from '../styles.types';
import { attr, child, childrenNamed, R_NS } from '../xml';
import { PICTURE_EXT as EXT } from './export.constants';
import type { FlowBehindText } from './export.types';
import { CommentMarks, flowComments } from './flow-comments';
import { cellBorders, RichFlow } from './flow-rich';

const TWIPS_PER_PT = 20;

export interface FlowRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  /** #RRGGBB, or null for the text colour. */
  color: string | null;
  background: string | null;
  sizePt: number;
  font: string;
  vertAlign: 'superscript' | 'subscript' | null;
  rtl: boolean;
  /** Id of the character style, when the run has one (rich flows only). */
  charStyle?: string | null;
  /** A tracked insertion or deletion the run is in (rich flows only). */
  rev?: { type: 'ins' | 'del'; author: string; date: string };
}

export interface FlowPicture {
  kind: 'picture';
  /** Index into FlowDocument.pictures. */
  id: number;
  widthPx: number;
  heightPx: number;
  alt: string;
  behind?: FlowBehindText;
}

/** Zero-length things in the text that only the Word 97-2003 writer carries (rich flows only). */
export type FlowMark =
  | { type: 'bookmarkStart'; name: string; id: string }
  | { type: 'bookmarkEnd'; id: string }
  | { type: 'field'; phase: 'begin' | 'separate' | 'end'; instr: string }
  | { type: 'note'; kind: 'footnote' | 'endnote'; index: number }
  | { type: 'commentStart' | 'commentEnd' | 'commentRef'; index: number }
  | { type: 'textBox'; index: number };

export type FlowInline = ({ kind: 'text' } & FlowRun) | { kind: 'break' } | { kind: 'tab' } | FlowPicture | { kind: 'mark'; mark: FlowMark };

/** A paragraph or character style in use, with its own properties (rich flows only). */
export interface FlowStyle {
  id: string;
  name: string;
  kind: 'paragraph' | 'character';
  basedOn: string | null;
  next: string | null;
  para: ParaAttrs | null;
  run: RunAttrs | null;
}

export interface FlowBorder {
  style: string;
  /** Eighths of a point. */
  size: number;
  /** RRGGBB, #RRGGBB or auto. */
  color: string;
}

export type FlowBorders = Partial<Record<'top' | 'left' | 'bottom' | 'right', FlowBorder | null>>;

/** A section: its page setup and how it starts (w:type), the last one being the document's final section. */
export interface FlowSection {
  geometry: PageGeometry;
  type: string;
}

export interface FlowListLevel {
  start: number;
  numFmt: string;
  /** The level text with %1 to %9 for the level numbers. */
  text: string;
  suff: string;
  jc: string;
  leftTw: number;
  firstTw: number;
  font: string | null;
}

/** A list in use: its nine levels, by the numId the paragraphs name. */
export interface FlowList {
  numId: string;
  levels: FlowListLevel[];
}

export interface FlowNote {
  blocks: FlowBlock[];
}

/** A floating text box: its place and size in twips, how it wraps, and its text (rich flows only). */
export interface FlowTextBox {
  left: number;
  top: number;
  width: number;
  height: number;
  /** 0 margin, 1 page, 2 column. */
  bx: number;
  /** 0 margin, 1 page, 2 paragraph. */
  by: number;
  /** 0 around, 1 top and bottom, 2 square, 3 none. */
  wrap: number;
  behind: boolean;
  fill: string | null;
  line: string | null;
  /** Line width in pixels. */
  lineWidth: number;
  blocks: FlowBlock[];
}

export interface FlowComment {
  author: string;
  initials: string;
  date: string;
  paragraphs: string[];
}

export enum FlowAlign {
  Start = 'start',
  End = 'end',
  Center = 'center',
  Justify = 'justify',
}

export interface FlowParagraph {
  type: 'p';
  /** 1–6 for headings (outline level + 1), 0 for body text. */
  heading: number;
  align: FlowAlign;
  rtl: boolean;
  /** The list label as the page shows it ("1.", "•", "(a)"), or null outside lists. */
  label: string | null;
  indentPt: number;
  pageBreakBefore: boolean;
  inlines: FlowInline[];
  /** Paragraph style id; null for the default style (rich flows only). */
  style?: string | null;
  /** Spacing and first-line indent in twips; a negative first line is a hanging indent (rich flows only). */
  spacing?: { before: number; after: number; line: number; lineRule: string; firstTw: number; keepNext: boolean; keepLines: boolean };
  /** The list the paragraph is in, when the flow carries its definition (rich flows only). */
  list?: { numId: string; level: number } | null;
  tabs?: { pos: number; val: string; leader: string }[];
  borders?: Partial<Record<'top' | 'left' | 'bottom' | 'right' | 'between', FlowBorder>>;
  /** The paragraph ends a section (rich flows only). */
  sectionEnd?: boolean;
}

export interface FlowTable {
  type: 'table';
  rtl: boolean;
  rows: { header: boolean; cells: { span: number; blocks: FlowBlock[]; /** Width in twips from the table grid. */ width?: number; vMerge?: 'restart' | 'continue'; borders?: FlowBorders }[] }[];
}

export type FlowBlock = FlowParagraph | FlowTable;

export interface FlowImage {
  bytes: Uint8Array;
  type: string;
  ext: string;
}

export interface FlowDocument {
  title: string;
  lang: string;
  rtl: boolean;
  blocks: FlowBlock[];
  pictures: (FlowImage | null)[];
  /** Page size and margins of the last section, in twips. */
  page: PageGeometry;
  /** The default header and footer of the last section. */
  header: FlowBlock[];
  footer: FlowBlock[];
  styles?: FlowStyle[];
  lists?: FlowList[];
  footnotes?: FlowNote[];
  endnotes?: FlowNote[];
  comments?: FlowComment[];
  sections?: FlowSection[];
  textBoxes?: FlowTextBox[];
}

/** Word's jc values, with left/right read against the paragraph's direction. */
export function alignOf(jc: string | undefined, rtl: boolean): FlowAlign {
  switch (jc) {
    case 'center':
      return FlowAlign.Center;
    case 'both':
    case 'distribute':
      return FlowAlign.Justify;
    case 'right':
      return rtl ? FlowAlign.Start : FlowAlign.End;
    case 'end':
      return FlowAlign.End;
    case 'left':
      return rtl ? FlowAlign.End : FlowAlign.Start;
    default:
      return FlowAlign.Start;
  }
}

const hex = (c: string | null | undefined): string | null =>
  !c || c === 'auto' ? null : /^[0-9a-f]{6}$/i.test(c) ? `#${c.toUpperCase()}` : c.startsWith('#') ? c : null;

class FlowBuilder {
  private readonly rich: RichFlow | null;
  private readonly commentMarks: CommentMarks | null;
  private readonly sections: FlowSection[] = [];
  private readonly textBoxes: FlowTextBox[] = [];
  private readonly labels;
  private readonly pictures: (() => Promise<FlowImage | null>)[] = [];
  private readonly pictureIds = new Map<string, number>();

  constructor(
    private readonly doc: DocxDocument,
    private readonly withPictures: boolean,
    rich = false,
    comments = false
  ) {
    this.rich = rich ? new RichFlow(doc) : null;
    this.commentMarks = comments && !rich ? new CommentMarks(doc) : null;
    this.labels = doc.numbering.computeLabels(doc.body, doc.styles);
  }

  async build(): Promise<FlowDocument> {
    const blocks = this.blocks(this.doc.body, null);
    const header = this.story('headerReference');
    const footer = this.story('footerReference');
    const first = blocks.find((b): b is FlowParagraph => b.type === 'p' && b.inlines.length > 0);
    return {
      title: this.doc.title.trim(),
      lang: first?.rtl ? 'ar' : 'en',
      rtl: !!first?.rtl,
      blocks,
      pictures: await readAll(this.pictures, PICTURES_IN_FLIGHT),
      page: readPageGeometry(this.doc.finalSectPr),
      header,
      footer,
      ...(this.commentMarks ? { comments: flowComments(this.doc) } : {}),
      ...this.extras(),
    };
  }

  /** Notes, comments, styles and lists of a rich flow; notes are built before the styles and lists they use are listed. */
  private extras(): Partial<FlowDocument> {
    const rich = this.rich;
    if (!rich) return {};
    const notes = (kind: 'footnote' | 'endnote') => {
      const out: FlowNote[] = [];
      for (let i = 0; i < rich.notes[kind].length; i++)
        out.push({ blocks: this.blocks(this.doc.notes.get(rich.notes[kind][i])?.blocks ?? [], null) });
      return out;
    };
    const [footnotes, endnotes] = [notes('footnote'), notes('endnote')];
    const last = this.doc.finalSectPr;
    const sections = [...this.sections, { geometry: readPageGeometry(last), type: attr(child(last, 'type'), 'val') ?? 'nextPage' }];
    return { footnotes, endnotes, comments: flowComments(this.doc), styles: rich.styles(), lists: rich.lists(), sections, textBoxes: this.textBoxes };
  }

  /** The default header or footer of the last section, as flow blocks. */
  private story(tag: 'headerReference' | 'footerReference'): FlowBlock[] {
    const refs = childrenNamed(this.doc.finalSectPr ?? undefined, tag);
    const ref = refs.find(r => attr(r, 'type') === 'default') ?? refs[0];
    const id = ref?.getAttributeNS(R_NS, 'id');
    const part = id ? this.doc.headers.get(id) : undefined;
    return part ? this.blocks(part.blocks, null) : [];
  }

  private blocks(list: Block[], tableStyle: string | null): FlowBlock[] {
    const out: FlowBlock[] = [];
    for (const b of list) {
      if (b.type === 'p') out.push(this.paragraph(b, tableStyle));
      else if (b.type === 'tbl') out.push(this.table(b));
    }
    return out;
  }

  private table(t: Table): FlowTable {
    const style = attr(child(t.tblPr, 'tblStyle'), 'val');
    const grid = childrenNamed(t.tblGrid ?? undefined, 'gridCol').map(g => Number(attr(g, 'w')) || 0);
    return {
      type: 'table',
      rtl: !!child(t.tblPr, 'bidiVisual'),
      rows: t.rows.map((r, ri) => {
        let at = 0;
        const cells: FlowTable['rows'][number]['cells'] = [];
        for (const c of r.cells) {
          const span = Math.max(1, Number(attr(child(c.tcPr, 'gridSpan'), 'val')) || 1);
          const start = at;
          at += span;
          const merge = child(c.tcPr, 'vMerge');
          const continued = !!merge && attr(merge, 'val') !== 'restart';
          if (continued && !this.rich) continue;
          const width = grid.slice(start, start + span).reduce((n, w) => n + w, 0) || Number(attr(child(c.tcPr, 'tcW'), 'w')) || 0;
          const edge = { top: ri === 0, bottom: ri === t.rows.length - 1, left: start === 0, right: start + span >= (grid.length || at) };
          cells.push({
            span,
            blocks: continued ? [] : this.blocks(c.blocks, style),
            ...(this.rich ? { ...(width ? { width } : {}), ...(merge ? { vMerge: continued ? ('continue' as const) : ('restart' as const) } : {}), borders: cellBorders(t.tblPr, c.tcPr, edge) } : {}),
          });
        }
        return { header: !!child(r.trPr, 'tblHeader'), cells };
      }),
    };
  }

  private paragraph(p: Paragraph, tableStyle: string | null): FlowParagraph {
    const styles = this.doc.styles;
    const a = styles.para(p.pPr, tableStyle);
    const rtl = !!a.bidi;
    const label = this.labels.get(p);
    const inlines: FlowInline[] = [];
    for (const inl of p.inlines) {
      this.rich?.before(inl, inlines);
      const comment = this.commentMarks?.mark(inl);
      if (comment) inlines.push({ kind: 'mark', mark: comment });
      if (inl.kind === 'text') {
        if (child(inl.rPr, 'vanish') && attr(child(inl.rPr, 'vanish'), 'val') !== '0') continue;
        const s = styles.run(inl.rPr, p.pPr, tableStyle);
        inlines.push({
          kind: 'text',
          text: s.caps ? inl.text.toUpperCase() : inl.text,
          bold: s.rtl || s.cs ? s.boldCs : s.bold,
          italic: s.rtl || s.cs ? s.italicCs : s.italic,
          underline: !!s.underline && s.underline !== 'none',
          strike: s.strike || s.dstrike,
          color: hex(s.color),
          background: hex(s.background),
          sizePt: s.rtl || s.cs ? s.sizeCs : s.size,
          font: s.rtl || s.cs ? s.fontCs : s.font,
          vertAlign: s.vertAlign === 'superscript' || s.vertAlign === 'subscript' ? s.vertAlign : null,
          rtl: s.rtl,
          ...(this.rich ? { charStyle: this.rich.characterStyle(inl.rPr), rev: this.rich.revision(inl.wrap) } : {}),
        });
      } else if (inl.kind === 'break') inlines.push({ kind: 'break' });
      else if (inl.kind === 'tab') inlines.push({ kind: 'tab' });
      else if (inl.kind === 'sym') {
        const ref = this.rich?.noteRef(inl.run);
        if (ref) inlines.push({ kind: 'mark', mark: ref.mark });
        else if (!(this.rich && child(inl.run, 'commentReference'))) inlines.push({ ...this.plain(inl.display, p, tableStyle), kind: 'text' });
      }
      else if (this.rich && inl.kind === 'anchor' && inl.shape?.blocks) inlines.push({ kind: 'mark', mark: this.textBox(inl, inl.shape.blocks) });
      else if ((inl.kind === 'image' || inl.kind === 'anchor') && inl.src && !inl.group)
        inlines.push({
          kind: 'picture',
          id: this.picture(inl.src, inl.widthPx, inl.heightPx),
          widthPx: inl.widthPx,
          heightPx: inl.heightPx,
          alt: inl.alt ?? '',
          ...(inl.kind === 'anchor' && inl.behind ? { behind: { h: inl.h, v: inl.v, washout: !!inl.washout } } : {}),
        });
    }
    this.rich?.after(inlines);
    return {
      type: 'p',
      heading: a.outlineLvl !== undefined && a.outlineLvl < 6 ? a.outlineLvl + 1 : 0,
      align: alignOf(a.jc, rtl),
      rtl,
      label: label?.text || null,
      indentPt: Math.max(0, (rtl ? (a.right ?? 0) : (a.left ?? 0)) / TWIPS_PER_PT),
      pageBreakBefore: !!a.pageBreakBefore,
      inlines,
      ...(this.rich ? this.richFields(p, a, !!label) : {}),
    };
  }

  private richFields(p: Paragraph, a: ParaAttrs, listed: boolean): Partial<FlowParagraph> {
    const rich = this.rich!;
    return {
      style: rich.paragraphStyle(p.pPr),
      spacing: {
        before: a.before ?? 0,
        after: a.after ?? 0,
        line: a.line ?? 240,
        lineRule: a.lineRule ?? 'auto',
        firstTw: a.hanging ? -a.hanging : (a.firstLine ?? 0),
        keepNext: !!a.keepNext,
        keepLines: !!a.keepLines,
      },
      list: listed && rich.list(a.numId) ? { numId: a.numId!, level: a.ilvl ?? 0 } : null,
      tabs: (a.tabs ?? []).filter(t => t.val !== 'clear'),
      borders: a.borders ? (Object.fromEntries(Object.entries(a.borders).filter(([, b]) => b)) as FlowParagraph['borders']) : undefined,
      ...this.sectionOf(p),
    };
  }

  private textBox(inl: AnchorInline, blocks: Block[]): FlowMark {
    const px = 15;
    const axis = (a: { from: string; offsetPx: number | null }, kinds: Record<string, number>) => ({ at: kinds[a.from] ?? kinds['default'], offset: Math.round((a.offsetPx ?? 0) * px) });
    const h = axis(inl.h, { margin: 0, page: 1, column: 2, default: 2 });
    const v = axis(inl.v, { margin: 0, page: 1, paragraph: 2, default: 2 });
    const shape = inl.shape!;
    this.textBoxes.push({
      left: h.offset,
      top: v.offset,
      width: Math.round(inl.widthPx * px),
      height: Math.round(inl.heightPx * px),
      bx: h.at,
      by: v.at,
      wrap: inl.wrapping === 'none' ? 3 : inl.wrapping === 'topBottom' ? 1 : 2,
      behind: inl.behind,
      fill: hex(shape.fill),
      line: hex(shape.stroke),
      lineWidth: Number(shape.strokeWidth) || 1,
      blocks: this.blocks(blocks, null),
    });
    return { type: 'textBox', index: this.textBoxes.length - 1 };
  }

  private sectionOf(p: Paragraph): Partial<FlowParagraph> {
    const sect = child(p.pPr, 'sectPr');
    if (!sect) return {};
    this.sections.push({ geometry: readPageGeometry(sect), type: attr(child(sect, 'type'), 'val') ?? 'nextPage' });
    return { sectionEnd: true };
  }

  private plain(text: string, p: Paragraph, tableStyle: string | null): FlowRun {
    const s = this.doc.styles.run(null, p.pPr, tableStyle);
    return { text, bold: s.bold, italic: s.italic, underline: false, strike: false, color: null, background: null, sizePt: s.size, font: s.font, vertAlign: null, rtl: s.rtl };
  }

  /** The picture's bytes, read once per source; charts and EMF pictures are drawn at their size. */
  private picture(src: string, w: number, h: number): number {
    const known = this.pictureIds.get(src);
    if (known !== undefined) return known;
    const id = this.pictures.length;
    this.pictureIds.set(src, id);
    this.pictures.push(this.withPictures ? () => readPicture(src, w, h) : () => Promise.resolve(null));
    return id;
  }
}

const PICTURES_IN_FLIGHT = 4;

/** Runs the jobs with at most `limit` in flight; results keep the order of the jobs. */
async function readAll<T>(jobs: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const out = new Array<T>(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await jobs[i]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
  return out;
}

async function readPicture(src: string, w: number, h: number): Promise<FlowImage | null> {
  try {
    const blob = isDeferred(src) ? await drawDeferred(src, w, h) : await (await fetch(src)).blob();
    if (!blob) return null;
    const type = blob.type || 'image/png';
    const ext = EXT[type];
    return ext ? { bytes: new Uint8Array(await blob.arrayBuffer()), type, ext } : null;
  } catch {
    return null;
  }
}

/** `pictures: false` keeps the picture positions but reads no bytes, for formats that drop them. */
export function documentFlow(doc: DocxDocument, options: { pictures?: boolean; rich?: boolean; comments?: boolean } = {}): Promise<FlowDocument> {
  return new FlowBuilder(doc, options.pictures ?? true, options.rich ?? false, options.comments ?? false).build();
}

/** The flow split before every top-level Heading 1, for formats that read better in chapters. */
export function chapters(flow: FlowDocument): { title: string; blocks: FlowBlock[] }[] {
  const out: { title: string; blocks: FlowBlock[] }[] = [];
  for (const b of flow.blocks) {
    if ((b.type === 'p' && b.heading === 1) || !out.length) out.push({ title: b.type === 'p' && b.heading === 1 ? flowText(b) : flow.title, blocks: [] });
    out[out.length - 1].blocks.push(b);
  }
  return out.length ? out : [{ title: flow.title, blocks: [] }];
}

/** A paragraph's text, with its list label. */
export function flowText(p: FlowParagraph): string {
  const body = p.inlines.map(i => (i.kind === 'text' ? i.text : i.kind === 'tab' ? '\t' : i.kind === 'break' ? '\n' : '')).join('');
  return (p.label ? `${p.label} ` : '') + body;
}
