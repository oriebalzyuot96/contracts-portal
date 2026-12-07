import type { PdfEditorFeatures } from './models/features-pdf-editor-features.model';
import { FIELD_HOTKEYS } from './constants/global-keys.constants';
import type { PdfShortcut } from './models/shortcuts-pdf-shortcut.model';
import type { PdfShortcutGroup } from './models/shortcuts-pdf-shortcut-group.model';

/** Key caps as printed on the keyboard; Mac keyboards show symbols for the modifiers. */
export function keyCaps(mac: boolean): Record<'mod' | 'alt' | 'shift', string> {
  return mac ? { mod: '⌘', alt: '⌥', shift: '⇧' } : { mod: 'Ctrl', alt: 'Alt', shift: 'Shift' };
}

/**
 * The shortcuts of the field editor, grouped, listing only the tools this screen has switched on,
 * so the panel never offers a key that does nothing.
 */
export function shortcutGroups(features: PdfEditorFeatures, mac: boolean): PdfShortcutGroup[] {
  const { mod, alt, shift } = keyCaps(mac);
  const groups: { title: string; items: (PdfShortcut | false)[] }[] = [
    {
      title: 'PDF_EDITOR_SHORTCUTS_VIEW',
      items: [
        { keys: [[mod, '+']], label: 'PDF_EDITOR_SHORTCUT_ZOOM_IN' },
        { keys: [[mod, '−']], label: 'PDF_EDITOR_SHORTCUT_ZOOM_OUT' },
        { keys: [[mod, '0']], label: 'PDF_EDITOR_SHORTCUT_FIT_WIDTH' },
        { keys: [[mod, 'F']], label: 'PDF_EDITOR_SHORTCUT_SEARCH' },
        features.findReplace && { keys: [[mod, 'H']], label: 'PDF_EDITOR_SHORTCUT_REPLACE' },
        features.goToPage && { keys: [[mod, 'G']], label: 'PDF_EDITOR_SHORTCUT_GO_TO_PAGE' },
        { keys: [['?']], label: 'PDF_EDITOR_SHORTCUT_HELP' },
      ],
    },
    {
      title: 'PDF_EDITOR_SHORTCUTS_SELECT',
      items: [
        { keys: [['Tab'], [shift, 'Tab']], label: 'PDF_EDITOR_SHORTCUT_NEXT_FIELD' },
        features.multiSelect && { keys: [[mod, 'A']], label: 'PDF_EDITOR_SHORTCUT_SELECT_ALL' },
        features.multiSelect && { keys: [[shift, 'click'], [mod, 'click']], label: 'PDF_EDITOR_SHORTCUT_ADD_SELECTION' },
        { keys: [['Esc']], label: 'PDF_EDITOR_SHORTCUT_CLEAR_SELECTION' },
      ],
    },
    {
      title: 'PDF_EDITOR_SHORTCUTS_EDIT',
      items: [
        { keys: [['←', '↑', '→', '↓']], label: 'PDF_EDITOR_SHORTCUT_NUDGE' },
        { keys: [[shift, '←', '↑', '→', '↓']], label: 'PDF_EDITOR_SHORTCUT_NUDGE_FAST' },
        features.copyPaste && { keys: [[mod, 'C']], label: 'PDF_EDITOR_SHORTCUT_COPY' },
        features.copyPaste && { keys: [[mod, 'V']], label: 'PDF_EDITOR_SHORTCUT_PASTE' },
        features.copyPaste && { keys: [[mod, 'D']], label: 'PDF_EDITOR_SHORTCUT_DUPLICATE' },
        { keys: [['Delete'], ['Backspace']], label: 'PDF_EDITOR_SHORTCUT_DELETE' },
        features.undoRedo && { keys: [[mod, 'Z']], label: 'PDF_EDITOR_SHORTCUT_UNDO' },
        features.undoRedo && { keys: [[mod, 'Y'], [mod, shift, 'Z']], label: 'PDF_EDITOR_SHORTCUT_REDO' },
        features.contextMenu && { keys: [[shift, 'F10']], label: 'PDF_EDITOR_SHORTCUT_MENU' },
        features.editText && { keys: [[mod, shift, 'E']], label: 'PDF_EDITOR_SHORTCUT_EDIT_PDF' },
        features.editText && { keys: [[mod, 'Enter']], label: 'PDF_EDITOR_SHORTCUT_APPLY_TEXT' },
        { keys: [['F2']], label: 'PDF_EDITOR_SHORTCUT_PROPERTIES' },
      ],
    },
    {
      title: 'PDF_EDITOR_SHORTCUTS_EDIT_TEXT',
      items: !features.editText
        ? []
        : [
            { keys: [[mod, 'B']], label: 'PDF_EDITOR_SHORTCUT_TEXT_BOLD' },
            { keys: [[mod, 'I']], label: 'PDF_EDITOR_SHORTCUT_TEXT_ITALIC' },
            { keys: [[mod, 'U']], label: 'PDF_EDITOR_SHORTCUT_TEXT_UNDERLINE' },
            { keys: [[mod, '[']], label: 'PDF_EDITOR_SHORTCUT_TEXT_SMALLER' },
            { keys: [[mod, ']']], label: 'PDF_EDITOR_SHORTCUT_TEXT_BIGGER' },
            { keys: [[mod, 'L']], label: 'PDF_EDITOR_SHORTCUT_TEXT_ALIGN_START' },
            { keys: [[mod, 'E']], label: 'PDF_EDITOR_SHORTCUT_TEXT_ALIGN_CENTER' },
            { keys: [[mod, 'R']], label: 'PDF_EDITOR_SHORTCUT_TEXT_ALIGN_END' },
            { keys: [[mod, 'J']], label: 'PDF_EDITOR_SHORTCUT_TEXT_ALIGN_JUSTIFY' },
          ],
    },
    {
      title: 'PDF_EDITOR_SHORTCUTS_ADD',
      items: features.addFromMenu
        ? FIELD_HOTKEYS.map(item => ({ keys: [[item.key.toUpperCase()]], label: item.label }))
        : [],
    },
    {
      title: 'PDF_EDITOR_SHORTCUTS_DRAG',
      items: [
        { keys: [[alt, 'drag']], label: 'PDF_EDITOR_SHORTCUT_NO_SNAP' },
        features.crossPageDrag && { keys: [[alt, 'drag']], label: 'PDF_EDITOR_SHORTCUT_STAY_ON_PAGE' },
        features.rulers && { keys: [['drag']], label: 'PDF_EDITOR_SHORTCUT_GUIDE_ADD' },
        features.rulers && { keys: [['Delete'], ['double-click']], label: 'PDF_EDITOR_SHORTCUT_GUIDE_REMOVE' },
      ],
    },
  ];
  return groups
    .map(group => ({ title: group.title, items: group.items.filter((item): item is PdfShortcut => !!item) }))
    .filter(group => group.items.length > 0);
}

/** Whether the person is on a Mac, where ⌘ takes the place of Ctrl. */
export function isMacPlatform(nav: Pick<Navigator, 'platform' | 'userAgent'> | undefined = globalThis.navigator): boolean {
  if (!nav) return false;
  return /mac|iphone|ipad|ipod/i.test(nav.platform || nav.userAgent || '');
}
