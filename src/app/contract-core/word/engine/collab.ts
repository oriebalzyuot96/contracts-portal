import { newParaId } from './comments';
import { Block, Inline, newRev, ObjectInline, Paragraph, walkParagraphs } from './model';
import { mediaOf, parseBlocks, ParseContext } from './parser';
import { writeBlocks } from './serializer';
import { make, W14_NS, W_NS } from './xml';

/**
 * Co-editing works on the top-level blocks of the body: each paragraph or table has a stable key, the
 * person typing in a block holds it, and a change travels as that block's WordprocessingML. These are
 * the engine's halves of that: keys, what changed since the last send, and applying someone else's.
 *
 * Tables are still one block: any cell edit changes the table signature and a `set` op ships the full
 * table `blockXml`. Per-cell ops (smaller wire payload, finer locks) need a protocol change (new op
 * keys or partial table XML) and are intentionally not implemented here — only `blockXml` memoization
 * and `tableRevChanges` on signatures for local perf/tests.
 */

/** One change to the body's top-level blocks. `after` places an insert (null: at the start). */
export interface BlockOp {
  op: 'set' | 'insert' | 'delete';
  key: string;
  after?: string | null;
  xml?: string;
}

/** What the body looked like at the last send: keys in order and each block's signature. */
export interface BlockState {
  order: string[];
  sigs: Map<string, string>;
  /** Relationship ids the others already have, so a block that points at new media needs a snapshot. */
  rels: Set<string>;
}

/** A diff: the ops to send, or `snapshot` when blocks moved or new media came in. */
export interface BlockDiff {
  ops: BlockOp[];
  snapshot: boolean;
  /** Keys whose content changed or came in, which this person now edits. */
  touched: string[];
}

const paraKey = (p: Paragraph) => p.shell?.getAttributeNS(W14_NS, 'paraId') || null;

/** The key of a top-level block: a paragraph's w14:paraId, a table's first paragraph's, prefixed. */
export function blockKey(b: Block): string | null {
  if (b.type === 'p') return paraKey(b);
  if (b.type === 'tbl') {
    for (const p of walkParagraphs([b])) {
      const k = paraKey(p);
      return k ? 'T' + k : null;
    }
  }
  return null;
}

/**
 * Gives every paragraph of the body a unique w14:paraId, as Word does, so each block has a key. New
 * paragraphs lose their copy's id (see freshShell), and a pasted or duplicated one may repeat it.
 * Returns whether any id was written.
 */
export function ensureBlockKeys(blocks: Block[]): boolean {
  const seen = new Set<string>();
  let wrote = false;
  for (const p of walkParagraphs(blocks)) {
    const id = paraKey(p);
    if (id && !seen.has(id)) {
      seen.add(id);
      continue;
    }
    let fresh = newParaId();
    while (seen.has(fresh)) fresh = newParaId();
    if (!p.shell) p.shell = make('p');
    p.shell.setAttributeNS(W14_NS, 'w14:paraId', fresh);
    seen.add(fresh);
    wrote = true;
  }
  return wrote;
}

/** Changes whenever the block's content does: paragraph revisions are bumped by every edit. */
function signature(b: Block): string {
  if (b.type === 'p') return 'p' + b.rev;
  if (b.type === 'tbl') {
    const revs: number[] = [];
    for (const p of walkParagraphs([b])) revs.push(p.rev);
    const cells = b.rows.map((r) => r.cells.length).join(',');
    return `t${b.rows.length}|${cells}|${revs.join(',')}`;
  }
  return 'r';
}

function objectsOf(blocks: Block[]): ObjectInline[] {
  const out: ObjectInline[] = [];
  const isObject = (i: Inline): i is ObjectInline => i.kind === 'image' || i.kind === 'anchor';
  for (const p of walkParagraphs(blocks)) for (const i of p.inlines) if (isObject(i)) out.push(i);
  return out;
}

function relsOf(blocks: Block[]): Set<string> {
  return new Set(mediaOf(objectsOf(blocks)).keys());
}

/** The body as the others have it after a send or a receive. */
export function blockState(blocks: Block[]): BlockState {
  const order: string[] = [];
  const sigs = new Map<string, string>();
  for (const b of blocks) {
    const k = blockKey(b);
    if (!k) continue;
    order.push(k);
    sigs.set(k, signature(b));
  }
  return { order, sigs, rels: relsOf(blocks) };
}

const serializer = new XMLSerializer();

/** Whether a block is the paragraph with this id, or a table holding it. */
function holds(b: Block, pid: number): boolean {
  if (b.type === 'p') return b.id === pid;
  if (b.type !== 'tbl') return false;
  for (const p of walkParagraphs([b])) if (p.id === pid) return true;
  return false;
}

const blockXmlMemo = new WeakMap<Block, { sig: string; xml: string }>();

/** One block as standalone WordprocessingML (with its content-control wrapper, if any). */
function blockXmlRaw(b: Block): string {
  const holder = document.createElementNS(W_NS, 'w:body');
  writeBlocks([b], holder);
  return Array.from(holder.children, (c) => serializer.serializeToString(c)).join('');
}

/** Serialized block XML, reused while the block signature is unchanged (typing in one paragraph). */
export function blockXml(b: Block): string {
  const sig = signature(b);
  const hit = blockXmlMemo.get(b);
  if (hit?.sig === sig) return hit.xml;
  const xml = blockXmlRaw(b);
  blockXmlMemo.set(b, { sig, xml });
  return xml;
}

/**
 * Parses table `signature` rev lists; returns how many paragraph revs differ. Diagnostic and tests
 * only — `diffBlocks` does not use this to send partial table updates.
 */
export function tableRevChanges(beforeSig: string, afterSig: string): number | null {
  const parse = (s: string) => {
    const bar = s.lastIndexOf('|');
    if (bar < 0 || !s.startsWith('t')) return null;
    return s.slice(bar + 1).split(',').map(n => +n);
  };
  const a = parse(beforeSig);
  const b = parse(afterSig);
  if (!a || !b || a.length !== b.length) return null;
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return n;
}

/** The ops that bring the others from `before` to `blocks`. */
export function diffBlocks(before: BlockState, blocks: Block[]): BlockDiff {
  const now = blockState(blocks);
  const kept = now.order.filter((k) => before.sigs.has(k));
  const was = before.order.filter((k) => now.sigs.has(k));
  // A block moved when the blocks both sides have are no longer in the same order.
  if (kept.some((k, i) => k !== was[i])) return { ops: [], snapshot: true, touched: [] };
  const byKey = new Map<string, Block>();
  for (const b of blocks) {
    const k = blockKey(b);
    if (k) byKey.set(k, b);
  }
  const ops: BlockOp[] = [];
  const touched: string[] = [];
  for (const k of before.order) if (!now.sigs.has(k)) ops.push({ op: 'delete', key: k });
  let prev: string | null = null;
  for (const k of now.order) {
    const b = byKey.get(k)!;
    if (!before.sigs.has(k)) {
      ops.push({ op: 'insert', key: k, after: prev, xml: blockXml(b) });
      touched.push(k);
    } else if (before.sigs.get(k) !== now.sigs.get(k)) {
      ops.push({ op: 'set', key: k, xml: blockXml(b) });
      touched.push(k);
    }
    prev = k;
  }
  const changed = touched.map((k) => byKey.get(k)!);
  const unknownMedia = [...relsOf(changed)].some((r) => !before.rels.has(r));
  return unknownMedia ? { ops: [], snapshot: true, touched } : { ops, snapshot: false, touched };
}

/** Parses one block's WordprocessingML with the body's loaded media. */
function parseXml(xml: string, ctx: ParseContext): Block[] {
  const parsed = new DOMParser().parseFromString(`<w:body xmlns:w="${W_NS}">${xml}</w:body>`, 'application/xml');
  if (parsed.getElementsByTagName('parsererror').length) return [];
  return parseBlocks(parsed.documentElement, ctx);
}

/**
 * Applies someone else's ops to the body, in place. An op on a block this body does not have is
 * skipped (it was deleted here, or the op is stale); an insert whose neighbour is gone goes last.
 * Returns whether anything changed.
 */
export function applyBlockOps(blocks: Block[], ops: BlockOp[]): boolean {
  // Pictures are looked up by relationship id, so the media of the body is gathered only for operations that name one.
  const refersToMedia = ops.some(op => /embed=|r:id=|r:link=|relid=|r:pict=/.test(op.xml ?? ''));
  const ctx: ParseContext = { media: refersToMedia ? mediaOf(objectsOf(blocks)) : new Map(), noteCount: { n: 0 } };
  const cache: { keys: Map<string, number> | null } = { keys: null };
  const indexOf = (key: string | null | undefined) => {
    if (!key) return -1;
    if (!cache.keys) {
      cache.keys = new Map();
      blocks.forEach((b, i) => {
        const k = blockKey(b);
        if (k != null && !cache.keys!.has(k)) cache.keys!.set(k, i);
      });
    }
    return cache.keys.get(key) ?? -1;
  };
  let changed = false;
  for (const op of ops) {
    const at = indexOf(op.key);
    if (op.op === 'delete') {
      if (at < 0) continue;
      blocks.splice(at, 1);
      cache.keys = null;
      changed = true;
      continue;
    }
    const fresh = parseXml(op.xml ?? '', ctx);
    if (!fresh.length) continue;
    if (op.op === 'set' || at >= 0) {
      if (at < 0) continue;
      const old = blockKey(blocks[at]);
      const current = blocks[at];
      const next = fresh[0];
      // A paragraph that stays a paragraph keeps its object, so layout and the caret keep what they know of it.
      if (fresh.length === 1 && current.type === 'p' && next.type === 'p') {
        current.shell = next.shell;
        current.pPr = next.pPr;
        current.inlines = next.inlines;
        current.wrap = next.wrap;
        current.rev = newRev();
      } else blocks.splice(at, 1, ...fresh);
      if (fresh.length === 1 && cache.keys) {
        if (old != null && cache.keys.get(old) === at) cache.keys.delete(old);
        const k = blockKey(blocks[at]);
        if (k != null && !cache.keys.has(k)) cache.keys.set(k, at);
      } else cache.keys = null;
    } else {
      const after = op.after == null ? -1 : indexOf(op.after);
      const where = op.after == null ? 0 : after < 0 ? lastBodyIndex(blocks) : after + 1;
      blocks.splice(where, 0, ...fresh);
      cache.keys = null;
    }
    changed = true;
  }
  return changed;
}

/** Where a block goes when it has to go last: before a trailing raw block (the body's own section). */
function lastBodyIndex(blocks: Block[]): number {
  let i = blocks.length;
  while (i > 0 && blocks[i - 1].type === 'raw') i--;
  return i;
}

/** The key of the top-level block that holds a paragraph, by its id. */
export function blockKeyOf(blocks: Block[], pid: number): string | null {
  for (const b of blocks) {
    if (holds(b, pid)) return blockKey(b);
  }
  return null;
}

/** Keys of the top-level blocks from the one holding `from` to the one holding `to`, in order. */
export function blockKeysBetween(blocks: Block[], from: number, to: number): string[] {
  const out: string[] = [];
  let on = false;
  for (const b of blocks) {
    const hasFrom = holds(b, from);
    const hasTo = holds(b, to);
    if (hasFrom) on = true;
    const k = blockKey(b);
    if (on && k) out.push(k);
    if (hasTo && on) break;
  }
  return out;
}
