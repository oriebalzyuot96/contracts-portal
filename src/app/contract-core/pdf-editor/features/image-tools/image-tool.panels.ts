import type { PdfPageTool } from '../../types/pdf-editor-toolbar.types';
import { IMAGE_TOOL_PANELS } from '../../constants/image-tools-3.constants';
export function isImageTool(tool: PdfPageTool): tool is keyof typeof IMAGE_TOOL_PANELS {
  return tool in IMAGE_TOOL_PANELS;
}
