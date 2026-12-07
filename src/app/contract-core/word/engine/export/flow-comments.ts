/**
 * Comment ranges and references as flow marks, for formats that carry comments without the rest
 * of a rich flow (ODT, RTF).
 */
import type { DocxDocument } from '../document';
import type { Inline } from '../model';
import { attr, child } from '../xml';
import type { FlowComment, FlowMark } from './flow';

const own = (el: Element, tag: string): Element | null => (el.localName === tag ? el : child(el, tag));

export function flowComments(doc: DocxDocument): FlowComment[] {
  return doc.comments.map(c => ({ author: c.author, initials: c.initials, date: c.date, paragraphs: c.text.split(/\r?\n/) }));
}

export class CommentMarks {
  private readonly index = new Map<string, number>();

  constructor(doc: DocxDocument) {
    doc.comments.forEach((c, i) => this.index.set(c.id, i));
  }

  mark(inl: Inline): FlowMark | null {
    const el = inl.kind === 'hidden' ? inl.el : inl.kind === 'sym' ? inl.run : null;
    if (!el) return null;
    for (const [tag, type] of [['commentRangeStart', 'commentStart'], ['commentRangeEnd', 'commentEnd'], ['commentReference', 'commentRef']] as const) {
      const found = own(el, tag);
      const index = found ? this.index.get(attr(found, 'id') ?? '') : undefined;
      if (index !== undefined) return { type, index };
    }
    return null;
  }
}
