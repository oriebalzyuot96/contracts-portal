import { FeaturePanel } from '../enums/editor-port-feature-panel.enum';
import type { PdfPageTool } from '../types/pdf-editor-toolbar.types';

/** The dialog each page cleanup tool of the menu opens. */
export const CLEANUP_PANELS = {
  removeBlank: FeaturePanel.RemoveBlankPages,
  crop: FeaturePanel.CropPages,
  resize: FeaturePanel.ResizePages,
} as const satisfies Readonly<Partial<Record<PdfPageTool, FeaturePanel>>>;
