/**
 * Places a top-layer popover next to its trigger. Popovers escape `overflow: hidden` on tables
 * and cards, so their position has to be computed from the trigger's box.
 */
export function placePopover(trigger: HTMLElement, panel: HTMLElement, matchWidth = false): void {
  const rect = trigger.getBoundingClientRect();
  const view = trigger.ownerDocument.defaultView;
  if (!view) return;
  const rtl = trigger.ownerDocument.documentElement.dir === 'rtl';
  const gap = 6;
  if (matchWidth) panel.style.minInlineSize = `${rect.width}px`;
  const panelRect = panel.getBoundingClientRect();
  const below = view.innerHeight - rect.bottom;
  const top =
    below < panelRect.height + gap && rect.top > panelRect.height + gap
      ? rect.top - panelRect.height - gap
      : rect.bottom + gap;
  const startEdge = rtl ? view.innerWidth - rect.right : rect.left;
  const maxStart = view.innerWidth - panelRect.width - 8;
  const alignEnd = matchWidth ? startEdge : (rtl ? view.innerWidth - rect.left : rect.right) - panelRect.width;
  const start = Math.max(8, Math.min(matchWidth ? startEdge : alignEnd, maxStart));
  panel.style.insetBlockStart = `${Math.max(8, top)}px`;
  panel.style.insetInlineStart = `${start}px`;
}

export function supportsPopover(el: HTMLElement): el is HTMLElement & { showPopover(): void; hidePopover(): void } {
  return typeof (el as HTMLElement & { showPopover?: unknown }).showPopover === 'function';
}
