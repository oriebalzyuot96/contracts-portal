/** The document outline (bookmarks, ISO 32000-1 12.3.3): read the tree and write a new one. */
import type { PdfDocument } from '../document';
import { rgb } from '../graphics';
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfString,
  type PdfObject,
} from '../objects';
import { buildDestination, namedDestinationMap, resolveDestination } from './destinations';
import type { OutlineInput, OutlineItem, OutlineReadResult } from '../types/interactive-outlines.types';
import { assertSafeUri, isSafeUri, pageIndexByObject, textOf } from './shared';
import { INTERACTIVE_LIMITS } from '../constants/interactive-2.constants';
import type { Built } from '../models/interactive-built.model';

/** Reads the outline tree; cycles through /First or /Next are cut, never followed twice. */
export function readOutline(doc: PdfDocument): OutlineReadResult {
  const root = doc.catalog.lookupMaybe('Outlines', PdfDict);
  const result: OutlineReadResult = { items: [], truncated: false };
  if (!root) return result;
  const pages = pageIndexByObject(doc);
  const named = namedDestinationMap(doc);
  const seen = new Set<PdfDict>([root]);
  let count = 0;

  const readLevel = (first: PdfObject | undefined, depth: number, into: OutlineItem[]) => {
    if (depth > INTERACTIVE_LIMITS.maxTreeDepth) {
      if (first !== undefined) result.truncated = true;
      return;
    }
    let node = doc.context.lookupMaybe(first, PdfDict);
    while (node) {
      if (seen.has(node) || ++count > INTERACTIVE_LIMITS.maxOutlineItems) {
        result.truncated = true;
        return;
      }
      seen.add(node);
      const item = readItem(doc, node, pages, named);
      into.push(item);
      readLevel(node.get('First'), depth + 1, item.children);
      node = node.lookupMaybe('Next', PdfDict);
    }
  };
  readLevel(root.get('First'), 0, result.items);
  return result;
}

function readItem(
  doc: PdfDocument,
  node: PdfDict,
  pages: Map<number, number>,
  named: Map<string, PdfObject>
): OutlineItem {
  const flags = node.number('F') ?? 0;
  const c = node.lookupMaybe('C', PdfArray)?.asNumbers();
  const item: OutlineItem = {
    title: textOf(node.lookup('Title')) ?? '',
    bold: (flags & 2) !== 0,
    italic: (flags & 1) !== 0,
    open: (node.number('Count') ?? 0) > 0,
    children: [],
  };
  if (c && c.length === 3 && c.every(Number.isFinite)) item.color = rgb(c[0], c[1], c[2]);
  if (node.has('Dest')) item.destination = resolveDestination(doc, node.get('Dest'), pages, named);
  const action = node.lookupMaybe('A', PdfDict);
  if (action) {
    const type = action.name('S');
    if (type === 'GoTo') item.destination = resolveDestination(doc, action.get('D'), pages, named);
    else if (type === 'URI') {
      item.url = textOf(action.lookup('URI'));
      if (item.url !== undefined && !isSafeUri(item.url)) item.unsafeUrl = true;
    } else if (type) item.action = type;
  }
  return item;
}
/** Replaces the outline with these items (an empty list removes it). */
export function setOutline(doc: PdfDocument, items: readonly OutlineInput[]): void {
  if (!items.length) {
    doc.catalog.delete('Outlines');
    return;
  }
  const context = doc.context;
  const rootRef = context.nextRef();
  const root = context.obj({ Type: 'Outlines' });

  const buildLevel = (inputs: readonly OutlineInput[], parent: PdfRef, depth: number): Built[] => {
    if (depth > INTERACTIVE_LIMITS.maxTreeDepth)
      throw new RangeError('The outline is nested too deeply');
    const built = inputs.map(input => {
      const ref = context.nextRef();
      const dict = context.obj({ Title: PdfString.of(input.title), Parent: parent });
      if (input.url) assertSafeUri(input.url);
      if (input.url) dict.set('A', context.obj({ S: 'URI', URI: PdfString.of(input.url) }));
      else if (input.destination)
        dict.set(
          'Dest',
          'name' in input.destination
            ? PdfString.of(input.destination.name)
            : buildDestination(doc, input.destination)
        );
      if (input.color)
        dict.set('C', context.obj([input.color.red, input.color.green, input.color.blue]));
      const flags = (input.italic ? 1 : 0) | (input.bold ? 2 : 0);
      if (flags) dict.set('F', PdfNumber.of(flags));
      const children = buildLevel(input.children ?? [], ref, depth + 1);
      let visible = 0;
      for (let i = 0; i < children.length; i++)
        visible += 1 + (input.children![i].open ? children[i].visible : 0);
      if (children.length) {
        link(children);
        dict.set('First', children[0].ref);
        dict.set('Last', children[children.length - 1].ref);
        dict.set('Count', PdfNumber.of(input.open ? visible : -visible));
      }
      context.assign(ref, dict);
      return { ref, dict, visible };
    });
    return built;
  };

  const link = (level: Built[]) => {
    level.forEach((item, i) => {
      if (i > 0) item.dict.set('Prev', level[i - 1].ref);
      if (i + 1 < level.length) item.dict.set('Next', level[i + 1].ref);
    });
  };

  const top = buildLevel(items, rootRef, 0);
  link(top);
  let total = 0;
  top.forEach((item, i) => (total += 1 + (items[i].open ? item.visible : 0)));
  root.set('First', top[0].ref);
  root.set('Last', top[top.length - 1].ref);
  root.set('Count', PdfNumber.of(total));
  context.assign(rootRef, root);
  doc.catalog.set('Outlines', rootRef);
  if (!doc.catalog.has('PageMode')) doc.catalog.set('PageMode', PdfName.of('UseOutlines'));
}
