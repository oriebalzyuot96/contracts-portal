import type { PdfPageTool } from '../types/pdf-editor-toolbar.types';

/** The smallest page, in points, a crop or resize may leave. */
export const MIN_PAGE_POINTS = 20;

/** The largest page side the PDF format allows, in points. */
export const MAX_PAGE_POINTS = 14400;

export const CLEANUP_EDIT_KINDS = ['removeBlank', 'crop', 'resize'] as const;

/** The page tool that opens the dialog of each of these edits. */
export const CLEANUP_TOOLS = ['removeBlank', 'crop', 'resize'] as const satisfies readonly PdfPageTool[];
