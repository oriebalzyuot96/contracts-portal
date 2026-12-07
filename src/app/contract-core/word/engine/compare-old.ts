import { Block, Inline, inlineLength, newId, newParagraph, Paragraph, Table, TableCell, TableRow, Wrap } from './model';
import { clearMark, isDeleted, revisionElement } from './revisions';
import { child, withProp } from './xml';
import { CompareMedia, Piece } from './compare.types';
import { clone, cloneOrNull, rebind } from './compare-diff';

/** Copies of old content for the current document, marked deleted by the comparison's author. */
export class OldCopies {
  constructor(
    private readonly author: string,
    private readonly media: CompareMedia
  ) {}

  /** A deleted copy of an old paragraph, without its section break, bookmarks or comments. */
  paragraph(old: Paragraph): Paragraph {
    let pPr = old.pPr ? (old.pPr.cloneNode(true) as Element) : null;
    for (const name of ['sectPr', 'pPrChange'])
      if (child(pPr, name)) pPr = withProp(pPr, 'pPr', name, null);
    pPr = clearMark(clearMark(pPr, 'ins'), 'del');
    const p = newParagraph(pPr);
    const wrap = this.wrap('del', null);
    for (const inl of old.inlines) {
      if (isDeleted(inl.wrap) || !inlineLength(inl)) continue;
      const made = this.inline(
        { inl, start: 0, end: inl.kind === 'text' ? inl.text.length : 1 },
        wrap
      );
      if (made) p.inlines.push(made);
    }
    return p;
  }

  table(old: Table): Table {
    const cell = (c: TableCell): TableCell => {
      const blocks: Block[] = [];
      for (const b of c.blocks) {
        if (b.type === 'p') blocks.push(this.paragraph(b));
        else if (b.type === 'tbl') blocks.push(this.table(b));
      }
      if (!blocks.some(b => b.type === 'p')) blocks.push(newParagraph());
      return { shell: clone(c.shell), tcPr: cloneOrNull(c.tcPr), blocks };
    };
    const row = (r: TableRow): TableRow => ({
      shell: clone(r.shell),
      head: r.head.map(clone),
      trPr: withProp(
        withProp(cloneOrNull(r.trPr), 'trPr', 'ins', null),
        'trPr',
        'del',
        revisionElement('del', this.author)
      ),
      cells: r.cells.map(cell),
    });
    return {
      type: 'tbl',
      id: newId(),
      shell: clone(old.shell),
      tblPr: cloneOrNull(old.tblPr),
      tblGrid: cloneOrNull(old.tblGrid),
      rows: old.rows.map(row),
      wrap: null,
    };
  }

  /** The current document's copy of part of an old inline, marked deleted. */
  inline(pc: Piece, wrap: Wrap): Inline | null {
    const { inl } = pc;
    const rPr =
      inl.rPr && child(inl.rPr, 'rPrChange')
        ? withProp(inl.rPr, 'rPr', 'rPrChange', null)
        : cloneOrNull(inl.rPr);
    switch (inl.kind) {
      case 'text':
        return { kind: 'text', text: inl.text.slice(pc.start, pc.end), rPr, wrap };
      case 'tab':
        return { kind: 'tab', rPr, wrap };
      case 'break':
        return { kind: 'break', breakType: inl.breakType, rPr, wrap };
      case 'sym':
        return { ...inl, run: clone(inl.run), rPr, wrap };
      case 'image': {
        const pic = inl.relId ? this.media.adopt(inl.relId) : null;
        if (!pic || inl.shape || inl.group) return null;
        return {
          ...inl,
          run: rebind(inl.run, pic.relId),
          relId: pic.relId,
          src: pic.src,
          rPr,
          wrap,
        };
      }
      default:
        return null;
    }
  }

  wrap(name: 'ins' | 'del', parent: Wrap | null): Wrap {
    return { el: revisionElement(name, this.author), parent };
  }
}
