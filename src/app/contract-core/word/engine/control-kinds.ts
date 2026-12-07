/**
 * Content control kinds beyond the check box, list and date: plain and rich text controls
 * (w:text, w:richText) and the picture control (w:picture), whose content is one picture.
 */
import { newControlId } from './content-controls';
import { greyPng } from './qr-picture';
import type { Paragraph, Wrap } from './model';
import { A_NS, R_NS, attr, child, make } from './xml';

/** A text control wrapper: plain text (w:text, no formatting) or rich text (w:richText). */
export function newTextControlWrap(rich: boolean, title: string, multiLine = false): Wrap {
  const sdt = make('sdt');
  const pr = make('sdtPr');
  if (title) pr.appendChild(make('alias', { val: title }));
  pr.appendChild(make('id', { val: newControlId() }));
  pr.appendChild(rich ? make('richText') : make('text', multiLine ? { multiLine: '1' } : undefined));
  sdt.append(pr, make('sdtContent'));
  return { el: sdt, parent: null };
}

/** A picture control wrapper (w:picture) around one picture. */
export function newPictureControlWrap(title: string): Wrap {
  const sdt = make('sdt');
  const pr = make('sdtPr');
  if (title) pr.appendChild(make('alias', { val: title }));
  pr.appendChild(make('id', { val: newControlId() }));
  pr.appendChild(make('picture'));
  sdt.append(pr, make('sdtContent'));
  return { el: sdt, parent: null };
}

/** Whether a wrapper is a plain text control, which takes no character formatting. */
export function isPlainTextControl(wrap: Wrap | null): boolean {
  for (let w = wrap; w; w = w.parent)
    if (w.el.localName === 'sdt') return !!child(child(w.el, 'sdtPr'), 'text');
  return false;
}

/** What Enter does in a plain text control: null outside one, 'none' in a single-line control, 'break' in a multi-line one. */
export function plainEnter(wrap: Wrap | null): 'none' | 'break' | null {
  if (!isPlainTextControl(wrap)) return null;
  for (let w = wrap; w; w = w.parent) {
    if (w.el.localName !== 'sdt') continue;
    const text = child(child(w.el, 'sdtPr'), 'text');
    return (attr(text, 'multiLine') === '1' || attr(text, 'multiLine') === 'true') ? 'break' : 'none';
  }
  return null;
}

/**
 * Takes the character formatting off text in plain text controls, down to the formatting the
 * control itself sets (w:sdtPr/w:rPr). True when something changed.
 */
export function stripPlainFormatting(p: Paragraph): boolean {
  let changed = false;
  for (const inl of p.inlines) {
    if (inl.kind !== 'text' || !isPlainTextControl(inl.wrap)) continue;
    let sdt = inl.wrap;
    while (sdt && sdt.el.localName !== 'sdt') sdt = sdt.parent;
    const own = child(child(sdt?.el ?? null, 'sdtPr'), 'rPr');
    if (inl.rPr === (own ?? null)) continue;
    inl.rPr = own ? (own.cloneNode(true) as Element) : null;
    changed = true;
  }
  return changed;
}

/** A copy of a picture run that shows another package picture (the a:blip r:embed). */
export function withBlipSource(run: Element, relId: string): Element {
  const copy = run.cloneNode(true) as Element;
  for (const blip of Array.from(copy.getElementsByTagNameNS(A_NS, 'blip')))
    blip.setAttributeNS(R_NS, 'r:embed', relId);
  return copy;
}

const PLACEHOLDER_PX = 96;
const FRAME = 3;

/** The picture a new picture control shows until one is chosen: a grey frame with a sun and two hills. */
export function placeholderPng(): Uint8Array {
  const n = PLACEHOLDER_PX;
  const raw = new Uint8Array((n + 1) * n);
  for (let y = 0; y < n; y++) {
    raw[y * (n + 1)] = 0;
    for (let x = 0; x < n; x++) {
      const edge = x < FRAME || y < FRAME || x >= n - FRAME || y >= n - FRAME;
      const sun = (x - 66) ** 2 + (y - 28) ** 2 < 100;
      const hill = y > n - 20 - Math.abs(x - 32) * 0.6 || y > n - 12 - Math.abs(x - 70) * 0.4;
      raw[y * (n + 1) + 1 + x] = edge ? 150 : sun ? 190 : hill ? 175 : 238;
    }
  }
  return greyPng(raw, n, n);
}
