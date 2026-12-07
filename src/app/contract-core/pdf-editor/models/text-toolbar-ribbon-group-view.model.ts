import type { RibbonGroupId } from '../types/text-toolbar-ribbon-group-id.types';
import type { RibbonTool } from './text-toolbar-ribbon-tool.model';

/** A tab's tools split into its groups, each tool with its place in the tab's row. */
export interface RibbonGroupView {
  id: RibbonGroupId;
  label: string;
  tools: { tool: RibbonTool; index: number }[];
}
