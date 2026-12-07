import type { GridSelection } from '../../models/page-grid-grid-selection.model';
import type { ClickModifiers } from '../../models/page-grid-click-modifiers.model';
/** The pages from `a` to `b`, in either direction, in page order. */
export function pagesBetween(a: number, b: number): number[] {
  const result: number[] = [];
  for (let page = Math.min(a, b); page <= Math.max(a, b); page++) result.push(page);
  return result;
}

/**
 * A click on a page: alone it chooses just that page; with Ctrl it adds or removes it; with Shift it
 * chooses everything from the anchor to it (added to the choice too when Ctrl is held).
 */
export function clickPage(
  state: GridSelection,
  page: number,
  modifiers: ClickModifiers
): GridSelection {
  if (modifiers.shift) {
    const anchor = state.anchor ?? state.focus;
    const range = pagesBetween(anchor, page);
    const selected = new Set(modifiers.toggle ? [...state.selected, ...range] : range);
    return { selected, anchor, focus: page };
  }
  if (modifiers.toggle) {
    const selected = new Set(state.selected);
    if (!selected.delete(page)) selected.add(page);
    return { selected, anchor: page, focus: page };
  }
  return { selected: new Set([page]), anchor: page, focus: page };
}

export function selectAll(count: number, focus: number): GridSelection {
  return {
    selected: new Set(Array.from({ length: count }, (_, i) => i)),
    anchor: 0,
    focus: Math.min(focus, Math.max(0, count - 1)),
  };
}

/** Moves the focus by `delta` pages (clamped); with `extend` the choice grows from the anchor, as Shift+arrow does. */
export function moveFocus(
  state: GridSelection,
  delta: number,
  count: number,
  extend: boolean
): GridSelection {
  if (count === 0) return state;
  const focus = Math.min(count - 1, Math.max(0, state.focus + delta));
  if (!extend) return { ...state, focus };
  const anchor = state.anchor ?? state.focus;
  return { selected: new Set(pagesBetween(anchor, focus)), anchor, focus };
}

/** The choice as a sorted list. */
export function sortedPages(state: GridSelection): number[] {
  return [...state.selected].sort((a, b) => a - b);
}

/** A rubber band's pages: replace the choice, or add to it when Ctrl or Shift was held at the start. */
export function bandSelection(
  base: GridSelection,
  inBand: readonly number[],
  additive: boolean
): GridSelection {
  const selected = new Set(additive ? [...base.selected, ...inBand] : inBand);
  const focus = inBand.length ? inBand[inBand.length - 1] : base.focus;
  return { selected, anchor: inBand.length ? inBand[0] : base.anchor, focus };
}

/** The choice with pages past the new last page left out; the same object when nothing changed. */
export function pruneSelection(state: GridSelection, last: number): GridSelection {
  const kept = [...state.selected].filter(page => page <= last);
  if (kept.length === state.selected.size && state.focus <= last) return state;
  return { selected: new Set(kept), anchor: null, focus: Math.max(0, Math.min(state.focus, last)) };
}

/** A choice made by an edit: these pages, focused on the first; with none, the focus stays inside `count` pages. */
export function chosenPages(
  pages: ReadonlySet<number>,
  count: number,
  focus: number
): GridSelection {
  if (!pages.size)
    return { selected: pages, anchor: null, focus: Math.min(focus, Math.max(0, count - 1)) };
  const first = Math.min(...pages);
  return { selected: pages, anchor: first, focus: first };
}
