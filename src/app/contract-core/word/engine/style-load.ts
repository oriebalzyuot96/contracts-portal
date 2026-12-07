/**
 * Load styles from another Word file: its paragraph, character and table styles are copied into
 * this document's style sheet. A style with the same id stays as it is unless the copy is asked to
 * replace it. List links are dropped, since the other file's numbering does not come along.
 */
import type { DocxDocument } from './document';
import type { Editor } from './editor';
import { W_NS, childrenNamed, attr, kids } from './xml';

export interface StyleLoadResult {
  added: number;
  replaced: number;
  skipped: number;
}

const COPIED = new Set(['paragraph', 'character', 'table']);

function stripNumbering(style: Element) {
  for (const holder of kids(style).filter(c => c.localName === 'pPr'))
    for (const num of kids(holder).filter(c => c.localName === 'numPr')) num.remove();
}

/** Copies the other document's styles into the editor's document as one undo step. */
export function loadStyles(ed: Editor, other: DocxDocument, replace: boolean): StyleLoadResult {
  const result: StyleLoadResult = { added: 0, replaced: 0, skipped: 0 };
  const source = other.defs.styles?.documentElement;
  if (!source) return result;
  const copies = childrenNamed(source, 'style').filter(s => COPIED.has(attr(s, 'type') ?? ''));
  if (!copies.length) return result;
  ed.group(() =>
    ed.doc.editDefs(d => {
      const target = d.styles();
      const root = target.documentElement;
      for (const style of copies) {
        const id = attr(style, 'styleId');
        if (!id) continue;
        const existing = childrenNamed(root, 'style').find(s => attr(s, 'styleId') === id);
        if (existing && !replace) {
          result.skipped++;
          continue;
        }
        const clone = target.importNode(style, true) as Element;
        stripNumbering(clone);
        clone.removeAttributeNS(W_NS, 'default');
        if (existing) {
          clone.setAttributeNS(W_NS, 'w:default', existing.getAttributeNS(W_NS, 'default') ?? '');
          if (!existing.getAttributeNS(W_NS, 'default')) clone.removeAttributeNS(W_NS, 'default');
          existing.replaceWith(clone);
          result.replaced++;
        } else {
          root.appendChild(clone);
          result.added++;
        }
      }
    })
  );
  return result;
}
