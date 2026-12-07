import { WP_NS } from './xml';

/** Word keeps an object's Selection Pane name and its hidden switch on wp:docPr (20.4.2.5). */
const props = (run: Element) => Array.from(run.getElementsByTagNameNS(WP_NS, 'docPr'));

export function objectName(run: Element): string {
  return props(run)[0]?.getAttribute('name')?.trim() ?? '';
}

export function objectHidden(run: Element): boolean {
  const v = props(run)[0]?.getAttribute('hidden');
  return v === '1' || v === 'true';
}

/** A copy of the run named `name`; the fallback copies of the drawing are named alike. */
export function withObjectName(source: Element, name: string): Element {
  const run = source.cloneNode(true) as Element;
  for (const pr of props(run)) pr.setAttribute('name', name.trim());
  return run;
}

/** A copy of the run shown or hidden on the page; a hidden object stays in the file and in the Selection Pane. */
export function withObjectHidden(source: Element, hidden: boolean): Element {
  const run = source.cloneNode(true) as Element;
  for (const pr of props(run)) {
    if (hidden) pr.setAttribute('hidden', '1');
    else pr.removeAttribute('hidden');
  }
  return run;
}
