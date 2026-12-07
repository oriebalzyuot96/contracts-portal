import { Block, Inline, ObjectInline, objectShapes, Paragraph, Table, Wrap } from './model';
import { child, make, W14_NS, W_NS, XML_NS } from './xml';
import { TaskSlicer } from '../core/utils/schedule.util';

/** Writes the model back to WordprocessingML, regrouping runs under their original wrappers. */
export function writeBlocks(blocks: Block[], parent: Element | DocumentFragment) {
  groupByWrap(blocks, b => b.wrap, parent, [], writeBlock);
}

/** Blocks written per step of writeBlocksSliced. */
const BLOCKS_PER_STEP = 200;

/** writeBlocks for a long body, in slices: wrappers left open by one step carry on into the next. */
export async function writeBlocksSliced(
  blocks: Block[],
  parent: Element | DocumentFragment,
  slicer: TaskSlicer
): Promise<void> {
  const open: { wrap: Wrap; slot: Element }[] = [];
  for (let i = 0; i < blocks.length; i += BLOCKS_PER_STEP) {
    if (slicer.due()) await slicer.next();
    groupByWrap(blocks.slice(i, i + BLOCKS_PER_STEP), b => b.wrap, parent, open, writeBlock);
  }
}

function writeBlock(b: Block, target: Element | DocumentFragment) {
  if (b.type === 'p') target.appendChild(writeParagraph(b, target.ownerDocument));
  else if (b.type === 'tbl') target.appendChild(writeTable(b));
  else target.appendChild(b.el.cloneNode(true));
}

function groupByWrap<T>(
  items: T[],
  wrapOf: (item: T) => Wrap | null,
  parent: Element | DocumentFragment,
  open: { wrap: Wrap; slot: Element }[],
  emit: (item: T, target: Element | DocumentFragment) => void
) {
  for (const item of items) {
    const chain: Wrap[] = [];
    for (let w = wrapOf(item); w; w = w.parent) chain.unshift(w);
    let common = 0;
    while (common < open.length && common < chain.length && open[common].wrap === chain[common])
      common++;
    open.length = common;
    for (let i = common; i < chain.length; i++) {
      const outer = open.length ? open[open.length - 1].slot : parent;
      const copy = chain[i].el.cloneNode(true) as Element;
      outer.appendChild(copy);
      open.push({ wrap: chain[i], slot: child(copy, 'sdtContent') ?? copy });
    }
    emit(item, open.length ? open[open.length - 1].slot : parent);
  }
}

function isTrackedDeletion(wrap: Wrap | null) {
  for (let w = wrap; w; w = w.parent) if (w.el.localName === 'del') return true;
  return false;
}

/**
 * A new w: element made in the document it will be appended to, so appending it, and property
 * copies from that document into it, never moves nodes between documents.
 */
function makeIn(doc: Document | null, name: string, attrs?: Record<string, string>): Element {
  if (!doc) return make(name, attrs);
  const el = doc.createElementNS(W_NS, 'w:' + name);
  for (const [k, v] of Object.entries(attrs ?? {})) el.setAttributeNS(W_NS, 'w:' + k, v);
  return el;
}

function newRun(rPr: Element | null, doc: Document | null): Element {
  const r = makeIn(doc, 'r');
  if (rPr) r.appendChild(rPr.cloneNode(true));
  return r;
}

function writeInline(i: Inline, target: Element | DocumentFragment) {
  const doc = target.ownerDocument;
  switch (i.kind) {
    case 'text': {
      const r = newRun(i.rPr, doc);
      const t = makeIn(doc, isTrackedDeletion(i.wrap) ? 'delText' : 't');
      t.textContent = i.text;
      if (/^\s|\s$|\s\s|\t/.test(i.text)) t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
      r.appendChild(t);
      target.appendChild(r);
      break;
    }
    case 'tab': {
      const r = newRun(i.rPr, doc);
      r.appendChild(makeIn(doc, 'tab'));
      target.appendChild(r);
      break;
    }
    case 'break': {
      const r = newRun(i.rPr, doc);
      r.appendChild(
        i.breakType !== 'line'
          ? makeIn(doc, 'br', { type: i.breakType })
          : i.clear
            ? makeIn(doc, 'br', { type: 'textWrapping', clear: i.clear })
            : makeIn(doc, 'br')
      );
      target.appendChild(r);
      break;
    }
    case 'image':
    case 'anchor': {
      target.appendChild(objectRun(i));
      break;
    }
    case 'sym':
      target.appendChild(i.run.cloneNode(true));
      break;
    case 'hidden':
      target.appendChild(i.el.cloneNode(true));
      break;
  }
}

const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';

/**
 * The run of a drawing with the current text of its text boxes. Each branch of mc:AlternateContent
 * (or the run itself) holds one w:txbxContent per text box, in the order of the object's shapes.
 */
export function objectRun(i: ObjectInline): Element {
  const run = i.run.cloneNode(true) as Element;
  const shapes = objectShapes(i).filter(s => s.blocks);
  if (!shapes.some(s => s.dirty)) return run;
  const branches = Array.from(
    run.getElementsByTagNameNS(MC_NS, 'AlternateContent')[0]?.children ?? [run]
  );
  for (const b of branches) {
    const boxes = Array.from(b.getElementsByTagNameNS(W_NS, 'txbxContent')).filter(
      x => !hasBoxAbove(x)
    );
    boxes.forEach((box, k) => {
      const s = shapes.length === 1 ? shapes[0] : boxes.length === shapes.length ? shapes[k] : null;
      if (!s?.dirty || !s.blocks) return;
      while (box.firstChild) box.removeChild(box.firstChild);
      writeBlocks(s.blocks, box);
    });
  }
  return run;
}

function hasBoxAbove(el: Element): boolean {
  for (let p = el.parentElement; p; p = p.parentElement)
    if (p.localName === 'txbxContent' && p.namespaceURI === W_NS) return true;
  return false;
}

function writeParagraph(p: Paragraph, doc: Document | null): Element {
  const el = p.shell ? (p.shell.cloneNode(false) as Element) : makeIn(doc, 'p');
  if (p.pPr) el.appendChild(p.pPr.cloneNode(true));
  groupByWrap(p.inlines, i => i.wrap, el, [], writeInline);
  return el;
}

function writeTable(t: Table): Element {
  const el = t.shell.cloneNode(false) as Element;
  if (t.tblPr) el.appendChild(t.tblPr.cloneNode(true));
  if (t.tblGrid) el.appendChild(t.tblGrid.cloneNode(true));
  for (const row of t.rows) {
    const tr = row.shell.cloneNode(false) as Element;
    for (const h of row.head) tr.appendChild(h.cloneNode(true));
    if (row.trPr) tr.appendChild(row.trPr.cloneNode(true));
    for (const cell of row.cells) {
      const tc = cell.shell.cloneNode(false) as Element;
      if (cell.tcPr) tc.appendChild(cell.tcPr.cloneNode(true));
      writeBlocks(cell.blocks, tc);
      tr.appendChild(tc);
    }
    el.appendChild(tr);
  }
  return el;
}

/** A w:p copy for a new paragraph must not reuse the unique w14:paraId of its source. */
export function freshShell(shell: Element | null): Element | null {
  if (!shell) return null;
  const copy = shell.cloneNode(false) as Element;
  copy.removeAttributeNS(W14_NS, 'paraId');
  copy.removeAttributeNS(W14_NS, 'textId');
  return copy;
}
