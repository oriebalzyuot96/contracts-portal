/** The page side of object dragging: pointer tracking, pages and objects under the pointer, drop ghosts, the Select Objects box and nudging. */
import { ObjectRef } from './editor';
import { ObjectTools } from './object-tools';
import { Rect } from './xform';
import { AlignMode, alignedPositions } from './object-align';
import { Mover, Reach, clamp, cover } from './object-drag-geometry';
import { anchorToCharacter } from './anchor-char';

export function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

/** Follows the pointer until it is released, then calls `done` once. */
export function track(move: (ev: PointerEvent) => void, done: (ev: PointerEvent) => void) {
  const up = (ev: PointerEvent) => {
    document.removeEventListener('pointermove', guard);
    document.removeEventListener('pointerup', up);
    document.removeEventListener('pointercancel', up);
    done(ev);
  };
  // A mouse released before this code loaded ends the drag at its first move.
  const guard = (ev: PointerEvent) =>
    ev.pointerType === 'mouse' && !ev.buttons ? up(ev) : move(ev);
  document.addEventListener('pointermove', guard);
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
}

/** What the objects cover together, turns included. */
export function bounds(t: ObjectTools, movers: Mover[]): Reach {
  const all = movers.map(m => cover(m.b, t.ed.objectInfo(m.r)?.xf.rot ?? 0));
  return {
    left: Math.min(...all.map(c => c.left)),
    top: Math.min(...all.map(c => c.top)),
    right: Math.max(...all.map(c => c.right)),
    bottom: Math.max(...all.map(c => c.bottom)),
  };
}

export function pageSize(t: ObjectTools, pageEl: HTMLElement): { w: number; h: number } {
  const r = pageEl.getBoundingClientRect();
  return { w: r.width / t.host.scale(), h: r.height / t.host.scale() };
}

/** The page of one of the page area's children: a page holder, or a page standing on its own. */
function pageOf(item: Element): HTMLElement | null {
  if (item.classList.contains('dx-page')) return item as HTMLElement;
  const page = item.firstElementChild;
  return page?.classList.contains('dx-page') ? (page as HTMLElement) : null;
}

/**
 * The page area's children worth measuring for a point at height `y`. Stacked pages: the first one
 * reaching down to `y` and the one above it, found by a binary search. Pages side by side: all.
 */
function pagesNear(pages: HTMLElement, y: number): Element[] {
  const items = pages.children;
  if (pages.classList.contains('dx-multi')) return Array.from(items);
  let lo = 0;
  let hi = items.length - 1;
  if (hi < 0) return [];
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (items[m].getBoundingClientRect().bottom >= y) hi = m;
    else lo = m + 1;
  }
  return lo > 0 ? [items[lo - 1], items[lo]] : [items[lo]];
}

/** The page under a client point, or the nearest one when the point is between pages. */
export function pageUnder(t: ObjectTools, x: number, y: number): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestDist = Infinity;
  for (const item of pagesNear(t.host.pages, y)) {
    const pageEl = pageOf(item);
    if (!pageEl) continue;
    // A holder has its page's box; measuring it does not lay out a page skipped off screen.
    const r = item.getBoundingClientRect();
    const dist =
      (y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0) * 1000 +
      (x < r.left ? r.left - x : x > r.right ? x - r.right : 0);
    if (dist < bestDist) {
      bestDist = dist;
      best = pageEl;
    }
  }
  return best;
}

/** The drop ghosts shown for each object tool, so moving or clearing them needs no search of the pages. */
const ghosts = new WeakMap<ObjectTools, HTMLElement[]>();

export function clearGhosts(t: ObjectTools) {
  for (const g of ghosts.get(t) ?? []) g.remove();
  ghosts.delete(t);
}

export function drawGhosts(
  t: ObjectTools,
  pageEl: HTMLElement,
  movers: Mover[],
  dx: number,
  dy: number
) {
  const overlay = pageEl.querySelector('.dx-overlay');
  const shown = ghosts.get(t);
  if (shown && (shown.length !== movers.length || shown.some(g => g.parentElement !== overlay)))
    clearGhosts(t);
  if (!overlay) return;
  const list = ghosts.get(t) ?? [];
  movers.forEach((m, i) => {
    let g = list[i];
    if (!g) {
      g = el('div', 'dx-ghost');
      g.dataset['testid'] = 'drop-ghost';
      overlay.appendChild(g);
      list.push(g);
    }
    const rot = t.ed.objectInfo(m.r)?.xf.rot ?? 0;
    g.style.cssText = `left:${m.b.x + dx}px;top:${m.b.y + dy}px;width:${m.b.w}px;height:${m.b.h}px${rot ? `;transform:rotate(${rot}deg)` : ''}`;
  });
  ghosts.set(t, list);
}

/** Moves the selected floating objects by (dx, dy), stopping at their pages' edges, as one undo step. */
export function nudge(t: ObjectTools, dx: number, dy: number) {
  const movers = t.all
    .map(r => ({ r, b: t.box(r) }))
    .filter((x): x is Mover => !!x.b && t.ed.objectInfo(x.r)?.kind === 'anchor');
  if (!movers.length) return;
  const reach = bounds(t, movers);
  const sizes = movers.map(m => pageSize(t, m.b.pageEl));
  const w = Math.min(...sizes.map(s => s.w));
  const h = Math.min(...sizes.map(s => s.h));
  const mx = clamp(dx, Math.min(0, -reach.left), Math.max(0, w - reach.right));
  const my = clamp(dy, Math.min(0, -reach.top), Math.max(0, h - reach.bottom));
  if (!mx && !my) return;
  t.ed.beginObjectEdit();
  t.ed.moveObjects(movers.map(m => ({ ref: m.r, x: m.b.x + mx, y: m.b.y + my })));
  t.draw();
  t.host.changed();
}

/** Aligns the selected floating objects to the page (one object) or to each other, or spreads three or more evenly, as one undo step. */
export function align(t: ObjectTools, mode: AlignMode) {
  const movers = t.all
    .map(r => ({ r, b: t.box(r) }))
    .filter((x): x is Mover => !!x.b && t.ed.objectInfo(x.r)?.kind === 'anchor');
  if (!movers.length) return;
  const size = pageSize(t, movers[0].b.pageEl);
  const to = alignedPositions(movers.map(m => m.b), mode, { x: 0, y: 0, w: size.w, h: size.h });
  if (to.every((p, i) => p.x === movers[i].b.x && p.y === movers[i].b.y)) return;
  t.ed.beginObjectEdit();
  movers.forEach((m, i) => t.ed.moveObject(m.r, to[i].x, to[i].y));
  t.draw();
  t.host.changed();
}

/**
 * Anchors the selected floating objects to the page (they stay where they are on it) or to their
 * paragraph or character (they keep their place now and then move with that text), as one undo step.
 */
export function anchorTo(t: ObjectTools, mode: 'page' | 'paragraph' | 'character') {
  const movers = t.all
    .map(r => ({ r, b: t.box(r) }))
    .filter((x): x is Mover => !!x.b && t.ed.objectInfo(x.r)?.kind === 'anchor');
  if (!movers.length) return;
  if (mode === 'character') return anchorToCharacter(t, movers);
  const scale = t.host.scale();
  const tops = movers.map(m => {
    if (mode === 'page') return 0;
    const line = t.host.pages.querySelector<HTMLElement>(`[data-p="${m.r.pid}"]`);
    return line ? (line.getBoundingClientRect().top - m.b.pageEl.getBoundingClientRect().top) / scale : null;
  });
  if (tops.some(top => top === null)) return;
  t.ed.beginObjectEdit();
  movers.forEach((m, i) => {
    if (mode === 'page') t.ed.moveObject(m.r, m.b.x, m.b.y);
    else t.ed.anchorObjectToParagraph(m.r, m.b.x, m.b.y - (tops[i] ?? 0));
  });
  t.draw();
  t.host.changed();
}

export function middle(t: ObjectTools, r: Rect | DOMRect): { x: number; y: number } {
  if (r instanceof DOMRect) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  const b = t.primary && t.box(t.primary);
  const rect = (
    b?.el.classList.contains('dx-atom') ? b.el.firstElementChild! : b?.el
  )?.getBoundingClientRect();
  return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: 0, y: 0 };
}

/** The top-level child of a group under the pointer. */
export function childUnder(groupEl: HTMLElement, e: PointerEvent): number | null {
  for (const hitEl of document.elementsFromPoint(e.clientX, e.clientY)) {
    const c = (hitEl as HTMLElement).closest<HTMLElement>('[data-child]');
    if (c && groupEl.contains(c)) return +c.dataset['child']!;
  }
  return null;
}

export function objectUnder(x: number, y: number): ObjectRef | null {
  for (const hitEl of document.elementsFromPoint(x, y)) {
    const o = (hitEl as HTMLElement).closest<HTMLElement>('[data-obj]');
    if (o) {
      const [pid, index] = o.dataset['obj']!.split(':').map(Number);
      return { pid, index };
    }
  }
  return null;
}

/** Draws a selection box from a press on a page; the floating objects wholly inside it are selected. */
export function marquee(t: ObjectTools, e: PointerEvent) {
  const pageEl = (e.target as HTMLElement).closest<HTMLElement>('.dx-page');
  const overlay = pageEl?.querySelector<HTMLElement>('.dx-overlay');
  if (!pageEl || !overlay) return;
  e.preventDefault();
  const s = t.host.scale();
  const pr = pageEl.getBoundingClientRect();
  const start = { x: e.clientX, y: e.clientY };
  const box = document.createElement('div');
  box.className = 'dx-marquee';
  box.dataset['testid'] = 'select-box';
  overlay.appendChild(box);
  const rect = (ev: { clientX: number; clientY: number }) => ({
    left: Math.min(start.x, ev.clientX),
    top: Math.min(start.y, ev.clientY),
    right: Math.max(start.x, ev.clientX),
    bottom: Math.max(start.y, ev.clientY),
  });
  track(
    ev => {
      const r = rect(ev);
      box.style.cssText = `left:${(r.left - pr.left) / s}px;top:${(r.top - pr.top) / s}px;width:${(r.right - r.left) / s}px;height:${(r.bottom - r.top) / s}px`;
    },
    ev => {
      box.remove();
      const r = rect(ev);
      const refs: ObjectRef[] = [];
      for (const o of Array.from(pageEl.querySelectorAll<HTMLElement>('.dx-anchor[data-obj]'))) {
        const b = o.getBoundingClientRect();
        if (
          b.left >= r.left - 1 &&
          b.right <= r.right + 1 &&
          b.top >= r.top - 1 &&
          b.bottom <= r.bottom + 1
        ) {
          const [pid, index] = o.dataset['obj']!.split(':').map(Number);
          refs.push({ pid, index });
        }
      }
      t.setAll(refs);
    }
  );
}
