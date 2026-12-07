import { Block, Inline, inlineLength, newParagraph, Paragraph, setPPr, walkParagraphs, Wrap } from './model';
import { isDeleted, revisionElement, setMark, trackParaChange, trackRunChange } from './revisions';
import { withProp } from './xml';
import { TaskSlicer } from '../core/utils/schedule.util';
import { CompareMedia, InsRun, Item, Token } from './compare.types';
import {
  countsSimilarity,
  diff,
  OP_DEL,
  OP_EQ,
  OP_INS,
  regroup,
  sameGrid,
  similarityBound,
  WordCounts,
  wordCounts,
} from './compare-diff';
import { CompareTokens, Side } from './compare-tokens';
import { OldCopies } from './compare-old';
import { paraKey, runKey, runShape } from './compare-format';
import { Status } from './compare.types.enum';

export type { CompareMedia } from './compare.types';
export { diff } from './compare-diff';
export { compareMedia } from './compare-media';

/**
 * Compare documents (Word's Review > Compare): the current body is kept and the differences from an
 * older version are written into it as tracked changes, so accepting them all gives the current
 * text and rejecting them all gives the old one.
 *
 * Blocks are matched first (a shortest edit script over paragraph and table texts). Within a run of
 * unmatched blocks, similar paragraphs are paired and compared word by word, and tables with the
 * same grid are compared cell by cell. Everything else is a whole inserted or deleted block. Words
 * are runs of letters, marks and digits in any script, so Arabic words keep their diacritics and
 * joiners; text is compared in logical order, which is the same for either direction.
 */

/** Lowest share of common words for two paragraphs to be compared word by word. */
const SIMILAR = 0.4;
/** How far ahead in a run of deleted blocks a similar one is looked for, per inserted block. */
const PAIR_WINDOW = 200;
/** Units of work between two checks whether the page needs a turn. */
const STEP = 64;

export interface CompareOptions {
  /** Also record run and paragraph formatting differences (w:rPrChange, w:pPrChange). */
  formatting?: boolean;
  /** Share of the work done, 0..1, reported between slices. */
  onProgress?: (done: number) => void;
  signal?: AbortSignal;
}

/**
 * Writes the differences between `old` and `cur` into a merged copy of `cur`'s list, which it
 * returns; `cur`'s paragraphs and table cells are updated in place. The old blocks are only read.
 */
export function compareBlocks(
  old: Block[],
  cur: Block[],
  author: string,
  media: CompareMedia,
  options: CompareOptions = {}
): Block[] {
  const run = new Comparer(author, media, !!options.formatting).run(old, cur);
  for (;;) {
    const step = run.next();
    if (step.done) return step.value;
  }
}

/**
 * compareBlocks in slices, giving the page a turn between them. When `signal` aborts, it rejects
 * with the abort reason and `cur` is left part compared, so it should then be dropped.
 */
export async function compareBlocksAsync(
  old: Block[],
  cur: Block[],
  author: string,
  media: CompareMedia,
  options: CompareOptions = {}
): Promise<Block[]> {
  const comparer = new Comparer(author, media, !!options.formatting);
  const run = comparer.run(old, cur);
  options.signal?.throwIfAborted();
  const slicer = new TaskSlicer();
  for (;;) {
    const step = run.next();
    if (step.done) {
      options.onProgress?.(1);
      return step.value;
    }
    if (!slicer.due()) continue;
    options.onProgress?.(comparer.progress());
    await slicer.next();
    options.signal?.throwIfAborted();
  }
}

class Comparer {
  private keys = new Map<string, number>();
  private readonly tok: CompareTokens;
  private readonly old: OldCopies;
  private work = 0;
  private total = 1;

  constructor(
    private readonly author: string,
    media: CompareMedia,
    private readonly formatting: boolean
  ) {
    this.tok = new CompareTokens(media);
    this.old = new OldCopies(author, media);
  }

  progress(): number {
    return Math.min(0.99, this.work / this.total);
  }

  run(old: Block[], cur: Block[]): Generator<void, Block[]> {
    this.total = old.length + cur.length + Math.max(old.length, cur.length) || 1;
    return this.blocks(old, cur, 0);
  }

  /** Counts a unit of top-level work and says whether to pause for the page. */
  private tick(depth: number): boolean {
    return depth === 0 && ++this.work % STEP === 0;
  }

  // ---- blocks ----

  private *blocks(old: Block[], cur: Block[], depth: number): Generator<void, Block[]> {
    const a = new Int32Array(old.length);
    for (let i = 0; i < old.length; i++) {
      a[i] = this.intern(this.tok.blockKey(old[i], 'old'));
      if (this.tick(depth)) yield;
    }
    const b = new Int32Array(cur.length);
    for (let j = 0; j < cur.length; j++) {
      b[j] = this.intern(this.tok.blockKey(cur[j], 'cur'));
      if (this.tick(depth)) yield;
    }
    const items: Item[] = [];
    let dels: Block[] = [];
    let inss: Block[] = [];
    let count = 0;
    for (const [kind, i, j] of diff(a, b)) {
      if (kind === OP_DEL) dels.push(old[i]);
      else if (kind === OP_INS) inss.push(cur[j]);
      else {
        if (dels.length || inss.length) yield* this.gap(dels, inss, items, depth);
        dels = [];
        inss = [];
        if (this.formatting) this.formatKept(old[i], cur[j]);
        items.push({ status: Status.Keep, block: cur[j] });
      }
      if (depth === 0 && ++count % STEP === 0) {
        this.work += STEP;
        yield;
      }
    }
    if (dels.length || inss.length) yield* this.gap(dels, inss, items, depth);
    this.marks(items);
    const out = items.map(x => x.block);
    return out.some(x => x.type === 'p') ? out : [...out, newParagraph()];
  }

  /** A run of unmatched blocks: similar pairs are compared inside, the rest is inserted or deleted. */
  private *gap(dels: Block[], inss: Block[], items: Item[], depth: number): Generator<void> {
    let next = 0;
    let added: Item[] = [];
    // One paragraph replaced by one other is compared word by word however different they are.
    const single =
      dels.length === 1 && inss.length === 1 && dels[0].type === 'p' && inss[0].type === 'p';
    for (const c of inss) {
      const k = single ? 0 : this.findPair(dels, next, c);
      if (k < 0) {
        added.push(this.inserted(c));
        continue;
      }
      for (; next < k; next++) items.push(this.deleted(dels[next]));
      items.push(...added);
      added = [];
      next = k + 1;
      const o = dels[k];
      if (o.type === 'p' && c.type === 'p') {
        this.paragraph(o, c);
        items.push({ status: Status.Keep, block: c });
      } else if (o.type === 'tbl' && c.type === 'tbl' && sameGrid(o, c)) {
        for (let r = 0; r < o.rows.length; r++)
          for (let n = 0; n < o.rows[r].cells.length; n++) {
            const target = c.rows[r].cells[n];
            target.blocks = yield* this.blocks(o.rows[r].cells[n].blocks, target.blocks, depth + 1);
          }
        items.push({ status: Status.Keep, block: c });
      } else {
        items.push(this.deleted(o), this.inserted(c));
      }
      if (depth === 0) yield;
    }
    for (; next < dels.length; next++) items.push(this.deleted(dels[next]));
    items.push(...added);
  }

  private findPair(dels: Block[], from: number, c: Block): number {
    const end = Math.min(dels.length, from + PAIR_WINDOW);
    for (let i = from; i < end; i++) if (this.pairs(dels[i], c)) return i;
    return -1;
  }

  private pairs(o: Block, c: Block): boolean {
    if (o.type !== c.type) return false;
    if (o.type === 'tbl') return true;
    if (o.type !== 'p' || c.type !== 'p') return false;
    const a = this.wordsOf(o, 'old');
    const b = this.wordsOf(c, 'cur');
    if (similarityBound(a, b) < SIMILAR) return false;
    return countsSimilarity(a, b) >= SIMILAR;
  }

  private counts = new WeakMap<Token[], WordCounts>();

  private wordsOf(p: Paragraph, side: Side): WordCounts {
    const tokens = this.tok.tokens(p, side);
    let counts = this.counts.get(tokens);
    if (!counts) {
      counts = wordCounts(tokens);
      this.counts.set(tokens, counts);
    }
    return counts;
  }

  private inserted(b: Block): Item {
    if (b.type === 'p') this.wrapAll(b, 'ins');
    else if (b.type === 'tbl') {
      for (const row of b.rows)
        row.trPr = withProp(row.trPr, 'trPr', 'ins', revisionElement('ins', this.author));
      for (const p of walkParagraphs([b])) this.wrapAll(p, 'ins');
    }
    return { status: b.type === 'p' ? Status.Ins : Status.Keep, block: b };
  }

  private deleted(b: Block): Item {
    if (b.type === 'p') return { status: Status.Del, block: this.old.paragraph(b) };
    if (b.type === 'tbl') return { status: Status.Keep, block: this.old.table(b) };
    // Content Word keeps as raw XML from the old version cannot be shown as a deletion; it is left out.
    return { status: Status.Keep, block: newParagraph() };
  }

  /**
   * Paragraph marks of whole inserted and deleted paragraphs, so that resolving every change joins
   * the right paragraphs: a deleted paragraph's mark is deleted, an inserted one's inserted. A
   * container's last paragraph has no mark to remove, so when the paragraphs after the last one that
   * stays are all removed, the mark of that last staying paragraph is the one marked instead.
   */
  private marks(items: Item[]) {
    let seg: Item[] = [];
    const end = () => {
      for (const name of ['del', 'ins'] as const) {
        const last = seg.length - 1;
        let live = last;
        while (live >= 0 && seg[live].status === name) live--;
        seg.forEach((x, i) => {
          if (x.status === name && i < last) this.mark(x.block as Paragraph, name);
        });
        if (live >= 0 && live < last) this.mark(seg[live].block as Paragraph, name);
      }
      seg = [];
    };
    for (const x of items) {
      if (x.block.type === 'p') seg.push(x);
      else end();
    }
    end();
  }

  private mark(p: Paragraph, name: 'ins' | 'del') {
    setPPr(p, setMark(p.pPr, name, this.author));
  }

  // ---- formatting ----

  /** Formatting differences of two blocks whose text is the same. */
  private formatKept(o: Block, c: Block) {
    if (o.type === 'p' && c.type === 'p') {
      if (runShape(o) !== runShape(c)) this.paragraph(o, c);
      else this.paraFormat(o, c);
    } else if (o.type === 'tbl' && c.type === 'tbl' && sameGrid(o, c)) {
      o.rows.forEach((row, r) =>
        row.cells.forEach((cell, n) => {
          const target = c.rows[r].cells[n].blocks;
          const len = Math.min(cell.blocks.length, target.length);
          for (let i = 0; i < len; i++) this.formatKept(cell.blocks[i], target[i]);
        })
      );
    }
  }

  private paraFormat(o: Paragraph, c: Paragraph) {
    if (paraKey(o.pPr) !== paraKey(c.pPr))
      setPPr(c, trackParaChange(o.pPr, c.pPr, this.author));
  }

  /**
   * A kept part of the current text split where the old text had other run properties, each piece
   * that differs carrying the old ones as a format change. Neighbouring pieces with the same change
   * share one properties element, so they read as one change.
   */
  private formatParts(part: Inline, old: Token, rel: number, out: Inline[]) {
    const len = part.kind === 'text' ? part.text.length : 1;
    const cuts: { from: number; to: number; rPr: Element | null }[] = [];
    let at = 0;
    let covered = 0;
    for (const pc of old.pieces) {
      const n = pc.end - pc.start;
      const lo = Math.max(at, rel);
      const hi = Math.min(at + n, rel + len);
      if (lo < hi) {
        cuts.push({ from: lo - rel, to: hi - rel, rPr: pc.inl.rPr });
        covered += hi - lo;
      }
      at += n;
    }
    if (covered !== len) {
      this.lastFormat = null;
      out.push(part);
      return;
    }
    const curKey = runKey(part.rPr);
    for (const cut of cuts) {
      const piece: Inline =
        part.kind === 'text' ? { ...part, text: part.text.slice(cut.from, cut.to) } : { ...part };
      const oldKey = runKey(cut.rPr);
      if (oldKey === curKey) this.lastFormat = null;
      else {
        const last = this.lastFormat;
        if (
          last &&
          last.oldKey === oldKey &&
          last.curKey === curKey &&
          last.wrap === part.wrap &&
          out[out.length - 1] === last.inl
        )
          piece.rPr = last.rPr;
        else piece.rPr = trackRunChange(cut.rPr, part.rPr, this.author);
        this.lastFormat = { oldKey, curKey, wrap: part.wrap, rPr: piece.rPr, inl: piece };
      }
      out.push(piece);
    }
  }

  private lastFormat: {
    oldKey: string;
    curKey: string;
    wrap: Wrap | null;
    rPr: Element | null;
    inl: Inline;
  } | null = null;

  // ---- paragraphs ----

  /** Compares two paired paragraphs word by word, changing `cur`'s inlines. */
  private paragraph(old: Paragraph, cur: Paragraph) {
    if (this.formatting) this.paraFormat(old, cur);
    const a = this.tok.tokens(old, 'old');
    const b = this.tok.tokens(cur, 'cur');
    const ops = regroup(
      diff(
        a.map(t => this.intern(t.key)),
        b.map(t => this.intern(t.key))
      ),
      b
    );
    if (ops.every(o => o[0] === OP_EQ) && (!this.formatting || runShape(old) === runShape(cur)))
      return;
    const inserted = new Set<number>();
    const kept = this.formatting ? new Int32Array(b.length).fill(-1) : null;
    const before = new Map<number, number[]>();
    const tail: number[] = [];
    let pending: number[] = [];
    for (const [kind, i, j] of ops) {
      if (kind === OP_DEL) {
        pending.push(i);
        continue;
      }
      if (kind === OP_INS) inserted.add(j);
      else if (kept) kept[j] = i;
      if (pending.length) before.set(j, pending);
      pending = [];
    }
    tail.push(...pending);

    const segs = new Map<Inline, { start: number; end: number; tok: number; rel: number }[]>();
    b.forEach((t, tok) => {
      let rel = 0;
      for (const pc of t.pieces) {
        const list = segs.get(pc.inl) ?? [];
        list.push({ start: pc.start, end: pc.end, tok, rel });
        segs.set(pc.inl, list);
        rel += pc.end - pc.start;
      }
    });
    const out: Inline[] = [];
    let insRun = null as InsRun | null;
    let delRun = null as Wrap | null;
    const started = new Set<number>();
    this.lastFormat = null;
    const emitOld = (list: number[]) => {
      insRun = null;
      for (const i of list) {
        for (const pc of a[i].pieces) {
          const made = this.old.inline(pc, (delRun ??= this.wrap('del', null)));
          if (made) out.push(made);
        }
      }
    };
    for (const inl of cur.inlines) {
      const list = segs.get(inl);
      if (!list) {
        out.push(inl);
        continue;
      }
      for (const s of list) {
        if (!started.has(s.tok)) {
          started.add(s.tok);
          const del = before.get(s.tok);
          if (del) emitOld(del);
        }
        const part: Inline =
          inl.kind === 'text' ? { ...inl, text: inl.text.slice(s.start, s.end) } : { ...inl };
        delRun = null;
        if (inserted.has(s.tok)) {
          if (insRun?.parent !== inl.wrap)
            insRun = { parent: inl.wrap, wrap: this.wrap('ins', inl.wrap) };
          part.wrap = insRun.wrap;
          out.push(part);
          continue;
        }
        insRun = null;
        if (kept && kept[s.tok] >= 0) this.formatParts(part, a[kept[s.tok]], s.rel, out);
        else out.push(part);
      }
    }
    emitOld(tail);
    cur.inlines = out;
  }

  /** Wraps every visible inline of a paragraph in one tracked insertion per hyperlink or control. */
  private wrapAll(p: Paragraph, name: 'ins') {
    let run = null as InsRun | null;
    for (const inl of p.inlines) {
      if (!inlineLength(inl) || isDeleted(inl.wrap)) continue;
      if (run?.parent !== inl.wrap) run = { parent: inl.wrap, wrap: this.wrap(name, inl.wrap) };
      inl.wrap = run.wrap;
    }
  }

  private wrap(name: 'ins' | 'del', parent: Wrap | null): Wrap {
    return { el: revisionElement(name, this.author), parent };
  }

  private intern(key: string): number {
    let n = this.keys.get(key);
    if (n === undefined) this.keys.set(key, (n = this.keys.size));
    return n;
  }
}
