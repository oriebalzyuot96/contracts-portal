/**
 * The page-wide gestures a floating selection tool follows: the pointer released or the context
 * menu asked for, the pointer moving, a key pressed and anything scrolling. Capture-phase listeners
 * on the document, so a tool sees them before the editor or a scroller stops them.
 */
export interface SelectionGestures {
  up(e: PointerEvent): void;
  menu(e: MouseEvent): void;
  move(e: PointerEvent): void;
  key(e: KeyboardEvent): void;
  scroll(e: Event): void;
}

/** Starts following the gestures; the returned function stops. */
export function followSelectionGestures(on: SelectionGestures): () => void {
  const up = (e: PointerEvent) => on.up(e);
  const menu = (e: MouseEvent) => on.menu(e);
  const move = (e: PointerEvent) => on.move(e);
  const key = (e: KeyboardEvent) => on.key(e);
  const scroll = (e: Event) => on.scroll(e);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('contextmenu', menu, true);
  document.addEventListener('pointermove', move, { passive: true });
  document.addEventListener('keydown', key, true);
  document.addEventListener('scroll', scroll, true);
  return () => {
    document.removeEventListener('pointerup', up, true);
    document.removeEventListener('contextmenu', menu, true);
    document.removeEventListener('pointermove', move);
    document.removeEventListener('keydown', key, true);
    document.removeEventListener('scroll', scroll, true);
  };
}
