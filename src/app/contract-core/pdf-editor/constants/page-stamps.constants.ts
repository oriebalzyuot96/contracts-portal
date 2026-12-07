import type { PdfPageTool } from '../types/pdf-editor-toolbar.types';
import { StampTab } from '../enums/page-stamps-stamp-tab.enum';

/** The toolbar's page tools that open the page stamps panel, each on its own tab. */
export const STAMP_TOOL_TABS = {
  watermark: StampTab.Watermark,
  pageNumbers: StampTab.PageNumbers,
  headerFooter: StampTab.HeaderFooter,
} as const satisfies Readonly<Partial<Record<PdfPageTool, StampTab>>>;
