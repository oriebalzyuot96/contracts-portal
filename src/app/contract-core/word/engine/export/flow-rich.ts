/**
 * What the Word 97-2003 writer needs beyond the plain flow: the styles in use, list definitions, notes
 * and comments, and marks in the text (bookmarks, fields, hyperlinks as fields, note and comment
 * references). Built only when the flow is asked for with `rich`, so the other formats read the same flow as before.
 */
import type { DocxDocument } from '../document';
import { NoteKind } from '../document.types.enum';
import type { Inline, Wrap } from '../model';
import { isDeleted, revisionWrap } from '../revisions';
import { readParaAttrs, readRunAttrs } from '../style-attrs';
import { attr, child, R_NS } from '../xml';
import type { FlowBorder, FlowBorders, FlowRun, FlowInline, FlowList, FlowMark, FlowStyle } from './flow';

const LEVELS = 9;

const fldChar = (el: Element) => (el.localName === 'fldChar' ? el : child(el, 'fldChar'));
const commentRef = (el: Element) => (el.localName === 'commentReference' ? el : child(el, 'commentReference'));
const instrText = (el: Element) => (el.localName === 'instrText' ? el : child(el, 'instrText'));
const commentId = (el: Element, tag: string) => (el.localName === tag ? attr(el, 'id') : attr(child(el, tag), 'id'));

type FieldMark = Extract<FlowMark, { type: 'field' }>;

interface OpenField {
  mark: FieldMark;
  inCode: boolean;
}

export class RichFlow {
  readonly styleIds = new Set<string>();
  readonly listIds = new Set<string>();
  readonly notes = { footnote: [] as string[], endnote: [] as string[] };
  private readonly fields: OpenField[] = [];
  private wrap: Element | null = null;
  private readonly commentIndex = new Map<string, number>();

  constructor(private readonly doc: DocxDocument) {
    doc.comments.forEach((c, i) => this.commentIndex.set(c.id, i));
  }

  paragraphStyle(pPr: Element | null): string | null {
    const id = this.doc.styles.paragraphStyleId(pPr);
    if (!id || this.doc.styles.styles.get(id)?.isDefault) return null;
    this.styleIds.add(id);
    return id;
  }

  characterStyle(rPr: Element | null): string | null {
    const id = attr(child(rPr, 'rStyle'), 'val');
    if (!id || !this.doc.styles.styles.get(id)) return null;
    this.styleIds.add(id);
    return id;
  }

  list(numId: string | undefined): boolean {
    if (!numId || numId === '0' || !this.doc.numbering.abstractOf(numId)) return false;
    this.listIds.add(numId);
    return true;
  }

  /** The used styles and the ones they are based on, own properties only, bases first. */
  styles(): FlowStyle[] {
    const out: FlowStyle[] = [];
    const seen = new Set<string>();
    const sheet = this.doc.styles.styles;
    const add = (id: string | null) => {
      const def = id ? sheet.get(id) : undefined;
      if (!def || seen.has(def.id) || def.isDefault) return;
      if (def.type !== 'paragraph' && def.type !== 'character') return;
      seen.add(def.id);
      add(def.basedOn);
      out.push({
        id: def.id,
        name: def.name,
        kind: def.type,
        basedOn: def.basedOn && !sheet.get(def.basedOn)?.isDefault ? def.basedOn : null,
        next: def.next && def.next !== def.id ? def.next : null,
        para: def.type === 'paragraph' && def.pPr ? readParaAttrs(def.pPr) : null,
        run: def.rPr ? readRunAttrs(def.rPr) : null,
      });
    };
    for (const id of [...this.styleIds]) add(id);
    return out;
  }

  lists(): FlowList[] {
    return [...this.listIds].map(numId => ({
      numId,
      levels: Array.from({ length: LEVELS }, (_, i) => {
        const l = this.doc.numbering.level(numId, i);
        const run = l?.rPr ? readRunAttrs(l.rPr) : null;
        return {
          start: l?.start ?? 1,
          numFmt: l?.numFmt ?? 'decimal',
          text: l?.lvlText ?? `%${i + 1}.`,
          suff: l?.suff ?? 'tab',
          jc: l?.jc ?? 'left',
          leftTw: l?.pPr.left ?? 720 * (i + 1),
          firstTw: l?.pPr.hanging ? -l.pPr.hanging : (l?.pPr.firstLine ?? 0),
          font: run?.ascii ?? null,
        };
      }),
    }));
  }

  /** The tracked change a run is in, when it is in one. */
  revision(wrap: Wrap | null): FlowRun['rev'] {
    const w = revisionWrap(wrap);
    if (!w) return undefined;
    return { type: isDeleted(wrap) ? 'del' : 'ins', author: attr(w.el, 'author') ?? '', date: attr(w.el, 'date') ?? '' };
  }

  /** A note reference run: the mark, and the key of the note to build its blocks from. */
  noteRef(run: Element): { mark: FlowMark; key: string } | null {
    for (const kind of [NoteKind.Footnote, NoteKind.Endnote]) {
      const id = attr(child(run, `${kind}Reference`), 'id');
      if (id === null) continue;
      const list = this.notes[kind];
      const key = `${kind === NoteKind.Footnote ? 'fn' : 'en'}:${id}`;
      list.push(key);
      return { mark: { type: 'note', kind, index: list.length - 1 }, key };
    }
    return null;
  }

  /** Marks that go before an inline: bookmark, comment, field characters, and the start or end of a hyperlink or simple field. */
  before(inl: Inline, out: FlowInline[]): void {
    const mark = (m: FlowMark) => out.push({ kind: 'mark', mark: m });
    if (inl.kind === 'hidden') {
      this.hidden(inl.el, mark);
      return;
    }
    if (inl.kind === 'sym' && child(inl.run, 'commentReference')) {
      const index = this.commentIndex.get(attr(child(inl.run, 'commentReference'), 'id') ?? '');
      if (index !== undefined) mark({ type: 'commentRef', index });
      return;
    }
    if (inl.kind !== 'text' && inl.kind !== 'sym' && inl.kind !== 'tab') return;
    const link = this.linkOf(inl);
    if (link === this.wrap) return;
    this.closeLink(out);
    if (link) this.openLink(link, out);
  }

  /** The end of a paragraph closes a hyperlink or simple field still open. */
  after(out: FlowInline[]): void {
    this.closeLink(out);
  }

  private hidden(el: Element, mark: (m: FlowMark) => void): void {
    const f = fldChar(el);
    const type = f ? attr(f, 'fldCharType') : null;
    const top = this.fields[this.fields.length - 1];
    if (type === 'begin') {
      const m: FieldMark = { type: 'field', phase: 'begin', instr: '' };
      this.fields.push({ mark: m, inCode: true });
      mark(m);
    } else if (type === 'separate' && top) {
      top.inCode = false;
      mark({ type: 'field', phase: 'separate', instr: '' });
    } else if (type === 'end' && top) {
      this.fields.pop();
      mark({ type: 'field', phase: 'end', instr: '' });
    } else if (instrText(el)) {
      if (top?.inCode) top.mark.instr += instrText(el)!.textContent ?? '';
    } else if (el.localName === 'bookmarkStart') mark({ type: 'bookmarkStart', name: attr(el, 'name') ?? '', id: attr(el, 'id') ?? '' });
    else if (el.localName === 'bookmarkEnd') mark({ type: 'bookmarkEnd', id: attr(el, 'id') ?? '' });
    else if (commentRef(el)) {
      const index = this.commentIndex.get(attr(commentRef(el), 'id') ?? '');
      if (index !== undefined) mark({ type: 'commentRef', index });
    } else {
      for (const [tag, kind] of [['commentRangeStart', 'commentStart'], ['commentRangeEnd', 'commentEnd']] as const) {
        const index = this.commentIndex.get(commentId(el, tag) ?? '');
        if (index !== undefined) mark({ type: kind, index });
      }
    }
  }

  private linkOf(inl: Inline): Element | null {
    for (let w = inl.wrap; w; w = w.parent)
      if (w.el.localName === 'hyperlink' || w.el.localName === 'fldSimple') return w.el;
    return null;
  }

  private target(el: Element): string {
    if (el.localName === 'fldSimple') return (attr(el, 'instr') ?? '').trim();
    const id = el.getAttributeNS(R_NS, 'id');
    const url = id ? this.doc.linkTarget(id) : null;
    const anchor = attr(el, 'anchor');
    return url ? `HYPERLINK "${url}"` : anchor ? `HYPERLINK \\l "${anchor}"` : '';
  }

  private openLink(el: Element, out: FlowInline[]): void {
    this.wrap = el;
    const instr = this.target(el);
    if (!instr) return;
    out.push({ kind: 'mark', mark: { type: 'field', phase: 'begin', instr: ` ${instr} ` } });
    out.push({ kind: 'mark', mark: { type: 'field', phase: 'separate', instr: '' } });
  }

  private closeLink(out: FlowInline[]): void {
    const el = this.wrap;
    if (!el) return;
    this.wrap = null;
    if (this.target(el)) out.push({ kind: 'mark', mark: { type: 'field', phase: 'end', instr: '' } });
  }
}

const SIDE_TAGS: Record<string, string[]> = { top: ['top'], left: ['left', 'start'], bottom: ['bottom'], right: ['right', 'end'], insideH: ['insideH'], insideV: ['insideV'] };
const sideEl = (parent: Element | null, name: string): Element | null => {
  for (const tag of SIDE_TAGS[name]) {
    const el = child(parent, tag);
    if (el) return el;
  }
  return null;
};

/** One w:top-like border element as a flow border; a nil or none border is a border of style 'nil'. */
export function borderOf(el: Element | null): FlowBorder | null {
  if (!el) return null;
  const style = attr(el, 'val') ?? 'single';
  if (style === 'nil' || style === 'none') return { style: 'nil', size: 0, color: 'auto' };
  return { style, size: Number(attr(el, 'sz')) || 4, color: attr(el, 'color') ?? 'auto' };
}

/**
 * The borders a cell is drawn with from its own tcBorders and the table's tblBorders (not from table styles);
 * undefined when neither says anything, so the writer keeps its default grid.
 */
export function cellBorders(
  tblPr: Element | null,
  tcPr: Element | null,
  edge: { top: boolean; bottom: boolean; left: boolean; right: boolean }
): FlowBorders | undefined {
  const own = child(tcPr, 'tcBorders');
  const table = child(tblPr, 'tblBorders');
  if (!own && !table) return undefined;
  const pick = (side: 'top' | 'left' | 'bottom' | 'right'): FlowBorder | null => {
    const direct = borderOf(sideEl(own, side));
    if (direct) return direct;
    const inner = side === 'top' || side === 'bottom' ? 'insideH' : 'insideV';
    return borderOf(sideEl(table, edge[side] ? side : inner));
  };
  return { top: pick('top'), left: pick('left'), bottom: pick('bottom'), right: pick('right') };
}
