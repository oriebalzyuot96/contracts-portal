/**
 * Calls `onScroll` for a scroll of anything on the page, and `onResize` when the window resizes, until
 * the returned function is called. Scroll events do not bubble, so only a capture-phase listener on the
 * document sees every scrolling element; host bindings cannot declare one.
 */
export function watchPageScroll(onScroll: (e: Event) => void, onResize: () => void): () => void {
  document.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onResize);
  return () => {
    document.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onResize);
  };
}
