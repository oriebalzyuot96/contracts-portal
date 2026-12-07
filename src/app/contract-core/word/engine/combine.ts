/**
 * Word's Review > Combine: another version of the document is compared with this one and its
 * differences come in as tracked changes by that version's author, so accepting all of them gives
 * the other version and rejecting all of them keeps this one.
 *
 * The compare engine keeps its second document and records the first one's differences, so it
 * runs with the other version first; the insertions and deletions it writes are then swapped,
 * which keeps this document's own paragraphs, styles and pictures wherever the two agree.
 */
import type { DocxDocument } from './document';
import { Block, Paragraph, paragraphText, walkParagraphs, Wrap, setPPr } from './model';
import { childrenNamed, make, W_NS, withProp } from './xml';
import { CombineGap } from './combine.enum';

export { CombineGap };

const OFFICE_NS = 'urn:schemas-microsoft-com:office:office';

const SWAP: Record<string, string> = { ins: 'del', del: 'ins' };

function swapped(el: Element, author: string): Element {
  const out = make(SWAP[el.localName]);
  for (const a of Array.from(el.attributes)) {
    if (a.namespaceURI === W_NS && a.localName === 'author') continue;
    if (a.namespaceURI) out.setAttributeNS(a.namespaceURI, a.name, a.value);
    else out.setAttribute(a.name, a.value);
  }
  out.setAttributeNS(W_NS, 'w:author', author);
  return out;
}

const marked = (el: Element | null, marker: string) =>
  !!el && el.localName in SWAP && el.getAttributeNS(W_NS, 'author') === marker;

/** Swaps the insertions and deletions written under `marker` and gives them to `author`, in place. */
export function swapRevisions(blocks: Block[], marker: string, author: string): number {
  let n = 0;
  const seen = new Set<Wrap>();
  const mark = (rPr: Element | null): Element | null => {
    const found = [...childrenNamed(rPr, 'ins'), ...childrenNamed(rPr, 'del')].filter(e =>
      marked(e, marker)
    );
    if (!found.length) return rPr;
    const copy = rPr!.cloneNode(true) as Element;
    for (const e of [...childrenNamed(copy, 'ins'), ...childrenNamed(copy, 'del')])
      if (marked(e, marker)) copy.replaceChild(swapped(e, author), e);
    // CT_ParaRPr and CT_TrPr keep w:ins before w:del.
    const ins = childrenNamed(copy, 'ins')[0];
    const del = childrenNamed(copy, 'del')[0];
    if (ins && del && del.compareDocumentPosition(ins) & Node.DOCUMENT_POSITION_FOLLOWING)
      copy.insertBefore(ins, del);
    n += found.length;
    return copy;
  };
  const tables = (list: Block[]) => {
    for (const b of list) {
      if (b.type !== 'tbl') continue;
      for (const r of b.rows) {
        r.trPr = mark(r.trPr);
        for (const c of r.cells) tables(c.blocks);
      }
    }
  };
  tables(blocks);
  for (const p of walkParagraphs(blocks)) {
    const rPr = mark(childrenNamed(p.pPr, 'rPr')[0] ?? null);
    if (rPr !== (childrenNamed(p.pPr, 'rPr')[0] ?? null))
      setPPr(p, withProp(p.pPr, 'pPr', 'rPr', rPr));
    for (const inl of p.inlines) {
      for (let w = inl.wrap; w; w = w.parent) {
        if (seen.has(w) || !marked(w.el, marker)) continue;
        seen.add(w);
        w.el = swapped(w.el, author);
        n++;
      }
    }
  }
  return n;
}

const storyText = (blocks: Block[]) =>
  [...walkParagraphs(blocks)]
    .map((p: Paragraph) => paragraphText(p))
    .join('\n')
    .trim();

/**
 * Removes the embedded-object data (o:OLEObject) from the other version's runs, keeping each
 * object's preview picture: the embedded part is not copied into this package, so a reference to it
 * would dangle. Returns how many objects were dropped.
 */
export function dropEmbeddedObjects(blocks: Block[]): number {
  let n = 0;
  for (const p of walkParagraphs(blocks))
    for (const i of p.inlines) {
      if (!('run' in i)) continue;
      for (const ole of [...i.run.getElementsByTagNameNS(OFFICE_NS, 'OLEObject')]) {
        ole.remove();
        n++;
      }
    }
  return n;
}

/** Parts of the other version whose differences tracked changes in the body cannot show. */
export function combineGaps(
  cur: DocxDocument,
  other: DocxDocument,
  unshownPictures: number,
  droppedObjects = 0
): CombineGap[] {
  const gaps: CombineGap[] = [];
  const parts = (d: DocxDocument) =>
    [...d.headers.values()]
      .map(h => storyText(h.blocks))
      .sort()
      .join('\n');
  if (parts(cur) !== parts(other)) gaps.push(CombineGap.Headers);
  const notes = (d: DocxDocument) => [...d.notes.values()].map(x => storyText(x.blocks)).join('\n');
  if (notes(cur) !== notes(other)) gaps.push(CombineGap.Notes);
  const comments = new Set(cur.comments.map(c => c.text));
  if (other.comments.some(c => !comments.has(c.text))) gaps.push(CombineGap.Comments);
  if (unshownPictures) gaps.push(CombineGap.Pictures);
  if (droppedObjects) gaps.push(CombineGap.Objects);
  return gaps;
}
