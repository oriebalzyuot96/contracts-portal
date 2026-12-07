import { Block, Inline, Paragraph } from './model';
import { isDeleted } from './revisions';
import { CompareMedia, Piece, Token } from './compare.types';
import { WORD } from './compare-diff';

export type Side = 'old' | 'cur';

/**
 * The comparison's view of paragraph text: words, spaces and single punctuation marks, with tabs,
 * breaks, symbols and inline pictures as tokens of their own. Text already deleted is left out.
 */
export class CompareTokens {
  private cache = new WeakMap<Paragraph, Token[]>();

  constructor(private readonly media: CompareMedia) {}

  /** A key equal for blocks with the same visible content, built without splitting into words. */
  blockKey(b: Block, side: Side): string {
    if (b.type === 'p') return this.paraKey(b, side);
    if (b.type === 'tbl') {
      const rows = b.rows.map(r =>
        r.cells.map(c => c.blocks.map(x => this.blockKey(x, side)).join('\u0002')).join('\u0003')
      );
      return 't\u0000' + rows.join('\u0004');
    }
    return 'r\u0000' + b.el.localName + '\u0001' + (b.el.textContent ?? '');
  }

  private paraKey(p: Paragraph, side: Side): string {
    let key = 'p\u0000';
    for (const inl of p.inlines) {
      if (isDeleted(inl.wrap)) continue;
      if (inl.kind === 'text') key += inl.text;
      else {
        const atom = this.atomKey(inl, side);
        if (atom !== null) key += '\u0000' + atom + '\u0001';
      }
    }
    return key;
  }

  /** The tokens of a paragraph; a word may span runs of different formatting. */
  tokens(p: Paragraph, side: Side): Token[] {
    const hit = this.cache.get(p);
    if (hit) return hit;
    const out: Token[] = [];
    let buf: Piece[] = [];
    const flush = () => {
      if (!buf.length) return;
      const text = buf.map(pc => (pc.inl as { text: string }).text).join('');
      const bounds: number[] = [];
      let at = 0;
      for (const pc of buf) bounds.push((at += pc.end));
      let first = 0;
      for (const m of text.matchAll(WORD)) {
        const s = m.index;
        const e = s + m[0].length;
        const pieces: Piece[] = [];
        while (first < buf.length && bounds[first] <= s) first++;
        for (let i = first; i < buf.length; i++) {
          const base = i ? bounds[i - 1] : 0;
          if (base >= e) break;
          const lo = Math.max(s, base);
          const hi = Math.min(e, bounds[i]);
          if (lo < hi) pieces.push({ inl: buf[i].inl, start: lo - base, end: hi - base });
        }
        out.push({ key: m[0], pieces });
      }
      buf = [];
    };
    for (const inl of p.inlines) {
      if (isDeleted(inl.wrap)) continue;
      if (inl.kind === 'text') {
        if (inl.text) buf.push({ inl, start: 0, end: inl.text.length });
        continue;
      }
      const key = this.atomKey(inl, side);
      if (key === null) continue;
      flush();
      out.push({ key, pieces: [{ inl, start: 0, end: 1 }] });
    }
    flush();
    this.cache.set(p, out);
    return out;
  }

  private atomKey(inl: Inline, side: Side): string | null {
    switch (inl.kind) {
      case 'tab':
        return '\t';
      case 'break':
        return `\u0000br:${inl.breakType}`;
      case 'sym':
        return `\u0000sym:${inl.display}`;
      case 'image':
        if (inl.relId && !inl.shape && !inl.group)
          return `\u0000pic:${side === 'old' ? this.media.oldKey(inl.relId) : this.media.curKey(inl.relId)}`;
        return `\u0000obj:${inl.shape?.geom ?? ''}:${inl.widthPx}x${inl.heightPx}`;
      default:
        return null;
    }
  }
}
