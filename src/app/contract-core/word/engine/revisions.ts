import {
  Block,
  Inline,
  inlineLength,
  Paragraph,
  paragraphText,
  Table,
  walkParagraphs,
  Wrap,
} from './model';
import { attr, child, childrenNamed, kids, make, withProp } from './xml';
import { RevisionType } from './revisions.enum';
import { wordDate } from './word-date';

export { RevisionType };

export interface Revision {
  key: string;
  type: RevisionType;
  author: string;
  date: string;
  text: string;
  para: Paragraph | null;
  start: number;
  end: number;
  wrap?: Wrap;
  inline?: Inline;
  row?: { table: Table; index: number };
}

const INSERT = new Set(['ins', 'moveTo']);
const DELETE = new Set(['del', 'moveFrom']);

/** The tracked-change wrapper around an inline, if any. */
export function revisionWrap(wrap: Wrap | null): Wrap | null {
  for (let w = wrap; w; w = w.parent) {
    if (INSERT.has(w.el.localName) || DELETE.has(w.el.localName)) return w;
  }
  return null;
}

export const isDeleted = (wrap: Wrap | null) => {
  const r = revisionWrap(wrap);
  return !!r && DELETE.has(r.el.localName);
};

/** A wrapper chain without the revision, keeping other wrappers such as hyperlinks. */
export function withoutRevision(
  wrap: Wrap | null,
  target: Wrap | null = revisionWrap(wrap)
): Wrap | null {
  if (!wrap || !target) return wrap;
  if (wrap === target) return wrap.parent;
  return { ...wrap, parent: withoutRevision(wrap.parent, target) };
}

let nextId = 9000;
export function revisionElement(name: string, author: string): Element {
  return make(name, {
    id: String(++nextId),
    author,
    date: wordDate(),
  });
}

export { authorColor } from './author-color';

function metaOf(el: Element | null) {
  return { author: attr(el, 'author') ?? '', date: attr(el, 'date') ?? '' };
}

/** Every tracked change in a story, in document order. */
export function listRevisions(blocks: Block[]): Revision[] {
  const out: Revision[] = [];
  const tables = (list: Block[]) => {
    for (const b of list) {
      if (b.type !== 'tbl') continue;
      b.rows.forEach((row, index) => {
        for (const [name, type] of [
          ['ins', RevisionType.RowInsert],
          ['del', RevisionType.RowDelete],
        ] as const) {
          const el = child(row.trPr, name);
          if (el) {
            const text = row.cells
              .flatMap(c => [...walkParagraphs(c.blocks)].map(paragraphText))
              .join(' ');
            out.push({
              key: `row-${b.id}-${index}`,
              type,
              ...metaOf(el),
              text,
              para: null,
              start: 0,
              end: 0,
              row: { table: b, index },
            });
          }
        }
        for (const c of row.cells) tables(c.blocks);
      });
    }
  };
  tables(blocks);
  for (const p of walkParagraphs(blocks)) out.push(...paragraphRevisions(p));
  return out;
}

const byParagraph = new WeakMap<
  Paragraph,
  { rev: number; inlines: Inline[]; pPr: Element | null; list: Revision[] }
>();
const NONE: Revision[] = [];

/** The tracked changes of one paragraph, kept while the paragraph's rev and parts stay the same. */
function paragraphRevisions(p: Paragraph): Revision[] {
  const hit = byParagraph.get(p);
  if (hit && hit.rev === p.rev && hit.inlines === p.inlines && hit.pPr === p.pPr) return hit.list;
  const out: Revision[] = [];
  {
    let off = 0;
    let current: Revision | null = null;
    p.inlines.forEach((inl, i) => {
      const len = inlineLength(inl);
      const wrap = revisionWrap(inl.wrap);
      if (wrap) {
        if (current?.wrap === wrap) {
          current.end = off + len;
          current.text += inl.kind === 'text' ? inl.text : '';
        } else {
          current = {
            key: `w-${p.id}-${i}`,
            type: INSERT.has(wrap.el.localName) ? RevisionType.Insert : RevisionType.Delete,
            ...metaOf(wrap.el),
            text: inl.kind === 'text' ? inl.text : '',
            para: p,
            start: off,
            end: off + len,
            wrap,
          };
          out.push(current);
        }
      } else current = null;
      const change = child(inl.rPr, 'rPrChange');
      if (change && len) {
        out.push({
          key: `f-${p.id}-${i}`,
          type: RevisionType.Format,
          ...metaOf(change),
          text: inl.kind === 'text' ? inl.text : '',
          para: p,
          start: off,
          end: off + len,
          inline: inl,
        });
      }
      off += len;
    });
    const mark = child(p.pPr, 'rPr');
    const ins = child(mark, 'ins');
    const del = child(mark, 'del');
    if (ins)
      out.push({
        key: `pi-${p.id}`,
        type: RevisionType.ParagraphInsert,
        ...metaOf(ins),
        text: '',
        para: p,
        start: off,
        end: off,
      });
    if (del)
      out.push({
        key: `pd-${p.id}`,
        type: RevisionType.ParagraphDelete,
        ...metaOf(del),
        text: '',
        para: p,
        start: off,
        end: off,
      });
    const pChange = child(p.pPr, 'pPrChange');
    if (pChange)
      out.push({
        key: `pf-${p.id}`,
        type: RevisionType.Format,
        ...metaOf(pChange),
        text: '',
        para: p,
        start: 0,
        end: 0,
      });
  }
  const list = out.length ? out : NONE;
  byParagraph.set(p, { rev: p.rev, inlines: p.inlines, pPr: p.pPr, list });
  return list;
}

/** Adds w:rPrChange holding the old properties, unless one already records them. */
export function trackRunChange(
  old: Element | null,
  next: Element | null,
  author: string
): Element | null {
  if (child(next, 'rPrChange') || (!old && !next)) return next;
  const change = revisionElement('rPrChange', author);
  const previous = make('rPr');
  for (const c of kids(old))
    if (c.localName !== 'rPrChange') previous.appendChild(c.cloneNode(true));
  change.appendChild(previous);
  return withProp(next, 'rPr', 'rPrChange', change);
}

export function trackParaChange(
  old: Element | null,
  next: Element | null,
  author: string
): Element | null {
  if (child(next, 'pPrChange')) return next;
  const change = revisionElement('pPrChange', author);
  const previous = make('pPr');
  for (const c of kids(old)) {
    if (!['rPr', 'sectPr', 'pPrChange'].includes(c.localName))
      previous.appendChild(c.cloneNode(true));
  }
  change.appendChild(previous);
  return withProp(next, 'pPr', 'pPrChange', change);
}

export function acceptRunChange(rPr: Element | null): Element | null {
  return withProp(rPr, 'rPr', 'rPrChange', null);
}

/** The properties from before a tracked format change. */
export function rejectRunChange(rPr: Element | null): Element | null {
  const inner = child(child(rPr, 'rPrChange'), 'rPr');
  return inner && inner.children.length ? (inner.cloneNode(true) as Element) : null;
}

export function acceptParaChange(pPr: Element | null): Element | null {
  return withProp(pPr, 'pPr', 'pPrChange', null);
}

export function rejectParaChange(pPr: Element | null): Element | null {
  const inner = child(child(pPr, 'pPrChange'), 'pPr');
  let out = inner ? (inner.cloneNode(true) as Element) : null;
  for (const name of ['rPr', 'sectPr']) {
    const keep = child(pPr, name);
    if (keep) out = withProp(out, 'pPr', name, keep.cloneNode(true) as Element);
  }
  return out;
}

export function clearMark(pPr: Element | null, name: 'ins' | 'del'): Element | null {
  const mark = child(pPr, 'rPr');
  const copy = mark?.cloneNode(true) as Element | undefined;
  if (!copy) return pPr;
  for (const e of childrenNamed(copy, name)) copy.removeChild(e);
  return withProp(pPr, 'pPr', 'rPr', copy.children.length ? copy : null);
}

export function setMark(pPr: Element | null, name: 'ins' | 'del', author: string): Element | null {
  const mark = (child(pPr, 'rPr')?.cloneNode(true) as Element | undefined) ?? make('rPr');
  if (child(mark, name)) return pPr;
  // w:ins and w:del come first in the paragraph mark's CT_ParaRPr.
  mark.insertBefore(revisionElement(name, author), mark.firstChild);
  return withProp(pPr, 'pPr', 'rPr', mark);
}
