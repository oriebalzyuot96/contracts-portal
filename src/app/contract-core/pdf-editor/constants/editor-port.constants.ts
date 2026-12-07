import { FeaturePanel } from '../enums/editor-port-feature-panel.enum';
import type { FeatureMenuItem } from '../types/editor-port-feature-menu.types';

/**
 * The PDF library panels the editor menu can open, accessibility first. Download options are
 * not listed: they belong to the one download, which offers them beside its fields choice.
 */
export const FEATURE_MENU_ITEMS: readonly FeatureMenuItem[] = [
  {
    panel: FeaturePanel.FormImport,
    icon: 'dynamic_form',
    labelKey: 'PDF_EDITOR_FEATURES_FORM_IMPORT',
    editsDocument: true,
    needsBookmarks: false,
  },
  {
    panel: FeaturePanel.FormImportFile,
    icon: 'upload_file',
    labelKey: 'PDF_EDITOR_FEATURES_FORM_IMPORT_FILE',
    editsDocument: true,
    needsBookmarks: false,
  },
  {
    panel: FeaturePanel.AccessibilityCheck,
    icon: 'accessibility_new',
    labelKey: 'PDF_EDITOR_FEATURES_ACCESSIBILITY',
    editsDocument: false,
    needsBookmarks: false,
  },
  {
    panel: FeaturePanel.PageStamps,
    icon: 'approval',
    labelKey: 'PDF_EDITOR_FEATURES_STAMPS',
    editsDocument: true,
    needsBookmarks: false,
  },
  {
    panel: FeaturePanel.NUp,
    icon: 'view_module',
    labelKey: 'PDF_EDITOR_FEATURES_NUP',
    editsDocument: false,
    needsBookmarks: false,
  },
  {
    panel: FeaturePanel.Booklet,
    icon: 'menu_book',
    labelKey: 'PDF_EDITOR_FEATURES_BOOKLET',
    editsDocument: false,
    needsBookmarks: false,
  },
  {
    panel: FeaturePanel.SplitBookmarks,
    icon: 'call_split',
    labelKey: 'PDF_EDITOR_FEATURES_SPLIT',
    editsDocument: false,
    needsBookmarks: true,
  },
];
