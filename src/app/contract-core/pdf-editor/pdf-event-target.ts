/** The nearest element at or above an event's target matching `selector`; null when the target is a document, window or text node. */
export function closestOf(target: EventTarget | null, selector: string): Element | null {
  if (target instanceof Element) return target.closest(selector);
  if (target instanceof Node) return target.parentElement?.closest(selector) ?? null;
  return null;
}

/**
 * The element a right-click or a long press landed on. A field's icons are SVG shapes and its
 * caption can be a text node; both still belong to the field, so its menu opens there too.
 */
export function menuTargetOf(target: EventTarget | null): Element | null {
  if (target instanceof Element) return target;
  if (target instanceof Node) return target.parentElement;
  return null;
}

const PANEL_SELECTOR = '[role="dialog"], [role="menu"]';

/** The control to give the focus back to when a panel closes: the one that had it before the panel took it. */
export function trackedFocus(target: EventTarget | null): HTMLElement | null {
  return target instanceof HTMLElement && !closestOf(target, PANEL_SELECTOR) ? target : null;
}

/** Where the focus goes when a panel closes: the control that opened it while it is still there, else `fallback`. */
export function focusReturnTarget(remembered: HTMLElement | null, fallback: HTMLElement): HTMLElement {
  return remembered?.isConnected && !remembered.hasAttribute('disabled') ? remembered : fallback;
}
