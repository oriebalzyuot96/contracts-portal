/**
 * Decides the order of objects in a linearized file (ISO 32000-1 F.3): the first page and what it
 * uses, then every other page with the objects only it uses, then objects several pages share,
 * then everything else (page tree, outlines, structure tree, document information).
 */
import type { PdfContext } from '../context';
import type { PdfDocument } from '../document';
import { PdfArray, PdfDict, PdfRef, PdfStream, type PdfObject } from '../objects';
import type { LinearPlan } from '../models/linearize-linear-plan.model';
function childRefs(object: PdfObject, into: PdfObject[]): void {
  if (object instanceof PdfStream) object = object.dict;
  if (object instanceof PdfDict) {
    for (const [, value] of object.rawEntries())
      if (value instanceof PdfRef || value instanceof PdfDict || value instanceof PdfArray)
        into.push(value);
  } else if (object instanceof PdfArray) {
    for (let i = 0; i < object.size(); i++) {
      const value = object.get(i)!;
      if (value instanceof PdfRef || value instanceof PdfDict || value instanceof PdfArray)
        into.push(value);
    }
  }
}

/** Objects reachable from `start` (itself first), depth first, not entering anything in `stop`. */
export function closure(
  context: PdfContext,
  start: number,
  stop: ReadonlySet<number>,
  exists: (objectNumber: number) => boolean
): number[] {
  const order: number[] = [start];
  const seen = new Set<number>([start]);
  const stack: PdfObject[] = [];
  const pushChildren = (object: PdfObject | undefined) => {
    if (object === undefined) return;
    const children: PdfObject[] = [];
    childRefs(object, children);
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
  };
  pushChildren(context.getObject(start));
  while (stack.length) {
    const item = stack.pop()!;
    if (!(item instanceof PdfRef)) {
      pushChildren(item);
      continue;
    }
    const n = item.objectNumber;
    if (seen.has(n) || stop.has(n) || !exists(n)) continue;
    seen.add(n);
    order.push(n);
    pushChildren(context.getObject(n));
  }
  return order;
}

/** Numbers of the page tree's inner nodes. */
function pageTreeNodes(context: PdfContext, root: PdfObject | undefined): Set<number> {
  const nodes = new Set<number>();
  const stack = [root];
  while (stack.length) {
    const ref = stack.pop();
    if (!(ref instanceof PdfRef) || nodes.has(ref.objectNumber)) continue;
    const dict = context.lookupMaybe(ref, PdfDict);
    const kids = dict?.lookupMaybe('Kids', PdfArray);
    if (!dict || dict.name('Type') === 'Page' || !kids) continue;
    nodes.add(ref.objectNumber);
    stack.push(...kids.asArray());
  }
  return nodes;
}

/** Where a walk from a page stops: every page, the page tree, the catalog and the document information. */
export function pageWalkStops(doc: PdfDocument): Set<number> {
  const context = doc.context;
  const info = context.trailerInfo;
  const stop = new Set<number>(doc.getPages().map(page => page.ref.objectNumber));
  if (info.Root instanceof PdfRef) stop.add(info.Root.objectNumber);
  if (info.Info instanceof PdfRef) stop.add(info.Info.objectNumber);
  for (const n of pageTreeNodes(context, doc.catalog.get('Pages'))) stop.add(n);
  return stop;
}

/**
 * Plans the order of `objects` (every object to write, by number). Walking from a page stops at
 * other pages, the page tree, the catalog and the document information, so links and form fields
 * that point elsewhere do not pull other pages' objects in.
 */
export function planLinearization(doc: PdfDocument, objects: ReadonlySet<number>): LinearPlan {
  const context = doc.context;
  const catalog = (context.trailerInfo.Root as PdfRef).objectNumber;
  const pageNumbers = doc.getPages().map(page => page.ref.objectNumber);
  const stop = pageWalkStops(doc);
  const exists = (n: number) => objects.has(n);
  const uses = pageNumbers.map(n => closure(context, n, stop, exists));
  const userCount = new Map<number, number>();
  for (const list of uses) for (const n of list) userCount.set(n, (userCount.get(n) ?? 0) + 1);
  const sharedUse = new Set([...userCount].filter(([, count]) => count > 1).map(([n]) => n));
  const placed = new Set<number>([catalog]);
  const firstPage = uses[0].filter(n => !placed.has(n));
  firstPage.forEach(n => placed.add(n));
  if (doc.catalog.name('PageMode') === 'UseOutlines') {
    const outlines = doc.catalog.get('Outlines');
    if (
      outlines instanceof PdfRef &&
      objects.has(outlines.objectNumber) &&
      !placed.has(outlines.objectNumber)
    ) {
      for (const n of closure(context, outlines.objectNumber, stop, exists))
        if (!placed.has(n) && !userCount.has(n)) {
          firstPage.push(n);
          placed.add(n);
        }
    }
  }
  const pages: number[][] = [];
  for (let i = 1; i < uses.length; i++) {
    const own = uses[i].filter(n => !placed.has(n) && (n === pageNumbers[i] || !sharedUse.has(n)));
    own.forEach(n => placed.add(n));
    pages.push(own);
  }
  const shared: number[] = [];
  for (const list of uses.slice(1))
    for (const n of list)
      if (!placed.has(n)) {
        shared.push(n);
        placed.add(n);
      }
  const other = [...objects].filter(n => !placed.has(n)).sort((a, b) => a - b);
  return { catalog, firstPage, pages, shared, other, uses, sharedUse };
}
