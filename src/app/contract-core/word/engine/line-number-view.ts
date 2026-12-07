import type { Draw } from './layout';

/**
 * What a line number's element is built from apart from its value and place: the fonts and
 * height of the line it sits on. A drawn element with the same key only needs its value and place set.
 */
export function numShellKey(d: Extract<Draw, { t: 'num' }>): string {
  return `n@${d.h.toFixed(1)},${d.font.css},${d.line.segs.map(strutKey).join('|')}`;
}

function strutKey(s: Extract<Draw, { t: 'num' }>['line']['segs'][number]): string {
  if (s.kind === 'image') return `i${s.height ?? 0}`;
  return s.style.vertAlign?.endsWith('script') || s.math ? '' : s.font.css;
}

/** The first drawn element under `key`, so numbers sharing a key keep their order down the page. */
export function takeNum(drawn: Map<string, HTMLElement[]>, key: string): HTMLElement | undefined {
  return drawn.get(key)?.shift();
}

/** Sets a kept line number element to the draw's value and place, writing only what changed. */
export function patchNum(e: HTMLElement, d: Extract<Draw, { t: 'num' }>): void {
  const left = `${d.x}px`;
  const top = `${d.y}px`;
  const width = `${d.w}px`;
  if (e.style.left !== left) e.style.left = left;
  if (e.style.top !== top) e.style.top = top;
  if (e.style.width !== width) e.style.width = width;
  const text = e.lastElementChild;
  if (text && text.textContent !== d.text) text.textContent = d.text;
}
