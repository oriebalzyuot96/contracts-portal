import { FeaturePanel } from '../../enums/editor-port-feature-panel.enum';
import type { FeatureMenuItem, FeatureMenuState } from '../../types/editor-port-feature-menu.types';
import { FEATURE_MENU_ITEMS } from '../../constants/editor-port.constants';

const FORM_IMPORT_PANELS = new Set([FeaturePanel.FormImport, FeaturePanel.FormImportFile]);
/**
 * The panels offered now: stamping only where the document can be changed, splitting only for a
 * PDF with bookmarks, the accessibility check only where the screen turns it on, and importing a
 * file's form fields only where the screen detects fields.
 */
export function shownFeatureItems(state: FeatureMenuState): FeatureMenuItem[] {
  return FEATURE_MENU_ITEMS.filter(
    item =>
      (item.panel !== FeaturePanel.AccessibilityCheck || state.accessibilityCheck) &&
      (!FORM_IMPORT_PANELS.has(item.panel) || !!state.formImport) &&
      (!item.editsDocument || state.canEdit) &&
      (!item.needsBookmarks || state.hasBookmarks)
  );
}
