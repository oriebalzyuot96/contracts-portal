/**
 * Editable ranges of a protected document (w:permStart / w:permEnd, ECMA-376 Part 1 17.13.7) and
 * the places that stay open under forms protection (content controls and legacy text form
 * fields). Positions are body positions; ranges are found in one pass over the blocks.
 */
import { Block, Inline, inlineLength, Paragraph, paragraphLength, Pos } from './model';
import { attr, child, make, W_NS } from './xml';

export interface PermRange {
  id: string;
  /** w:ed: one person, by name, e-mail or DOMAIN\name. */
  editor: string | null;
  /** w:edGrp: everyone, editors, owners, contributors, administrators, current or none. */
  group: string | null;
  from: Pos;
  to: Pos;
}

export interface Span {
  from: Pos;
  to: Pos;
}

const isMarker = (el: Element, name: string) => el.namespaceURI === W_NS && el.localName === name;

/** Every complete editable range of the body, in the order they end. */
export function permRanges(body: Block[]): PermRange[] {
  const open = new Map<string, { editor: string | null; group: string | null; from: Pos | null }>();
  const out: PermRange[] = [];
  let last: Pos | null = null;
  const pendingStarts: string[] = [];
  const marker = (el: Element, at: Pos | null) => {
    const id = attr(el, 'id') ?? '';
    if (isMarker(el, 'permStart')) {
      open.set(id, { editor: attr(el, 'ed'), group: attr(el, 'edGrp'), from: at });
      if (!at) pendingStarts.push(id);
    } else if (isMarker(el, 'permEnd')) {
      const o = open.get(id);
      const to = at ?? last;
      if (o?.from && to) out.push({ id, editor: o.editor, group: o.group, from: o.from, to });
      open.delete(id);
    }
  };
  const para = (p: Paragraph) => {
    // Ranges opened between blocks start at the next paragraph.
    for (const id of pendingStarts.splice(0)) {
      const o = open.get(id);
      if (o) o.from = { pid: p.id, off: 0 };
    }
    let off = 0;
    for (const i of p.inlines) {
      if (i.kind === 'hidden') marker(i.el, { pid: p.id, off });
      off += inlineLength(i);
    }
    last = { pid: p.id, off };
  };
  const walk = (blocks: Block[]) => {
    for (const b of blocks) {
      if (b.type === 'p') para(b);
      else if (b.type === 'raw') marker(b.el, null);
      else {
        for (const row of b.rows) {
          for (const h of row.head) marker(h, null);
          for (const cell of row.cells) walk(cell.blocks);
        }
      }
    }
  };
  walk(body);
  return out;
}

/** Whether a range is open to this person: by name, by group, or to everyone. */
export function rangeFor(r: PermRange, user: string, groups: readonly string[]): boolean {
  const g = r.group?.toLowerCase();
  if (g === 'everyone') return true;
  if (g && groups.some((x) => x.toLowerCase() === g)) return true;
  if (!r.editor) return false;
  const want = r.editor.toLowerCase();
  const me = user.trim().toLowerCase();
  // Word writes DOMAIN\name or an e-mail address; the name part alone matches too.
  return !!me && (want === me || want.split('\\').pop() === me || want.split('@')[0] === me);
}

/** Content controls and legacy text form fields of the body: what forms protection leaves open. */
export function formSpans(paragraphs: Iterable<Paragraph>): Span[] {
  const out: Span[] = [];
  for (const p of paragraphs) for (const s of paragraphFormSpans(p)) out.push(s);
  return out;
}

const formSpansByParagraph = new WeakMap<
  Paragraph,
  { rev: number; inlines: Inline[]; wrap: Paragraph['wrap']; spans: Span[] }
>();

function paragraphFormSpans(p: Paragraph): Span[] {
  const hit = formSpansByParagraph.get(p);
  if (hit && hit.rev === p.rev && hit.inlines === p.inlines && hit.wrap === p.wrap)
    return hit.spans;
  const out: Span[] = [];
  let off = 0;
  let start: number | null = null;
  let instr = '';
  let field: 'code' | 'result' | null = null;
  let fieldStart = 0;
  const inBlockControl = hasSdt(p.wrap);
  for (const i of p.inlines) {
    const inControl = inBlockControl || hasSdt(i.wrap);
    if (inControl && start === null) start = off;
    if (!inControl && start !== null) {
      out.push({ from: { pid: p.id, off: start }, to: { pid: p.id, off } });
      start = null;
    }
    if (i.kind === 'hidden') {
      const type = attr(child(i.el, 'fldChar'), 'fldCharType');
      if (type === 'begin') {
        field = 'code';
        instr = '';
      } else if (type === 'separate' && field === 'code') {
        field = /\bFORMTEXT\b/.test(instr) ? 'result' : null;
        fieldStart = off;
      } else if (type === 'end') {
        if (field === 'result') out.push({ from: { pid: p.id, off: fieldStart }, to: { pid: p.id, off } });
        field = null;
      } else if (field === 'code') instr += child(i.el, 'instrText')?.textContent ?? '';
    }
    off += inlineLength(i);
  }
  if (start !== null) out.push({ from: { pid: p.id, off: start }, to: { pid: p.id, off: paragraphLength(p) } });
  formSpansByParagraph.set(p, { rev: p.rev, inlines: p.inlines, wrap: p.wrap, spans: out });
  return out;
}

function hasSdt(w: Paragraph['wrap']): boolean {
  for (let x = w; x; x = x.parent) if (x.el.localName === 'sdt') return true;
  return false;
}

/** A permStart / permEnd pair for one person or group, as Word writes them. */
export function permMarkers(id: string, who: { editor?: string; group?: string }): [Element, Element] {
  const start = make('permStart', { id });
  if (who.group) start.setAttributeNS(W_NS, 'w:edGrp', who.group);
  if (who.editor) start.setAttributeNS(W_NS, 'w:ed', who.editor);
  return [start, make('permEnd', { id })];
}
