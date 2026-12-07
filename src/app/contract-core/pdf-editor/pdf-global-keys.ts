import type { GlobalShortcut } from './types/global-keys-global-shortcut.types';
import { FIELD_HOTKEYS } from './constants/global-keys.constants';
const TYPING =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]';
const OVERLAYS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';
const OPEN_OVERLAY = '.cdk-overlay-container .cdk-overlay-pane:not(:empty), mat-dialog-container';

/**
 * The editor shortcut a key press asks for from anywhere on the screen, or null when it is not
 * one, something already handled it, the person is typing, or a dialog or menu is open.
 */
export function globalShortcut(event: KeyboardEvent, doc: Document): GlobalShortcut | null {
  if (event.defaultPrevented || event.isComposing) return null;
  const target = event.target;
  if (target instanceof Element && target.closest(`${TYPING}, ${OVERLAYS}`)) return null;
  if (doc.querySelector(OPEN_OVERLAY)) return null;
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (event.altKey) return null;
  if (
    !mod &&
    (event.key === '?' || event.key === '؟' || (event.shiftKey && (event.code === 'Slash' || event.key === '/')))
  ) {
    return 'help';
  }
  if (mod && !event.shiftKey && (key === 'g' || event.code === 'KeyG')) return 'goToPage';
  if (!mod && !event.shiftKey && key === 'f2') return 'properties';
  if (!mod && !event.shiftKey && !event.repeat) {
    const hotkey = FIELD_HOTKEYS.find(item => item.key === key || item.code === event.code);
    if (hotkey) return `add:${hotkey.type}`;
  }
  return null;
}
