import type { Editor } from './editor';
import {
  Block,
  inlineLength,
  Paragraph,
  paragraphLength,
  paragraphList,
  paragraphText,
  Pos,
  walkParagraphs,
  Wrap,
} from './model';
import { DEFAULT_PLACEHOLDER_SYNTAX, PlaceholderSyntax, placeholderRegex } from './placeholders';
import { attr, child, make, W_NS } from './xml';

/**
 * Locked clauses: body paragraphs wrapped in a block content control whose w:lock is
 * sdtContentLocked (17.5.2.23), so neither the control nor its text can change, in Word too.
 * Placeholders inside a locked clause stay fillable: the wording is fixed, the variables are not.
 */

/** Marks the controls this editor makes, beside any locked control Word made. */
export const LOCKED_CLAUSE_TAG = 'dc-locked-clause';
const LOCK_VALUES = new Set(['sdtContentLocked', 'contentLocked']);

let nextId = Math.floor(Math.random() * 1e8);

/** A new locked block content control, its w:sdtPr in schema order: alias, tag, id, lock. */
export function lockedClauseWrap(title: string, parent: Wrap | null = null): Wrap {
  const sdt = make('sdt');
  const pr = make('sdtPr');
  if (title) pr.appendChild(make('alias', { val: title }));
  pr.appendChild(make('tag', { val: LOCKED_CLAUSE_TAG }));
  pr.appendChild(make('id', { val: String(++nextId) }));
  pr.appendChild(make('lock', { val: 'sdtContentLocked' }));
  sdt.append(pr, make('sdtContent'));
  return { el: sdt, parent };
}

/** A content control whose content cannot be edited. */
export function isLockedControl(w: Wrap): boolean {
  if (w.el.localName !== 'sdt' || w.el.namespaceURI !== W_NS) return false;
  return LOCK_VALUES.has(attr(child(child(w.el, 'sdtPr'), 'lock'), 'val') ?? '');
}

/** The outermost locked control of a wrapper chain. */
export function lockedWrap(wrap: Wrap | null): Wrap | null {
  let found: Wrap | null = null;
  for (let w = wrap; w; w = w.parent) if (isLockedControl(w)) found = w;
  return found;
}

export interface LockedSpan {
  from: Pos;
  to: Pos;
  wrap: Wrap;
}

/** Every locked stretch of the body: whole paragraphs of locked blocks, and locked runs inside others. */
export function lockedSpans(body: Block[]): LockedSpan[] {
  const out: LockedSpan[] = [];
  const whole = (p: Paragraph, wrap: Wrap) =>
    out.push({ from: { pid: p.id, off: 0 }, to: { pid: p.id, off: paragraphLength(p) }, wrap });
  for (const b of body) {
    if (b.type === 'raw') continue;
    const blockLock = lockedWrap(b.wrap);
    if (blockLock) {
      if (b.type === 'p') whole(b, blockLock);
      else for (const p of paragraphList([b])) whole(p, blockLock);
      continue;
    }
    if (b.type === 'p') {
      for (const s of paragraphSpans(b)) out.push(s);
      continue;
    }
    for (const p of paragraphList([b])) for (const s of paragraphSpans(p)) out.push(s);
  }
  return out;
}

/** Each paragraph's own locked stretches, kept while the paragraph is unchanged: the gate asks on every key. */
const spansByParagraph = new WeakMap<
  Paragraph,
  { rev: number; wrap: Wrap | null; inlines: unknown[]; spans: LockedSpan[] }
>();

function paragraphSpans(p: Paragraph): LockedSpan[] {
  const hit = spansByParagraph.get(p);
  if (hit && hit.rev === p.rev && hit.wrap === p.wrap && hit.inlines === p.inlines)
    return hit.spans;
  const spans: LockedSpan[] = [];
  const own = lockedWrap(p.wrap);
  if (own)
    spans.push({
      from: { pid: p.id, off: 0 },
      to: { pid: p.id, off: paragraphLength(p) },
      wrap: own,
    });
  else {
    let off = 0;
    let open: { start: number; wrap: Wrap } | null = null;
    for (const i of p.inlines) {
      const w = lockedWrap(i.wrap);
      if (open && w !== open.wrap) {
        spans.push({
          from: { pid: p.id, off: open.start },
          to: { pid: p.id, off },
          wrap: open.wrap,
        });
        open = null;
      }
      if (w && !open) open = { start: off, wrap: w };
      off += inlineLength(i);
    }
    if (open)
      spans.push({ from: { pid: p.id, off: open.start }, to: { pid: p.id, off }, wrap: open.wrap });
  }
  spansByParagraph.set(p, { rev: p.rev, wrap: p.wrap, inlines: p.inlines, spans });
  return spans;
}

/** Where placeholders sit in a paragraph, as [start, end] offsets. */
export function placeholderHoles(
  p: Paragraph,
  syntax: PlaceholderSyntax = DEFAULT_PLACEHOLDER_SYNTAX
): [number, number][] {
  const re = placeholderRegex(syntax);
  const hit = holesByParagraph.get(p);
  if (hit && hit.rev === p.rev && hit.inlines === p.inlines && hit.re === re) return hit.holes;
  const holes: [number, number][] = [];
  const text = paragraphText(p);
  re.lastIndex = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) holes.push([m.index, m.index + m[0].length]);
  holesByParagraph.set(p, { rev: p.rev, inlines: p.inlines, re, holes });
  return holes;
}

const holesByParagraph = new WeakMap<
  Paragraph,
  { rev: number; inlines: unknown[]; re: RegExp; holes: [number, number][] }
>();

/**
 * Whether a change between `a` and `b` would touch locked wording. A change inside one placeholder
 * of a locked clause is allowed, so its value can still be typed or filled.
 */
export function touchesLockedText(
  ed: Editor,
  spans: readonly LockedSpan[],
  a: Pos,
  b: Pos,
  syntax?: PlaceholderSyntax
): boolean {
  if (!spans.length) return false;
  if (a.pid === b.pid) {
    for (const s of spans) {
      if (s.from.pid !== a.pid || s.from.off > b.off || a.off > s.to.off) continue;
      const holes = placeholderHoles(ed.para(a.pid), syntax);
      if (holes.some(([start, end]) => start <= a.off && b.off <= end)) continue;
      return true;
    }
    return false;
  }
  const list = ed.paragraphs();
  let first = -1;
  let last = -1;
  for (let i = 0; i < list.length && (first < 0 || last < 0); i++) {
    if (list[i].id === a.pid) first = i;
    if (list[i].id === b.pid) last = i;
  }
  if (first < 0 || last < 0)
    return spans.some(s => ed.compare(s.from, b) <= 0 && ed.compare(a, s.to) <= 0);
  if (first > last) return false;
  const inner = new Set<number>();
  for (const s of spans) {
    const pid = s.from.pid;
    if (pid === a.pid) {
      if (a.off <= s.to.off) return true;
    } else if (pid === b.pid) {
      if (s.from.off <= b.off) return true;
    } else inner.add(pid);
  }
  if (!inner.size) return false;
  for (let i = first + 1; i < last; i++) if (inner.has(list[i].id)) return true;
  return false;
}

/** The top-level body blocks from the one holding `a` to the one holding `b`, as indexes. */
function blockRange(body: Block[], a: Pos, b: Pos): [number, number] | null {
  const holds = (blk: Block, pid: number) => [...walkParagraphs([blk])].some(p => p.id === pid);
  const from = body.findIndex(blk => holds(blk, a.pid));
  const to = body.findIndex(blk => holds(blk, b.pid));
  return from < 0 || to < 0 ? null : [Math.min(from, to), Math.max(from, to)];
}

/**
 * The body blocks of the selection a clause lock can wrap, or null. They must share their wrappers
 * (a clause cannot straddle another control) and none may hold locked text already.
 */
export function lockTargets(body: Block[], a: Pos, b: Pos): Block[] | null {
  const range = blockRange(body, a, b);
  if (!range) return null;
  const blocks = body.slice(range[0], range[1] + 1);
  const parent = blocks[0].wrap;
  if (blocks.some(blk => blk.wrap !== parent || lockedWrap(blk.wrap) || blk.type === 'raw'))
    return null;
  if (
    blocks.some(blk =>
      [...walkParagraphs([blk])].some(
        p => lockedWrap(p.wrap) || p.inlines.some(i => lockedWrap(i.wrap))
      )
    )
  )
    return null;
  return blocks;
}

/** Wraps the blocks (from `lockTargets`) in one new locked control and returns it. */
export function lockBlocks(blocks: Block[], title: string): Wrap {
  const wrap = lockedClauseWrap(title, blocks[0].wrap);
  for (const blk of blocks) blk.wrap = wrap;
  return wrap;
}

/** Takes a locked control off every block it wraps, keeping the wrappers around it. Returns how many blocks it held. */
export function unlockBlocks(body: Block[], target: Wrap): number {
  const rebuilt = new Map<Wrap, Wrap | null>();
  const without = (w: Wrap | null): Wrap | null => {
    if (!w) return null;
    if (w === target) return w.parent;
    if (!rebuilt.has(w)) {
      const parent = without(w.parent);
      rebuilt.set(w, parent === w.parent ? w : { el: w.el, parent });
    }
    return rebuilt.get(w)!;
  };
  const inChain = (w: Wrap | null) => {
    for (let x = w; x; x = x.parent) if (x === target) return true;
    return false;
  };
  let n = 0;
  for (const blk of body) {
    if (inChain(blk.wrap)) {
      blk.wrap = without(blk.wrap);
      n++;
    }
    if (blk.type === 'raw') continue;
    for (const p of walkParagraphs([blk])) {
      if (inChain(p.wrap)) p.wrap = without(p.wrap);
      for (const i of p.inlines) if (inChain(i.wrap)) i.wrap = without(i.wrap);
    }
  }
  return n;
}

/**
 * The locked stretches of a body, kept between edits. A structural change, a different body or
 * block count, or an edit outside the top-level paragraphs rebuilds them from the whole body;
 * any other edit refreshes only the top-level paragraphs it touched.
 */
export class LockIndex {
  private body: Block[] | null = null;
  private length = -1;
  private epoch = -1;
  private top = new Set<Paragraph>();
  private byPid = new Map<number, LockedSpan[]>();
  private sorted: number[] = [];
  private list: LockedSpan[] = [];

  spans(ed: Editor): LockedSpan[] {
    const body = ed.doc.body;
    const touched = ed.drainTouched();
    if (
      this.body !== body ||
      this.length !== body.length ||
      this.epoch !== ed.structureEpoch ||
      !touched ||
      touched.some(p => !this.top.has(p))
    ) {
      this.rebuild(ed);
      return this.list;
    }
    let relist = false;
    let reorder = false;
    for (const p of touched) {
      const next = paragraphSpans(p);
      const had = this.byPid.has(p.id);
      if (!next.length && !had) continue;
      relist = true;
      if (next.length) this.byPid.set(p.id, next);
      else this.byPid.delete(p.id);
      if (!next.length || !had) reorder = true;
    }
    if (reorder) this.sort(ed);
    if (relist) this.list = this.sorted.flatMap(pid => this.byPid.get(pid)!);
    return this.list;
  }

  private rebuild(ed: Editor) {
    const body = ed.doc.body;
    this.body = body;
    this.length = body.length;
    this.epoch = ed.structureEpoch;
    this.top = new Set(body.filter((b): b is Paragraph => b.type === 'p'));
    this.byPid = new Map();
    this.sorted = [];
    this.list = lockedSpans(body);
    for (const s of this.list) {
      const at = this.byPid.get(s.from.pid);
      if (at) at.push(s);
      else {
        this.byPid.set(s.from.pid, [s]);
        this.sorted.push(s.from.pid);
      }
    }
  }

  private sort(ed: Editor) {
    this.sorted = [...this.byPid.keys()].sort((a, b) => ed.compare({ pid: a, off: 0 }, { pid: b, off: 0 }));
  }
}
