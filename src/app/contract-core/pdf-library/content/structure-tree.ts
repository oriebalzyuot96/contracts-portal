/**
 * The structure tree after a redaction: elements whose marked content lost glyphs have their
 * `/Alt`, `/ActualText`, `/E` and `/T` cleaned (removed when the element lost all its content on
 * this page), ancestors are cleaned of the terms, and MCIDs whose content is gone leave both the
 * element's `/K` and the page's ParentTree entry.
 */
import type { PdfContext } from '../context';
import {
  PdfArray,
  PdfDict,
  PdfHexString,
  PdfNull,
  PdfNumber,
  PdfRef,
  PdfString,
  type PdfObject,
} from '../objects';
import type { PdfPage } from '../page';
import { ScrubTarget } from '../enums/content-scrub-target.enum';
import type { RedactionPlan } from './redact-plan';
import type { RedactionReport } from '../types/content-redact.types';
import type { TermMatcher } from './scrub';

const TEXT_KEYS = ['Alt', 'ActualText', 'E', 'T'];

function numberTreeLookup(
  context: PdfContext,
  root: PdfDict | undefined,
  key: number
): PdfArray | undefined {
  let node = root;
  for (let depth = 0; node && depth < 32; depth++) {
    const nums = node.lookupMaybe('Nums', PdfArray);
    if (nums) {
      for (let i = 0; i + 1 < nums.size(); i += 2)
        if ((context.lookup(nums.get(i)) as PdfNumber | undefined)?.value === key)
          return nums.lookupMaybe(i + 1, PdfArray);
      return undefined;
    }
    const kids = node.lookupMaybe('Kids', PdfArray);
    node = kids
      ?.asArray()
      .map(kid => context.lookupMaybe(kid, PdfDict))
      .find(kid => {
        const limits = kid?.lookupMaybe('Limits', PdfArray)?.asNumbers();
        return !limits || (key >= limits[0] && key <= limits[1]);
      });
  }
  return undefined;
}

const isPage = (pg: PdfObject | undefined, page: PdfPage) =>
  pg === undefined || (pg instanceof PdfRef && pg.objectNumber === page.ref.objectNumber);

/** The element's /K without the given MCIDs of this page; null when unchanged. */
function withoutMcids(
  context: PdfContext,
  element: PdfDict,
  mcids: ReadonlySet<number>,
  page: PdfPage
): { k: PdfObject; empty: boolean } | null {
  const pageOfElement = element.get('Pg');
  const drop = (item: PdfObject): boolean => {
    const value = context.lookup(item);
    if (value instanceof PdfNumber) return mcids.has(value.value) && isPage(pageOfElement, page);
    if (value instanceof PdfDict && value.name('Type') === 'MCR') {
      const mcid = value.number('MCID');
      return (
        mcid !== undefined && mcids.has(mcid) && isPage(value.get('Pg') ?? pageOfElement, page)
      );
    }
    return false;
  };
  const k = element.get('K');
  if (k === undefined) return null;
  const resolved = context.lookup(k);
  if (resolved instanceof PdfArray) {
    const kept = resolved.asArray().filter(item => !drop(item));
    return kept.length === resolved.size()
      ? null
      : { k: new PdfArray(context, kept), empty: kept.length === 0 };
  }
  return drop(k) ? { k: new PdfArray(context, []), empty: true } : null;
}

export function scrubStructure(
  page: PdfPage,
  touched: ReadonlySet<number>,
  emptied: ReadonlySet<number>,
  matcher: TermMatcher,
  plan: RedactionPlan,
  report: RedactionReport
): void {
  const context = page.context;
  const catalog = context.lookupMaybe(context.trailerInfo.Root, PdfDict);
  const root = catalog?.lookupMaybe('StructTreeRoot', PdfDict);
  if (!root) return;
  const key = page.node.number('StructParents');
  const parents =
    key === undefined
      ? undefined
      : numberTreeLookup(context, root.lookupMaybe('ParentTree', PdfDict), key);
  const byElement = new Map<PdfDict, Set<number>>();
  for (const mcid of parents ? touched : []) {
    const element = parents!.lookupMaybe(mcid, PdfDict);
    if (!element) continue;
    let set = byElement.get(element);
    if (!set) byElement.set(element, (set = new Set()));
    if (emptied.has(mcid)) {
      set.add(mcid);
      plan.run(() => parents!.set(mcid, PdfNull));
      report.scrubbed[ScrubTarget.ParentTreeEntry]++;
    }
  }
  const cleaned = new Set<PdfDict>();
  const clean = (element: PdfDict, wipe: boolean) => {
    if (cleaned.has(element)) return;
    cleaned.add(element);
    let changed = false;
    for (const textKey of TEXT_KEYS) {
      const value = context.lookup(element.get(textKey));
      if (!(value instanceof PdfString || value instanceof PdfHexString)) continue;
      const text = value.decodeText();
      const next = wipe && textKey !== 'T' ? '' : matcher.scrub(text);
      if (next === text) continue;
      changed = true;
      if (next) plan.set(element, textKey, PdfHexString.fromText(next));
      else plan.delete(element, textKey);
    }
    if (changed) {
      report.scrubbed[ScrubTarget.StructureElement]++;
      report.scrubbedLocations.push(`StructElem /${element.name('S') ?? ''}`);
    }
  };
  for (const [element, dropped] of byElement) {
    const result = dropped.size ? withoutMcids(context, element, dropped, page) : null;
    if (result) plan.set(element, 'K', result.k);
    clean(element, !!result?.empty);
    let parent = element.lookupMaybe('P', PdfDict);
    for (let depth = 0; parent && parent !== root && depth < 64; depth++) {
      clean(parent, false);
      parent = parent.lookupMaybe('P', PdfDict);
    }
  }
  const stack: { node: PdfObject | undefined; depth: number }[] = [
    { node: root.get('K'), depth: 0 },
  ];
  for (let visited = 0; stack.length && visited < 200_000; visited++) {
    const { node, depth } = stack.pop()!;
    const value = context.lookup(node);
    if (value instanceof PdfArray) {
      if (depth < 256)
        for (const item of value.asArray()) stack.push({ node: item, depth: depth + 1 });
      continue;
    }
    if (
      !(value instanceof PdfDict) ||
      value.name('Type') === 'MCR' ||
      value.name('Type') === 'OBJR' ||
      cleaned.has(value)
    )
      continue;
    clean(value, false);
    if (depth < 256) stack.push({ node: value.get('K'), depth: depth + 1 });
  }
}
