import type { PdfPageTool } from '../../types/pdf-editor-toolbar.types';
import { CLEANUP_PANELS } from '../../constants/page-cleanup-4.constants';
import type { CleanupTool } from '../../types/page-cleanup-cleanup-tool.types';

export function isCleanupTool(tool: PdfPageTool): tool is CleanupTool {
  return tool in CLEANUP_PANELS;
}
