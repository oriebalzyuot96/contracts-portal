import { FeaturePanel } from '../enums/editor-port-feature-panel.enum';

/** Documents with this many pages, or this many bytes, ask before a page-wide operation. */
export const HUGE_PAGE_COUNT = 1000;

export const HUGE_BYTE_SIZE = 200 * 1024 * 1024;

/** The panels whose operations touch every page: they ask first on a huge document. */
export const HEAVY_PANELS: ReadonlySet<FeaturePanel> = new Set([
  FeaturePanel.PageStamps,
  FeaturePanel.NUp,
  FeaturePanel.Booklet,
  FeaturePanel.MergePdf,
  FeaturePanel.InsertPdf,
  FeaturePanel.ResizePages,
  FeaturePanel.CropPages,
  FeaturePanel.Bates,
]);
