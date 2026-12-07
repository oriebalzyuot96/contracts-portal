import { FeaturePanel } from '../enums/editor-port-feature-panel.enum';
import type { PdfPageTool } from '../types/pdf-editor-toolbar.types';

/** The dialog each picture and splitting tool of the menu opens. */
export const IMAGE_TOOL_PANELS = {
  imagesToPdf: FeaturePanel.ImagesToPdf,
  pdfToImages: FeaturePanel.PdfToImages,
  extractImages: FeaturePanel.ExtractImages,
  splitRanges: FeaturePanel.SplitRanges,
} as const satisfies Readonly<Partial<Record<PdfPageTool, FeaturePanel>>>;
