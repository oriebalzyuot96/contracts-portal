import {
  PdfArray,
  PdfDict,
  PdfDocument,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfString,
  SaveMode,
  type PdfPage,
} from '@contract-core/pdf-library';
import { apply, boxQuad, invert, quadBounds } from '@contract-core/pdf-library/content/geometry';
import { resolveDestination } from '@contract-core/pdf-library/interactive';
import { isSafeUri, pageIndexByObject, textOf } from '@contract-core/pdf-library/interactive/shared';
import { pageViewMatrix } from '@contract-core/pdf-library/tools/image-placements';
import type { PageRect } from '../../types/page-objects.types';
import { LinkTargetKind } from '../../enums/link-edit-link-target-kind.enum';
import type { LinkEdit, LinkTarget, PageLink } from '../../types/link-edit.types';

const LINK_ID = (page: number, index: number) => `link-${page}-${index}`;

function numbersOf(array: PdfArray | undefined): number[] {
  if (!array) return [];
  return array.asArray().map((_, index) => {
    const item = array.lookup(index);
    return item instanceof PdfNumber ? item.value : NaN;
  });
}

function targetOf(
  doc: PdfDocument,
  link: PdfDict,
  pages: Map<number, number>
): LinkTarget {
  const action = link.lookupMaybe('A', PdfDict);
  if (action) {
    const type = action.name('S');
    if (type === 'URI') {
      const url = textOf(action.lookup('URI'));
      return url ? { kind: LinkTargetKind.Url, url } : { kind: LinkTargetKind.Other };
    }
    if (type !== 'GoTo') return { kind: LinkTargetKind.Other };
  }
  const destination = resolveDestination(doc, action ? action.get('D') : link.get('Dest'), pages);
  return destination && 'pageIndex' in destination
    ? { kind: LinkTargetKind.Page, page: destination.pageIndex }
    : { kind: LinkTargetKind.Other };
}

/** The link areas of one page, from the file, with where each one goes. */
export function pageLinks(doc: PdfDocument, pageIndex: number): PageLink[] {
  const page = doc.getPage(pageIndex);
  const annots = page.node.lookupMaybe('Annots', PdfArray);
  if (!annots) return [];
  const view = pageViewMatrix(page);
  const pages = pageIndexByObject(doc);
  const links: PageLink[] = [];
  annots.asArray().forEach((raw, index) => {
    const link = doc.context.lookupMaybe(raw, PdfDict);
    if (link?.name('Subtype') !== 'Link') return;
    const [x1, y1, x2, y2] = numbersOf(link.lookupMaybe('Rect', PdfArray));
    if (![x1, y1, x2, y2].every(Number.isFinite)) return;
    links.push({
      id: LINK_ID(pageIndex, index),
      page: pageIndex,
      index,
      objectNumber: raw instanceof PdfRef ? raw.objectNumber : null,
      rect: quadBounds(boxQuad(view, x1, y1, x2, y2)),
      target: targetOf(doc, link, pages),
    });
  });
  return links;
}

/** A rectangle of the page as shown, as the /Rect it covers on the page itself. */
function userRect(page: PdfPage, rect: PageRect): number[] {
  const inverse = invert(pageViewMatrix(page));
  if (!inverse) throw new Error('The page has no area');
  const corners = [
    apply(inverse, rect.x, rect.y),
    apply(inverse, rect.x + rect.width, rect.y + rect.height),
  ];
  const box = quadBounds(corners);
  return [box.x, box.y, box.x + box.width, box.y + box.height];
}

function setTarget(doc: PdfDocument, link: PdfDict, target: LinkTarget): void {
  if (target.kind === LinkTargetKind.Url) {
    if (!target.url || !isSafeUri(target.url)) throw new Error('Not a web or mail address');
    link.delete('Dest');
    link.set('A', doc.context.obj({ Type: 'Action', S: 'URI', URI: PdfString.of(target.url) }));
  } else if (target.kind === LinkTargetKind.Page) {
    const page = target.page ?? -1;
    if (page < 0 || page >= doc.getPageCount()) throw new Error('No such page');
    link.delete('A');
    link.set('Dest', doc.context.obj([doc.getPage(page).ref, PdfName.of('Fit')]));
  }
}

/** The link the edit names, when the page still has it where it was read. */
function linkAt(doc: PdfDocument, edit: LinkEdit): { annots: PdfArray; link: PdfDict } | null {
  if (edit.page < 0 || edit.page >= doc.getPageCount()) return null;
  const annots = doc.getPage(edit.page).node.lookupMaybe('Annots', PdfArray);
  const raw = annots?.get(edit.index);
  const link = doc.context.lookupMaybe(raw, PdfDict);
  if (!annots || link?.name('Subtype') !== 'Link') return null;
  const number = raw instanceof PdfRef ? raw.objectNumber : null;
  return number === edit.objectNumber ? { annots, link } : null;
}

/**
 * The document with its links changed: areas moved, addresses or pages changed, links removed.
 * Throws when a link is no longer where it was read (the document changed meanwhile).
 */
export async function writeLinkEdits(
  bytes: Uint8Array,
  edits: readonly LinkEdit[],
  allowBreakingSignatures = false
): Promise<Uint8Array> {
  const doc = await PdfDocument.load(bytes);
  const found = edits.map(edit => {
    const at = linkAt(doc, edit);
    if (!at) throw new Error('A link changed since it was read');
    return { edit, ...at };
  });
  for (const { edit, link } of found) {
    if (edit.remove) continue;
    if (edit.rect) {
      link.set('Rect', doc.context.obj(userRect(doc.getPage(edit.page), edit.rect)));
      link.delete('QuadPoints');
    }
    if (edit.target) setTarget(doc, link, edit.target);
  }
  const removed = found
    .filter(item => item.edit.remove)
    .sort((a, b) => b.edit.page - a.edit.page || b.edit.index - a.edit.index);
  for (const { edit, annots } of removed) annots.remove(edit.index);
  return doc.save({ mode: SaveMode.Auto, allowBreakingSignatures });
}
