/**
 * Repeating section content controls (w15:repeatingSection, [MS-DOCX] 2.6.2): a block-level control
 * whose content is a list of items, each one a block-level control of its own
 * (w15:repeatingSectionItem) holding the blocks that repeat.
 */
import { newControlId } from './content-controls';
import { type Block, type Wrap, duplicateBlock } from './model';
import { W_NS, child, kids, make } from './xml';

export const W15_NS = 'http://schemas.microsoft.com/office/word/2012/wordml';

function w15(name: string): Element {
  return make('x').ownerDocument.createElementNS(W15_NS, 'w15:' + name);
}

const holds = (w: Wrap, name: string): boolean =>
  w.el.localName === 'sdt' &&
  w.el.namespaceURI === W_NS &&
  kids(child(w.el, 'sdtPr')).some(c => c.localName === name && c.namespaceURI === W15_NS);

function sdtWith(kind: 'repeatingSection' | 'repeatingSectionItem', alias: string): Element {
  const sdt = make('sdt');
  const pr = make('sdtPr');
  if (alias) pr.appendChild(make('alias', { val: alias }));
  pr.append(make('id', { val: newControlId() }), w15(kind));
  sdt.append(pr, make('sdtContent'));
  return sdt;
}

/** A repeating section wrapper, and one item wrapper inside it, for the blocks that become its first item. */
export function newRepeatingSection(alias: string, parent: Wrap | null): Wrap {
  const section: Wrap = { el: sdtWith('repeatingSection', alias), parent };
  return { el: sdtWith('repeatingSectionItem', ''), parent: section };
}

/** The item a wrapper chain is in (the innermost one) and the section around it. */
export function repeatingItemOf(wrap: Wrap | null): { item: Wrap; section: Wrap } | null {
  for (let w = wrap; w; w = w.parent)
    if (holds(w, 'repeatingSectionItem') && w.parent && holds(w.parent, 'repeatingSection'))
      return { item: w, section: w.parent };
  return null;
}

const inside = (b: Block, wrap: Wrap): boolean => {
  for (let w = b.wrap; w; w = w.parent) if (w === wrap) return true;
  return false;
};

/** The blocks of the list that are in the item, with the index of the first. */
export function itemBlocks(list: Block[], item: Wrap): { blocks: Block[]; at: number } {
  const at = list.findIndex(b => inside(b, item));
  return { blocks: list.filter(b => inside(b, item)), at };
}

/** How many items the section has among the list's blocks. */
export function itemCount(list: Block[], section: Wrap): number {
  const seen = new Set<Wrap>();
  for (const b of list)
    for (let w = b.wrap; w; w = w.parent)
      if (w.parent === section && holds(w, 'repeatingSectionItem')) seen.add(w);
  return seen.size;
}

/** An empty copy of the item wrapper under the same section: same properties, a new id. */
function anotherItem(item: Wrap): Wrap {
  const el = item.el.cloneNode(true) as Element;
  child(child(el, 'sdtPr'), 'id')?.setAttributeNS(W_NS, 'w:val', newControlId());
  return { el, parent: item.parent };
}

/** Adds an item after the given one: copies of its blocks with new identities, under a new item wrapper. Returns the copies. */
export function addItem(list: Block[], item: Wrap): Block[] {
  const { blocks, at } = itemBlocks(list, item);
  if (at < 0) return [];
  const memo = new Map<Wrap, Wrap>([[item, anotherItem(item)]]);
  const rebuild = (w: Wrap | null): Wrap | null => {
    if (!w) return null;
    const known = memo.get(w);
    if (known) return known;
    const made: Wrap = { el: w.el, parent: rebuild(w.parent) };
    memo.set(w, made);
    return made;
  };
  const copies = blocks.map(b => {
    const copy = duplicateBlock(b);
    copy.wrap = rebuild(b.wrap);
    return copy;
  });
  list.splice(at + blocks.length, 0, ...copies);
  return copies;
}

/** Takes an item's blocks out of the list; false when it is the section's only item. */
export function removeItem(list: Block[], item: Wrap, section: Wrap): boolean {
  if (itemCount(list, section) < 2) return false;
  const { blocks } = itemBlocks(list, item);
  for (const b of blocks) list.splice(list.indexOf(b), 1);
  return true;
}
