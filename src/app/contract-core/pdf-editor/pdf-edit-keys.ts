import type { EditPdfSession } from './models/edit-keys-edit-pdf-session.model';
import type { EditModeTyping } from './models/edit-keys-edit-mode-typing.model';

/** Ctrl+Shift+E (⌘+Shift+E on a Mac) switches PDF text editing on and off. */
export function isEditPdfShortcut(event: KeyboardEvent): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    event.shiftKey &&
    !event.altKey &&
    (event.key.toLowerCase() === 'e' || event.code === 'KeyE')
  );
}
/**
 * Edit PDF on, or off. Changes not applied yet are never dropped by the toggle: `askDiscard`
 * puts the question to the person instead.
 */
export function toggleEditPdf(session: EditPdfSession, askDiscard: () => void): void {
  if (!session.active()) session.start();
  else if (session.pending()) askDiscard();
  else session.stop();
}

/** Keys that move through the document, which do nothing useful while text is being edited. */
const HELD_IN_EDIT_MODE = new Set(['Home', 'End']);

/** Controls that Space and letters act on themselves (a focused line, a button, a link). */
const OWN_ACTIVATION = 'button, a[href], [role="button"], [role="menuitem"]';
/**
 * A key pressed while Edit PDF is on and no box has the keyboard (the body after a box closed,
 * or the pages). A printable key goes into the selected text box, which takes the focus back;
 * with no text box selected it is held, so it never scrolls or turns the page (Space, Home and
 * End would), except "?" for the shortcuts panel. Ctrl+Enter applies the edits. Returns whether
 * the key was taken.
 */
export function handleEditModeKey(
  event: KeyboardEvent,
  text: EditModeTyping,
  options: { focusSelected: () => void; helpKey: boolean; apply: () => void }
): boolean {
  if (event.defaultPrevented || event.isComposing) return false;
  if (isApplyShortcut(event)) {
    event.preventDefault();
    options.apply();
    return true;
  }
  const altGraph = event.getModifierState?.('AltGraph') ?? false;
  if (!altGraph && (event.ctrlKey || event.metaKey || event.altKey)) return false;
  const target = event.target;
  if (target instanceof Element && target.closest(OWN_ACTIVATION)) return false;
  const printable = event.key.length === 1;
  if (!printable && !HELD_IN_EDIT_MODE.has(event.key)) return false;
  const box = text.selected();
  const typable = !!box && (!box.kind || box.kind === 'text');
  if (printable && typable) {
    event.preventDefault();
    options.focusSelected();
    text.insertText(event.key);
    return true;
  }
  if (printable && options.helpKey && (event.key === '?' || event.key === '؟')) return false;
  event.preventDefault();
  return true;
}

/** Ctrl+Enter (⌘+Enter) writes the edits into the PDF, as the ribbon's Apply button does. */
export function isApplyShortcut(event: KeyboardEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key === 'Enter';
}

/** Ctrl+D (⌘+D) duplicates the selected object, also on an Arabic keyboard. */
export function isDuplicateShortcut(event: KeyboardEvent): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    (event.key.toLowerCase() === 'd' || event.code === 'KeyD')
  );
}
