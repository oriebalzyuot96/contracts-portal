import { Inline, inlineLength, Paragraph } from './model';
import { isDeleted } from './revisions';
import { kids } from './xml';

/** Run properties that do not change how text looks, so a difference in them is not a format change. */
const RUN_IGNORED = new Set(['rPrChange', 'lang', 'noProof', 'webHidden', 'rsid']);
/** Paragraph properties held elsewhere: the mark's run properties, the section and an older change. */
const PARA_IGNORED = new Set(['rPr', 'sectPr', 'pPrChange']);

const keys = new WeakMap<Element, string>();

function propsKey(el: Element | null, ignored: Set<string>): string {
  if (!el) return '';
  const hit = keys.get(el);
  if (hit !== undefined) return hit;
  let key = '';
  const add = (e: Element) => {
    key += '<' + e.localName;
    for (const a of Array.from(e.attributes))
      if (!a.localName.startsWith('rsid')) key += ` ${a.localName}=${a.value}`;
    for (const c of kids(e)) add(c);
    key += '>';
  };
  for (const c of kids(el)) if (!ignored.has(c.localName)) add(c);
  keys.set(el, key);
  return key;
}

export const runKey = (rPr: Element | null) => propsKey(rPr, RUN_IGNORED);
export const paraKey = (pPr: Element | null) => propsKey(pPr, PARA_IGNORED);

/** The visible runs of a paragraph as lengths and formatting, equal when only the run splits differ. */
export function runShape(p: Paragraph): string {
  let shape = '';
  let last: string | null = null;
  let len = 0;
  for (const inl of p.inlines) {
    if (isDeleted(inl.wrap)) continue;
    const n = inlineLength(inl);
    if (!n) continue;
    const key = inl.kind === 'text' ? runKey(inl.rPr) : `${inl.kind}\u0001${runKey(inl.rPr)}`;
    if (key === last && inl.kind === 'text') {
      len += n;
      continue;
    }
    if (last !== null) shape += `${len}\u0002${last}\u0003`;
    last = key;
    len = n;
  }
  return last === null ? shape : shape + `${len}\u0002${last}\u0003`;
}

/** Joins neighbouring text runs that have the same properties and wrapper. */
export function joinRuns(p: Paragraph) {
  const out: Inline[] = [];
  for (const inl of p.inlines) {
    const last = out[out.length - 1];
    if (inl.kind === 'text') {
      if (!inl.text) continue;
      if (
        last?.kind === 'text' &&
        last.wrap === inl.wrap &&
        (last.rPr === inl.rPr || (!!last.rPr && !!inl.rPr && last.rPr.isEqualNode(inl.rPr)))
      ) {
        out[out.length - 1] = { ...last, text: last.text + inl.text };
        continue;
      }
    }
    out.push(inl);
  }
  p.inlines = out;
}
