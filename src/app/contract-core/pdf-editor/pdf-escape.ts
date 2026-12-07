/** Places whose own Escape comes first: typing, and the panels, dialogs and menus that close on it. */
const OWNS_ESCAPE =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), ' +
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], aside, ' +
  '.cdk-overlay-container';

/** An open overlay (a menu, a select's list, a dialog) takes Escape before the page does. */
const OPEN_OVERLAY = '.cdk-overlay-container .cdk-overlay-pane:not(:empty), mat-dialog-container';

/** Places that use these keys themselves: the ones that own Escape, and arrow-key widgets. */
const OWNS_KEYS =
  OWNS_ESCAPE +
  ', [role="tablist"], [role="radiogroup"], [role="slider"], [role="tree"], [role="grid"], ' +
  '[role="spinbutton"]';

/** Keys the pages answer even when the focus has left them: field properties, shortcuts, nudging. */
const PAGE_KEYS = new Set(['F2', '?', '؟', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

/**
 * Whether a key pressed outside the pages (the body after a click on the toolbar or on a
 * field's gear, a toolbar button) is still the pages' to handle. Presses inside `pages` already
 * reached its own handler, and typing, panels, dialogs, menus and open overlays keep their keys.
 */
export function keyReachesPages(event: KeyboardEvent, doc: Document, pages: Element): boolean {
  if (!PAGE_KEYS.has(event.key) || event.defaultPrevented) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  const target = event.target;
  if (target instanceof Node && pages.contains(target)) return false;
  if (target instanceof Element && target.closest(OWNS_KEYS)) return false;
  return !doc.querySelector(OPEN_OVERLAY);
}

/**
 * Ctrl+F and Ctrl+H pressed outside the pages (the body after a search bar or text edit closed)
 * still open the editor's search, unless a field, panel, dialog or menu owns the key.
 */
export function searchKeyReachesPages(
  event: KeyboardEvent,
  doc: Document,
  pages: Element
): boolean {
  if (event.defaultPrevented || event.altKey || event.shiftKey) return false;
  if (!(event.ctrlKey || event.metaKey)) return false;
  const key = event.key.toLowerCase();
  if (key !== 'f' && key !== 'h') return false;
  const target = event.target;
  if (target instanceof Node && pages.contains(target)) return false;
  if (target instanceof Element && target.closest(OWNS_KEYS)) return false;
  return !doc.querySelector(OPEN_OVERLAY);
}

/**
 * Delete and Backspace pressed on the body (after a context-menu action or a click away) or on a
 * row of the Fields list still delete the selected fields, unless typing, another panel, a dialog
 * or a menu owns the key.
 */
export function deleteKeyReachesPages(
  event: KeyboardEvent,
  doc: Document,
  pages: Element
): boolean {
  if (event.key !== 'Delete' && event.key !== 'Backspace') return false;
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return false;
  const target = event.target;
  if (target instanceof Node && pages.contains(target)) return false;
  const onBody = target === doc.body || target === doc.documentElement;
  const onFieldRow = target instanceof Element && !!target.closest('.fl-row');
  if (!onBody && !onFieldRow) return false;
  return !doc.querySelector(OPEN_OVERLAY);
}

/**
 * Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z pressed outside the pages (the body once the Apply button that
 * held the focus went away) still undo and redo the editor's steps, unless a field, panel, dialog
 * or menu owns the key.
 */
export function historyKeyReachesPages(
  event: KeyboardEvent,
  doc: Document,
  pages: Element
): boolean {
  if (event.defaultPrevented || event.altKey) return false;
  if (!(event.ctrlKey || event.metaKey)) return false;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return false;
  const target = event.target;
  if (target instanceof Node && pages.contains(target)) return false;
  if (target instanceof Element && target.closest(OWNS_KEYS)) return false;
  return !doc.querySelector(OPEN_OVERLAY);
}

/**
 * Whether an Escape press is left for the editor to clear the field selection with: nothing
 * handled it already, it was not pressed while typing or inside a panel, dialog or menu, and no
 * menu or dialog is open.
 */
export function escapeClearsSelection(event: KeyboardEvent, doc: Document): boolean {
  if (event.key !== 'Escape' || event.defaultPrevented) return false;
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
  const target = event.target;
  if (target instanceof Element && target.closest(OWNS_ESCAPE)) return false;
  return !doc.querySelector(OPEN_OVERLAY);
}
