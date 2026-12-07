import { kids, make } from './xml';

const isPartReference = (el: Element) => el.localName === 'headerReference' || el.localName === 'footerReference';

/**
 * The incoming last-section properties with the open document's header and footer references in place
 * of its own: the incoming references name parts of a package whose headers are not brought over.
 */
export function sectionForReplace(incoming: Element | null, current: Element | null): Element | null {
  const refs = kids(current).filter(isPartReference);
  if (!incoming && !refs.length) return null;
  const copy = (incoming?.cloneNode(true) as Element | undefined) ?? make('sectPr');
  for (const ref of kids(copy).filter(isPartReference)) ref.remove();
  const first = copy.firstElementChild;
  for (const ref of refs) copy.insertBefore(ref.cloneNode(true), first);
  return copy;
}
