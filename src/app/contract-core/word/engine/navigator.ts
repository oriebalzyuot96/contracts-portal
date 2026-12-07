import type { DocxDocument } from './document';
import { Block, Inline, paragraphList, paragraphText, ShapeInfo, Table, walkParagraphs } from './model';
import { attr, child, R_NS } from './xml';

/** What the Navigator can list besides the headings. */
export enum NavKind {
  Headings = 'headings',
  Tables = 'tables',
  Pictures = 'pictures',
  Shapes = 'shapes',
  Bookmarks = 'bookmarks',
  Comments = 'comments',
  Notes = 'notes',
  Links = 'links',
  Fields = 'fields',
  Sections = 'sections',
}

/** One entry of the Navigator: the paragraph to go to, a text to show and its number in the list. */
export interface NavItem {
  pid: number;
  text: string;
  n: number;
}

const SHORT = 60;
const short = (text: string) => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > SHORT ? t.slice(0, SHORT) + '…' : t;
};

function tables(blocks: Block[], out: Table[] = []): Table[] {
  for (const b of blocks) {
    if (b.type !== 'tbl') continue;
    out.push(b);
    for (const row of b.rows) for (const cell of row.cells) tables(cell.blocks, out);
  }
  return out;
}

/** Feeds one inline to the field tracker: complex fields (begin, code, separate, result, end) and w:fldSimple, adding an entry per field. */
function fieldEntry(
  i: Inline,
  open: { code: string; result: string; shown: boolean }[],
  add: (text: string) => void
): void {
  if (i.kind === 'hidden') {
    const type = attr(child(i.el, 'fldChar'), 'fldCharType');
    const top = open[open.length - 1];
    if (type === 'begin') open.push({ code: '', result: '', shown: false });
    else if (type === 'separate' && top) top.shown = true;
    else if (type === 'end' && top) {
      open.pop();
      const code = top.code.trim();
      if (code) add(short(top.result.trim() ? `${code} → ${top.result.trim()}` : code));
    } else if (top && !top.shown) top.code += child(i.el, 'instrText')?.textContent ?? '';
  } else if (i.kind === 'text') {
    const top = open[open.length - 1];
    if (top?.shown) top.result += i.text;
    else if (!top && i.wrap?.el.localName === 'fldSimple') {
      const code = (attr(i.wrap.el, 'instr') ?? '').trim();
      if (code) add(short(`${code} → ${i.text}`));
    }
  }
}

const textOf = (blocks: Block[]) => [...walkParagraphs(blocks)].map(paragraphText).join(' ');
const shapeText = (shape: ShapeInfo | null) => (shape?.blocks ? textOf(shape.blocks) : '');

/**
 * The entries of one kind in the body, in document order: tables with their first cell, pictures
 * and shapes with their alternative text, bookmarks (not Word's hidden ones), comments with their
 * author, footnote and endnote references with the note's start, and links with their address.
 */
export function navigatorItems(doc: DocxDocument, kind: NavKind): NavItem[] {
  const out: NavItem[] = [];
  const add = (pid: number, text: string) => out.push({ pid, text: short(text), n: out.length + 1 });
  if (kind === NavKind.Tables) {
    for (const t of tables(doc.body)) {
      const first = paragraphList([t])[0];
      if (first) add(first.id, paragraphText(first));
    }
    return out;
  }
  for (const p of walkParagraphs(doc.body)) {
    let linkEl: Element | null = null;
    let linkText = '';
    let linkTarget: string | null = null;
    if (kind === NavKind.Sections && child(p.pPr, 'sectPr')) add(p.id, short(paragraphText(p)));
    const open: { code: string; result: string; shown: boolean }[] = [];
    const linkLabel = () => short(linkTarget ? linkText + ' → ' + linkTarget : linkText);
    for (const i of p.inlines) {
      const object = i.kind === 'image' || i.kind === 'anchor' ? i : null;
      if (kind === NavKind.Fields) fieldEntry(i, open, (text) => add(p.id, text));
      if (kind === NavKind.Pictures && object && !object.shape && !object.group) add(p.id, object.alt ?? '');
      else if (kind === NavKind.Shapes && object && (object.shape || object.group))
        add(p.id, shapeText(object.shape) || (object.alt ?? ''));
      else if (kind === NavKind.Bookmarks && i.kind === 'hidden' && i.el.localName === 'bookmarkStart') {
        const name = attr(i.el, 'name') ?? '';
        if (name && !name.startsWith('_')) add(p.id, name);
      } else if (kind === NavKind.Comments && i.kind === 'hidden' && i.el.localName === 'commentRangeStart') {
        const c = doc.comments.find(x => x.id === attr(i.el, 'id'));
        if (c && !c.parent) add(p.id, `${c.author}: ${c.text}`);
      } else if (kind === NavKind.Notes && i.kind === 'sym') {
        const ref = ['footnoteReference', 'endnoteReference'].find(n => i.run.getElementsByTagNameNS('*', n).length);
        if (ref) {
          const id = attr(i.run.getElementsByTagNameNS('*', ref)[0], 'id') ?? '';
          const note = doc.notes.get(`${ref === 'footnoteReference' ? 'fn' : 'en'}:${id}`);
          add(p.id, note ? textOf(note.blocks) : '');
        }
      } else if (kind === NavKind.Links && i.kind === 'text' && i.wrap?.el.localName === 'hyperlink') {
        if (i.wrap.el === linkEl) {
          linkText += i.text;
          out[out.length - 1].text = linkLabel();
        } else {
          linkEl = i.wrap.el;
          const id = linkEl.getAttributeNS(R_NS, 'id');
          linkTarget = id ? doc.linkTarget(id) : null;
          linkText = i.text;
          add(p.id, linkLabel());
        }
      }
    }
  }
  return out;
}
