/**
 * The page tree: read once into a flat list (cycles and absurd depth cut off), and written back
 * from the list as a flat node or, for big documents, two levels of at most 128 kids.
 */
import type { PdfContext } from './context';
import { PageTreeIssue } from './enums/page-tree-issue.enum';
import { PDF_LIMITS } from './constants/limits.constants';
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNull,
  PdfNumber,
  PdfRef,
  PdfStream,
  type PdfObject,
} from './objects';
import type { PdfPage } from './page';
import type { DroppedPageEntry, PageTreeLeaf, PageTreeReading } from './types/page-tree.types';
import { INHERITED_KEYS } from './constants/page-tree.constants';

const FANOUT = 128;

/** The attributes a page inherits from its tree and does not set itself. */
export function inheritedAttributes(page: PdfPage): Map<string, PdfObject> {
  const inherited = new Map<string, PdfObject>();
  for (const key of INHERITED_KEYS) {
    if (page.node.has(key)) continue;
    const value = page.getInheritable(key);
    if (value !== undefined) inherited.set(key, value);
  }
  return inherited;
}

/** The leaves of the page tree under `root`, in order, as reference and dictionary. */
export function readPageTree(context: PdfContext, root: PdfObject | undefined): PageTreeLeaf[] {
  return [...inspectPageTree(context, root).pages];
}

/**
 * Reads the page tree and says how it differs from what the file declares: /Kids entries that
 * are missing, not pages, direct objects, repeated or too deep are dropped, and a /Count that
 * disagrees with the pages found marks the tree as needing a rewrite. A dictionary with no
 * /Type and no /Kids is taken as a page, as viewers do.
 */
export function inspectPageTree(context: PdfContext, root: PdfObject | undefined): PageTreeReading {
  const pages: PageTreeLeaf[] = [];
  const dropped: DroppedPageEntry[] = [];
  const seen = new Set<number>();
  let countsDisagree = false;
  const drop = (issue: PageTreeIssue, item: PdfObject | undefined): number => {
    dropped.push({
      objectNumber: item instanceof PdfRef ? item.objectNumber : undefined,
      position: pages.length + dropped.length + 1,
      issue,
    });
    return 0;
  };
  const visit = (item: PdfObject | undefined, depth: number, isRoot: boolean): number => {
    if (!(item instanceof PdfRef)) return isRoot ? 0 : drop(PageTreeIssue.NotAReference, item);
    if (depth > PDF_LIMITS.maxPageTreeDepth) return drop(PageTreeIssue.TooDeep, item);
    if (seen.has(item.objectNumber)) return drop(PageTreeIssue.Repeated, item);
    seen.add(item.objectNumber);
    const dict = context.lookupMaybe(item, PdfDict);
    if (!dict) {
      if (isRoot) return 0;
      const target = context.lookup(item);
      const missing = target === undefined || target === PdfNull;
      return drop(missing ? PageTreeIssue.Missing : PageTreeIssue.NotAPage, item);
    }
    const kids = dict.lookupMaybe('Kids', PdfArray);
    const type = dict.name('Type');
    if (type === 'Pages' || (type !== 'Page' && kids)) {
      let found = 0;
      for (let i = 0; kids && i < kids.size(); i++) found += visit(kids.get(i), depth + 1, false);
      if (dict.lookupMaybe('Count', PdfNumber)?.value !== found) countsDisagree = true;
      return found;
    }
    if (type !== undefined && type !== 'Page')
      return isRoot ? 0 : drop(PageTreeIssue.NotAPage, item);
    pages.push({ ref: item, node: dict });
    return 1;
  };
  visit(root, 0, true);
  if (!dropped.length && !countsDisagree) return { pages, repair: null };
  const rootCount = context.lookupMaybe(root, PdfDict)?.lookupMaybe('Count', PdfNumber)?.value;
  const declaredCount =
    rootCount !== undefined && Number.isInteger(rootCount) && rootCount >= 0
      ? rootCount
      : undefined;
  const lostPages = dropped.map(entry => entry.position);
  const known = pages.length + dropped.length;
  for (let page = known + 1; declaredCount !== undefined && page <= declaredCount; page++)
    lostPages.push(page);
  return { pages, repair: { declaredCount, readableCount: pages.length, dropped, lostPages } };
}

/**
 * Writes the page list under the catalog's root page node. Inherited attributes move onto the
 * pages first, since the intermediate nodes that held them are replaced.
 */
export function writePageTree(
  context: PdfContext,
  catalog: PdfDict,
  pages: readonly PdfPage[]
): void {
  const pagesRef = catalog.get('Pages');
  let root = context.lookupMaybe(pagesRef, PdfDict);
  let rootRef = pagesRef instanceof PdfRef ? pagesRef : undefined;
  if (!root || !rootRef) {
    root = context.obj({ Type: 'Pages' });
    rootRef = context.register(root);
    catalog.set('Pages', rootRef);
  }
  const shared = new Map<PdfObject, PdfObject>();
  for (const page of pages) {
    for (const [key, value] of inheritedAttributes(page)) {
      let own = value;
      if (value instanceof PdfDict) {
        own = shared.get(value) ?? context.register(value);
        shared.set(value, own);
      } else if (value instanceof PdfArray) {
        own = context.obj(value.asArray());
      }
      page.node.set(key, own);
    }
  }
  for (const key of INHERITED_KEYS) root.delete(key);
  const kids = new PdfArray(context);
  if (pages.length <= FANOUT) {
    for (const page of pages) {
      page.node.set('Parent', rootRef);
      kids.push(page.ref);
    }
  } else {
    for (let i = 0; i < pages.length; i += FANOUT) {
      const group = pages.slice(i, i + FANOUT);
      const nodeRef = context.nextRef();
      for (const page of group) page.node.set('Parent', nodeRef);
      context.assign(
        nodeRef,
        context.obj({
          Type: 'Pages',
          Parent: rootRef,
          Count: group.length,
          Kids: group.map(p => p.ref),
        })
      );
      kids.push(nodeRef);
    }
  }
  root.set('Type', PdfName.of('Pages'));
  root.set('Kids', kids);
  root.set('Count', PdfNumber.of(pages.length));
  context.markDirty(rootRef.objectNumber);
}

/**
 * Drops pages taken out of the document: every reference to them (outline and link
 * destinations, annotations' /P, structure elements' /Pg) becomes null, and the page objects
 * are deleted, so a full save carries nothing of a removed or replaced page.
 */
export function detachPages(context: PdfContext, pageNumbers: readonly number[]): void {
  const removed = new Set(pageNumbers);
  const isRemoved = (value: PdfObject | undefined) =>
    value instanceof PdfRef && removed.has(value.objectNumber);
  const seen = new Set<number>();
  const stack: PdfObject[] = [context.trailerInfo.Root, context.trailerInfo.Info].filter(
    (r): r is PdfObject => r !== undefined
  );
  while (stack.length) {
    const object = stack.pop()!;
    if (object instanceof PdfRef) {
      if (seen.has(object.objectNumber) || removed.has(object.objectNumber)) continue;
      seen.add(object.objectNumber);
      const target = context.getObject(object.objectNumber);
      if (target) stack.push(target);
    } else if (object instanceof PdfDict) {
      for (const [key, value] of object.rawEntries()) {
        if (isRemoved(value)) object.set(key, PdfNull);
        else stack.push(value);
      }
    } else if (object instanceof PdfArray) {
      for (let i = 0; i < object.size(); i++) {
        const value = object.get(i)!;
        if (isRemoved(value)) object.set(i, PdfNull);
        else stack.push(value);
      }
    } else if (object instanceof PdfStream) {
      stack.push(object.dict);
    }
  }
  for (const objectNumber of removed)
    context.delete(context.ref(objectNumber, context.generationOf(objectNumber)));
}

/**
 * A copy of a page within its own document: content and resources shared, annotations copied
 * (an annotation belongs to one page), inherited attributes carried over.
 */
export function clonePage(context: PdfContext, page: PdfPage): { ref: PdfRef; node: PdfDict } {
  const node = new PdfDict(context);
  for (const [key, value] of page.node.rawEntries())
    if (key !== 'Parent' && key !== 'Annots') node.set(key, value);
  for (const [key, value] of inheritedAttributes(page)) node.set(key, value);
  const contents = node.get('Contents');
  const resolved = context.lookup(contents);
  if (resolved instanceof PdfArray && !(contents instanceof PdfRef))
    node.set('Contents', context.obj(resolved.asArray()));
  const ref = context.nextRef();
  const annots = page.node.lookupMaybe('Annots', PdfArray);
  if (annots) {
    const copies = new PdfArray(context);
    for (const item of annots.asArray()) {
      const annot = context.lookupMaybe(item, PdfDict);
      if (!annot || annot.name('Subtype') === 'Widget') continue;
      const copy = new PdfDict(context);
      for (const [key, value] of annot.rawEntries()) if (key !== 'Popup') copy.set(key, value);
      copy.set('P', ref);
      copies.push(context.register(copy));
    }
    node.set('Annots', copies);
  }
  context.assign(ref, node);
  return { ref, node };
}
