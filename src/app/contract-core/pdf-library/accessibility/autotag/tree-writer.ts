/**
 * Writes the planned elements as a structure tree: StructElem dictionaries with their MCIDs and
 * object references, the parent tree (page keys to the element of each MCID, annotation keys to
 * their element) and the StructTreeRoot. Nothing is stored before the plan is committed.
 */
import { StructureType } from '../../enums/structure-type.enum';
import {
  PdfArray,
  PdfHexString,
  PdfName,
  PdfNumber,
  type PdfObject,
  type PdfRef,
} from '../../objects';
import type { PlannedElement } from '../../types/accessibility-autotag.types';
import type { TagPlan } from './tag-plan';
import type { TreePage } from '../../models/accessibility-tree-page.model';
import type { WrittenTree } from '../../models/accessibility-written-tree.model';

export function writeTree(plan: TagPlan, pages: readonly TreePage[], lang: string): WrittenTree {
  const context = plan.context;
  const root = plan.reserve();
  const documentRef = plan.reserve();
  const refs = new Map<PlannedElement, PdfRef>();
  const parentTree: [number, PdfObject][] = [];
  let nextKey = pages.length;

  const write = (element: PlannedElement, parent: PdfRef, tree: TreePage): PdfRef => {
    const ref = plan.reserve();
    refs.set(element, ref);
    const kids = new PdfArray(context);
    const seen = new Set<number>();
    for (const kid of element.kids) {
      if ('atom' in kid) {
        const mcid = tree.content.mcids.get(kid.atom);
        if (mcid === undefined || seen.has(mcid)) continue;
        seen.add(mcid);
        kids.push(PdfNumber.of(mcid));
      } else if ('annotation' in kid) {
        const key = nextKey++;
        kids.push(context.obj({ Type: 'OBJR', Obj: kid.annotation, Pg: tree.page.ref }));
        plan.set(kid.dict, 'StructParent', PdfNumber.of(key));
        parentTree.push([key, ref]);
      } else kids.push(write(kid, ref, tree));
    }
    const dict = context.obj({
      Type: 'StructElem',
      S: element.role,
      P: parent,
      Pg: tree.page.ref,
      K: kids,
    });
    if (element.lang) dict.set('Lang', PdfHexString.fromText(element.lang));
    if (element.alt !== undefined) dict.set('Alt', PdfHexString.fromText(element.alt));
    if (element.actualText !== undefined)
      dict.set('ActualText', PdfHexString.fromText(element.actualText));
    if (element.scope) dict.set('A', context.obj({ O: 'Table', Scope: PdfName.of(element.scope) }));
    plan.fill(ref, dict);
    return ref;
  };

  const top = new PdfArray(context);
  const pageKeys: number[] = [];
  pages.forEach((tree, key) => {
    pageKeys.push(key);
    for (const element of tree.elements) top.push(write(element, documentRef, tree));
    const byMcid = tree.content.owners.map(owner => refs.get(owner)!);
    parentTree.push([key, new PdfArray(context, byMcid)]);
  });
  plan.fill(
    documentRef,
    context.obj({
      Type: 'StructElem',
      S: StructureType.Document,
      P: root,
      K: top,
      Lang: PdfHexString.fromText(lang),
    })
  );
  const nums: PdfObject[] = [];
  for (const [key, value] of parentTree.sort((a, b) => a[0] - b[0]))
    nums.push(PdfNumber.of(key), value);
  const parentTreeRef = plan.add(context.obj({ Nums: nums }));
  plan.fill(
    root,
    context.obj({
      Type: 'StructTreeRoot',
      K: [documentRef],
      ParentTree: parentTreeRef,
      ParentTreeNextKey: nextKey,
    })
  );
  return { root, pageKeys };
}

/** Counts elements per role, the Document element excluded. */
export function countRoles(
  elements: readonly PlannedElement[],
  into: Partial<Record<StructureType, number>>
): void {
  for (const element of elements) {
    into[element.role] = (into[element.role] ?? 0) + 1;
    countRoles(
      element.kids.filter((kid): kid is PlannedElement => 'role' in kid),
      into
    );
  }
}
